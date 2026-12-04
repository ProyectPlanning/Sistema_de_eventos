import type { IRepositorioDeEventos } from '../Eventos_Repository';
import type { IProveedorEventosExternos } from '../Proveedor_Eventos_Externos';
import { Evento } from '../Eventos_Entity';
import { HorarioRango } from '../Horario_Rango';
import {
  ErrorRepositorio,
  ErrorProveedorExterno,
} from '../Eventos_Errores';

const b = (s: string) => new Date(`${s}:00-05:00`);

// 1. Stub del Reloj 
const relojFijo = (fechaIso = '2026-12-01T12:00') => () => b(fechaIso);

// 2. Stub del Repositorio Local
function crearStubRepositorio(
  respuesta: Evento[] | Error = [],
): jest.Mocked<IRepositorioDeEventos> {
  return {
    buscarPorCriterios: jest.fn().mockImplementation(async () => {
      if (respuesta instanceof Error || respuesta instanceof ErrorRepositorio) throw respuesta;
      return respuesta;
    }),
  };
}

// 3. Stub del Proveedor Externo
function crearStubProveedor(
  respuesta: Evento[] | Error = [],
): jest.Mocked<IProveedorEventosExternos> {
  return {
    obtenerEventosExternos: jest.fn().mockImplementation(async () => {
      if (respuesta instanceof Error || respuesta instanceof ErrorProveedorExterno) throw respuesta;
      return respuesta;
    }),
  };
}

// 4. Stub / Builder de Evento con valores por defecto 
function crearEventoStub(
  overrides: Partial<Evento['props']> & {
    cupoDisponible?: boolean;
    vigente?: boolean;
    tarifaMinima?: number;
  } = {},
): Evento {
  const {
    cupoDisponible = true,
    vigente = true,
    tarifaMinima = 50000,
    ...propsOverrides
  } = overrides;

  const props = {
    id: 'evt-1',
    origen: 'LOCAL' as const,
    titulo: 'Concierto de Prueba',
    descripcion: 'Descripción del evento',
    pais: 'Colombia',
    departamento: 'Cundinamarca',
    ciudad: 'Bogotá',
    direccion: 'Calle 100 # 15-20',
    horario: new HorarioRango(b('2026-12-01T18:00'), b('2026-12-01T21:00')),
    urlOficial: 'https://ejemplo.com/evento',
    ...propsOverrides,
  };

  return {
    props,
    tieneCupoDisponible: jest.fn().mockReturnValue(cupoDisponible),
    estaVigente: jest.fn().mockReturnValue(vigente),
    tarifaMinimaVigente: jest.fn().mockReturnValue(tarifaMinima),
  } as unknown as Evento;
}