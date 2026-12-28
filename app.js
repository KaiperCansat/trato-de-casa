import * as L from './logica.js';
import { sesion, estado, cargar, cambiar, subirFoto, verFoto } from './datos.js';

const $ = (id) => document.getElementById(id);
const vista = $('vista'), visor = $('visor'), aviso = $('aviso');
const SECCIONES = { Hoy: 'hoy', 'Mañana': 'manana', Historial: 'historial', Contrato: 'contrato' };
const DIBUJOS = {
  'Sacar la basura': ['basura', 3], 'Organizar la habitación': ['cama', 1], 'Lavar la loza': ['loza', 2], 'Barrer la casa': ['escoba', 0],
  'Trapear la casa': ['fregona', 6], 'Lavar la ropa y tenderla': ['ropa', 4], 'Limpiar el baño': ['bano', 5], 'Quitar el polvo': ['polvo', 7],
};
let seccion = 'Hoy';
let borrador = null; // { dia, reparto } mientras mamá elige
let ocupado = false;
let recienPegada = null;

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

function icono(id, clase = '') {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  const use = document.createElementNS(NS, 'use');
  svg.setAttribute('class', `icono ${clase}`);
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('aria-hidden', 'true');
  use.setAttribute('href', `#i-${id}`);
  svg.append(use);
  return svg;
}
const dibujo = (nombre) => DIBUJOS[nombre] ?? ['otra', nombre.length % 8];
const sello = (nombre, clase = '') => h('span', { class: `sello c${dibujo(nombre)[1]} ${clase}` }, icono(dibujo(nombre)[0]));

const portada = (titulo, texto, ...resto) => h('div', { class: 'portada' },
  h('div', { class: 'cabecera' }, h('h1', { class: 'marca' }, 'El trato de casa'),
    estado ? h('button', { class: 'redondo', 'aria-label': 'Actualizar', onclick: () => refrescar(true) }, icono('repetir')) : ''),
  ...resto, h('h2', {}, titulo), texto ? h('p', {}, texto) : '');
const hoja = (...hijos) => h('div', { class: 'hoja' }, ...hijos);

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

function cromo(t, dia) {
  const hoy = L.fecha();
  const [texto, señal] = {
    pendiente: [dia === hoy ? 'Falta la foto' : L.puedeEntregar(t, dia, hoy) ? 'Sin hacer. Se puede recuperar hoy' : 'Sin hacer', ''],
    entregada: [esMama() ? 'Toca la foto para revisarla' : 'Mamá tiene que revisarla', 'reloj'],
    aprobada: ['Aprobada', 'check'],
    repetir: [`Repetir: ${t.nota}`, 'repetir'],
  }[t.estado];
  const [id, color] = dibujo(t.nombre);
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
          recienPegada = ruta;
        }, 'Foto entregada');
      } });
    marco = h('label', { class: `boton marco camara c${color}` }, icono(id, 'icono-tarea'),
      h('span', { class: 'hacer' }, icono('camara'), t.estado === 'repetir' ? 'Repetir foto' : 'Hacer foto'), input);
  } else if (t.foto) {
    marco = h('button', { class: `marco foto c${color}`, 'aria-label': `Ver foto: ${t.nombre}`, onclick: () => abrir(t, dia) }, imagen(t.foto, ''));
  } else {
    marco = h('div', { class: `marco c${color}` }, icono(id));
  }
  const nueva = t.foto && t.foto === recienPegada;
  if (nueva) recienPegada = null;
  const pegado = ['entregada', 'aprobada'].includes(t.estado);
  return h('li', {}, h('div', { class: `cromo ${pegado ? 'pegado' : 'hueco'} ${t.estado === 'aprobada' ? 'brillante' : ''} ${nueva ? 'nueva' : ''}` }, marco,
    h('div', { class: 'pie' }, h('strong', {}, t.nombre), h('p', { class: `estado ${t.estado}` }, señal ? icono(señal) : '', h('span', {}, texto)))));
}

const album = (pares) => h('ul', { class: 'album' }, pares.map(([t, dia]) => cromo(t, dia)));
const listaTareas = (tareas) => h('ul', { class: 'familia' }, tareas.map((t) => h('li', {}, sello(t.nombre), t.nombre)));
const delHijo = (dia) => (estado.dias[dia] ?? []).filter((t) => t.quien === 'hijo');
const familia = (dia) => {
  const f = (estado.dias[dia] ?? []).filter((t) => t.quien === 'familia');
  return f.length ? [h('h3', {}, 'Lo hace la familia'), listaTareas(f)] : [];
};

