/**
 * cambio-de-la-copia.ts — LO QUE CAMBIA una copia de «Duplicar semana» frente
 * a su sesión de la semana de origen, en marcas cortas y concretas para la
 * tarjeta de la vista previa (2-nov-2026, «que se vea como entrenos, no como
 * un bloc de notas»): «40′→45′», «4×→5×», «400→500 m», «Z2→Z3», «peldaño 2→3».
 * Sin nada que medir pero con otro texto, «cambia» (la tarjeta marca las
 * series que cambian); con el mismo texto y la misma medida, «igual».
 *
 * Solo LEE: las cifras salen de los mismos lectores que los retoques rápidos
 * (`controlesDeLaCopia`, retoque-de-la-copia.ts: la serie principal, su trozo
 * y su zona) y del total del entreno por bloques (`entrenoPorBloques`). No
 * decide nada de la progresión. Lo pinta
 * `components/periodization/tabla-de-peldanos.tsx`. PURO.
 */

import { partirLibre } from "@/lib/periodization/disciplina-del-libre";
import { isDisciplineCode } from "@/lib/workouts/codigos";
import { entrenoPorBloques, tiempoCorto } from "@/lib/workouts/entreno-por-bloques";
import { controlesDeLaCopia } from "./retoque-de-la-copia";

/** Un lado de la comparación: lo que llevaba (origen) o lo que lleva (copia). */
export interface LadoDelCambio {
  texto: string | null | undefined;
  duracionS?: number | null;
  distanciaM?: number | null;
  /** Su número en la escalera, si lo tiene. */
  peldano?: number | null;
}

export type CambioDeLaCopia = { tipo: "igual" } | { tipo: "cambia"; marcas: string[] };

const normal = (t: string | null | undefined) => (t ?? "").replace(/\s+/g, " ").trim();
const positivo = (n: number | null | undefined): number | null => (n != null && Number.isFinite(n) && n > 0 ? n : null);

/** El total que pinta el entreno por bloques («45′», «2400 m»); null si no se lee entero. */
function totalLeido(texto: string | null | undefined, disciplina: string): string | null {
  if (!texto || !isDisciplineCode(disciplina)) return null;
  return entrenoPorBloques(partirLibre(texto).cuerpo, disciplina)?.total ?? null;
}

/** Lo que cambia de `origen` a `copia`. PURA. */
export function cambioDeLaCopia(origen: LadoDelCambio, copia: LadoDelCambio, disciplina: string | null | undefined): CambioDeLaCopia {
  const d = disciplina ?? "";
  const marcas: string[] = [];
  const mismoTexto = normal(origen.texto) === normal(copia.texto);

  if (origen.peldano != null && copia.peldano != null && origen.peldano !== copia.peldano) {
    marcas.push(`peldaño ${origen.peldano}→${copia.peldano}`);
  }

  // La medida: la planificada si las dos la dicen; si no, el total que se lee del texto.
  const mA = positivo(origen.distanciaM);
  const mB = positivo(copia.distanciaM);
  const sA = positivo(origen.duracionS);
  const sB = positivo(copia.duracionS);
  if (d === "natacion" && mA != null && mB != null) {
    if (Math.round(mA) !== Math.round(mB)) marcas.push(`${Math.round(mA)}→${Math.round(mB)} m`);
  } else if (sA != null && sB != null) {
    if (Math.round(sA) !== Math.round(sB)) marcas.push(`${tiempoCorto(sA)}→${tiempoCorto(sB)}`);
  } else if (!mismoTexto) {
    const tA = totalLeido(origen.texto, d);
    const tB = totalLeido(copia.texto, d);
    if (tA && tB && tA !== tB) marcas.push(`${tA}→${tB}`);
  }

  if (!mismoTexto) {
    const cA = controlesDeLaCopia({ texto: origen.texto, disciplina: d });
    const cB = controlesDeLaCopia({ texto: copia.texto, disciplina: d });
    if (cA.series && cB.series && cA.series.valor !== cB.series.valor) marcas.push(`${cA.series.valor}×→${cB.series.valor}×`);
    if (cA.trozo && cB.trozo && cA.trozo.valor !== cB.trozo.valor) marcas.push(`${cA.trozo.valor}→${cB.trozo.valor} m`);
    if (cA.zona && cB.zona && cA.zona.actual !== cB.zona.actual) marcas.push(`${cA.zona.actual}→${cB.zona.actual}`);
  }

  if (marcas.length > 0) return { tipo: "cambia", marcas };
  return mismoTexto ? { tipo: "igual" } : { tipo: "cambia", marcas: [] };
}
