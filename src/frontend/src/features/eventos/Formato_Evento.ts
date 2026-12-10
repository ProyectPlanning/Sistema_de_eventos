import type { DiaSemana, HorarioDTO } from '../../api/Eventos_Api';

const zonaHoraria = 'America/Bogota';

const nombresDia: Record<DiaSemana, string> = {
  LUNES: 'Lunes',
  MARTES: 'Martes',
  MIERCOLES: 'Miércoles',
  JUEVES: 'Jueves',
  VIERNES: 'Viernes',
  SABADO: 'Sábado',
  DOMINGO: 'Domingo',
};

export function agruparMiles(entero: string): string {
  return entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** Texto del campo de presupuesto que escribe el usuario: solo números con puntos cada 3 dígitos y "-" al inicio si es negativo.*/
export function formatearPresupuestoEscrito(texto: string): string {
  const signo = empiezaConSigno(texto) ? '-' : '';
  // Se deja escribir el "-" a propósito, es la forma de llegar a la excpción a (presupuesto negativo) desde la pantalla.
  const digitos = texto.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 12);
  return signo + agruparMiles(digitos);
}

/** Valor que se envía al backend: solo dígitos, con "-" al inicio si es negativo, si no hay dígitos no se envía nada (D-11). */
export function presupuestoSinSeparadores(texto: string): string {
  const digitos = texto.replace(/\D/g, '');
  if (digitos === '') return '';
  return empiezaConSigno(texto) ? `-${digitos}` : digitos;
}

/** Mira si el texto empieza con "-", un guión en medio se ignora. */
function empiezaConSigno(texto: string): boolean {
  return texto.trimStart().startsWith('-');
}

const formatoFechaHoraEscrita = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(:\d{2})?$/;
const desfaseBogota = '-05:00';
//Zona horaria bogotá

/** Pasa el valor de la casilla de fecha y hora (AAAA-MM-DDTHH:mm) a ISO 8601 con -05:00, que es como valida el backend, si está vacío o incompleto devuelve "" y no se envía. */
export function fechaHoraAIso(texto: string): string {
  const partes = formatoFechaHoraEscrita.exec(texto);
  if (partes === null) return '';
  return `${partes[1]}${partes[2] ?? ':00'}${desfaseBogota}`;
}

/** Dice si el fin no es posterior al inicio (fin ≤ inicio, excepción a), si falta alguno de los dos no avisa nada, eso lo resuelve el 400 de "rango incompleto". */
export function finNoPosteriorAlInicio(inicio: string, fin: string): boolean {
  const inicioIso = fechaHoraAIso(inicio);
  const finIso = fechaHoraAIso(fin);
  if (inicioIso === '' || finIso === '') return false;
  return Date.parse(finIso) <= Date.parse(inicioIso);
}

const formatoPesosEnteros = new Intl.NumberFormat('es-CO', {
  useGrouping: 'always',
  maximumFractionDigits: 0,
});
// Para precios enteros: "$20.000". "always" obliga a poner el punto desde los miles.

const formatoPesosConCentavos = new Intl.NumberFormat('es-CO', {
  useGrouping: 'always',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
// Para precios con centavos: siempre 2 decimales, así 20000.5 se ve "$20.000,50" y no ",5".

/**
 * Formatea el texto del precio:
 * - `null`: "Precio no disponible" (D-16).
 * - `0`: "Gratis ($0 COP)" (AC.1.3).
 * - Otros valores: separa los miles con puntos cada 3 dígitos, y agrega el $ y COP.
 */
export function formatearPrecio(tarifaMinimaCop: number | null): string {
  if (tarifaMinimaCop === null) return 'Precio no disponible';
  if (tarifaMinimaCop === 0) return 'Gratis ($0 COP)';
  const formato = Number.isInteger(tarifaMinimaCop)
    ? formatoPesosEnteros
    : formatoPesosConCentavos;
    // Elige el formato si el precio es entero o con centavos.
  return `$${formato.format(tarifaMinimaCop)} COP`;
}

const formatoFecha = new Intl.DateTimeFormat('es-CO', {
  timeZone: zonaHoraria,
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const formatoHora = new Intl.DateTimeFormat('es-CO', {
  timeZone: zonaHoraria,
  hour: 'numeric',
  minute: '2-digit',
});

function fechaYHora(fecha: Date): string {
  return `${formatoFecha.format(fecha)}, ${formatoHora.format(fecha)}`;
}

/** Texto de horario de evento, hora de Bogotá. */
export function formatearHorario(horario: HorarioDTO): string {
  if (horario.tipo === 'RECURRENTE') {
    const dias = horario.diasSemana.map((dia) => nombresDia[dia]).join(', ');
    const limite = formatoFecha.format(
      new Date(`${horario.fechaLimite}T12:00:00-05:00`),
      // Hora a las 12:00 para que la zona horaria no cambie el día.
    );
    return `${dias}, ${horario.horaInicio} a ${horario.horaFin} (hasta el ${limite})`;
  }

  const inicio = new Date(horario.inicio);
  const fin = new Date(horario.fin);
  if (formatoFecha.format(inicio) === formatoFecha.format(fin)) {
    return `${fechaYHora(inicio)} a ${formatoHora.format(fin)}`;
  }
  return `${fechaYHora(inicio)} a ${fechaYHora(fin)}`;
}

/** Solo acepta enlaces http: o https: */
export function urlOficialSegura(url: string | null): string | null {
  if (url === null) return null;
  try {
    const { protocol } = new URL(url);
    return protocol === 'https:' || protocol === 'http:' ? url : null;
  } catch {
    return null;
  }
}
