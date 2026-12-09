import { createHash } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { FiltroEventosDTO, ZonaGeograficaDTO } from './Eventos_Dto';
import { Evento, Tarifa } from './Eventos_Entity';
import {
  ErrorProveedorExterno,
  type CausaFalloExterno,
} from './Eventos_Errores';
import { HorarioRango } from './Horario_Rango';
import { IProveedorEventosExternos } from './Proveedor_Eventos_Externos';
import {
  ciudadesPrincipalesDe,
  departamentoDeCiudad,
} from './Ubicaciones_Colombia';

// ───────────────────────────── constantes ─────────────────────────────

const urlSerpApi = 'https://serpapi.com/search';
/** Tope técnico de C6: máximo de eventos por proveedor (cuota de la API). */
const topePorProveedor = 50;
/** extracted_price menor que esto se asume en USD (Eventbrite confirmado en USD). */
const umbralPrecioUsd = 1000;
const nombreTarifaConvertida =
  'Precio de referencia (aprox., convertido de USD)';

const msHora = 3_600_000;
const msDia = 24 * msHora;
/** Bogotá = UTC-05:00 → hora UTC = hora local + 5 h. */
const offsetBogotaMs = 5 * msHora;
/** Google no informa la hora de fin: con hora de inicio se asumen 2 h; sin hora, el día completo. */
const duracionConHoraMs = 2 * msHora;
/** Una fecha sin año que ya pasó hace más de esto se interpreta en el año siguiente. */
const margenFechaPasadaMs = 30 * msDia;
/** Pausa tras un 429 cuando SerpApi no envía Retry-After o lo envía inválido (T-17). */
const pausaPorDefectoMs = 60_000;

const mesesPorAbreviatura: Readonly<Record<string, number>> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

/**
 * Formatos de `date.when` que se han visto en las respuestas reales:
 * "Dec 4, 6:00 PM" y "Dec 6" (solo día). Se acepta además un día de la semana delante
 * ("Sat, Dec 7, 10 AM"). Rangos como "Dec 4 – 6" o "7 – 10 PM" aún no se interpretan:
 * esos registros se descartan hasta ver más ejemplos.
 */
