import * as L from './logica.js';
import { sesion, estado, cargar, cambiar, subirFoto, verFoto } from './datos.js';

const $ = (id) => document.getElementById(id);
const vista = $('vista'), visor = $('visor'), aviso = $('aviso');
const SECCIONES = ['Hoy', 'Mañana', 'Historial', 'Contrato'];
let seccion = 'Hoy';
let borrador = null; // { dia, reparto } mientras mamá elige
let ocupado = false;
let recienColgada = null;

// Todo el texto entra como nodo de texto, nunca como HTML.
function h(etiqueta, props = {}, ...hijos) {
  const el = document.createElement(etiqueta);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  el.append(...hijos.flat().filter((x) => x != null && x !== ''));
  return el;
}

const esMama = () => sesion.rol === 'mama';
const textoDia = (f) => {
  const [a, m, d] = f.split('-').map(Number);
  return new Date(a, m - 1, d).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
};

let temporizador;
function avisar(texto, error = false) {
  aviso.textContent = texto;
  aviso.className = error ? 'error' : '';
  aviso.hidden = false;
  clearTimeout(temporizador);
  temporizador = setTimeout(() => { aviso.hidden = true; }, error ? 8000 : 3500);
}

async function hacer(accion, exito) {
  if (ocupado) return false;
  ocupado = true;
  document.body.setAttribute('aria-busy', 'true');
  try {
    await accion();
    if (exito) avisar(exito);
    return true;
  } catch (e) {
    avisar(e.message, true);
    return false;
  } finally {
    ocupado = false;
    document.body.removeAttribute('aria-busy');
    pintar();
  }
}

function imagen(ruta, alt) {
  const img = h('img', { alt });
  verFoto(ruta).then((u) => { img.src = u; }, () => { img.replaceWith('No se ha podido cargar la foto'); });
  return img;
}

function prenda(t, dia) {
  const hoy = L.fecha();
  const texto = {
    pendiente: dia === hoy ? 'Falta la foto' : L.puedeEntregar(t, dia, hoy) ? 'Sin hacer. Se puede recuperar hoy' : 'Sin hacer',
    entregada: esMama() ? 'Toca la foto para revisarla' : 'Mamá tiene que revisarla',
    aprobada: 'Aprobada',
    repetir: `Repetir: ${t.nota}`,
  }[t.estado];
  let marco;
  if (!esMama() && L.puedeEntregar(t, dia, hoy)) {
    // capture abre la cámara directamente, para que la foto sea del momento.
    const input = h('input', { type: 'file', accept: 'image/*', capture: 'environment', class: 'oculto', 'aria-label': `Hacer foto: ${t.nombre}`,
      onchange: () => {
        const archivo = input.files[0];
        if (!archivo) return;
        avisar('Subiendo la foto…');
        hacer(async () => {
          const ruta = await subirFoto(archivo, dia);
          await cambiar((e) => L.entregar(e, dia, L.fecha(), t.nombre, ruta));
          recienColgada = ruta;
        }, 'Foto entregada');
      } });
    marco = h('label', { class: 'boton marco camara' }, t.estado === 'repetir' ? 'Hacer otra foto' : 'Hacer foto', input);
  } else if (t.foto) {
    marco = h('button', { class: 'marco foto', 'aria-label': `Ver foto: ${t.nombre}`, onclick: () => abrir(t, dia) }, imagen(t.foto, ''));
  } else {
    marco = h('div', { class: 'boton marco', 'aria-hidden': 'true' });
  }
  const nueva = t.foto && t.foto === recienColgada;
  if (nueva) recienColgada = null;
  return h('li', {}, h('div', { class: nueva ? 'prenda nueva' : 'prenda' }, marco, h('strong', {}, t.nombre), h('p', { class: `estado ${t.estado}` }, texto)));
}

const tendedero = (pares) => h('ul', { class: 'tendedero' }, pares.map(([t, dia]) => prenda(t, dia)));
const delHijo = (dia) => (estado.dias[dia] ?? []).filter((t) => t.quien === 'hijo');
const familia = (dia) => {
  const f = (estado.dias[dia] ?? []).filter((t) => t.quien === 'familia');
  return f.length ? [h('h3', {}, 'Lo hace la familia'), h('ul', { class: 'lista' }, f.map((t) => h('li', {}, t.nombre)))] : [];
};

