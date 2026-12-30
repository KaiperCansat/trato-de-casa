// Hoja inferior al estilo iOS: sigue al dedo, conserva su velocidad al soltar y se puede agarrar a medio camino.
const quieto = matchMedia('(prefers-reduced-motion: reduce)');

// Muelle de Apple: amortiguación (1 = sin rebote) y respuesta en segundos.
export function pasoMuelle({ x, v }, meta, dt, amortiguacion, respuesta) {
  const w = (2 * Math.PI) / respuesta;
  const n = Math.max(1, Math.ceil(dt / 0.004));
  for (let i = 0; i < n; i++) {
    v += (-w * w * (x - meta) - 2 * amortiguacion * w * v) * (dt / n);
    x += v * (dt / n);
  }
  return { x, v };
}
export const proyectar = (v, freno = 0.998) => ((v / 1000) * freno) / (1 - freno);
export const goma = (exceso, tamano) => (exceso * tamano * 0.55) / (tamano + 0.55 * Math.abs(exceso));

export function crearHoja(dialogo) {
  let y = 0, cuadro = 0, alto = 1, arrastre = null;
  const poner = (valor) => {
    y = valor;
    dialogo.style.transform = `translateY(${y}px)`;
    dialogo.style.setProperty('--velo', Math.min(1, Math.max(0, 1 - y / alto)));
  };
  const ir = (meta, v = 0, amortiguacion = 1, fin) => {
    cancelAnimationFrame(cuadro);
    if (quieto.matches) { poner(meta); fin?.(); return; }
    let antes = performance.now();
    const paso = (ahora) => {
      const s = pasoMuelle({ x: y, v }, meta, Math.min(0.032, Math.max(0, ahora - antes) / 1000), amortiguacion, 0.36);
      antes = ahora;
      v = s.v;
      if (Math.abs(s.x - meta) < 0.5 && Math.abs(v) < 20) { poner(meta); fin?.(); return; }
      poner(s.x);
      cuadro = requestAnimationFrame(paso);
    };
    cuadro = requestAnimationFrame(paso);
  };
  // data-espera: la hoja vuelve a su sitio y todavía no se puede cerrar.
  const cerrar = (v = 0) => (dialogo.dataset.espera ? ir(0, v) : ir(alto, v, 1, () => dialogo.close()));
  dialogo.addEventListener('cancel', (e) => { if (dialogo.dataset.espera) e.preventDefault(); });

  dialogo.addEventListener('pointerdown', (e) => {
    if (arrastre || !e.isPrimary || !e.target.closest('.asa')) return;
    cancelAnimationFrame(cuadro);
    dialogo.setPointerCapture(e.pointerId);
    arrastre = { id: e.pointerId, desde: e.clientY - y, puntos: [[e.timeStamp, e.clientY]] };
  });
  dialogo.addEventListener('pointermove', (e) => {
    if (e.pointerId !== arrastre?.id) return;
    arrastre.puntos = [...arrastre.puntos.filter(([t]) => e.timeStamp - t < 90), [e.timeStamp, e.clientY]];
    const nueva = e.clientY - arrastre.desde;
    poner(nueva < 0 ? goma(nueva, alto) : nueva);
  });
  const soltar = (e) => {
    if (e.pointerId !== arrastre?.id) return;
    const [t0, y0] = arrastre.puntos[0], [t1, y1] = arrastre.puntos.at(-1);
    const v = e.type === 'pointercancel' || t1 === t0 || e.timeStamp - t1 > 90 ? 0 : ((y1 - y0) / (t1 - t0)) * 1000;
    arrastre = null;
    if (y + proyectar(v) > alto / 2) cerrar(v);
    else ir(0, v, Math.abs(v) > 200 ? 0.8 : 1);
  };
  dialogo.addEventListener('pointerup', soltar);
  dialogo.addEventListener('pointercancel', soltar);
  dialogo.addEventListener('click', (e) => { if (e.target === dialogo && e.clientY < dialogo.getBoundingClientRect().top) cerrar(); });
  // Escape cierra al instante: lo que se hace con el teclado no se anima.
  dialogo.addEventListener('close', () => { cancelAnimationFrame(cuadro); arrastre = null; });

  return {
    abrir() { dialogo.showModal(); alto = dialogo.offsetHeight; poner(alto); ir(0); },
    cerrar: () => cerrar(),
  };
}
