// Cliente HTTP de GET /api/eventos (contrato C1); los tipos copian los de Eventos_Dto.ts del backend.
export type DiaSemana =
  | 'LUNES'
  | 'MARTES'
  | 'MIERCOLES'
  | 'JUEVES'
  | 'VIERNES'
  | 'SABADO'
  | 'DOMINGO';

export type HorarioDTO =
  | { tipo: 'RANGO'; inicio: string; fin: string }
  | {
      tipo: 'RECURRENTE';
      diasSemana: DiaSemana[];
      horaInicio: string;
      horaFin: string;
      fechaLimite: string;
    };

export interface EventoDTO {
  id: string;
  origen: 'LOCAL' | 'EXTERNO';
  titulo: string;
  descripcion: string;
  pais: string;
  departamento: string;
  ciudad: string;
  direccion: string | null;
  horario: HorarioDTO;
  tarifaMinimaCop: number | null;
  urlOficial: string | null;
}

export interface ResultadoConsultaDTO {
  eventos: EventoDTO[];
  localesDisponibles: boolean;
  externosDisponibles: boolean;
}

export interface ErrorCampo {
  campo: string;
  motivo: string;
}

export interface FiltrosBusqueda {
  pais: string;
  departamento: string;
  ciudad: string;
  presupuestoMaximo: string;
  horarioInicio: string;
  horarioFin: string;
}
// ISO 8601 con -05:00 (lo arma fechaHoraAIso), o vacío si no se eligió.

/** Resultado de la búsqueda en pantalla: OK, FILTRO_INVALIDO (400) o NO_DISPONIBLE. */
export type RespuestaBusqueda =
  | { tipo: 'OK'; resultado: ResultadoConsultaDTO }
  | { tipo: 'FILTRO_INVALIDO'; errores: ErrorCampo[] }
  | { tipo: 'NO_DISPONIBLE' };

const rutaEventos = '/api/eventos';

/** Arma la query string omitiendo los campos vacíos (D-09, D-10). */
export function construirQuery(filtros: FiltrosBusqueda): string {
  const parametros = new URLSearchParams();
  for (const [clave, valor] of Object.entries(filtros)) {
    const limpio = valor.trim();
    if (limpio !== '') parametros.set(clave, limpio);
  }
  return parametros.toString();
}

/** Consulta GET /api/eventos y clasifica la respuesta; nunca lanza, para que un fallo no se confunda con "sin coincidencias" (D-15). */
export async function buscarEventos(
  filtros: FiltrosBusqueda,
): Promise<RespuestaBusqueda> {
  const query = construirQuery(filtros);
  try {
    const respuesta = await fetch(query ? `${rutaEventos}?${query}` : rutaEventos);
    const cuerpo: unknown = await respuesta.json();
    if (respuesta.status === 200) {
      return { tipo: 'OK', resultado: cuerpo as ResultadoConsultaDTO };
    }
    if (respuesta.status === 400 && esFiltroInvalido(cuerpo)) {
      return { tipo: 'FILTRO_INVALIDO', errores: cuerpo.errores };
    }
    return { tipo: 'NO_DISPONIBLE' };
  } catch {
    return { tipo: 'NO_DISPONIBLE' };
  }
}

/** Revisa que el cuerpo del 400 tiene la forma de FILTRO_INVALIDO (contrato C1) antes de usar los errores */
function esFiltroInvalido(
  cuerpo: unknown,
): cuerpo is { codigo: 'FILTRO_INVALIDO'; errores: ErrorCampo[] } {
  return (
    typeof cuerpo === 'object' &&
    cuerpo !== null &&
    'codigo' in cuerpo &&
    cuerpo.codigo === 'FILTRO_INVALIDO' &&
    'errores' in cuerpo &&
    Array.isArray(cuerpo.errores)
  );
}