function abrir(t, dia) {
  const cerrar = h('button', { type: 'button', class: 'segundo', onclick: () => visor.close() }, 'Cerrar');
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
      ? h('form', { class: 'formulario', onsubmit: (ev) => { ev.preventDefault(); decidir(false, nota.value); } },
        h('div', { class: 'dos' }, h('button', { type: 'button', onclick: () => decidir(true) }, icono('check'), 'Aprobar'), cerrar),
        h('label', { for: 'nota' }, 'Si no está bien, ¿qué falta?'), nota, error,
        h('button', { class: 'segundo' }, 'Pedir que la repita'))
      : h('div', { class: 'formulario' }, cerrar));
  visor.showModal();
}

function portadaHoy(hoy, titulo, texto) {
  const { total, entregadas, aprobadas, racha } = L.logros(estado, hoy);
  const textos = { completo: 'todo entregado', abierto: 'quedan tareas por entregar', fallado: 'con tareas sin hacer', nada: 'sin tareas' };
  const p = portada(titulo, texto);
  p.querySelector('h2').className = 'grande';
  p.append(h('ul', { class: 'semana', 'aria-label': 'Últimos 7 días' }, L.semana(estado, hoy).map(({ dia, resultado }) => {
    const [a, m, d] = dia.split('-').map(Number);
    return h('li', { class: resultado }, h('span', { role: 'img', 'aria-label': `${textoDia(dia)}: ${textos[resultado]}` },
      resultado === 'completo' ? icono('check') : resultado === 'fallado' ? '!' : resultado === 'abierto' ? icono('reloj') : ''),
    dia === hoy ? 'Hoy' : new Date(a, m - 1, d).toLocaleDateString('es-ES', { weekday: 'short' }));
  })));
  if (total) p.append(h('p', { class: 'resumen' }, `${entregadas} de ${total} tareas entregadas en 7 días, ${aprobadas} ${aprobadas === 1 ? 'aprobada' : 'aprobadas'}.${racha > 1 ? ` Llevas ${racha} días seguidos con todo entregado.`.replace('Llevas', esMama() ? 'Lleva' : 'Llevas') : ''}`));
  return p;
}

function premio(hoy) {
  const libre = L.diasFallados(estado, hoy) < L.MAX_FALLOS;
  return h('div', { class: libre ? 'premio' : 'premio hablar' }, icono('movil'), h('p', {},
    h('strong', {}, libre ? 'A cambio, tecnología sin límites' : 'Toca hablarlo juntos'),
    libre ? 'El trato se está cumpliendo.' : `Hay ${L.MAX_FALLOS} días fallados o más en una semana.`));
}

function vistaHoy() {
  const hoy = L.fecha();
  const tareas = delHijo(hoy);
  const faltan = tareas.filter((t) => !t.foto || t.estado === 'repetir').length;
  const atrasadas = Object.keys(estado.dias).filter((d) => d < hoy).sort()
    .flatMap((d) => delHijo(d).filter((t) => t.estado === 'entregada' || t.estado === 'repetir' || L.puedeEntregar(t, d, hoy)).map((t) => [t, d]));
  const titulo = !tareas.length ? 'Hoy no hay tareas' : !faltan ? 'Tareas de hoy entregadas' : `${esMama() ? 'Le' : 'Te'} ${faltan === 1 ? 'queda 1 tarea' : `quedan ${faltan} tareas`} hoy`;
  const texto = tareas.length ? `Es ${textoDia(hoy)}. Cada tarea se completa con su foto.` : 'No se eligió ninguna ayer. Las de mañana se eligen en la sección Mañana.';
  return [portadaHoy(hoy, titulo, texto), premio(hoy), hoja(
    tareas.length ? h('h3', {}, 'Tareas de hoy') : '',
    tareas.length ? album(tareas.map((t) => [t, hoy])) : '',
    ...familia(hoy),
    ...(atrasadas.length ? [h('h3', {}, 'De días anteriores'), album(atrasadas)] : []))];
}

