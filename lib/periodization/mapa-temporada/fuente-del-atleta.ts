/**
 * fuente-del-atleta.ts — Lo PURO del mapa de temporada de UN ATLETA: la misma
 * entrada que da `lib/grupos/mapa-del-grupo*` para el grupo, pero desde el
 * plan del atleta (una `periodizations` con `athlete_id`). Sin BD.
 *
 * No hay un mapa nuevo: el atleta es el caso «ver como» del grupo con un solo
 * atleta y sin grupo. Por eso se REUSA, sin copiar:
 *   · `AtletaDelMapa` (lib/grupos/mapa-del-grupo-queries.ts), la forma de un
 *     atleta para el mapa;
 *   · `carrerasParaElMotor` y `carrerasDelMapa` (lib/grupos/mapa-del-grupo.ts),
 *     que traducen y agrupan las carreras que ya resolvió el ÚNICO resolvedor
 *     (`lib/carreras/leer-carreras.ts`);
 *   · `entradaDelMapa` (mapa-del-grupo.ts), la entrada de
 *     `calcularMapaTemporada` «viendo como» un atleta.
 *
 * Lo propio de aquí es `atletaDelMapa`: de la ficha, la pertenencia, el ciclo
 * del plan, el CTL y las carreras a `AtletaDelMapa`. Es la MISMA cuenta que
 * `leerMapaDelGrupo` hace en línea para cada miembro; al juntar, el grupo la
 * importa de aquí (ver el informe del 14-oct-2026) y deja de tenerla en línea.
 *
 * Lo llaman `fuente-del-atleta-queries.ts` (la lectura) y la pantalla
 * `/periodization/[id]/temporada`; lo prueba `fuente-del-atleta.test.ts`.
 */

import type { ConVentana } from "@/lib/carreras/leer-carreras";
import { carrerasDelMapa, carrerasParaElMotor, entradaDelMapa, type CarreraDelMapa, type ParticipacionLeida } from "@/lib/grupos/mapa-del-grupo";
import type { AtletaDelMapa, BandaDeDistancia } from "@/lib/grupos/mapa-del-grupo-queries";
import type { PertenenciaAGrupo } from "@/lib/grupos/pertenencia";
import { resolverCicloDeRecuperacion } from "@/lib/periodization/ciclo-de-recuperacion";
import { horasDelAtleta } from "@/lib/periodization/horas-del-bloque";
import { modalidadDeFicha } from "@/lib/periodization/modalidad";
import type { FourPhase } from "@/lib/periodization/phase-map";
import type { BorradorDelMapa } from "./borrador";
import type { EstructuraGuardada } from "./cambios-de-bloques";
import type { EntradaMapaTemporada, MezclaDeZonas } from "./tipos";

export type { AtletaDelMapa, BandaDeDistancia, CarreraDelMapa };

export type MezclasPorBanda = Record<BandaDeDistancia, Partial<Record<FourPhase, MezclaDeZonas>>>;

/** Las columnas de `athletes` que el mapa necesita. */
export const COLUMNAS_FICHA_DEL_MAPA =
  "id, first_name, last_name, modality, weekly_hours_target, max_weekly_hours, includes_gym, birthdate, recovery_cycle_weeks";

/** La ficha del atleta tal como llega de `athletes`. */
export interface FichaParaElMapa {
  first_name?: string | null;
  last_name?: string | null;
  modality?: string | null;
  weekly_hours_target?: unknown;
  max_weekly_hours?: unknown;
  includes_gym?: boolean | null;
  birthdate?: string | null;
  recovery_cycle_weeks?: number | null;
}

