jest.mock('@nestjs/common', () => ({
  Injectable: () => () => {},
}));

import {
  hoy,
  crearDatosLocales,
  crearStubProveedor,
  crearStubRepositorio,
  relojFijo,
  b,
} from './Stub_Fuentes_Externas';
import { ConsultadorEventos } from '../Eventos_Service';
import {
  ErrorValidacion,
  ErrorProveedorExterno,
  ErrorRepositorio,
  ServicioNoDisponibleError,
} from '../Eventos_Errores';

describe('ConsultadorEventos - consultarEventos', () => {
  it('delega zonaGeografica y presupuestoMaximo al repositorio y filtra por rangoHorario y cupos (E1 y E3)', async () => {
    // 1. ARRANGE: Preparamos los datos de prueba, los stubs y la instancia del servicio (SUT)
    const { E1, E2, E3, E4 } = crearDatosLocales();
    const repo = crearStubRepositorio([E1, E2, E3, E4]);
    const proveedor = crearStubProveedor([]);
    const sut = new ConsultadorEventos(repo, proveedor, relojFijo('12:00'));

    const filtro = {
      zonaGeografica: { ciudad: 'Bogotá' },
      presupuestoMaximo: 50000,
      rangoHorario: { inicio: b(`${hoy}T18:00`), fin: b(`${hoy}T22:00`) },
    };

    // 2. ACT: Ejecutamos el método bajo prueba
    const resultado = await sut.consultarEventos(filtro);

    // 3. ASSERT: Verificamos la delegación a los stubs y el resultado filtrado
    expect(repo.buscarPorCriterios).toHaveBeenCalledWith(
      { ciudad: 'Bogotá' },
      50000,
    );
    expect(proveedor.obtenerEventosExternos).toHaveBeenCalledWith(filtro);
    // E2 sale por cupos=0; E4 sale por horario (14:00-16:00)
    expect(resultado.eventos.map((e) => e.id)).toEqual(['LOCAL-1', 'LOCAL-3']);
    expect(resultado.localesDisponibles).toBe(true);
    expect(resultado.externosDisponibles).toBe(true);
  });

  it('mapea la tarifa mínima vigente cuando un evento tiene múltiples tarifas (E1 -> $20.000)', async () => {
    // 1. ARRANGE
    const { E1 } = crearDatosLocales();
    const repo = crearStubRepositorio([E1]);
    const proveedor = crearStubProveedor([]);
    const sut = new ConsultadorEventos(repo, proveedor, relojFijo('12:00'));

    // 2. ACT
    const resultado = await sut.consultarEventos({});

    // 3. ASSERT
    expect(resultado.eventos).toHaveLength(1);
    expect(resultado.eventos[0].tarifaMinimaCop).toBe(20000);
  });

  it('sin filtros ({}) devuelve todos los eventos vigentes con cupo y excluye E2 (cupos = 0)', async () => {
    // 1. ARRANGE: A las 08:00 todos E1–E5 siguen vigentes
    const { E1, E2, E3, E4, E5 } = crearDatosLocales();
    const repo = crearStubRepositorio([E1, E2, E3, E4, E5]);
    const proveedor = crearStubProveedor([]);
    const sut = new ConsultadorEventos(repo, proveedor, relojFijo('08:00'));

    // 2. ACT
    const resultado = await sut.consultarEventos({});

    // 3. ASSERT
    expect(resultado.eventos.map((e) => e.id)).toEqual([
      'LOCAL-1',
      'LOCAL-3',
      'LOCAL-4',
      'LOCAL-5',
    ]);
  });

  it('excluye eventos que ya expiraron según el reloj (BR-01)', async () => {
    // 1. ARRANGE: A las 17:00, E4 (14:00-16:00) y E5 (09:00-11:00) ya terminaron; E1 (19:00-21:00) sigue vigente
    const { E1, E4, E5 } = crearDatosLocales();
    const repo = crearStubRepositorio([E1, E4, E5]);
    const proveedor = crearStubProveedor([]);
    const sut = new ConsultadorEventos(repo, proveedor, relojFijo('17:00'));

    // 2. ACT
    const resultado = await sut.consultarEventos({});

    // 3. ASSERT
    expect(resultado.eventos.map((e) => e.id)).toEqual(['LOCAL-1']);
  });

  it('Excepción B: si el proveedor externo falla, responde con eventos locales y externosDisponibles = false', async () => {
    // 1. ARRANGE: Configuramos el stub del proveedor externo para lanzar error
    const { E1, E3 } = crearDatosLocales();
    const repo = crearStubRepositorio([E1, E3]);
    const proveedor = crearStubProveedor(new ErrorProveedorExterno([
    { proveedor: 'DATOSGOV', causa: 'TIMEOUT' }, 
    { proveedor: 'APICOL', causa: 'TIMEOUT' },
  ]));
    const sut = new ConsultadorEventos(repo, proveedor, relojFijo('12:00'));

    // 2. ACT
    const resultado = await sut.consultarEventos({
      rangoHorario: { inicio: b(`${hoy}T18:00`), fin: b(`${hoy}T22:00`) },
    });

    // 3. ASSERT
    expect(resultado.eventos.map((e) => e.id)).toEqual(['LOCAL-1', 'LOCAL-3']);
    expect(resultado.localesDisponibles).toBe(true);
    expect(resultado.externosDisponibles).toBe(false);
  });

  it('Excepción C: si el repositorio local falla, responde con eventos externos y localesDisponibles = false', async () => {
    // 1. ARRANGE: Configuramos el stub del repositorio local para lanzar error
    const { E1 } = crearDatosLocales();
    const repo = crearStubRepositorio(new ErrorRepositorio('DB caída'));
    const proveedor = crearStubProveedor([E1]);
    const sut = new ConsultadorEventos(repo, proveedor, relojFijo('12:00'));

    // 2. ACT
    const resultado = await sut.consultarEventos({});

    // 3. ASSERT
    expect(resultado.eventos.map((e) => e.id)).toEqual(['LOCAL-1']);
    expect(resultado.localesDisponibles).toBe(false);
    expect(resultado.externosDisponibles).toBe(true);
  });

  it('Excepción D: si fallan tanto el repositorio local como el proveedor externo, lanza ServicioNoDisponibleError', async () => {
    // 1. ARRANGE: Ambas fuentes configuradas para fallar
    const repo = crearStubRepositorio(new ErrorRepositorio('DB caída'));
    const proveedor = crearStubProveedor(new ErrorProveedorExterno([
    { proveedor: 'DATOSGOV', causa: 'RED' }, 
  ]));
    const sut = new ConsultadorEventos(repo, proveedor, relojFijo('12:00'));

    // 2. ACT & 3. ASSERT: En promesas que rechazan, Jest ejecuta y verifica el error en la misma expresión
    await expect(sut.consultarEventos({})).rejects.toThrow(
      ServicioNoDisponibleError,
    );
  });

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
  ])(
    'Excepción A (%s): lanza ErrorValidacion sin consultar repositorio ni proveedor',
    async (_caso, filtroInvalido) => {
      // 1. ARRANGE
      const repo = crearStubRepositorio();
      const proveedor = crearStubProveedor();
      const sut = new ConsultadorEventos(repo, proveedor, relojFijo('12:00'));

      // 2. ACT & 3. ASSERT: Ejecuta con el filtro inválido y verifica la excepción y que no hubo llamadas externas
      await expect(sut.consultarEventos(filtroInvalido)).rejects.toThrow(
        ErrorValidacion,
      );
      expect(repo.buscarPorCriterios).not.toHaveBeenCalled();
      expect(proveedor.obtenerEventosExternos).not.toHaveBeenCalled();
    },
  );
  it('relanza errores inesperados del repositorio local sin atraparlos (línea 94)', async () => {
    // 1. ARRANGE
    const repo = crearStubRepositorio(new Error('Fallo inesperado de red'));
    const proveedor = crearStubProveedor([]);
    const sut = new ConsultadorEventos(repo, proveedor, relojFijo('12:00'));

    // 2. ACT & 3. ASSERT
    await expect(sut.consultarEventos({})).rejects.toThrow(
      'Fallo inesperado de red',
    );
  });

  it('relanza errores inesperados del proveedor externo sin atraparlos (línea 111)', async () => {
    // 1. ARRANGE
    const repo = crearStubRepositorio([]);
    const proveedor = crearStubProveedor(new Error('Error de parseo JSON'));
    const sut = new ConsultadorEventos(repo, proveedor, relojFijo('12:00'));

    // 2. ACT & 3. ASSERT
    await expect(sut.consultarEventos({})).rejects.toThrow(
      'Error de parseo JSON',
    );
  });
});