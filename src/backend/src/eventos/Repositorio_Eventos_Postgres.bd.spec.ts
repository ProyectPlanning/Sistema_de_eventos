import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { DatabaseService } from '../core/Database_Service';
import type { DiaSemana, ZonaGeograficaDTO } from './Eventos_Dto';
import { ErrorRepositorio } from './Eventos_Errores';
import { HorarioRango } from './Horario_Rango';
import { HorarioRecurrente } from './Horario_Recurrente';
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

/** Bogotá sin presupuesto: E1–E4 y los horarios especiales de T-18 (23–28). */
const bogotaSinPresupuesto = [...ids(1, 4), ...ids(23, 28)];

const diasSemana: DiaSemana[] = [
  'DOMINGO',
  'LUNES',
  'MARTES',
  'MIERCOLES',
  'JUEVES',
  'VIERNES',
  'SABADO',
];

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
    [
      '(bogota) = (Bogotá)',
      { ciudad: 'bogota' },
      undefined,
      bogotaSinPresupuesto,
    ],
    [
      '("  BOGOTÁ  ") = (Bogotá)',
      { ciudad: '  BOGOTÁ  ' },
      undefined,
      bogotaSinPresupuesto,
    ],
    [
      'zona completa como la envía el frontend',
      { pais: 'Colombia', departamento: 'Bogotá D.C.', ciudad: 'Bogotá' },
      undefined,
      bogotaSinPresupuesto,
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
      [...ids(1, 21), ...ids(23, 28)],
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

  describe('horarios especiales de T-18 (eventos 23–28)', () => {
    let hoy: string; // día en que se cargó la semilla, 'YYYY-MM-DD' en Bogotá

    /** Instante de "hoy + dias" a la hora dada, en Bogotá (igual que pg_temp.en_bogota). */
    const enBogota = (dias: number, hora: string): Date => {
      const instante = new Date(`${hoy}T${hora}:00-05:00`);
      instante.setUTCDate(instante.getUTCDate() + dias);
      return instante;
    };
    const fecha = (dias: number) =>
      enBogota(dias, '12:00').toISOString().slice(0, 10);
    const dia = (dias: number) =>
      diasSemana[enBogota(dias, '12:00').getUTCDay()];

    beforeAll(async () => {
      // Se toma la fecha de la semilla (no la de hoy) para que la prueba no
      // dependa del día en que se corre: E1 empieza "hoy" a las 19:00.
      const { rows } = await db.query(
        `SELECT (fecha_inicio AT TIME ZONE 'America/Bogota')::date::text AS hoy
           FROM horario_evento WHERE id_evento = 1`,
      );
      hoy = (rows[0] as { hoy: string }).hoy;
    });

    const buscarEnBogota = async (id: string) => {
      const eventos = await repositorio.buscarPorCriterios({
        ciudad: 'Bogotá',
      });
      const evento = eventos.find((e) => e.props.id === id);
      if (!evento) throw new Error(`No llegó ${id}`);
      return evento;
    };

    it('los RECURRENTE llegan completos: días, horas HH:mm y fecha límite', async () => {
      const yoga = await buscarEnBogota('LOCAL-27');
      const jazz = await buscarEnBogota('LOCAL-28');

      expect(yoga.props.horario).toBeInstanceOf(HorarioRecurrente);
      expect(yoga.props.horario.aDTO()).toEqual({
        tipo: 'RECURRENTE',
        diasSemana: [dia(1)],
        horaInicio: '19:00',
        horaFin: '21:00',
        fechaLimite: fecha(30),
      });
      expect(jazz.props.horario.aDTO()).toMatchObject({
        diasSemana: [dia(0)],
        horaInicio: '23:00',
        horaFin: '02:00', // termina al día siguiente (C3)
      });
    });

    it.each<[string, string, [number, string, number, string]]>([
      ['LOCAL-23', 'nocturno 22:00 → 04:00', [0, '20:00', 1, '02:00']],
      ['LOCAL-24', 'termina a las 18:00', [0, '15:00', 0, '17:00']],
      ['LOCAL-25', 'varios días', [1, '12:00', 1, '14:00']],
      ['LOCAL-26', 'recurrente hoy 14:00–16:00', [0, '15:00', 0, '17:00']],
      ['LOCAL-27', 'recurrente mañana', [1, '18:00', 1, '22:00']],
      ['LOCAL-28', 'recurrente 23:00–02:00', [1, '00:30', 1, '01:30']],
    ])(
      '%s (%s) no se solapa con hoy 18:00–22:00 pero sí con su rango propio',
      async (id, _caso, [diaInicio, horaInicio, diaFin, horaFin]) => {
        const { horario } = (await buscarEnBogota(id)).props;

        expect(
          horario.coincideConRango(enBogota(0, '18:00'), enBogota(0, '22:00')),
        ).toBe(false);
        expect(
          horario.coincideConRango(
            enBogota(diaInicio, horaInicio),
            enBogota(diaFin, horaFin),
          ),
        ).toBe(true);
      },
    );

    it('AC.1.1 con la semilla (Bogotá, 50000, hoy 18:00–22:00) → solo E1 y E3', async () => {
      // Mismas reglas que aplica el servicio, salvo la vigencia (depende de la hora).
      const eventos = await repositorio.buscarPorCriterios(
        { ciudad: 'Bogotá' },
        50000,
      );
      const resultado = eventos.filter(
        (e) =>
          e.tieneCupoDisponible() &&
          (e.tarifaMinimaVigente() ?? Infinity) <= 50000 &&
          e.props.horario.coincideConRango(
            enBogota(0, '18:00'),
            enBogota(0, '22:00'),
          ),
      );

      expect(resultado.map((e) => e.props.id)).toEqual(['LOCAL-1', 'LOCAL-3']);
    });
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
