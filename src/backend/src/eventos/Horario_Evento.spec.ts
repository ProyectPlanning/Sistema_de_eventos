import { HorarioRango } from './Horario_Rango';
import { HorarioRecurrente } from './Horario_Recurrente';

/** Fecha en hora de Bogotá. */
const b = (s: string) => new Date(`${s}:00-05:00`);

// "hoy" = martes 1 dic 2026
const hoy = '2026-12-01';
const manana = '2026-12-02';

describe('Horarios (SCRUM-42)', () => {
  it('tabla SCRUM-42: HorarioRango', () => {
    const usuario: [Date, Date] = [b(`${hoy}T18:00`), b(`${hoy}T22:00`)];
    expect(
      new HorarioRango(b(`${hoy}T19:00`), b(`${hoy}T21:00`)).coincideConRango(
        ...usuario,
      ),
    ).toBe(true); // E1
    expect(
      new HorarioRango(b(`${hoy}T14:00`), b(`${hoy}T16:00`)).coincideConRango(
        ...usuario,
      ),
    ).toBe(false); // E4
    expect(
      new HorarioRango(b(`${hoy}T16:00`), b(`${hoy}T18:00`)).coincideConRango(
        ...usuario,
      ),
    ).toBe(false); // borde
    expect(
      new HorarioRango(
        b(`${hoy}T22:00`),
        b(`${manana}T04:00`),
      ).coincideConRango(b(`${hoy}T20:00`), b(`${manana}T02:00`)),
    ).toBe(true);
  });

  it('tabla SCRUM-42: HorarioRecurrente', () => {
    const lunMie = new HorarioRecurrente(
      ['LUNES', 'MIERCOLES'],
      '18:00',
      '20:00',
      '2026-12-31',
    );
    expect(
      lunMie.coincideConRango(b('2026-12-02T19:00'), b('2026-12-02T21:00')),
    ).toBe(true);
    expect(
      lunMie.coincideConRango(b('2026-12-01T19:00'), b('2026-12-01T21:00')),
    ).toBe(false);
    expect(
      lunMie.coincideConRango(b('2027-01-06T19:00'), b('2027-01-06T21:00')),
    ).toBe(false);

    const viernesNoche = new HorarioRecurrente(
      ['VIERNES'],
      '22:00',
      '02:00',
      '2026-12-31',
    );
    expect(
      viernesNoche.coincideConRango(
        b('2026-12-05T00:00'),
        b('2026-12-05T01:00'),
      ),
    ).toBe(true);
  });

  it('recurrente: borde y cruce de medianoche en la fecha límite', () => {
    const lunMie = new HorarioRecurrente(
      ['LUNES', 'MIERCOLES'],
      '18:00',
      '20:00',
      '2026-12-31',
    );
    expect(
      lunMie.coincideConRango(b('2026-12-02T20:00'), b('2026-12-02T21:00')),
    ).toBe(false);

    // Viernes 1 ene 2027 está después del límite aunque su madrugada sea el sábado.
    const vie = new HorarioRecurrente(
      ['VIERNES'],
      '22:00',
      '02:00',
      '2026-12-31',
    );
    expect(
      vie.coincideConRango(b('2027-01-02T00:00'), b('2027-01-02T01:00')),
    ).toBe(false);

    // Viernes 25 dic ≤ límite: su madrugada del sábado 26 sí cuenta.
    expect(
      vie.coincideConRango(b('2026-12-26T00:00'), b('2026-12-26T01:00')),
    ).toBe(true);
  });

  it('esValido', () => {
    expect(
      new HorarioRango(b(`${hoy}T10:00`), b(`${hoy}T11:00`)).esValido(),
    ).toBe(true);
    expect(
      new HorarioRango(b(`${hoy}T10:00`), b(`${hoy}T10:00`)).esValido(),
    ).toBe(false);
    expect(
      new HorarioRango(b(`${hoy}T11:00`), b(`${hoy}T10:00`)).esValido(),
    ).toBe(false);
    expect(new HorarioRango(new Date('x'), b(`${hoy}T10:00`)).esValido()).toBe(
      false,
    );

    const ok = (d: any[], hi: string, hf: string, fl: string) =>
      new HorarioRecurrente(d, hi, hf, fl).esValido();
    expect(ok(['LUNES'], '18:00', '20:00', '2026-12-31')).toBe(true);
    expect(ok(['VIERNES'], '22:00', '02:00', '2026-12-31')).toBe(true); // cruza medianoche
    expect(ok([], '18:00', '20:00', '2026-12-31')).toBe(false);
    expect(ok(['LUNES', 'LUNES'], '18:00', '20:00', '2026-12-31')).toBe(false);
    expect(ok(['FERIADO'], '18:00', '20:00', '2026-12-31')).toBe(false);
    expect(ok(['LUNES'], '24:00', '20:00', '2026-12-31')).toBe(false);
    expect(ok(['LUNES'], '8:00', '20:00', '2026-12-31')).toBe(false);
    expect(ok(['LUNES'], '18:00', '18:00', '2026-12-31')).toBe(false);
    expect(ok(['LUNES'], '18:00', '20:00', '2026-02-30')).toBe(false);
    expect(ok(['LUNES'], '18:00', '20:00', '31/12/2026')).toBe(false);
  });

  it('constructor no lanza con datos inválidos', () => {
    expect(() => new HorarioRango(new Date('x'), new Date('y'))).not.toThrow();
    expect(() => new HorarioRecurrente([], 'aa', 'bb', 'cc')).not.toThrow();
  });

  it('estaVigente', () => {
    const ahora = b(`${hoy}T12:00`);
    expect(
      new HorarioRango(b(`${hoy}T10:00`), b(`${hoy}T13:00`)).estaVigente(ahora),
    ).toBe(true);
    expect(
      new HorarioRango(b(`${hoy}T10:00`), b(`${hoy}T12:00`)).estaVigente(ahora),
    ).toBe(false);

    const lunMie = new HorarioRecurrente(
      ['LUNES', 'MIERCOLES'],
      '18:00',
      '20:00',
      '2026-12-31',
    );
    expect(lunMie.estaVigente(ahora)).toBe(true);
    // Jueves 31 dic, el último miércoles (30 dic) ya terminó.
    expect(lunMie.estaVigente(b('2026-12-31T08:00'))).toBe(false);
    // Miércoles 30 dic 19:00: la ocurrencia en curso aún no termina.
    expect(lunMie.estaVigente(b('2026-12-30T19:00'))).toBe(true);

    // Viernes 25 dic 22:00–02:00 con límite ese mismo día: vigente el sábado 26 a la 01:00.
    const vie = new HorarioRecurrente(
      ['VIERNES'],
      '22:00',
      '02:00',
      '2026-12-25',
    );
    expect(vie.estaVigente(b('2026-12-26T01:00'))).toBe(true);
    expect(vie.estaVigente(b('2026-12-26T02:00'))).toBe(false);
  });

  it('aDTO', () => {
    expect(
      new HorarioRango(b(`${hoy}T19:00`), b(`${hoy}T21:00`)).aDTO(),
    ).toEqual({
      tipo: 'RANGO',
      inicio: '2026-12-01T19:00:00-05:00',
      fin: '2026-12-01T21:00:00-05:00',
    });
    expect(
      new HorarioRecurrente(['LUNES'], '18:00', '20:00', '2026-12-31').aDTO(),
    ).toEqual({
      tipo: 'RECURRENTE',
      diasSemana: ['LUNES'],
      horaInicio: '18:00',
      horaFin: '20:00',
      fechaLimite: '2026-12-31',
    });
  });
});

