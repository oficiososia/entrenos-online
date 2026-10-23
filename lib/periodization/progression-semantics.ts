/**
 * progression-semantics.ts — El CONTRATO de `workout_blocks.progression_semantics`
 * (jsonb), leído con desconfianza.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * QUÉ ES ESTE CAMPO
 * ─────────────────────────────────────────────────────────────────────────────
 * Cada celda del catálogo (disciplina × zona × objetivo × nivel) tiene ~10
 * entrenos que SON UNA PROGRESIÓN, y el coach dictó que esa progresión se lee en
 * DOS EJES, no en uno:
 *
 *   · `direccion`    'hacia_continuo' (una RAMPA: se funden las piezas, encoge
 *                    el descanso, remata en el seguido) o 'rotacion' (se ROTAN
 *                    FORMAS del repertorio a volumen fijo; la dureza sube y baja
 *                    ADREDE y eso NO es un dato roto).
 *   · `volumen_zona` 'constante' (el volumen en zona es invariante duro) o
 *                    'creciente' (el eje que se mueve son las repeticiones:
 *                    primero suma reps, luego crece la pieza).
 *
 * Sembrado el 2026-08-05 en las 322 celdas con ≥8 peldaños (265 rampas / 57
 * rotaciones; 249 constantes / 73 crecientes), todas con `origen='agente'` — el
 * lápiz rojo del coach corrige encima.
 *
 * Contrato completo y de dónde sale cada campo:
 * `docs/specs/autoria-directa-entrenador/semantica-progresiones-piloto.md` §1.
 * Reparto real y cola de revisión: `semantica-catalogo-completo.md`.
 * Quién lo consume en el motor: `esCeldaDeRotacion` (siguiente-peldano.ts),
 * que decide si la celda rota formas en vez de subir volumen.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * POR QUÉ ESTE MÓDULO EXISTE (y no un `as ProgressionSemantics`)
 * ─────────────────────────────────────────────────────────────────────────────
 * Es un jsonb: PostgREST lo entrega como `unknown` y NADIE garantiza su forma.
 * Hay 462 bloques y solo 322 tienen el campo; los otros 140 traen `null`. Y el
 * día que el coach edite el popover, o que una migración suba a `v: 2`, la forma
 * puede cambiar bajo los pies del motor.
 *
 * La regla de este parser es una sola y se aplica a rajatabla: **ante la duda,
 * `null`**. Un `null` significa "no sé qué progresión es esta celda" y el motor
 * lo traduce a "haz lo de siempre" (la rampa por dureza). Nunca a "es una
 * rampa" ni a "es una rotación" — inventar una semántica es peor que no tenerla,
 * porque cambia el entreno que recibe el atleta sin que nadie lo haya dicho.
 *
 * PURO: sin Supabase, sin LLM, sin fechas.
 */

/** Los dos valores del eje DIRECCIÓN (§1 del contrato). */
export type ProgressionDireccion = "hacia_continuo" | "rotacion";

/**
 * Los dos valores del eje VOLUMEN EN ZONA. El tercer valor `sobre_fijo` que el
 * piloto dejó como pregunta abierta (Q1) NO existe: el coach respondió el
 * 2026-08-04 que esa columna (carrera Z3 · Activar) está sin desarrollar, así que
 * los blocks 10 y 20 van con flag `sin_cerrar` + confianza baja en vez de con un
 * enum nuevo. Si algún día se crea, entra por migración de `v`.
 */
export type ProgressionVolumenZona = "constante" | "creciente";

/** Ordena la cola de revisión del coach: las bajas primero. */
export type ProgressionConfianza = "alta" | "media" | "baja";

/** Autoridad del dato. `coach` es canon y el re-clasificador no lo pisa jamás. */
export type ProgressionOrigen = "agente" | "coach";

/**
 * La señal DETERMINISTA (`corr(variation_index, …)` calculada en Postgres), que
 * es re-computable y sirve de detector de drift. Van DOS correlaciones porque la
 * dureza sola es CIEGA al tipo `creciente`: la familia nado Z6 · progresión da
 * `dureza` 0,11 con `volumen` 0,97 — sin la segunda, esa celda parecería caótica
 * y se etiquetaría rotación (§3.4 del contrato).
 *
 * Es SEÑAL, no veredicto: hay celdas con `volumen` 0,5–0,7 que NO son crecientes
 * (la cola en Z5 del v1 de 142–144). El motor no decide con estos números; los
 * lleva para poder explicarse.
 */
export interface ProgressionLinealidad {
  /** corr(variation_index, hardness). null = varianza cero o sin medir. */
  dureza: number | null;
  /** corr(variation_index, zone_amount). null = volumen EXACTAMENTE constante. */
  volumen: number | null;
  /** Peldaños con `hardness` no nula sobre los que se calculó. */
  medidos: number | null;
}

