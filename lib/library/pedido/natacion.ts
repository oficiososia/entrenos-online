/**
 * natacion.ts — LO DEL AGUA EN «PIDE UN ENTRENO»: su vocabulario para el
 * prompt, la PALANCA de cada «Proponer uno nuevo» y «la misma forma con otros
 * números». Puro. Encargo del 17-oct: «que "Pide un entreno" en natación use
 * Swim Pro y lo que ya existe, que salga variado»
 * (`docs/specs/autoria-directa-entrenador/swim-pro-revision-2026-10-17.md`,
 * §2 y §5.4-5.5).
 *
 * ── NADA SE ESCRIBE A MANO ──────────────────────────────────────────────────
 * El vocabulario sale de SU glosario (`GLOSARIO` y `MARCAS_DE_CARGA`,
 * `lib/workouts/vocabulario-natacion.ts`): si cambia el glosario, cambia el
 * prompt. Y solo entra lo que el lector lee ENTERO dentro de una serie
 * (`parseWorkoutDescription` → `parsed`): lo que la verificación tumbaría por
 * «no lo lee entero» no se le enseña a la IA. Las siglas de una letra (`M`
 * mariposa / metros, `N` nado / número) no entran, por la misma razón que no
 * entran en un título (`titulo-de-calentamiento.ts`, `AMBIGUAS`).
 *
 * ── LA PALANCA (P9-P11 de su doctrina) ──────────────────────────────────────
 * Cada pulsación pide UNA palanca: material, respiración, contraste, estilo o
 * ritmo de referencia. Se elige de forma DETERMINISTA con lo ya propuesto
 * (`excluir`): primero las que ninguno de lo excluido usa, y entre ellas la
 * que toca por el número de excluidos (así cada pulsación, que añade la
 * anterior a `excluir`, cambia de palanca).
 *
 * ── LA MISMA FORMA CON OTROS NÚMEROS ────────────────────────────────────────
 * `firmaExacta` solo prohíbe el idéntico: `3x(10x50Z6 C/1’15)` no chocaba con
 * `3x(10x50Z6 C/1’)`. `mismaFormaQue` reutiliza `diferencias`
 * (`lib/workouts/sesion-leida.ts`, la que ya usan el oráculo de la rejilla y
 * los operadores): si dos principales tienen el mismo árbol —mismos pasos,
 * mismas repeticiones anidadas, mismas zonas, material y notas— y solo cambian
 * números, es la misma forma.
 *
 * Quién lo llama: `lib/ai/pedido-de-entreno.ts` (prompt y verificación), solo
 * en natación y nunca con una serie dictada (`serieDictada`).
 */

import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { diferencias } from "@/lib/workouts/sesion-leida";
import type { Step } from "@/lib/workouts/structure";
import { GLOSARIO, MARCAS_DE_CARGA, type ClaseDeMarcaDeCarga, type MarcaDeCarga } from "@/lib/workouts/vocabulario-natacion";

/* ========================================================================== */
/* El vocabulario, derivado y comprobado contra el lector                       */
/* ========================================================================== */

/** ¿El lector lee entera una serie con esto dentro? */
function seLeeEntero(texto: string): boolean {
  return parseWorkoutDescription(texto, "natacion").status === "parsed";
}

/** La serie en la que se prueba cada pieza del vocabulario. */
function serieDePrueba(pieza: string, clase: ClaseDeMarcaDeCarga | "sigla"): string {
  return clase === "contraste" ? `8x50 ${pieza}` : `6x200Z2 ${pieza}`;
}

export interface GrupoDeVocabulario {
  /** «material», «pies», «estilos», «ejercicios», «contenido libre». */
  titulo: string;
  /** Cada etiqueta con sus siglas, que el lector lee: `aletas (AL, ALETA, ALETAS)`. */
  entradas: Array<{ etiqueta: string; siglas: string[] }>;
}