function abrir(t, dia) {
  const cerrar = h('button', { type: 'button', class: 'suave', onclick: () => visor.close() }, 'Cerrar');
  const error = h('p', { class: 'error-visor', role: 'alert' });
  const decidir = async (aprobada, nota) => {
    if (await hacer(() => cambiar((e) => L.revisar(e, dia, t.nombre, t.foto, aprobada, nota)), aprobada ? 'Tarea aprobada' : 'Le has pedido que la repita')) visor.close();
    else { error.textContent = aviso.textContent; aviso.hidden = true; }
  };
  const nota = h('input', { type: 'text', id: 'nota', maxlength: 140, autocomplete: 'off' });
  visor.replaceChildren(
    h('h2', { id: 'visor-titulo' }, t.nombre), imagen(t.foto, `Foto de la tarea: ${t.nombre}`),
    h('p', {}, `Entregada el ${new Date(t.entregada).toLocaleString('es-ES', { dateStyle: 'long', timeStyle: 'short' })}`),
    esMama() && t.estado === 'entregada'
      ? h('form', { onsubmit: (ev) => { ev.preventDefault(); decidir(false, nota.value); } },
        h('button', { type: 'button', onclick: () => decidir(true) }, 'Aprobar'),
        h('label', { for: 'nota' }, 'Si no está bien, ¿qué falta?'), nota, error,
        h('button', { class: 'suave' }, 'Pedir que la repita'), cerrar)
      : h('div', { class: 'acciones' }, cerrar));
  visor.showModal();
}

function portada(hoy) {
  const libre = L.diasFallados(estado, hoy) < L.MAX_FALLOS;
  const { total, entregadas, aprobadas, racha } = L.logros(estado, hoy);
  return h('section', { class: libre ? 'portada' : 'portada hablar' },
    h('h2', {}, libre ? 'Tecnología sin límites' : 'Toca hablarlo'),
    h('p', {}, libre ? 'El trato se está cumpliendo.' : `Hay ${L.MAX_FALLOS} días fallados o más en una semana. Sentaos a hablarlo juntos.`),
    total ? h('ul', { class: 'logros' },
      h('li', {}, h('strong', {}, `${entregadas} de ${total}`), ' tareas entregadas en 7 días'),
      h('li', {}, h('strong', {}, `${aprobadas}`), aprobadas === 1 ? ' aprobada por mamá' : ' aprobadas por mamá'),
      racha > 1 ? h('li', {}, h('strong', {}, `${racha} días`), ' seguidos con todo entregado') : '') : '');
}

function vistaHoy() {
  const hoy = L.fecha();
  const tareas = delHijo(hoy);
  const hechas = tareas.filter((t) => t.foto && t.estado !== 'repetir').length;
  const atrasadas = Object.keys(estado.dias).filter((d) => d < hoy).sort()
    .flatMap((d) => delHijo(d).filter((t) => t.estado === 'entregada' || t.estado === 'repetir' || L.puedeEntregar(t, d, hoy)).map((t) => [t, d]));
  const titulo = !tareas.length ? 'Hoy no hay tareas' : hechas === tareas.length ? 'Todo entregado hoy' : `${hechas} de ${tareas.length} entregadas`;
  return [
    portada(hoy),
    h('h2', {}, titulo),
    h('p', {}, tareas.length ? `Tareas del ${textoDia(hoy)}.` : 'No se eligió ninguna ayer. Las de mañana se eligen en la sección Mañana.'),
    tareas.length ? tendedero(tareas.map((t) => [t, hoy])) : '',
    ...familia(hoy),
    ...(atrasadas.length ? [h('h3', {}, 'De días anteriores'), tendedero(atrasadas)] : []),
  ];
}

