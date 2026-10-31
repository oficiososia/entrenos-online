/**
 * TÉCNICA DENTRO DE UNA SESIÓN O UN BLOQUE — el mismo cierre que el bloque de
 * técnica (`technique-block.ts`), aplicado a `generate_swim_session` y
 * `generate_swim_block`.
 *
 * El hueco que cierra (18-oct-2026): el bloque de técnica ya solo podía usar
 * ejercicios del repertorio (`technique-drills.ts`, verificado con
 * `matchDrillsInText`), pero los segmentos de técnica de una SESIÓN completa o
 * de un bloque suelto eran texto libre del modelo: «4x50Z2» con nota «técnica
 * variada» o con un ejercicio inventado pasaban tal cual a la card. Y la
 * técnica GUARDADA del atleta o del grupo (`lib/athletes/tecnica-natacion.ts`)
 * no llegaba a la sesión.
 *
 * Qué hace, sin LLM:
 *  1. `techniqueMenuFor` — elige ANTES de llamar al modelo los ejercicios que
 *     se le ofrecen (vía `pickDrills`): dirigidos a las carencias si las hay,
 *     y si no, un menú variado de todo el repertorio. Con memoria
 *     (`avoidIds`) y semilla.
 *  2. `enforceRepertoireDrills` — DESPUÉS del modelo, cada segmento técnico
 *     (role "drill" o mode "tecnica") tiene que nombrar un ejercicio del
 *     repertorio, disponible con el material del coach y —si hay carencias—
 *     que ataque alguna. El que no, se SUSTITUYE por uno válido del menú (no
 *     se reintenta la llamada: en una sesión la técnica es una pieza entre
 *     varias, y sustituir es determinista y gratis). Cada sustitución se
 *     AVISA en warnings: nunca en silencio.
 *
 *  3. `conElNombreDelante` — el segmento que ya nombra un ejercicio válido lo
 *     lleva DELANTE en la nota, con el nombre del repertorio (vuelta 4 del
 *     bucle de swim-pro, 30-oct-2026, S06: «el TEC genérico no nombra el
 *     ejercicio»; la nota del modelo era prosa y el nombre quedaba en medio).
 *
 * Quién lo llama: `generateSwimSession` y `generateSwimBlock`
 * (`lib/ai/swim-generator.ts`). PURO: testeado en `session-drills.test.ts`.
 */

import {
  SWIM_CARENCIAS,
  SWIM_CARENCIA_CODES,
  drillIsAvailable,
  drillAliases,
  drillNote,
  matchDrillsInText,
  normalizeForMatch,
  pickDrills,
  seededRng,
  type SwimCarenciaCode,
  type SwimDrill,
} from "@/lib/ai/swim/technique-drills";
import type { SwimEquipment, SwimStroke } from "@/lib/workouts/structure";

/**
 * La nota de un segmento de técnica válido con el NOMBRE del ejercicio (o de
 * los ejercicios) del repertorio delante: «catch-up — lo que dijo el
 * modelo». Si ya empieza por el nombre o por un sinónimo, el mismo segmento. PURA.
 */
export function conElNombreDelante<T extends DrillClosureSegment>(seg: T, named: readonly SwimDrill[]): T {
  if (named.length === 0) return seg;
  const dicho = (seg.note ?? "").trim();
  // Ya empieza por un nombre suyo (el del repertorio o un sinónimo: su «punto muerto» es el catch-up).
  const n = normalizeForMatch(dicho);
  if (named.some((d) => drillAliases(d).some((al) => al && n.startsWith(al)))) return seg;
  const nombres = [...new Set(named.map((d) => d.name))].join(" + ");
  return { ...seg, note: dicho ? `${nombres} — ${dicho}` : nombres };
}

/** Lo mínimo de un segmento que necesita el cierre (la salida cruda del LLM lo cumple). */
export interface DrillClosureSegment {
  role: string;
  text: string;
  note?: string | null;
  /** `SwimMode`; se tipa como texto porque `SwimSegmentMeta.mode` lo es. */
  mode?: string | null;
  equipment?: SwimEquipment[] | null;
  stroke?: SwimStroke | null;
}

/**
 * ¿Es un segmento de técnica? Mismo criterio que T3 de `verifyTechniqueBlock`,
 * salvo el MAIN: la serie principal nunca es técnica (decisión del
 * entrenador, 18-oct-2026 — ver `keepTechniqueOutOfMain`).
 */
export function isTechniqueSegment(seg: DrillClosureSegment): boolean {
  if (seg.role === "main") return false;
  return seg.role === "drill" || seg.mode === "tecnica";
}