export function num(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

export function nombreDeFicha(a: { first_name?: string | null; last_name?: string | null } | null | undefined): string {
  return `${a?.first_name ?? ""} ${a?.last_name ?? ""}`.trim() || "Atleta";
}

/** Años cumplidos en `hoy`. `null` sin fecha de nacimiento o si no cuadra. */
export function edadEn(birthdate: string | null | undefined, hoy: string): number | null {
  if (!birthdate) return null;
  const n = Date.parse(`${birthdate}T00:00:00Z`);
  const h = Date.parse(`${hoy}T00:00:00Z`);
  if (!Number.isFinite(n) || !Number.isFinite(h) || h < n) return null;
  return Math.floor((h - n) / (365.2425 * 86_400_000));
}

/**
 * Un atleta en la forma del mapa. Cada dato sale de su fuente única: horas
 * por `horasDelAtleta` (grupo → ficha), ciclo por `resolverCicloDeRecuperacion`
 * (plan → excepción → grupo → ficha), CTL por `ctlAnclaDeHoy` (lo trae el
 * llamante) y carreras por el resolvedor de `lib/carreras/` (ídem). PURA.
 */
export function atletaDelMapa(args: {
  id: string;
  ficha: FichaParaElMapa;
  /** La pertenencia a su grupo (`fetchPertenencia`), o null. */
  pertenencia: PertenenciaAGrupo | null;
  /** `periodizations.recovery_cycle_weeks_override` del plan abierto. */
  cicloDelPlan: number | null;
  ctl: number | null;
  niveles: Partial<Record<string, number>>;
  carreras: ReadonlyArray<ConVentana<ParticipacionLeida>>;
  hoy: string;
}): AtletaDelMapa {
  const a = args.ficha;
  const horas = horasDelAtleta(num(a.weekly_hours_target), args.pertenencia);
  const ciclo = resolverCicloDeRecuperacion(
    { recovery_cycle_weeks_override: args.cicloDelPlan },
    { recovery_cycle_weeks: a.recovery_cycle_weeks ?? null },
    args.pertenencia,
  );
  return {
    id: args.id,
    nombre: nombreDeFicha(a),
    ctl: args.ctl,
    horas: horas.horas,
    origenHoras: horas.origen,
    horasMaximas: num(a.max_weekly_hours),
    incluyeGimnasio: a.includes_gym !== false,
    modalidad: modalidadDeFicha(a.modality ?? null) ?? "triathlon",
    edad: edadEn(a.birthdate, args.hoy),
    ciclo: ciclo?.semanasDeCarga ?? null,
    niveles: args.niveles,
    carreras: carrerasParaElMotor(args.carreras),
  };
}

/**
 * Las carreras que se pintan encima del mapa del atleta: las suyas (las de su
 * grupo ∪ las propias, ya resueltas), con la misma agrupación que el grupo.
 */
export function carrerasDelAtletaParaPintar(
  atleta: { id: string; nombre: string },
  eventos: ReadonlyArray<ConVentana<ParticipacionLeida>>,
): CarreraDelMapa[] {
  return carrerasDelMapa({
    delGrupo: [],
    porAtleta: new Map([[atleta.id, eventos]]),
    miembros: [{ athleteId: atleta.id, nombre: atleta.nombre }],
  });
}

/** La entrada de `calcularMapaTemporada` para un borrador del atleta. PURA. */
export function entradaDelMapaDelAtleta(args: {
  borrador: BorradorDelMapa;
  atleta: AtletaDelMapa;
  mezclasPorBanda: MezclasPorBanda;
}): EntradaMapaTemporada {
  return entradaDelMapa({
    borrador: args.borrador,
    atleta: args.atleta,
    grupo: { horas: args.atleta.horas, ciclo: args.atleta.ciclo },
    carrerasDelGrupo: args.atleta.carreras,
    mezclasPorBanda: args.mezclasPorBanda,
  });
}

/* -------------------------------------------------------------------------- */
/* Lo que la lectura devuelve                                                  */
/* -------------------------------------------------------------------------- */

/** El plan del atleta viene del plan de un grupo (`periodizations.group_plan_id`). */
export interface VinculoConElGrupo {
  planDelGrupoId: string;
  planDelGrupoNombre: string | null;
  grupoId: string | null;
  grupoNombre: string | null;
}

/** Lo que hay puesto en una semana del plan del atleta. */
export interface TrabajoDeSemana {
  /** Entrenos (`workout_assignments`) de la semana. */
  entrenos: number;
  /** De ellos, hechos (`status = completed`). */
  hechos: number;
  /** De ellos, puestos o editados a mano (`is_manual_override`). */
  aMano: number;
}

/** Lo que el entrenador fijó a mano en un bloque, fuera de su casilla. */
export interface BloqueAMano {
  modo: string | null;
  limitador: string | null;
  ajustado: boolean;
}

export interface PlanDelAtletaEnElMapa {
  id: string;
  nombre: string;
  inicio: string;
  fin: string;
  guardado: EstructuraGuardada;
  /** Semana (`microcycles.id`) → lo puesto en ella. Solo las que tienen algo. */
  trabajoPorSemana: Record<string, TrabajoDeSemana>;
  /** Bloque (`mesocycles.id`) → lo fijado a mano. Solo los que tienen algo. */
  bloquesAMano: Record<string, BloqueAMano>;
  /** Totales del plan. */
  entrenos: number;
  hechos: number;
  aMano: number;
  /** ¿Están las columnas de la casilla (migración 20261014163000)? */
  casillasCompletas: boolean;
  vinculo: VinculoConElGrupo | null;
}

export type MapaDelAtletaLeido =
  | { estado: "no_existe" }
  | { estado: "error"; mensaje: string }
  | {
      estado: "ok";
      hoy: string;
      atleta: AtletaDelMapa;
      /** El plan abierto (`planId`, o el vigente, o el más reciente); null = solo borrador. */
      plan: PlanDelAtletaEnElMapa | null;
      otrosPlanes: Array<{ id: string; nombre: string; inicio: string; fin: string }>;
      /** Las carreras del atleta, agrupadas para pintar encima. */
      carreras: CarreraDelMapa[];
      mezclasPorBanda: MezclasPorBanda;
      metodologia: string | null;
      /** Su grupo, si está en uno (para decirlo; el plan de grupo no se toca desde aquí). */
      grupo: { id: string; nombre: string } | null;
      avisosDeLectura: string[];
    };

/** El plan abierto: el pedido; si no, el que cubre hoy; si no, el más reciente. */
export function planElegido<T extends { id: string; start_date: string; end_date: string }>(
  planes: readonly T[],
  planId: string | null | undefined,
  hoy: string,
): T | null {
  if (planId) return planes.find((p) => p.id === planId) ?? null;
  return planes.find((p) => p.start_date <= hoy && p.end_date >= hoy) ?? planes[0] ?? null;
}
