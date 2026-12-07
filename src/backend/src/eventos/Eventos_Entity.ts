import { ErrorEventoInvalido } from './Eventos_Errores';
import type { HorarioEvento } from './Horario_Evento';

export class Tarifa {
  constructor(
    readonly nombre: string,
    readonly precioCop: number, // pesos COP, NO centavos
    readonly vigente: boolean,
  ) {
    Object.freeze(this);
  }
}

export interface EventoProps {
  id: string; // "LOCAL-12" | "DATOSGOV-a1b2" | "APICOL-45" | "SERPAPI-abc123": el constructor valida el prefijo
  origen: 'LOCAL' | 'EXTERNO';
  titulo: string;
  descripcion: string;
  pais: string;
  departamento: string;
  ciudad: string;
  direccion: string | null;
  horario: HorarioEvento;
  tarifas: Tarifa[];
  capacidadMaxima: number | null; // null = sin aforo limitado (externos, OQ-01)
  cuposDisponibles: number | null;
  estado: 'VIGENTE' | 'NO_VIGENTE';
  urlOficial: string | null;
}

/**
 * Datos de un Evento ya validado: no se pueden modificar después de construirlo.
 * Límite conocido: el horario no se congela (es un objeto de T-07 que comparte quien
 * lo creó), así que sus fechas todavía podrían modificarse por fuera.
 */
export type EventoPropsInmutables = Readonly<Omit<EventoProps, 'tarifas'>> & {
  readonly tarifas: readonly Tarifa[];
};

export class Evento {
  readonly props: EventoPropsInmutables;

  /** Lanza ErrorEventoInvalido con el primer invariante que no se cumpla (C4). */
  constructor(props: EventoProps) {
    validarInvariantes(props);
    // Copia y congela los datos y las tarifas: `readonly` solo existe en TypeScript, y sin
    // esto alguien podría modificarlos después de validar y romper los invariantes.
    // El horario no se congela (ver EventoPropsInmutables).
    this.props = Object.freeze({
      ...props,
      tarifas: Object.freeze([...props.tarifas]),
    });
  }

  /** BR-01: sin aforo limitado siempre hay cupo; si no, debe quedar al menos uno. */
  tieneCupoDisponible(): boolean {
    const { capacidadMaxima, cuposDisponibles } = this.props;
    if (capacidadMaxima === null) return true;
    return cuposDisponibles !== null && cuposDisponibles >= 1;
  }

  /** Menor precioCop entre las tarifas vigentes; null si no hay ninguna vigente. */
  tarifaMinimaVigente(): number | null {
    const precios = this.props.tarifas
      .filter((tarifa) => tarifa.vigente)
      .map((tarifa) => tarifa.precioCop);
    return precios.length === 0 ? null : Math.min(...precios);
  }

  estaVigente(ahora: Date): boolean {
    return (
      this.props.estado === 'VIGENTE' && this.props.horario.estaVigente(ahora)
    );
  }
}

/** Prefijo del id según la fuente del evento (C4, C5 y C6). */
const prefijosPorOrigen: Record<EventoProps['origen'], readonly string[]> = {
  LOCAL: ['LOCAL-'],
  EXTERNO: ['DATOSGOV-', 'APICOL-', 'SERPAPI-'],
};

/**
 * Invariantes de C4, en el orden del contrato. Además de C4 (desviaciones acordadas):
 * - capacidad y cupos deben ser enteros y los precios, números finitos (evita NaN/Infinity
 *   que pueden llegar al convertir DECIMAL de la BD o JSON de las APIs externas);
 * - la capacidad, si existe, debe ser mayor que 0 (igual que el CHECK de la BD, T-09);
 * - el id debe llevar el prefijo de su origen (revisión de T-08), al final para no
 *   cambiar el orden de las cinco condiciones de C4.
 */
function validarInvariantes(p: EventoProps): void {
  const { capacidadMaxima: capacidad, cuposDisponibles: cupos } = p;

  if ((capacidad === null) !== (cupos === null)) {
    throw new ErrorEventoInvalido(
      'capacidadMaxima',
      'capacidadMaxima y cuposDisponibles deben ser ambos nulos o ambos no nulos',
    );
  }

  if (capacidad !== null && cupos !== null) {
    if (!Number.isInteger(capacidad)) {
      throw new ErrorEventoInvalido(
        'capacidadMaxima',
        'debe ser un número entero',
      );
    }
    if (capacidad <= 0) {
      throw new ErrorEventoInvalido('capacidadMaxima', 'debe ser mayor que 0');
    }
    if (!Number.isInteger(cupos)) {
      throw new ErrorEventoInvalido(
        'cuposDisponibles',
        'debe ser un número entero',
      );
    }
    if (cupos < 0 || cupos > capacidad) {
      throw new ErrorEventoInvalido(
        'cuposDisponibles',
        'debe cumplir 0 ≤ cuposDisponibles ≤ capacidadMaxima',
      );
    }
  }

  for (const tarifa of p.tarifas) {
    if (!Number.isFinite(tarifa.precioCop)) {
      throw new ErrorEventoInvalido(
        'tarifas',
        `el precio de "${tarifa.nombre}" debe ser un número finito`,
      );
    }
    if (tarifa.precioCop < 0) {
      throw new ErrorEventoInvalido(
        'tarifas',
        `el precio de "${tarifa.nombre}" no puede ser negativo`,
      );
    }
  }

  if (!p.horario.esValido()) {
    throw new ErrorEventoInvalido('horario', 'el horario no es válido');
  }

  // Un EXTERNO sí puede venir sin tarifas (OQ-01).
  if (p.origen === 'LOCAL' && p.tarifas.length === 0) {
    throw new ErrorEventoInvalido(
      'tarifas',
      'un evento LOCAL debe tener al menos una tarifa',
    );
  }

  const prefijos = prefijosPorOrigen[p.origen];
  const idConPrefijo = prefijos.some(
    (prefijo) => p.id.startsWith(prefijo) && p.id.length > prefijo.length,
  );
  if (!idConPrefijo) {
    throw new ErrorEventoInvalido(
      'id',
      `un evento ${p.origen} debe tener un id que empiece por ${prefijos.join(' o ')}`,
    );
  }
}
