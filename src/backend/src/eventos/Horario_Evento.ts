import type { DiaSemana, HorarioDTO } from './Eventos_Dto';

export const DIAS_SEMANA: readonly DiaSemana[] = [
  'LUNES',
  'MARTES',
  'MIERCOLES',
  'JUEVES',
  'VIERNES',
  'SABADO',
  'DOMINGO',
];

// ───────────────────────── utilidades de zona horaria ─────────────────────────

const MS_MINUTO = 60_000;
const MS_DIA = 86_400_000;
/** Bogotá = UTC-05:00 → hora UTC = hora local + 5 h. */
const OFFSET_BOGOTA_MS = 5 * 60 * MS_MINUTO;

/** Índice de día de semana de JS (0 = domingo) para cada DiaSemana. */
export const INDICE_DIA: Record<DiaSemana, number> = {
  DOMINGO: 0,
  LUNES: 1,
  MARTES: 2,
  MIERCOLES: 3,
  JUEVES: 4,
  VIERNES: 5,
  SABADO: 6,
};
const REGEX_HORA = /^([01]\d|2[0-3]):([0-5]\d)$/;
const REGEX_FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Número de día (días desde 1970-01-01) según el calendario de Bogotá. */
export function diaBogota(fecha: Date): number {
  return Math.floor((fecha.getTime() - OFFSET_BOGOTA_MS) / MS_DIA);
}
/** Día de la semana (0 = domingo) de un número de día. 1970-01-01 fue jueves. */
export function diaDeSemana(dia: number): number {
  return (((dia + 4) % 7) + 7) % 7;
}
/** Instante UTC (ms) correspondiente a `minutos` después de la medianoche de Bogotá del día `dia`. */
export function instante(dia: number, minutos: number): number {
  return dia * MS_DIA + minutos * MS_MINUTO + OFFSET_BOGOTA_MS;
}
export function minutosDeHora(hora: string): number | null {
  const m = REGEX_HORA.exec(hora);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}
/** Número de día de una fecha YYYY-MM-DD, o null si no es una fecha real. */
export function diaDeFecha(fecha: string): number | null {
  const m = REGEX_FECHA.exec(fecha);
  if (!m) return null;
  const [anio, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const ms = Date.UTC(anio, mes - 1, dia);
  const d = new Date(ms);
  if (d.getUTCFullYear() !== anio || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) {
    return null; // p. ej. 2026-02-30
  }
  return ms / MS_DIA;
}
export function esFechaValida(fecha: unknown): fecha is Date {
  return fecha instanceof Date && !Number.isNaN(fecha.getTime());
}
/** Formatea un instante como ISO 8601 en hora de Bogotá: 2026-12-01T19:00:00-05:00 */
export function aIsoBogota(fecha: Date): string {
  const local = new Date(fecha.getTime() - OFFSET_BOGOTA_MS);
  return local.toISOString().slice(0, 19) + '-05:00';
}
/** Solapamiento estricto (D-08): tocarse en el borde no cuenta. */
export function seSolapan(inicioA: number, finA: number, inicioB: number, finB: number): boolean {
  return inicioA < finB && finA > inicioB;
}
export abstract class HorarioEvento {
  abstract readonly tipo: 'RANGO' | 'RECURRENTE';
  abstract esValido(): boolean;
  abstract estaVigente(ahora: Date): boolean;
  abstract coincideConRango(inicio: Date, fin: Date): boolean; // T13 / T14
  abstract aDTO(): HorarioDTO;
}