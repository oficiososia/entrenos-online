/**
 * LA LOGÍSTICA OFICIAL de una carrera del catálogo (`carreras_catalogo.
 * logistica`, migración 20261128100000): dónde está la salida y la meta, la
 * recogida del dorsal, la feria, la consigna, el cierre de cajones y una nota
 * de transporte. Forma: docs/specs/preparar-carrera/DISENO-chatbot-y-entorno.md §7.2.
 *
 * Puro y sin dependencias (se puede copiar como espejo a Nexo). Lo llaman:
 *   · `catalogo-desde-json.ts`, al leer los ficheros de datos
 *     (`logisticaDesdeJson(v, { conCoordenadas: false })`: las coordenadas de
 *     salida y meta NUNCA vienen del fichero, las pone el geocoding);
 *   · `scripts/importar-catalogo-carreras.ts`, para no pisar las coordenadas
 *     ya puestas (`conservarCoordenadas`) y para ponerlas (`--coordenadas`);
 *   · `scripts/importar-entorno-carreras.ts`, para medir desde la salida
 *     (`puntoDeSalida`);
 *   · quien lea la columna de la base (informe, chat): `logisticaDesdeJson(v)`
 *     valida lo que haya y devuelve solo lo bien formado.
 *
 * Regla: lo mal formado se DESCARTA (una hora «10h», una fecha imposible, una
 * URL que no es https) y se dice en `descartes`; nunca se arregla ni se adivina.
 */

import { fmtEntre } from "./rango";

/**
 * UN ENLACE DEL CATÁLOGO que se puede guardar y pintar: https con anfitrión,
 * sin espacios y como mucho `tope` caracteres; si no, `null`. La MISMA regla
 * que el CHECK `carreras_catalogo_enlaces_https` (20261128180000) sobre
 * `fuentes`, `cortes.url` y `logistica.*.url`. Un sitio: lo usan esta
 * logística y el importador del catálogo (`catalogo-desde-json.ts`).
 */
export function enlaceSeguro(v: unknown, tope = 500): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return s.length <= tope && /^https:\/\/[A-Za-z0-9]\S*$/.test(s) ? s : null;
}

export interface PuntoDeLaCarrera {
  /** Tal y como lo dice la organización («Avenida de María Luisa»). */
  lugar: string | null;
  /** Las pone `--coordenadas` (Nominatim, a menos de 15 km de la sede). */
  lat: number | null;
  lon: number | null;
}

export interface DiaDeDorsal {
  /** YYYY-MM-DD. */
  fecha: string;
  /** HH:MM, hora local. */
  desde: string | null;
  hasta: string | null;
}

/**
 * El horario de un día de recogida tal como se pinta y se le da al chat:
 * «10:00–20:00», «hasta 09:00» (Santa Pola publica así el 24 de enero),
 * «desde 10:00» o, sin ninguna hora, «sin horario publicado».
 */
export function horarioDelDia(d: Pick<DiaDeDorsal, "desde" | "hasta">): string {
  if (d.desde && d.hasta) return fmtEntre(d.desde, d.hasta);
  if (d.hasta) return `hasta ${d.hasta}`;
  if (d.desde) return `desde ${d.desde}`;
  return "sin horario publicado";
}

export interface Logistica {
  salida?: PuntoDeLaCarrera;
  meta?: PuntoDeLaCarrera;
  dorsal?: { lugar: string | null; direccion: string | null; dias: DiaDeDorsal[]; url: string | null };
  feria?: { nombre: string | null; lugar: string | null; url: string | null };
  consigna?: { lugar: string | null; cierre: string | null; url: string | null };
  cajones?: { cierre: string | null; url: string | null };
  transporte?: { nota: string | null; url: string | null };
}

export const BLOQUES_DE_LOGISTICA = ["salida", "meta", "dorsal", "feria", "consigna", "cajones", "transporte"] as const;
export type BloqueDeLogistica = (typeof BLOQUES_DE_LOGISTICA)[number];

type Crudo = Record<string, unknown>;
const obj = (v: unknown): Crudo | null => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Crudo) : null);

export interface LogisticaLeida {
  /** null = no hay nada bien formado. */
  logistica: Logistica | null;
  /** «logistica.dorsal.dias[1].desde: «10h» no es HH:MM». */
  descartes: string[];
}

