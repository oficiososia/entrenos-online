/**
 * fuente-del-atleta.ts — Lo PURO del mapa de temporada de UN ATLETA: los
 * mismos `DatosDelMapa` (fuente.ts) que da `lib/grupos/mapa-del-grupo*` para
 * el grupo, pero desde el plan del atleta (una `periodizations` con
 * `athlete_id`). Sin BD.
 *
 * No hay un mapa nuevo: el atleta es el caso «CTL de» del grupo con un solo
 * atleta y sin grupo. Por eso se REUSA, sin copiar: los tipos y
 * `entradaDelMapa` de `fuente.ts`, y `carrerasParaElMotor` y `carrerasDelMapa`
 * (lib/grupos/mapa-del-grupo.ts), que traducen y agrupan las carreras que ya
 * resolvió el ÚNICO resolvedor (`lib/carreras/leer-carreras.ts`).
 *
 * Lo propio de aquí es `atletaDelMapa`: de la ficha, la pertenencia, el ciclo
 * del plan, el CTL y las carreras a `AtletaDelMapa`. Es la ÚNICA cuenta: el
 * mapa del grupo (`leerMapaDelGrupo`) la usa para cada miembro.
 *
 * Lo llaman `fuente-del-atleta-queries.ts` (la lectura),
 * `lib/grupos/mapa-del-grupo-queries.ts` y la página
 * `/athletes/[id]/temporada`; lo prueba `fuente-del-atleta.test.ts`.
 */

import type { AthleteInjuryRow } from "@/lib/athletes/injuries";
import type { ConVentana } from "@/lib/carreras/leer-carreras";
import { carrerasDelMapa, carrerasParaElMotor, type ParticipacionLeida } from "@/lib/grupos/mapa-del-grupo";
import type { PertenenciaAGrupo } from "@/lib/grupos/pertenencia";
import { resolverCicloDeRecuperacion } from "@/lib/periodization/ciclo-de-recuperacion";
import { horasDelAtleta } from "@/lib/periodization/horas-del-bloque";
import { modalidadDeFicha } from "@/lib/periodization/modalidad";
import type { EstructuraGuardada } from "./cambios-de-bloques";
import type { CargaColocada, EstimacionDelDia } from "@/lib/periodization/carga-del-plan";
import type { FormaDeHoy } from "@/lib/periodization/ctl-de-hoy";
import type { SemanaConAsignaciones } from "@/lib/periodization/asignaciones-de-semanas-queries";
import type { MiniSemanaDelBloque } from "@/lib/periodization/mini-semana";
import type { AnclaDeForma } from "@/lib/actividades/metrics";
import type { AtletaDelMapa, CarreraDelMapa, DatosDelMapa, MezclasPorBanda } from "./fuente";

/** Las columnas de `athletes` que el mapa necesita. */
export const COLUMNAS_FICHA_DEL_MAPA =
  "id, first_name, last_name, modality, weekly_hours_target, min_weekly_hours, max_weekly_hours, includes_gym, birthdate, recovery_cycle_weeks";

