/**
 * tecnica-natacion.ts — LOS PROBLEMAS DE TÉCNICA DE NATACIÓN guardados de un
 * ATLETA («se le cae el codo en el agarre», «patada floja») y lo que se
 * trabaja en técnica en un GRUPO. Puro: sin BD, sin LLM.
 *
 * Lo pidió el entrenador el 17-oct-2026: guardarlos para que el sistema meta
 * los ejercicios de técnica adecuados a cada persona y al grupo, REUTILIZANDO
 * lo que hay. Por eso el vocabulario NO es nuevo: son las claves de carencia
 * de `lib/ai/swim/technique-drills.ts` (`SWIM_CARENCIA_CODES`), las mismas con
 * las que el repertorio pasa de una carencia a ejercicios con nombre
 * (`drillsForCarencia`, `pickDrills`). Más una nota libre opcional.
 *
 * Forma guardada (jsonb `tecnica_natacion` en `athletes` y en
 * `athlete_groups`, migración 20261017220000_tecnica_natacion):
 *   { "carencias": ["agarre_codo_caido", "patada"], "nota": "respira solo a la derecha" }
 * NULL = no hay nada guardado. `performance_limiter_swim` NO sirve para esto:
 * es un enum fisiológico (vo2max · economy · strength · none).
 *
 * Quién lo usa:
 *   · `tecnica-natacion-queries.ts` (leer y guardar, fail-soft sin la columna);
 *   · Swim Pro: `generate_swim_technique_block` (`lib/ai/swim-tools.ts`) y
 *     `generateSwimTechniqueBlock` (`lib/ai/swim/technique-block.ts`), vía
 *     `carenciaConGuardadas`, cuando se pide técnica sin decir cuál;
 *   · Swim Pro, en SESIONES y BLOQUES (18-oct-2026): `generate_swim_session` /
 *     `generate_swim_block` dirigen sus ejercicios de técnica a lo guardado
 *     (`techniqueTargetFor` en `lib/ai/swim-generator.ts`, mismo aviso);
 *   · el copiloto (`get_athlete_profile` y el objetivo de periodo,
 *     `lib/ai/tools.ts`), vía `textoDeTecnica`;
 *   · la pantalla (`components/athletes/tecnica-natacion-card.tsx`).
 *   · «Pide un entreno» en natación (18-oct-2026): el foco del grupo + las
 *     adaptaciones del atleta, `lib/library/pedido/tecnica.ts`;
 *   · `carenciasDe(atleta | grupo)` queda expuesta para otras pantallas.
 *   · el MESOCICLO del plan del grupo (18-oct-2026): `mesocycles.tecnica_natacion`,
 *     misma forma, NULL = hereda la del grupo (lib/grupos/por-mesociclo*.ts).
 */

import { z } from "zod";

import {
  SWIM_CARENCIA_CODES,
  SWIM_CARENCIAS,
  classifySwimCarencia,
  type CarenciaMatch,
  type SwimCarenciaCode,
} from "@/lib/ai/swim/technique-drills";

export interface TecnicaNatacion {
  /** Claves de `technique-drills.ts`, sin repetir y en el orden del repertorio. */
  carencias: SwimCarenciaCode[];
  /** Nota libre del entrenador. `null` si no hay. */
  nota: string | null;
}

/** Tope de la nota: es una línea de entrenador, no un informe. */
export const NOTA_TECNICA_MAX = 500;

const CODIGOS: ReadonlySet<string> = new Set(SWIM_CARENCIA_CODES);

export function esCarencia(v: unknown): v is SwimCarenciaCode {
  return typeof v === "string" && CODIGOS.has(v);
}

/** Sin repetir, solo claves conocidas y en el orden del repertorio. */
function ordenar(codigos: readonly unknown[]): SwimCarenciaCode[] {
  const set = new Set(codigos.filter(esCarencia));
  return SWIM_CARENCIA_CODES.filter((c) => set.has(c));
}

function limpiarNota(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim().slice(0, NOTA_TECNICA_MAX);
  return t.length > 0 ? t : null;
}

const Guardada = z.object({
  carencias: z.array(z.unknown()).optional(),
  nota: z.unknown().optional(),
});

/**
 * Lee lo guardado en la columna. Tolerante: una clave que ya no exista en el
 * repertorio se descarta (no rompe la ficha). `null` si no hay nada útil.
 */
export function leerTecnica(raw: unknown): TecnicaNatacion | null {
  const p = Guardada.safeParse(raw);
  if (!p.success) return null;
  const carencias = ordenar(p.data.carencias ?? []);
  const nota = limpiarNota(p.data.nota);
  if (carencias.length === 0 && nota == null) return null;
  return { carencias, nota };
}

