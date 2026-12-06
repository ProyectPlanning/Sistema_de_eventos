import { Logger } from '@nestjs/common';
import { ErrorRepositorio } from './Eventos_Errores';
import { HorarioRango } from './Horario_Rango';
import { HorarioRecurrente } from './Horario_Recurrente';
import {
  type EjecutorConsultas,
  RepositorioDeEventosPostgres,
} from './Repositorio_Eventos_Postgres';

/** Fila como la entrega node-pg para un evento RANGO válido (E1 de la semilla). */
function filaRango(cambios: Record<string, unknown> = {}) {
  return {
    id_evento: 1,
    titulo: 'Concierto Parque',
    descripcion: 'Concierto al aire libre',
    pais: 'Colombia',
    departamento: 'Bogotá D.C.',
    ciudad: 'Bogotá',
    direccion: 'Parque Simón Bolívar',
    capacidad_maxima: 100,
    cupos_disponibles: 30,
    estado: 'VIGENTE',
    tipo: 'RANGO',
    fecha_inicio: new Date('2026-12-05T19:00:00-05:00'),
    fecha_fin: new Date('2026-12-05T21:00:00-05:00'),
    dias_semana: null,
    hora_inicio: null,
    hora_fin: null,
    fecha_limite: null,
    tarifas: [
      { nombre: 'General', precioCop: 20000, vigente: true },
      { nombre: 'VIP', precioCop: 50000, vigente: true },
    ],
    ...cambios,
  };
}

/** Fila de un evento RECURRENTE válido. */
function filaRecurrente(cambios: Record<string, unknown> = {}) {
  return filaRango({
    id_evento: 30,
    tipo: 'RECURRENTE',
    fecha_inicio: null,
    fecha_fin: null,
    dias_semana: ['LUNES', 'MIERCOLES'],
    hora_inicio: '18:00',
    hora_fin: '20:00',
    fecha_limite: '2026-12-31',
    ...cambios,
  });
}

/** Doble de la BD: devuelve las filas dadas (o lanza el error) y registra las llamadas. */
function dbFalsa(respuesta: unknown[] | Error) {
  const llamadas: { text: string; params?: unknown[] }[] = [];
  const db: EjecutorConsultas = {
    query: (text, params) => {
      llamadas.push({ text, params });
      return respuesta instanceof Error
        ? Promise.reject(respuesta)
        : Promise.resolve({ rows: respuesta });
    },
  };
  return { db, llamadas };
}

