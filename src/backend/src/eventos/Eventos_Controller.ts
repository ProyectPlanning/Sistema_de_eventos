import {
  BadRequestException,
  Controller,
  Get,
  Query,
  UseFilters,
  ValidationPipe,
} from '@nestjs/common';
import { ConsultaEventosQueryDTO } from './Eventos_Dto';
import type {
  FiltroEventosDTO,
  ResultadoConsultaDTO,
  ZonaGeograficaDTO,
} from './Eventos_Dto';
import { FiltroExcepcionesEventos } from './Eventos_Excepciones_Filter';
import { ConsultadorEventos } from './Eventos_Service';

/** Valida tipos y formato de la query (D-18) y responde 400 FILTRO_INVALIDO con un error por campo. */
export const pipeConsultaEventos = new ValidationPipe({
  transform: true,
  whitelist: true, // descarta parámetros desconocidos
  forbidNonWhitelisted: false, // ...sin error
  exceptionFactory: (errores) =>
    new BadRequestException({
      codigo: 'FILTRO_INVALIDO',
      errores: errores.map((e) => ({
        campo: e.property,
        motivo: Object.values(e.constraints ?? {})[0] ?? 'valor inválido',
      })),
    }),
});

/** Convierte la query HTTP ya validada en el filtro de dominio. Solo incluye las claves presentes. */
export function aFiltroEventos(
  query: ConsultaEventosQueryDTO,
): FiltroEventosDTO {
  const filtro: FiltroEventosDTO = {};

  const zona: ZonaGeograficaDTO = {};
  if (query.pais !== undefined) zona.pais = query.pais;
  if (query.departamento !== undefined) zona.departamento = query.departamento;
  if (query.ciudad !== undefined) zona.ciudad = query.ciudad;
  if (Object.keys(zona).length > 0) filtro.zonaGeografica = zona;

  if (query.presupuestoMaximo !== undefined) {
    filtro.presupuestoMaximo = Number(query.presupuestoMaximo);
  }

  // El rango incompleto se pasa igual: decidir si es válido le toca al servicio.
  if (query.horarioInicio !== undefined || query.horarioFin !== undefined) {
    const rango: { inicio?: Date; fin?: Date } = {};
    if (query.horarioInicio !== undefined)
      rango.inicio = new Date(query.horarioInicio);
    if (query.horarioFin !== undefined) rango.fin = new Date(query.horarioFin);
    filtro.rangoHorario = rango;
  }

  return filtro;
}

@Controller('eventos')
@UseFilters(FiltroExcepcionesEventos)
export class ControladorDeEventos {
  constructor(private readonly consultador: ConsultadorEventos) {}

  @Get()
  consultar(
    @Query(pipeConsultaEventos) query: ConsultaEventosQueryDTO,
  ): Promise<ResultadoConsultaDTO> {
    return this.consultador.consultarEventos(aFiltroEventos(query));
  }
}
