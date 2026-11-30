import type { HorarioDTO } from './Eventos_Dto';

export abstract class HorarioEvento {
  abstract readonly tipo: 'RANGO' | 'RECURRENTE';
  abstract esValido(): boolean;
  abstract estaVigente(ahora: Date): boolean;
  abstract coincideConRango(inicio: Date | undefined, fin: Date | undefined): boolean;
  abstract aDTO(): HorarioDTO;
}
