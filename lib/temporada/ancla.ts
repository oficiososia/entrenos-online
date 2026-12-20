/**
 * lib/temporada/ancla.ts — BLOQUES ANCLADOS A LA CARRERA A (decisión 11,
 * fase 8; mockup «Se mueve la carrera A»), lo puro. La temporada guarda su
 * carrera A y la fecha con la que se anclaron los bloques
 * (`periodizations.carrera_ancla_id` / `carrera_ancla_fecha`, migración
 * 20261220150000, NO aplicada). Si la fecha cambia se PROPONE «Mover los
 * bloques N semanas» con vista previa; nunca se mueve solo. Las semanas con
 * rastro humano (`fn_protected_microcycle_ids`) se respetan: no se mueven.
 * Una B o una C no mueven bloques: ofrecen un mini afinamiento opcional.
 *
 * `planDeMover` es la vista previa ENTERA de «Mover» (y lo que escribe
 * `ancla-mover.ts`): semanas, bloques, semanas vacías nuevas y choques.
 *
 * Lo prueba `ancla.test.ts`. Lo usan `ancla-queries.ts` (la lectura de la
 * Temporada), `ancla-mover.ts` (la escritura) y `components/temporada/ancla-*`.
 */

import { lunesDe } from "@/lib/periodization/mapa-temporada/temporada";
import { formatShortDate } from "@/lib/periodization/utils";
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

/* -------------------------------------------------------------------------- */
/* El plan completo de «Mover»: semanas, bloques, semanas nuevas y choques      */
/* -------------------------------------------------------------------------- */

