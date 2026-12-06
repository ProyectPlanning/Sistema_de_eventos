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
    let errores = [];
    if (
      filtro.presupuestoMaximo !== undefined &&
      (Number.isNaN(filtro.presupuestoMaximo) || filtro.presupuestoMaximo < 0)
    ) {
      errores.push({
        campo: 'presupuestoMaximo',
        motivo: 'no puede ser negativo',
      });
    }

    const inicio = filtro.rangoHorario?.inicio;
    const fin = filtro.rangoHorario?.fin;
    if (
      (inicio !== undefined && fin == undefined) ||
      (inicio == undefined && fin !== undefined)
    ) {
      errores.push({ campo: 'rangoHorario', motivo: 'rango incompleto' });
    }
    if (inicio !== undefined && fin !== undefined) {
      if (inicio.getTime() >= fin.getTime()) {
        errores.push({
          campo: 'rangoHorario',
          motivo: 'el fin debe ser posterior al inicio',
        });
      }
    }
    if (errores.length > 0) {
      throw new ErrorValidacion(errores);
    }
  }
  private validarEvento(evento: Evento, filtro: FiltroEventosDTO): boolean {
    // BR-01: el evento debe tener al menos un cupo disponible y estar vigente
    if (evento.tieneCupoDisponible() && evento.estaVigente(this.reloj())) {
      if (
        !filtro.rangoHorario ||
        (filtro.rangoHorario.inicio &&
          filtro.rangoHorario.fin &&
          evento.props.horario.coincideConRango(
            filtro.rangoHorario.inicio,
            filtro.rangoHorario.fin,
          ))
      ) {
        //BR-02: al menos una de sus tarifas vigentes es menor o igual al presupuesto máximo
        if (filtro.presupuestoMaximo !== undefined) {
          const tarifa = evento.tarifaMinimaVigente();
          if (tarifa !== null && tarifa <= filtro.presupuestoMaximo) {
            return true;
          }
        } else {
          return true;
        }
      }
    }
    return false;
  }
  private mezclarAleatorio(lista: EventoDTO[]): void {
    for (let i = lista.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1)); // posición al azar entre 0 e i
      [lista[i], lista[j]] = [lista[j], lista[i]]; // intercambia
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
  private ordenarEventos(lista: EventoDTO[]): void {
    lista.sort((a, b) => {
      // 1. Mandar los null (o undefined) siempre al final
      if (a.tarifaMinimaCop == null && b.tarifaMinimaCop == null) {
        return this.desempatarPorPrimeraLetra(a.titulo, b.titulo);
      }
      if (a.tarifaMinimaCop == null) return 1; // 'a' va después de 'b'
      if (b.tarifaMinimaCop == null) return -1; // 'a' va antes que 'b'

      // 2. Ordenar por tarifaMinimaCop ascendente
      if (a.tarifaMinimaCop !== b.tarifaMinimaCop) {
        return a.tarifaMinimaCop - b.tarifaMinimaCop;
      }

      // 3. Desempate único por la primera letra del título
      return this.desempatarPorPrimeraLetra(a.titulo, b.titulo);
    });
  }

  private desempatarPorPrimeraLetra(tituloA: string, tituloB: string): number {
    const primeraA = (tituloA.trim()[0] ?? '').toLowerCase();
    const primeraB = (tituloB.trim()[0] ?? '').toLowerCase();

    if (primeraA === primeraB) return 0; // Si empiezan por la misma letra, mantiene el orden original
    return primeraA < primeraB ? -1 : 1;
  }
  async consultarEventos(
    filtro: FiltroEventosDTO,
  ): Promise<ResultadoConsultaDTO> {
    // EXCEPCIÓN A: propaga error si hay precios negativos o fechas incoherentes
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
      //aplicar BR-01 Y BR-02
      if (this.validarEvento(evento, filtro)) {
        listaFinal.push(this.mapearADTO(evento));
      }
    }
    //aplicar BR-03:Si no se ingresa ningún filtro, se muestran eventos de forma aleatoria.
    if (Object.values(filtro).every((valor) => valor === undefined)) {
      this.mezclarAleatorio(listaFinal);
    } else {
      this.ordenarEventos(listaFinal);
    }

    return {
      eventos: listaFinal,
      localesDisponibles,
      externosDisponibles,
    };
  }
}
