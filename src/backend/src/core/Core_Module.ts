import { Module } from '@nestjs/common';
import { DatabaseService } from './Database_Service';

/**
 * Comparte una sola conexión (pool) a PostgreSQL entre módulos.
 * La usan HealthController (AppModule) y RepositorioDeEventosPostgres (EventosModule).
 * Nest crea cada módulo una sola vez, así que todos reciben el mismo DatabaseService.
 */
@Module({
  providers: [DatabaseService],
  exports: [DatabaseService],
})
export class CoreModule {}
