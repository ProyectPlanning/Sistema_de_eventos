import type { FiltroEventosDTO } from './Eventos_Dto';
import { ErrorProveedorExterno } from './Eventos_Errores';
import {
  AdaptadorDeEventosExternos,
  type OpcionesAdaptadorEventosExternos,
} from './Adaptador_Eventos_Externos';
import { HorarioRango } from './Horario_Rango';

/**
 * Todas las pruebas usan un fetch simulado: nunca se llama a SerpApi de verdad (la cuota es
 * de 250 búsquedas al mes). Los plazos se acortan (30 ms en lugar de 2 s, 300 ms en lugar
 * de 40 s) para probar el límite de respuesta y la petición en segundo plano con tiempos reales.
 */

const ahora = new Date('2026-12-04T22:00:00Z'); // 17:00 en Bogotá
const entornoCompleto = {
  SERPAPI_API_KEY: 'clave-de-prueba',
  TASA_USD_COP: '4000',
};

const esperar = (ms: number) =>
  new Promise<void>((resolver) => setTimeout(resolver, ms));

/** Registro de Google Events con la forma real (campos vistos en Postman). */
function crudo(cambios: Record<string, unknown> = {}) {
  return {
    title: 'Sandunguera Salsa Nights',
    type: 'Social salsa dancing',
    date: { start_date: 'Dec 10', when: 'Dec 10, 9:00 PM' },
    venue: { name: 'Sandunguera The temple of classical salsa' },
    address: ['Sandunguera The temple of classical salsa', 'Bogotá, Colombia'],
    ...cambios,
  };
}

function respuestaJson(
  cuerpo: unknown,
  estado = 200,
  encabezados: Record<string, string> = {},
): Response {
  return {
    ok: estado >= 200 && estado < 300,
    status: estado,
    headers: new Headers(encabezados),
    json: async () => cuerpo,
  } as unknown as Response;
}

function fetchQueDevuelve(cuerpo: unknown, estado = 200) {
  return jest.fn(async (_entrada: unknown, _init?: RequestInit) =>
    respuestaJson(cuerpo, estado),
  );
}

type FetchFalso = ReturnType<typeof fetchQueDevuelve>;

function crear(
  fetchFalso: FetchFalso,
  extras: Partial<OpcionesAdaptadorEventosExternos> = {},
) {
  const registrador = { warn: jest.fn(), error: jest.fn() };
  const adaptador = new AdaptadorDeEventosExternos({
    fetchImpl: fetchFalso as unknown as typeof fetch,
    reloj: () => ahora,
    leerEntorno: () => entornoCompleto,
    registrador,
    plazoRespuestaMs: 30,
    plazoPeticionMs: 300,
    ...extras,
  });
  return { adaptador, registrador };
}

const sinFiltro: FiltroEventosDTO = {};

async function causaDelFallo(promesa: Promise<unknown>) {
  try {
    await promesa;
  } catch (error) {
    expect(error).toBeInstanceOf(ErrorProveedorExterno);
    return (error as ErrorProveedorExterno).fallos;
  }
  throw new Error('Se esperaba un ErrorProveedorExterno');
}

