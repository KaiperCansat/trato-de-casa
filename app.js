import * as L from './logica.js';
import { sesion, estado, cargar, cambiar, subirFoto, verFoto } from './datos.js';
import { crearHoja } from './hoja.js';

const $ = (id) => document.getElementById(id);
const vista = $('vista'), visor = $('visor'), aviso = $('aviso');
const hoja = crearHoja(visor);
const SECCIONES = { Hoy: 'hoy', 'Mañana': 'manana', Historial: 'historial', Contrato: 'contrato' };
const DIBUJOS = {
  'Sacar la basura': ['basura', 3], 'Organizar la habitación': ['cama', 1], 'Lavar la loza': ['loza', 2], 'Barrer la casa': ['escoba', 0],
  'Trapear la casa': ['fregona', 6], 'Lavar la ropa y tenderla': ['ropa', 4], 'Limpiar el baño': ['bano', 5], 'Quitar el polvo': ['polvo', 7], 'Poner agua al tarro de agua': ['agua', 1],
};
let seccion = 'Hoy';
let borrador = null; // { dia, reparto } mientras mamá elige
let ocupado = false;
let recienPegada = null;
let anilloAntes = 0;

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
const app = (nombre, clase = '') => h('span', { class: `app c${dibujo(nombre)[1]} ${clase}` }, icono(dibujo(nombre)[0]));

const cabecera = (titulo, texto) => h('div', { class: 'cabecera' },
  h('div', {}, texto ? h('p', { class: 'pista' }, texto) : '', h('h1', {}, titulo)),
  estado ? h('button', { class: 'redondo cristal', 'aria-label': 'Actualizar', onclick: () => refrescar(true) }, icono('repetir')) : '');
const vacio = (id, titulo, texto) => h('div', { class: 'tarjeta vacio' }, icono(id), h('h2', {}, titulo), h('p', { class: 'pista' }, texto));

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

function ficha(t, dia) {
  const hoy = L.fecha();
  const [texto, señal] = {
    pendiente: [dia === hoy ? 'Falta la foto' : L.puedeEntregar(t, dia, hoy) ? 'Se puede recuperar hoy' : 'Sin hacer', ''],
    entregada: [esMama() ? 'Toca para revisarla' : 'Mamá tiene que revisarla', 'reloj'],
    aprobada: ['Aprobada', 'check'],
    repetir: [`Repetir: ${t.nota}`, 'repetir'],
  }[t.estado];
  const [id, color] = dibujo(t.nombre);
  const nueva = t.foto && t.foto === recienPegada;
  if (nueva) recienPegada = null;
  const entregable = !esMama() && L.puedeEntregar(t, dia, hoy);
  const conFoto = t.foto && !entregable;
  const dentro = [h('span', { class: `lienzo ${conFoto ? 'con-foto' : ''}` }, conFoto ? imagen(t.foto, '') : ''), conFoto ? '' : icono(id, 'glifo'), señal ? h('span', { class: 'insignia' }, icono(señal)) : '', h('strong', {}, t.nombre), h('small', {}, texto)];
  const clase = `ficha c${color} ${t.estado} ${nueva ? 'nueva' : ''}`;
  if (!entregable) {
    return h('li', {}, t.foto ? h('button', { class: clase, 'aria-label': `Ver foto: ${t.nombre}. ${texto}`, onclick: () => abrir(t, dia) }, dentro) : h('div', { class: clase }, dentro));
  }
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
        navigator.vibrate?.(12);
      }, 'Foto entregada');
    } });
  return h('li', {}, h('label', { class: `${clase} camara toca boton` }, dentro,
    h('span', { class: 'hacer' }, icono('camara'), t.estado === 'repetir' ? 'Repetir foto' : 'Hacer foto'), input));
}

