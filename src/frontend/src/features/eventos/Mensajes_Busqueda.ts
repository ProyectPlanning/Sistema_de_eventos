import type { ErrorCampo, FiltrosBusqueda } from '../../api/Eventos_Api';

/** Nombre con el que se le muestra al usuario cada campo, los de horario ya quedan listos para T-20. */
const etiquetasCampo: Record<string, string> = {
  pais: 'País',
  departamento: 'Departamento',
  ciudad: 'Ciudad',
  presupuestoMaximo: 'Presupuesto máximo',
  rangoHorario: 'Horario',
  horarioInicio: 'Inicio del horario',
  horarioFin: 'Fin del horario',
};

const camposConCasilla = ['departamento', 'ciudad', 'presupuestoMaximo'];
// Estos tres ya tienen casilla en pantalla los demás errores salen en la lista de arriba para que ninguno se pierda.

export function etiquetaDeCampo(campo: string): string {
  return etiquetasCampo[campo] ?? campo;
}

/** Un mensaje por casilla (el primero si llegan varios), con la primera letra en mayúscula para ponerlo debajo de la etiqueta. */
export function mensajesPorCampo(
  errores: ErrorCampo[],
): Partial<Record<string, string>> {
  const mensajes: Partial<Record<string, string>> = {};
  for (const { campo, motivo } of errores) {
    if (camposConCasilla.includes(campo) && mensajes[campo] === undefined) {
      mensajes[campo] = motivo.charAt(0).toUpperCase() + motivo.slice(1);
    }
  }
  return mensajes;
}

export function erroresSinCasilla(errores: ErrorCampo[]): ErrorCampo[] {
  return errores.filter((error) => !camposConCasilla.includes(error.campo));
}

/** Qué sugerir cuando no hay coincidencias, según los filtros que se usaron en esa búsqueda (flujo alternativo de REQ-01). */
export function sugerenciaDeAjuste(filtros: FiltrosBusqueda): string {
  const ajustes: string[] = [];
  if (filtros.presupuestoMaximo !== '') {
    ajustes.push('subiendo el presupuesto máximo');
  }
  /* El país no se cuenta porque siempre viaja Colombia, el horario se suma aquí cuando llegue T-20. */
  if (filtros.departamento !== '' || filtros.ciudad !== '') {
    ajustes.push('buscando en otra zona');
  }
  if (ajustes.length === 0) return 'Vuelve a intentarlo más tarde.';
  return `Prueba ${ajustes.join(' o ')}.`;
}
