import { Module } from '@nestjs/common';
import { CoreModule } from './core/Core_Module';
import { HealthController } from './core/Health_Controller';
import { EventosModule } from './eventos/Eventos_Module';

@Module({
  imports: [CoreModule, EventosModule],
  controllers: [HealthController],
})
export class AppModule {}