describe('RepositorioDeEventosPostgres', () => {
  let avisos: jest.SpyInstance;

  beforeEach(() => {
    avisos = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    avisos.mockRestore();
  });

  describe('parámetros de la consulta', () => {
    it('envía país, departamento, ciudad y presupuesto en ese orden', async () => {
      const { db, llamadas } = dbFalsa([]);
      await new RepositorioDeEventosPostgres(db).buscarPorCriterios(
        { pais: 'Colombia', departamento: 'Bogotá D.C.', ciudad: 'Bogotá' },
        30000,
      );

      expect(llamadas).toHaveLength(1);
      expect(llamadas[0].params).toEqual([
        'Colombia',
        'Bogotá D.C.',
        'Bogotá',
        30000,
      ]);
    });

    it('sin parámetros envía NULL en todos (no filtra)', async () => {
      const { db, llamadas } = dbFalsa([]);
      await new RepositorioDeEventosPostgres(db).buscarPorCriterios();

      expect(llamadas[0].params).toEqual([null, null, null, null]);
    });

    it('un campo de zona vacío o con solo espacios cuenta como ausente', async () => {
      const { db, llamadas } = dbFalsa([]);
      await new RepositorioDeEventosPostgres(db).buscarPorCriterios({
        pais: '',
        ciudad: '   ',
      });

      expect(llamadas[0].params).toEqual([null, null, null, null]);
    });

    it('un presupuesto de 0 sí filtra (no se confunde con ausente)', async () => {
      const { db, llamadas } = dbFalsa([]);
      await new RepositorioDeEventosPostgres(db).buscarPorCriterios({}, 0);

      expect(llamadas[0].params).toEqual([null, null, null, 0]);
    });

    it('los valores del usuario no van dentro del texto SQL', async () => {
      const { db, llamadas } = dbFalsa([]);
      await new RepositorioDeEventosPostgres(db).buscarPorCriterios({
        ciudad: "Bogotá'; DROP TABLE evento; --",
      });

      expect(llamadas[0].text).not.toContain('DROP TABLE');
    });
  });

  describe('conversión de filas a Evento', () => {
    it('convierte un evento RANGO con id LOCAL-<id_evento> y sin enlace oficial', async () => {
      const { db } = dbFalsa([filaRango()]);
      const [evento] = await new RepositorioDeEventosPostgres(
        db,
      ).buscarPorCriterios();

      expect(evento.props).toMatchObject({
        id: 'LOCAL-1',
        origen: 'LOCAL',
        titulo: 'Concierto Parque',
        ciudad: 'Bogotá',
        capacidadMaxima: 100,
        cuposDisponibles: 30,
        estado: 'VIGENTE',
        urlOficial: null,
      });
      expect(evento.props.horario).toBeInstanceOf(HorarioRango);
      expect((evento.props.horario as HorarioRango).inicio).toEqual(
        new Date('2026-12-05T19:00:00-05:00'),
      );
    });

    it('convierte el precio que llega como texto (NUMERIC) a number', async () => {
      const { db } = dbFalsa([
        filaRango({
          tarifas: [
            { nombre: 'General', precioCop: '20000.00', vigente: true },
            { nombre: 'Preventa', precioCop: '15000.50', vigente: false },
          ],
        }),
      ]);
      const [evento] = await new RepositorioDeEventosPostgres(
        db,
      ).buscarPorCriterios();

      expect(evento.props.tarifas.map((t) => t.precioCop)).toEqual([
        20000, 15000.5,
      ]);
      expect(evento.props.tarifas[1].vigente).toBe(false);
      expect(evento.tarifaMinimaVigente()).toBe(20000);
    });

    it('convierte un evento RECURRENTE con horas HH:mm y fecha límite', async () => {
      const { db } = dbFalsa([filaRecurrente()]);
      const [evento] = await new RepositorioDeEventosPostgres(
        db,
      ).buscarPorCriterios();

      expect(evento.props.id).toBe('LOCAL-30');
      expect(evento.props.horario).toBeInstanceOf(HorarioRecurrente);
      expect(evento.props.horario).toMatchObject({
        diasSemana: ['LUNES', 'MIERCOLES'],
        horaInicio: '18:00',
        horaFin: '20:00',
        fechaLimite: '2026-12-31',
      });
    });

    it('mantiene el orden de las filas', async () => {
      const { db } = dbFalsa([
        filaRango({ id_evento: 3 }),
        filaRango({ id_evento: 4 }),
      ]);
      const eventos = await new RepositorioDeEventosPostgres(
        db,
      ).buscarPorCriterios();

      expect(eventos.map((e) => e.props.id)).toEqual(['LOCAL-3', 'LOCAL-4']);
    });
  });

  describe('filas que no cumplen los invariantes de Evento', () => {
    it.each([
      ['un LOCAL sin tarifas', { tarifas: [] }],
      ['un RANGO sin fechas', { fecha_inicio: null, fecha_fin: null }],
      [
        'un precio que no es número',
        {
          tarifas: [{ nombre: 'General', precioCop: 'abc', vigente: true }],
        },
      ],
    ])(
      'descarta %s, avisa en el log y devuelve las demás',
      async (_caso, cambios) => {
        const { db } = dbFalsa([
          filaRango({ id_evento: 1 }),
          filaRango({ id_evento: 2, ...cambios }),
          filaRango({ id_evento: 3 }),
        ]);
        const eventos = await new RepositorioDeEventosPostgres(
          db,
        ).buscarPorCriterios();

        expect(eventos.map((e) => e.props.id)).toEqual(['LOCAL-1', 'LOCAL-3']);
        expect(avisos).toHaveBeenCalledTimes(1);
        expect(avisos.mock.calls[0][0]).toContain('LOCAL-2');
      },
    );
  });

  describe('resultados y errores', () => {
    it('sin filas devuelve una lista vacía (éxito, no error)', async () => {
      const { db } = dbFalsa([]);

      await expect(
        new RepositorioDeEventosPostgres(db).buscarPorCriterios(),
      ).resolves.toEqual([]);
    });

    it('si la BD falla lanza ErrorRepositorio con la causa original (Exc. C)', async () => {
      const causa = new Error('canceling statement due to statement timeout');
      const { db } = dbFalsa(causa);

      const error: unknown = await new RepositorioDeEventosPostgres(db)
        .buscarPorCriterios()
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ErrorRepositorio);
      expect((error as ErrorRepositorio).causaOriginal).toBe(causa);
    });
  });
});
