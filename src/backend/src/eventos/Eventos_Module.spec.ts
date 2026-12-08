import { Test } from '@nestjs/testing';
import { DatabaseService } from '../core/Database_Service';
import { AdaptadorDeEventosExternos } from './Adaptador_Eventos_Externos';
import { IRepositorioDeEventos } from './Eventos_Repository';
import { EventosModule } from './Eventos_Module';
import { ConsultadorEventos } from './Eventos_Service';
import { IProveedorEventosExternos } from './Proveedor_Eventos_Externos';
import { RepositorioDeEventosPostgres } from './Repositorio_Eventos_Postgres';
import { StubConsultadorEventos } from './stubs/Stub_Consultador_Eventos';

/**
 * T-12: qué implementación entrega el módulo según USAR_STUBS.
 * No toca la BD ni internet: DatabaseService se reemplaza y ningún proveedor se consulta.
 */
describe('EventosModule (cableado de T-12)', () => {
  const usarStubsOriginal = process.env.USAR_STUBS;

  afterEach(() => {
    if (usarStubsOriginal === undefined) delete process.env.USAR_STUBS;
    else process.env.USAR_STUBS = usarStubsOriginal;
  });

  async function compilarModulo() {
    return Test.createTestingModule({ imports: [EventosModule] })
      .overrideProvider(DatabaseService)
      .useValue({ query: jest.fn(), onModuleDestroy: jest.fn() })
      .compile();
  }

  it('sin USAR_STUBS: usa ConsultadorEventos real con PostgreSQL y SerpApi', async () => {
    // Arrange
    delete process.env.USAR_STUBS;

    // Act
    const modulo = await compilarModulo();

    // Assert
    expect(modulo.get(ConsultadorEventos)).toBeInstanceOf(ConsultadorEventos);
    expect(modulo.get(IRepositorioDeEventos)).toBeInstanceOf(
      RepositorioDeEventosPostgres,
    );
    expect(modulo.get(IProveedorEventosExternos)).toBeInstanceOf(
      AdaptadorDeEventosExternos,
    );
    await modulo.close();
  });

  it('con USAR_STUBS=true: usa StubConsultadorEventos (D-19)', async () => {
    // Arrange
    process.env.USAR_STUBS = 'true';

    // Act
    const modulo = await compilarModulo();

    // Assert
    expect(modulo.get(ConsultadorEventos)).toBeInstanceOf(
      StubConsultadorEventos,
    );
    await modulo.close();
  });

  it('el servicio real consulta el repositorio con la zona y el presupuesto del filtro', async () => {
    // Arrange: la BD simulada no devuelve filas; SerpApi se reemplaza por un proveedor vacío.
    delete process.env.USAR_STUBS;
    const query = jest.fn().mockResolvedValue({ rows: [] });
    const modulo = await Test.createTestingModule({ imports: [EventosModule] })
      .overrideProvider(DatabaseService)
      .useValue({ query, onModuleDestroy: jest.fn() })
      .overrideProvider(IProveedorEventosExternos)
      .useValue({ obtenerEventosExternos: jest.fn().mockResolvedValue([]) })
      .compile();
    const servicio = modulo.get(ConsultadorEventos);

    // Act
    const resultado = await servicio.consultarEventos({
      zonaGeografica: { ciudad: 'Cali' },
      presupuestoMaximo: 0,
    });

    // Assert: llegó a la BD con los parámetros ($1 país, $2 depto, $3 ciudad, $4 presupuesto)
    expect(query).toHaveBeenCalledWith(expect.any(String), [
      null,
      null,
      'Cali',
      0,
    ]);
    expect(resultado).toEqual({
      eventos: [],
      localesDisponibles: true,
      externosDisponibles: true,
    });
    await modulo.close();
  });
});
