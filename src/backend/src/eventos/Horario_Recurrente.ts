import type { DiaSemana, HorarioDTO } from './Eventos_Dto';
import {
  seSolapan,
  HorarioEvento,
  diasSemana,
  minutosDeHora,
  diaDeFecha,
  diaDeSemana,
  esFechaValida,
  instante,
  indiceDia,
  diaBogota,
} from './Horario_Evento';

export class HorarioRecurrente extends HorarioEvento {
  readonly tipo = 'RECURRENTE' as const;
  readonly diasSemana: DiaSemana[];
  readonly horaInicio: string; // HH:mm
  readonly horaFin: string; // HH:mm
  readonly fechaLimite: string; // YYYY-MM-DD

  constructor(
    diasSemana: DiaSemana[],
    horaInicio: string,
    horaFin: string,
    fechaLimite: string,
  ) {
    super();
    this.diasSemana = diasSemana;
    this.horaInicio = horaInicio;
    this.horaFin = horaFin;
    this.fechaLimite = fechaLimite;
  }

  esValido(): boolean {
    if (!Array.isArray(this.diasSemana) || this.diasSemana.length === 0)
      return false;
    if (!this.diasSemana.every((d) => diasSemana.includes(d))) return false;
    if (new Set(this.diasSemana).size !== this.diasSemana.length) return false;
    const ini = minutosDeHora(this.horaInicio);
    const fin = minutosDeHora(this.horaFin);
    if (ini === null || fin === null || ini === fin) return false;
    return diaDeFecha(this.fechaLimite) !== null;
  }
  /**
   * Ocurrencias [inicio, fin) (ms UTC) cuyo día programado está en [desdeDia, hastaDia]
   * y además ≤ fechaLimite. Se asume que el horario es válido.
   */
  private *ocurrencias(
    desdeDia: number,
    hastaDia: number,
  ): Generator<[number, number]> {
    const ini = minutosDeHora(this.horaInicio)!;
    let fin = minutosDeHora(this.horaFin)!;
    if (fin < ini) fin += 24 * 60; // termina al día siguiente
    const limite = Math.min(hastaDia, diaDeFecha(this.fechaLimite)!);
    const dias = new Set(this.diasSemana.map((d) => indiceDia[d]));
    for (let dia = desdeDia; dia <= limite; dia++) {
      if (dias.has(diaDeSemana(dia)))
        yield [instante(dia, ini), instante(dia, fin)];
    }
  }

  estaVigente(ahora: Date): boolean {
    if (!this.esValido() || !esFechaValida(ahora)) return false;
    const t = ahora.getTime();
    // Desde el día anterior (por si la ocurrencia de ayer cruza la medianoche) y una semana completa.
    const hoy = diaBogota(ahora);
    for (const [, fin] of this.ocurrencias(hoy - 1, hoy + 7)) {
      if (fin > t) return true;
    }
    return false;
  }

  coincideConRango(inicio: Date, fin: Date): boolean {
    if (!this.esValido()) return false;
    const ti = inicio.getTime();
    const tf = fin.getTime();
    // Incluye el día anterior al inicio del usuario por si esa ocurrencia cruza la medianoche.
    for (const [oi, of] of this.ocurrencias(
      diaBogota(inicio) - 1,
      diaBogota(fin),
    )) {
      if (seSolapan(oi, of, ti, tf)) return true;
    }
    return false;
  }

  aDTO(): HorarioDTO {
    return {
      tipo: 'RECURRENTE',
      diasSemana: [...this.diasSemana],
      horaInicio: this.horaInicio,
      horaFin: this.horaFin,
      fechaLimite: this.fechaLimite,
    };
  }
}
