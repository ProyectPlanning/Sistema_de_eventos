import type { HorarioDTO } from './Eventos_Dto';
import { Evento, Tarifa, type EventoProps } from './Eventos_Entity';
import { ErrorEventoInvalido } from './Eventos_Errores';
import { HorarioEvento } from './Horario_Evento';

/**
 * Doble de HorarioEvento: HorarioRango/HorarioRecurrente llegan en T07.
 * Permite decidir si el horario es válido/vigente y registra con qué fecha se consultó.
 */
class HorarioFalso extends HorarioEvento {
  readonly tipo = 'RANGO' as const;
  readonly consultasVigencia: Date[] = [];

  constructor(
    private readonly valido = true,
    private readonly vigente = true,
  ) {
    super();
  }

  esValido(): boolean {
    return this.valido;
  }

  estaVigente(ahora: Date): boolean {
    this.consultasVigencia.push(ahora);
    return this.vigente;
  }

  coincideConRango(): boolean {
    throw new Error('No se usa en T08');
  }

  aDTO(): HorarioDTO {
    throw new Error('No se usa en T08');
  }
}

function propsLocal(cambios: Partial<EventoProps> = {}): EventoProps {
  return {
    id: 'LOCAL-1',
    origen: 'LOCAL',
    titulo: 'Concierto en el parque',
    descripcion: 'Concierto al aire libre',
    pais: 'Colombia',
    departamento: 'Cundinamarca',
    ciudad: 'Bogotá',
    direccion: 'Parque Simón Bolívar',
    horario: new HorarioFalso(),
    tarifas: [new Tarifa('General', 30000, true)],
    capacidadMaxima: 100,
    cuposDisponibles: 10,
    estado: 'VIGENTE',
    urlOficial: null,
    ...cambios,
  };
}

function propsExterno(cambios: Partial<EventoProps> = {}): EventoProps {
  return propsLocal({
    id: 'DATOSGOV-a1b2',
    origen: 'EXTERNO',
    tarifas: [],
    capacidadMaxima: null,
    cuposDisponibles: null,
    urlOficial: 'https://www.datos.gov.co/evento/a1b2',
    ...cambios,
  });
}

/** Construye el evento y devuelve el error que lanzó (falla si no lanzó nada). */
function errorAlConstruir(props: EventoProps): ErrorEventoInvalido {
  try {
    new Evento(props);
  } catch (error: unknown) {
    expect(error).toBeInstanceOf(ErrorEventoInvalido);
    return error as ErrorEventoInvalido;
  }
  throw new Error('Se esperaba ErrorEventoInvalido y el constructor no lanzó');
}

describe('Tarifa', () => {
  it('guarda nombre, precio en pesos y vigencia, y no se puede modificar', () => {
    const tarifa = new Tarifa('General', 30000, true);

    expect(tarifa).toEqual({
      nombre: 'General',
      precioCop: 30000,
      vigente: true,
    });
    expect(Object.isFrozen(tarifa)).toBe(true);
  });
});

