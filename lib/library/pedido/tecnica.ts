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
 * ── VA EN EL CALENTAMIENTO, NO EN LA PRINCIPAL (18-oct, el entrenador, «muy
 * importante») ─────────────────────────────────────────────────────────────
 * «En la parte fuerte el nadador no la va a hacer»: la técnica NO va al prompt
 * de la principal (la IA de «Pide un entreno» no recibe carencias ni
 * vocabulario técnico: la zona, los metros y la piscina mandan). Va dentro del
 * CALENTAMIENTO del marco, escrita por la app de forma determinista
 * (`tecnica-en-el-calentamiento.ts`: «1000 Z1 + 4x100 25 TEC PUÑOS-75 Z1 + … + 4x50 PROG 1-4»,
 * ejercicios del repertorio dirigidos a estas carencias). Aquí solo se decide
 * QUÉ rige y se escribe la línea de la pantalla, que dice que va en el
 * calentamiento y con qué ejercicios.
 *
 * Quién lo llama: `tecnica-queries.ts` (resuelve con lo leído), `pedir.ts`
 * (la línea que enseña la pantalla, `lineaDeLaTecnica`) y
 * `tecnica-en-el-calentamiento.ts` (`tecnicaParaElPedido`: sus carencias).
 */

import type { TecnicaNatacion } from "@/lib/athletes/tecnica-natacion";
import { tecnicaQueRige } from "@/lib/grupos/por-mesociclo";
import { SWIM_CARENCIAS } from "@/lib/ai/swim/technique-drills";
import type { EjercicioDelCalentamiento } from "./tecnica-en-el-calentamiento";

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
 * La línea de la pantalla. Con el calentamiento que la lleva: «Técnica en el
 * calentamiento: grupo Máster, este mesociclo (Patada) · adaptaciones de Ana
 * (Respiración) — patada con tabla, bilateral cada 3»; sin él (no cupo, o no
 * hay marco), «Técnica: …» como antes. `null` sin técnica. PURA.
 */
export function lineaDeLaTecnica(
  t: TecnicaDelPedido | null | undefined,
  enElCalentamiento?: { ejercicios: ReadonlyArray<Pick<EjercicioDelCalentamiento, "nombre">> } | null,
): string | null {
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
  const ejercicios = enElCalentamiento?.ejercicios.map((e) => e.nombre) ?? [];
  if (ejercicios.length === 0) return `Técnica: ${partes.join(" · ")}`;
  return `Técnica en el calentamiento: ${partes.join(" · ")} — ${ejercicios.join(", ")}`;
}