/** Días entre dos fechas ISO (b − a). */
function dias(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export interface BloqueParaMover {
  id: string;
  nombre: string;
  inicio: string;
  fin: string;
}

export interface SemanaDelBloque extends SemanaParaMover {
  bloqueId: string;
}

export interface BloqueMovido {
  id: string;
  nombre: string;
  antes: { inicio: string; fin: string };
  despues: { inicio: string; fin: string };
}

export interface PlanDeMover extends PropuestaDeMover {
  /** De `respetadas`, las que se quedan por rastro humano (sesiones hechas, tests, cambios a mano). */
  conRastro: SemanaParaMover[];
  /** De `respetadas`, las que ya pasaron (antes de esta semana). */
  pasadas: SemanaParaMover[];
  /** De `alPasado`, las vacías: se quitan (no hay nada que perder). */
  quitadas: SemanaParaMover[];
  /** Semanas vacías que se crean para que el bloque siga teniendo una por semana. */
  nuevas: Array<{ bloqueId: string; lunes: string }>;
  /** Los bloques que cambian de fechas. */
  bloques: BloqueMovido[];
  /** Las fechas del plan después de mover. */
  plan: { inicio: string; fin: string };
  /** Lo que impide mover (vacío = se puede). */
  choques: string[];
  puedeMover: boolean;
}

/**
 * TODO lo que haría «Mover los bloques N semanas», sin escribir nada. PURA.
 *
 *   · Las semanas de hoy en adelante sin rastro humano se mueven N semanas
 *     (`propuestaDeMover`); las pasadas y las protegidas se quedan.
 *   · Hacia atrás, las que caerían antes de hoy: si están vacías se quitan; si
 *     tienen sesiones, es un choque (nunca se borra una sesión).
 *   · Hacia atrás, la que cae en la semana EN CURSO: si alguna de sus sesiones
 *     caería en un día ya pasado (antes de `hoy`), es un choque: una sesión
 *     planificada nunca se pone en el pasado (`fechasDeSesiones`).
 *   · Cada bloque conserva su forma: su inicio y su fin se corren lo mismo que
 *     su primera y su última semana. Si el bloque se estira (parte se queda y
 *     parte se mueve) se le crean semanas vacías en el hueco: el bloque que
 *     está en curso «gana» las semanas (mockup «Se mueve la carrera A»).
 *   · Choque = dos semanas en el mismo lunes, o dos bloques que se pisan, o un
 *     bloque sin semanas. Con choques no se mueve nada: se mueve a mano.
 */
export function planDeMover(args: {
  semanas: number;
  bloques: readonly BloqueParaMover[];
  semanasDelPlan: readonly SemanaDelBloque[];
  protegidas: ReadonlySet<string>;
  /** Semanas con alguna sesión (para saber si una que no cabe se puede quitar). */
  conSesiones: ReadonlySet<string>;
  /**
   * Las fechas de las sesiones planificadas de las semanas que se mueven (al
   * menos de las que caen en la semana en curso): ninguna puede quedar antes
   * de hoy. Sin ellas no se comprueba (lo vuelve a mirar la escritura).
   */
  fechasDeSesiones?: ReadonlyMap<string, readonly string[]>;
  plan: { inicio: string; fin: string };
  hoy: string;
}): PlanDeMover {
  const N = args.semanas;
  const lunesDeHoy = lunesDe(args.hoy);
  const base = propuestaDeMover({ semanas: N, todas: args.semanasDelPlan, protegidas: args.protegidas, hoy: args.hoy });
  const choques: string[] = [];
  const conRastro = base.respetadas.filter((s) => args.protegidas.has(s.id));
  const pasadas = base.respetadas.filter((s) => !args.protegidas.has(s.id));
  const quitadas: SemanaParaMover[] = [];
  for (const s of base.alPasado) {
    if (args.conSesiones.has(s.id)) choques.push(`La semana del ${formatShortDate(s.lunes)} tiene sesiones y quedaría antes de hoy.`);
    else quitadas.push(s);
  }
  for (const m of base.mover) {
    const alPasadoHoy = (args.fechasDeSesiones?.get(m.id) ?? []).some((d) => sumarDias(d, 7 * N) < args.hoy);
    if (alPasadoHoy) choques.push(`La semana del ${formatShortDate(m.de)} tiene sesiones que quedarían en días ya pasados.`);
  }
  const quitadasIds = new Set(quitadas.map((s) => s.id));
  const destino = new Map(base.mover.map((m) => [m.id, m.a] as const));

  // Dónde queda cada semana (las quitadas, en ningún sitio).
  const final = args.semanasDelPlan
    .filter((s) => !quitadasIds.has(s.id))
    .map((s) => ({ ...s, final: destino.get(s.id) ?? s.lunes }));

  // Dos semanas en el mismo lunes que antes no lo estaban.
  const porLunes = new Map<string, typeof final>();
  for (const s of final) porLunes.set(s.final, [...(porLunes.get(s.final) ?? []), s]);
  for (const [lunes, ss] of porLunes) {
    if (ss.length > 1 && new Set(ss.map((s) => s.lunes)).size > 1) {
      choques.push(`Dos semanas quedarían en la del ${formatShortDate(lunes)}: una tiene rastro y no se mueve.`);
    }
  }

  // Los bloques: se corren como su primera y su última semana.
  const semanasDe = new Map<string, SemanaDelBloque[]>();
  for (const s of args.semanasDelPlan) semanasDe.set(s.bloqueId, [...(semanasDe.get(s.bloqueId) ?? []), s]);
  const finalesDe = new Map<string, string[]>();
  for (const s of final) finalesDe.set(s.bloqueId, [...(finalesDe.get(s.bloqueId) ?? []), s.final]);

  const rangos: Array<BloqueParaMover & { despues: { inicio: string; fin: string } }> = [];
  for (const b of args.bloques) {
    const antes = (semanasDe.get(b.id) ?? []).map((s) => s.lunes).sort();
    const despues = (finalesDe.get(b.id) ?? []).sort();
    if (antes.length === 0) {
      // Un bloque sin semanas: se corre entero si es de hoy en adelante y no cae al pasado.
      const corre = lunesDe(b.inicio) >= lunesDeHoy && lunesDe(sumarDias(b.inicio, 7 * N)) >= lunesDeHoy;
      rangos.push({ ...b, despues: corre ? { inicio: sumarDias(b.inicio, 7 * N), fin: sumarDias(b.fin, 7 * N) } : { inicio: b.inicio, fin: b.fin } });
      continue;
    }
    if (despues.length === 0) {
      choques.push(`El bloque «${b.nombre}» se quedaría sin semanas.`);
      rangos.push({ ...b, despues: { inicio: b.inicio, fin: b.fin } });
      continue;
    }
    const inicio = sumarDias(b.inicio, dias(antes[0]!, despues[0]!));
    const fin = sumarDias(b.fin, dias(antes[antes.length - 1]!, despues[despues.length - 1]!));
    if (fin <= inicio) choques.push(`El bloque «${b.nombre}» se quedaría del revés.`);
    rangos.push({ ...b, despues: { inicio, fin } });
  }

  // Dos bloques que se pisan y antes no.
  const pisa = (a: { inicio: string; fin: string }, b: { inicio: string; fin: string }) =>
    lunesDe(a.inicio) <= lunesDe(b.fin) && lunesDe(b.inicio) <= lunesDe(a.fin);
  for (let i = 0; i < rangos.length; i++) {
    for (let j = i + 1; j < rangos.length; j++) {
      const a = rangos[i]!;
      const b = rangos[j]!;
      if (pisa(a.despues, b.despues) && !pisa(a, b)) choques.push(`«${a.nombre}» y «${b.nombre}» se pisarían.`);
    }
  }

  // Semanas vacías para el hueco de un bloque que se estira.
  const nuevas: Array<{ bloqueId: string; lunes: string }> = [];
  for (const b of rangos) {
    const ocupadas = new Set(finalesDe.get(b.id) ?? []);
    if (ocupadas.size === 0) continue;
    for (let l = lunesDe(b.despues.inicio); l <= b.despues.fin; l = sumarDias(l, 7)) {
      if (!ocupadas.has(l)) nuevas.push({ bloqueId: b.id, lunes: l });
    }
  }

  // El plan: su inicio y su fin se corren como el primer y el último bloque.
  let plan = { ...args.plan };
  if (rangos.length > 0) {
    const minAntes = rangos.reduce((m, b) => (b.inicio < m ? b.inicio : m), rangos[0]!.inicio);
    const minDespues = rangos.reduce((m, b) => (b.despues.inicio < m ? b.despues.inicio : m), rangos[0]!.despues.inicio);
    const maxAntes = rangos.reduce((m, b) => (b.fin > m ? b.fin : m), rangos[0]!.fin);
    const maxDespues = rangos.reduce((m, b) => (b.despues.fin > m ? b.despues.fin : m), rangos[0]!.despues.fin);
    plan = { inicio: sumarDias(args.plan.inicio, dias(minAntes, minDespues)), fin: sumarDias(args.plan.fin, dias(maxAntes, maxDespues)) };
    if (plan.inicio > minDespues) plan.inicio = minDespues;
    if (plan.fin < maxDespues) plan.fin = maxDespues;
  }

  const bloques = rangos
    .filter((b) => b.despues.inicio !== b.inicio || b.despues.fin !== b.fin)
    .map((b) => ({ id: b.id, nombre: b.nombre, antes: { inicio: b.inicio, fin: b.fin }, despues: b.despues }));

  return {
    ...base,
    conRastro,
    pasadas,
    quitadas,
    nuevas,
    bloques,
    plan,
    choques,
    puedeMover: N !== 0 && choques.length === 0 && base.mover.length > 0,
  };
}

/* -------------------------------------------------------------------------- */
/* Lo que se enseña en la Temporada                                             */
/* -------------------------------------------------------------------------- */

export interface CarreraParaElAncla {
  carreraId: string;
  nombre: string;
  fecha: string;
  prioridad: "A" | "B" | "C";
}

/** Las carreras A que se pueden elegir como ancla: las de hoy en adelante + la anclada aunque haya pasado. PURA. */
export function carrerasAElegibles(carreras: readonly CarreraParaElAncla[], hoy: string, anclaId: string | null): CarreraParaElAncla[] {
  return carreras
    .filter((c) => c.prioridad === "A" && (c.fecha >= lunesDe(hoy) || c.carreraId === anclaId))
    .sort((a, b) => a.fecha.localeCompare(b.fecha));
}

/**
 * Las B y C que piden un mini afinamiento: las de la temporada de esta semana
 * a `semanas` vista. Solo un aviso (no hay motor de afinamiento). PURA.
 */
export function afinamientosQueOfrecer(args: {
  carreras: readonly CarreraParaElAncla[];
  plan: { inicio: string; fin: string };
  hoy: string;
  semanas?: number;
}): Array<CarreraParaElAncla & { lunes: string }> {
  const desde = lunesDe(args.hoy);
  const hasta = sumarDias(desde, 7 * (args.semanas ?? 6));
  return args.carreras
    .filter((c) => c.prioridad !== "A" && c.fecha >= desde && c.fecha < hasta && c.fecha >= args.plan.inicio && c.fecha <= args.plan.fin)
    .sort((a, b) => a.fecha.localeCompare(b.fecha))
    .map((c) => ({ ...c, lunes: lunesDe(c.fecha) }));
}

/** «2 semanas más tarde» / «1 semana antes». PURA. */
export function frasesDeSemanas(n: number): string {
  const k = Math.abs(n);
  return `${k} ${k === 1 ? "semana" : "semanas"} ${n > 0 ? "más tarde" : "antes"}`;
}
