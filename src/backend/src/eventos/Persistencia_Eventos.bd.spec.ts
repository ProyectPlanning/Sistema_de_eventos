import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { DatabaseService } from '../core/Database_Service';
import { HorarioRango } from './Horario_Rango';
import { RepositorioDeEventosPostgres } from './Repositorio_Eventos_Postgres';

/**
 * T-24: pruebas de PERSISTENCIA contra la BD de prueba (Entrega 2, §2.3).
 * Escriben en la BD, por eso solo corren contra la BD de prueba (DB_NAME = eventos_prueba,
 * contenedor db-prueba), nunca contra la de desarrollo:
 *   docker compose --profile pruebas up -d db-prueba   (desde src)
 *   npm run test:bd                                     (desde src/backend; usa .env.prueba)
 * Comprueban el ESTADO GUARDADO: lo que se inserta se recupera con sus campos, y una
 * restricción rechaza un dato inválido sin dejar nada a medias.
 */
cargarEnv('.env');

/** Copia las variables del archivo a process.env sin pisar las que ya existen. */
function cargarEnv(ruta: string): void {
  let contenido: string;
  try {
    contenido = readFileSync(ruta, 'utf8');
  } catch {
    return; // Sin .env se usan las variables del entorno.
  }
  for (const [clave, valor] of Object.entries(parseEnv(contenido))) {
    process.env[clave] ??= valor;
  }
}

const describirConBdDePrueba =
  process.env.PRUEBAS_BD === 'true' && process.env.DB_NAME === 'eventos_prueba'
    ? describe
    : describe.skip;

/** Ciudad que la semilla no usa: así la prueba solo ve lo que ella misma inserta. */
const ciudadDePrueba = 'Tunja';

describirConBdDePrueba(
  'Persistencia de eventos en la BD de prueba (T-24)',
  () => {
    let db: DatabaseService;
    let repositorio: RepositorioDeEventosPostgres;

    beforeAll(() => {
      db = new DatabaseService();
      repositorio = new RepositorioDeEventosPostgres(db);
    });

    afterEach(async () => {
      // ON DELETE CASCADE (01_Esquema.sql) borra también sus tarifas y su horario.
      await db.query('DELETE FROM evento WHERE ciudad = $1', [ciudadDePrueba]);
    });

    afterAll(async () => {
      await db.onModuleDestroy();
    });

    const contar = async (sql: string, params: unknown[] = []) => {
      const { rows } = await db.query(sql, params);
      return Number((rows[0] as { total: string }).total);
    };

    it('un evento guardado se recupera por el repositorio con sus campos', async () => {
      // Arrange: se guardan un evento, su tarifa y su horario (mañana, 2 horas).
      const { rows } = await db.query(
        `INSERT INTO evento (id_organizador, titulo, descripcion, pais, departamento,
                           ciudad, direccion, capacidad_maxima, cupos_disponibles, estado)
       VALUES (1, 'Recital de Poesía', 'Lectura abierta de autores boyacenses.',
               'Colombia', 'Boyacá', $1, 'Plaza de Bolívar', 40, 15, 'VIGENTE')
       RETURNING id_evento`,
        [ciudadDePrueba],
      );
      const idEvento = (rows[0] as { id_evento: number }).id_evento;
      await db.query(
        `INSERT INTO tarifa (id_evento, nombre, precio_cop, vigente)
       VALUES ($1, 'General', 12000, TRUE)`,
        [idEvento],
      );
      await db.query(
        `INSERT INTO horario_evento (id_evento, tipo, fecha_inicio, fecha_fin)
       VALUES ($1, 'RANGO', now() + interval '1 day', now() + interval '1 day 2 hours')`,
        [idEvento],
      );

      // Act: se lee por el mismo camino que usa la búsqueda.
      const eventos = await repositorio.buscarPorCriterios({
        ciudad: ciudadDePrueba,
      });

      // Assert: llega un solo evento, con lo que se guardó.
      expect(eventos).toHaveLength(1);
      const [evento] = eventos;
      expect(evento.props).toMatchObject({
        id: `LOCAL-${idEvento}`,
        origen: 'LOCAL',
        titulo: 'Recital de Poesía',
        departamento: 'Boyacá',
        ciudad: ciudadDePrueba,
        direccion: 'Plaza de Bolívar',
        capacidadMaxima: 40,
        cuposDisponibles: 15,
        estado: 'VIGENTE',
      });
      expect(evento.tarifaMinimaVigente()).toBe(12000); // NUMERIC → number
      expect(evento.props.horario).toBeInstanceOf(HorarioRango);
    });

    it('BR-02: la BD rechaza una tarifa con precio negativo y no guarda nada', async () => {
      // Arrange: E1 (id_evento 1) de la semilla y cuántas tarifas tiene antes.
      const contarTarifasDeE1 = () =>
        contar('SELECT count(*) AS total FROM tarifa WHERE id_evento = 1');
      const antes = await contarTarifasDeE1();

      // Act
      const insercion = db.query(
        `INSERT INTO tarifa (id_evento, nombre, precio_cop, vigente)
       VALUES (1, 'Negativa', -5000, TRUE)`,
      );

      // Assert: CHECK precio_cop >= 0 (sostiene BR-02) y el estado no cambió.
      await expect(insercion).rejects.toMatchObject({
        code: '23514', // check_violation
        constraint: 'ck_tarifa_precio_no_negativo',
      });
      expect(await contarTarifasDeE1()).toBe(antes);
    });

    it('BR-01: la BD rechaza un evento con más cupos que capacidad y no guarda nada', async () => {
      // Arrange
      const contarEventosDePrueba = () =>
        contar('SELECT count(*) AS total FROM evento WHERE ciudad = $1', [
          ciudadDePrueba,
        ]);
      const antes = await contarEventosDePrueba();

      // Act
      const insercion = db.query(
        `INSERT INTO evento (id_organizador, titulo, descripcion, pais, departamento,
                           ciudad, direccion, capacidad_maxima, cupos_disponibles, estado)
       VALUES (1, 'Sobrecupo', 'Más cupos que capacidad.', 'Colombia', 'Boyacá',
               $1, NULL, 10, 11, 'VIGENTE')`,
        [ciudadDePrueba],
      );

      // Assert: CHECK cupos entre 0 y la capacidad (sostiene BR-01) y el estado no cambió.
      await expect(insercion).rejects.toMatchObject({
        code: '23514',
        constraint: 'ck_evento_cupos_en_rango',
      });
      expect(await contarEventosDePrueba()).toBe(antes);
    });
  },
);
