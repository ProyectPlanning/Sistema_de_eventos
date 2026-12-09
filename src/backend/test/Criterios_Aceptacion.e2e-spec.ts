import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { DatabaseService } from './../src/core/Database_Service';
import { Evento, Tarifa } from './../src/eventos/Eventos_Entity';
import { ConsultadorEventos } from './../src/eventos/Eventos_Service';
import { HorarioRango } from './../src/eventos/Horario_Rango';
import {
  ModoStub,
  StubRepositorioEventos,
  b,
  crearDatosLocales,
  relojFijo,
} from './../src/eventos/stubs/Stub_Repositorio_Eventos';
import { StubProveedorExterno } from './../src/eventos/stubs/Stub_Proveedor_Externo';

/**
 * T-22: criterios de aceptación de REQ-01 (AC.1.1–1.5), Exc. A (400) y Exc. D (503)
 * por HTTP, de punta a punta en el backend:
 * HTTP → pipe de validación → ControladorDeEventos → ConsultadorEventos REAL.
 *
 * Solo se reemplazan las fuentes de datos por los dobles de D-19 (StubRepositorioEventos
 * y StubProveedorExterno) y el reloj por relojFijo (hoy = 2026-12-01 a las 12:00).
 * Así cada prueba es determinista y no necesita BD ni SerpApi.
 * El stub del repositorio no filtra por zona: cada prueba le pasa solo los eventos
 * que el repositorio real (C5) devolvería para esa consulta.
 */

interface OpcionesApp {
  modoRepositorio?: ModoStub;
  modoProveedor?: ModoStub;
  /** Hora "actual" del servicio; decide qué eventos siguen vigentes. */
  reloj?: () => Date;
}

/** App real con las fuentes de datos reemplazadas por los dobles. */
async function crearApp(
  locales: Evento[],
  {
    modoRepositorio = 'ok',
    modoProveedor = 'ok',
    reloj = relojFijo('12:00'),
  }: OpcionesApp = {},
): Promise<INestApplication<App>> {
  const modulo = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(DatabaseService)
    .useValue({
      query: async () => ({ rows: [] }),
      onModuleDestroy: async () => {},
    })
    .overrideProvider(ConsultadorEventos)
    .useFactory({
      factory: () =>
        new ConsultadorEventos(
          new StubRepositorioEventos(modoRepositorio, locales),
          new StubProveedorExterno(modoProveedor, []),
          reloj,
        ),
    })
    .compile();
  const app = modulo.createNestApplication({ logger: false });
  app.setGlobalPrefix('api');
  await app.init();
  return app;
}

/** 15 eventos vigentes de Cali (del 2 al 16 de diciembre), como los devolvería C5. */
function crearEventosDeCali(): Evento[] {
  return Array.from({ length: 15 }, (_, i) => {
    const dia = `2026-12-${String(i + 2).padStart(2, '0')}`;
    return new Evento({
      id: `LOCAL-CALI-${i + 1}`,
      origen: 'LOCAL',
      titulo: `Evento Cali ${i + 1}`,
      descripcion: 'Evento de prueba en Cali',
      pais: 'Colombia',
      departamento: 'Valle del Cauca',
      ciudad: 'Cali',
      direccion: 'Calle 5',
      horario: new HorarioRango(b(`${dia}T18:00`), b(`${dia}T20:00`)),
      tarifas: [new Tarifa('General', (i + 1) * 1000, true)],
      capacidadMaxima: 100,
      cuposDisponibles: 50,
      estado: 'VIGENTE',
      urlOficial: 'https://eventos.test',
    });
  });
}

const ids = (respuesta: request.Response): string[] =>
  respuesta.body.eventos.map((e: { id: string }) => e.id);

