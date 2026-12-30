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
test('reparto: hoy o mañana, sin máximo y con parte de la familia', () => {
  const e = nuevo();
  assert.throws(() => l.guardarReparto(e, H, M, reparto), /ya ha pasado/);
  l.guardarReparto(e, H, H, reparto);
  assert.equal(e.dias[H].length, 2);
  assert.throws(() => l.guardarReparto(e, M, H, { [B]: 'hijo' }), /familia/);
  l.guardarReparto(e, M, H, { a: 'hijo', b: 'hijo', c: 'hijo', d: 'hijo', e: 'hijo', f: 'familia' });
  assert.equal(e.dias[M].length, 6);
  l.guardarReparto(e, M, H, reparto);
  assert.equal(e.dias[M].length, 2);
});
test('cambiar un día en marcha conserva lo entregado', () => {
  const e = nuevo();
  l.guardarReparto(e, H, H, reparto);
  l.entregar(e, H, H, B, 'f1');
  l.guardarReparto(e, H, H, { ...reparto, 'Quitar el polvo': 'hijo' });
  assert.deepEqual(e.dias[H].map((t) => t.estado), ['entregada', undefined, 'pendiente']);
  assert.throws(() => l.guardarReparto(e, H, H, { a: 'hijo', [B]: 'familia' }), /ya tiene foto/);
  assert.equal(e.dias[H][0].foto, 'f1');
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
test('sin foto: se recupera al día siguiente, después no', () => {
  const e = nuevo();
  l.guardarReparto(e, M, H, reparto);
  assert.throws(() => l.entregar(e, M, '2026-12-31', B, 'f'), /no admite/);
  l.entregar(e, M, '2026-12-30', B, 'f');
  assert.equal(e.dias[M][0].estado, 'entregada');
});
test('fallos y logros cuentan lo que hay', () => {
  const e = nuevo();
  const dia = (d, ...estados) => { e.dias[d] = [...estados.map((estado, i) => ({ nombre: `t${i}`, quien: 'hijo', estado })), { nombre: 'f', quien: 'familia' }]; };
  dia('2027-01-01', 'pendiente'); dia('2027-01-02', 'repetir'); dia('2027-01-03', 'aprobada', 'pendiente');
  dia('2027-01-04', 'aprobada'); dia('2027-01-05', 'entregada'); dia('2027-01-06', 'pendiente');
  assert.equal(l.diasFallados(e, '2027-01-04'), 2); // el día 3 aún se puede recuperar
  assert.equal(l.diasFallados(e, '2027-01-06'), 3);
  assert.equal(l.diasFallados(e, '2027-01-11'), 2); // la ventana son 7 días: del 3 al 9
  assert.deepEqual(l.logros(e, '2027-01-06'), { total: 7, entregadas: 3, aprobadas: 2, racha: 2 });
  assert.deepEqual(l.semana(e, '2027-01-06').map((d) => d.resultado), ['nada', 'fallado', 'fallado', 'fallado', 'completo', 'completo', 'abierto']);
  assert.deepEqual(l.logros(nuevo(), H), { total: 0, entregadas: 0, aprobadas: 0, racha: 0 });
});

test('muelle de la hoja: llega sin pasarse y absorbe la velocidad', async () => {
  globalThis.matchMedia ??= () => ({ matches: false });
  const { pasoMuelle, proyectar, goma } = await import('./hoja.js');
  let s = { x: 500, v: 0 };
  for (let i = 0; i < 90; i++) { s = pasoMuelle(s, 0, 1 / 60, 1, 0.36); assert.ok(s.x > -1); }
  assert.ok(Math.abs(s.x) < 0.5);
  assert.ok(proyectar(1000) > 400 && proyectar(-1000) < -400);
  assert.ok(Math.abs(goma(-100, 600)) < 100);
});