const fichas = (pares) => h('ul', { class: 'fichas' }, pares.map(([t, dia]) => ficha(t, dia)));
const lista = (tareas) => h('ul', { class: 'lista tarjeta' }, tareas.map((t) => h('li', {}, app(t.nombre), h('span', {}, t.nombre))));
const delHijo = (dia) => (estado.dias[dia] ?? []).filter((t) => t.quien === 'hijo');
const familia = (dia) => {
  const f = (estado.dias[dia] ?? []).filter((t) => t.quien === 'familia');
  return f.length ? [h('h2', {}, 'Lo hace la familia'), lista(f)] : [];
};

function abrir(t, dia) {
  const cerrar = h('button', { type: 'button', class: 'segundo', onclick: () => hoja.cerrar() }, 'Cerrar');
  const error = h('p', { class: 'error-visor', role: 'alert' });
  const decidir = async (aprobada, nota) => {
    if (await hacer(() => cambiar((e) => L.revisar(e, dia, t.nombre, t.foto, aprobada, nota)), aprobada ? 'Tarea aprobada' : 'Le has pedido que la repita')) hoja.cerrar();
    else { error.textContent = aviso.textContent; aviso.hidden = true; }
  };
  const nota = h('input', { type: 'text', id: 'nota', maxlength: 140, autocomplete: 'off' });
  visor.replaceChildren(
    h('div', { class: 'asa' }, h('h2', { id: 'visor-titulo' }, t.nombre),
      h('p', { class: 'pista' }, `Entregada el ${new Date(t.entregada).toLocaleString('es-ES', { dateStyle: 'long', timeStyle: 'short' })}`),
      imagen(t.foto, `Foto de la tarea: ${t.nombre}`)),
    esMama() && t.estado === 'entregada'
      ? h('form', { class: 'formulario', onsubmit: (ev) => { ev.preventDefault(); decidir(false, nota.value); } },
        h('button', { type: 'button', onclick: () => decidir(true) }, 'Aprobar'),
        h('label', { for: 'nota' }, 'Si no está bien, ¿qué falta?'), nota, error,
        h('button', { class: 'segundo' }, 'Pedir que la repita'), cerrar)
      : h('div', { class: 'formulario' }, cerrar));
  hoja.abrir();
}

function anillo(hechas, total) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  const circulo = (props) => {
    const c = document.createElementNS(NS, 'circle');
    for (const [k, v] of Object.entries({ cx: 50, cy: 50, r: 43, pathLength: 100, ...props })) c.setAttribute(k, v);
    svg.append(c);
    return c;
  };
  circulo({ class: 'pista-anillo' });
  const parte = (hechas / total) * 100;
  if (hechas) {
    const c = circulo({ stroke: 'url(#verde)', 'stroke-dasharray': `${parte} 200` });
    if (parte !== anilloAntes && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      c.animate([{ strokeDasharray: `${anilloAntes} 200` }, { strokeDasharray: `${parte} 200` }], { duration: 700, easing: 'cubic-bezier(.23, 1, .32, 1)' });
    }
  }
  anilloAntes = parte;
  return h('div', { class: 'anillo', role: 'img', 'aria-label': `${hechas} de ${total} entregadas hoy` }, svg, `${hechas}/${total}`);
}

