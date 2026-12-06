import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { DatabaseService } from '../core/Database_Service';
import type { ZonaGeograficaDTO } from './Eventos_Dto';
import { ErrorRepositorio } from './Eventos_Errores';
import { HorarioRango } from './Horario_Rango';
import { RepositorioDeEventosPostgres } from './Repositorio_Eventos_Postgres';

/**
 * Prueba de integración contra la BD real con la semilla de T-09 (tabla de ejemplos de C5).
 * Se salta salvo que PRUEBAS_BD=true, para no romper `npm test` a quien no tenga la BD.
 * Usa las variables DB_* de backend/.env (las mismas de `npm run start:dev`).
 * Necesita la semilla sin cambios; las fechas no importan porque el repositorio no filtra por horario.
 */
cargarEnv('.env');

/**
 * Copia las variables del archivo a process.env sin pisar las que ya existen.
 * No se usa process.loadEnvFile: dentro de Jest escribe en el process.env real
 * y no en el de la prueba, así que las variables no llegarían a DatabaseService.
 */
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

const describirConBd =
  process.env.PRUEBAS_BD === 'true' ? describe : describe.skip;

const ids = (desde: number, hasta: number) =>
  Array.from({ length: hasta - desde + 1 }, (_, i) => `LOCAL-${desde + i}`);

describirConBd('RepositorioDeEventosPostgres contra la BD (C5)', () => {
  let db: DatabaseService;
  let repositorio: RepositorioDeEventosPostgres;

  beforeAll(() => {
    db = new DatabaseService();
    repositorio = new RepositorioDeEventosPostgres(db);
  });

  afterAll(async () => {
    await db.onModuleDestroy();
  });

  it.each<
    [string, ZonaGeograficaDTO | undefined, number | undefined, string[]]
  >([
    [
      '(Bogotá, 30000) → E1, E3, E4',
      { ciudad: 'Bogotá' },
      30000,
      ['LOCAL-1', 'LOCAL-3', 'LOCAL-4'],
    ],
    [
      '(Bogotá, 40000) → E1–E4 (E2 vuelve)',
      { ciudad: 'Bogotá' },
      40000,
      ids(1, 4),
    ],
    ['(Medellín, 10000) → []', { ciudad: 'Medellín' }, 10000, []],
    ['(bogota) = (Bogotá)', { ciudad: 'bogota' }, undefined, ids(1, 4)],
    [
      '("  BOGOTÁ  ") = (Bogotá)',
      { ciudad: '  BOGOTÁ  ' },
      undefined,
      ids(1, 4),
    ],
    [
      'zona completa como la envía el frontend',
      { pais: 'Colombia', departamento: 'Bogotá D.C.', ciudad: 'Bogotá' },
      undefined,
      ids(1, 4),
    ],
    ['(Cali) → 15 eventos', { ciudad: 'Cali' }, undefined, ids(6, 20)],
    [
      '(Cali, 0) → solo los gratuitos (8 y 11)',
      { ciudad: 'Cali' },
      0,
      ['LOCAL-8', 'LOCAL-11'],
    ],
    [
      '(Cali, 50000) → sin el 16: su tarifa de 50000 no está vigente',
      { ciudad: 'Cali' },
      50000,
      [
        'LOCAL-6',
        'LOCAL-7',
        'LOCAL-8',
        'LOCAL-9',
        'LOCAL-11',
        'LOCAL-12',
        'LOCAL-13',
        'LOCAL-14',
        'LOCAL-15',
        'LOCAL-17',
        'LOCAL-18',
        'LOCAL-19',
        'LOCAL-20',
      ],
    ],
    [
      'sin parámetros → todos los VIGENTE (no el 22, NO_VIGENTE)',
      undefined,
      undefined,
      ids(1, 21),
    ],
  ])('%s', async (_caso, zona, presupuesto, esperados) => {
    const eventos = await repositorio.buscarPorCriterios(zona, presupuesto);
    expect(eventos.map((e) => e.props.id)).toEqual(esperados);
  });

  it('E1 trae todas sus tarifas como number y su HorarioRango', async () => {
    const [e1] = await repositorio.buscarPorCriterios({ ciudad: 'Bogotá' });

    expect(e1.props.tarifas.map((t) => [t.nombre, t.precioCop])).toEqual([
      ['General', 20000],
      ['VIP', 50000],
    ]);
    expect(e1.props.horario).toBeInstanceOf(HorarioRango);
    expect(e1.props.capacidadMaxima).toBe(100);
    expect(e1.props.cuposDisponibles).toBe(30);
  });

  it('una consulta de más de 2 s se cancela (statement_timeout)', async () => {
    await expect(db.query('SELECT pg_sleep(3)')).rejects.toThrow(
      /statement timeout/,
    );
  });

  it('si la BD no responde lanza ErrorRepositorio (Exc. C)', async () => {
    const puertoOriginal = process.env.DB_PORT;
    process.env.DB_PORT = '1'; // nadie escucha ahí: la conexión falla
    const dbCaida = new DatabaseService();
    process.env.DB_PORT = puertoOriginal;

    await expect(
      new RepositorioDeEventosPostgres(dbCaida).buscarPorCriterios(),
    ).rejects.toBeInstanceOf(ErrorRepositorio);
    await dbCaida.onModuleDestroy();
  });
});
