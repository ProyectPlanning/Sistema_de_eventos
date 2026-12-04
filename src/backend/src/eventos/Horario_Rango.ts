import type { HorarioDTO } from './Eventos_Dto';
import {
  HorarioEvento,
  esFechaValida,
  seSolapan,
  aIsoBogota,
} from './Horario_Evento';

export class HorarioRango extends HorarioEvento {
  readonly tipo = 'RANGO' as const;
  readonly inicio: Date;
  readonly fin: Date;

  constructor(inicio: Date, fin: Date) {
    super();
    this.inicio = inicio;
    this.fin = fin;
  }

  esValido(): boolean {
    return (
      esFechaValida(this.inicio) &&
      esFechaValida(this.fin) &&
      this.fin.getTime() > this.inicio.getTime()
    );
  }

  estaVigente(ahora: Date): boolean {
    return this.esValido() && this.fin.getTime() > ahora.getTime();
  }

  coincideConRango(inicio: Date, fin: Date): boolean {
    // El rango del usuario lo valida el servicio
    if (!this.esValido()) return false;
    return seSolapan(
      this.inicio.getTime(),
      this.fin.getTime(),
      inicio.getTime(),
      fin.getTime(),
    );
  }

  aDTO(): HorarioDTO {
    return {
      tipo: 'RANGO',
      inicio: aIsoBogota(this.inicio),
      fin: aIsoBogota(this.fin),
    };
  }
}
