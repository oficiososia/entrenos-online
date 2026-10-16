/**
 * serie.ts — LA SERIE QUE ÉL DICE en el pedido («tres series de 5 minutos con
 * dos de descanso», `3x5' r=2'`) y la que tiene una principal escrita: cuántas
 * repeticiones de la zona, de cuánto cada una y cuánto descanso REAL hay entre
 * un esfuerzo y el siguiente. Puro y apto para el navegador.
 *
 * El descanso se mide en la sesión DESPLEGADA, no en la notación: entre dos
 * esfuerzos de la zona se suma todo lo que no es esfuerzo. Así
 * `3x(5'PZ4 r=2'PZ2)R=10'` —UNA repetición entre paréntesis— da 12' entre
 * esfuerzos, que es lo que el atleta hace, y no los 2' que dice su `r=` (él,
 * 16-oct: «no tiene sentido»). Con dos niveles (`2x(4x3' r=1')R=5'`) manda el
 * descanso que más se repite (el de dentro).
 *
 * Tolerancia del descanso: la rejilla de SU recuperación
 * (`GRANO_DE_DESCANSO_S`, `lib/workouts/grano.ts`): 5" por debajo de 2', 30"
 * de 2' para arriba.
 *
 * Quién lo llama: `leer-pedido.ts` (la serie de una pieza escrita),
 * `verificar.ts` (la principal propuesta respeta lo pedido) y `buscar.ts`
 * (lo de su biblioteca que encaja con lo pedido).
 */

import { GRANO_DE_DESCANSO_S } from "@/lib/workouts/grano";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";

/** Lo que él dijo de la serie; cada campo, `null` si no lo dijo. */
export interface SerieDelPedido {
  repeticiones: number | null;
  /** Lo que dura (s) o mide (m) cada repetición. */
  trabajo: number | null;
  unidadDelTrabajo: "s" | "m" | null;
  /** El descanso entre repeticiones (s). */
  descansoS: number | null;
}

/** La serie de una principal escrita, desplegada. */
export interface SerieLeida {
  /** Esfuerzos de la zona, desplegados. */
  repeticiones: number;
  /** Lo que dura (s) o mide (m) cada esfuerzo, en orden. */
  trabajos: Array<{ valor: number; unidad: "s" | "m" }>;
  /** El descanso real entre un esfuerzo y el siguiente (s); `null` donde no se puede medir (una salida, metros). */
  descansos: Array<number | null>;
}

/** Tope del despliegue (la ley dura ya corta en 29 repeticiones). */
const DESPLIEGUE_MAXIMO = 400;

type Plano = { tipo: "esfuerzo"; valor: number; unidad: "s" | "m" } | { tipo: "pausa"; segundos: number | null };

function desplegar(steps: readonly Step[], zona: string, out: Plano[]): void {
  for (const s of steps) {
    if (out.length > DESPLIEGUE_MAXIMO) return;
    if (s.type === "repeat") {
      const n = Math.max(1, s.reps ?? 1);
      for (let i = 0; i < n; i++) desplegar(s.children ?? [], zona, out);
      continue;
    }
    const z = ((s.type === "ramp" ? s.ramp_to?.zone : s.target?.zone) ?? zona).toUpperCase();
    if ((s.type === "interval" || s.type === "ramp") && z === zona) {
      out.push(
        s.distance_m !== undefined
          ? { tipo: "esfuerzo", valor: s.distance_m, unidad: "m" }
          : { tipo: "esfuerzo", valor: s.duration_s ?? 0, unidad: "s" },
      );
    } else {
      out.push({ tipo: "pausa", segundos: s.duration_s ?? null });
    }
  }
}

/** La serie de una estructura en la zona de trabajo; `null` si no tiene ningún esfuerzo de la zona. */
export function serieDeLaEstructura(structure: WorkoutStructure, zonaDeTrabajo: string): SerieLeida | null {
  const plano: Plano[] = [];
  desplegar(structure.steps ?? [], zonaDeTrabajo.toUpperCase(), plano);
  const trabajos: SerieLeida["trabajos"] = [];
  const descansos: SerieLeida["descansos"] = [];
  let pausa: number | null = null;
  let hayPausa = false;
  for (const p of plano) {
    if (p.tipo === "esfuerzo") {
      if (trabajos.length > 0) descansos.push(hayPausa ? pausa : 0);
      trabajos.push({ valor: p.valor, unidad: p.unidad });
      pausa = 0;
      hayPausa = false;
    } else if (trabajos.length > 0) {
      hayPausa = true;
      pausa = pausa == null || p.segundos == null ? null : pausa + p.segundos;
    }
  }
  if (trabajos.length === 0) return null;
  return { repeticiones: trabajos.length, trabajos, descansos };
}