function vistaManana() {
  const hoy = L.fecha(), dia = L.fecha(new Date(), 1);
  const guardadas = estado.dias[dia];
  if (!esMama()) {
    return guardadas
      ? [portada('Lo que te toca mañana', `Tareas del ${textoDia(dia)}.`), hoja(h('h3', {}, 'Lo haces tú'), listaTareas(delHijo(dia)), ...familia(dia))]
      : [portada('Mamá aún no ha elegido', 'Tiene hasta medianoche. Si no elige nada, mañana no hay tareas.')];
  }
  if (borrador?.dia !== dia) borrador = { dia, reparto: Object.fromEntries((guardadas ?? []).map((t) => [t.nombre, t.quien])) };
  const { reparto } = borrador;
  const resumen = h('p', { role: 'status' });
  const puntos = h('div', { class: 'puntos', 'aria-hidden': 'true' });
  const boton = h('button', { onclick: () => hacer(async () => {
    await cambiar((e) => L.guardarReparto(e, dia, L.fecha(), reparto));
    borrador = null;
  }, 'Tareas de mañana guardadas') }, guardadas ? 'Guardar cambios' : 'Guardar tareas de mañana');
  const contar = () => {
    const q = Object.values(reparto);
    const problema = L.problemaReparto(reparto);
    const suyas = q.filter((x) => x === 'hijo').length;
    puntos.replaceChildren(...Array.from({ length: Math.max(L.MAX_HIJO, suyas) }, (_, i) => h('i', { class: i >= L.MAX_HIJO ? 'mas' : i < suyas ? 'si' : '' })));
    resumen.textContent = problema || `Hijo: ${q.filter((x) => x === 'hijo').length}. Familia: ${q.filter((x) => x === 'familia').length}.`;
    boton.disabled = Boolean(problema);
  };
  contar();
  const nueva = h('input', { type: 'text', id: 'nueva', maxlength: 60, autocomplete: 'off' });
  return [
    portada('Elige las tareas de mañana', `Para el ${textoDia(dia)}. Como máximo ${L.MAX_HIJO} para tu hijo y al menos una para la familia.`),
    hoja(
      ...estado.tareas.map((nombre, i) => h('fieldset', { class: 'reparto', 'aria-label': nombre }, sello(nombre), h('b', {}, nombre), h('div', { class: 'opciones' },
        [['', 'No toca', ''], ['hijo', 'Hijo', 'hijo'], ['familia', 'Familia', 'familia-op']].map(([valor, texto, clase]) => h('label', { class: clase }, h('input', {
          type: 'radio', name: `t${i}`, class: 'oculto', checked: (reparto[nombre] ?? '') === valor,
          onchange: () => { if (valor) reparto[nombre] = valor; else delete reparto[nombre]; contar(); },
        }), texto))))),
      h('form', { onsubmit: (ev) => { ev.preventDefault(); hacer(() => cambiar((e) => L.anadirTarea(e, nueva.value)), 'Tarea añadida'); } },
        h('label', { for: 'nueva' }, 'Añadir otra tarea'), h('div', { class: 'fila' }, nueva, h('button', { class: 'segundo' }, 'Añadir'))),
      h('div', { class: 'guardar' }, h('div', { class: 'cuenta' }, puntos, resumen), boton)),
  ];
}

// shortcut: solo los últimos 30 días, paginar si hace falta mirar más atrás
function vistaHistorial() {
  const dias = Object.keys(estado.dias).filter((d) => d < L.fecha()).sort().reverse().slice(0, 30);
  if (!dias.length) return [portada('Aún no hay historial', 'Mañana aparecerán aquí las tareas y fotos de hoy.')];
  return [portada('Días anteriores', 'Toca un día para ver sus fotos.'), hoja(...dias.map((dia) => {
    const t = delHijo(dia);
    const d = h('details', {}, h('summary', {},
      h('div', {}, h('b', {}, textoDia(dia)), `${t.filter((x) => x.estado === 'aprobada').length} de ${t.length} aprobadas`),
      h('div', { 'aria-hidden': 'true' }, t.map((x) => sello(x.nombre, ['entregada', 'aprobada'].includes(x.estado) ? '' : 'falta')))));
    d.addEventListener('toggle', () => d.append(h('div', { class: 'dentro' }, album(t.map((x) => [x, dia])), ...familia(dia))), { once: true });
    return d;
  }))];
}