/**
 * LA TÉCNICA NO VA EN EL PRINCIPAL. Decisión del entrenador (18-oct-2026,
 * «muy importante»): la técnica va casi siempre en el CALENTAMIENTO o en el
 * bloque de técnica/pre-serie previo, NUNCA dentro de la serie principal
 * fuerte, porque en la parte fuerte el nadador no la va a hacer. El principal
 * puede llevar material (palas, aletas, tubo) si la forma lo pide, pero no
 * ejercicios.
 *
 * Lo que hace, determinista y avisando:
 *  · un main en `mode:"tecnica"` pasa a `"nado"`;
 *  · una nota del main que nombra un ejercicio de técnica del repertorio se
 *    quita (el material no: «con palas» se queda);
 *  · un segmento de técnica (`role:"drill"`) que el modelo puso DESPUÉS del
 *    principal se mueve justo ANTES de él.
 * Se llama ANTES de construir el main (`applyMainPattern`), para que la nota
 * de la forma no se fusione con un ejercicio.
 */
export function keepTechniqueOutOfMain<T extends DrillClosureSegment>(
  segments: readonly T[],
): { segments: T[]; warnings: string[] } {
  const warnings: string[] = [];
  let out = segments.map((seg) => {
    if (seg.role !== "main") return seg;
    let next = seg;
    if (seg.mode === "tecnica") {
      next = { ...next, mode: "nado" } as T;
      warnings.push("Técnica fuera del principal: la serie principal iba como técnica y pasa a nado (la técnica va en el calentamiento o en el bloque de técnica).");
    }
    // Solo los EJERCICIOS (mode "tecnica"): «palas» o «aletas» en la nota del
    // principal son material, que la serie principal sí puede llevar.
    const named = matchDrillsInText(seg.note).filter((d) => d.mode === "tecnica");
    if (named.length > 0) {
      next = { ...next, note: null } as T;
      warnings.push(
        `Técnica fuera del principal: quito «${named.map((d) => d.name).join(", ")}» de la serie principal (en la parte fuerte no se hace técnica).`,
      );
    }
    return next;
  });

  const mainIdx = out.findIndex((s) => s.role === "main");
  if (mainIdx !== -1) {
    const after = out.slice(mainIdx + 1).filter((s) => s.role === "drill");
    if (after.length > 0) {
      const rest = out.filter((s, i) => !(i > mainIdx && s.role === "drill"));
      const at = rest.findIndex((s) => s.role === "main");
      out = [...rest.slice(0, at), ...after, ...rest.slice(at)];
      warnings.push(
        `Técnica fuera del principal: ${after.length === 1 ? "el bloque de técnica iba" : `${after.length} bloques de técnica iban`} después de la serie principal; lo coloco antes.`,
      );
    }
  }
  return { segments: out, warnings };
}

export interface TechniqueMenuOptions {
  carencias: readonly SwimCarenciaCode[];
  equipmentAvailable?: readonly SwimEquipment[];
  /** Ejercicios usados hace poco (memoria): se evitan mientras haya otros. */
  avoidIds?: readonly string[];
  seed?: number | string;
  count?: number;
}

/**
 * Menú de ejercicios para el prompt. Con carencias, `pickDrills` dirigido; sin
 * ellas, un menú variado de TODAS las carencias en orden rotado por la
 * semilla (no el bloque transversal fijo de `pickDrills([])`: aquí no hay
 * diagnóstico, hay variedad).
 */
export function techniqueMenuFor(opts: TechniqueMenuOptions): SwimDrill[] {
  const count = opts.count ?? (opts.carencias.length > 0 ? 3 : 4);
  let codes: SwimCarenciaCode[] = [...opts.carencias];
  if (codes.length === 0) {
    const rng = opts.seed !== undefined ? seededRng(`menu:${opts.seed}`) : Math.random;
    const start = Math.floor(rng() * SWIM_CARENCIA_CODES.length) % SWIM_CARENCIA_CODES.length;
    codes = [...SWIM_CARENCIA_CODES.slice(start), ...SWIM_CARENCIA_CODES.slice(0, start)];
  }
  return pickDrills(codes, {
    count,
    equipmentAvailable: opts.equipmentAvailable,
    avoidIds: opts.avoidIds,
    seed: opts.seed,
  });
}

/** Sección del prompt con el menú (y las carencias, si las hay). */
export function techniqueMenuPromptSection(
  menu: readonly SwimDrill[],
  carencias: readonly SwimCarenciaCode[],
  origenCarencias?: string | null,
): string {
  if (menu.length === 0) return "";
  const lines = menu.map((d) => {
    const material =
      d.equipment.length > 0 ? ` · material: ${d.equipment.join(", ")}${d.equipmentOptional ? " (opcional)" : ""}` : "";
    return `- ${d.name} (mode: ${d.mode}${material}) — foco: ${d.focus}`;
  });
  const foco =
    carencias.length > 0
      ? `\nCarencias a atacar${origenCarencias ? ` (${origenCarencias})` : ""}: ${carencias
          .map((c) => SWIM_CARENCIAS[c].label)
          .join(", ")}. La técnica de esta sesión va DIRIGIDA a ellas.`
      : "";
  return `\n\n## Técnica — ejercicios del repertorio (usa SOLO estos)${foco}
Colócalos en el CALENTAMIENTO o en el bloque de técnica ANTES de la serie principal — NUNCA dentro de la serie principal (en la parte fuerte no se hace técnica). En cada segmento de técnica (role "drill" o mode "tecnica") escribe en "note" el NOMBRE EXACTO de uno de estos ejercicios y su foco. PROHIBIDO inventar ejercicios o poner "técnica" a secas: el sistema lo VERIFICA y sustituye lo que no esté aquí.
${lines.join("\n")}`;
}