/** El descanso que más se repite entre esfuerzos (a igualdad, el más corto); `null` si no hay. */
export function descansoDeLaSerie(s: SerieLeida): number | null {
  const cuenta = new Map<number, number>();
  for (const d of s.descansos) if (d != null) cuenta.set(d, (cuenta.get(d) ?? 0) + 1);
  let mejor: number | null = null;
  let veces = 0;
  for (const [d, n] of cuenta) {
    if (n > veces || (n === veces && mejor != null && d < mejor)) {
      mejor = d;
      veces = n;
    }
  }
  return mejor;
}

/** La tolerancia de un descanso: la rejilla de su recuperación. */
export function toleranciaDelDescanso(segundos: number): number {
  return segundos < GRANO_DE_DESCANSO_S.umbral ? GRANO_DE_DESCANSO_S.fino : GRANO_DE_DESCANSO_S.grueso;
}

function enSuNotacion(valor: number, unidad: "s" | "m"): string {
  if (unidad === "m") return `${valor} m`;
  const m = Math.floor(valor / 60);
  const s = Math.round(valor % 60);
  if (m === 0) return `${s}"`;
  return s === 0 ? `${m}’` : `${m}’${String(s).padStart(2, "0")}"`;
}

/** La serie del pedido en una frase («3 repeticiones de 5’ con 2’ de descanso»), para el prompt. */
export function frasesDeLaSerie(p: SerieDelPedido): string | null {
  const partes: string[] = [];
  if (p.repeticiones != null) partes.push(`${p.repeticiones} repeticiones`);
  if (p.trabajo != null && p.unidadDelTrabajo) partes.push(`${partes.length ? "de" : "repeticiones de"} ${enSuNotacion(p.trabajo, p.unidadDelTrabajo)}`);
  if (p.descansoS != null) partes.push(`con ${enSuNotacion(p.descansoS, "s")} de descanso entre una y otra`);
  return partes.length ? partes.join(" ") : null;
}

/** Lo que la serie leída no cumple de lo pedido, literal (va al reintento de la IA). `[]` = lo cumple. */
export function violacionesDeLaSerie(pedida: SerieDelPedido, leida: SerieLeida | null, zona: string): string[] {
  const fuera: string[] = [];
  if (!leida) {
    if (pedida.repeticiones != null || pedida.trabajo != null) fuera.push(`no tiene ninguna repetición en ${zona}`);
    return fuera;
  }
  if (pedida.repeticiones != null && leida.repeticiones !== pedida.repeticiones) {
    fuera.push(`se pidieron ${pedida.repeticiones} repeticiones en ${zona} y tiene ${leida.repeticiones}`);
  }
  if (pedida.trabajo != null && pedida.unidadDelTrabajo) {
    const otra = leida.trabajos.find((t) => t.unidad !== pedida.unidadDelTrabajo || t.valor !== pedida.trabajo);
    if (otra) {
      fuera.push(
        `se pidieron repeticiones de ${enSuNotacion(pedida.trabajo, pedida.unidadDelTrabajo)} y tiene una de ${enSuNotacion(otra.valor, otra.unidad)}`,
      );
    }
  }
  if (pedida.descansoS != null && leida.repeticiones > 1) {
    const real = descansoDeLaSerie(leida);
    if (real != null && Math.abs(real - pedida.descansoS) > toleranciaDelDescanso(pedida.descansoS)) {
      const n = pedida.repeticiones ?? "N";
      const m = pedida.trabajo != null && pedida.unidadDelTrabajo ? enSuNotacion(pedida.trabajo, pedida.unidadDelTrabajo) : "M’";
      fuera.push(
        `se pidió ${enSuNotacion(pedida.descansoS, "s")} de descanso entre repeticiones y el descanso real entre un esfuerzo y el siguiente es ${enSuNotacion(real, "s")}: escribe «${n}x${m} ${zona} r=${enSuNotacion(pedida.descansoS, "s")}», sin paréntesis`,
      );
    }
  }
  return fuera;
}

/** ¿Encaja una serie leída con lo pedido? (la búsqueda en su biblioteca). */
export function encajaLaSerie(pedida: SerieDelPedido | null, leida: SerieLeida | null, zona: string): boolean {
  if (!pedida) return true;
  return violacionesDeLaSerie(pedida, leida, zona).length === 0;
}