export interface VocabularioDeNatacion {
  grupos: GrupoDeVocabulario[];
  marcas: Record<ClaseDeMarcaDeCarga, MarcaDeCarga[]>;
}

let memo: VocabularioDeNatacion | null = null;

/** Su vocabulario de natación que el lector lee, agrupado (memoizado: el glosario es constante). */
export function vocabularioDeNatacion(): VocabularioDeNatacion {
  if (memo) return memo;
  const leidas = GLOSARIO.filter((g) => g.sigla.length > 1 && seLeeEntero(serieDePrueba(g.sigla, "sigla")));
  const agrupar = (titulo: string, filtro: (g: (typeof GLOSARIO)[number]) => boolean): GrupoDeVocabulario => {
    const porEtiqueta = new Map<string, string[]>();
    for (const g of leidas.filter(filtro)) porEtiqueta.set(g.etiqueta, [...(porEtiqueta.get(g.etiqueta) ?? []), g.sigla]);
    return {
      titulo,
      entradas: [...porEtiqueta.entries()].map(([etiqueta, siglas]) => ({
        etiqueta,
        siglas: [...siglas].sort((a, b) => a.length - b.length || a.localeCompare(b, "es")),
      })),
    };
  };
  const grupos = [
    agrupar("material", (g) => g.clase === "material"),
    // `BR` ya no es «brazos»: es el PULL, material (dictado 2026-10-25). Aquí quedan los pies.
    agrupar("pies", (g) => g.clase === "modo" && g.etiqueta === "pies"),
    agrupar("estilos", (g) => g.clase === "estilo"),
    agrupar("ejercicios", (g) => g.clase === "ejercicio"),
    // `VARIADO` = contenido libre (dictado 22-oct-2026): solo cuentan la zona y la distancia.
    agrupar("contenido libre", (g) => g.clase === "contenido"),
  ].filter((x) => x.entradas.length > 0);
  const marcas: Record<ClaseDeMarcaDeCarga, MarcaDeCarga[]> = { respiracion: [], ritmo: [], contraste: [] };
  for (const m of MARCAS_DE_CARGA) if (seLeeEntero(serieDePrueba(m.ejemplo, m.clase))) marcas[m.clase].push(m);
  memo = { grupos, marcas };
  return memo;
}

function textoDeGrupo(g: GrupoDeVocabulario): string {
  return g.entradas.map((e) => `${e.siglas.join("/")} (${e.etiqueta})`).join(", ");
}

function textoDeMarcas(ms: readonly MarcaDeCarga[]): string {
  return ms.map((m) => `\`${m.ejemplo}\` (${m.etiqueta})`).join(", ");
}

/**
 * Las líneas de vocabulario para las reglas del prompt de natación. Todo
 * derivado del glosario; solo lo que el lector lee.
 */
export function reglasDeVocabularioDeNatacion(): string[] {
  const v = vocabularioDeNatacion();
  const lineas = [
    "En el agua puedes variar la carga SIN cambiar la zona con su vocabulario (la app lo lee; detrás de la zona o de la salida, p. ej. `6x200Z2 BR PA`):",
    ...v.grupos.map((g) => `  ${g.titulo}: ${textoDeGrupo(g)};`),
  ];
  if (v.marcas.respiracion.length) lineas.push(`  respiración: ${textoDeMarcas(v.marcas.respiracion)};`);
  if (v.marcas.ritmo.length) lineas.push(`  ritmo de una distancia: ${textoDeMarcas(v.marcas.ritmo)};`);
  if (v.marcas.contraste.length) lineas.push(`  contraste dentro de la serie: ${textoDeMarcas(v.marcas.contraste)}.`);
  return lineas;
}

/* ========================================================================== */
/* La palanca                                                                   */
/* ========================================================================== */

export const PALANCAS = ["material", "respiracion", "contraste", "estilo", "ritmo"] as const;
export type Palanca = (typeof PALANCAS)[number];

function recorrer(steps: readonly Step[], f: (s: Step) => void) {
  for (const s of steps) {
    f(s);
    if (s.children) recorrer(s.children, f);
  }
}

