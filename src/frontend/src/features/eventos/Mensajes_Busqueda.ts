import type { ErrorCampo, FiltrosBusqueda } from '../../api/Eventos_Api';

/** Nombre con el que se le muestra al usuario cada campo cuando el error sale en la lista general. */
const etiquetasCampo: Record<string, string> = {
  pais: 'País',
  departamento: 'Departamento',
  ciudad: 'Ciudad',
  presupuestoMaximo: 'Presupuesto máximo',
  rangoHorario: 'Horario',
  horarioInicio: 'Inicio del horario',
  horarioFin: 'Fin del horario',
};

const camposConCasilla = [
  'departamento',
  'ciudad',
  'presupuestoMaximo',
  'horarioInicio',
  'horarioFin',
  'rangoHorario',
];
// Campos que ya tienen casilla en pantalla (rangoHorario sale en la de inicio o la de fin, ver mensajesDeHorario), lo demás sale en la lista de arriba para que ningún error se pierda.

/** Aviso que sale apenas el fin queda antes del inicio, sin esperar al 400. Para un horario nocturno (ej. 20:00–02:00) la fecha del fin es la del día siguiente, como se decidió en REQ-01. */
export const avisoFinNoPosterior =
  'El fin debe ser posterior al inicio. Si termina al día siguiente, cambia la fecha.';

/** Texto del 503 (excepción d), es el mismo que manda el backend en Eventos_Excepciones_Filter, así el usuario ve lo mismo aunque la pantalla no lea el mensaje de la respuesta. */
export const mensajeServicioNoDisponible =
  'La búsqueda no está disponible por el momento. Intenta más tarde.';

/** Aviso de la excepción b, se muestran los eventos locales y puede faltar información. Termina con "Vuelve a buscar en unos segundos" porque la primera búsqueda de una ciudad suele pasar de los 2 s y la siguiente ya sale del caché. Se ve con la ciudad StubVacioSinExternos.*/
export const avisoExternosCaidos =
  'Los eventos externos no pudieron cargarse por el momento, los resultados pueden estar incompletos. Vuelve a buscar en unos segundos.';

/** Aviso de la excepción c, lo mismo pero al revés, se muestran los externos y faltan los del catálogo propio (texto tomado de REQ-01). */
export const avisoLocalesCaidos =
  'Los eventos del catálogo propio no pudieron cargarse por el momento, los resultados pueden estar incompletos.';

/** Lista vacía con una fuente caída (flujo alternativo de REQ-01): no es "sin coincidencias" porque el evento puede estar en la fuente que no respondió. La sugerencia de ajuste va en medio y la aclaración al final. */
export const mensajeListaVaciaConFuenteCaida =
  'No se encontraron eventos en las fuentes que respondieron.';

/** Cierra el mensaje anterior: aclara que algunos eventos no pudieron consultarse. */
export const aclaracionFuenteCaida =
  'Algunos eventos no pudieron consultarse, así que puede que existan opciones que aquí no aparecen.';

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

/** El 400 puede traer el error en rangoHorario (rango incompleto o fin ≤ inicio) o en una casilla, el de rangoHorario se pone en la casilla que falta, y si están las dos, en la del fin. */
export function mensajesDeHorario(
  mensajes: Partial<Record<string, string>>,
  inicio: string,
  fin: string,
): { inicio: string | undefined; fin: string | undefined } {
  const rangoEnInicio = inicio === '' && fin !== '';
  return {
    inicio:
      mensajes.horarioInicio ??
      (rangoEnInicio ? mensajes.rangoHorario : undefined),
    fin:
      mensajes.horarioFin ??
      (rangoEnInicio ? undefined : mensajes.rangoHorario),
  };
}

export function erroresSinCasilla(errores: ErrorCampo[]): ErrorCampo[] {
  return errores.filter((error) => !camposConCasilla.includes(error.campo));
}

/** Qué sugerir cuando no hay coincidencias, según los filtros que se usaron en esa búsqueda (flujo alternativo de REQ-01). */
export function sugerenciaDeAjuste(filtros: FiltrosBusqueda): string {
  const ajustes: string[] = [];
  if (filtros.horarioInicio !== '' || filtros.horarioFin !== '') {
    ajustes.push('ampliando el rango de horario');
  }
  if (filtros.presupuestoMaximo !== '') {
    ajustes.push('subiendo el presupuesto máximo');
  }
  /* El país no se cuenta porque Colombia es la única opción, el horario va primero porque REQ-01 sugiere ampliar el rango de horario antes que subir el presupuesto. */
  if (filtros.departamento !== '' || filtros.ciudad !== '') {
    ajustes.push('buscando en otra zona');
  }
  if (ajustes.length === 0) return 'Vuelve a intentarlo más tarde.';
  return `Prueba ${unirConO(ajustes)}.`;
}

/** Une las sugerencias como con comas entre las primeras y o antes de la última. */
function unirConO(ajustes: string[]): string {
  if (ajustes.length <= 2) return ajustes.join(' o ');
  return `${ajustes.slice(0, -1).join(', ')} o ${ajustes[ajustes.length - 1]}`;
}