/** La ficha del atleta tal como llega de `athletes`. */
export interface FichaParaElMapa {
  first_name?: string | null;
  last_name?: string | null;
  modality?: string | null;
  weekly_hours_target?: unknown;
  min_weekly_hours?: unknown;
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
 * (plan → excepción → grupo → ficha), el ancla de la forma por `formaDeHoy`,
 * lo puesto por `leerLoPuestoDeAtletas` y carreras por el resolvedor de
 * `lib/carreras/` (todo lo trae el llamante). PURA.
 *
 * Sin `forma` (la tabla del equipo, que no proyecta forma): el ancla es la
 * del `ctl` HOY con ATL = CTL y sin serie real, o ninguna.
 */
export function atletaDelMapa(args: {
  id: string;
  ficha: FichaParaElMapa;
  /** La pertenencia a su grupo (`fetchPertenencia`), o null. */
  pertenencia: PertenenciaAGrupo | null;
  /** `periodizations.recovery_cycle_weeks_override` del plan abierto. */
  cicloDelPlan: number | null;
  ctl: number | null;
  /** El ancla de su forma (`formaDeHoy`); ausente = la de `ctl`, hoy (ver arriba). */
  forma?: AnclaDeForma | null;
  /** Lo puesto a él en cualquier plan (`leerLoPuestoDeAtletas`); ausente = solo estimación. */
  colocada?: CargaColocada | null;
  /** La estimación del plan suyo que cubre los días entre hoy y el mapa. */
  estimacionPrevia?: Record<string, EstimacionDelDia> | null;
  niveles: Partial<Record<string, number>>;
  carreras: ReadonlyArray<ConVentana<ParticipacionLeida>>;
  hoy: string;
  /** Sus lesiones con etapas (`leerLesionesConEtapas`); ausente o vacío = ninguna. */
  lesiones?: readonly AthleteInjuryRow[] | null;
}): AtletaDelMapa {
  const a = args.ficha;
  const horas = horasDelAtleta(
    {
      weekly_hours_target: num(a.weekly_hours_target),
      min_weekly_hours: num(a.min_weekly_hours),
      max_weekly_hours: num(a.max_weekly_hours),
    },
    args.pertenencia,
  );
  const ciclo = resolverCicloDeRecuperacion(
    { recovery_cycle_weeks_override: args.cicloDelPlan },
    { recovery_cycle_weeks: a.recovery_cycle_weeks ?? null },
    args.pertenencia,
  );
  return {
    id: args.id,
    nombre: nombreDeFicha(a),
    ctl: args.ctl,
    forma:
      args.forma !== undefined
        ? args.forma
        : args.ctl != null
          ? { fecha: args.hoy, ctl: args.ctl, atl: args.ctl }
          : null,
    ...(args.colocada !== undefined ? { colocada: args.colocada } : {}),
    ...(args.estimacionPrevia ? { estimacionPrevia: args.estimacionPrevia } : {}),
    horas: horas.horas,
    origenHoras: horas.origen,
    // El máximo de QUIEN MANDA, con su referencia (`horasDelAtleta`, los tres
    // juntos). Hasta el 16-oct era el de la ficha aunque mandara el grupo:
    // «15 h/sem, máximo 13 h» mezclaba la referencia del grupo con el techo de
    // la ficha.
    horasMaximas: horas.maximo,
    incluyeGimnasio: a.includes_gym !== false,
    modalidad: modalidadDeFicha(a.modality ?? null) ?? "triathlon",
    edad: edadEn(a.birthdate, args.hoy),
    ciclo: ciclo?.semanasDeCarga ?? null,
    niveles: args.niveles,
    carreras: carrerasParaElMotor(args.carreras),
    ...(args.lesiones && args.lesiones.length > 0 ? { lesiones: { lesiones: args.lesiones, hoy: args.hoy } } : {}),
  };
}

/**
 * Las carreras que se pintan encima del mapa del atleta: las suyas (las de su
 * grupo ∪ las propias, ya resueltas), con la misma agrupación que el grupo.
 * En su plan todas son «del dueño» (`delGrupo`): no hay subgrupos.
 */
export function carrerasDelAtletaParaPintar(
  atleta: { id: string; nombre: string },
  eventos: ReadonlyArray<ConVentana<ParticipacionLeida>>,
): CarreraDelMapa[] {
  return carrerasDelMapa({
    delGrupo: [],
    porAtleta: new Map([[atleta.id, eventos]]),
    miembros: [{ athleteId: atleta.id, nombre: atleta.nombre }],
  }).map((c) => ({ ...c, delGrupo: true }));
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
  /** `periodizations.methodology_id` (null = sin metodología: no hay cumplimiento de zonas). */
  metodologiaId: string | null;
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
      /**
       * El ancla de hoy con su estado (`formaDeHoy`): `error` = la carga no se
       * pudo leer (no es «CTL desconocido»). Opcional para los fixtures.
       */
      forma?: FormaDeHoy;
      /**
       * Los avisos de lectura que tocan a la FORMA (el ancla, lo puesto, las
       * carreras, el grupo, el plan de antes): la Foto, el roster y el análisis
       * los enseñan. Están también en `avisosDeLectura`.
       */
      avisosDeForma?: string[];
      /**
       * Las asignaciones del plan abierto tal como se leyeron para lo puesto
       * (`fetchAsignacionesDeSemanas`): la Foto de solo lectura cuenta su
       * «lo puesto» con ellas en vez de leerlas otra vez. `null` = no se
       * pudieron leer; ausente = no se leyeron (sin plan, o otra ventana).
       */
      asignacionesDelPlan?: SemanaConAsignaciones[] | null;
      /**
       * Las mini semanas de los bloques del plan abierto (`leerMiniSemanasParaElMapa`,
       * fail-soft): con ellas el mapa que se calcula desde esta lectura (la forma
       * del plan) da el mismo TSS previsto que el mapa de la pantalla. Ausente =
       * sin mini semanas (o no se pudieron leer).
       */
      miniSemanas?: MiniSemanaDelBloque[] | null;
    };

/**
 * Los datos de la pantalla del mapa (`DatosDelMapa`) para el plan de un
 * atleta: él es el dueño y el único de «CTL de»; sus carreras son las del
 * motor. Sin plan, `plan` es null y la pantalla abre un borrador. PURA.
 */
export function datosDelMapaDelAtleta(leido: Extract<MapaDelAtletaLeido, { estado: "ok" }>): DatosDelMapa {
  const { atleta, plan } = leido;
  return {
    hoy: leido.hoy,
    // Sin `forma` ni `colocada`: son las del GRUPO («ver como» el grupo). En su
    // plan el atleta ya está en «CTL de» con las suyas; ponerlas aquí pintaba
    // su chip dos veces.
    dueno: { nombre: atleta.nombre, ciclo: atleta.ciclo, horas: atleta.horas, horasMaximas: atleta.horasMaximas },
    plan: plan
      ? {
            id: plan.id,
            nombre: plan.nombre,
            inicio: plan.inicio,
            fin: plan.fin,
            guardado: plan.guardado,
            huecos: 0,
            aplicaciones: 0,
            planesDeAtletas: 0,
            casillasCompletas: plan.casillasCompletas,
          }
        : null,
    atletas: [atleta],
    carrerasParaMotor: atleta.carreras,
    carreras: leido.carreras,
    mezclasPorBanda: leido.mezclasPorBanda,
    avisosDeLectura: leido.avisosDeLectura,
    // Lo puesto a él: de ahí deduce la tabla las casillas en blanco.
    loPuestoDelPlan: atleta.colocada ?? null,
  };
}

/** El plan abierto: el pedido; si no, el que cubre hoy; si no, el más reciente. */
export function planElegido<T extends { id: string; start_date: string; end_date: string }>(
  planes: readonly T[],
  planId: string | null | undefined,
  hoy: string,
): T | null {
  if (planId) return planes.find((p) => p.id === planId) ?? null;
  return planes.find((p) => p.start_date <= hoy && p.end_date >= hoy) ?? planes[0] ?? null;
}
