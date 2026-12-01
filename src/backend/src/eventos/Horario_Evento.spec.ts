import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HorarioRango } from './Horario_Rango';
import { HorarioRecurrente } from './Horario_Recurrente';

/** Fecha en hora de Bogotá. */
const b = (s: string) => new Date(`${s}:00-05:00`);

// "hoy" = martes 1 dic 2026
const HOY = '2026-12-01';
const MANANA = '2026-12-02';

test('tabla SCRUM-42: HorarioRango', () => {
  const usuario: [Date, Date] = [b(`${HOY}T18:00`), b(`${HOY}T22:00`)];
  assert.equal(new HorarioRango(b(`${HOY}T19:00`), b(`${HOY}T21:00`)).coincideConRango(...usuario), true); // E1
  assert.equal(new HorarioRango(b(`${HOY}T14:00`), b(`${HOY}T16:00`)).coincideConRango(...usuario), false); // E4
  assert.equal(new HorarioRango(b(`${HOY}T16:00`), b(`${HOY}T18:00`)).coincideConRango(...usuario), false); // borde
  assert.equal(
    new HorarioRango(b(`${HOY}T22:00`), b(`${MANANA}T04:00`)).coincideConRango(b(`${HOY}T20:00`), b(`${MANANA}T02:00`)),
    true,
  );
});

test('tabla SCRUM-42: HorarioRecurrente', () => {
  const lunMie = new HorarioRecurrente(['LUNES', 'MIERCOLES'], '18:00', '20:00', '2026-12-31');
  assert.equal(lunMie.coincideConRango(b('2026-12-02T19:00'), b('2026-12-02T21:00')), true);
  assert.equal(lunMie.coincideConRango(b('2026-12-01T19:00'), b('2026-12-01T21:00')), false);
  assert.equal(lunMie.coincideConRango(b('2027-01-06T19:00'), b('2027-01-06T21:00')), false);

  const viernesNoche = new HorarioRecurrente(['VIERNES'], '22:00', '02:00', '2026-12-31');
  assert.equal(viernesNoche.coincideConRango(b('2026-12-05T00:00'), b('2026-12-05T01:00')), true);
});

test('recurrente: borde y cruce de medianoche en la fecha límite', () => {
  const lunMie = new HorarioRecurrente(['LUNES', 'MIERCOLES'], '18:00', '20:00', '2026-12-31');
  assert.equal(lunMie.coincideConRango(b('2026-12-02T20:00'), b('2026-12-02T21:00')), false);
  // Viernes 1 ene 2027 está después del límite aunque su madrugada sea el sábado.
  const vie = new HorarioRecurrente(['VIERNES'], '22:00', '02:00', '2026-12-31');
  assert.equal(vie.coincideConRango(b('2027-01-02T00:00'), b('2027-01-02T01:00')), false);
  // Viernes 25 dic ≤ límite: su madrugada del sábado 26 sí cuenta.
  assert.equal(vie.coincideConRango(b('2026-12-26T00:00'), b('2026-12-26T01:00')), true);
});

test('esValido', () => {
  assert.equal(new HorarioRango(b(`${HOY}T10:00`), b(`${HOY}T11:00`)).esValido(), true);
  assert.equal(new HorarioRango(b(`${HOY}T10:00`), b(`${HOY}T10:00`)).esValido(), false);
  assert.equal(new HorarioRango(b(`${HOY}T11:00`), b(`${HOY}T10:00`)).esValido(), false);
  assert.equal(new HorarioRango(new Date('x'), b(`${HOY}T10:00`)).esValido(), false);

  const ok = (d: any[], hi: string, hf: string, fl: string) => new HorarioRecurrente(d, hi, hf, fl).esValido();
  assert.equal(ok(['LUNES'], '18:00', '20:00', '2026-12-31'), true);
  assert.equal(ok(['VIERNES'], '22:00', '02:00', '2026-12-31'), true); // cruza medianoche
  assert.equal(ok([], '18:00', '20:00', '2026-12-31'), false);
  assert.equal(ok(['LUNES', 'LUNES'], '18:00', '20:00', '2026-12-31'), false);
  assert.equal(ok(['FERIADO'], '18:00', '20:00', '2026-12-31'), false);
  assert.equal(ok(['LUNES'], '24:00', '20:00', '2026-12-31'), false);
  assert.equal(ok(['LUNES'], '8:00', '20:00', '2026-12-31'), false);
  assert.equal(ok(['LUNES'], '18:00', '18:00', '2026-12-31'), false);
  assert.equal(ok(['LUNES'], '18:00', '20:00', '2026-02-30'), false);
  assert.equal(ok(['LUNES'], '18:00', '20:00', '31/12/2026'), false);
});

test('constructor no lanza con datos inválidos', () => {
  assert.doesNotThrow(() => new HorarioRango(new Date('x'), new Date('y')));
  assert.doesNotThrow(() => new HorarioRecurrente([], 'aa', 'bb', 'cc'));
});

test('estaVigente', () => {
  const ahora = b(`${HOY}T12:00`);
  assert.equal(new HorarioRango(b(`${HOY}T10:00`), b(`${HOY}T13:00`)).estaVigente(ahora), true);
  assert.equal(new HorarioRango(b(`${HOY}T10:00`), b(`${HOY}T12:00`)).estaVigente(ahora), false);

  const lunMie = new HorarioRecurrente(['LUNES', 'MIERCOLES'], '18:00', '20:00', '2026-12-31');
  assert.equal(lunMie.estaVigente(ahora), true);
  // Jueves 31 dic, el último miércoles (30 dic) ya terminó.
  assert.equal(lunMie.estaVigente(b('2026-12-31T08:00')), false);
  // Miércoles 30 dic 19:00: la ocurrencia en curso aún no termina.
  assert.equal(lunMie.estaVigente(b('2026-12-30T19:00')), true);

  // Viernes 25 dic 22:00–02:00 con límite ese mismo día: vigente el sábado 26 a la 01:00.
  const vie = new HorarioRecurrente(['VIERNES'], '22:00', '02:00', '2026-12-25');
  assert.equal(vie.estaVigente(b('2026-12-26T01:00')), true);
  assert.equal(vie.estaVigente(b('2026-12-26T02:00')), false);
});

test('aDTO', () => {
  assert.deepEqual(new HorarioRango(b(`${HOY}T19:00`), b(`${HOY}T21:00`)).aDTO(), {
    tipo: 'RANGO',
    inicio: '2026-12-01T19:00:00-05:00',
    fin: '2026-12-01T21:00:00-05:00',
  });
  assert.deepEqual(new HorarioRecurrente(['LUNES'], '18:00', '20:00', '2026-12-31').aDTO(), {
    tipo: 'RECURRENTE',
    diasSemana: ['LUNES'],
    horaInicio: '18:00',
    horaFin: '20:00',
    fechaLimite: '2026-12-31',
  });
});
