/**
 * Resuelve un nombre, alias o código de metodología al `MethodologyCode` canónico, o a null si no lo reconoce.
 * Es puro (sin I/O) y evita que el filtro del RAG degrade en silencio a conocimiento agnóstico.
 * Lo llama lib/knowledge/search.ts.
 */
import { METHODOLOGY_CODES, type MethodologyCode } from "./queries";

/**
 * Resuelve cualquier string de metodología (nombre en español que escribe un
 * coach, código canónico con distinta mayúscula/espacios, o un alias/abreviado
 * conocido) al `MethodologyCode` canónico — FUENTE ÚNICA: `METHODOLOGY_CODES`
 * en este mismo módulo (queries.ts). No dupliques esa lista en otro sitio.
 *
 * POR QUÉ EXISTE (bug diagnosticado): el RAG (`match_knowledge_chunks`, ver
 * lib/knowledge/search.ts) filtra `methodology_code` por IGUALDAD ESTRICTA
 * contra la BD. Si un coach escribe "polarizada" en vez del código real
 * `polarized_80_20`, ese filtro no encuentra ningún chunk específico de esa
 * metodología y la búsqueda degrada EN SILENCIO a solo conocimiento agnóstico
 * (methodology_code IS NULL): la metodología deja de influir en la generación
 * y nadie se entera. Resolver SIEMPRE el string a su código canónico ANTES de
 * filtrar (frontera única: searchKnowledge) evita esa degradación silenciosa.
 *
 * Es una función PURA (sin I/O, sin "server-only"): no toca BD ni red, así que
 * puede llamarse desde cualquier capa (RAG, tools, prompts, scripts de eval)
 * sin restricciones ni mocks.
 *
 * @param input Código o nombre de metodología tal como llega (puede venir del
 *   coach en español, de un LLM, o ya ser el código canónico). `null`,
 *   `undefined` o cadena vacía/solo-espacios → sin metodología (agnóstico).
 * @returns El `MethodologyCode` canónico, o `null` si no se reconoce nada
 *   (código desconocido o alias no mapeado) — NUNCA inventa un código.
 */
export function resolveMethodologyCode(
  input: string | null | undefined,
): MethodologyCode | null {
  if (!input) return null;

  const normalized = normalize(input);
  if (!normalized) return null;

  if (isMethodologyCode(normalized)) return normalized;

  return ALIASES[normalized] ?? null;
}

// ---------------------------------------------------------------------------
// Passthrough: ¿ya es uno de los códigos canónicos?
// ---------------------------------------------------------------------------

const CANONICAL_CODES: ReadonlySet<string> = new Set(METHODOLOGY_CODES);

function isMethodologyCode(value: string): value is MethodologyCode {
  return CANONICAL_CODES.has(value);
}

// ---------------------------------------------------------------------------
// Normalización: case-insensitive y sin tildes, para comparar tanto contra
// los códigos canónicos como contra la tabla de alias.
// ---------------------------------------------------------------------------

/** Punto de código inicial/final del bloque Unicode "Combining Diacritical
 *  Marks" (0x0300..0x036F) — es el rango que deja `String.normalize("NFD")`
 *  tras separar una letra de su tilde (p.ej. "á" → "a" + marca 0x0301).
 *  Se comparan como números (no como escape `\u` en un regex) para que el
 *  código fuente no dependa de caracteres no-ASCII difíciles de verificar. */
const COMBINING_MARK_MIN = 0x0300;
const COMBINING_MARK_MAX = 0x036f;

/**
 * Minúsculas, sin diacríticos (NFD + strip de marcas combinantes), recorta
 * espacios y colapsa espacios internos repetidos. NO toca guiones/barras/
 * guiones bajos: los códigos canónicos usan "_" y los alias de abajo ya están
 * escritos con la puntuación exacta que deben machear.
 */
function normalize(input: string): string {
  const decomposed = input.normalize("NFD");
  let stripped = "";
  for (const ch of decomposed) {
    const code = ch.codePointAt(0) ?? 0;
    if (code >= COMBINING_MARK_MIN && code <= COMBINING_MARK_MAX) continue;
    stripped += ch;
  }
  return stripped.toLowerCase().trim().replace(/\s+/g, " ");
}

// ---------------------------------------------------------------------------
// Alias → código canónico. Claves YA normalizadas (ver `normalize` arriba)
// para que la resolución sea una comparación directa por objeto.
// ---------------------------------------------------------------------------

/**
 * Fuente de los alias: nombres en español (o abreviados) que un coach escribe
 * en la superficie de biblioteca/natación al referirse a una metodología (el
 * diagnóstico original del bug). Se listan también los alias que coinciden
 * literalmente con el código (p.ej. "friel", "cejuela") por completitud del
 * mapeo — el passthrough de arriba ya los cubriría, pero así el mapeo
 * documenta las 9 metodologías de METHODOLOGY_CODES sin ambigüedad.
 */
const ALIASES: Readonly<Record<string, MethodologyCode>> = {
  // polarized_80_20
  polarizado: "polarized_80_20",
  polarizada: "polarized_80_20",
  "polarizado 80/20": "polarized_80_20",
  "80-20": "polarized_80_20",
  "80/20": "polarized_80_20",

  // pyramidal
  piramidal: "pyramidal",

  // threshold_sweet_spot
  umbral: "threshold_sweet_spot",
  "sweet spot": "threshold_sweet_spot",
  sweetspot: "threshold_sweet_spot",

  // friel (== código; explícito por completitud del mapeo)
  friel: "friel",

  // block_issurin
  bloques: "block_issurin",
  issurin: "block_issurin",
  "por bloques": "block_issurin",

  // linear_matveyev
  lineal: "linear_matveyev",
  matveyev: "linear_matveyev",
  clasica: "linear_matveyev", // "clásica" ya sin tilde tras normalize()

  // cejuela (== código; explícito por completitud del mapeo)
  cejuela: "cejuela",

  // daniels_vdot
  daniels: "daniels_vdot",
  vdot: "daniels_vdot",

  // pfitzinger
  pfitzinger: "pfitzinger",
  pfitz: "pfitzinger",
};
