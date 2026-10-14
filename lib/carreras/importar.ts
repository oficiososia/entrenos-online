/**
 * importar.ts — Lee una LISTA de carreras pegada por el entrenador (el JSON
 * del calendario de su grupo, como `docs/calendarios/2027-adarraga.json`, o
 * un CSV de una hoja de cálculo) y la convierte en carreras validadas, con
 * los errores de cada fila a la vista. Puro: no escribe nada; la escritura es
 * `importarCarreras` (carreras-escritura.ts) y la vista previa la pinta el
 * diálogo de importar del calendario.
 *
 * FORMATOS
 *   · JSON: una lista de carreras, o `{ "grupo": [...], "subgrupos": [...] }`
 *     (las claves que empiezan por `_` son comentarios; `_fuente` se usa como
 *     fuente de todas si traen un dominio o URL). Cada carrera:
 *       { "nombre", "fecha", "fin", "lugar", "prioridad", "deporte",
 *         "distancia", "por_equipos", "categorias", "enlace", "fuente",
 *         "notas", "afinamiento", "transicion" }
 *     `deporte` y `distancia` admiten las palabras del calendario
 *     («duatlon», «olimpico», «supersprint»: carrera.ts las traduce).
 *   · CSV (separado por «;», «,» o tabulador) con cabecera de esos mismos
 *     nombres; `categorias` separadas por «|»; `por_equipos` sí/no.
 * El bloque («grupo» o «subgrupo») viaja con cada carrera: al importar, el
 * entrenador elige a qué grupo apunta las del bloque «grupo».
 */

import { deporteDeTexto, distanciaDeTexto, enlaceDeTexto, validarCarrera, type DatosDeCarrera } from "./carrera";

export type Bloque = "grupo" | "subgrupo";

export interface CarreraLeida {
  /** 1-based, en el orden del texto. */
  fila: number;
  bloque: Bloque | null;
  prioridad: "A" | "B" | "C";
  /** null si la fila no es válida (ver `error`). */
  datos: DatosDeCarrera | null;
  error: string | null;
  /** Lo que se interpretó y conviene enseñar («supersprint → sprint»). */
  notas: string[];
  /** Nombre y fecha tal cual (para pintar la fila aunque sea inválida). */
  nombre: string;
  fecha: string;
}

export interface ListaLeida {
  formato: "json" | "csv" | "vacio";
  carreras: CarreraLeida[];
  /** Errores del texto entero (JSON roto, cabecera sin «nombre»…). */
  errores: string[];
}

const CAMPOS = new Set([
  "nombre", "fecha", "fin", "lugar", "prioridad", "deporte", "distancia", "por_equipos",
  "categorias", "enlace", "fuente", "notas", "afinamiento", "transicion",
]);

