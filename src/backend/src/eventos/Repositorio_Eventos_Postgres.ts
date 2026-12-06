import { Logger } from '@nestjs/common';
import type { DiaSemana, ZonaGeograficaDTO } from './Eventos_Dto';
import { Evento, Tarifa } from './Eventos_Entity';
import { ErrorRepositorio } from './Eventos_Errores';
import { IRepositorioDeEventos } from './Eventos_Repository';
import type { HorarioEvento } from './Horario_Evento';
import { HorarioRango } from './Horario_Rango';
import { HorarioRecurrente } from './Horario_Recurrente';

/** Lo único que el repositorio necesita de la BD. DatabaseService ya lo cumple. */
export interface EjecutorConsultas {
  query(text: string, params?: unknown[]): Promise<{ rows: unknown[] }>;
}

/** Una fila de la consulta: un evento con su horario y sus tarifas (en JSON). */
interface FilaEvento {
  id_evento: number;
  titulo: string;
  descripcion: string;
  pais: string;
  departamento: string;
  ciudad: string;
  direccion: string | null;
  capacidad_maxima: number | null;
  cupos_disponibles: number | null;
  estado: 'VIGENTE' | 'NO_VIGENTE';
  tipo: 'RANGO' | 'RECURRENTE';
  fecha_inicio: Date | null; // TIMESTAMPTZ: node-pg ya lo entrega como Date
  fecha_fin: Date | null;
  dias_semana: DiaSemana[] | null;
  hora_inicio: string | null; // 'HH:mm' (to_char en la consulta)
  hora_fin: string | null;
  fecha_limite: string | null; // 'YYYY-MM-DD' (::text en la consulta)
  tarifas: { nombre: string; precioCop: number | string; vigente: boolean }[];
}

/**
 * Compara sin mayúsculas, tildes ni espacios en los extremos (C5).
 * Usa translate y no la extensión unaccent, que quizá no se pueda instalar en la BD del profesor.
 */
function normalizado(expresion: string): string {
  return `lower(translate(btrim(${expresion}), 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunAEIOUUN'))`;
}

/** Un campo de zona ausente (NULL) no filtra; si viene, debe ser igual a la columna. */
function filtroZona(columna: string, parametro: string): string {
  return `(${parametro}::text IS NULL OR ${normalizado(`e.${columna}`)} = ${normalizado(`${parametro}::text`)})`;
}

/**
 * C5: eventos LOCAL con estado VIGENTE, filtrados por zona ($1 país, $2 departamento,
 * $3 ciudad) y presupuesto ($4: al menos una tarifa vigente con precio ≤ presupuesto).
 * No aplica BR-01, horario ni vencimiento: eso lo decide el servicio.
 * Los valores del usuario van siempre como parámetros, nunca dentro del texto SQL.
 */
const consultaEventos = `
SELECT
  e.id_evento, e.titulo, e.descripcion, e.pais, e.departamento, e.ciudad,
  e.direccion, e.capacidad_maxima, e.cupos_disponibles, e.estado,
  h.tipo, h.fecha_inicio, h.fecha_fin, h.dias_semana,
  to_char(h.hora_inicio, 'HH24:MI') AS hora_inicio,
  to_char(h.hora_fin, 'HH24:MI') AS hora_fin,
  h.fecha_limite::text AS fecha_limite,
  COALESCE(
    (SELECT json_agg(
              json_build_object(
                'nombre', t.nombre, 'precioCop', t.precio_cop, 'vigente', t.vigente
              ) ORDER BY t.id_tarifa)
       FROM tarifa t
      WHERE t.id_evento = e.id_evento),
    '[]'::json
  ) AS tarifas
FROM evento e
JOIN horario_evento h ON h.id_evento = e.id_evento
WHERE e.estado = 'VIGENTE'
  AND ${filtroZona('pais', '$1')}
  AND ${filtroZona('departamento', '$2')}
  AND ${filtroZona('ciudad', '$3')}
  AND ($4::numeric IS NULL OR EXISTS (
        SELECT 1
          FROM tarifa tp
         WHERE tp.id_evento = e.id_evento
           AND tp.vigente
           AND tp.precio_cop <= $4::numeric))
ORDER BY e.id_evento`;

export class RepositorioDeEventosPostgres extends IRepositorioDeEventos {
  private readonly logger = new Logger('RepositorioDeEventos');

  constructor(private readonly db: EjecutorConsultas) {
    super();
  }

  /** Lanza ErrorRepositorio si la BD falla o tarda demasiado (Exc. C); sin resultados → []. */
  async buscarPorCriterios(
    zona?: ZonaGeograficaDTO,
    presupuestoMax?: number,
  ): Promise<Evento[]> {
    const parametros = [
      campoOpcional(zona?.pais),
      campoOpcional(zona?.departamento),
      campoOpcional(zona?.ciudad),
      presupuestoMax ?? null,
    ];

    let filas: unknown[];
    try {
      ({ rows: filas } = await this.db.query(consultaEventos, parametros));
    } catch (error) {
      throw new ErrorRepositorio(
        'No se pudieron consultar los eventos locales',
        error,
      );
    }

    // Una fila que no cumple los invariantes de Evento se descarta: si se lanzara
    // el error, una sola fila mala dejaría sin eventos locales toda la búsqueda.
    const eventos: Evento[] = [];
    for (const fila of filas as FilaEvento[]) {
      try {
        eventos.push(aEvento(fila));
      } catch (error) {
        this.logger.warn(
          `Se descarta el evento LOCAL-${fila.id_evento}: ${(error as Error).message}`,
        );
      }
    }
    return eventos;
  }
}

/** undefined, '' o solo espacios cuentan como "sin filtro" (NULL en la consulta). */
function campoOpcional(valor?: string): string | null {
  return valor === undefined || valor.trim() === '' ? null : valor;
}

function aEvento(fila: FilaEvento): Evento {
  return new Evento({
    id: `LOCAL-${fila.id_evento}`,
    origen: 'LOCAL',
    titulo: fila.titulo,
    descripcion: fila.descripcion,
    pais: fila.pais,
    departamento: fila.departamento,
    ciudad: fila.ciudad,
    direccion: fila.direccion,
    horario: aHorario(fila),
    // NUMERIC puede llegar como texto ('20000.00'): se convierte a number (C5).
    tarifas: fila.tarifas.map(
      (tarifa) =>
        new Tarifa(tarifa.nombre, Number(tarifa.precioCop), tarifa.vigente),
    ),
    capacidadMaxima: fila.capacidad_maxima,
    cuposDisponibles: fila.cupos_disponibles,
    estado: fila.estado,
    urlOficial: null, // la tabla evento no guarda enlace oficial
  });
}

/** Si faltan datos del horario, este queda inválido y el constructor de Evento lo rechaza. */
function aHorario(fila: FilaEvento): HorarioEvento {
  if (fila.tipo === 'RANGO') {
    return new HorarioRango(fila.fecha_inicio as Date, fila.fecha_fin as Date);
  }
  return new HorarioRecurrente(
    fila.dias_semana ?? [],
    fila.hora_inicio ?? '',
    fila.hora_fin ?? '',
    fila.fecha_limite ?? '',
  );
}