function resumenDia(hoy, tareas) {
  const { total, entregadas, aprobadas, racha } = L.logros(estado, hoy);
  const faltan = tareas.filter((t) => t.estado === 'pendiente' || t.estado === 'repetir').length;
  const titulo = !tareas.length ? 'Hoy no hay tareas' : !faltan ? 'Todo entregado' : `${esMama() ? 'Le' : 'Te'} ${faltan === 1 ? 'queda 1 tarea' : `quedan ${faltan} tareas`}`;
  const texto = !tareas.length ? esMama() ? 'Elígelas aquí abajo.' : 'Mamá aún no las ha elegido.' : faltan ? 'Cada tarea se completa con su foto.' : 'Las tareas de hoy ya tienen su foto.';
  const textos = { completo: 'todo entregado', abierto: 'quedan tareas por entregar', fallado: 'con tareas sin hacer', nada: 'sin tareas' };
  return h('section', { class: 'tarjeta resumen' },
    h('div', { class: 'dia' }, tareas.length ? anillo(tareas.length - faltan, tareas.length) : '', h('div', {}, h('h2', {}, titulo), h('p', { class: 'pista' }, texto))),
    h('ul', { class: 'semana', 'aria-label': 'Últimos 7 días' }, L.semana(estado, hoy).map(({ dia, resultado }) => {
      const [a, m, d] = dia.split('-').map(Number);
      return h('li', { class: `${resultado} ${dia === hoy ? 'hoy' : ''}` }, h('span', { role: 'img', 'aria-label': `${textoDia(dia)}: ${textos[resultado]}` },
        resultado === 'completo' ? icono('check') : resultado === 'fallado' ? '!' : ''),
      dia === hoy ? 'Hoy' : new Date(a, m - 1, d).toLocaleDateString('es-ES', { weekday: 'short' }));
    })),
    total ? h('p', { class: 'cifras pista' }, `En 7 días: ${entregadas} de ${total} entregadas y ${aprobadas} ${aprobadas === 1 ? 'aprobada' : 'aprobadas'}.${racha > 1 ? ` ${esMama() ? 'Lleva' : 'Llevas'} ${racha} días seguidos con todo entregado.` : ''}`) : '');
}

function premio(hoy) {
  const libre = L.diasFallados(estado, hoy) < L.MAX_FALLOS;
  return h('div', { class: libre ? 'premio' : 'premio hablar' }, icono('movil'), h('p', {},
    h('strong', {}, libre ? 'A cambio, tecnología sin límites' : 'Toca hablarlo juntos'),
    h('span', {}, libre ? 'El trato se está cumpliendo.' : `Hay ${L.MAX_FALLOS} días fallados o más en una semana.`)));
}

const nuevoBorrador = (dia) => ({ dia, reparto: Object.fromEntries((estado.dias[dia] ?? []).map((t) => [t.nombre, t.quien])) });

function elegir(dia, cuando) {
  const guardadas = estado.dias[dia];
  if (borrador?.dia !== dia) borrador = nuevoBorrador(dia);
  const { reparto } = borrador;
  const resumen = h('p', { role: 'status' });
  const boton = h('button', { onclick: () => hacer(async () => {
    await cambiar((e) => L.guardarReparto(e, dia, L.fecha(), reparto));
    borrador = null;
  }, `Tareas de ${cuando} guardadas`) }, guardadas ? 'Guardar cambios' : `Guardar tareas de ${cuando}`);
  const contar = () => {
    const q = Object.values(reparto);
    const suyas = q.filter((x) => x === 'hijo').length;
    resumen.textContent = L.problemaReparto(reparto) || `${suyas} para tu hijo, ${q.length - suyas} para la familia`;
  };
  contar();
  const nueva = h('input', { type: 'text', id: 'nueva', maxlength: 60, autocomplete: 'off' });
  return [
    h('p', { class: 'partes' }, 'Elige quién hace cada tarea. No hay máximo, pero la familia hace al menos una.'),
    h('div', { class: 'lista tarjeta' }, estado.tareas.map((nombre, i) => h('fieldset', { class: 'reparto', 'aria-label': nombre }, app(nombre), h('b', {}, nombre), h('div', { class: 'opciones' },
      [['', 'No toca', ''], ['hijo', 'Hijo', 'hijo'], ['familia', 'Familia', 'familia-op']].map(([valor, texto, clase]) => h('label', { class: clase }, h('input', {
        type: 'radio', name: `t${i}`, class: 'oculto', checked: (reparto[nombre] ?? '') === valor,
        onchange: () => { if (valor) reparto[nombre] = valor; else delete reparto[nombre]; contar(); },
      }), texto)))))),
    h('h2', {}, h('label', { for: 'nueva' }, 'Añadir otra tarea')),
    h('form', { class: 'fila', onsubmit: (ev) => { ev.preventDefault(); hacer(() => cambiar((e) => L.anadirTarea(e, nueva.value)), 'Tarea añadida'); } }, nueva, h('button', { class: 'segundo' }, 'Añadir')),
    h('div', { class: 'guardar cristal' }, resumen, boton),
  ];
}