function sinTildes(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

function siNo(v: unknown): boolean {
  if (typeof v === "boolean") return v;
  const s = sinTildes(String(v ?? ""));
  return s === "si" || s === "true" || s === "1" || s === "x" || s === "yes";
}

/** Una entrada cruda (objeto con las claves de arriba) → carrera leída. */
function leerEntrada(o: Record<string, unknown>, fila: number, bloque: Bloque | null, fuenteGeneral: string | null): CarreraLeida {
  const notas: string[] = [];
  const desconocidas = Object.keys(o).filter((k) => !CAMPOS.has(k) && !k.startsWith("_"));
  const str = (k: string) => (o[k] == null ? null : String(o[k]).trim() || null);

  const prioridadCruda = (str("prioridad") ?? "A").toUpperCase();
  const prioridad = prioridadCruda === "A" || prioridadCruda === "B" || prioridadCruda === "C" ? prioridadCruda : null;

  const deporteCrudo = str("deporte");
  const deporte = deporteDeTexto(deporteCrudo);
  const distanciaCruda = str("distancia");
  const dist = distanciaDeTexto(distanciaCruda);
  if (dist?.oficial) notas.push(`${distanciaCruda} → ${dist.distancia} para el motor`);

  const enlaceCrudo = str("enlace");
  const enlace = enlaceCrudo ? enlaceDeTexto(enlaceCrudo) : null;
  const fuente = str("fuente") ?? fuenteGeneral;

  const v = validarCarrera({
    nombre: str("nombre"),
    fecha: str("fecha"),
    fecha_fin: str("fin"),
    lugar: str("lugar"),
    deporte,
    distancia: dist?.distancia ?? null,
    distancia_oficial: dist?.oficial ?? null,
    por_equipos: o.por_equipos == null ? false : siNo(o.por_equipos),
    categorias: Array.isArray(o.categorias) ? o.categorias : str("categorias") ?? [],
    enlace,
    fuente,
    notas: str("notas"),
    dias_afinamiento: o.afinamiento ?? null,
    dias_transicion: o.transicion ?? null,
    tipo_transicion: null,
  });

  let error: string | null = null;
  if (desconocidas.length > 0) error = `Campo desconocido: ${desconocidas.map((k) => `«${k}»`).join(", ")}.`;
  else if (!prioridad) error = `Prioridad «${prioridadCruda}» no válida (A, B o C).`;
  else if (deporteCrudo && !deporte) error = `Deporte «${deporteCrudo}» no reconocido.`;
  else if (distanciaCruda && !dist) error = `Distancia «${distanciaCruda}» no reconocida.`;
  else if (enlaceCrudo && !enlace) error = `El enlace «${enlaceCrudo}» no parece una dirección web.`;
  else if (!v.ok) error = v.error;

  return {
    fila,
    bloque,
    prioridad: prioridad ?? "A",
    datos: error == null && v.ok ? v.datos : null,
    error,
    notas,
    nombre: str("nombre") ?? "",
    fecha: str("fecha") ?? "",
  };
}

function leerJson(texto: string): ListaLeida {
  let crudo: unknown;
  try {
    crudo = JSON.parse(texto);
  } catch (e) {
    return { formato: "json", carreras: [], errores: [`El JSON no se puede leer: ${e instanceof Error ? e.message : String(e)}`] };
  }
  const bloques: Array<{ bloque: Bloque | null; lista: unknown[] }> = [];
  let fuenteGeneral: string | null = null;
  const errores: string[] = [];
  if (Array.isArray(crudo)) bloques.push({ bloque: null, lista: crudo });
  else if (crudo && typeof crudo === "object") {
    const o = crudo as Record<string, unknown>;
    for (const k of Object.keys(o)) {
      if (k.startsWith("_") || k === "grupo" || k === "subgrupos") continue;
      errores.push(`Clave desconocida «${k}» (se esperan «grupo» y «subgrupos»).`);
    }
    if (typeof o._fuente === "string") fuenteGeneral = enlaceDeTexto(o._fuente) ?? o._fuente.slice(0, 500);
    if (o.grupo != null) {
      if (Array.isArray(o.grupo)) bloques.push({ bloque: "grupo", lista: o.grupo });
      else errores.push("«grupo» tiene que ser una lista.");
    }
    if (o.subgrupos != null) {
      if (Array.isArray(o.subgrupos)) bloques.push({ bloque: "subgrupo", lista: o.subgrupos });
      else errores.push("«subgrupos» tiene que ser una lista.");
    }
    if (bloques.length === 0 && errores.length === 0) errores.push("No hay ninguna lista de carreras («grupo» o «subgrupos»).");
  } else {
    errores.push("Se espera una lista de carreras o un objeto { grupo, subgrupos }.");
  }
  const carreras: CarreraLeida[] = [];
  let fila = 0;
  for (const b of bloques) {
    for (const x of b.lista) {
      fila++;
      if (!x || typeof x !== "object" || Array.isArray(x)) {
        carreras.push({ fila, bloque: b.bloque, prioridad: "A", datos: null, error: "No es una carrera (se espera un objeto).", notas: [], nombre: "", fecha: "" });
        continue;
      }
      carreras.push(leerEntrada(x as Record<string, unknown>, fila, b.bloque, fuenteGeneral));
    }
  }
  return { formato: "json", carreras: marcarRepetidas(carreras), errores };
}

/** Parte una línea CSV respetando comillas dobles. */
function partirLinea(linea: string, sep: string): string[] {
  const out: string[] = [];
  let actual = "";
  let entre = false;
  for (let i = 0; i < linea.length; i++) {
    const ch = linea[i];
    if (ch === '"') {
      if (entre && linea[i + 1] === '"') {
        actual += '"';
        i++;
      } else entre = !entre;
    } else if (ch === sep && !entre) {
      out.push(actual);
      actual = "";
    } else actual += ch;
  }
  out.push(actual);
  return out.map((c) => c.trim());
}

function leerCsv(texto: string): ListaLeida {
  const lineas = texto.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lineas.length === 0) return { formato: "csv", carreras: [], errores: [] };
  const cab = lineas[0];
  const sep = cab.includes("\t") ? "\t" : cab.includes(";") ? ";" : ",";
  const columnas = partirLinea(cab, sep).map((c) => sinTildes(c).replace(/\s+/g, "_"));
  if (!columnas.includes("nombre") || !columnas.includes("fecha")) {
    return { formato: "csv", carreras: [], errores: ["La primera línea tiene que ser la cabecera, con al menos «nombre» y «fecha»."] };
  }
  const carreras: CarreraLeida[] = [];
  lineas.slice(1).forEach((l, i) => {
    const celdas = partirLinea(l, sep);
    const o: Record<string, unknown> = {};
    columnas.forEach((c, j) => {
      const v = celdas[j] ?? "";
      if (v === "") return;
      if (c === "bloque") return; // se lee abajo
      o[c] = c === "categorias" ? v.split("|").map((x) => x.trim()) : v;
    });
    const bloqueCrudo = sinTildes(celdas[columnas.indexOf("bloque")] ?? "");
    const bloque: Bloque | null = bloqueCrudo === "grupo" ? "grupo" : bloqueCrudo.startsWith("subgrupo") ? "subgrupo" : null;
    carreras.push(leerEntrada(o, i + 1, bloque, null));
  });
  return { formato: "csv", carreras: marcarRepetidas(carreras), errores: [] };
}

function marcarRepetidas(carreras: CarreraLeida[]): CarreraLeida[] {
  const vistas = new Set<string>();
  for (const c of carreras) {
    if (!c.datos) continue;
    const k = `${c.datos.nombre.toLocaleLowerCase("es")}|${c.datos.fecha}`;
    if (vistas.has(k)) {
      c.error = "Repetida en la lista (mismo nombre y fecha).";
      c.datos = null;
    }
    vistas.add(k);
  }
  return carreras;
}

/** Lee lo pegado: JSON si empieza por «[» o «{», CSV si no. PURA. */
export function leerListaDeCarreras(texto: string): ListaLeida {
  const t = texto.trim();
  if (t.length === 0) return { formato: "vacio", carreras: [], errores: [] };
  return t.startsWith("[") || t.startsWith("{") ? leerJson(t) : leerCsv(t);
}

/** Clave para «ya está en el calendario»: mismo nombre (sin mayúsculas) y misma fecha. */
export function claveDeCarrera(nombre: string, fecha: string): string {
  return `${nombre.trim().toLocaleLowerCase("es")}|${fecha}`;
}