/** Lee y valida `logistica` (del fichero o de la base). */
export function logisticaDesdeJson(v: unknown, { conCoordenadas = true }: { conCoordenadas?: boolean } = {}): LogisticaLeida {
  const descartes: string[] = [];
  if (v === null || v === undefined) return { logistica: null, descartes };
  const raiz = obj(v);
  if (!raiz) return { logistica: null, descartes: ["logistica: no es un objeto"] };

  const ruta = (b: string, c: string) => `logistica.${b}.${c}`;
  const texto = (o: Crudo, b: string, c: string, max: number): string | null => {
    const x = o[c];
    if (x === null || x === undefined) return null;
    if (typeof x === "string" && x.trim() !== "" && x.trim().length <= max) return x.replace(/\s+/g, " ").trim();
    descartes.push(`${ruta(b, c)}: no es un texto de 1 a ${max} caracteres`);
    return null;
  };
  const hora = (o: Crudo, b: string, c: string): string | null => {
    const x = o[c];
    if (x === null || x === undefined) return null;
    if (typeof x === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(x.trim())) return x.trim();
    descartes.push(`${ruta(b, c)}: «${String(x)}» no es HH:MM`);
    return null;
  };
  const enlace = (o: Crudo, b: string): string | null => {
    const x = o.url;
    if (x === null || x === undefined) return null;
    const url = enlaceSeguro(x);
    if (url) return url;
    descartes.push(`${ruta(b, "url")}: «${String(x)}» no es una URL https`);
    return null;
  };
  const coordenada = (o: Crudo, b: string, c: "lat" | "lon"): number | null => {
    const x = o[c];
    if (x === null || x === undefined) return null;
    if (!conCoordenadas) {
      descartes.push(`${ruta(b, c)}: las coordenadas no vienen del fichero (las pone --coordenadas)`);
      return null;
    }
    const tope = c === "lat" ? 90 : 180;
    if (typeof x === "number" && Number.isFinite(x) && Math.abs(x) <= tope) return x;
    descartes.push(`${ruta(b, c)}: «${String(x)}» no es una coordenada`);
    return null;
  };

  const l: Logistica = {};
  const bloque = (b: BloqueDeLogistica): Crudo | null => {
    const x = raiz[b];
    if (x === null || x === undefined) return null;
    const o = obj(x);
    if (!o) descartes.push(`logistica.${b}: no es un objeto`);
    return o;
  };
  const algo = (o: object) => Object.values(o).some((x) => x !== null && !(Array.isArray(x) && x.length === 0));

  for (const b of ["salida", "meta"] as const) {
    const o = bloque(b);
    if (!o) continue;
    const p: PuntoDeLaCarrera = { lugar: texto(o, b, "lugar", 200), lat: coordenada(o, b, "lat"), lon: coordenada(o, b, "lon") };
    if (p.lat === null || p.lon === null) {
      p.lat = null;
      p.lon = null;
    }
    if (algo(p)) l[b] = p;
  }

  const d = bloque("dorsal");
  if (d) {
    const dias: DiaDeDorsal[] = [];
    if (Array.isArray(d.dias)) {
      d.dias.forEach((x, i) => {
        const o = obj(x);
        const f = o?.fecha;
        if (!o || !esFecha(f)) {
          descartes.push(`logistica.dorsal.dias[${i}]: sin fecha YYYY-MM-DD válida`);
          return;
        }
        dias.push({ fecha: f, desde: hora(o, `dorsal.dias[${i}]`, "desde"), hasta: hora(o, `dorsal.dias[${i}]`, "hasta") });
      });
    } else if (d.dias !== null && d.dias !== undefined) descartes.push("logistica.dorsal.dias: no es una lista");
    const dorsal = { lugar: texto(d, "dorsal", "lugar", 200), direccion: texto(d, "dorsal", "direccion", 300), dias, url: enlace(d, "dorsal") };
    if (algo(dorsal)) l.dorsal = dorsal;
  }

  const f = bloque("feria");
  if (f) {
    const feria = { nombre: texto(f, "feria", "nombre", 200), lugar: texto(f, "feria", "lugar", 200), url: enlace(f, "feria") };
    if (algo(feria)) l.feria = feria;
  }
  const c = bloque("consigna");
  if (c) {
    const consigna = { lugar: texto(c, "consigna", "lugar", 200), cierre: hora(c, "consigna", "cierre"), url: enlace(c, "consigna") };
    if (algo(consigna)) l.consigna = consigna;
  }
  const k = bloque("cajones");
  if (k) {
    const cajones = { cierre: hora(k, "cajones", "cierre"), url: enlace(k, "cajones") };
    if (algo(cajones)) l.cajones = cajones;
  }
  const t = bloque("transporte");
  if (t) {
    const transporte = { nota: texto(t, "transporte", "nota", 300), url: enlace(t, "transporte") };
    if (algo(transporte)) l.transporte = transporte;
  }

  for (const clave of Object.keys(raiz)) {
    if (!(BLOQUES_DE_LOGISTICA as readonly string[]).includes(clave)) descartes.push(`logistica.${clave}: bloque desconocido`);
  }
  return { logistica: Object.keys(l).length > 0 ? l : null, descartes };
}

/** YYYY-MM-DD y un día que existe (no el 30 de febrero). */
function esFecha(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** Las URL de cada bloque, para `fuentes` («logistica.dorsal» → URL). */
export function fuentesDeLogistica(l: Logistica | null): Record<string, string> {
  const fuera: Record<string, string> = {};
  if (!l) return fuera;
  for (const b of BLOQUES_DE_LOGISTICA) {
    const u = (l[b] as { url?: string | null } | undefined)?.url;
    if (u) fuera[`logistica.${b}`] = u;
  }
  return fuera;
}

const mismoLugar = (a: string | null, b: string | null) =>
  !!a && !!b && a.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim() === b.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/**
 * La logística del fichero con las coordenadas que YA tiene la base: el
 * fichero nunca trae `lat/lon` de salida y meta, y reimportarlo no puede
 * borrar las que puso `--coordenadas`. Solo se conservan si el `lugar` es el
 * mismo; si cambió, se quedan en null y `--coordenadas` las vuelve a buscar.
 */
export function conservarCoordenadas(delFichero: Logistica | null, deLaBase: unknown): Logistica | null {
  if (!delFichero) return null;
  const base = logisticaDesdeJson(deLaBase).logistica;
  const fuera: Logistica = { ...delFichero };
  for (const b of ["salida", "meta"] as const) {
    const nuevo = delFichero[b];
    const viejo = base?.[b];
    if (nuevo && viejo && viejo.lat !== null && viejo.lon !== null && mismoLugar(nuevo.lugar, viejo.lugar)) {
      fuera[b] = { ...nuevo, lat: viejo.lat, lon: viejo.lon };
    }
  }
  return fuera;
}

/** Desde dónde medir el entorno: la salida si tiene coordenadas; si no, null (= la sede). */
export function puntoDeSalida(logistica: unknown): { lat: number; lon: number } | null {
  const s = logisticaDesdeJson(logistica).logistica?.salida;
  return s && s.lat !== null && s.lon !== null ? { lat: s.lat, lon: s.lon } : null;
}
