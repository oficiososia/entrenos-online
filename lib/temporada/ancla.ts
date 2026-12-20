/**
 * lib/temporada/ancla.ts — BLOQUES ANCLADOS A LA CARRERA A (decisión 11,
 * fase 8; mockup «Se mueve la carrera A»), lo puro. La temporada guarda su
 * carrera A y la fecha con la que se anclaron los bloques
 * (`periodizations.carrera_ancla_id` / `carrera_ancla_fecha`, migración
 * 20261220140000, NO aplicada). Si la fecha cambia se PROPONE «Mover los
 * bloques N semanas» con vista previa; nunca se mueve solo. Las semanas con
 * rastro humano (`fn_protected_microcycle_ids`) se respetan: no se mueven.
 * Una B o una C no mueven bloques: ofrecen un mini afinamiento opcional.
 *
 * Lo prueba `ancla.test.ts`. Lo usará la Temporada cuando la migración esté.
 */

import { lunesDe } from "@/lib/periodization/mapa-temporada/temporada";
import { sumarDias } from "./semana";

/** Semanas que se ha movido la carrera desde que se anclaron los bloques (0 = no se movió). PURA. */
export function semanasQueSeMovio(anclaFecha: string, carreraFecha: string): number {
  const d = (Date.parse(`${lunesDe(carreraFecha)}T00:00:00Z`) - Date.parse(`${lunesDe(anclaFecha)}T00:00:00Z`)) / 86_400_000;
  return Math.round(d / 7);
}

export type QueHacerConLaCarrera = { tipo: "nada" } | { tipo: "mover_bloques"; semanas: number } | { tipo: "afinamiento" };

/** Qué se propone cuando cambia una carrera de la temporada. PURA. */
export function queHacerConLaCarrera(args: {
  prioridad: "A" | "B" | "C";
  /** ¿Es la carrera A a la que está anclada la temporada? */
  esLaAncla: boolean;
  anclaFecha: string | null;
  carreraFecha: string;
}): QueHacerConLaCarrera {
  if (args.prioridad !== "A") return { tipo: "afinamiento" };
  if (!args.esLaAncla || !args.anclaFecha) return { tipo: "nada" };
  const semanas = semanasQueSeMovio(args.anclaFecha, args.carreraFecha);
  return semanas === 0 ? { tipo: "nada" } : { tipo: "mover_bloques", semanas };
}

export interface SemanaParaMover {
  id: string;
  lunes: string;
}

export interface PropuestaDeMover {
  semanas: number;
  /** Las que se mueven, con su lunes de antes y el nuevo. */
  mover: Array<{ id: string; de: string; a: string }>;
  /** Las que tienen rastro humano: se quedan donde están. */
  respetadas: SemanaParaMover[];
  /** Las que quedarían antes de hoy al mover hacia atrás (no se proponen). */
  alPasado: SemanaParaMover[];
}

/** La vista previa de «Mover los bloques N semanas». PURA. */
export function propuestaDeMover(args: {
  semanas: number;
  todas: readonly SemanaParaMover[];
  protegidas: ReadonlySet<string>;
  hoy: string;
}): PropuestaDeMover {
  const out: PropuestaDeMover = { semanas: args.semanas, mover: [], respetadas: [], alPasado: [] };
  const lunesDeHoy = lunesDe(args.hoy);
  for (const s of [...args.todas].sort((a, b) => a.lunes.localeCompare(b.lunes))) {
    if (args.protegidas.has(s.id) || s.lunes < lunesDeHoy) {
      out.respetadas.push(s);
      continue;
    }
    const a = sumarDias(s.lunes, 7 * args.semanas);
    if (a < lunesDeHoy) out.alPasado.push(s);
    else out.mover.push({ id: s.id, de: s.lunes, a });
  }
  return out;
}
