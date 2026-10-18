/**
 * tecnica.ts — LA TÉCNICA DE NATACIÓN QUE TIENE EN CUENTA «PIDE UN ENTRENO»
 * (petición del entrenador, 18-oct-2026: «que tenga en cuenta la técnica
 * guardada cuando el pedido es de natación»). Puro: sin BD, sin LLM.
 *
 * ── QUÉ RIGE (decisión del entrenador) ─────────────────────────────────────
 * La técnica del GRUPO es el FOCO COMÚN (la del mesociclo de su plan en el
 * que cae el día, si tiene propia; si no, la del grupo: `tecnicaQueRige`,
 * lib/grupos/por-mesociclo.ts). La de cada ATLETA son sus ADAPTACIONES sobre
 * ese foco: sus carencias que el foco no tiene ya, y su nota.
 *   · hueco del GRUPO → solo el foco;
 *   · hueco de un ATLETA → el foco de su grupo (si lo tiene) + sus adaptaciones;
 *     sin grupo, lo suyo va solo (sin foco);
 *   · la biblioteca (sin nadie) → nada.
 * Una técnica propia del mesociclo VACÍA manda igual (el entrenador la vació
 * a propósito para ese mesociclo): ese día no hay foco del grupo.
 *
 * ── CÓMO LLEGA A LA IA ─────────────────────────────────────────────────────
 * La IA de «Pide un entreno» escribe SOLO la principal (calentamiento y resto
 * los pone el marco, `marco.ts`), y la verificación tumba lo que el lector no
 * lee entero. Por eso `instruccionDeTecnica` no le pide ejercicios con nombre
 * («sculling frontal» no se lee dentro de una serie): le dice qué carencias
 * trabajar (etiqueta y objetivo del repertorio, `SWIM_CARENCIAS`) y, para cada
 * una, el vocabulario SUYO que la aborda, DERIVADO: de los ejercicios del
 * repertorio para esa carencia (`drillsForCarencia`, technique-drills.ts) se
 * toma su material y su modo (pies, brazos) y los ejercicios de su glosario
 * que nombran (`PUÑOS` ↔ «puño cerrado»), y solo si están en el vocabulario
 * que el lector lee (`vocabularioDeNatacion`, natacion.ts); la respiración,
 * con sus marcas de respiración (P9: «la respiración se prescribe como
 * estímulo»). Nada se inventa: ni material ni ejercicios fuera de ahí. No
 * añade ninguna regla a la verificación: no puede tumbar una propuesta.
 *
 * Quién lo llama: `tecnica-queries.ts` (resuelve con lo leído),
 * `lib/ai/pedido-de-entreno.ts` (el prompt de natación) y `pedir.ts` (la
 * línea que enseña la pantalla, `lineaDeLaTecnica`).
 */

import type { TecnicaNatacion } from "@/lib/athletes/tecnica-natacion";
import { tecnicaQueRige } from "@/lib/grupos/por-mesociclo";
import { SWIM_CARENCIAS, drillAliases, drillsForCarencia, normalizeForMatch, type SwimCarenciaCode } from "@/lib/ai/swim/technique-drills";
import { SWIM_VOCAB } from "@/lib/workouts/vocabulario-natacion";
import { vocabularioDeNatacion, type GrupoDeVocabulario } from "./natacion";

/** La técnica que se tiene en cuenta en un pedido. */
export interface TecnicaDelPedido {
  /** El foco común del grupo (`null`: sin grupo, o el grupo no tiene nada ese día). */
  grupo: { nombre: string | null; tecnica: TecnicaNatacion; delMesociclo: boolean } | null;
  /** Las adaptaciones del atleta sobre ese foco (`null`: sin atleta, o nada propio). */
  atleta: { nombre: string | null; tecnica: TecnicaNatacion } | null;
}