describe('AdaptadorDeEventosExternos (T-11)', () => {
  describe('forma de cada evento', () => {
    it('convierte un registro de Google Events en un Evento externo', async () => {
      const { adaptador } = crear(
        fetchQueDevuelve({ events_results: [crudo()] }),
      );

      const eventos = await adaptador.obtenerEventosExternos(sinFiltro);

      expect(eventos).toHaveLength(1);
      const { props } = eventos[0];
      expect(props.id.startsWith('SERPAPI-')).toBe(true);
      expect(props.origen).toBe('EXTERNO');
      expect(props.estado).toBe('VIGENTE');
      expect(props.titulo).toBe('Sandunguera Salsa Nights');
      expect(props.descripcion).toBe('Social salsa dancing');
      expect(props.pais).toBe('Colombia');
      expect(props.departamento).toBe('Bogotá D.C.');
      expect(props.ciudad).toBe('Bogotá');
      expect(props.direccion).toBe('Sandunguera The temple of classical salsa');
      expect(props.capacidadMaxima).toBeNull();
      expect(props.cuposDisponibles).toBeNull();
      expect(props.tarifas).toHaveLength(0);
      expect(props.urlOficial).toBeNull();
    });

    it('el id es estable: la misma fuente genera el mismo id', async () => {
      const cuerpo = { events_results: [crudo()] };
      const a = await crear(
        fetchQueDevuelve(cuerpo),
      ).adaptador.obtenerEventosExternos(sinFiltro);
      const b = await crear(
        fetchQueDevuelve(cuerpo),
      ).adaptador.obtenerEventosExternos(sinFiltro);
      expect(a[0].props.id).toBe(b[0].props.id);
    });

    it('con hora de inicio, el evento dura 2 h (hora de Bogotá)', async () => {
      const { adaptador } = crear(
        fetchQueDevuelve({
          events_results: [crudo({ date: { when: 'Dec 4, 6:00 PM' } })],
        }),
      );
      const horario = (await adaptador.obtenerEventosExternos(sinFiltro))[0]
        .props.horario as HorarioRango;
      expect(horario.inicio.toISOString()).toBe('2026-12-04T23:00:00.000Z');
      expect(horario.fin.toISOString()).toBe('2026-12-05T01:00:00.000Z');
    });

    it('solo con el día, el evento es de día completo (24 h)', async () => {
      const { adaptador } = crear(
        fetchQueDevuelve({
          events_results: [crudo({ date: { when: 'Dec 6' } })],
        }),
      );
      const horario = (await adaptador.obtenerEventosExternos(sinFiltro))[0]
        .props.horario as HorarioRango;
      expect(horario.inicio.toISOString()).toBe('2026-12-06T05:00:00.000Z');
      expect(horario.fin.toISOString()).toBe('2026-12-07T05:00:00.000Z');
    });

    it('acepta un día de la semana delante y las 12 AM / 12 PM', async () => {
      const { adaptador } = crear(
        fetchQueDevuelve({
          events_results: [
            crudo({ title: 'A', date: { when: 'Sat, Dec 12, 12 AM' } }),
            crudo({ title: 'B', date: { when: 'Dec 12, 12:30 PM' } }),
          ],
        }),
      );
      const [a, b] = await adaptador.obtenerEventosExternos(sinFiltro);
      expect((a.props.horario as HorarioRango).inicio.toISOString()).toBe(
        '2026-12-12T05:00:00.000Z',
      );
      expect((b.props.horario as HorarioRango).inicio.toISOString()).toBe(
        '2026-12-12T17:30:00.000Z',
      );
    });

    it('sin año: usa el actual, o el siguiente si la fecha pasó hace más de 30 días', async () => {
      const { adaptador } = crear(
        fetchQueDevuelve({
          events_results: [
            crudo({ title: 'Reciente', date: { when: 'Nov 20, 8:00 PM' } }),
            crudo({ title: 'Lejana', date: { when: 'Oct 1, 8:00 PM' } }),
            crudo({ title: 'Futura', date: { when: 'Dec 31, 7:00 PM' } }),
          ],
        }),
      );
      const eventos = await adaptador.obtenerEventosExternos(sinFiltro);
      const inicio = (titulo: string) =>
        (
          eventos.find((e) => e.props.titulo === titulo)!.props
            .horario as HorarioRango
        ).inicio.toISOString();
      expect(inicio('Reciente')).toBe('2026-11-21T01:00:00.000Z');
      expect(inicio('Lejana')).toBe('2027-10-02T01:00:00.000Z');
      expect(inicio('Futura')).toBe('2027-01-01T00:00:00.000Z');
    });

    it('urlOficial: primer enlace http(s) de ticket_info; si no hay, null', async () => {
      const { adaptador } = crear(
        fetchQueDevuelve({
          events_results: [
            crudo({
              title: 'Con enlace',
              ticket_info: [
                { source: 'x', link: 'ftp://no-sirve' },
                {
                  source: 'eventbrite.com',
                  link: 'https://www.eventbrite.com/e/1',
                },
              ],
            }),
            crudo({ title: 'Sin enlace' }),
          ],
        }),
      );
      const eventos = await adaptador.obtenerEventosExternos(sinFiltro);
      expect(eventos[0].props.urlOficial).toBe(
        'https://www.eventbrite.com/e/1',
      );
      expect(eventos[1].props.urlOficial).toBeNull();
    });
  });

  describe('precio', () => {
    async function tarifasDe(
      precio: unknown,
      entorno: Record<string, string | undefined>,
    ) {
      const { adaptador } = crear(
        fetchQueDevuelve({
          events_results: [crudo({ extracted_price: precio })],
        }),
        { leerEntorno: () => entorno },
      );
      return (await adaptador.obtenerEventosExternos(sinFiltro))[0].props
        .tarifas;
    }

    it('convierte a COP con TASA_USD_COP y marca el precio como aproximado', async () => {
      const tarifas = await tarifasDe(69, entornoCompleto);
      expect(tarifas).toHaveLength(1);
      expect(tarifas[0].precioCop).toBe(276000);
      expect(tarifas[0].vigente).toBe(true);
      expect(tarifas[0].nombre).toContain('aprox.');
    });

    it('redondea al peso', async () => {
      const tarifas = await tarifasDe(10.5, {
        ...entornoCompleto,
        TASA_USD_COP: '3999.5',
      });
      expect(tarifas[0].precioCop).toBe(41995);
    });

    it('sin TASA_USD_COP (o inválida) no convierte: el evento queda sin precio', async () => {
      const base = { SERPAPI_API_KEY: 'clave' };
      expect(await tarifasDe(69, base)).toHaveLength(0);
      expect(await tarifasDe(69, { ...base, TASA_USD_COP: '' })).toHaveLength(
        0,
      );
      expect(
        await tarifasDe(69, { ...base, TASA_USD_COP: 'abc' }),
      ).toHaveLength(0);
      expect(await tarifasDe(69, { ...base, TASA_USD_COP: '-5' })).toHaveLength(
        0,
      );
    });

    it('precio de 1000 o más es ambiguo (podría ser COP): queda sin precio', async () => {
      expect(await tarifasDe(1000, entornoCompleto)).toHaveLength(0);
      expect(await tarifasDe(250000, entornoCompleto)).toHaveLength(0);
    });

    it('precio ausente, no numérico o negativo: sin precio', async () => {
      expect(await tarifasDe(undefined, entornoCompleto)).toHaveLength(0);
      expect(await tarifasDe('$69', entornoCompleto)).toHaveLength(0);
      expect(await tarifasDe(-1, entornoCompleto)).toHaveLength(0);
    });
  });

  describe('descartes (D-17)', () => {
    it('descarta lo mal formado sin tumbar a los demás y deja una advertencia', async () => {
      const { adaptador, registrador } = crear(
        fetchQueDevuelve({
          events_results: [
            crudo({ title: 'Bueno' }),
            crudo({ title: '   ' }),
            crudo({ title: 'Sin fecha', date: undefined }),
            crudo({ title: 'Fecha ilegible', date: { when: 'Next Friday' } }),
            crudo({
              title: 'Fecha imposible',
              date: { when: 'Feb 30, 8:00 PM' },
            }),
            crudo({
              title: 'Hora imposible',
              date: { when: 'Dec 5, 13:00 PM' },
            }),
            crudo({ title: 'Mes desconocido', date: { when: 'Foo 5' } }),
            crudo({ title: 'Sin dirección', address: undefined }),
            crudo({ title: 'Sin ciudad', address: ['Solo el lugar'] }),
            crudo({
              title: 'Otro país',
              address: ['Plaza Mayor', 'Leon, Mexico'],
            }),
            'no soy un objeto',
            null,
          ],
        }),
      );

      const eventos = await adaptador.obtenerEventosExternos(sinFiltro);

      expect(eventos.map((e) => e.props.titulo)).toEqual(['Bueno']);
      expect(registrador.warn.mock.calls.length).toBe(1);
      expect(String(registrador.warn.mock.calls[0][0])).toContain('11 de 12');
    });

    it('acepta direcciones con más elementos (el último es "ciudad, país")', async () => {
      const { adaptador } = crear(
        fetchQueDevuelve({
          events_results: [
            crudo({
              address: [
                'Teatro',
                'Calle 1 # 2-3',
                'Cali, Valle del Cauca, Colombia',
              ],
            }),
          ],
        }),
      );
      const [evento] = await adaptador.obtenerEventosExternos(sinFiltro);
      expect(evento.props.ciudad).toBe('Cali');
      expect(evento.props.direccion).toBe(
        'Sandunguera The temple of classical salsa',
      );
    });
  });

  describe('filtros', () => {
    const cuerpo = {
      events_results: [
        crudo({ title: 'Bogotá sin precio' }),
        crudo({
          title: 'Medellín',
          address: ['Parques del Río', 'Medellín, Colombia'],
          extracted_price: 10,
        }),
        crudo({ title: 'Bogotá con precio', extracted_price: 20 }),
      ],
    };

    it('zona: ciudad sin distinguir mayúsculas, tildes ni espacios de los extremos', async () => {
      const { adaptador } = crear(fetchQueDevuelve(cuerpo));
      const eventos = await adaptador.obtenerEventosExternos({
        zonaGeografica: { ciudad: '  bogota ' },
      });
      expect(eventos.map((e) => e.props.titulo)).toEqual([
        'Bogotá sin precio',
        'Bogotá con precio',
      ]);
    });

    it('zona: pais Colombia coincide; otro país devuelve [] sin gastar una búsqueda', async () => {
      const fetchFalso = fetchQueDevuelve(cuerpo);
      const { adaptador } = crear(fetchFalso);
      expect(
        await adaptador.obtenerEventosExternos({
          zonaGeografica: { pais: 'COLOMBIA' },
        }),
      ).toHaveLength(3);
      expect(
        await adaptador.obtenerEventosExternos({
          zonaGeografica: { pais: 'México' },
        }),
      ).toHaveLength(0);
      expect(fetchFalso.mock.calls.length).toBe(1);
    });

    it('departamento: se asigna según la ciudad (misma tabla del frontend)', async () => {
      const { adaptador } = crear(
        fetchQueDevuelve({
          events_results: [
            crudo({ title: 'Bogotá' }),
            crudo({
              title: 'Medellín',
              address: ['Parques del Río', 'MEDELLIN, Colombia'],
            }),
            crudo({
              title: 'Bello',
              address: ['Kings Rock Pub', 'Bello, Colombia'],
            }),
            crudo({ title: 'Cali', address: ['Teatro', 'Cali, Colombia'] }),
            crudo({
              title: 'Desconocida',
              address: ['Plaza', 'Pueblo Inventado, Colombia'],
            }),
          ],
        }),
      );
      const departamentos = (
        await adaptador.obtenerEventosExternos(sinFiltro)
      ).map((e) => [e.props.titulo, e.props.departamento]);
      expect(departamentos).toEqual([
        ['Bogotá', 'Bogotá D.C.'],
        ['Medellín', 'Antioquia'],
        ['Bello', 'Antioquia'],
        ['Cali', 'Valle del Cauca'],
        ['Desconocida', ''],
      ]);
    });

    it('zona: el filtro por departamento encuentra los eventos de sus ciudades', async () => {
      const { adaptador } = crear(fetchQueDevuelve(cuerpo));
      const bogota = await adaptador.obtenerEventosExternos({
        zonaGeografica: { departamento: 'Bogotá D.C.' },
      });
      expect(bogota.map((e) => e.props.titulo)).toEqual([
        'Bogotá sin precio',
        'Bogotá con precio',
      ]);
      const antioquia = await adaptador.obtenerEventosExternos({
        zonaGeografica: { departamento: ' antioquia ' },
      });
      expect(antioquia.map((e) => e.props.titulo)).toEqual(['Medellín']);
      const otro = await adaptador.obtenerEventosExternos({
        zonaGeografica: { departamento: 'Cundinamarca' },
      });
      expect(otro).toHaveLength(0);
    });

    it('zona: departamento y ciudad juntos deben coincidir los dos', async () => {
      const { adaptador } = crear(fetchQueDevuelve(cuerpo));
      const coinciden = await adaptador.obtenerEventosExternos({
        zonaGeografica: { departamento: 'Antioquia', ciudad: 'Medellín' },
      });
      expect(coinciden).toHaveLength(1);
      const noCoinciden = await adaptador.obtenerEventosExternos({
        zonaGeografica: { departamento: 'Antioquia', ciudad: 'Bogotá' },
      });
      expect(noCoinciden).toHaveLength(0);
    });

    it('zona: una ciudad fuera de la tabla no coincide cuando se filtra por departamento', async () => {
      const { adaptador } = crear(
        fetchQueDevuelve({
          events_results: [
            crudo({ address: ['Plaza', 'Pueblo Inventado, Colombia'] }),
          ],
        }),
      );
      expect(
        await adaptador.obtenerEventosExternos({
          zonaGeografica: { departamento: 'Antioquia' },
        }),
      ).toHaveLength(0);
      expect(
        await adaptador.obtenerEventosExternos({
          zonaGeografica: { ciudad: 'Pueblo Inventado' },
        }),
      ).toHaveLength(1);
    });

    it('presupuesto: incluye los de precio ≤ presupuesto y excluye los sin precio (OQ-01)', async () => {
      const { adaptador } = crear(fetchQueDevuelve(cuerpo));
      // 10 USD = 40.000 COP; 20 USD = 80.000 COP
      const eventos = await adaptador.obtenerEventosExternos({
        presupuestoMaximo: 40000,
      });
      expect(eventos.map((e) => e.props.titulo)).toEqual(['Medellín']);
    });

    it('presupuesto 0: ningún evento externo (ninguno es gratis de forma comprobada)', async () => {
      const { adaptador } = crear(fetchQueDevuelve(cuerpo));
      expect(
        await adaptador.obtenerEventosExternos({ presupuestoMaximo: 0 }),
      ).toHaveLength(0);
    });

    it('no filtra por horario ni por vencimiento', async () => {
      const { adaptador } = crear(
        fetchQueDevuelve({
          events_results: [
            crudo({ title: 'Ya pasó', date: { when: 'Nov 25, 8:00 PM' } }),
          ],
        }),
      );
      const eventos = await adaptador.obtenerEventosExternos({
        rangoHorario: {
          inicio: new Date('2030-01-01T00:00:00Z'),
          fin: new Date('2030-01-02T00:00:00Z'),
        },
      });
      expect(eventos).toHaveLength(1);
    });

    it('devuelve como máximo 50 eventos', async () => {
      const muchos = Array.from({ length: 60 }, (_, i) =>
        crudo({ title: `Evento ${i}` }),
      );
      const { adaptador } = crear(fetchQueDevuelve({ events_results: muchos }));
      expect(await adaptador.obtenerEventosExternos(sinFiltro)).toHaveLength(
        50,
      );
    });

    it('no modifica el filtro recibido', async () => {
      const filtro: FiltroEventosDTO = {
        zonaGeografica: { ciudad: ' Bogotá ' },
        presupuestoMaximo: 100000,
      };
      const copia = JSON.stringify(filtro);
      const { adaptador } = crear(fetchQueDevuelve(cuerpo));
      await adaptador.obtenerEventosExternos(filtro);
      expect(JSON.stringify(filtro)).toBe(copia);
    });
  });

  describe('la petición a SerpApi', () => {
    it('envía la consulta (en inglés) con engine, q, gl=co, hl=en y la clave', async () => {
      const fetchFalso = fetchQueDevuelve({ events_results: [] });
      const { adaptador } = crear(fetchFalso);

      await adaptador.obtenerEventosExternos({
        zonaGeografica: { ciudad: 'Cali' },
      });

      const url = new URL(String(fetchFalso.mock.calls[0][0]));
      expect(url.origin + url.pathname).toBe('https://serpapi.com/search');
      expect(url.searchParams.get('engine')).toBe('google_events');
      expect(url.searchParams.get('q')).toBe('Events in Cali, Colombia');
      expect(url.searchParams.get('gl')).toBe('co');
      expect(url.searchParams.get('hl')).toBe('en');
      expect(url.searchParams.get('api_key')).toBe('clave-de-prueba');
      expect(fetchFalso.mock.calls[0][1]?.signal).toBeDefined();
    });

    /** Consultas (q) enviadas a SerpApi, en orden. */
    function consultasEnviadas(fetchFalso: FetchFalso): (string | null)[] {
      return fetchFalso.mock.calls.map((llamada) =>
        new URL(String(llamada[0])).searchParams.get('q'),
      );
    }

    it('solo departamento: consulta sus 2 ciudades principales, nunca el departamento', async () => {
      const fetchFalso = fetchQueDevuelve({ events_results: [] });
      const { adaptador } = crear(fetchFalso);
      await adaptador.obtenerEventosExternos({
        zonaGeografica: { departamento: 'Antioquia' },
      });
      expect(consultasEnviadas(fetchFalso)).toEqual([
        'Events in Medellín, Colombia',
        'Events in Bello, Colombia',
      ]);
    });

    it('solo departamento Bogotá D.C.: consulta "Bogotá" (sin "D.C.")', async () => {
      const fetchFalso = fetchQueDevuelve({ events_results: [] });
      const { adaptador } = crear(fetchFalso);
      await adaptador.obtenerEventosExternos({
        zonaGeografica: { departamento: 'Bogotá D.C.' },
      });
      expect(consultasEnviadas(fetchFalso)).toEqual([
        'Events in Bogotá, Colombia',
      ]);
    });

    it('departamento que no está en la tabla: se consulta tal cual', async () => {
      const fetchFalso = fetchQueDevuelve({ events_results: [] });
      const { adaptador } = crear(fetchFalso);
      await adaptador.obtenerEventosExternos({
        zonaGeografica: { departamento: 'Departamento Inventado' },
      });
      expect(consultasEnviadas(fetchFalso)).toEqual([
        'Events in Departamento Inventado, Colombia',
      ]);
    });

    it('con ciudad y departamento, la consulta usa la ciudad', async () => {
      const fetchFalso = fetchQueDevuelve({ events_results: [] });
      const { adaptador } = crear(fetchFalso);
      await adaptador.obtenerEventosExternos({
        zonaGeografica: { departamento: 'Antioquia', ciudad: 'Medellín' },
      });
      const url = new URL(String(fetchFalso.mock.calls[0][0]));
      expect(url.searchParams.get('q')).toBe('Events in Medellín, Colombia');
    });

    it('sin ciudad en el filtro consulta "Events in Colombia"', async () => {
      const fetchFalso = fetchQueDevuelve({ events_results: [] });
      const { adaptador } = crear(fetchFalso);
      await adaptador.obtenerEventosExternos(sinFiltro);
      const url = new URL(String(fetchFalso.mock.calls[0][0]));
      expect(url.searchParams.get('q')).toBe('Events in Colombia');
    });

    it('una respuesta sin resultados no es un fallo: devuelve []', async () => {
      const { adaptador } = crear(
        fetchQueDevuelve({
          error: "Google hasn't returned any results for this query.",
        }),
      );
      expect(await adaptador.obtenerEventosExternos(sinFiltro)).toEqual([]);
    });
  });

  describe('errores tipados (D-06): lanza, no devuelve una lista vacía', () => {
    async function fallosCon(fetchFalso: FetchFalso, extras = {}) {
      const { adaptador, registrador } = crear(fetchFalso, extras);
      const fallos = await causaDelFallo(
        adaptador.obtenerEventosExternos(sinFiltro),
      );
      return { fallos, registrador };
    }

    it('RED: el fetch se rechaza', async () => {
      const fetchFalso = jest.fn(async () => {
        throw new TypeError('fetch failed');
      }) as unknown as FetchFalso;
      expect((await fallosCon(fetchFalso)).fallos).toEqual([
        { proveedor: 'SERPAPI', causa: 'RED' },
      ]);
    });

    it('HTTP: estado 500, 401 y 404', async () => {
      for (const estado of [500, 401, 404]) {
        const { fallos } = await fallosCon(fetchQueDevuelve({}, estado));
        expect(fallos).toEqual([{ proveedor: 'SERPAPI', causa: 'HTTP' }]);
      }
    });

    it('LIMITE_CUOTA: estado 429, sin reintento', async () => {
      const fetchFalso = fetchQueDevuelve({}, 429);
      const { fallos } = await fallosCon(fetchFalso);
      expect(fallos).toEqual([{ proveedor: 'SERPAPI', causa: 'LIMITE_CUOTA' }]);
      expect(fetchFalso.mock.calls.length).toBe(1); // no reintenta
    });

    it('HTTP: SerpApi responde 200 con un campo error (p. ej. API key inválida)', async () => {
      const { fallos } = await fallosCon(
        fetchQueDevuelve({
          error:
            'Invalid API key. Your API key should be here: https://serpapi.com/manage-api-key',
        }),
      );
      expect(fallos).toEqual([{ proveedor: 'SERPAPI', causa: 'HTTP' }]);
    });

    it('HTTP: falta SERPAPI_API_KEY, sin llamar a SerpApi', async () => {
      const fetchFalso = fetchQueDevuelve({ events_results: [] });
      const { fallos, registrador } = await fallosCon(fetchFalso, {
        leerEntorno: () => ({}),
      });
      expect(fallos).toEqual([{ proveedor: 'SERPAPI', causa: 'HTTP' }]);
      expect(fetchFalso.mock.calls.length).toBe(0);
      expect(registrador.error.mock.calls.length).toBe(1);
    });

    it('ESQUEMA: JSON roto', async () => {
      const fetchFalso = jest.fn(
        async () =>
          ({
            ok: true,
            status: 200,
            json: async () => {
              throw new SyntaxError('Unexpected token');
            },
          }) as unknown as Response,
      ) as unknown as FetchFalso;
      expect((await fallosCon(fetchFalso)).fallos).toEqual([
        { proveedor: 'SERPAPI', causa: 'ESQUEMA' },
      ]);
    });

    it('ESQUEMA: la respuesta no es un objeto, no trae events_results o no es un arreglo', async () => {
      for (const cuerpo of [
        null,
        'texto',
        [],
        { search_metadata: {} },
        { events_results: 'x' },
      ]) {
        const { fallos } = await fallosCon(fetchQueDevuelve(cuerpo));
        expect(fallos).toEqual([{ proveedor: 'SERPAPI', causa: 'ESQUEMA' }]);
      }
    });

    it('nunca deja la API key en el mensaje del error ni en los registros', async () => {
      const { adaptador, registrador } = crear(fetchQueDevuelve({}, 500));
      let mensaje = '';
      try {
        await adaptador.obtenerEventosExternos(sinFiltro);
      } catch (error) {
        mensaje = (error as Error).message;
      }
      await esperar(10);
      const registros = JSON.stringify([
        registrador.warn.mock.calls,
        registrador.error.mock.calls,
      ]);
      expect(mensaje).not.toContain('clave-de-prueba');
      expect(registros).not.toContain('clave-de-prueba');
    });
  });

  describe('límite de respuesta y petición en segundo plano', () => {
    /** fetch que responde bien, pero después de `ms`. */
    function fetchLento(ms: number, cuerpo: unknown) {
      return jest.fn(async (_entrada: unknown, _init?: RequestInit) => {
        await esperar(ms);
        return respuestaJson(cuerpo);
      });
    }

    it('TIMEOUT si SerpApi tarda más que el plazo, pero la petición sigue y llena el caché', async () => {
      const fetchFalso = fetchLento(120, { events_results: [crudo()] });
      const { adaptador } = crear(fetchFalso);

      const fallos = await causaDelFallo(
        adaptador.obtenerEventosExternos(sinFiltro),
      );
      expect(fallos).toEqual([{ proveedor: 'SERPAPI', causa: 'TIMEOUT' }]);

      await esperar(150); // SerpApi termina en segundo plano

      const eventos = await adaptador.obtenerEventosExternos(sinFiltro);
      expect(eventos).toHaveLength(1);
      expect(fetchFalso.mock.calls.length).toBe(1); // no se pidió otra vez
    });

    it('el límite no se aplica si la respuesta llega a tiempo', async () => {
      const { adaptador } = crear(fetchLento(5, { events_results: [crudo()] }));
      expect(await adaptador.obtenerEventosExternos(sinFiltro)).toHaveLength(1);
    });

    it('TIMEOUT: el tope de la petición corta un fetch que nunca responde', async () => {
      const colgado = jest.fn(
        (_entrada: unknown, init?: RequestInit) =>
          new Promise<Response>((_resolver, rechazar) => {
            const senal = init?.signal;
            if (senal)
              senal.addEventListener('abort', () => rechazar(senal.reason));
          }),
      ) as unknown as FetchFalso;
      const { adaptador } = crear(colgado, {
        plazoRespuestaMs: 200,
        plazoPeticionMs: 30,
      });

      const fallos = await causaDelFallo(
        adaptador.obtenerEventosExternos(sinFiltro),
      );
      expect(fallos).toEqual([{ proveedor: 'SERPAPI', causa: 'TIMEOUT' }]);
    });

    it('un fallo en segundo plano se registra, no se guarda en el caché y la siguiente consulta reintenta', async () => {
      let llamada = 0;
      const fetchFalso = jest.fn(
        async (_entrada: unknown, _init?: RequestInit) => {
          llamada += 1;
          if (llamada === 1) {
            await esperar(80);
            throw new TypeError('fetch failed');
          }
          return respuestaJson({ events_results: [crudo()] });
        },
      );
      const { adaptador, registrador } = crear(fetchFalso);

      const fallos = await causaDelFallo(
        adaptador.obtenerEventosExternos(sinFiltro),
      );
      expect(fallos).toEqual([{ proveedor: 'SERPAPI', causa: 'TIMEOUT' }]);

      await esperar(120); // la petición de fondo falla con RED
      expect(String(registrador.warn.mock.calls[0][0])).toContain('RED');

      const eventos = await adaptador.obtenerEventosExternos(sinFiltro);
      expect(eventos).toHaveLength(1);
      expect(fetchFalso.mock.calls.length).toBe(2);
    });
  });

  describe('caché', () => {
    const cuerpo = { events_results: [crudo()] };

    it('la segunda consulta de la misma ciudad no vuelve a pedir', async () => {
      const fetchFalso = fetchQueDevuelve(cuerpo);
      const { adaptador } = crear(fetchFalso);
      await adaptador.obtenerEventosExternos({
        zonaGeografica: { ciudad: 'Bogotá' },
      });
      await adaptador.obtenerEventosExternos({
        zonaGeografica: { ciudad: 'Bogotá' },
      });
      expect(fetchFalso.mock.calls.length).toBe(1);
    });

    it('"Bogotá", "bogota " y "BOGOTÁ" comparten la misma entrada', async () => {
      const fetchFalso = fetchQueDevuelve(cuerpo);
      const { adaptador } = crear(fetchFalso);
      for (const ciudad of ['Bogotá', 'bogota ', 'BOGOTÁ']) {
        await adaptador.obtenerEventosExternos({ zonaGeografica: { ciudad } });
      }
      expect(fetchFalso.mock.calls.length).toBe(1);
    });

    it('distintos presupuestos reutilizan la misma búsqueda (el caché guarda sin filtrar)', async () => {
      const fetchFalso = fetchQueDevuelve({
        events_results: [crudo({ extracted_price: 10 })],
      });
      const { adaptador } = crear(fetchFalso);
      expect(
        await adaptador.obtenerEventosExternos({ presupuestoMaximo: 1 }),
      ).toHaveLength(0);
      expect(
        await adaptador.obtenerEventosExternos({ presupuestoMaximo: 100000 }),
      ).toHaveLength(1);
      expect(fetchFalso.mock.calls.length).toBe(1);
    });

    it('ciudades distintas hacen búsquedas distintas', async () => {
      const fetchFalso = fetchQueDevuelve(cuerpo);
      const { adaptador } = crear(fetchFalso);
      await adaptador.obtenerEventosExternos({
        zonaGeografica: { ciudad: 'Cali' },
      });
      await adaptador.obtenerEventosExternos({
        zonaGeografica: { ciudad: 'Medellín' },
      });
      expect(fetchFalso.mock.calls.length).toBe(2);
    });

    it('vuelve a pedir cuando la entrada vence', async () => {
      let ms = ahora.getTime();
      const fetchFalso = fetchQueDevuelve(cuerpo);
      const { adaptador } = crear(fetchFalso, {
        reloj: () => new Date(ms),
        vigenciaCacheMs: 1000,
      });
      await adaptador.obtenerEventosExternos(sinFiltro);
      ms += 999;
      await adaptador.obtenerEventosExternos(sinFiltro);
      expect(fetchFalso.mock.calls.length).toBe(1);
      ms += 2;
      await adaptador.obtenerEventosExternos(sinFiltro);
      expect(fetchFalso.mock.calls.length).toBe(2);
    });

    it('dos consultas simultáneas de la misma ciudad comparten una sola búsqueda', async () => {
      const fetchFalso = jest.fn(
        async (_entrada: unknown, _init?: RequestInit) => {
          await esperar(10);
          return respuestaJson(cuerpo);
        },
      );
      const { adaptador } = crear(fetchFalso);
      const [a, b] = await Promise.all([
        adaptador.obtenerEventosExternos(sinFiltro),
        adaptador.obtenerEventosExternos(sinFiltro),
      ]);
      expect(a).toHaveLength(1);
      expect(b).toHaveLength(1);
      expect(fetchFalso.mock.calls.length).toBe(1);
    });

    it('el caché tiene un tope de entradas: la más antigua se descarta', async () => {
      const fetchFalso = fetchQueDevuelve(cuerpo);
      const { adaptador } = crear(fetchFalso, { maxEntradasCache: 2 });
      for (const ciudad of ['Cali', 'Medellín', 'Cartagena']) {
        await adaptador.obtenerEventosExternos({ zonaGeografica: { ciudad } });
      }
      await adaptador.obtenerEventosExternos({
        zonaGeografica: { ciudad: 'Cali' },
      }); // ya no está
      expect(fetchFalso.mock.calls.length).toBe(4);
    });
  });

  describe('regla del 429 (T-17): sin reintento, pausa y advertencia', () => {
    const cuerpo = { events_results: [crudo()] };
    const cuota = { error: 'Your account has run out of searches.' };

    /**
     * Reloj simulado que se puede adelantar. Responde primero 429 (con los encabezados dados)
     * y después respuestas correctas.
     */
    function escenario429(
      encabezados: Record<string, string> = {},
      extras: Partial<OpcionesAdaptadorEventosExternos> = {},
    ) {
      let ms = ahora.getTime();
      let llamadas = 0;
      const fetchFalso = jest.fn(
        async (_entrada: unknown, _init?: RequestInit) => {
          llamadas += 1;
          return llamadas === 1
            ? respuestaJson(cuota, 429, encabezados)
            : respuestaJson(cuerpo);
        },
      );
      const { adaptador, registrador } = crear(fetchFalso, {
        reloj: () => new Date(ms),
        ...extras,
      });
      return {
        adaptador,
        registrador,
        fetchFalso,
        avanzar: (delta: number) => {
          ms += delta;
        },
      };
    }

    it('Retry-After en segundos: EN_PAUSA sin llamar a SerpApi hasta que vence', async () => {
      const { adaptador, fetchFalso, avanzar } = escenario429({
        'Retry-After': '120',
      });

      expect(
        await causaDelFallo(adaptador.obtenerEventosExternos(sinFiltro)),
      ).toEqual([{ proveedor: 'SERPAPI', causa: 'LIMITE_CUOTA' }]);
      expect(fetchFalso.mock.calls.length).toBe(1); // no reintenta

      avanzar(119_999);
      expect(
        await causaDelFallo(adaptador.obtenerEventosExternos(sinFiltro)),
      ).toEqual([{ proveedor: 'SERPAPI', causa: 'EN_PAUSA' }]);
      expect(fetchFalso.mock.calls.length).toBe(1); // en pausa no se llama

      avanzar(1);
      expect(await adaptador.obtenerEventosExternos(sinFiltro)).toHaveLength(1);
      expect(fetchFalso.mock.calls.length).toBe(2);
    });

    it('sin Retry-After: pausa de 60 s', async () => {
      const { adaptador, fetchFalso, avanzar } = escenario429();
      await causaDelFallo(adaptador.obtenerEventosExternos(sinFiltro));

      avanzar(59_999);
      expect(
        await causaDelFallo(adaptador.obtenerEventosExternos(sinFiltro)),
      ).toEqual([{ proveedor: 'SERPAPI', causa: 'EN_PAUSA' }]);
      avanzar(1);
      expect(await adaptador.obtenerEventosExternos(sinFiltro)).toHaveLength(1);
      expect(fetchFalso.mock.calls.length).toBe(2);
    });

    it('Retry-After inválido: pausa de 60 s', async () => {
      const { adaptador, avanzar } = escenario429({ 'Retry-After': 'pronto' });
      await causaDelFallo(adaptador.obtenerEventosExternos(sinFiltro));

      avanzar(59_999);
      expect(
        await causaDelFallo(adaptador.obtenerEventosExternos(sinFiltro)),
      ).toEqual([{ proveedor: 'SERPAPI', causa: 'EN_PAUSA' }]);
      avanzar(1);
      expect(await adaptador.obtenerEventosExternos(sinFiltro)).toHaveLength(1);
    });

    it('Retry-After como fecha HTTP: pausa hasta esa fecha', async () => {
      const hasta = new Date(ahora.getTime() + 300_000).toUTCString();
      const { adaptador, avanzar } = escenario429({ 'Retry-After': hasta });
      await causaDelFallo(adaptador.obtenerEventosExternos(sinFiltro));

      avanzar(299_999);
      expect(
        await causaDelFallo(adaptador.obtenerEventosExternos(sinFiltro)),
      ).toEqual([{ proveedor: 'SERPAPI', causa: 'EN_PAUSA' }]);
      avanzar(1);
      expect(await adaptador.obtenerEventosExternos(sinFiltro)).toHaveLength(1);
    });

    it('la pausa es del proveedor: otra ciudad también queda EN_PAUSA', async () => {
      const { adaptador, fetchFalso } = escenario429();
      await causaDelFallo(
        adaptador.obtenerEventosExternos({
          zonaGeografica: { ciudad: 'Cali' },
        }),
      );
      expect(
        await causaDelFallo(
          adaptador.obtenerEventosExternos({
            zonaGeografica: { ciudad: 'Medellín' },
          }),
        ),
      ).toEqual([{ proveedor: 'SERPAPI', causa: 'EN_PAUSA' }]);
      expect(fetchFalso.mock.calls.length).toBe(1);
    });

    it('durante la pausa el caché sigue respondiendo (leerlo no llama a SerpApi)', async () => {
      let ms = ahora.getTime();
      const respuestas = [
        respuestaJson(cuerpo), // Bogotá: llena el caché
        respuestaJson(cuota, 429), // Cali: activa la pausa
      ];
      const fetchFalso = jest.fn(
        async (_entrada: unknown, _init?: RequestInit) =>
          respuestas.shift() ?? respuestaJson(cuerpo),
      );
      const { adaptador } = crear(fetchFalso, { reloj: () => new Date(ms) });
      const bogota = { zonaGeografica: { ciudad: 'Bogotá' } };

      await adaptador.obtenerEventosExternos(bogota);
      await causaDelFallo(
        adaptador.obtenerEventosExternos({
          zonaGeografica: { ciudad: 'Cali' },
        }),
      );
      ms += 1000;

      expect(await adaptador.obtenerEventosExternos(bogota)).toHaveLength(1);
      expect(fetchFalso.mock.calls.length).toBe(2);
    });

    it('un 429 que llega en segundo plano (después del TIMEOUT) también activa la pausa', async () => {
      const fetchFalso = jest.fn(
        async (_entrada: unknown, _init?: RequestInit) => {
          await esperar(60); // más que el plazo de respuesta de 30 ms
          return respuestaJson(cuota, 429);
        },
      );
      const { adaptador } = crear(fetchFalso);

      expect(
        await causaDelFallo(adaptador.obtenerEventosExternos(sinFiltro)),
      ).toEqual([{ proveedor: 'SERPAPI', causa: 'TIMEOUT' }]);
      await esperar(80); // la petición termina en segundo plano con 429

      expect(
        await causaDelFallo(adaptador.obtenerEventosExternos(sinFiltro)),
      ).toEqual([{ proveedor: 'SERPAPI', causa: 'EN_PAUSA' }]);
      expect(fetchFalso.mock.calls.length).toBe(1);
    });

    it('deja una advertencia con la duración, sin la API key ni la URL', async () => {
      const { adaptador, registrador } = escenario429({ 'Retry-After': '90' });
      await causaDelFallo(adaptador.obtenerEventosExternos(sinFiltro));

      const advertencias = registrador.warn.mock.calls.map((c) => String(c[0]));
      const delPausa = advertencias.find((m) => m.includes('429'));
      expect(delPausa).toContain('90 s');
      for (const mensaje of advertencias) {
        expect(mensaje).not.toContain(entornoCompleto.SERPAPI_API_KEY);
        expect(mensaje).not.toContain('serpapi.com');
      }
    });
  });

  describe('departamento sin ciudad: varias ciudades en paralelo', () => {
    const antioquia: FiltroEventosDTO = {
      zonaGeografica: { departamento: 'Antioquia' },
    };
    const enMedellin = crudo({
      title: 'Concierto en Medellín',
      address: ['Teatro Pablo Tobón', 'Medellín, Colombia'],
    });
    const enBello = crudo({
      title: 'Feria en Bello',
      address: ['Parque de Bello', 'Bello, Colombia'],
    });

    /** Responde según la ciudad de la consulta; `null` = la consulta de esa ciudad falla (500). */
    function fetchPorCiudad(respuestas: Record<string, unknown[] | null>) {
      return jest.fn(async (entrada: unknown, _init?: RequestInit) => {
        const q = new URL(String(entrada)).searchParams.get('q') ?? '';
        const ciudad = Object.keys(respuestas).find((c) => q.includes(c));
        const eventos = ciudad === undefined ? [] : respuestas[ciudad];
        return eventos === null
          ? respuestaJson({}, 500)
          : respuestaJson({ events_results: eventos });
      });
    }

    it('une los eventos de las dos ciudades', async () => {
      const { adaptador } = crear(
        fetchPorCiudad({ Medellín: [enMedellin], Bello: [enBello] }),
      );
      const titulos = (await adaptador.obtenerEventosExternos(antioquia))
        .map((e) => e.props.titulo)
        .sort();
      expect(titulos).toEqual(['Concierto en Medellín', 'Feria en Bello']);
    });

    it('un evento que llega en las dos consultas aparece una sola vez', async () => {
      const { adaptador } = crear(
        fetchPorCiudad({
          Medellín: [enMedellin],
          Bello: [enMedellin, enBello],
        }),
      );
      expect(await adaptador.obtenerEventosExternos(antioquia)).toHaveLength(2);
    });

    it('si una ciudad falla, devuelve los eventos de la otra', async () => {
      const { adaptador } = crear(
        fetchPorCiudad({ Medellín: [enMedellin], Bello: null }),
      );
      const eventos = await adaptador.obtenerEventosExternos(antioquia);
      expect(eventos.map((e) => e.props.titulo)).toEqual([
        'Concierto en Medellín',
      ]);
    });

    it('si fallan todas, lanza ErrorProveedorExterno', async () => {
      const { adaptador } = crear(
        fetchPorCiudad({ Medellín: null, Bello: null }),
      );
      expect(
        await causaDelFallo(adaptador.obtenerEventosExternos(antioquia)),
      ).toEqual([{ proveedor: 'SERPAPI', causa: 'HTTP' }]);
    });

    it('cada ciudad usa su caché: buscar luego "Medellín" no vuelve a llamar a SerpApi', async () => {
      const fetchFalso = fetchPorCiudad({
        Medellín: [enMedellin],
        Bello: [enBello],
      });
      const { adaptador } = crear(fetchFalso);
      await adaptador.obtenerEventosExternos(antioquia);
      await adaptador.obtenerEventosExternos({
        zonaGeografica: { ciudad: 'Medellín' },
      });
      expect(fetchFalso.mock.calls.length).toBe(2);
    });
  });
});