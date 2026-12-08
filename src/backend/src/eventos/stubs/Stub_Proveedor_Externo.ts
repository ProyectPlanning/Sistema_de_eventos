import type { IProveedorEventosExternos } from '../Proveedor_Eventos_Externos';
import { Evento, Tarifa } from '../Eventos_Entity';
import { HorarioRango } from '../Horario_Rango';
import { ErrorProveedorExterno } from '../Eventos_Errores';
import { b, hoy, type ModoStub } from './Stub_Repositorio_Eventos';
import { FiltroEventosDTO } from '../Eventos_Dto';

export const crearDatosExternos = () => {
  const base = {
    origen: 'EXTERNO' as const,
    descripcion: 'Evento obtenido desde fuente externa de prueba',
    pais: 'Colombia',
    departamento: 'Cundinamarca',
    ciudad: 'Bogotá',
    direccion: 'Av. El Dorado # 68',
    estado: 'VIGENTE' as const,
    urlOficial: 'https://api-externa.eventos.test',
  };

  const EXT1 = new Evento({
    ...base,
    id: 'APICOL-1',
    titulo: 'Festival Gastronómico Externo',
    horario: new HorarioRango(b(`${hoy}T12:00`), b(`${hoy}T17:00`)),
    tarifas: [new Tarifa('Entrada General', 25000, true)],
    capacidadMaxima: 200,
    cuposDisponibles: 85,
  });

  const EXT2 = new Evento({
    ...base,
    id: 'APICOL-2',
    titulo: 'Conferencia Tech Latam',
    horario: new HorarioRango(b(`${hoy}T19:30`), b(`${hoy}T21:30`)),
    tarifas: [new Tarifa('Registro Gratuito', 0, true)],
    capacidadMaxima: null,
    cuposDisponibles: null,
  });

  return { EXT1, EXT2 };
};

export class StubProveedorExterno implements IProveedorEventosExternos {
  private readonly eventos: Evento[];

  constructor(
    private readonly modo: ModoStub = 'ok',
    eventosPersonalizados?: Evento[],
  ) {
    // Por defecto carga los eventos externos de prueba, o los que pases en un test
    this.eventos = eventosPersonalizados ?? Object.values(crearDatosExternos());
  }

  async obtenerEventosExternos(_filtro: FiltroEventosDTO): Promise<Evento[]> {
    if (this.modo === 'falla') {
      throw new ErrorProveedorExterno([
        { proveedor: 'DATOSGOV', causa: 'RED' },
      ]);
    }
    return this.eventos;
  }
}