/** Lo leído para resolverla (lo trae `tecnica-queries.ts`). */
export interface LoLeidoDeLaTecnica {
  grupo?: {
    nombre: string | null;
    /** La del grupo (`athlete_groups.tecnica_natacion`). */
    base: TecnicaNatacion | null;
    /** La PROPIA del mesociclo vigente (`valor` null = propia vacía); `null` = hereda o no se sabe. */
    mesociclo: { valor: TecnicaNatacion | null } | null;
  } | null;
  atleta?: { nombre: string | null; tecnica: TecnicaNatacion | null } | null;
}

function conAlgo(t: TecnicaNatacion | null | undefined): t is TecnicaNatacion {
  return !!t && (t.carencias.length > 0 || t.nota != null);
}

/** La técnica del pedido: el foco del grupo + las adaptaciones del atleta. `null` si no hay nada. PURA. */
export function resolverTecnicaDelPedido(leido: LoLeidoDeLaTecnica | null | undefined): TecnicaDelPedido | null {
  let grupo: TecnicaDelPedido["grupo"] = null;
  if (leido?.grupo) {
    const rige = tecnicaQueRige(leido.grupo.base, leido.grupo.mesociclo ? { tecnica: leido.grupo.mesociclo } : null);
    if (conAlgo(rige.tecnica)) grupo = { nombre: leido.grupo.nombre, tecnica: rige.tecnica, delMesociclo: rige.origen === "mesociclo" };
  }
  let atleta: TecnicaDelPedido["atleta"] = null;
  const suya = leido?.atleta?.tecnica;
  if (conAlgo(suya)) {
    // Adaptaciones: lo que el foco del grupo no trabaja ya.
    const delGrupo = new Set(grupo?.tecnica.carencias ?? []);
    const propia: TecnicaNatacion = { carencias: suya.carencias.filter((c) => !delGrupo.has(c)), nota: suya.nota };
    if (conAlgo(propia)) atleta = { nombre: leido!.atleta!.nombre, tecnica: propia };
  }
  return grupo || atleta ? { grupo, atleta } : null;
}

function etiquetas(t: TecnicaNatacion): string {
  return t.carencias.map((c) => SWIM_CARENCIAS[c].label).join(", ");
}

/**
 * La línea de la pantalla: «Técnica: grupo Máster, este mesociclo (Patada) ·
 * adaptaciones de Ana (Respiración)». `null` sin técnica. PURA.
 */
export function lineaDeLaTecnica(t: TecnicaDelPedido | null | undefined): string | null {
  if (!t || (!t.grupo && !t.atleta)) return null;
  const partes: string[] = [];
  if (t.grupo) {
    const quien = `${t.grupo.nombre ? `grupo ${t.grupo.nombre}` : "grupo"}${t.grupo.delMesociclo ? ", este mesociclo" : ""}`;
    const que = etiquetas(t.grupo.tecnica);
    partes.push(que ? `${quien} (${que})` : quien);
  }
  if (t.atleta) {
    const quien = t.grupo ? `adaptaciones${t.atleta.nombre ? ` de ${t.atleta.nombre}` : ""}` : (t.atleta.nombre ?? "atleta");
    const que = etiquetas(t.atleta.tecnica);
    partes.push(que ? `${quien} (${que})` : quien);
  }
  return `Técnica: ${partes.join(" · ")}`;
}

/* ========================================================================== */
/* Su vocabulario para cada carencia (derivado, nunca escrito a mano)           */
/* ========================================================================== */

type Entrada = GrupoDeVocabulario["entradas"][number];

function textoDeEntrada(e: Entrada): string {
  return `${e.siglas.join("/")} (${e.etiqueta})`;
}

/**
 * Su vocabulario (que el lector lee) que aborda una carencia: el material y el
 * modo de los ejercicios del repertorio para ella, los ejercicios de su
 * glosario que nombran, y en la respiración sus marcas de respiración. PURA.
 */
