import { HttpStatus, Logger } from '@nestjs/common';
import type { ArgumentsHost } from '@nestjs/common';
import { ControladorDeEventos, aFiltroEventos } from './Eventos_Controller';
import { ConsultaEventosQueryDTO } from './Eventos_Dto';
import type { ResultadoConsultaDTO } from './Eventos_Dto';
import { ErrorValidacion, ServicioNoDisponibleError } from './Eventos_Errores';
import { FiltroExcepcionesEventos } from './Eventos_Excepciones_Filter';
import type { ConsultadorEventos } from './Eventos_Service';

describe('ControladorDeEventos.consultar', () => {
  it('pasa el filtro al servicio y devuelve su resultado tal cual (200)', async () => {
    // Arrange
    const resultado: ResultadoConsultaDTO = {
      eventos: [],
      localesDisponibles: true,
      externosDisponibles: false,
    };
    const consultador = {
      consultarEventos: jest.fn().mockResolvedValue(resultado),
    };
    const controlador = new ControladorDeEventos(
      consultador as unknown as ConsultadorEventos,
    );
    const query = Object.assign(new ConsultaEventosQueryDTO(), {
      ciudad: 'Cali',
      presupuestoMaximo: '0',
    });

    // Act
    const respuesta = await controlador.consultar(query);

    // Assert: el presupuesto llega al servicio como número y la respuesta no se modifica
    expect(consultador.consultarEventos).toHaveBeenCalledWith({
      zonaGeografica: { ciudad: 'Cali' },
      presupuestoMaximo: 0,
    });
    expect(respuesta).toBe(resultado);
  });
});

describe('aFiltroEventos', () => {
  it('sin parámetros devuelve {} (sin claves undefined)', () => {
    expect(aFiltroEventos({})).toStrictEqual({});
  });

  it('convierte ciudad, presupuesto y rango completo', () => {
    const filtro = aFiltroEventos({
      ciudad: 'Bogotá',
      presupuestoMaximo: '50000',
      horarioInicio: '2026-12-01T18:00:00-05:00',
      horarioFin: '2026-12-01T22:00:00-05:00',
    });

    expect(filtro).toStrictEqual({
      zonaGeografica: { ciudad: 'Bogotá' },
      presupuestoMaximo: 50000,
      rangoHorario: {
        inicio: new Date('2026-12-01T23:00:00.000Z'),
        fin: new Date('2026-12-02T03:00:00.000Z'),
      },
    });
  });

  it('con solo horarioInicio, rangoHorario lleva solo inicio', () => {
    const filtro = aFiltroEventos({ horarioInicio: '2026-12-01T18:00:00Z' });

    expect(filtro).toStrictEqual({
      rangoHorario: { inicio: new Date('2026-12-01T18:00:00Z') },
    });
  });

  it('presupuesto con decimales se convierte a número', () => {
    expect(aFiltroEventos({ presupuestoMaximo: '50.5' })).toStrictEqual({
      presupuestoMaximo: 50.5,
    });
  });

  it('incluye en zonaGeografica solo los campos presentes', () => {
    expect(
      aFiltroEventos({ pais: 'Colombia', departamento: 'Antioquia' }),
    ).toStrictEqual({
      zonaGeografica: { pais: 'Colombia', departamento: 'Antioquia' },
    });
  });
});

describe('FiltroExcepcionesEventos', () => {
  function crearHostFalso() {
    const respuesta = { status: jest.fn(), json: jest.fn() };
    respuesta.status.mockReturnValue(respuesta);
    const host = {
      switchToHttp: () => ({ getResponse: () => respuesta }),
    } as unknown as ArgumentsHost;
    return { host, respuesta };
  }

  let advertencia: jest.SpyInstance;

  beforeEach(() => {
    advertencia = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('ErrorValidacion → 400 FILTRO_INVALIDO con los errores tal cual', () => {
    const { host, respuesta } = crearHostFalso();
    const errores = [{ campo: 'rangoHorario', motivo: 'rango incompleto' }];

    new FiltroExcepcionesEventos().catch(new ErrorValidacion(errores), host);

    expect(respuesta.status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(respuesta.json).toHaveBeenCalledWith({
      codigo: 'FILTRO_INVALIDO',
      errores,
    });
  });

  it('ServicioNoDisponibleError → 503 SERVICIO_NO_DISPONIBLE y registra advertencia', () => {
    const { host, respuesta } = crearHostFalso();

    new FiltroExcepcionesEventos().catch(new ServicioNoDisponibleError(), host);

    expect(respuesta.status).toHaveBeenCalledWith(
      HttpStatus.SERVICE_UNAVAILABLE,
    );
    expect(respuesta.json).toHaveBeenCalledWith({
      codigo: 'SERVICIO_NO_DISPONIBLE',
      mensaje:
        'La búsqueda no está disponible por el momento. Intenta más tarde.',
    });
    expect(advertencia).toHaveBeenCalled();
  });
});
