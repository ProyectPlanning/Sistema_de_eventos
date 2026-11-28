export type DiaSemana =
  | 'LUNES'
  | 'MARTES'
  | 'MIERCOLES'
  | 'JUEVES'
  | 'VIERNES'
  | 'SABADO'
  | 'DOMINGO';

export type HorarioDTO =
  | { tipo: 'RANGO'; inicio: string; fin: string } // ISO 8601 con -05:00
  | {
      tipo: 'RECURRENTE';
      diasSemana: DiaSemana[];
      horaInicio: string;
      horaFin: string;
      fechaLimite: string;
    }; // HH:mm, HH:mm, YYYY-MM-DD

export interface EventoDTO {
  id: string; // "LOCAL-12" | "DATOSGOV-a1b2" | "APICOL-45"
  origen: 'LOCAL' | 'EXTERNO';
  titulo: string;
  descripcion: string;
  pais: string;
  departamento: string;
  ciudad: string;
  direccion: string | null;
  horario: HorarioDTO;
  tarifaMinimaCop: number | null; // pesos COP (NO centavos); null = "Precio no disponible"
  urlOficial: string | null;
}

export interface ResultadoConsultaDTO {
  eventos: EventoDTO[];
  localesDisponibles: boolean;
  externosDisponibles: boolean;
}

export interface ZonaGeograficaDTO {
  pais?: string;
  departamento?: string;
  ciudad?: string;
}

export interface FiltroEventosDTO {
  zonaGeografica?: ZonaGeograficaDTO;
  presupuestoMaximo?: number; // pesos COP
  rangoHorario?: { inicio?: Date; fin?: Date };
}

// --- Query HTTP de GET /api/eventos (contrato C1). La valida el ValidationPipe del controlador. ---
// Los imports van aquí (y no arriba) para no tocar la parte existente del archivo; los import se elevan igual.
import { Transform } from 'class-transformer';
import { IsISO8601, IsOptional, IsString, Matches } from 'class-validator';

const aTextoOAusente = ({ value }: { value: unknown }) =>
  typeof value === 'string'
    ? value.trim() === ''
      ? undefined
      : value.trim()
    : value;

const formatoPresupuesto = /^-?\d+(\.\d{1,2})?$/;
const formatoFechaHoraConZona =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

const motivoTexto = 'debe ser texto';
const motivoPresupuesto = 'debe ser un número sin separadores';
const motivoFechaHora = 'debe ser fecha y hora ISO 8601 con zona';

/** Todos los campos llegan como texto; la conversión a number y Date la hace aFiltroEventos (controlador). */
export class ConsultaEventosQueryDTO {
  @Transform(aTextoOAusente)
  @IsOptional()
  @IsString({ message: motivoTexto })
  pais?: string;

  @Transform(aTextoOAusente)
  @IsOptional()
  @IsString({ message: motivoTexto })
  departamento?: string;

  @Transform(aTextoOAusente)
  @IsOptional()
  @IsString({ message: motivoTexto })
  ciudad?: string;

  @Transform(aTextoOAusente)
  @IsOptional()
  @IsString({ message: motivoPresupuesto })
  @Matches(formatoPresupuesto, { message: motivoPresupuesto })
  presupuestoMaximo?: string;

  @Transform(aTextoOAusente)
  @IsOptional()
  @IsString({ message: motivoFechaHora })
  @Matches(formatoFechaHoraConZona, { message: motivoFechaHora })
  @IsISO8601({ strict: true }, { message: motivoFechaHora })
  horarioInicio?: string;

  @Transform(aTextoOAusente)
  @IsOptional()
  @IsString({ message: motivoFechaHora })
  @Matches(formatoFechaHoraConZona, { message: motivoFechaHora })
  @IsISO8601({ strict: true }, { message: motivoFechaHora })
  horarioFin?: string;
}
