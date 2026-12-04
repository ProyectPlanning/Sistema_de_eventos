import type { IRepositorioDeEventos } from '../Eventos_Repository';
import type { IProveedorEventosExternos } from '../Proveedor_Eventos_Externos';
import { Evento,Tarifa } from '../Eventos_Entity';
import { HorarioRango } from '../Horario_Rango';
import {
  ErrorRepositorio,
  ErrorProveedorExterno,
} from '../Eventos_Errores';


export const b = (s: string) => new Date(`${s}:00-05:00`);

export const hoy = '2026-12-01';
// 1. Stub del Reloj 

export const relojFijo = (hora = '12:00') => () => b(`${hoy}T${hora}`);

// 2. Stub del Repositorio Local
export function crearStubRepositorio(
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
export function crearStubProveedor(
  respuesta: Evento[] | Error = [],
): jest.Mocked<IProveedorEventosExternos> {
  return {
    obtenerEventosExternos: jest.fn().mockImplementation(async () => {
      if (respuesta instanceof Error || respuesta instanceof ErrorProveedorExterno) throw respuesta;
      return respuesta;
    }),
  };
}

// Datos de prueba locales E1–E5 usando la entidad real
export const crearDatosLocales = () => {
  const base = {
    origen: 'LOCAL' as const,
    descripcion: 'Descripción de prueba',
    pais: 'Colombia',
    departamento: 'Cundinamarca',
    ciudad: 'Bogotá',
    direccion: 'Calle 100',
    estado: 'VIGENTE' as const,
    urlOficial: 'https://eventos.test',
  };

  const E1 = new Evento({
    ...base,
    id: 'LOCAL-1',
    titulo: 'Concierto Parque',
    horario: new HorarioRango(b(`${hoy}T19:00`), b(`${hoy}T21:00`)),
    tarifas: [
      new Tarifa('General', 20000, true),
      new Tarifa('VIP', 50000, true),
    ],
    capacidadMaxima: 100,
    cuposDisponibles: 30,
  });

  const E2 = new Evento({
    ...base,
    id: 'LOCAL-2',
    titulo: 'Taller Arte',
    horario: new HorarioRango(b(`${hoy}T18:30`), b(`${hoy}T20:00`)),
    tarifas: [new Tarifa('Única', 35000, true)],
    capacidadMaxima: 20,
    cuposDisponibles: 0, // Sin cupos
  });

  const E3 = new Evento({
    ...base,
    id: 'LOCAL-3',
    titulo: 'Feria Libro',
    horario: new HorarioRango(b(`${hoy}T18:00`), b(`${hoy}T22:00`)),
    tarifas: [new Tarifa('Entrada libre', 0, true)],
    capacidadMaxima: null, // Sin aforo limitado
    cuposDisponibles: null,
  });

  const E4 = new Evento({
    ...base,
    id: 'LOCAL-4',
    titulo: 'Obra Teatro',
    horario: new HorarioRango(b(`${hoy}T14:00`), b(`${hoy}T16:00`)),
    tarifas: [new Tarifa('General', 15000, true)],
    capacidadMaxima: 50,
    cuposDisponibles: 10,
  });

  const E5 = new Evento({
    ...base,
    id: 'LOCAL-5',
    titulo: 'Expo Medellín',
    departamento: 'Antioquia',
    ciudad: 'Medellín',
    horario: new HorarioRango(b(`${hoy}T09:00`), b(`${hoy}T11:00`)),
    tarifas: [new Tarifa('General', 40000, true)],
    capacidadMaxima: null,
    cuposDisponibles: null,
  });

  return { E1, E2, E3, E4, E5 };
};