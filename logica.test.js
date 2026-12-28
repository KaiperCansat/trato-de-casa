import test from 'node:test';
import assert from 'node:assert/strict';
import * as l from './logica.js';

const H = '2026-12-28', M = '2026-12-29', B = 'Barrer la casa';
const nuevo = () => {
  const e = structuredClone(l.ESTADO_INICIAL);
  l.firmar(e, 'mama', 'A', H); l.firmar(e, 'hijo', 'B', H);
  return e;
};
const reparto = { [B]: 'hijo', 'Lavar la loza': 'familia' };

test('fechas: fin de año y madrugada local', () => {
  assert.equal(l.fecha(new Date(2026, 11, 31, 0, 30)), '2026-12-31');
  assert.equal(l.fecha(new Date(2026, 11, 31, 23, 59), 1), '2027-01-01');
});
test('sin las dos firmas no se asigna', () => {
  const e = structuredClone(l.ESTADO_INICIAL);
  l.firmar(e, 'mama', 'A', H);
  assert.throws(() => l.guardarReparto(e, M, H, reparto), /contrato/);
  assert.throws(() => l.firmar(e, 'mama', 'Otra', H), /ya está firmada/);
});
test('reparto: con antelación, máximo y parte de la familia', () => {
  const e = nuevo();
  assert.throws(() => l.guardarReparto(e, H, H, reparto), /día antes/);
  assert.throws(() => l.guardarReparto(e, M, H, { [B]: 'hijo' }), /familia/);
  assert.throws(() => l.guardarReparto(e, M, H, { a: 'hijo', b: 'hijo', c: 'hijo', d: 'hijo', e: 'hijo', f: 'familia' }), /máximo/);
  l.guardarReparto(e, M, H, reparto);
  assert.equal(e.dias[M].length, 2);
});
test('foto obligatoria, repetir y aprobar', () => {
  const e = nuevo();
  l.guardarReparto(e, M, H, reparto);
  assert.throws(() => l.entregar(e, M, H, B, 'f1'), /no admite/);
  assert.throws(() => l.entregar(e, M, M, B, ''), /foto/);
  assert.throws(() => l.revisar(e, M, B, undefined, true), /cambiado/);
  l.entregar(e, M, M, B, 'f1');
  assert.throws(() => l.revisar(e, M, B, 'f1', false, ' '), /Explica/);
  l.revisar(e, M, B, 'f1', false, 'Falta el pasillo');
  l.entregar(e, M, '2026-12-30', B, 'f2');
  assert.throws(() => l.revisar(e, M, B, 'f1', true), /cambiado/);
  l.revisar(e, M, B, 'f2', true);
  assert.equal(e.dias[M][0].estado, 'aprobada');
});
test('un día pasado sin foto ya no se entrega', () => {
  const e = nuevo();
  l.guardarReparto(e, M, H, reparto);
  assert.throws(() => l.entregar(e, M, '2026-12-30', B, 'f'), /no admite/);
});
