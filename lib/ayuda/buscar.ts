/**
 * buscar.ts — Lo puro del panel «¿Qué quieres hacer?»: qué tareas casan con la
 * pantalla en la que está el entrenador (salen primero), el buscador (sin
 * acentos ni mayúsculas) y el agrupado por sección. Lo llama
 * `components/ayuda/panel-de-ayuda.tsx`.
 */

import { SECCIONES_DE_AYUDA, type SeccionDeAyuda, type TareaDeAyuda } from "@/lib/ayuda/tipos";

/** Sin acentos, en minúsculas y con los espacios juntos. */
export function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * ¿La ruta casa con el patrón? `[x]` vale por un segmento cualquiera; la
 * consulta (`?…`) y la barra final no cuentan.
 */
export function casaConPantalla(patron: string, ruta: string): boolean {
  const partes = (s: string) => s.split(/[?#]/)[0]!.split("/").filter(Boolean);
  const p = partes(patron);
  const r = partes(ruta);
  if (p.length !== r.length) return false;
  return p.every((seg, i) => (/^\[.+\]$/.test(seg) ? true : seg === r[i]));
}

export function esDeEstaPantalla(tarea: TareaDeAyuda, ruta: string): boolean {
  return (tarea.pantallas ?? [tarea.empieza]).some((p) => casaConPantalla(p, ruta));
}

/** ¿Casa con lo buscado? Cada palabra buscada tiene que salir en algún sitio. */
export function casaConBusqueda(tarea: TareaDeAyuda, busqueda: string): boolean {
  const q = normalizar(busqueda);
  if (!q) return true;
  const texto = normalizar(
    [tarea.titulo, ...(tarea.palabras ?? []), ...tarea.pasos.map((p) => p.frase)].join(" "),
  );
  return q.split(" ").every((w) => texto.includes(w));
}

export interface GrupoDeTareas {
  clave: "aqui" | SeccionDeAyuda;
  titulo: string;
  tareas: TareaDeAyuda[];
}

/**
 * Los grupos del panel: «En esta pantalla» primero (si hay alguna), y luego
 * cada sección con lo que queda, en el orden de `SECCIONES_DE_AYUDA`. Una
 * tarea sale UNA vez. Las secciones vacías no salen.
 */
export function agruparTareas(tareas: readonly TareaDeAyuda[], ruta: string, busqueda = ""): GrupoDeTareas[] {
  const visibles = tareas.filter((t) => casaConBusqueda(t, busqueda));
  const aqui = visibles.filter((t) => esDeEstaPantalla(t, ruta));
  const resto = visibles.filter((t) => !aqui.includes(t));
  const grupos: GrupoDeTareas[] = [];
  if (aqui.length > 0) grupos.push({ clave: "aqui", titulo: "En esta pantalla", tareas: aqui });
  for (const s of SECCIONES_DE_AYUDA) {
    const deLaSeccion = resto.filter((t) => t.seccion === s.clave);
    if (deLaSeccion.length > 0) grupos.push({ clave: s.clave, titulo: s.titulo, tareas: deLaSeccion });
  }
  return grupos;
}
