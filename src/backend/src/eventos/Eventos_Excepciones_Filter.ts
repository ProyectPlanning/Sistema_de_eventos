import { Catch, HttpStatus, Logger } from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { ErrorValidacion, ServicioNoDisponibleError } from './Eventos_Errores';

export const mensajeServicioNoDisponible =
  'La búsqueda no está disponible por el momento. Intenta más tarde.';

/**
 * Traduce los errores de dominio de la consulta de eventos al contrato HTTP C1 (D-15, D-18):
 * - ErrorValidacion           → 400 { codigo: 'FILTRO_INVALIDO', errores }
 * - ServicioNoDisponibleError → 503 { codigo: 'SERVICIO_NO_DISPONIBLE', mensaje }
 * Cualquier otro error no pasa por aquí y sigue siendo el 500 por defecto de Nest.
 */
@Catch(ErrorValidacion, ServicioNoDisponibleError)
export class FiltroExcepcionesEventos implements ExceptionFilter {
  private readonly logger = new Logger('FiltroExcepcionesEventos');

  catch(
    error: ErrorValidacion | ServicioNoDisponibleError,
    host: ArgumentsHost,
  ): void {
    const respuesta = host.switchToHttp().getResponse<Response>();

    if (error instanceof ErrorValidacion) {
      respuesta.status(HttpStatus.BAD_REQUEST).json({
        codigo: 'FILTRO_INVALIDO',
        errores: error.errores,
      });
      return;
    }

    this.logger.warn(`Consulta de eventos no disponible: ${error.message}`);
    respuesta.status(HttpStatus.SERVICE_UNAVAILABLE).json({
      codigo: 'SERVICIO_NO_DISPONIBLE',
      mensaje: mensajeServicioNoDisponible,
    });
  }
}