/** `progression_semantics` v1, ya validado. Ver el §1 del contrato. */
export interface ProgressionSemantics {
  v: number;
  direccion: ProgressionDireccion;
  volumenZona: ProgressionVolumenZona;
  /** Lo que NO cambia a lo largo de la escalera. Restricción dura del generador. */
  esqueleto: string | null;
  /** Lo que SÍ cambia, dicho como lo dice el coach. */
  perilla: string | null;
  linealidad: ProgressionLinealidad | null;
  confianza: ProgressionConfianza;
  origen: ProgressionOrigen;
  /** Vocabulario cerrado (§3 del contrato). Se conserva tal cual para la UI. */
  flags: readonly string[];
  nota: string | null;
}

/**
 * Versión del contrato que este motor sabe leer. Un `v` distinto se rechaza
 * (→ `null` → comportamiento de siempre) en vez de interpretarse a medias: si
 * alguien sube a v2 es porque el significado de algún campo cambió, y adivinar
 * cuál sería exactamente el error que este módulo existe para no cometer.
 */
export const PROGRESSION_SEMANTICS_VERSION = 1;

const DIRECCIONES: readonly string[] = ["hacia_continuo", "rotacion"];
const VOLUMENES: readonly string[] = ["constante", "creciente"];
const CONFIANZAS: readonly string[] = ["alta", "media", "baja"];
const ORIGENES: readonly string[] = ["agente", "coach"];

/** `unknown` → string no vacío, o null. Recorta: el jsonb viene de un textarea. */
function str(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t.length > 0 ? t : null;
}

/** `unknown` → number finito, o null. Acepta el string que PostgREST puede servir. */
function num(v: unknown): number | null {
  if (v == null) return null;
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

/** ¿Es un objeto plano indexable? (excluye null y arrays). */
function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * Lee `workout_blocks.progression_semantics` con desconfianza.
 *
 * Devuelve `null` —"no sé qué progresión es esta celda"— ante CUALQUIERA de:
 *  · el campo es null/ausente (140 de los 462 bloques: los que no llegan a 8
 *    peldaños en la espina, o no tienen contenido);
 *  · no es un objeto (string suelto, array, número);
 *  · `v` no es la versión que este motor sabe leer;
 *  · `direccion` o `volumen_zona` no están o traen un valor fuera del enum.
 *
 * Los campos NARRATIVOS (`esqueleto`, `perilla`, `nota`) y la `linealidad` son
 * opcionales de verdad: su ausencia degrada a null pero NO invalida la
 * semántica — el motor decide con los dos ejes, no con la prosa. `confianza` y
 * `origen` caen a los valores más conservadores si faltan (`baja` → el motor
 * hará lo de siempre; `agente` → nunca se asume canon del coach por descuido).
 *
 * Nunca lanza.
 */
export function parseProgressionSemantics(raw: unknown): ProgressionSemantics | null {
  if (!isRecord(raw)) return null;

  const v = num(raw.v);
  if (v !== PROGRESSION_SEMANTICS_VERSION) return null;

  const direccion = str(raw.direccion);
  if (direccion == null || !DIRECCIONES.includes(direccion)) return null;

  const volumenZona = str(raw.volumen_zona);
  if (volumenZona == null || !VOLUMENES.includes(volumenZona)) return null;

  const confianzaRaw = str(raw.confianza);
  const origenRaw = str(raw.origen);

  let linealidad: ProgressionLinealidad | null = null;
  if (isRecord(raw.linealidad)) {
    linealidad = {
      dureza: num(raw.linealidad.dureza),
      volumen: num(raw.linealidad.volumen),
      medidos: num(raw.linealidad.medidos),
    };
  }

  return {
    v,
    direccion: direccion as ProgressionDireccion,
    volumenZona: volumenZona as ProgressionVolumenZona,
    esqueleto: str(raw.esqueleto),
    perilla: str(raw.perilla),
    linealidad,
    // Sin confianza declarada se asume la MÁS BAJA: el motor solo se aparta de
    // su comportamiento de siempre cuando el dato se sostiene.
    confianza:
      confianzaRaw != null && CONFIANZAS.includes(confianzaRaw)
        ? (confianzaRaw as ProgressionConfianza)
        : "baja",
    origen:
      origenRaw != null && ORIGENES.includes(origenRaw) ? (origenRaw as ProgressionOrigen) : "agente",
    flags: Array.isArray(raw.flags)
      ? raw.flags.filter((f): f is string => typeof f === "string" && f.trim().length > 0)
      : [],
    nota: str(raw.nota),
  };
}
