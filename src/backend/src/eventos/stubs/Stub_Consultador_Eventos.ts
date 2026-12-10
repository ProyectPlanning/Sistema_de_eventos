import type {
  EventoDTO,
  FiltroEventosDTO,
  ResultadoConsultaDTO,
} from '../Eventos_Dto';
import { ErrorValidacion, ServicioNoDisponibleError } from '../Eventos_Errores';
import type { ConsultadorEventos } from '../Eventos_Service';

/**
 * Doble de ConsultadorEventos (D-19). Lo usa el módulo hasta que llegue T05, el frontend (T03)
 * para pintar todos los estados por HTTP real, y Jest como doble.
 *
 * Escenarios según `ciudad` (sin distinguir mayúsculas ni tildes):
 *   Medellín        → sin eventos, ambas fuentes disponibles
 *   StubSinExternos → E1 y E3, externosDisponibles: false
 *   StubVacioSinExternos → sin eventos, externosDisponibles: false (lista vacía con una fuente caída, T-21)
 *   StubSinLocales  → solo el evento externo, localesDisponibles: false
 *   StubCaido       → ServicioNoDisponibleError (503)
 *   otra / ausente  → E1, E3 y el evento externo
 * 
 */
export class StubConsultadorEventos implements Pick<
  ConsultadorEventos,
  'consultarEventos'
> {
  consultarEventos(filtro: FiltroEventosDTO): Promise<ResultadoConsultaDTO> {
    const errores = validarCoherencia(filtro);
    if (errores.length > 0) {
      return Promise.reject(new ErrorValidacion(errores));
    }

    const locales = [eventoConciertoParque(), eventoFeriaLibro()];
    const externos = [eventoCienciaAbierta()];

    switch (normalizar(filtro.zonaGeografica?.ciudad)) {
      case 'medellin':
        return Promise.resolve({
          eventos: [],
          localesDisponibles: true,
          externosDisponibles: true,
        });
      case 'stubsinexternos':
        return Promise.resolve({
          eventos: locales,
          localesDisponibles: true,
          externosDisponibles: false,
        });
      case 'stubvaciosinexternos':
        return Promise.resolve({
          eventos: [],
          localesDisponibles: true,
          externosDisponibles: false,
        });
      case 'stubsinlocales':
        return Promise.resolve({
          eventos: externos,
          localesDisponibles: false,
          externosDisponibles: true,
        });
      case 'stubcaido':
        return Promise.reject(new ServicioNoDisponibleError());
      default:
        return Promise.resolve({
          eventos: [...locales, ...externos],
          localesDisponibles: true,
          externosDisponibles: true,
        });
    }
  }
}

/** Mismas reglas y mismo orden que aplicará el servicio real (T05). */
function validarCoherencia(
  filtro: FiltroEventosDTO,
): { campo: string; motivo: string }[] {
  const errores: { campo: string; motivo: string }[] = [];

  if (filtro.presupuestoMaximo !== undefined && filtro.presupuestoMaximo < 0) {
    errores.push({
      campo: 'presupuestoMaximo',
      motivo: 'no puede ser negativo',
    });
  }

  const rango = filtro.rangoHorario;
  if (rango) {
    const { inicio, fin } = rango;
    if (inicio === undefined || fin === undefined) {
      errores.push({ campo: 'rangoHorario', motivo: 'rango incompleto' });
    } else if (fin.getTime() <= inicio.getTime()) {
      errores.push({
        campo: 'rangoHorario',
        motivo: 'el fin debe ser posterior al inicio',
      });
    }
  }

  return errores;
}

function normalizar(texto: string | undefined): string {
  return (texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Fecha de hoy en Bogotá (UTC-05:00, sin horario de verano), formato YYYY-MM-DD. */
function fechaHoyBogota(): string {
  return new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);
}

/** "19:00" → "2026-12-01T19:00:00-05:00", con la fecha de hoy en Bogotá. */
export function hoyBogota(hora: string): string {
  return `${fechaHoyBogota()}T${hora}:00-05:00`;
}

// Datos de prueba E1 y E3 (sección 3.5 del diseño de datos) y un evento externo de demostración.
function eventoConciertoParque(): EventoDTO {
  return {
    id: 'LOCAL-1',
    origen: 'LOCAL',
    titulo: 'Concierto Parque',
    descripcion: 'Concierto al aire libre con bandas locales.',
    pais: 'Colombia',
    departamento: 'Bogotá D.C.',
    ciudad: 'Bogotá',
    direccion: 'Parque Simón Bolívar',
    horario: {
      tipo: 'RANGO',
      inicio: hoyBogota('19:00'),
      fin: hoyBogota('21:00'),
    },
    tarifaMinimaCop: 20000,
    urlOficial: null,
  };
}

function eventoFeriaLibro(): EventoDTO {
  return {
    id: 'LOCAL-3',
    origen: 'LOCAL',
    titulo: 'Feria Libro',
    descripcion: 'Feria de editoriales independientes. Entrada libre.',
    pais: 'Colombia',
    departamento: 'Bogotá D.C.',
    ciudad: 'Bogotá',
    direccion: null,
    horario: {
      tipo: 'RANGO',
      inicio: hoyBogota('18:00'),
      fin: hoyBogota('22:00'),
    },
    tarifaMinimaCop: 0,
    urlOficial: null,
  };
}

function eventoCienciaAbierta(): EventoDTO {
  return {
    id: 'DATOSGOV-demo1',
    origen: 'EXTERNO',
    titulo: 'Encuentro de Ciencia Abierta',
    descripcion: 'Charlas abiertas sobre datos y ciencia ciudadana.',
    pais: 'Colombia',
    departamento: 'Bogotá D.C.',
    ciudad: 'Bogotá',
    direccion: null,
    horario: {
      tipo: 'RECURRENTE',
      diasSemana: ['LUNES', 'MIERCOLES'],
      horaInicio: '18:00',
      horaFin: '20:00',
      fechaLimite: `${fechaHoyBogota().slice(0, 4)}-12-31`,
    },
    tarifaMinimaCop: null,
    urlOficial: 'https://www.datos.gov.co/',
  };
}
