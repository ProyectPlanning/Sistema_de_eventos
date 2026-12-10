import { ErrorValidacion, ServicioNoDisponibleError } from '../Eventos_Errores';
import { StubConsultadorEventos, hoyBogota } from './Stub_Consultador_Eventos';

describe('StubConsultadorEventos', () => {
  const stub = new StubConsultadorEventos();
  const consultarCiudad = (ciudad: string) =>
    stub.consultarEventos({ zonaGeografica: { ciudad } });
  const ids = (eventos: { id: string }[]) => eventos.map((e) => e.id);

  describe('escenarios según la ciudad', () => {
    it('sin ciudad → E1, E3 y el externo, ambas fuentes disponibles', async () => {
      const resultado = await stub.consultarEventos({});

      expect(ids(resultado.eventos)).toEqual([
        'LOCAL-1',
        'LOCAL-3',
        'DATOSGOV-demo1',
      ]);
      expect(resultado.localesDisponibles).toBe(true);
      expect(resultado.externosDisponibles).toBe(true);
    });

    it('otra ciudad → mismo resultado que sin filtro', async () => {
      const resultado = await consultarCiudad('Bogotá');
      expect(ids(resultado.eventos)).toEqual([
        'LOCAL-1',
        'LOCAL-3',
        'DATOSGOV-demo1',
      ]);
    });

    it('Medellín → sin eventos, ambas fuentes disponibles', async () => {
      await expect(consultarCiudad('Medellín')).resolves.toEqual({
        eventos: [],
        localesDisponibles: true,
        externosDisponibles: true,
      });
    });

    it('"medellin" (sin tilde, minúsculas) se comporta igual que "Medellín"', async () => {
      await expect(consultarCiudad('medellin')).resolves.toEqual(
        await consultarCiudad('Medellín'),
      );
      await expect(consultarCiudad('MEDELLÍN')).resolves.toEqual(
        await consultarCiudad('Medellín'),
      );
    });

    it('StubSinExternos → E1 y E3, externosDisponibles false', async () => {
      const resultado = await consultarCiudad('StubSinExternos');

      expect(ids(resultado.eventos)).toEqual(['LOCAL-1', 'LOCAL-3']);
      expect(resultado.localesDisponibles).toBe(true);
      expect(resultado.externosDisponibles).toBe(false);
    });

    it('StubVacioSinExternos → sin eventos, externosDisponibles false', async () => {
      // Verifica el escenario de la lista vacía con una fuente caída (flujo alternativo de REQ-01 con la excepción b).
      // Arrange: el stub ya está creado arriba, la ciudad elige el escenario.
      // Act
      const resultado = await consultarCiudad('StubVacioSinExternos');

      // Assert
      expect(resultado.eventos).toEqual([]);
      expect(resultado.localesDisponibles).toBe(true);
      expect(resultado.externosDisponibles).toBe(false);
    });

    it('StubSinLocales → solo el externo, localesDisponibles false', async () => {
      const resultado = await consultarCiudad('StubSinLocales');

      expect(ids(resultado.eventos)).toEqual(['DATOSGOV-demo1']);
      expect(resultado.localesDisponibles).toBe(false);
      expect(resultado.externosDisponibles).toBe(true);
    });

    it('StubCaido → ServicioNoDisponibleError', async () => {
      await expect(consultarCiudad('StubCaido')).rejects.toBeInstanceOf(
        ServicioNoDisponibleError,
      );
    });
  });

  describe('validaciones de coherencia', () => {
    const inicio = new Date('2026-12-01T18:00:00-05:00');
    const fin = new Date('2026-12-01T22:00:00-05:00');

    async function erroresDe(promesa: Promise<unknown>) {
      const error = await promesa.catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ErrorValidacion);
      return (error as ErrorValidacion).errores;
    }

    it('presupuesto negativo → "no puede ser negativo"', async () => {
      await expect(
        erroresDe(stub.consultarEventos({ presupuestoMaximo: -1 })),
      ).resolves.toEqual([
        { campo: 'presupuestoMaximo', motivo: 'no puede ser negativo' },
      ]);
    });

    it('solo inicio o solo fin → "rango incompleto"', async () => {
      const esperado = [{ campo: 'rangoHorario', motivo: 'rango incompleto' }];
      await expect(
        erroresDe(stub.consultarEventos({ rangoHorario: { inicio } })),
      ).resolves.toEqual(esperado);
      await expect(
        erroresDe(stub.consultarEventos({ rangoHorario: { fin } })),
      ).resolves.toEqual(esperado);
    });

    it('fin <= inicio → "el fin debe ser posterior al inicio"', async () => {
      const esperado = [
        {
          campo: 'rangoHorario',
          motivo: 'el fin debe ser posterior al inicio',
        },
      ];
      await expect(
        erroresDe(
          stub.consultarEventos({ rangoHorario: { inicio: fin, fin: inicio } }),
        ),
      ).resolves.toEqual(esperado);
      await expect(
        erroresDe(
          stub.consultarEventos({ rangoHorario: { inicio, fin: inicio } }),
        ),
      ).resolves.toEqual(esperado);
    });

    it('presupuesto negativo + rango invertido → 2 errores en orden', async () => {
      await expect(
        erroresDe(
          stub.consultarEventos({
            presupuestoMaximo: -5,
            rangoHorario: { inicio: fin, fin: inicio },
          }),
        ),
      ).resolves.toEqual([
        { campo: 'presupuestoMaximo', motivo: 'no puede ser negativo' },
        {
          campo: 'rangoHorario',
          motivo: 'el fin debe ser posterior al inicio',
        },
      ]);
    });

    it('las validaciones van antes que los escenarios (StubCaido con presupuesto negativo → 400)', async () => {
      const promesa = stub.consultarEventos({
        zonaGeografica: { ciudad: 'StubCaido' },
        presupuestoMaximo: -1,
      });
      await expect(promesa).rejects.toBeInstanceOf(ErrorValidacion);
    });

    it('rango válido y presupuesto 0 → sin errores', async () => {
      await expect(
        stub.consultarEventos({
          presupuestoMaximo: 0,
          rangoHorario: { inicio, fin },
        }),
      ).resolves.toBeDefined();
    });
  });

  describe('hoyBogota', () => {
    it('devuelve fecha y hora ISO 8601 con zona -05:00', () => {
      expect(hoyBogota('19:00')).toMatch(/^\d{4}-\d{2}-\d{2}T19:00:00-05:00$/);
    });
  });
});