describe('Evento', () => {
  describe('constructor: casos válidos', () => {
    it('crea un evento LOCAL válido y conserva sus datos', () => {
      const evento = new Evento(propsLocal());

      expect(evento.props.id).toBe('LOCAL-1');
      expect(evento.props.titulo).toBe('Concierto en el parque');
      expect(evento.props.tarifas).toHaveLength(1);
    });

    it('acepta un EXTERNO sin tarifas y sin aforo limitado (OQ-01)', () => {
      expect(() => new Evento(propsExterno())).not.toThrow();
    });

    it('acepta un evento agotado: 0 cupos con capacidad 20 (como E2)', () => {
      expect(
        () =>
          new Evento(propsLocal({ capacidadMaxima: 20, cuposDisponibles: 0 })),
      ).not.toThrow();
    });

    it('acepta cupos iguales a la capacidad (límite superior)', () => {
      expect(
        () =>
          new Evento(propsLocal({ capacidadMaxima: 50, cuposDisponibles: 50 })),
      ).not.toThrow();
    });

    it('acepta una tarifa de precio 0 (evento gratuito)', () => {
      expect(
        () =>
          new Evento(propsLocal({ tarifas: [new Tarifa('Gratis', 0, true)] })),
      ).not.toThrow();
    });

    it('acepta un LOCAL con tarifas aunque ninguna esté vigente', () => {
      expect(
        () =>
          new Evento(
            propsLocal({ tarifas: [new Tarifa('Preventa', 20000, false)] }),
          ),
      ).not.toThrow();
    });
  });

  describe('constructor: invariantes que lanzan ErrorEventoInvalido', () => {
    it.each([
      ['capacidad null y cupos 10', null, 10],
      ['capacidad 100 y cupos null', 100, null],
    ])(
      'capacidad y cupos deben ser ambos nulos o ambos no nulos (%s)',
      (_caso, capacidadMaxima, cuposDisponibles) => {
        const error = errorAlConstruir(
          propsLocal({ capacidadMaxima, cuposDisponibles }),
        );
        expect(error.campo).toBe('capacidadMaxima');
      },
    );

    it.each([
      ['cupos negativos', 100, -1],
      ['más cupos que capacidad', 100, 101],
    ])(
      'debe cumplirse 0 ≤ cupos ≤ capacidad (%s)',
      (_caso, capacidadMaxima, cuposDisponibles) => {
        const error = errorAlConstruir(
          propsLocal({ capacidadMaxima, cuposDisponibles }),
        );
        expect(error.campo).toBe('cuposDisponibles');
      },
    );

    it.each([
      ['capacidad 0 con 0 cupos', 0, 0],
      ['capacidad negativa', -1, 0],
    ])(
      'la capacidad debe ser mayor que 0 (%s)',
      (_caso, capacidadMaxima, cuposDisponibles) => {
        const error = errorAlConstruir(
          propsLocal({ capacidadMaxima, cuposDisponibles }),
        );
        expect(error.campo).toBe('capacidadMaxima');
      },
    );

    it('la capacidad debe ser un entero', () => {
      const error = errorAlConstruir(
        propsLocal({ capacidadMaxima: 2.5, cuposDisponibles: 1 }),
      );
      expect(error.campo).toBe('capacidadMaxima');
    });

    it('los cupos deben ser un entero', () => {
      const error = errorAlConstruir(
        propsLocal({ capacidadMaxima: 10, cuposDisponibles: 1.5 }),
      );
      expect(error.campo).toBe('cuposDisponibles');
    });

    it('ningún precio puede ser negativo', () => {
      const error = errorAlConstruir(
        propsLocal({
          tarifas: [
            new Tarifa('General', 30000, true),
            new Tarifa('Error', -1, true),
          ],
        }),
      );
      expect(error.campo).toBe('tarifas');
      expect(error.motivo).toContain('Error');
    });

    it.each([NaN, Infinity, -Infinity])(
      'el precio debe ser un número finito (%p)',
      (precio) => {
        const error = errorAlConstruir(
          propsLocal({ tarifas: [new Tarifa('General', precio, true)] }),
        );
        expect(error.campo).toBe('tarifas');
      },
    );

    it('el horario debe ser válido', () => {
      const error = errorAlConstruir(
        propsLocal({ horario: new HorarioFalso(false) }),
      );
      expect(error.campo).toBe('horario');
    });

    it('un evento LOCAL debe tener al menos una tarifa', () => {
      const error = errorAlConstruir(propsLocal({ tarifas: [] }));
      expect(error.campo).toBe('tarifas');
    });

    it('el error trae nombre y mensaje "campo: motivo"', () => {
      const error = errorAlConstruir(propsLocal({ tarifas: [] }));
      expect(error.name).toBe('ErrorEventoInvalido');
      expect(error.message).toBe(`${error.campo}: ${error.motivo}`);
    });
  });

  describe('constructor: prefijo del id según el origen', () => {
    it.each([
      ['LOCAL', 'LOCAL-12'],
      ['EXTERNO', 'DATOSGOV-a1b2'],
      ['EXTERNO', 'APICOL-45'],
      ['EXTERNO', 'SERPAPI-abc123'],
    ] as const)('acepta un %s con id "%s"', (origen, id) => {
      const props =
        origen === 'LOCAL' ? propsLocal({ id }) : propsExterno({ id });
      expect(() => new Evento(props)).not.toThrow();
    });

    it.each([
      ['sin prefijo', 'LOCAL', '12'],
      ['vacío', 'LOCAL', ''],
      ['con solo el prefijo', 'LOCAL', 'LOCAL-'],
      ['con prefijo en minúscula', 'LOCAL', 'local-12'],
      ['con prefijo externo en un LOCAL', 'LOCAL', 'APICOL-1'],
      ['con prefijo local en un EXTERNO', 'EXTERNO', 'LOCAL-5'],
    ] as const)('rechaza un id %s (%s, "%s")', (_caso, origen, id) => {
      const props =
        origen === 'LOCAL' ? propsLocal({ id }) : propsExterno({ id });
      const error = errorAlConstruir(props);
      expect(error.campo).toBe('id');
    });

    it('el motivo dice qué prefijos acepta cada origen', () => {
      expect(errorAlConstruir(propsLocal({ id: '12' })).motivo).toContain(
        'LOCAL-',
      );
      expect(errorAlConstruir(propsExterno({ id: '12' })).motivo).toContain(
        'DATOSGOV- o APICOL-',
      );
    });
  });

  describe('constructor: orden cuando fallan varias reglas a la vez', () => {
    it.each<[string, Partial<EventoProps>, string]>([
      [
        'aforo incompleto y precio negativo → capacidadMaxima (C4: regla 1 antes que la 3)',
        {
          capacidadMaxima: 100,
          cuposDisponibles: null,
          tarifas: [new Tarifa('Error', -1, true)],
        },
        'capacidadMaxima',
      ],
      [
        'horario inválido y LOCAL sin tarifas → horario (C4: regla 4 antes que la 5)',
        { horario: new HorarioFalso(false), tarifas: [] },
        'horario',
      ],
      [
        'precio negativo e id sin prefijo → tarifas (el id se revisa después de C4)',
        { id: '12', tarifas: [new Tarifa('Error', -1, true)] },
        'tarifas',
      ],
    ])('%s', (_caso, cambios, campoEsperado) => {
      const error = errorAlConstruir(propsLocal(cambios));
      expect(error.campo).toBe(campoEsperado);
    });
  });

  describe('inmutabilidad', () => {
    it('modificar el arreglo original de tarifas no afecta al evento', () => {
      const tarifas = [new Tarifa('General', 30000, true)];
      const evento = new Evento(propsLocal({ tarifas }));

      tarifas.push(new Tarifa('Error', -1, true));

      expect(evento.props.tarifas).toHaveLength(1);
    });

    it('no se pueden modificar los datos ni las tarifas del evento', () => {
      const evento = new Evento(propsLocal());

      expect(Object.isFrozen(evento.props)).toBe(true);
      expect(Object.isFrozen(evento.props.tarifas)).toBe(true);
      expect(() => {
        (evento.props as { cuposDisponibles: number }).cuposDisponibles = -5;
      }).toThrow(TypeError);
    });
  });

  describe('tieneCupoDisponible (BR-01)', () => {
    it('sin aforo limitado (capacidad null) → true', () => {
      expect(new Evento(propsExterno()).tieneCupoDisponible()).toBe(true);
    });

    it('con al menos 1 cupo → true', () => {
      const evento = new Evento(
        propsLocal({ capacidadMaxima: 100, cuposDisponibles: 1 }),
      );
      expect(evento.tieneCupoDisponible()).toBe(true);
    });

    it('con 0 cupos (agotado) → false', () => {
      const evento = new Evento(
        propsLocal({ capacidadMaxima: 100, cuposDisponibles: 0 }),
      );
      expect(evento.tieneCupoDisponible()).toBe(false);
    });
  });

  describe('tarifaMinimaVigente', () => {
    it('devuelve el menor precio entre las vigentes e ignora las no vigentes', () => {
      const evento = new Evento(
        propsLocal({
          tarifas: [
            new Tarifa('VIP', 50000, true),
            new Tarifa('Preventa', 20000, false),
            new Tarifa('General', 30000, true),
          ],
        }),
      );
      expect(evento.tarifaMinimaVigente()).toBe(30000);
    });

    it('devuelve 0 (y no null) si hay una tarifa gratuita vigente', () => {
      const evento = new Evento(
        propsLocal({
          tarifas: [
            new Tarifa('General', 30000, true),
            new Tarifa('Gratis', 0, true),
          ],
        }),
      );
      expect(evento.tarifaMinimaVigente()).toBe(0);
    });

    it('devuelve null si ninguna tarifa está vigente', () => {
      const evento = new Evento(
        propsLocal({ tarifas: [new Tarifa('Preventa', 20000, false)] }),
      );
      expect(evento.tarifaMinimaVigente()).toBeNull();
    });

    it('devuelve null si un EXTERNO no trae tarifas', () => {
      expect(new Evento(propsExterno()).tarifaMinimaVigente()).toBeNull();
    });
  });

  describe('estaVigente', () => {
    const ahora = new Date('2026-12-01T18:00:00-05:00');

    it('estado VIGENTE y horario vigente → true, y consulta el horario con esa fecha', () => {
      const horario = new HorarioFalso(true, true);
      const evento = new Evento(propsLocal({ horario }));

      expect(evento.estaVigente(ahora)).toBe(true);
      expect(horario.consultasVigencia).toEqual([ahora]);
    });

    it('estado VIGENTE pero horario ya terminado → false', () => {
      const evento = new Evento(
        propsLocal({ horario: new HorarioFalso(true, false) }),
      );
      expect(evento.estaVigente(ahora)).toBe(false);
    });

    it('estado NO_VIGENTE → false, sin consultar el horario', () => {
      const horario = new HorarioFalso(true, true);
      const evento = new Evento(propsLocal({ estado: 'NO_VIGENTE', horario }));

      expect(evento.estaVigente(ahora)).toBe(false);
      expect(horario.consultasVigencia).toHaveLength(0);
    });
  });
});