function vistaManana() {
  const hoy = L.fecha(), dia = L.fecha(new Date(), 1);
  const guardadas = estado.dias[dia];
  if (!esMama()) {
    return guardadas
      ? [h('h2', {}, 'Lo que te toca mañana'), h('p', {}, `Tareas del ${textoDia(dia)}.`), h('ul', { class: 'lista' }, delHijo(dia).map((t) => h('li', {}, t.nombre))), ...familia(dia)]
      : [h('h2', {}, 'Mamá aún no ha elegido'), h('p', {}, 'Tiene hasta medianoche. Si no elige nada, mañana no hay tareas.')];
  }
  if (borrador?.dia !== dia) borrador = { dia, reparto: Object.fromEntries((guardadas ?? []).map((t) => [t.nombre, t.quien])) };
  const { reparto } = borrador;
  const resumen = h('p', { role: 'status' });
  const boton = h('button', { onclick: () => hacer(async () => {
    await cambiar((e) => L.guardarReparto(e, dia, L.fecha(), reparto));
    borrador = null;
  }, 'Tareas de mañana guardadas') }, guardadas ? 'Guardar cambios' : 'Guardar tareas de mañana');
  const contar = () => {
    const q = Object.values(reparto);
    const problema = L.problemaReparto(reparto);
    resumen.textContent = problema || `Hijo: ${q.filter((x) => x === 'hijo').length}. Familia: ${q.filter((x) => x === 'familia').length}.`;
    boton.disabled = Boolean(problema);
  };
  contar();
  const nueva = h('input', { type: 'text', id: 'nueva', maxlength: 60, autocomplete: 'off' });
  return [
    h('h2', {}, 'Elige las tareas de mañana'),
    h('p', {}, `Para el ${textoDia(dia)}. Como máximo ${L.MAX_HIJO} para tu hijo y al menos una para la familia.`),
    ...estado.tareas.map((nombre, i) => h('fieldset', { class: 'reparto' }, h('legend', {}, nombre), h('div', { class: 'opciones' },
      [['', 'No toca'], ['hijo', 'Hijo'], ['familia', 'Familia']].map(([valor, texto]) => h('label', { class: valor }, h('input', {
        type: 'radio', name: `t${i}`, class: 'oculto', checked: (reparto[nombre] ?? '') === valor,
        onchange: () => { if (valor) reparto[nombre] = valor; else delete reparto[nombre]; contar(); },
      }), texto))))),
    h('form', { onsubmit: (ev) => { ev.preventDefault(); hacer(() => cambiar((e) => L.anadirTarea(e, nueva.value)), 'Tarea añadida'); } },
      h('h3', {}, h('label', { for: 'nueva' }, 'Añadir otra tarea')), h('div', { class: 'fila' }, nueva, h('button', {}, 'Añadir'))),
    h('div', { class: 'guardar' }, resumen, boton),
  ];
}

// shortcut: solo los últimos 30 días, paginar si hace falta mirar más atrás
function vistaHistorial() {
  const dias = Object.keys(estado.dias).filter((d) => d < L.fecha()).sort().reverse().slice(0, 30);
  if (!dias.length) return [h('h2', {}, 'Aún no hay historial'), h('p', {}, 'Mañana aparecerán aquí las tareas y fotos de hoy.')];
  return [h('h2', {}, 'Días anteriores'), ...dias.map((dia) => {
    const t = delHijo(dia);
    const d = h('details', {}, h('summary', {}, `${textoDia(dia)}: ${t.filter((x) => x.estado === 'aprobada').length} de ${t.length} aprobadas`));
    d.addEventListener('toggle', () => d.append(tendedero(t.map((x) => [x, dia])), ...familia(dia)), { once: true });
    return d;
  })];
}

