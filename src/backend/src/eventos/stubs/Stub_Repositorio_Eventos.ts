import type { IRepositorioDeEventos } from '../Eventos_Repository';
import { Evento, Tarifa } from '../Eventos_Entity';
import { HorarioRango } from '../Horario_Rango';
import { ErrorRepositorio } from '../Eventos_Errores';
import { ZonaGeograficaDTO } from '../Eventos_Dto';

export type ModoStub = 'ok' | 'falla';

export const hoy = '2026-12-01';
export const b = (s: string): Date => new Date(`${s}:00-05:00`);
export const relojFijo =
  (hora = '12:00') =>
  (): Date =>
    b(`${hoy}T${hora}`);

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

export class StubRepositorioEventos implements IRepositorioDeEventos {
  private readonly eventos: Evento[];

  constructor(
    private readonly modo: ModoStub = 'ok',
    eventosPersonalizados?: Evento[],
  ) {
    // Por defecto carga E1–E5, pero permite pasar una lista distinta en tests específicos
    this.eventos = eventosPersonalizados ?? Object.values(crearDatosLocales());
  }

  async buscarPorCriterios(
    _zona?: ZonaGeograficaDTO,
    _presupuestoMax?: number,
  ): Promise<Evento[]> {
    if (this.modo === 'falla') {
      throw new ErrorRepositorio('Fallo simulado en el repositorio de eventos');
    }
    return this.eventos;
  }
}
