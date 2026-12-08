jest.mock('@nestjs/common', () => ({
  Injectable: () => () => {},
}));

import { ConsultadorEventos } from './Eventos_Service';
import { Evento, Tarifa } from './Eventos_Entity';
import { HorarioRango } from './Horario_Rango';
import { ErrorValidacion, ServicioNoDisponibleError } from './Eventos_Errores';
import {
  StubRepositorioEventos,
  crearDatosLocales,
  relojFijo,
  b,
  hoy,
} from './stubs/Stub_Repositorio_Eventos';
import { StubProveedorExterno } from './stubs/Stub_Proveedor_Externo';
import { HorarioRecurrente } from './Horario_Recurrente';

describe('ConsultadorEventos - consultarEventos', () => {
  // Fábrica auxiliar para construir eventos externos válidos en las pruebas
  const crearEventoExterno = (overrides: {
    id: string;
    titulo: string;
    tarifas: Tarifa[];
    inicio?: string;
    fin?: string;
  }): Evento =>
    new Evento({
      id: overrides.id,
      origen: 'EXTERNO',
      titulo: overrides.titulo,
      descripcion: 'Evento externo de prueba',
      pais: 'Colombia',
      departamento: 'Cundinamarca',
      ciudad: 'Bogotá',
      direccion: 'Av. Siempre Viva 123',
      horario: new HorarioRango(
        b(`${hoy}T${overrides.inicio ?? '18:00'}`),
        b(`${hoy}T${overrides.fin ?? '20:00'}`),
      ),
      tarifas: overrides.tarifas,
      capacidadMaxima: 100,
      cuposDisponibles: 50,
      estado: 'VIGENTE',
      urlOficial: 'https://externo.test',
    });

  // =========================================================================
  // 1. FILTROS DE PRESUPUESTO, VIGENCIA, CUPOS Y ORDENAMIENTO (BR-01, BR-02, BR-03)
  // =========================================================================

  it('Presupuesto 0 muestra solo eventos gratuitos', async () => {
    // Arrange
    const repoStub = new StubRepositorioEventos('ok'); // Carga E1–E5
    const proveedorStub = new StubProveedorExterno('ok', []);
    const espiaRepo = jest.spyOn(repoStub, 'buscarPorCriterios');
    const sut = new ConsultadorEventos(
      repoStub,
      proveedorStub,
      relojFijo('12:00'),
    );

    // Act
    const resultado = await sut.consultarEventos({ presupuestoMaximo: 0 });

    // Assert: solo sobrevive E3 ("Feria Libro", $0)
    expect(espiaRepo).toHaveBeenCalledWith(undefined, 0);
    expect(resultado.localesDisponibles).toBe(true);
    expect(resultado.externosDisponibles).toBe(true);
    expect(resultado.eventos).toHaveLength(1);
    expect(resultado.eventos[0].id).toBe('LOCAL-3');
    expect(resultado.eventos[0].tarifaMinimaCop).toBe(0);
  });

  it('Externo sin precio + presupuesto es excluido', async () => {
    // Arrange
    const { E1 } = crearDatosLocales(); // E1: $20.000
    const externoSinPrecio = crearEventoExterno({
      id: 'DATOSGOV-SIN-PRECIO',
      titulo: 'Charla Sin Tarifa Definida',
      tarifas: [], // tarifaMinimaVigente() === null
    });
    const repoStub = new StubRepositorioEventos('ok', [E1]);
    const proveedorStub = new StubProveedorExterno('ok', [externoSinPrecio]);
    const sut = new ConsultadorEventos(
      repoStub,
      proveedorStub,
      relojFijo('12:00'),
    );

    // Act
    const resultado = await sut.consultarEventos({ presupuestoMaximo: 50000 });

    // Assert
    expect(resultado.eventos.map((e) => e.id)).toEqual(['LOCAL-1']);
  });

  it('Externo caro es excluido', async () => {
    // Arrange
    const { E3, E4 } = crearDatosLocales(); // E3: $0, E4: $15.000
    const externoCaro = crearEventoExterno({
      id: 'DATOSGOV-CARO',
      titulo: 'Gala VIP Internacional',
      tarifas: [new Tarifa('Platino', 120000, true)],
    });
    const repoStub = new StubRepositorioEventos('ok', [E3, E4]);
    const proveedorStub = new StubProveedorExterno('ok', [externoCaro]);
    const sut = new ConsultadorEventos(
      repoStub,
      proveedorStub,
      relojFijo('12:00'),
    );

    // Act
    const resultado = await sut.consultarEventos({ presupuestoMaximo: 20000 });

    // Assert
    expect(resultado.eventos.map((e) => e.id)).toEqual(['LOCAL-3', 'LOCAL-4']);
  });

  it('Orden por tarifa ascendente con nulos al final y empate por título completo (incluyendo tildes)', async () => {
    // Arrange
    const { E1, E3 } = crearDatosLocales(); // E3: $0 ("Feria Libro"), E1: $20.000 ("Concierto Parque")
    const externoEmpateMismaLetra = crearEventoExterno({
      id: 'APICOL-EMPATE',
      titulo: 'Cine Club', // Empata en $20.000 con E1 ("Concierto Parque"); "Cine..." va antes que "Concierto..."
      tarifas: [new Tarifa('General', 20000, true)],
    });
    const externoSinTarifaTilde = crearEventoExterno({
      id: 'APICOL-NULO-TILDE',
      titulo: 'Árbol de Navidad', // tarifaMinimaCop === null -> con localeCompare('es') va antes que "Banda"
      tarifas: [],
    });
    const externoSinTarifaB = crearEventoExterno({
      id: 'APICOL-NULO-B',
      titulo: 'Banda Sinfónica', // tarifaMinimaCop === null -> va después de "Árbol..."
      tarifas: [],
    });

    const repoStub = new StubRepositorioEventos('ok', [E1, E3]);
    const proveedorStub = new StubProveedorExterno('ok', [
      externoSinTarifaB,
      externoEmpateMismaLetra,
      externoSinTarifaTilde,
    ]);
    const sut = new ConsultadorEventos(
      repoStub,
      proveedorStub,
      relojFijo('12:00'),
    );

    // Act
    const resultado = await sut.consultarEventos({
      rangoHorario: {
        inicio: b(`${hoy}T13:00`),
        fin: b(`${hoy}T23:00`),
      },
    });

    // Assert
    expect(resultado.eventos.map((e) => e.id)).toEqual([
      'LOCAL-3', // $0
      'APICOL-EMPATE', // $20.000 - "Cine Club"
      'LOCAL-1', // $20.000 - "Concierto Parque"
      'APICOL-NULO-TILDE', // null - "Árbol de Navidad"
      'APICOL-NULO-B', // null - "Banda Sinfónica"
    ]);
  });
  it('Sin filtros ({}): devuelve todos los eventos vigentes con cupo sin exigir un orden fijo (BR-03)', async () => {
    // Arrange: a las 08:00 todos los horarios son futuros, pero E2 tiene 0 cupos
    const repoStub = new StubRepositorioEventos('ok'); // Carga E1–E5
    const proveedorStub = new StubProveedorExterno('ok', []);
    const sut = new ConsultadorEventos(
      repoStub,
      proveedorStub,
      relojFijo('08:00'),
    );

    // Act
    const resultado = await sut.consultarEventos({});

    // Assert: sobreviven E1, E3, E4 y E5 en cualquier orden aleatorio
    const idsDevueltos = resultado.eventos.map((e) => e.id);
    expect(idsDevueltos).toHaveLength(4);
    expect(idsDevueltos).toEqual(
      expect.arrayContaining(['LOCAL-1', 'LOCAL-3', 'LOCAL-4', 'LOCAL-5']),
    );
  });

  it('Delega zonaGeografica, valida reglas de negocio y filtra por rangoHorario excluyendo expirados según el reloj (BR-01)', async () => {
    // Arrange: a las 17:00, E4 (14:00–16:00) y E5 (09:00–11:00) ya expiraron; E2 tiene 0 cupos
    const repoStub = new StubRepositorioEventos('ok'); // Carga E1–E5
    const proveedorStub = new StubProveedorExterno('ok', []);
    const espiaRepo = jest.spyOn(repoStub, 'buscarPorCriterios');
    const espiaProveedor = jest.spyOn(proveedorStub, 'obtenerEventosExternos');
    const sut = new ConsultadorEventos(
      repoStub,
      proveedorStub,
      relojFijo('17:00'),
    );

    const filtro = {
      zonaGeografica: { ciudad: 'Bogotá' },
      presupuestoMaximo: 50000,
      rangoHorario: { inicio: b(`${hoy}T18:00`), fin: b(`${hoy}T22:00`) },
    };

    // Act
    const resultado = await sut.consultarEventos(filtro);

    // Assert
    expect(espiaRepo).toHaveBeenCalledWith({ ciudad: 'Bogotá' }, 50000);
    expect(espiaProveedor).toHaveBeenCalledWith(filtro);
    expect(resultado.eventos.map((e) => e.id)).toEqual(['LOCAL-3', 'LOCAL-1']);
  });

  // =========================================================================
  // 2. MANEJO DE EXCEPCIONES Y RESILIENCIA (EXCEPCIONES A, B, C Y D)
  // =========================================================================

  it.each([
    ['presupuesto negativo', { presupuestoMaximo: -1000 }],
    ['presupuesto NaN', { presupuestoMaximo: Number.NaN }],
    [
      'rangoHorario invertido (fin <= inicio)',
      { rangoHorario: { inicio: b(`${hoy}T22:00`), fin: b(`${hoy}T18:00`) } },
    ],
    [
      'rangoHorario incompleto (solo inicio)',
      { rangoHorario: { inicio: b(`${hoy}T18:00`) } },
    ],
    [
      'rangoHorario incompleto (solo fin)',
      { rangoHorario: { fin: b(`${hoy}T22:00`) } },
    ],
  ])(
    'Excepción A (%s): lanza ErrorValidacion sin consultar repositorio ni proveedor',
    async (_caso, filtroInvalido) => {
      // Arrange
      const repoStub = new StubRepositorioEventos('ok');
      const proveedorStub = new StubProveedorExterno('ok');
      const espiaRepo = jest.spyOn(repoStub, 'buscarPorCriterios');
      const espiaProveedor = jest.spyOn(
        proveedorStub,
        'obtenerEventosExternos',
      );
      const sut = new ConsultadorEventos(
        repoStub,
        proveedorStub,
        relojFijo('12:00'),
      );

      // Act & Assert
      await expect(sut.consultarEventos(filtroInvalido)).rejects.toThrow(
        ErrorValidacion,
      );
      expect(espiaRepo).not.toHaveBeenCalled();
      expect(espiaProveedor).not.toHaveBeenCalled();
    },
  );

  it('Excepción B: si el proveedor externo falla, responde con eventos locales y externosDisponibles = false', async () => {
    // Arrange
    const { E1, E3 } = crearDatosLocales();
    const repoStub = new StubRepositorioEventos('ok', [E1, E3]);
    const proveedorStub = new StubProveedorExterno('falla');
    const sut = new ConsultadorEventos(
      repoStub,
      proveedorStub,
      relojFijo('12:00'),
    );

    // Act
    const resultado = await sut.consultarEventos({
      rangoHorario: { inicio: b(`${hoy}T18:00`), fin: b(`${hoy}T22:00`) },
    });

    // Assert: E3 ($0) va primero que E1 ($20.000) por ordenamiento
    expect(resultado.eventos.map((e) => e.id)).toEqual(['LOCAL-3', 'LOCAL-1']);
    expect(resultado.localesDisponibles).toBe(true);
    expect(resultado.externosDisponibles).toBe(false);
  });

  it('Excepción C: si el repositorio local falla, responde con eventos externos y localesDisponibles = false', async () => {
    // Arrange
    const externoValido = crearEventoExterno({
      id: 'DATOSGOV-1',
      titulo: 'Concierto Abierto',
      tarifas: [new Tarifa('General', 10000, true)],
    });
    const repoStub = new StubRepositorioEventos('falla');
    const proveedorStub = new StubProveedorExterno('ok', [externoValido]);
    const sut = new ConsultadorEventos(
      repoStub,
      proveedorStub,
      relojFijo('12:00'),
    );

    // Act
    const resultado = await sut.consultarEventos({});

    // Assert
    expect(resultado.eventos.map((e) => e.id)).toEqual(['DATOSGOV-1']);
    expect(resultado.localesDisponibles).toBe(false);
    expect(resultado.externosDisponibles).toBe(true);
  });

  it('Excepción D: si fallan tanto el repositorio local como el proveedor externo, lanza ServicioNoDisponibleError', async () => {
    // Arrange
    const repoStub = new StubRepositorioEventos('falla');
    const proveedorStub = new StubProveedorExterno('falla');
    const sut = new ConsultadorEventos(
      repoStub,
      proveedorStub,
      relojFijo('12:00'),
    );

    // Act & Assert
    await expect(sut.consultarEventos({})).rejects.toThrow(
      ServicioNoDisponibleError,
    );
  });

  it('Relanza errores inesperados del repositorio local sin atraparlos', async () => {
    // Arrange
    const repoStub = new StubRepositorioEventos('ok');
    jest
      .spyOn(repoStub, 'buscarPorCriterios')
      .mockRejectedValueOnce(new Error('Fallo inesperado de red'));
    const proveedorStub = new StubProveedorExterno('ok', []);
    const sut = new ConsultadorEventos(
      repoStub,
      proveedorStub,
      relojFijo('12:00'),
    );

    // Act & Assert
    await expect(sut.consultarEventos({})).rejects.toThrow(
      'Fallo inesperado de red',
    );
  });

  it('Relanza errores inesperados del proveedor externo sin atraparlos', async () => {
    // Arrange
    const repoStub = new StubRepositorioEventos('ok', []);
    const proveedorStub = new StubProveedorExterno('ok');
    jest
      .spyOn(proveedorStub, 'obtenerEventosExternos')
      .mockRejectedValueOnce(new Error('Error de parseo JSON'));
    const sut = new ConsultadorEventos(
      repoStub,
      proveedorStub,
      relojFijo('12:00'),
    );

    // Act & Assert
    await expect(sut.consultarEventos({})).rejects.toThrow(
      'Error de parseo JSON',
    );
  });
});
describe('T-15: filtro de horario (AC.1.1–1.3)', () => {
  const { E1, E2, E3, E4, E5 } = crearDatosLocales();
  const bogota = [E1, E2, E3, E4];
  const rango18a22 = { inicio: b(`${hoy}T18:00`), fin: b(`${hoy}T22:00`) };

  it('AC.1.1: Bogotá, $50.000, hoy 18:00–22:00 → E3 y E1 (E2 sin cupo, E4 fuera de horario)', async () => {
    // Arrange
    const sut = new ConsultadorEventos(
      new StubRepositorioEventos('ok', bogota),
      new StubProveedorExterno('ok', []),
      relojFijo('12:00'),
    );

    // Act
    const resultado = await sut.consultarEventos({
      zonaGeografica: { ciudad: 'Bogotá' },
      presupuestoMaximo: 50000,
      rangoHorario: rango18a22,
    });

    // Assert: E3 ($0) antes que E1 ($20.000)
    expect(resultado.eventos.map((e) => e.id)).toEqual(['LOCAL-3', 'LOCAL-1']);
  });

  it('AC.1.2: Medellín, $10.000, hoy 08:00–12:00 → lista vacía con ambas fuentes disponibles', async () => {
    // Arrange: E5 (09–11) sí se solapa, pero cuesta $40.000
    const sut = new ConsultadorEventos(
      new StubRepositorioEventos('ok', [E5]),
      new StubProveedorExterno('ok', []),
      relojFijo('07:00'),
    );

    // Act
    const resultado = await sut.consultarEventos({
      zonaGeografica: { ciudad: 'Medellín' },
      presupuestoMaximo: 10000,
      rangoHorario: { inicio: b(`${hoy}T08:00`), fin: b(`${hoy}T12:00`) },
    });

    // Assert
    expect(resultado).toEqual({ eventos: [], localesDisponibles: true, externosDisponibles: true });
  });

  it('AC.1.3: Bogotá, $0, hoy 18:00–22:00 → solo E3 (gratuito)', async () => {
    // Arrange
    const sut = new ConsultadorEventos(
      new StubRepositorioEventos('ok', bogota),
      new StubProveedorExterno('ok', []),
      relojFijo('12:00'),
    );

    // Act
    const resultado = await sut.consultarEventos({
      zonaGeografica: { ciudad: 'Bogotá' },
      presupuestoMaximo: 0,
      rangoHorario: rango18a22,
    });

    // Assert
    expect(resultado.eventos.map((e) => e.id)).toEqual(['LOCAL-3']);
    expect(resultado.eventos[0].tarifaMinimaCop).toBe(0);
  });
});
describe('T-15: casos de borde adicionales',()=>{
  
  it('E4 en borde: hoy 14:00–16:00, tarifa $15.000, cupos 10/50. ',async ()=>{
    // Arrange
    const {E4} = crearDatosLocales();
    const bogota = [E4];
    
    const sut = new ConsultadorEventos(
      new StubRepositorioEventos('ok', bogota),
      new StubProveedorExterno('ok', []),
      relojFijo('12:00'),
    );
    // Act
    const resultado = await sut.consultarEventos({
      zonaGeografica: { ciudad: 'Bogotá' },
      presupuestoMaximo: 50000,
      rangoHorario: { inicio: b(`${hoy}T16:00`), fin: b(`${hoy}T18:00`) },
    });
    // Assert
    expect(resultado.eventos.map((e) => e.id)).toHaveLength(0);

  });
  it('Horario recurrente, solo el martes: [MARTES], 19:00, 21:00, 2026-12-31',async ()=>{
    // Arrange
    const eventoReccurrente=new Evento(
      {
        id: 'LOCAL-99',
        origen: 'LOCAL',
        titulo: 'Restaurante lonchera',
        descripcion: 'mejores comidas todos los martes',
        pais: 'Colombia',
        departamento: 'Cundinamarca',
        ciudad: 'Bogotá',
        direccion: 'Av. Siempre Viva 123',
        horario: new HorarioRecurrente(
        ['MARTES'], '19:00', '21:00', '2026-12-31'
        ),
        tarifas: [new Tarifa('Platino', 20000, true)],
        capacidadMaxima: 100,
        cuposDisponibles: 50,
        estado: 'VIGENTE',
        urlOficial: 'https://externo.test',
      }
    );
    
    const sut = new ConsultadorEventos(
      new StubRepositorioEventos('ok', [eventoReccurrente]),
      new StubProveedorExterno('ok', []),
      relojFijo('12:00'),
    );
    // Act
    const resultado = await sut.consultarEventos({
      zonaGeografica: { ciudad: 'Bogotá' },
      presupuestoMaximo: 50000,
      rangoHorario: { inicio: b(`${hoy}T18:00`), fin: b(`${hoy}T22:00`) },
    });
     // Assert
    expect(resultado.eventos.map((e) => e.id)).toEqual(['LOCAL-99']);

  });
  it('Cruze de media noche: Rango 22:00 del 1 de dic → 02:00 del 2 de dic; evento HorarioRango de 23:30 a 01:00',async ()=>{
    // Arrange
    const eventoRango=new Evento(
      {
        id: 'LOCAL-100',
        origen: 'LOCAL',
        titulo: 'Restaurante maria',
        descripcion: 'mejores platos',
        pais: 'Colombia',
        departamento: 'Cundinamarca',
        ciudad: 'Bogotá',
        direccion: 'Av. Siempre Viva 123',
        horario: new HorarioRango(
         b(`${hoy}T23:30`),
         b(`2026-12-02T01:00`),
        ),
        tarifas: [new Tarifa('Platino', 20000, true)],
        capacidadMaxima: 100,
        cuposDisponibles: 50,
        estado: 'VIGENTE',
        urlOficial: 'https://externo.test',
      }
    );
  
    const sut = new ConsultadorEventos(
      new StubRepositorioEventos('ok', [eventoRango]),
      new StubProveedorExterno('ok', []),
      relojFijo('12:00'),
    );
    // Act
    const resultado = await sut.consultarEventos({
      zonaGeografica: { ciudad: 'Bogotá' },
      presupuestoMaximo: 50000,
      rangoHorario: { inicio: b(`${hoy}T22:00`), fin: b(`2026-12-02T02:00`) },
    });
    // Assert
    expect(resultado.eventos.map((e) => e.id)).toEqual(['LOCAL-100']);

  });
  it('Solo horario: eventos ordenados por tarifa',async ()=>{
    // Arrange
    const { E1, E2, E3, E4, E5 } = crearDatosLocales();
    const rango18a22 = { inicio: b(`${hoy}T18:00`), fin: b(`${hoy}T22:00`) };

    const sut = new ConsultadorEventos(
      new StubRepositorioEventos('ok', [E1,E2,E3,E4,E5]),
      new StubProveedorExterno('ok', []),
      relojFijo('12:00'),
    );
    // Act
    const resultado = await sut.consultarEventos({
      rangoHorario: rango18a22,
    });
    // Assert
    expect(resultado.eventos.map((e) => e.id)).toEqual(['LOCAL-3','LOCAL-1']);

  })

})