function vistaContrato() {
  const c = estado.contrato;
  const firma = (rol, papel) => h('div', {}, h('div', { class: 'firma' }, c[rol]?.nombre ?? ''), h('p', {}, papel), h('p', {}, c[rol] ? `Firmado el ${textoDia(c[rol].fecha)}` : 'Falta la firma'));
  const nombre = h('input', { type: 'text', id: 'firma', maxlength: 40, autocomplete: 'off' });
  return [h('article', { class: 'contrato' },
    h('h2', {}, 'Contrato entre madre e hijo'),
    h('p', {}, 'Tecnología sin límites para el hijo, a cambio de ayudar en casa y demostrarlo.'),
    h('ol', {}, [
      'El hijo tiene la tecnología sin límites: ni de tiempo, ni de aplicaciones, ni de juegos. Mamá no le quita el móvil ni el ordenador.',
      'A cambio, el hijo hace sus tareas de casa. Mamá las elige el día antes; lo que no se elija antes de medianoche no cuenta.',
      `El reparto es justo. El hijo hace como máximo ${L.MAX_HIJO} tareas al día y la familia se encarga de al menos una.`,
      'Cada tarea se demuestra con una foto de cómo ha quedado al terminar. Sin foto, no está hecha.',
      'Mamá revisa cada foto. Si algo no está bien, explica qué falta y el hijo lo repite. Mientras ella revisa, la tecnología sigue libre.',
      `Un fallo no rompe el trato: la tarea se recupera al día siguiente. Si hay ${L.MAX_FALLOS} días fallados en una semana, los dos se sientan a hablarlo.`,
      'Entre semana, cuando hay clase, el hijo se duerme a las 11:30 de la noche. Los fines de semana, un poco más tarde, sin pasarse.',
      'En las vacaciones de verano e invierno puede alargar algo más la noche, siempre con moderación.',
      'El trato es fijo: no tiene fecha de fin.',
    ].map((x) => h('li', {}, x))),
    h('div', { class: 'firmas' }, firma('mama', 'Mamá'), firma('hijo', 'Hijo')),
    c[sesion.rol] ? '' : h('form', { onsubmit: (ev) => { ev.preventDefault(); hacer(() => cambiar((e) => L.firmar(e, sesion.rol, nombre.value, L.fecha())), 'Contrato firmado'); } },
      h('label', { for: 'firma' }, 'Escribe tu nombre para firmar'), nombre, h('button', {}, 'Acepto el trato')),
    c[sesion.rol] && !L.contratoFirmado(estado) ? h('p', {}, `Ya has firmado. Falta ${esMama() ? 'tu hijo' : 'mamá'} para empezar.`) : '',
    h('p', {}, 'Es un acuerdo simbólico de familia, sin valor legal.')),
  h('button', { class: 'suave', onclick: () => { if (confirm('Tendrás que volver a poner la clave en este móvil. ¿Desconectar?')) { sesion.borrar(); location.reload(); } } }, 'Desconectar este móvil')];
}

function vistaConectar() {
  const clave = h('input', { type: 'password', id: 'clave', autocomplete: 'off', required: true });
  return [h('h2', {}, 'Conecta este móvil'), h('p', {}, 'Solo se hace una vez. La clave da acceso a las tareas y fotos de casa, y se queda guardada en este móvil.'),
    h('form', { class: 'conectar', onsubmit: async (ev) => {
      ev.preventDefault();
      sesion.guardar(clave.value.trim(), new FormData(ev.target).get('rol'));
      try { await cargar(); pintar(); } catch (e) { sesion.borrar(); avisar(e.message, true); }
    } },
    h('fieldset', {}, h('legend', {}, '¿De quién es este móvil?'), h('div', { class: 'opciones' },
      [['mama', 'De mamá'], ['hijo', 'Del hijo']].map(([v, t]) => h('label', {}, h('input', { type: 'radio', name: 'rol', value: v, required: true, class: 'oculto' }), t)))),
    h('label', { for: 'clave' }, 'Clave de casa'), clave, h('button', {}, 'Conectar'))];
}

function pintar() {
  const conectado = Boolean(sesion.clave && estado);
  const listo = conectado && L.contratoFirmado(estado);
  $('menu').hidden = !listo;
  $('actualizar').hidden = !conectado;
  $('menu').replaceChildren(...SECCIONES.map((s) => h('button', { 'aria-current': s === seccion && 'page', onclick: () => { seccion = s; pintar(); scrollTo(0, 0); vista.focus({ preventScroll: true }); } }, s)));
  const vistas = { Hoy: vistaHoy, 'Mañana': vistaManana, Historial: vistaHistorial, Contrato: vistaContrato };
  vista.replaceChildren(...(!conectado ? vistaConectar() : listo ? vistas[seccion]() : vistaContrato()).filter(Boolean));
}

async function refrescar(manual) {
  if (ocupado || !sesion.clave) return;
  try {
    const cambia = await cargar();
    // No se repinta mientras alguien escribe: perdería el texto.
    if (!ocupado && (manual || (cambia && !document.activeElement?.matches('input[type=text]')))) pintar();
    if (manual) avisar('Actualizado');
  } catch (e) { avisar(e.message, true); }
}

$('actualizar').addEventListener('click', () => refrescar(true));
document.addEventListener('visibilitychange', () => { if (!document.hidden && estado) refrescar(false); });

if (!sesion.clave) pintar();
else cargar().then(pintar, (e) => {
  vista.replaceChildren(h('h2', {}, 'No se han podido cargar las tareas'), h('p', {}, e.message),
    h('button', { onclick: () => location.reload() }, 'Reintentar'),
    h('button', { class: 'suave', onclick: () => { sesion.borrar(); location.reload(); } }, 'Poner otra clave'));
});