function vistaContrato() {
  const c = estado.contrato;
  const nombres = estado.nombres; // solo están en el repositorio privado
  const firma = (rol, papel) => h('div', { class: c[rol] ? '' : 'sin' }, h('div', { class: 'firma' }, c[rol]?.nombre ?? ''), h('strong', {}, nombres?.[rol] ?? papel), nombres ? h('p', {}, papel) : '', h('p', {}, c[rol] ? `Firmado el ${textoDia(c[rol].fecha)}` : 'Falta la firma'));
  const nombre = h('input', { type: 'text', id: 'firma', maxlength: 60, value: nombres?.[sesion.rol], autocomplete: 'off' });
  return [portada('Contrato entre madre e hijo', 'Tareas de casa a cambio de tecnología sin límites.'), hoja(
    nombres ? h('p', { class: 'partes' }, 'Entre ', h('strong', {}, nombres.mama), ', madre, y ', h('strong', {}, nombres.hijo), ', hijo.') : '',
    h('ol', { class: 'clausulas' }, [
      'El hijo hace sus tareas de casa. A cambio, tiene la tecnología sin límites.',
      'Mamá elige cada día las tareas del día siguiente. Lo que no se elija antes de medianoche no cuenta.',
      `El reparto es justo. El hijo hace como máximo ${L.MAX_HIJO} tareas al día y la familia se encarga de al menos una.`,
      'Cada tarea se demuestra con una foto de cómo ha quedado al terminar. Sin foto, no está hecha.',
      'Mamá revisa cada foto. Si algo no está bien, explica qué falta y el hijo lo repite. Mientras ella revisa, la tecnología sigue libre.',
      'Sin límites quiere decir ni de tiempo, ni de aplicaciones, ni de juegos. Mamá no le quita el móvil ni el ordenador.',
      `Un fallo no rompe el trato: la tarea se recupera al día siguiente. Si hay ${L.MAX_FALLOS} días fallados en una semana, los dos se sientan a hablarlo.`,
      'Entre semana, cuando hay clase, el hijo se duerme a las 11:30 de la noche. Los fines de semana, un poco más tarde, sin pasarse.',
      'En las vacaciones de verano e invierno puede alargar algo más la noche, siempre con moderación.',
      'El trato es fijo: no tiene fecha de fin.',
    ].map((x) => h('li', {}, x))),
    h('div', { class: 'firmas' }, firma('mama', 'Mamá'), firma('hijo', 'Hijo')),
    c[sesion.rol] ? '' : h('form', { class: 'formulario', onsubmit: (ev) => { ev.preventDefault(); hacer(() => cambiar((e) => L.firmar(e, sesion.rol, nombre.value, L.fecha())), 'Contrato firmado'); } },
      h('label', { for: 'firma' }, 'Escribe tu nombre para firmar'), nombre, h('button', {}, 'Acepto el trato')),
    c[sesion.rol] && !L.contratoFirmado(estado) ? h('p', {}, `Ya has firmado. Falta ${esMama() ? 'tu hijo' : 'mamá'} para empezar.`) : '',
    h('p', { class: 'nota' }, 'Es un acuerdo simbólico de familia, sin valor legal.'),
    h('button', { class: 'suave', onclick: () => { if (confirm('Tendrás que volver a poner la clave en este móvil. ¿Desconectar?')) { sesion.borrar(); location.reload(); } } }, 'Desconectar este móvil'))];
}

function vistaConectar() {
  const clave = h('input', { type: 'password', id: 'clave', autocomplete: 'off', required: true });
  const abanico = h('div', { class: 'abanico', 'aria-hidden': 'true' }, ['Organizar la habitación', 'Barrer la casa', 'Lavar la ropa y tenderla'].map((n) => sello(n)));
  return [portada('Tareas de casa a cambio de tecnología sin límites', '', abanico),
    hoja(h('h3', {}, 'Conecta este móvil'), h('p', {}, 'Solo se hace una vez. La clave da acceso a las tareas y fotos de casa, y se queda guardada en este móvil.'), h('form', { class: 'formulario', onsubmit: async (ev) => {
      ev.preventDefault();
      sesion.guardar(clave.value.trim(), new FormData(ev.target).get('rol'));
      try { await cargar(); pintar(); } catch (e) { sesion.borrar(); avisar(e.message, true); }
    } },
    h('fieldset', {}, h('legend', {}, '¿De quién es este móvil?'), h('div', { class: 'opciones' },
      [['mama', 'De mamá'], ['hijo', 'Del hijo']].map(([v, t]) => h('label', {}, h('input', { type: 'radio', name: 'rol', value: v, required: true, class: 'oculto' }), t)))),
    h('label', { for: 'clave' }, 'Clave de casa'), clave, h('button', {}, 'Conectar')))];
}

function pintar() {
  const conectado = Boolean(sesion.clave && estado);
  const listo = conectado && L.contratoFirmado(estado);
  $('menu').hidden = !listo;
  $('menu').replaceChildren(...Object.entries(SECCIONES).map(([s, id]) => h('button', { 'aria-current': s === seccion && 'page', onclick: () => { seccion = s; pintar(); scrollTo(0, 0); vista.focus({ preventScroll: true }); } }, icono(id), s)));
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

document.addEventListener('visibilitychange', () => { if (!document.hidden && estado) refrescar(false); });

if (!sesion.clave) pintar();
else cargar().then(pintar, (e) => {
  vista.replaceChildren(portada('No se han podido cargar las tareas', e.message), hoja(h('button', { onclick: () => location.reload() }, 'Reintentar'),
    h('button', { class: 'suave', onclick: () => { sesion.borrar(); location.reload(); } }, 'Poner otra clave')));
});
