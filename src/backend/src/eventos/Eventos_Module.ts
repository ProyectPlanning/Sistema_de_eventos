import { Logger, Module } from '@nestjs/common';
import { ControladorDeEventos } from './Eventos_Controller';
import { ConsultadorEventos } from './Eventos_Service';
import { StubConsultadorEventos } from './stubs/Stub_Consultador_Eventos';

/**
 * true  → las capas que aún no existen (o que dependen de BD/internet) se enlazan a stubs de eventos/stubs/.
 * false → se usan las implementaciones reales.
 * IMPORTANTE: es una FUNCIÓN y se llama dentro de useFactory, nunca al cargar el archivo.
 * main.ts carga .env DESPUÉS de importar AppModule; leer process.env al importar daría siempre undefined fuera de Docker.
 */
export function usarStubs(): boolean {
  return process.env.USAR_STUBS === 'true';
}

@Module({
  controllers: [ControladorDeEventos],
  providers: [
    {
      provide: ConsultadorEventos,
      // El servicio real llega en T05. Hasta entonces SIEMPRE se usa el stub ("el stub baja por las capas").
      useFactory: () => {
        if (!usarStubs()) {
          new Logger('EventosModule').warn(
            'ConsultadorEventos real aún no disponible (T05): se usa StubConsultadorEventos',
          );
        }
        return new StubConsultadorEventos();
      },
    },
  ],
})
export class EventosModule {}