export interface DrillClosureOptions {
  /** El menú que se le ofreció al modelo (`techniqueMenuFor`). */
  offered: readonly SwimDrill[];
  /** Carencias a las que tiene que ir dirigida la técnica (vacío = sin dirigir). */
  carencias: readonly SwimCarenciaCode[];
  equipmentAvailable?: readonly SwimEquipment[];
  avoidIds?: readonly string[];
  seed?: number | string;
}

export interface DrillClosureResult<T> {
  segments: T[];
  /** Ids de los ejercicios del repertorio que lleva la salida (memoria para la siguiente). */
  drillIds: string[];
  warnings: string[];
  /** Cuántos segmentos se han sustituido. */
  replaced: number;
}

/** Ids de los ejercicios del repertorio que nombran los segmentos de técnica (sin repetir, en orden). */
export function drillIdsInSegments(segments: readonly DrillClosureSegment[]): string[] {
  const ids: string[] = [];
  for (const seg of segments) {
    if (!isTechniqueSegment(seg)) continue;
    for (const d of matchDrillsInText(`${seg.note ?? ""} ${seg.text}`)) if (!ids.includes(d.id)) ids.push(d.id);
  }
  return ids;
}

/** Material con el que entra un ejercicio sustituto: el suyo si está disponible. */
function equipmentFor(drill: SwimDrill, available?: readonly SwimEquipment[]): SwimEquipment[] {
  if (drill.equipment.length === 0) return [];
  if (!available || available.length === 0) return [...drill.equipment];
  return drill.equipment.every((e) => available.includes(e)) ? [...drill.equipment] : [];
}

/**
 * El cierre. Ver la cabecera del módulo. Los segmentos que no son de técnica
 * no se tocan; los de técnica válidos tampoco (ni su nota).
 */
export function enforceRepertoireDrills<T extends DrillClosureSegment>(
  segments: readonly T[],
  opts: DrillClosureOptions,
): DrillClosureResult<T> {
  const targeted = new Set(opts.carencias);
  const attacks = (d: SwimDrill) => targeted.size === 0 || d.carencias.some((c) => targeted.has(c));
  const usable = (d: SwimDrill) => drillIsAvailable(d, opts.equipmentAvailable) && attacks(d);

  const used = new Set<string>();
  const warnings: string[] = [];
  let replaced = 0;

  // Primero se anotan los ejercicios VÁLIDOS ya presentes, para que un
  // sustituto no repita uno que la sesión ya trae.
  for (const seg of segments) {
    if (!isTechniqueSegment(seg)) continue;
    const named = matchDrillsInText(`${seg.note ?? ""} ${seg.text}`);
    if (named.length > 0 && named.every(usable)) for (const d of named) used.add(d.id);
  }

  const nextReplacement = (): SwimDrill | null => {
    const fromMenu = opts.offered.find((d) => !used.has(d.id) && usable(d));
    if (fromMenu) return fromMenu;
    const extra = pickDrills(opts.carencias, {
      count: 5,
      equipmentAvailable: opts.equipmentAvailable,
      avoidIds: [...used, ...(opts.avoidIds ?? [])],
      seed: opts.seed,
    }).find((d) => !used.has(d.id) && usable(d));
    if (extra) return extra;
    // Todo usado: se repite uno del menú antes que dejar el segmento sin ejercicio.
    return opts.offered.find(usable) ?? null;
  };

  const labels = opts.carencias.map((c) => SWIM_CARENCIAS[c].label.toLowerCase()).join(", ");
  const out = segments.map((seg) => {
    if (!isTechniqueSegment(seg)) return seg;
    const named = matchDrillsInText(`${seg.note ?? ""} ${seg.text}`);
    if (named.length > 0 && named.every(usable)) return conElNombreDelante(seg, named);

    const sub = nextReplacement();
    if (!sub) return seg; // sin repertorio posible (no debería pasar): se deja y lo cuenta el aviso de abajo
    used.add(sub.id);
    replaced += 1;
    const dicho = (seg.note ?? "").trim();
    let porque: string;
    if (named.length === 0) {
      porque = dicho ? `«${dicho}» no es un ejercicio del repertorio` : "un segmento de técnica sin ejercicio nombrado";
    } else if (!named.every((d) => drillIsAvailable(d, opts.equipmentAvailable))) {
      porque = `«${named.map((d) => d.name).join(", ")}» necesita material que no hay`;
    } else {
      porque = `«${named.map((d) => d.name).join(", ")}» no ataca ${labels}`;
    }
    warnings.push(`Técnica: ${porque}; lo sustituyo por «${sub.name}» (repertorio).`);
    return {
      ...seg,
      note: drillNote(sub),
      mode: sub.mode,
      equipment: equipmentFor(sub, opts.equipmentAvailable),
      stroke: sub.stroke ?? seg.stroke,
    } as T;
  });

  return { segments: out, drillIds: [...used], warnings, replaced };
}