describe('HorarioRango - solapamiento (SCRUM-44)', () => {
  it.each([
    [
      'varios días: usuario dentro, el 2 dic',
      b('2026-12-01T10:00'),
      b('2026-12-03T18:00'),
      b('2026-12-02T12:00'),
      b('2026-12-02T14:00'),
      true,
    ],
    [
      'varios días: usuario después, el 4 dic',
      b('2026-12-01T10:00'),
      b('2026-12-03T18:00'),
      b('2026-12-04T12:00'),
      b('2026-12-04T14:00'),
      false,
    ],
    [
      'varios días: usuario antes, el 30 nov',
      b('2026-12-01T10:00'),
      b('2026-12-03T18:00'),
      b('2026-11-30T12:00'),
      b('2026-11-30T14:00'),
      false,
    ],
    [
      'medianoche: usuario al día siguiente solapa (00:30–02:00)',
      b(`${hoy}T23:00`),
      b(`${manana}T01:00`),
      b(`${manana}T00:30`),
      b(`${manana}T02:00`),
      true,
    ],
    [
      'medianoche: usuario al día siguiente en el borde (01:00–03:00)',
      b(`${hoy}T23:00`),
      b(`${manana}T01:00`),
      b(`${manana}T01:00`),
      b(`${manana}T03:00`),
      false,
    ],
    [
      'otro borde: evento 22:00–23:00 con usuario 18:00–22:00',
      b(`${hoy}T22:00`),
      b(`${hoy}T23:00`),
      b(`${hoy}T18:00`),
      b(`${hoy}T22:00`),
      false,
    ],
    [
      'contención: evento contiene al usuario',
      b(`${hoy}T17:00`),
      b(`${hoy}T23:00`),
      b(`${hoy}T18:00`),
      b(`${hoy}T22:00`),
      true,
    ],
    [
      'contención: usuario contiene al evento',
      b(`${hoy}T19:00`),
      b(`${hoy}T21:00`),
      b(`${hoy}T18:00`),
      b(`${hoy}T22:00`),
      true,
    ],
    [
      'horario inválido (fin < inicio) devuelve false',
      b(`${hoy}T21:00`),
      b(`${hoy}T19:00`),
      b(`${hoy}T18:00`),
      b(`${hoy}T22:00`),
      false,
    ],
  ])('%s', (_caso, evInicio, evFin, usrInicio, usrFin, esperado) => {
    expect(
      new HorarioRango(evInicio, evFin).coincideConRango(usrInicio, usrFin),
    ).toBe(esperado);
  });
});
describe('Pruebas adicionales para horario recurrente (SCRUM-45)', () => {
  it('estaVigente con horario invalido', () => {
    const horario = new HorarioRecurrente(
      ['LUNES', 'MARTES'],
      '18:00',
      '20:00',
      '2026-12-31',
    );

    // @ts-expect-error - Probando parámetro inválido
    expect(horario.estaVigente('x')).toBe(false);
  });
  it('ConcideConRango con un recurrente inválido', () => {
    expect(
      new HorarioRecurrente(
        [],
        '18:00',
        '20:00',
        '2026-12-31',
      ).coincideConRango(b('2026-12-02T19:00'), b('2026-12-02T21:00')),
    ).toBe(false);
  });
});