export type TecnicaParaGuardar =
  | { ok: true; valor: TecnicaNatacion | null }
  | { ok: false; error: string };

/**
 * Valida lo que llega de la pantalla antes de escribirlo. Vacío ⇒ `null`
 * (borra). Una clave desconocida es un error: la pantalla solo ofrece las del
 * repertorio, así que una que no lo es viene de otro sitio.
 */
export function tecnicaParaGuardar(entrada: { carencias?: unknown; nota?: unknown } | null | undefined): TecnicaParaGuardar {
  const carencias = Array.isArray(entrada?.carencias) ? entrada.carencias : [];
  const desconocida = carencias.find((c) => !esCarencia(c));
  if (desconocida !== undefined) {
    return { ok: false, error: `No conozco la carencia «${String(desconocida)}».` };
  }
  if (typeof entrada?.nota === "string" && entrada.nota.trim().length > NOTA_TECNICA_MAX) {
    return { ok: false, error: `La nota es demasiado larga (máximo ${NOTA_TECNICA_MAX} caracteres).` };
  }
  return { ok: true, valor: leerTecnica({ carencias, nota: entrada?.nota }) };
}

/**
 * LAS CARENCIAS DE UN ATLETA O DE UN GRUPO: la fila tal cual la lee la base
 * (con `tecnica_natacion`) o lo ya leído. Para usar desde otras pantallas
 * («Pide un entreno»). Un grupo da las SUYAS: no hereda las de sus atletas.
 */
export function carenciasDe(
  quien: { tecnica_natacion?: unknown } | TecnicaNatacion | null | undefined,
): SwimCarenciaCode[] {
  if (!quien) return [];
  if ("carencias" in quien && Array.isArray(quien.carencias)) return ordenar(quien.carencias);
  return leerTecnica((quien as { tecnica_natacion?: unknown }).tecnica_natacion)?.carencias ?? [];
}

/** «Agarre / codo caído, Patada · nota: …» — para el contexto del copiloto. */
export function textoDeTecnica(t: TecnicaNatacion | null | undefined): string | null {
  if (!t) return null;
  const etiquetas = t.carencias.map((c) => SWIM_CARENCIAS[c].label);
  const partes = [etiquetas.join(", "), t.nota ? `nota: ${t.nota}` : ""].filter(Boolean);
  return partes.length > 0 ? partes.join(" · ") : null;
}

/** Lo que el copiloto ve: claves, etiquetas y la nota. */
export function tecnicaParaElCopiloto(t: TecnicaNatacion | null | undefined) {
  if (!t) return null;
  return {
    carencias: t.carencias.map((code) => ({ code, label: SWIM_CARENCIAS[code].label })),
    nota: t.nota,
  };
}

export interface CarenciaDelBloque {
  match: CarenciaMatch;
  /** Texto para el prompt: el del entrenador, más lo guardado si se usó. */
  textoParaPrompt: string;
  /** De dónde salió: lo que dijo, lo guardado, o nada. */
  origen: "dicha" | "guardada" | "ninguna";
  /** Aviso para el entrenador cuando se usan las guardadas. */
  aviso: string | null;
}

/**
 * LA REGLA de Swim Pro: si el entrenador nombra una carencia, manda lo que
 * dice. Si pide técnica SIN decir cuál y hay carencias guardadas (del atleta,
 * o del grupo si el turno es del grupo), se usan ésas y se dice. Si no hay
 * ninguna, el bloque sale transversal como siempre.
 */
export function carenciaConGuardadas(
  texto: string | null | undefined,
  guardada: TecnicaNatacion | null | undefined,
  quien: string | null = null,
): CarenciaDelBloque {
  const dicho = (texto ?? "").trim();
  const match = classifySwimCarencia(dicho);
  if (match.all.length > 0) {
    return { match, textoParaPrompt: dicho, origen: "dicha", aviso: null };
  }
  const codigos = guardada ? ordenar(guardada.carencias) : [];
  if (codigos.length === 0) {
    return { match, textoParaPrompt: dicho || "técnica", origen: "ninguna", aviso: null };
  }
  const etiquetas = codigos.map((c) => SWIM_CARENCIAS[c].label).join(", ");
  const de = quien ? ` de ${quien}` : "";
  const textoParaPrompt = [
    dicho || "técnica",
    `— carencias guardadas${de}: ${etiquetas}`,
    guardada?.nota ? `(nota del entrenador: ${guardada.nota})` : "",
  ]
    .filter(Boolean)
    .join(" ");
  return {
    match: { code: codigos[0], all: codigos, matched: [] },
    textoParaPrompt,
    origen: "guardada",
    aviso: `No has dicho qué trabajar: uso lo guardado${de} (${etiquetas}).`,
  };
}