describe('Criterios de aceptación de REQ-01 por HTTP (T-22)', () => {
  const { E1, E2, E3, E4, E5 } = crearDatosLocales();
  const bogota = [E1, E2, E3, E4]; // lo que C5 devolvería para ciudad=Bogotá
  const usarStubsOriginal = process.env.USAR_STUBS;
  let app: INestApplication<App>;

  beforeAll(() => {
    // Implementaciones reales: el doble entra solo por overrideProvider.
    process.env.USAR_STUBS = 'false';
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await app.close();
  });

  afterAll(() => {
    if (usarStubsOriginal === undefined) delete process.env.USAR_STUBS;
    else process.env.USAR_STUBS = usarStubsOriginal;
  });

  it('AC.1.1: Bogotá, $50.000, hoy 18:00–22:00 → E3 y E1 (E2 sin cupo, E4 fuera de horario)', async () => {
    // Arrange
    app = await crearApp(bogota);

    // Act
    const respuesta = await request(app.getHttpServer())
      .get('/api/eventos')
      .query({
        ciudad: 'Bogotá',
        presupuestoMaximo: '50000',
        horarioInicio: '2026-12-01T18:00:00-05:00',
        horarioFin: '2026-12-01T22:00:00-05:00',
      });

    // Assert: E3 ($0) antes que E1 ($20.000), ordenados por tarifa
    expect(respuesta.status).toBe(200);
    expect(ids(respuesta)).toEqual(['LOCAL-3', 'LOCAL-1']);
    expect(respuesta.body.localesDisponibles).toBe(true);
    expect(respuesta.body.externosDisponibles).toBe(true);
  });

  it('AC.1.2: Medellín, $10.000, hoy 08:00–12:00 → lista vacía con ambas fuentes disponibles', async () => {
    // Arrange: a las 08:00 E5 (09:00–11:00) sigue vigente y se solapa con el rango;
    // lo único que lo excluye es su precio ($40.000 > $10.000).
    app = await crearApp([E5], { reloj: relojFijo('08:00') });

    // Act
    const respuesta = await request(app.getHttpServer())
      .get('/api/eventos')
      .query({
        ciudad: 'Medellín',
        presupuestoMaximo: '10000',
        horarioInicio: '2026-12-01T08:00:00-05:00',
        horarioFin: '2026-12-01T12:00:00-05:00',
      });

    // Assert: "sin coincidencias" no es un error; el frontend muestra el mensaje
    expect(respuesta.status).toBe(200);
    expect(respuesta.body).toEqual({
      eventos: [],
      localesDisponibles: true,
      externosDisponibles: true,
    });
  });

  it('AC.1.3: Bogotá, $0, hoy 18:00–22:00 → solo E3 (gratuito)', async () => {
    // Arrange
    app = await crearApp(bogota);

    // Act
    const respuesta = await request(app.getHttpServer())
      .get('/api/eventos')
      .query({
        ciudad: 'Bogotá',
        presupuestoMaximo: '0',
        horarioInicio: '2026-12-01T18:00:00-05:00',
        horarioFin: '2026-12-01T22:00:00-05:00',
      });

    // Assert
    expect(respuesta.status).toBe(200);
    expect(ids(respuesta)).toEqual(['LOCAL-3']);
    expect(respuesta.body.eventos[0].tarifaMinimaCop).toBe(0);
  });

  it('AC.1.4: solo ciudad=Cali → la zona llega al repositorio y salen los 15 eventos de Cali', async () => {
    // Arrange: el stub no filtra por zona (eso lo hace C5 en SQL, probado en
    // Repositorio_Eventos_Postgres.bd.spec.ts). Aquí se verifica que la ciudad
    // de la URL le llega al repositorio, sin presupuesto.
    const buscarPorCriterios = jest.spyOn(
      StubRepositorioEventos.prototype,
      'buscarPorCriterios',
    );
    app = await crearApp(crearEventosDeCali());

    // Act
    const respuesta = await request(app.getHttpServer())
      .get('/api/eventos')
      .query({ ciudad: 'Cali' });

    // Assert
    expect(buscarPorCriterios).toHaveBeenCalledWith(
      { ciudad: 'Cali' },
      undefined,
    );
    expect(respuesta.status).toBe(200);
    expect(respuesta.body.eventos).toHaveLength(15);
  });

  it('AC.1.5: sin filtros y Math.random fijo en 0 → E3, E4, E1 (orden aleatorio reproducible)', async () => {
    // Arrange: a las 12:00 quedan E1, E3 y E4 (E5 terminó a las 11:00, E2 no tiene cupo).
    // Con random = 0, la mezcla de [E1, E3, E4] da [E3, E4, E1].
    app = await crearApp([E1, E2, E3, E4, E5]);
    jest.spyOn(Math, 'random').mockReturnValue(0);

    // Act
    const respuesta = await request(app.getHttpServer()).get('/api/eventos');

    // Assert
    expect(respuesta.status).toBe(200);
    expect(ids(respuesta)).toEqual(['LOCAL-3', 'LOCAL-4', 'LOCAL-1']);
  });

  it('AC.1.5: sin filtros → los mismos 3 eventos vigentes, en cualquier orden', async () => {
    // Arrange
    app = await crearApp([E1, E2, E3, E4, E5]);

    // Act
    const respuesta = await request(app.getHttpServer()).get('/api/eventos');

    // Assert
    expect(respuesta.status).toBe(200);
    expect([...ids(respuesta)].sort()).toEqual([
      'LOCAL-1',
      'LOCAL-3',
      'LOCAL-4',
    ]);
  });

  it('Exc. A: presupuestoMaximo=-1 → 400 FILTRO_INVALIDO "no puede ser negativo"', async () => {
    // Arrange
    app = await crearApp(bogota);

    // Act
    const respuesta = await request(app.getHttpServer())
      .get('/api/eventos')
      .query({ presupuestoMaximo: '-1' });

    // Assert
    expect(respuesta.status).toBe(400);
    expect(respuesta.body).toEqual({
      codigo: 'FILTRO_INVALIDO',
      errores: [
        { campo: 'presupuestoMaximo', motivo: 'no puede ser negativo' },
      ],
    });
  });

  it('Exc. A: horarioInicio posterior a horarioFin → 400 FILTRO_INVALIDO', async () => {
    // Arrange
    app = await crearApp(bogota);

    // Act
    const respuesta = await request(app.getHttpServer())
      .get('/api/eventos')
      .query({
        horarioInicio: '2026-12-01T22:00:00-05:00',
        horarioFin: '2026-12-01T18:00:00-05:00',
      });

    // Assert
    expect(respuesta.status).toBe(400);
    expect(respuesta.body).toEqual({
      codigo: 'FILTRO_INVALIDO',
      errores: [
        {
          campo: 'rangoHorario',
          motivo: 'el fin debe ser posterior al inicio',
        },
      ],
    });
  });

  it('Exc. D: fallan el repositorio y el proveedor externo → 503 SERVICIO_NO_DISPONIBLE', async () => {
    // Arrange
    app = await crearApp(bogota, {
      modoRepositorio: 'falla',
      modoProveedor: 'falla',
    });

    // Act
    const respuesta = await request(app.getHttpServer()).get('/api/eventos');

    // Assert
    expect(respuesta.status).toBe(503);
    expect(respuesta.body.codigo).toBe('SERVICIO_NO_DISPONIBLE');
  });
});
