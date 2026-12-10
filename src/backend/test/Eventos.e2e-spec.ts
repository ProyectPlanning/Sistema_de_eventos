import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { DatabaseService } from './../src/core/Database_Service';

const clavesEventoDTO = [
  'ciudad',
  'departamento',
  'descripcion',
  'direccion',
  'horario',
  'id',
  'origen',
  'pais',
  'tarifaMinimaCop',
  'titulo',
  'urlOficial',
];

describe('GET /api/eventos (contrato C1, e2e)', () => {
  let app: INestApplication<App>;
  const usarStubsOriginal = process.env.USAR_STUBS;

  beforeAll(async () => {
    // D-19: el contrato HTTP se prueba con StubConsultadorEventos como doble
    // (escenarios fijos: Medellín, StubCaido…), sin BD ni SerpApi.
    process.env.USAR_STUBS = 'true';
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(DatabaseService)
      .useValue({
        query: async () => ({ rows: [{ version: 'test' }] }),
        onModuleDestroy: async () => {},
      })
      .compile();

    app = moduleFixture.createNestApplication({ logger: false });
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    if (usarStubsOriginal === undefined) delete process.env.USAR_STUBS;
    else process.env.USAR_STUBS = usarStubsOriginal;
  });

  const get = (ruta: string) => request(app.getHttpServer()).get(ruta);

  function esperar400(
    respuesta: request.Response,
    errores: { campo: string; motivo: string }[],
  ) {
    expect(respuesta.status).toBe(400);
    expect(respuesta.body).toEqual({ codigo: 'FILTRO_INVALIDO', errores });
  }

  describe('200', () => {
    it('sin filtros → 3 eventos, ambas fuentes, claves exactas de EventoDTO', async () => {
      const respuesta = await get('/api/eventos').expect(200);

      expect(respuesta.body.localesDisponibles).toBe(true);
      expect(respuesta.body.externosDisponibles).toBe(true);
      expect(respuesta.body.eventos).toHaveLength(3);
      for (const evento of respuesta.body.eventos) {
        expect(Object.keys(evento).sort()).toEqual(clavesEventoDTO);
      }
    });

    it.each(['/api/eventos?ciudad=', '/api/eventos?ciudad=%20%20'])(
      '%s → igual que sin filtro (D-10)',
      async (ruta) => {
        const sinFiltro = await get('/api/eventos').expect(200);
        const respuesta = await get(ruta).expect(200);
        expect(respuesta.body).toEqual(sinFiltro.body);
      },
    );

    it('ciudad=Medellín → eventos vacíos', async () => {
      const respuesta = await get('/api/eventos?ciudad=Medell%C3%ADn').expect(
        200,
      );
      expect(respuesta.body).toEqual({
        eventos: [],
        localesDisponibles: true,
        externosDisponibles: true,
      });
    });

    it('ciudad=StubSinExternos → externosDisponibles false', async () => {
      const respuesta = await get('/api/eventos?ciudad=StubSinExternos').expect(
        200,
      );
      expect(respuesta.body.externosDisponibles).toBe(false);
      expect(respuesta.body.localesDisponibles).toBe(true);
    });

    it('ciudad=StubSinLocales → localesDisponibles false', async () => {
      const respuesta = await get('/api/eventos?ciudad=StubSinLocales').expect(
        200,
      );
      expect(respuesta.body.localesDisponibles).toBe(false);
      expect(respuesta.body.externosDisponibles).toBe(true);
    });

    it('ciudad=StubVacioSinExternos → lista vacía y externosDisponibles false', async () => {
      const respuesta = await get(
        '/api/eventos?ciudad=StubVacioSinExternos',
      ).expect(200);
      expect(respuesta.body).toEqual({
        eventos: [],
        localesDisponibles: true,
        externosDisponibles: false,
      });
    });

    it('parámetro desconocido → se ignora', async () => {
      const respuesta = await get('/api/eventos?parametroRaro=1').expect(200);
      expect(respuesta.body.eventos).toHaveLength(3);
    });

    it('rango válido con zona Z codificada → 200', async () => {
      await get(
        '/api/eventos?horarioInicio=2026-12-01T18:00:00Z&horarioFin=2026-12-01T22:00:00%2B00:00',
      ).expect(200);
    });
  });

  describe('503', () => {
    it('ciudad=StubCaido → SERVICIO_NO_DISPONIBLE', async () => {
      const respuesta = await get('/api/eventos?ciudad=StubCaido').expect(503);
      expect(respuesta.body).toEqual({
        codigo: 'SERVICIO_NO_DISPONIBLE',
        mensaje:
          'La búsqueda no está disponible por el momento. Intenta más tarde.',
      });
    });
  });

  describe('400 FILTRO_INVALIDO', () => {
    const motivoPresupuesto = 'debe ser un número sin separadores';
    const motivoFecha = 'debe ser fecha y hora ISO 8601 con zona';

    it('presupuestoMaximo=abc', async () => {
      esperar400(await get('/api/eventos?presupuestoMaximo=abc'), [
        { campo: 'presupuestoMaximo', motivo: motivoPresupuesto },
      ]);
    });

    it('presupuestoMaximo=50.000 (con separador)', async () => {
      esperar400(await get('/api/eventos?presupuestoMaximo=50.000'), [
        { campo: 'presupuestoMaximo', motivo: motivoPresupuesto },
      ]);
    });

    it('presupuestoMaximo=-1 → "no puede ser negativo" (del servicio/stub)', async () => {
      esperar400(await get('/api/eventos?presupuestoMaximo=-1'), [
        { campo: 'presupuestoMaximo', motivo: 'no puede ser negativo' },
      ]);
    });

    it('horarioInicio sin zona', async () => {
      esperar400(await get('/api/eventos?horarioInicio=2026-12-01T18:00'), [
        { campo: 'horarioInicio', motivo: motivoFecha },
      ]);
    });

    it('horarioInicio con fecha imposible', async () => {
      esperar400(
        await get('/api/eventos?horarioInicio=2026-13-40T18:00:00-05:00'),
        [{ campo: 'horarioInicio', motivo: motivoFecha }],
      );
    });

    it('solo horarioInicio válido → rango incompleto', async () => {
      esperar400(
        await get('/api/eventos?horarioInicio=2026-12-01T18:00:00-05:00'),
        [{ campo: 'rangoHorario', motivo: 'rango incompleto' }],
      );
    });

    it('fin anterior al inicio → el fin debe ser posterior al inicio', async () => {
      esperar400(
        await get(
          '/api/eventos?horarioInicio=2026-12-01T22:00:00-05:00&horarioFin=2026-12-01T18:00:00-05:00',
        ),
        [
          {
            campo: 'rangoHorario',
            motivo: 'el fin debe ser posterior al inicio',
          },
        ],
      );
    });

    it('dos campos inválidos → 2 errores', async () => {
      const respuesta = await get(
        '/api/eventos?presupuestoMaximo=abc&horarioFin=x',
      );

      expect(respuesta.status).toBe(400);
      expect(respuesta.body.codigo).toBe('FILTRO_INVALIDO');
      expect(respuesta.body.errores).toHaveLength(2);
      expect(respuesta.body.errores).toEqual(
        expect.arrayContaining([
          { campo: 'presupuestoMaximo', motivo: motivoPresupuesto },
          { campo: 'horarioFin', motivo: motivoFecha },
        ]),
      );
    });

    it('parámetro repetido (ciudad=a&ciudad=b) → error en ciudad', async () => {
      esperar400(await get('/api/eventos?ciudad=a&ciudad=b'), [
        { campo: 'ciudad', motivo: 'debe ser texto' },
      ]);
    });
  });

  it('/api/health sigue respondiendo', async () => {
    await get('/api/health').expect(200);
  });
});
