export const MAX_FALLOS = 3;

export const ESTADO_INICIAL = {
  contrato: { mama: null, hijo: null },
  tareas: ['Sacar la basura', 'Organizar la habitación', 'Lavar la loza', 'Barrer la casa',
    'Trapear la casa', 'Lavar la ropa y tenderla', 'Limpiar el baño', 'Quitar el polvo', 'Poner agua al tarro de agua'],
  dias: {},
};

// Fecha local, no UTC: a las 00:30 en España ya es el día siguiente.
export const fecha = (d = new Date(), mas = 0) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate() + mas).toLocaleDateString('sv-SE');

const sumar = (dia, mas) => {
  const [a, m, d] = dia.split('-').map(Number);
  return fecha(new Date(a, m - 1, d), mas);
};
const delHijo = (e, dia) => (e.dias[dia] ?? []).filter((t) => t.quien === 'hijo');
const entregada = (t) => t.estado === 'entregada' || t.estado === 'aprobada';

// Ayer aún se puede recuperar, así que la semana que cuenta termina anteayer.
export function diasFallados(e, hoy) {
  return Array.from({ length: 7 }, (_, i) => sumar(hoy, -2 - i))
    .filter((dia) => delHijo(e, dia).some((t) => !entregada(t))).length;
}

export function logros(e, hoy) {
  const semana = Array.from({ length: 7 }, (_, i) => delHijo(e, sumar(hoy, -i))).flat();
  let racha = 0;
  for (const dia of Object.keys(e.dias).filter((d) => d <= hoy).sort().reverse()) {
    const tareas = delHijo(e, dia);
    if (tareas.every(entregada)) racha++;
    else if (dia !== hoy) break; // hoy todavía está en marcha
  }
  return { total: semana.length, entregadas: semana.filter(entregada).length, aprobadas: semana.filter((t) => t.estado === 'aprobada').length, racha };
}

export const semana = (e, hoy) => Array.from({ length: 7 }, (_, i) => {
  const dia = sumar(hoy, i - 6);
  const tareas = delHijo(e, dia);
  const resultado = !tareas.length ? 'nada' : tareas.every(entregada) ? 'completo' : i >= 5 ? 'abierto' : 'fallado';
  return { dia, resultado };
});

export const contratoFirmado = (e) => Boolean(e.contrato.mama && e.contrato.hijo);

export function firmar(e, rol, nombre, hoy) {
  nombre = nombre.trim();
  if (!nombre) throw new Error('Escribe tu nombre para firmar.');
  if (e.contrato[rol]) throw new Error('Esta parte ya está firmada.');
  e.contrato[rol] = { nombre, fecha: hoy };
}

export function anadirTarea(e, nombre) {
  nombre = nombre.trim();
  if (!nombre) throw new Error('Escribe el nombre de la tarea.');
  if (e.tareas.some((t) => t.toLowerCase() === nombre.toLowerCase())) throw new Error('Esa tarea ya está en la lista.');
  e.tareas.push(nombre);
}

// reparto: { 'Barrer la casa': 'hijo' | 'familia' }
export function problemaReparto(reparto) {
  const quien = Object.values(reparto);
  if (!quien.includes('hijo')) return 'Elige al menos una tarea para tu hijo.';
  if (!quien.includes('familia')) return 'Falta una tarea para la familia: el trato es no dejarle toda la carga.';
  return '';
}

export function guardarReparto(e, dia, hoy, reparto) {
  if (!contratoFirmado(e)) throw new Error('Primero tenéis que firmar el contrato los dos.');
  if (dia < hoy) throw new Error('Ese día ya ha pasado.');
  const problema = problemaReparto(reparto);
  if (problema) throw new Error(problema);
  const antes = (e.dias[dia] ?? []).filter((t) => t.quien === 'hijo');
  const conFoto = antes.find((t) => t.foto && reparto[t.nombre] !== 'hijo');
  if (conFoto) throw new Error(`«${conFoto.nombre}» ya tiene foto y no se puede quitar.`);
  // Al cambiar un día en marcha, lo ya entregado se conserva.
  e.dias[dia] = Object.entries(reparto).map(([nombre, quien]) =>
    quien === 'hijo' ? antes.find((t) => t.nombre === nombre) ?? { nombre, quien, estado: 'pendiente' } : { nombre, quien });
}

export const puedeEntregar = (t, dia, hoy) =>
  t.quien === 'hijo' && (((dia === hoy || dia === sumar(hoy, -1)) && t.estado === 'pendiente') || (dia <= hoy && t.estado === 'repetir'));

const buscar = (e, dia, nombre) => {
  const t = e.dias[dia]?.find((x) => x.nombre === nombre);
  if (!t) throw new Error('Esa tarea ya no está asignada.');
  return t;
};

export function entregar(e, dia, hoy, nombre, foto) {
  const t = buscar(e, dia, nombre);
  if (!foto) throw new Error('Falta la foto.');
  if (!puedeEntregar(t, dia, hoy)) throw new Error('Esta tarea no admite una foto ahora.');
  Object.assign(t, { estado: 'entregada', foto, entregada: new Date().toISOString() });
}

// foto: la que mamá tenía delante, para no aprobar otra que haya llegado después.
export function revisar(e, dia, nombre, foto, aprobada, nota = '') {
  const t = buscar(e, dia, nombre);
  if (t.estado !== 'entregada' || t.foto !== foto) throw new Error('La tarea ha cambiado. Ábrela otra vez.');
  if (!aprobada && !nota.trim()) throw new Error('Explica qué falta para que sepa qué repetir.');
  t.estado = aprobada ? 'aprobada' : 'repetir';
  t.nota = aprobada ? '' : nota.trim();
}
