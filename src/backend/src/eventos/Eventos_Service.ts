import { Injectable } from '@nestjs/common';
import { IRepositorioDeEventos } from './Eventos_Repository';
import { IProveedorEventosExternos } from './Proveedor_Eventos_Externos';
import type { FiltroEventosDTO, ResultadoConsultaDTO,EventoDTO } from './Eventos_Dto';
import { Evento } from './Eventos_Entity';
import { ErrorValidacion, ServicioNoDisponibleError } from './Eventos_Errores';

@Injectable()
export class ConsultadorEventos {
  constructor(
    private readonly repositorio: IRepositorioDeEventos,
    private readonly proveedorExterno: IProveedorEventosExternos,
    // T05 define cómo se inyecta el reloj (token) al registrar este provider.
  ) {}
  private validarCoherenciaFiltro(filtro: FiltroEventosDTO): void { // validación de presupuesto y del rango horario
    if (
      filtro.presupuestoMaximo !== undefined &&
      (Number.isNaN(filtro.presupuestoMaximo) || filtro.presupuestoMaximo < 0)
    ) {
      throw new ErrorValidacion(
        [{campo:'presupuestoMaximo',motivo:'El presupuesto máximo no puede ser negativo.'}]
      );
    }

    const inicio = filtro.rangoHorario?.inicio;
    const fin = filtro.rangoHorario?.fin;

    if (inicio !== undefined && fin !== undefined) {
      if (inicio.getTime() >= fin.getTime()) {
        throw new ErrorValidacion(
          [{campo:'rangoHorario',motivo:'La fecha de inicio debe ser anterior a la fecha de fin.'}]
        );
      }
    }
  }

  private mapearADTO(evento: Evento): EventoDTO { //Definir los datos que se van a pasar al frontend
    return {
        id: evento.props.id, 
        origen:evento.props.origen,
        titulo: evento.props.titulo,
        descripcion: evento.props.descripcion,
        pais: evento.props.pais,
        departamento: evento.props.departamento,
        ciudad: evento.props.ciudad,
        direccion: evento.props.direccion,
        horario: evento.props.horario.aDTO() ,
        tarifaMinimaCop: evento.tarifaMinimaVigente(), 
        urlOficial: evento.props.urlOficial
    };
  }
  async consultarEventos(
    filtro: FiltroEventosDTO,
  ): Promise<ResultadoConsultaDTO> {
    // EXCEPCIÓN A: propaga InvalidFieldError si hay precios negativos o fechas incoherentes
    this.validarCoherenciaFiltro(filtro);

    let localesDisponibles = true;
    let externosDisponibles = true;

    let eventosLocales: Evento[] = [];
    try {
      eventosLocales = await this.repositorio.buscarPorCriterios( // obteniendo eventos locales
        filtro.zonaGeografica,
        filtro.presupuestoMaximo,
      );
    } catch (error) {
      localesDisponibles = false; // EXCEPCIÓN C: eventos locales no disponibles
      eventosLocales = [];
    
    }

    let eventosExternos: Evento[] = [];
    try {
      const respuestaExterna =
        await this.proveedorExterno.obtenerEventosExternos(filtro); // obteniendo eventos externos
      eventosExternos = respuestaExterna;
    } catch (error) {

      if (!localesDisponibles) {
        throw new ServicioNoDisponibleError; // EXCEPCIÓN D: ambas fuentes fallaron
      }
      externosDisponibles = false; // EXCEPCIÓN B:eventos externos no disponibles
      eventosExternos = [];
     
    }

    const eventosCandidatos = eventosLocales.concat(eventosExternos);

    const listaFinal: EventoDTO[] = [];
    for (const evento of eventosCandidatos) {
      if (evento.tieneCupoDisponible()) { // BR-01: el evento debe tener al menos un cupo disponible en alguna de sus tarifas
        if (
          !filtro.rangoHorario ||
          evento.props.horario.coincideConRango(filtro.rangoHorario.inicio,filtro.rangoHorario.fin)
        ) {
          listaFinal.push(this.mapearADTO(evento));
        }
      }
    }

    return {
      eventos: listaFinal,
      localesDisponibles,
      externosDisponibles,
    };
  }
}