const regexFechaGoogle =
  /^(?:[A-Za-z]{3,9},\s*)?([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:,\s*(\d{1,2})(?::(\d{2}))?\s*(AM|PM))?$/i;

// ───────────────────────────── tipos ─────────────────────────────

export interface OpcionesAdaptadorEventosExternos {
  /** Para pruebas: sustituye al `fetch` global. */
  fetchImpl?: typeof fetch;
  reloj?: () => Date;
  /** Las variables se leen al consultar (no al importar): el .env se carga después (main.ts). */
  leerEntorno?: () => Record<string, string | undefined>;
  registrador?: Pick<Logger, 'warn' | 'error'>;
  /** Tiempo máximo que espera quien consulta (C6: 2000 ms). */
  plazoRespuestaMs?: number;
  /** Tiempo máximo de la petición a SerpApi, que sigue en segundo plano (40 s). */
  plazoPeticionMs?: number;
  /** Cuánto dura una consulta en el caché (24 h). */
  vigenciaCacheMs?: number;
  maxEntradasCache?: number;
}

/** Fallo interno con la causa que irá en el ErrorProveedorExterno. */
class FalloSerpApi extends Error {
  constructor(readonly causa: CausaFalloExterno) {
    super(`Fallo de SerpApi: ${causa}`);
    this.name = 'FalloSerpApi';
  }
}

interface EntradaCache {
  eventos: Evento[];
  expiraEn: number;
}

// ───────────────────────────── adaptador ─────────────────────────────

/**
 * Proveedor de eventos externos: Google Events a través de SerpApi (T-11, contrato C6).
 *
 * - Responde en ≤ 2 s. Si SerpApi tarda más y no hay caché, lanza TIMEOUT, pero la petición
 *   NO se cancela: sigue en segundo plano (hasta 40 s) y llena el caché para la siguiente
 *   consulta. Así no se pierde una búsqueda que ya se pagó de la cuota (250/mes).
 * - Dos consultas simultáneas de la misma ciudad comparten una sola búsqueda.
 * - El caché guarda los eventos ya convertidos y SIN filtrar, así distintos presupuestos o
 *   zonas reutilizan la misma búsqueda. Está en memoria: se vacía si el servidor reinicia.
 *   Una entrada vencida (24 h) no se borra: si la nueva petición falla, tarda más de 2 s o el
 *   proveedor está en pausa, se devuelven esos eventos en lugar del error (T-16). Las entradas
 *   solo salen por el tope de 100. Una búsqueda sin resultados también se guarda.
 * - Lanza ErrorProveedorExterno en lugar de devolver una lista vacía (D-06).
 * - Ante un 429 no reintenta (T-17): se pausa el tiempo de Retry-After, o 60 s si no viene.
 *   Durante la pausa no llama a SerpApi y lanza EN_PAUSA; el caché sigue respondiendo, porque
 *   leerlo no hace ninguna llamada.
 *
 * Nota para T-12: no lleva @Injectable() porque recibe un objeto de opciones opcional;
 * regístralo con `useFactory: () => new AdaptadorDeEventosExternos()`.
 */
export class AdaptadorDeEventosExternos implements IProveedorEventosExternos {
  private readonly fetchImpl: typeof fetch;
  private readonly reloj: () => Date;
  private readonly leerEntorno: () => Record<string, string | undefined>;
  private readonly registrador: Pick<Logger, 'warn' | 'error'>;
  private readonly plazoRespuestaMs: number;
  private readonly plazoPeticionMs: number;
  private readonly vigenciaCacheMs: number;
  private readonly maxEntradasCache: number;

  private readonly cache = new Map<string, EntradaCache>();
  private readonly enVuelo = new Map<string, Promise<Evento[]>>();
  /** Hasta cuándo (ms) no se llama a SerpApi tras un 429. Es del proveedor, no de una ciudad: la cuota es de la API key. */
  private pausadoHasta = 0;

  constructor(opciones: OpcionesAdaptadorEventosExternos = {}) {
    this.fetchImpl =
      opciones.fetchImpl ?? ((entrada, init) => fetch(entrada, init));
    this.reloj = opciones.reloj ?? (() => new Date());
    this.leerEntorno = opciones.leerEntorno ?? (() => process.env);
    this.registrador =
      opciones.registrador ?? new Logger(AdaptadorDeEventosExternos.name);
    this.plazoRespuestaMs = opciones.plazoRespuestaMs ?? 2000;
    this.plazoPeticionMs = opciones.plazoPeticionMs ?? 40_000;
    this.vigenciaCacheMs = opciones.vigenciaCacheMs ?? 24 * msHora;
    this.maxEntradasCache = opciones.maxEntradasCache ?? 100;
  }

  async obtenerEventosExternos(filtro: FiltroEventosDTO): Promise<Evento[]> {
    const zona = filtro.zonaGeografica;

    // Todos los eventos de esta fuente son de Colombia: si piden otro país no hay nada que
    // buscar (y se evita gastar una búsqueda de la cuota). No es un fallo: no hay coincidencias.
    const paisPedido = normalizar(zona?.pais);
    if (paisPedido !== '' && paisPedido !== 'colombia') return [];

    const eventos = await this.obtenerEventosDeConsultas(
      construirConsultas(filtro),
    );

    // Filtros de C6 (sin mutar `filtro`): zona y presupuesto. No filtra por horario ni vencimiento.
    return eventos
      .filter(
        (evento) =>
          coincideZona(evento, zona) &&
          cumplePresupuesto(evento, filtro.presupuestoMaximo),
      )
      .slice(0, topePorProveedor);
  }

  // ───────────── caché, petición en segundo plano y límite de 2 s ─────────────

  /**
   * Con una sola consulta, sus eventos o su error. Con varias (departamento sin ciudad), se
   * lanzan en paralelo, cada una con su caché y su límite de 2 s: se unen los eventos de las
   * que respondieron (sin repetir) y solo si fallan todas se lanza el error.
   */
  private async obtenerEventosDeConsultas(
    consultas: string[],
  ): Promise<Evento[]> {
    if (consultas.length === 1) {
      return this.obtenerEventosDeConsulta(consultas[0]);
    }

    const resultados = await Promise.allSettled(
      consultas.map((consulta) => this.obtenerEventosDeConsulta(consulta)),
    );

    const eventos = new Map<string, Evento>();
    let respondio = false;
    for (const resultado of resultados) {
      if (resultado.status === 'fulfilled') {
        respondio = true;
        for (const evento of resultado.value) {
          eventos.set(evento.props.id, evento);
        }
      } else if (!(resultado.reason instanceof ErrorProveedorExterno)) {
        throw resultado.reason; // un error inesperado (bug) no se disfraza de fallo del proveedor
      }
    }
    if (respondio) return [...eventos.values()];

    const primerRechazo = resultados[0] as PromiseRejectedResult;
    throw primerRechazo.reason;
  }

  private async obtenerEventosDeConsulta(consulta: string): Promise<Evento[]> {
    const clave = normalizar(consulta);

    const guardado = this.cache.get(clave);
    const ahora = this.reloj().getTime();
    if (guardado && guardado.expiraEn > ahora) {
      return guardado.eventos;
    }

    try {
      // T-17: en pausa por un 429 no se hace la llamada.
      if (ahora < this.pausadoHasta) {
        throw new ErrorProveedorExterno([
          { proveedor: 'SERPAPI', causa: 'EN_PAUSA' },
        ]);
      }
      const peticion =
        this.enVuelo.get(clave) ?? this.iniciarPeticion(clave, consulta);
      return await this.esperarConLimite(peticion);
    } catch (error) {
      // T-16: una entrada vencida sirve de respaldo si SerpApi falla, tarda más de 2 s o está
      // en pausa. Es mejor mostrar eventos de ayer que ninguno; si la petición sigue en segundo
      // plano y termina bien, actualiza el caché.
      if (guardado && error instanceof ErrorProveedorExterno) {
        return guardado.eventos;
      }
      throw error;
    }
  }

  /** Lanza la búsqueda y la deja registrada "en vuelo" para que otras consultas se enganchen. */
  private iniciarPeticion(clave: string, consulta: string): Promise<Evento[]> {
    const peticion = this.pedirYConvertir(consulta)
      .then((eventos) => {
        this.guardarEnCache(clave, eventos);
        return eventos;
      })
      .finally(() => {
        this.enVuelo.delete(clave);
      });
    this.enVuelo.set(clave, peticion);

    // Si el límite de 2 s ganó, nadie sigue esperando esta promesa. Sin este catch su rechazo
    // quedaría "no manejado", y en Node eso puede tumbar el proceso.
    peticion.catch((error: unknown) => {
      this.registrarFallo(consulta, error);
    });

    return peticion;
  }

  /** Espera la petición como máximo `plazoRespuestaMs`; sin cancelarla si se agota. */
  private async esperarConLimite(
    peticion: Promise<Evento[]>,
  ): Promise<Evento[]> {
    let temporizador: ReturnType<typeof setTimeout> | undefined;
    const limite = new Promise<never>((_resolver, rechazar) => {
      temporizador = setTimeout(
        () => rechazar(new FalloSerpApi('TIMEOUT')),
        this.plazoRespuestaMs,
      );
    });

    try {
      return await Promise.race([peticion, limite]);
    } catch (error) {
      if (error instanceof FalloSerpApi) {
        throw new ErrorProveedorExterno([
          { proveedor: 'SERPAPI', causa: error.causa },
        ]);
      }
      throw error; // un error inesperado (bug) no se disfraza de fallo del proveedor
    } finally {
      clearTimeout(temporizador);
    }
  }

  private guardarEnCache(clave: string, eventos: Evento[]): void {
    this.cache.delete(clave); // para que la entrada nueva quede al final del orden de inserción
    this.cache.set(clave, {
      eventos,
      expiraEn: this.reloj().getTime() + this.vigenciaCacheMs,
    });
    while (this.cache.size > this.maxEntradasCache) {
      const masAntigua = this.cache.keys().next().value;
      if (masAntigua === undefined) break;
      this.cache.delete(masAntigua);
    }
  }

  private registrarFallo(consulta: string, error: unknown): void {
    // Nunca se registra la URL ni el cuerpo: la URL lleva la API key.
    if (error instanceof FalloSerpApi) {
      this.registrador.warn(
        `La consulta a SerpApi falló (${error.causa}): "${consulta}"`,
      );
    } else {
      this.registrador.error(
        `Error inesperado al consultar SerpApi: "${consulta}"`,
      );
    }
  }

  private pausarPor429(retryAfter: string | null): void {
    const ahora = this.reloj().getTime();
    const pausaMs = calcularPausaMs(retryAfter, ahora);
    this.pausadoHasta = ahora + pausaMs;
    // Sin URL ni cuerpo: la URL lleva la API key.
    this.registrador.warn(
      `SerpApi respondió 429 (límite de cuota). No se reintenta; se pausa ${Math.ceil(pausaMs / 1000)} s, hasta ${new Date(this.pausadoHasta).toISOString()}`,
    );
  }

  // ───────────── petición HTTP ─────────────

  private async pedirYConvertir(consulta: string): Promise<Evento[]> {
    const entorno = this.leerEntorno();
    const apiKey = entorno.SERPAPI_API_KEY?.trim();
    if (!apiKey) {
      this.registrador.error('SERPAPI_API_KEY no está definida');
      throw new FalloSerpApi('HTTP');
    }

    const url = new URL(urlSerpApi);
    url.search = new URLSearchParams({
      engine: 'google_events',
      q: consulta,
      gl: 'co', // sin esto Google devuelve eventos de otros países
      hl: 'en', // el formato de fecha ("Dec 4, 6:00 PM") que sabemos interpretar
      api_key: apiKey,
    }).toString();

    let respuesta: Response;
    try {
      respuesta = await this.fetchImpl(url, {
        signal: AbortSignal.timeout(this.plazoPeticionMs),
      });
    } catch (error) {
      throw new FalloSerpApi(esAborto(error) ? 'TIMEOUT' : 'RED');
    }

    // 429 (T-17): no se reintenta; se pausa el proveedor. Ocurre también si la petición ya
    // estaba en segundo plano, así que la pausa protege a las consultas siguientes.
    if (respuesta.status === 429) {
      this.pausarPor429(respuesta.headers.get('retry-after'));
      throw new FalloSerpApi('LIMITE_CUOTA');
    }
    if (!respuesta.ok) throw new FalloSerpApi('HTTP');

    let cuerpo: unknown;
    try {
      cuerpo = await respuesta.json();
    } catch (error) {
      throw new FalloSerpApi(esAborto(error) ? 'TIMEOUT' : 'ESQUEMA');
    }

    return this.convertirRespuesta(cuerpo, leerTasaUsdCop(entorno));
  }

  private convertirRespuesta(
    cuerpo: unknown,
    tasaUsdCop: number | undefined,
  ): Evento[] {
    const datos = objeto(cuerpo);
    if (!datos) throw new FalloSerpApi('ESQUEMA');

    const crudos = datos.events_results;
    if (crudos === undefined) {
      const mensaje = datos.error;
      if (typeof mensaje === 'string') {
        // SerpApi responde 200 con un campo "error" también para consultas sin resultados.
        // Texto verificado con una búsqueda real ("Events in Inírida, Colombia", 9 dic 2026):
        // "Google hasn't returned any results for this query." (events_results_state: "Fully empty").
        if (esSinResultados(mensaje)) return [];
        throw new FalloSerpApi('HTTP'); // p. ej. "Invalid API key"
      }
      throw new FalloSerpApi('ESQUEMA');
    }
    if (!Array.isArray(crudos)) throw new FalloSerpApi('ESQUEMA');

    const ahora = this.reloj();
    const eventos: Evento[] = [];
    for (const crudo of crudos as unknown[]) {
      const evento = convertirEvento(crudo, ahora, tasaUsdCop);
      if (evento) eventos.push(evento);
    }

    const descartados = crudos.length - eventos.length;
    if (descartados > 0) {
      this.registrador.warn(
        `SerpApi: ${descartados} de ${crudos.length} registros descartados (mal formados, sin horario o fuera de Colombia)`,
      );
    }
    return eventos;
  }
}

// ───────────────────────────── conversión a Evento ─────────────────────────────

/** Convierte un registro de Google Events en un Evento, o null si hay que descartarlo (D-17). */
function convertirEvento(
  crudo: unknown,
  ahora: Date,
  tasaUsdCop: number | undefined,
): Evento | null {
  try {
    const registro = objeto(crudo);
    if (!registro) return null;

    const titulo = texto(registro.title);
    if (!titulo) return null;

    const ubicacion = interpretarUbicacion(registro.address);
    if (!ubicacion) return null; // sin ciudad o fuera de Colombia

    const horario = interpretarHorario(registro.date, ahora);
    if (!horario) return null; // sin horario (D-17)

    const lugar = texto(objeto(registro.venue)?.name) ?? ubicacion.lugar;

    return new Evento({
      id: `SERPAPI-${crearIdCorto(titulo, lugar, horario.inicio)}`,
      origen: 'EXTERNO',
      titulo,
      descripcion: texto(registro.type) ?? lugar ?? '',
      pais: 'Colombia',
      // La fuente solo informa la ciudad: el departamento sale de la tabla del frontend ('' si
      // la ciudad no está; en ese caso el evento no coincide cuando el filtro pide departamento).
      departamento: departamentoDeCiudad(ubicacion.ciudad) ?? '',
      ciudad: ubicacion.ciudad,
      direccion: lugar,
      horario,
      tarifas: crearTarifas(registro.extracted_price, tasaUsdCop),
      capacidadMaxima: null, // sin aforo limitado (OQ-01)
      cuposDisponibles: null,
      estado: 'VIGENTE',
      urlOficial: primerEnlaceDeBoletas(registro.ticket_info),
    });
  } catch {
    // Cualquier registro que no se pueda convertir (incluido ErrorEventoInvalido) se descarta
    // sin afectar a los demás.
    return null;
  }
}

/** address = ["Corferias", "Bogotá, Colombia"]: el último elemento es "ciudad, país". */
function interpretarUbicacion(
  direccion: unknown,
): { ciudad: string; lugar: string | null } | null {
  if (!Array.isArray(direccion) || direccion.length < 2) return null;
  const elementos = direccion as unknown[];

  const ciudadYPais = texto(elementos[elementos.length - 1]);
  if (!ciudadYPais) return null;
  const partes = ciudadYPais
    .split(',')
    .map((parte) => parte.trim())
    .filter((parte) => parte !== '');
  if (partes.length < 2) return null;
  if (normalizar(partes[partes.length - 1]) !== 'colombia') return null;

  return { ciudad: partes[0], lugar: texto(elementos[0]) ?? null };
}

/**
 * Google informa día y hora sin año ni fin. Se asume: año actual en hora de Bogotá (o el
 * siguiente si la fecha ya pasó hace más de 30 días); con hora, 2 h de duración; sin hora,
 * el día completo (24 h).
 */
function interpretarHorario(fecha: unknown, ahora: Date): HorarioRango | null {
  const datos = objeto(fecha);
  if (!datos) return null;
  const cadena = texto(datos.when) ?? texto(datos.start_date);
  if (!cadena) return null;

  const coincidencia = regexFechaGoogle.exec(cadena);
  if (!coincidencia) return null;
  const [, nombreMes, textoDia, textoHora, textoMinuto, meridiano] =
    coincidencia;

  const mes = mesesPorAbreviatura[nombreMes.slice(0, 3).toLowerCase()];
  if (mes === undefined) return null;
  const dia = Number(textoDia);

  const conHora = textoHora !== undefined;
  let hora = 0;
  let minuto = 0;
  if (conHora) {
    const hora12 = Number(textoHora);
    minuto = textoMinuto === undefined ? 0 : Number(textoMinuto);
    if (hora12 < 1 || hora12 > 12 || minuto > 59) return null;
    hora = (hora12 % 12) + (meridiano.toUpperCase() === 'PM' ? 12 : 0);
  }

  const anioActual = new Date(
    ahora.getTime() - offsetBogotaMs,
  ).getUTCFullYear();
  let inicio = crearFechaBogota(anioActual, mes, dia, hora, minuto);
  if (inicio && inicio.getTime() < ahora.getTime() - margenFechaPasadaMs) {
    inicio = crearFechaBogota(anioActual + 1, mes, dia, hora, minuto);
  }
  if (!inicio) return null;

  const fin = new Date(
    inicio.getTime() + (conHora ? duracionConHoraMs : msDia),
  );
  return new HorarioRango(inicio, fin);
}

/** Fecha en hora de Bogotá, o null si no existe (p. ej. 30 de febrero). */
function crearFechaBogota(
  anio: number,
  mes: number,
  dia: number,
  hora: number,
  minuto: number,
): Date | null {
  const ms = Date.UTC(anio, mes - 1, dia, hora, minuto) + offsetBogotaMs;
  const local = new Date(ms - offsetBogotaMs);
  const desbordada =
    local.getUTCFullYear() !== anio ||
    local.getUTCMonth() !== mes - 1 ||
    local.getUTCDate() !== dia;
  return desbordada ? null : new Date(ms);
}

/**
 * Solo hay precio si la fuente lo trae (< 1000 → se asume USD) y hay una tasa configurada.
 * Sin TASA_USD_COP no se convierte nada: no se inventa un tipo de cambio.
 */
function crearTarifas(
  precio: unknown,
  tasaUsdCop: number | undefined,
): Tarifa[] {
  if (
    tasaUsdCop === undefined ||
    typeof precio !== 'number' ||
    !Number.isFinite(precio) ||
    precio < 0 ||
    precio >= umbralPrecioUsd
  ) {
    return [];
  }
  return [
    new Tarifa(nombreTarifaConvertida, Math.round(precio * tasaUsdCop), true),
  ];
}

/** ticket_info = [{ source, link, link_type }]: enlaces de boletas de terceros (no oficiales). */
function primerEnlaceDeBoletas(info: unknown): string | null {
  if (!Array.isArray(info)) return null;
  for (const elemento of info as unknown[]) {
    const enlace = texto(objeto(elemento)?.link);
    if (enlace && /^https?:\/\//i.test(enlace)) return enlace;
  }
  return null;
}

function crearIdCorto(
  titulo: string,
  lugar: string | null,
  inicio: Date,
): string {
  return createHash('sha256')
    .update(`${titulo}|${lugar ?? ''}|${inicio.toISOString()}`)
    .digest('hex')
    .slice(0, 12);
}

// ───────────────────────────── filtros y utilidades ─────────────────────────────

/**
 * Con ciudad, esa ciudad. Con solo departamento, sus ciudades principales: Google Events responde
 * de forma inestable con nombres de departamento y estable con nombres de ciudad. Un
 * departamento que no está en la tabla se consulta tal cual. Sin ninguno, todo el país.
 * Se consulta en inglés ("Events in ...") porque coincide con hl=en.
 */
function construirConsultas(filtro: FiltroEventosDTO): string[] {
  const zona = filtro.zonaGeografica;
  const ciudad = zona?.ciudad?.trim();
  if (ciudad) return [consultaDe(ciudad)];

  const departamento = zona?.departamento?.trim();
  if (departamento) {
    const principales = ciudadesPrincipalesDe(departamento);
    return principales
      ? principales.map(consultaDe)
      : [consultaDe(departamento)];
  }
  return ['Events in Colombia'];
}

function consultaDe(lugar: string): string {
  return `Events in ${lugar}, Colombia`;
}

/** Zona: igual a C5, sin distinguir mayúsculas, tildes ni espacios de los extremos. */
function coincideZona(
  evento: Evento,
  zona: ZonaGeograficaDTO | undefined,
): boolean {
  if (!zona) return true;
  const pares: [string | undefined, string][] = [
    [zona.pais, evento.props.pais],
    [zona.departamento, evento.props.departamento],
    [zona.ciudad, evento.props.ciudad],
  ];
  return pares.every(
    ([pedido, real]) =>
      normalizar(pedido) === '' || normalizar(pedido) === normalizar(real),
  );
}

/** OQ-01: con presupuesto, los eventos sin precio se excluyen. */
function cumplePresupuesto(
  evento: Evento,
  presupuesto: number | undefined,
): boolean {
  if (presupuesto === undefined) return true;
  const minima = evento.tarifaMinimaVigente();
  return minima !== null && minima <= presupuesto;
}

function normalizar(valor: string | undefined): string {
  return (valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function leerTasaUsdCop(
  entorno: Record<string, string | undefined>,
): number | undefined {
  const tasa = Number(entorno.TASA_USD_COP);
  return Number.isFinite(tasa) && tasa > 0 ? tasa : undefined;
}

/**
 * Retry-After admite segundos ("120") o una fecha HTTP ("Wed, 09 Dec 2026 05:00:00 GMT").
 * Si falta, es inválido o la fecha ya pasó, se usan 60 s.
 */
function calcularPausaMs(retryAfter: string | null, ahora: number): number {
  const valor = retryAfter?.trim() ?? '';
  if (/^\d+$/.test(valor)) return Number(valor) * 1000;
  const fecha = Date.parse(valor);
  if (Number.isFinite(fecha) && fecha > ahora) return fecha - ahora;
  return pausaPorDefectoMs;
}

function esSinResultados(mensaje: string): boolean {
  return /hasn'?t returned any results/i.test(mensaje);
}

function esAborto(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error.name === 'TimeoutError' || error.name === 'AbortError')
  );
}

function objeto(valor: unknown): Record<string, unknown> | undefined {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor)
    ? (valor as Record<string, unknown>)
    : undefined;
}

/** Texto no vacío (sin espacios sobrantes) o undefined. */
function texto(valor: unknown): string | undefined {
  if (typeof valor !== 'string') return undefined;
  const limpio = valor.trim();
  return limpio === '' ? undefined : limpio;
}