function vistaHoy() {
  const hoy = L.fecha();
  const tareas = delHijo(hoy);
  const atrasadas = Object.keys(estado.dias).filter((d) => d < hoy).sort()
    .flatMap((d) => delHijo(d).filter((t) => t.estado === 'entregada' || t.estado === 'repetir' || L.puedeEntregar(t, d, hoy)).map((t) => [t, d]));
  const eligiendo = esMama() && (!estado.dias[hoy] || borrador?.dia === hoy);
  return [cabecera('Hoy', textoDia(hoy)), resumenDia(hoy, tareas),
    ...(eligiendo ? [h('h2', {}, 'Elige las tareas de hoy'), ...elegir(hoy, 'hoy')] : []), premio(hoy),
    ...(tareas.length && !eligiendo ? [h('h2', {}, 'Tareas de hoy'), fichas(tareas.map((t) => [t, hoy]))] : []),
    esMama() && !eligiendo ? h('button', { class: 'segundo cambiar', onclick: () => { borrador = nuevoBorrador(hoy); pintar(); } }, 'Cambiar las tareas de hoy') : '',
    ...(atrasadas.length ? [h('h2', {}, 'De días anteriores'), fichas(atrasadas)] : []),
    ...(eligiendo ? [] : familia(hoy))];
}

function vistaManana() {
  const hoy = L.fecha(), dia = L.fecha(new Date(), 1);
  const guardadas = estado.dias[dia];
  if (!esMama()) {
    return [cabecera('Mañana', textoDia(dia)), ...(guardadas
      ? [h('h2', {}, 'Lo que te toca'), lista(delHijo(dia)), ...familia(dia)]
      : [vacio('manana', 'Mamá aún no ha elegido', 'Puede elegirlas hoy o mañana mismo.')])];
  }
  return [cabecera('Mañana', textoDia(dia)), ...elegir(dia, 'mañana')];
}

// shortcut: solo los últimos 30 días, paginar si hace falta mirar más atrás
function vistaHistorial() {
  const dias = Object.keys(estado.dias).filter((d) => d < L.fecha()).sort().reverse().slice(0, 30);
  if (!dias.length) return [cabecera('Historial'), vacio('historial', 'Aún no hay historial', 'Mañana aparecerán aquí las tareas y fotos de hoy.')];
  return [cabecera('Historial'), ...dias.map((dia) => {
    const t = delHijo(dia);
    const d = h('details', { class: 'tarjeta' }, h('summary', {},
      h('div', {}, h('b', {}, textoDia(dia)), h('span', { class: 'pista' }, `${t.filter((x) => x.estado === 'aprobada').length} de ${t.length} aprobadas`)), icono('flecha'),
      h('div', { class: 'minis', 'aria-hidden': 'true' }, t.map((x) => app(x.nombre, ['entregada', 'aprobada'].includes(x.estado) ? '' : 'falta')))));
    d.addEventListener('toggle', () => d.append(h('div', { class: 'dentro' }, fichas(t.map((x) => [x, dia])), ...familia(dia))), { once: true });
    return d;
  })];
}

