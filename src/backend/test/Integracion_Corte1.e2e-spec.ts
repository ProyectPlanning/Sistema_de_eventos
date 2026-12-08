import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { IProveedorEventosExternos } from './../src/eventos/Proveedor_Eventos_Externos';

/**
 * T-12: prueba de integración del corte 1 contra PostgreSQL real.
 * HTTP → ControladorDeEventos → ConsultadorEventos (real) → RepositorioDeEventosPostgres → BD.
 *
 * - Se salta salvo que PRUEBAS_BD=true (igual que Repositorio_Eventos_Postgres.bd.spec.ts).
 * - Usa las variables DB_* de backend/.env.
 * - Necesita la semilla de T-09 cargada HOY: los eventos de Cali están en los 15 días siguientes
 *   a la carga. Si la semilla es vieja, vuelve a ejecutar 02_Semilla.sql.
 * - SerpApi se reemplaza por un proveedor vacío: sus resultados cambian cada día y gastan cuota.
 *   Aquí se verifica la integración con la BD; el adaptador tiene sus propias pruebas (T-11).
 */
cargarEnv('.env');

function cargarEnv(ruta: string): void {
  let contenido: string;
  try {
    contenido = readFileSync(ruta, 'utf8');
  } catch {
    return;
  }
  for (const [clave, valor] of Object.entries(parseEnv(contenido))) {
    process.env[clave] ??= valor;
  }
}

const describirConBd =
  process.env.PRUEBAS_BD === 'true' ? describe : describe.skip;

describirConBd('Corte 1 integrado contra la BD (T-12)', () => {
  let app: INestApplication<App>;
  const usarStubsOriginal = process.env.USAR_STUBS;

  beforeAll(async () => {
    process.env.USAR_STUBS = 'false'; // implementaciones reales
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(IProveedorEventosExternos)
      .useValue({ obtenerEventosExternos: async () => [] })
      .compile();

    app = modulo.createNestApplication({ logger: false });
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    if (usarStubsOriginal === undefined) delete process.env.USAR_STUBS;
    else process.env.USAR_STUBS = usarStubsOriginal;
  });

  const get = (ruta: string) => request(app.getHttpServer()).get(ruta);
  const ids = (cuerpo: { eventos: { id: string }[] }) =>
    cuerpo.eventos.map((e) => e.id);

  it('GET /api/health → la BD responde', async () => {
    const respuesta = await get('/api/health').expect(200);
    expect(respuesta.body.database).toBe('ok');
  });

  it('AC.1.4: solo ciudad=Cali → los 15 eventos de Cali, ordenados por tarifa', async () => {
    // Arrange: semilla con 15 eventos futuros en Cali (LOCAL-6 … LOCAL-20).
    // Act
    const respuesta = await get('/api/eventos?ciudad=Cali').expect(200);

    // Assert
    const esperados = Array.from({ length: 15 }, (_, i) => `LOCAL-${i + 6}`);
    expect(ids(respuesta.body).sort()).toEqual(esperados.sort());
    const tarifas = respuesta.body.eventos.map(
      (e: { tarifaMinimaCop: number }) => e.tarifaMinimaCop,
    );
    expect(tarifas).toEqual([...tarifas].sort((a, b) => a - b));
    expect(respuesta.body.localesDisponibles).toBe(true);
  });

  it('AC.1.3: ciudad=Cali y presupuesto 0 → solo los gratuitos', async () => {
    const respuesta = await get(
      '/api/eventos?ciudad=Cali&presupuestoMaximo=0',
    ).expect(200);

    expect(ids(respuesta.body).sort()).toEqual(['LOCAL-11', 'LOCAL-8']);
    for (const evento of respuesta.body.eventos) {
      expect(evento.tarifaMinimaCop).toBe(0);
    }
  });

  it('AC.1.2: ciudad=Medellín y presupuesto 10000 → sin coincidencias (200, lista vacía)', async () => {
    const respuesta = await get(
      '/api/eventos?ciudad=Medell%C3%ADn&presupuestoMaximo=10000',
    ).expect(200);

    expect(respuesta.body).toEqual({
      eventos: [],
      localesDisponibles: true,
      externosDisponibles: true,
    });
  });

  it('vigencia: Barranquilla → vacío (21 terminó ayer, 22 está NO_VIGENTE)', async () => {
    const respuesta = await get('/api/eventos?ciudad=Barranquilla').expect(200);
    expect(respuesta.body.eventos).toEqual([]);
  });

  it('Exc. A: presupuesto negativo → 400 FILTRO_INVALIDO', async () => {
    const respuesta = await get('/api/eventos?presupuestoMaximo=-1').expect(
      400,
    );
    expect(respuesta.body).toEqual({
      codigo: 'FILTRO_INVALIDO',
      errores: [
        { campo: 'presupuestoMaximo', motivo: 'no puede ser negativo' },
      ],
    });
  });
});
