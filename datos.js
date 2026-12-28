// Los datos y las fotos viven en un repositorio privado; esta web es pública y no contiene nada vuestro.
const API = 'https://api.github.com/repos/KaiperCansat/casa-datos/contents/';

let sha = null;
export let estado = null;

export const sesion = {
  get clave() { return localStorage.getItem('casa-clave'); },
  get rol() { return localStorage.getItem('casa-rol'); },
  guardar(clave, rol) { localStorage.setItem('casa-clave', clave); localStorage.setItem('casa-rol', rol); },
  borrar() { localStorage.removeItem('casa-clave'); localStorage.removeItem('casa-rol'); },
};

async function pedir(ruta, opciones = {}, accept = 'application/vnd.github+json') {
  let r;
  try {
    r = await fetch(API + ruta, {
      ...opciones, cache: 'no-store',
      headers: { Authorization: `Bearer ${sesion.clave}`, Accept: accept },
    });
  } catch {
    throw new Error('No hay conexión. Comprueba internet y vuelve a intentarlo.');
  }
  if (r.ok) return r;
  const textos = {
    401: 'La clave no es válida o ha caducado. Crea una nueva y vuelve a conectar este móvil.',
    403: 'La clave no tiene permiso para guardar, o se han hecho demasiadas peticiones. Revisa que sea de lectura y escritura.',
    404: 'La clave no tiene acceso a los datos de casa. Revisa que incluya el repositorio casa-datos.',
  };
  throw Object.assign(new Error(textos[r.status] ?? `GitHub no ha podido guardar o leer los datos (error ${r.status}).`), { status: r.status });
}

const aBase64 = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
};

export async function cargar() {
  const j = await (await pedir('estado.json')).json();
  const nuevo = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(j.content.replace(/\s/g, '')), (c) => c.charCodeAt(0))));
  const cambia = sha !== j.sha;
  estado = nuevo;
  sha = j.sha;
  return cambia;
}

// shortcut: un solo JSON con todo el historial, separar por año si se acerca a 1 MB
export async function cambiar(fn) {
  for (let intento = 0; ; intento++) {
    const copia = structuredClone(estado);
    fn(copia);
    try {
      const r = await pedir('estado.json', {
        method: 'PUT',
        body: JSON.stringify({ message: 'Actualizar tareas', sha, content: aBase64(new TextEncoder().encode(JSON.stringify(copia, null, 1))) }),
      });
      sha = (await r.json()).content.sha;
      estado = copia;
      return;
    } catch (e) {
      // 409: el otro móvil guardó antes. Se relee y se repite el cambio encima.
      if (e.status !== 409 || intento === 3) throw e;
      await cargar();
    }
  }
}

export async function subirFoto(archivo, dia) {
  let img;
  try { img = await createImageBitmap(archivo); } catch { throw new Error('No se puede leer esa foto. Haz otra.'); }
  const k = Math.min(1, 1280 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k);
  c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  // Pasar por canvas también borra la ubicación GPS de la foto.
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.75));
  const ruta = `fotos/${dia}/${crypto.randomUUID()}.jpg`;
  await pedir(ruta, {
    method: 'PUT',
    body: JSON.stringify({ message: 'Añadir foto', content: aBase64(new Uint8Array(await blob.arrayBuffer())) }),
  });
  fotos.set(ruta, Promise.resolve(URL.createObjectURL(blob)));
  return ruta;
}

const fotos = new Map();
export function verFoto(ruta) {
  if (!fotos.has(ruta)) {
    const p = pedir(ruta, {}, 'application/vnd.github.raw+json').then((r) => r.blob())
      .then((b) => URL.createObjectURL(new Blob([b], { type: 'image/jpeg' })));
    p.catch(() => fotos.delete(ruta));
    fotos.set(ruta, p);
  }
  return fotos.get(ruta);
}
