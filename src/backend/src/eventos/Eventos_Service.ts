import { Injectable } from '@nestjs/common';
import { IRepositorioDeEventos } from './Eventos_Repository';
import { IProveedorEventosExternos } from './Proveedor_Eventos_Externos';
import type {
  FiltroEventosDTO,
  ResultadoConsultaDTO,
  EventoDTO,
} from './Eventos_Dto';
import { Evento } from './Eventos_Entity';
import {
  ErrorValidacion,
  ServicioNoDisponibleError,
  ErrorRepositorio,
  ErrorProveedorExterno,
} from './Eventos_Errores';

@Injectable()
export class ConsultadorEventos {
  constructor(
    private readonly repositorio: IRepositorioDeEventos,
    private readonly proveedorExterno: IProveedorEventosExternos,
    private readonly reloj: () => Date,
  ) {}
  private validarCoherenciaFiltro(filtro: FiltroEventosDTO): void {
    // validación de presupuesto y del rango horario
    if (
      filtro.presupuestoMaximo !== undefined &&
      (Number.isNaN(filtro.presupuestoMaximo) || filtro.presupuestoMaximo < 0)
    ) {
      throw new ErrorValidacion([
        { campo: 'presupuestoMaximo', motivo: 'no puede ser negativo' },
      ]);
    }

    const inicio = filtro.rangoHorario?.inicio;
    const fin = filtro.rangoHorario?.fin;
    if (
      (inicio !== undefined && fin == undefined) ||
      (inicio == undefined && fin !== undefined)
    ) {
      throw new ErrorValidacion([
        { campo: 'rangoHorario', motivo: 'rango incompleto' },
      ]);
    }
    if (inicio !== undefined && fin !== undefined) {
      if (inicio.getTime() >= fin.getTime()) {
        throw new ErrorValidacion([
          {
            campo: 'rangoHorario',
            motivo: 'el fin debe ser posterior al inicio',
          },
        ]);
      }
    }
  }

  private mapearADTO(evento: Evento): EventoDTO {
    //Definir los datos que se van a pasar al frontend
    return {
      id: evento.props.id,
      origen: evento.props.origen,
      titulo: evento.props.titulo,
      descripcion: evento.props.descripcion,
      pais: evento.props.pais,
      departamento: evento.props.departamento,
      ciudad: evento.props.ciudad,
      direccion: evento.props.direccion,
      horario: evento.props.horario.aDTO(),
      tarifaMinimaCop: evento.tarifaMinimaVigente(),
      urlOficial: evento.props.urlOficial,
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
      eventosLocales = await this.repositorio.buscarPorCriterios(
        // obteniendo eventos locales
        filtro.zonaGeografica,
        filtro.presupuestoMaximo,
      );
    } catch (error) {
      // EXCEPCIÓN C: eventos locales no disponibles
      if (error instanceof ErrorRepositorio) {
        localesDisponibles = false;
      } else {
        throw error;
      }
    }

    let eventosExternos: Evento[] = [];
    try {
      const respuestaExterna =
        await this.proveedorExterno.obtenerEventosExternos(filtro); // obteniendo eventos externos
      eventosExternos = respuestaExterna;
    } catch (error) {
      if (error instanceof ErrorProveedorExterno) {
        if (!localesDisponibles) {
          throw new ServicioNoDisponibleError(); // EXCEPCIÓN D: ambas fuentes fallaron
        }
        externosDisponibles = false; // EXCEPCIÓN B:eventos externos no disponibles
        eventosExternos = [];
      } else {
        throw error;
      }
    }

    const eventosCandidatos = eventosLocales.concat(eventosExternos);

    const listaFinal: EventoDTO[] = [];
    for (const evento of eventosCandidatos) {
      if (evento.tieneCupoDisponible() && evento.estaVigente(this.reloj())) {
        // BR-01: el evento debe tener al menos un cupo disponible y estar vigente
        if (
          !filtro.rangoHorario ||
          (filtro.rangoHorario.inicio &&
            filtro.rangoHorario.fin &&
            evento.props.horario.coincideConRango(
              filtro.rangoHorario.inicio,
              filtro.rangoHorario.fin,
            ))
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