function vistaContrato() {
  const c = estado.contrato;
  const nombres = estado.nombres; // solo están en el repositorio privado
  const firma = (rol, papel) => h('div', { class: 'tarjeta' }, h('div', { class: 'firma' }, c[rol]?.nombre ?? ''), h('strong', {}, nombres?.[rol] ?? papel), nombres ? h('p', { class: 'pista' }, papel) : '', h('p', { class: 'pista' }, c[rol] ? `Firmado el ${textoDia(c[rol].fecha)}` : 'Falta la firma'));
  const nombre = h('input', { type: 'text', id: 'firma', maxlength: 60, value: nombres?.[sesion.rol], autocomplete: 'off' });
  return [cabecera('Contrato entre madre e hijo'),
    nombres ? h('p', { class: 'partes' }, 'Entre ', h('strong', {}, nombres.mama), ', madre, y ', h('strong', {}, nombres.hijo), ', hijo.') : '',
    h('p', { class: 'premio clausula' }, 'El hijo hace sus tareas de casa. A cambio, tiene la tecnología sin límites.'),
    h('ol', { class: 'lista tarjeta clausulas' }, [
      'Mamá elige cada día las tareas de ese día. Si quiere, puede dejar elegidas las del día siguiente.',
      'No hay un máximo de tareas al día, pero el reparto es justo: la familia se encarga de al menos una.',
      'Cada tarea se demuestra con una foto de cómo ha quedado al terminar. Sin foto, no está hecha.',
      'Mamá revisa cada foto. Si algo no está bien, explica qué falta y el hijo lo repite. Mientras ella revisa, la tecnología sigue libre.',
      'Sin límites quiere decir ni de tiempo, ni de aplicaciones, ni de juegos. Mamá no le quita el móvil ni el ordenador.',
      `Un fallo no rompe el trato: la tarea se recupera al día siguiente. Si hay ${L.MAX_FALLOS} días fallados en una semana, los dos se sientan a hablarlo.`,
      'Entre semana, cuando hay clase, el hijo se duerme a las 11:30 de la noche. Los fines de semana, un poco más tarde, sin pasarse.',
      'En las vacaciones de verano e invierno puede alargar algo más la noche, siempre con moderación.',
      'El trato es fijo: no tiene fecha de fin.',
    ].map((x) => h('li', {}, h('span', {}, x)))),
    h('div', { class: 'firmas' }, firma('mama', 'Mamá'), firma('hijo', 'Hijo')),
    c[sesion.rol] ? '' : h('form', { class: 'formulario tarjeta', onsubmit: (ev) => { ev.preventDefault(); hacer(() => cambiar((e) => L.firmar(e, sesion.rol, nombre.value, L.fecha())), 'Contrato firmado'); } },
      h('label', { for: 'firma' }, 'Escribe tu nombre para firmar'), nombre, h('button', {}, 'Acepto el trato')),
    c[sesion.rol] && !L.contratoFirmado(estado) ? h('p', { class: 'partes' }, `Ya has firmado. Falta ${esMama() ? 'tu hijo' : 'mamá'} para empezar.`) : '',
    h('div', { class: 'pie' }, 'Es un acuerdo simbólico de familia, sin valor legal.',
    h('button', { class: 'peligro', onclick: () => { if (confirm('Tendrás que volver a poner la clave en este móvil. ¿Desconectar?')) { sesion.borrar(); location.reload(); } } }, 'Desconectar este móvil'))];
}

function vistaConectar() {
  const clave = h('input', { type: 'password', id: 'clave', autocomplete: 'off', required: true });
  const razones = [['hoy', 'Tareas elegidas cada día', 'Mamá decide quién hace cada una.'], ['camara', 'Una foto por tarea', 'Se ve cómo ha quedado al terminar.'], ['movil', 'Tecnología sin límites', 'Es lo que se gana a cambio.']];
  return [h('div', { class: 'bienvenida' }, h('span', { class: 'app c1' }, icono('otra')), h('h1', {}, 'El trato de casa')),
    h('ul', { class: 'razones' }, razones.map(([id, titulo, texto]) => h('li', {}, icono(id), h('div', {}, h('strong', {}, titulo), h('p', {}, texto))))),
    h('form', { class: 'formulario tarjeta', onsubmit: async (ev) => {
      ev.preventDefault();
      sesion.guardar(clave.value.trim(), new FormData(ev.target).get('rol'));
      try { await cargar(); pintar(); scrollTo(0, 0); } catch (e) { sesion.borrar(); avisar(e.message, true); }
    } },
    h('fieldset', {}, h('legend', {}, '¿De quién es este móvil?'), h('div', { class: 'opciones dos' },
      [['mama', 'De mamá'], ['hijo', 'Del hijo']].map(([v, t]) => h('label', {}, h('input', { type: 'radio', name: 'rol', value: v, required: true, class: 'oculto' }), t)))),
    h('label', { for: 'clave' }, 'Clave de casa'), clave, h('p', { class: 'pista' }, 'Solo se pone una vez y se queda guardada en este móvil.'), h('button', {}, 'Conectar'))];
}