export function vocabularioParaLaCarencia(code: SwimCarenciaCode): string[] {
  const v = vocabularioDeNatacion();
  const porSigla = new Map<string, Entrada>();
  for (const g of v.grupos) for (const e of g.entradas) for (const s of e.siglas) porSigla.set(s, e);
  const entradaDe = (f: (x: (typeof SWIM_VOCAB)[string]) => boolean): Entrada | null => {
    for (const [sigla, x] of Object.entries(SWIM_VOCAB)) if (f(x) && porSigla.has(sigla)) return porSigla.get(sigla)!;
    return null;
  };
  const out: Entrada[] = [];
  const meter = (e: Entrada | null) => {
    if (e && !out.includes(e)) out.push(e);
  };
  const drills = drillsForCarencia(code);
  const ejercicios = v.grupos.find((g) => g.titulo === "ejercicios")?.entradas ?? [];
  for (const d of drills) {
    const alias = drillAliases(d);
    for (const e of ejercicios) {
      const n = normalizeForMatch(e.etiqueta);
      if (n && alias.some((a) => a.includes(n) || n.includes(a))) meter(e);
    }
  }
  for (const d of drills) {
    for (const eq of d.equipment) meter(entradaDe((x) => x.equipment === eq));
    if (d.mode === "patada" || d.mode === "brazada") meter(entradaDe((x) => x.mode === d.mode));
  }
  const lineas = out.map(textoDeEntrada);
  if (code === "respiracion") lineas.unshift(...v.marcas.respiracion.map((m) => `\`${m.ejemplo}\` (${m.etiqueta})`));
  return lineas;
}

function carenciasConObjetivo(t: TecnicaNatacion): string {
  const lista = t.carencias.map((c) => `${SWIM_CARENCIAS[c].label} (${SWIM_CARENCIAS[c].objetivo})`).join("; ");
  return [lista, t.nota ? `nota del entrenador: ${t.nota}` : ""].filter(Boolean).join("; ");
}

/**
 * Lo que se le dice a la IA de natación de la técnica: el foco del grupo, las
 * adaptaciones del atleta y, por carencia, su vocabulario que la aborda.
 * `null` sin técnica. PURA.
 */
export function instruccionDeTecnica(t: TecnicaDelPedido | null | undefined, opciones: { serieDictada?: boolean } = {}): string | null {
  if (!t || (!t.grupo && !t.atleta)) return null;
  const lineas: string[] = [];
  if (t.grupo) {
    const quien = `${t.grupo.nombre ? `el grupo ${t.grupo.nombre}` : "el grupo"}${t.grupo.delMesociclo ? " en este mesociclo" : ""}`;
    lineas.push(`Técnica de natación que trabaja ${quien} (el foco común): ${carenciasConObjetivo(t.grupo.tecnica)}.`);
  }
  if (t.atleta) {
    const quien = t.atleta.nombre ?? "el atleta";
    lineas.push(
      t.grupo
        ? `Adaptaciones de ${quien} sobre ese foco: ${carenciasConObjetivo(t.atleta.tecnica)}.`
        : `Técnica de natación de ${quien}: ${carenciasConObjetivo(t.atleta.tecnica)}.`,
    );
  }
  const codigos = [...(t.grupo?.tecnica.carencias ?? []), ...(t.atleta?.tecnica.carencias ?? [])];
  const pistas = codigos
    .map((c) => ({ c, v: vocabularioParaLaCarencia(c) }))
    .filter((x) => x.v.length > 0)
    .map((x) => `${SWIM_CARENCIAS[x.c].label}: ${x.v.join(", ")}`);
  lineas.push(
    `Si encaja con la zona y los metros, que la serie lo aborde con SU vocabulario de arriba${pistas.length ? ` (${pistas.join("; ")})` : ""}` +
      `${opciones.serieDictada ? ", sin cambiar la serie que pide" : ""}. ` +
      "Nada fuera de ese vocabulario: ni ejercicios con otro nombre ni otro material. La zona, los metros y la piscina mandan.",
  );
  return lineas.join("\n");
}
