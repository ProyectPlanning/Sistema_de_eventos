import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { Evento } from './../src/eventos/Eventos_Entity';
import { HorarioRango } from './../src/eventos/Horario_Rango';
import { IProveedorEventosExternos } from './../src/eventos/Proveedor_Eventos_Externos';
import { StubProveedorExterno } from './../src/eventos/stubs/Stub_Proveedor_Externo';

/**
 * T-19: Exc. C (y Exc. D) de punta a punta, con las implementaciones REALES:
 * HTTP → ControladorDeEventos → ConsultadorEventos → RepositorioDeEventosPostgres → pg.
 *
 * La BD "apagada" se simula apuntando a 127.0.0.1:1, donde nadie escucha: la conexión
 * se rechaza al instante. Por eso esta prueba no necesita Docker y corre siempre
 * (sin PRUEBAS_BD). Solo el proveedor externo se reemplaza por un doble (nunca SerpApi).
 */

/** Pone variables de entorno y devuelve una función que deja todo como estaba. */
function cambiarEntorno(valores: Record<string, string>): () => void {
  const originales = Object.fromEntries(
    Object.keys(valores).map((clave) => [clave, process.env[clave]]),
  );
  Object.assign(process.env, valores);
  return () => {
    for (const [clave, valor] of Object.entries(originales)) {
      if (valor === undefined) delete process.env[clave];
      else process.env[clave] = valor;
    }
  };
}

/** App con las implementaciones reales y la BD "apagada" (puerto 1: nadie escucha). */
async function crearAppConBdCaida(
  proveedor: IProveedorEventosExternos,
): Promise<INestApplication<App>> {
  const restaurar = cambiarEntorno({
    DB_HOST: '127.0.0.1',
    DB_PORT: '1',
    USAR_STUBS: 'false',
  });
  try {
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(IProveedorEventosExternos)
      .useValue(proveedor)
      .compile();
    const app = modulo.createNestApplication({ logger: false });
    app.setGlobalPrefix('api');
    await app.init();
    return app;
  } finally {
    restaurar(); // DatabaseService ya leyó las variables al crearse
  }
}

/** Evento externo de mañana: el servicio real lo considera vigente. */
function eventoExternoDeManana(): Evento {
  const inicio = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const fin = new Date(inicio.getTime() + 2 * 60 * 60 * 1000);
  return new Evento({
    id: 'SERPAPI-exc-c',
    origen: 'EXTERNO',
    titulo: 'Concierto externo',
    descripcion: 'Evento de prueba del proveedor externo',
    pais: 'Colombia',
    departamento: 'Valle del Cauca',
    ciudad: 'Cali',
    direccion: null,
    horario: new HorarioRango(inicio, fin),
    tarifas: [],
    capacidadMaxima: null,
    cuposDisponibles: null,
    estado: 'VIGENTE',
    urlOficial: null,
  });
}

describe('Exc. C y D de punta a punta (T-19)', () => {
  let app: INestApplication<App>;

  afterEach(async () => {
    await app.close();
  });

  it('Exc. C: BD caída y externos ok → 200 con los externos y localesDisponibles false', async () => {
    // Arrange: la BD no responde; el proveedor externo devuelve un evento vigente.
    app = await crearAppConBdCaida(
      new StubProveedorExterno('ok', [eventoExternoDeManana()]),
    );

    // Act
    const respuesta = await request(app.getHttpServer()).get(
      '/api/eventos?ciudad=Cali',
    );

    // Assert: el sistema no se cae; responde con lo que sí pudo consultar.
    expect(respuesta.status).toBe(200);
    expect(respuesta.body.localesDisponibles).toBe(false);
    expect(respuesta.body.externosDisponibles).toBe(true);
    expect(respuesta.body.eventos.map((e: { id: string }) => e.id)).toEqual([
      'SERPAPI-exc-c',
    ]);
  });

  it('Exc. D: BD caída y externos caídos → 503 SERVICIO_NO_DISPONIBLE', async () => {
    // Arrange: fallan las dos fuentes.
    app = await crearAppConBdCaida(new StubProveedorExterno('falla'));

    // Act
    const respuesta = await request(app.getHttpServer()).get('/api/eventos');

    // Assert
    expect(respuesta.status).toBe(503);
    expect(respuesta.body.codigo).toBe('SERVICIO_NO_DISPONIBLE');
  });
});