$('menu').append(...Object.entries(SECCIONES).map(([s, id]) => h('button', { onclick: () => { seccion = s; pintar(); scrollTo(0, 0); vista.focus({ preventScroll: true }); } }, icono(id), s)));

// Al desplazarse, el título grande cede el sitio a uno pequeño, como en iOS.
const mirar = new IntersectionObserver(([e]) => $('titulillo').classList.toggle('fuera', e.isIntersecting));

// Disculpa por el fallo del 29 y 30 de diciembre de 2026: sale en el móvil de mamá hasta que pasa 5 segundos abierta.
function disculpa() {
  if (!esMama() || visor.open || localStorage.getItem('casa-disculpa-2')) return;
  let faltan = 5;
  const boton = h('button', { type: 'button', disabled: true, onclick: () => hoja.cerrar() }, `Entendido (${faltan})`);
  visor.dataset.espera = '1';
  const reloj = setInterval(() => {
    faltan--;
    boton.textContent = faltan ? `Entendido (${faltan})` : 'Entendido';
    if (faltan) return;
    clearInterval(reloj);
    boton.disabled = false;
    delete visor.dataset.espera;
    localStorage.setItem('casa-disculpa-2', '1');
  }, 1000);
  visor.replaceChildren(
    h('div', { class: 'asa' }, h('h2', { id: 'visor-titulo' }, 'Perdón, la app ha fallado')),
    h('div', { class: 'formulario' },
      h('p', {}, 'Intentaste poner las tareas y no se podía. Fue un error de la app, no de tu hijo.'),
      h('p', {}, 'Por eso esos días no cuentan como fallos suyos y el trato no se cancela: sigue en pie, tal como lo firmasteis.'),
      h('p', {}, 'Ya está arreglado. Ahora puedes elegir las tareas de hoy en la pantalla Hoy.'),
      boton));
  hoja.abrir();
}

function pintar() {
  const conectado = Boolean(sesion.clave && estado);
  const listo = conectado && L.contratoFirmado(estado);
  const actual = listo ? seccion : 'Contrato';
  $('menu').hidden = !listo;
  $('menu').style.setProperty('--i', Object.keys(SECCIONES).indexOf(actual));
  for (const b of $('menu').children) {
    if (b.textContent === actual) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
  const vistas = { Hoy: vistaHoy, 'Mañana': vistaManana, Historial: vistaHistorial, Contrato: vistaContrato };
  vista.replaceChildren(...(conectado ? vistas[actual]() : vistaConectar()).filter(Boolean));
  $('titulillo').textContent = conectado ? actual : 'El trato de casa';
  mirar.disconnect();
  mirar.observe(vista.querySelector('h1'));
  if (listo) disculpa();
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
  vista.replaceChildren(cabecera('No se han podido cargar las tareas'), h('p', { class: 'partes' }, e.message), h('div', { class: 'formulario' }, h('button', { onclick: () => location.reload() }, 'Reintentar'),
    h('button', { class: 'segundo', onclick: () => { sesion.borrar(); location.reload(); } }, 'Poner otra clave')));
});