/** Las palancas que ya usa un texto suyo (o propuesto) de natación. */
export function palancasDe(texto: string): Set<Palanca> {
  const out = new Set<Palanca>();
  const p = parseWorkoutDescription(texto, "natacion");
  if (!p.structure) return out;
  recorrer(p.structure.steps ?? [], (s) => {
    if (s.equipment?.length || s.mode === "brazada" || s.mode === "patada") out.add("material");
    if (/\bRESP\b/i.test(s.note ?? "")) out.add("respiracion");
    if (s.stroke && s.stroke !== "crol") out.add("estilo");
    if (/\bRT\d/i.test(s.target?.modifier ?? "")) out.add("ritmo");
    if (s.type === "repeat") {
      const zonas = new Set((s.children ?? []).filter((c) => c.type === "interval").map((c) => c.target?.zone ?? "muda"));
      if (zonas.size > 1) out.add("contraste");
    }
  });
  return out;
}

/**
 * La palanca de esta pulsación, DETERMINISTA: entre las que no usa nada de lo
 * excluido (si todas están usadas, entre todas), la que toca por el número de
 * excluidos. Sin nada excluido, la primera (material).
 */
export function palancaParaElPedido(excluir: readonly string[]): Palanca {
  const usadas = new Set<Palanca>();
  for (const t of excluir) for (const p of palancasDe(t)) usadas.add(p);
  const libres = PALANCAS.filter((p) => !usadas.has(p));
  const lista = libres.length > 0 ? libres : [...PALANCAS];
  return lista[excluir.length % lista.length]!;
}

/** La instrucción de la palanca para el prompt, con su vocabulario (derivado). */
export function instruccionDePalanca(palanca: Palanca, zona: string): string {
  const v = vocabularioDeNatacion();
  const grupo = (t: string) => v.grupos.find((g) => g.titulo === t);
  const cabeza = "Esta vez varía con UNA palanca de su doctrina, y que se note en la serie:";
  switch (palanca) {
    case "material": {
      const partes = [grupo("material"), grupo("pies")].filter((g): g is GrupoDeVocabulario => !!g).map(textoDeGrupo);
      return `${cabeza} el MATERIAL (${partes.join("; ")}), en ${zona}.`;
    }
    case "respiracion":
      return `${cabeza} la RESPIRACIÓN (${textoDeMarcas(v.marcas.respiracion)}), en ${zona}.`;
    case "contraste":
      return `${cabeza} el CONTRASTE dentro de la serie (${textoDeMarcas(v.marcas.contraste)}): ${zona} contra Z1, alternando.`;
    case "estilo": {
      const g = grupo("estilos");
      return `${cabeza} el ESTILO (${g ? textoDeGrupo(g) : "espalda, braza, estilos"}), en ${zona} o en parte de la serie.`;
    }
    case "ritmo":
      return `${cabeza} un RITMO DE REFERENCIA (${textoDeMarcas(v.marcas.ritmo)}), junto a ${zona}.`;
  }
}

/* ========================================================================== */
/* La misma forma con otros números                                            */
/* ========================================================================== */

/**
 * El texto excluido que tiene la MISMA FORMA que la principal (mismo árbol:
 * mismo nº de partes y misma estructura de repeticiones; solo cambian números),
 * o `null`. Reutiliza `diferencias` (`sesion-leida.ts`): un array (vacío o no)
 * es «solo cambian números»; `"forma"` u `"otro"` (zona, material, nota…) es
 * otra cosa.
 */
export function mismaFormaQue(principal: string, excluir: readonly string[]): string | null {
  const p = parseWorkoutDescription(principal, "natacion");
  if (!p.structure || p.status !== "parsed") return null;
  for (const x of excluir) {
    const q = parseWorkoutDescription(x, "natacion");
    if (!q.structure) continue;
    if (Array.isArray(diferencias(p.structure.steps, q.structure.steps))) return x;
  }
  return null;
}
