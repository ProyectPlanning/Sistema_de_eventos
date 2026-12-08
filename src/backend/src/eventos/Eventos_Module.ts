import { Logger, Module } from '@nestjs/common';
import { CoreModule } from '../core/Core_Module';
import { DatabaseService } from '../core/Database_Service';
import { AdaptadorDeEventosExternos } from './Adaptador_Eventos_Externos';
import { ControladorDeEventos } from './Eventos_Controller';
import { IRepositorioDeEventos } from './Eventos_Repository';
import { ConsultadorEventos } from './Eventos_Service';
import { IProveedorEventosExternos } from './Proveedor_Eventos_Externos';
import { RepositorioDeEventosPostgres } from './Repositorio_Eventos_Postgres';
import { StubConsultadorEventos } from './stubs/Stub_Consultador_Eventos';

/**
 * true  → el controlador usa StubConsultadorEventos (D-19): datos fijos y escenarios
 *         (StubCaido, StubSinLocales…) sin BD ni internet. Lo usan el frontend y los e2e.
 * false → implementaciones reales (T-12): ConsultadorEventos + PostgreSQL + SerpApi.
 * IMPORTANTE: es una FUNCIÓN y se llama dentro de useFactory, nunca al cargar el archivo.
 * main.ts carga .env DESPUÉS de importar AppModule; leer process.env al importar daría siempre undefined fuera de Docker.
 */
export function usarStubs(): boolean {
  return process.env.USAR_STUBS === 'true';
}

@Module({
  imports: [CoreModule],
  controllers: [ControladorDeEventos],
  providers: [
    // C5: eventos locales desde PostgreSQL (T-10).
    {
      provide: IRepositorioDeEventos,
      useFactory: (db: DatabaseService) => new RepositorioDeEventosPostgres(db),
      inject: [DatabaseService],
    },
    // C6: eventos externos desde SerpApi (T-11, ADR-0008). Lee SERPAPI_API_KEY en cada consulta.
    {
      provide: IProveedorEventosExternos,
      useFactory: () => new AdaptadorDeEventosExternos(),
    },
    // C2: el servicio recibe sus dependencias por constructor. El reloj se inyecta para
    // poder fijar "hoy" en las pruebas; aquí es la hora real.
    {
      provide: ConsultadorEventos,
      useFactory: (
        repositorio: IRepositorioDeEventos,
        proveedorExterno: IProveedorEventosExternos,
      ) => {
        const logger = new Logger('EventosModule');
        if (usarStubs()) {
          logger.warn('USAR_STUBS=true: se usa StubConsultadorEventos');
          return new StubConsultadorEventos();
        }
        logger.log('Se usa ConsultadorEventos real (PostgreSQL + SerpApi)');
        return new ConsultadorEventos(
          repositorio,
          proveedorExterno,
          () => new Date(),
        );
      },
      inject: [IRepositorioDeEventos, IProveedorEventosExternos],
    },
  ],
})
export class EventosModule {}
