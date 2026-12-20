/**
 * mapa-del-grupo.ts — Lo PURO del mapa de temporada de un grupo: las
 * carreras que se pintan encima (las del grupo y las de cada subgrupo, con
 * quién va) y la traducción de las carreras de un atleta a la entrada del
 * motor del mapa (`CarreraMapa`). Sin BD.
 *
 * Las carreras NO se resuelven aquí: llegan ya resueltas por el ÚNICO
 * resolvedor (`lib/carreras/leer-carreras.ts` → `carrerasEfectivas`), una
 * lista por atleta con su ventana (afinamiento y transición). Este módulo solo
 * las AGRUPA para enseñarlas: una carrera = una entrada, con los atletas para
 * los que cuenta. «La misma carrera» es la del resolvedor: `carrera_id` si
 * está el modelo de carreras compartidas; si no, mismo día y mismo nombre.
 *
 * Los TIPOS que ve la pantalla (`CarreraDelMapa`…) y la entrada del motor
 * (`entradaDelMapa`) viven en `lib/periodization/mapa-temporada/fuente.ts`,
 * agnósticos del dueño del plan; aquí se reexportan.
 *
 * Lo llaman `mapa-del-grupo-queries.ts`, el mapa de temporada
 * (`components/periodization/mapa-temporada/`) y `mapa-del-grupo.test.ts`.
 */

import type { ConVentana } from "@/lib/carreras/leer-carreras";
import { distanciaDeTexto } from "@/lib/carreras/carrera";
import type { EventDistance, EventPriority } from "@/lib/planning/event-windows";
import type { CarreraMapa } from "@/lib/periodization/mapa-temporada/tipos";
import type { CarreraDelMapa } from "@/lib/periodization/mapa-temporada/fuente";
import {
  sumarALoPuesto,
  sumarZonasALoPuesto,
  tssDeTramo,
  type CargaColocada,
  type PedidoDeLaSesion,
  type PiezasDeLaSesion,
} from "@/lib/periodization/carga-del-plan";
import { DISCIPLINAS_DE_RESISTENCIA, positivo } from "@/lib/periodization/totales-por-disciplina";
import { shiftIso } from "@/lib/periodization/utils";
import type { AnclaDeForma } from "@/lib/actividades/metrics";
import type { HuecoDelGrupo } from "./hueco";
import { duracionDelHueco } from "./semana-del-grupo";

export {
  carreraDeReferencia,
  entradaDelMapa,
  type AtletaParaElMapa,
  type CarreraDelMapa,
  type QuienVaAlMapa,
} from "@/lib/periodization/mapa-temporada/fuente";

/** Una participación tal como la devuelve la lectura de carreras. */
export interface ParticipacionLeida {
  id?: string | null;
  carrera_id?: string | null;
  name: string | null;
  event_date: string;
  priority: string | null;
  distance: string | null;
  sport?: string | null;
}

export function prioridadDe(p: string | null | undefined): EventPriority {
  return p === "A" || p === "B" ? p : "C";
}

const ORDEN_PRIORIDAD: Record<EventPriority, number> = { A: 0, B: 1, C: 2 };

function normalizar(n: string | null | undefined): string {
  return (n ?? "").trim().toLocaleLowerCase("es");
}

/** La clave de «la misma carrera» (la regla de `esLaMismaCarrera`). */
export function claveDeCarrera(p: Pick<ParticipacionLeida, "carrera_id" | "event_date" | "name">): string {
  return p.carrera_id ? p.carrera_id : `${p.event_date}|${normalizar(p.name)}`;
}

/** La distancia del motor de una participación: la suya si la conoce, si no `custom`. */
export function distanciaDelMotor(d: string | null | undefined): EventDistance {
  return (distanciaDeTexto(d)?.distancia ?? "custom") as EventDistance;
}

/**
 * Las carreras de un atleta (ya resueltas, con su ventana) → la entrada del
 * motor del mapa. Los días de afinamiento y transición solo se pasan si están
 * FIJADOS (en la carrera o en su participación); si salen de la prioridad, el
 * motor pone los de la doctrina — los mismos — y dice «por doctrina».
 */
export function carrerasParaElMotor(eventos: ReadonlyArray<ConVentana<ParticipacionLeida>>): CarreraMapa[] {
  return eventos.map((e) => ({
    id: claveDeCarrera(e),
    nombre: e.name?.trim() || "Carrera",
    fecha: e.event_date,
    prioridad: prioridadDe(e.priority),
    distancia: distanciaDelMotor(e.distance),
    dias_afinamiento: e.ventana.afinamiento.origen === "prioridad" ? null : e.ventana.afinamiento.dias,
    dias_transicion: e.ventana.transicion.origen === "prioridad" ? null : e.ventana.transicion.dias,
  }));
}

/**
 * Las carreras que se pintan encima del mapa: las del GRUPO (para todos,
 * salvo bajas) y las de cada SUBGRUPO (las que cuentan solo para algunos), con
 * quién va. Ordenadas por prioridad y, dentro, por fecha.
 */
export function carrerasDelMapa(args: {
  delGrupo: ReadonlyArray<ConVentana<ParticipacionLeida>>;
  porAtleta: ReadonlyMap<string, ReadonlyArray<ConVentana<ParticipacionLeida>>>;
  miembros: ReadonlyArray<{ athleteId: string; nombre: string }>;
}): CarreraDelMapa[] {
  const out = new Map<string, CarreraDelMapa>();
  for (const g of args.delGrupo) {
    const clave = claveDeCarrera(g);
    out.set(clave, {
      clave,
      carreraId: g.carrera_id ?? null,
      nombre: g.name?.trim() || "Carrera",
      fecha: g.event_date,
      prioridad: prioridadDe(g.priority),
      distancia: g.distance,
      deporte: g.sport ?? null,
      delGrupo: true,
      van: [],
      noVan: [],
      afinamiento: g.ventana.afinamiento,
      transicion: g.ventana.transicion,
    });
  }
  for (const m of args.miembros) {
    for (const e of args.porAtleta.get(m.athleteId) ?? []) {
      const clave = claveDeCarrera(e);
      let c = out.get(clave);
      if (!c) {
        c = {
          clave,
          carreraId: e.carrera_id ?? null,
          nombre: e.name?.trim() || "Carrera",
          fecha: e.event_date,
          prioridad: prioridadDe(e.priority),
          distancia: e.distance,
          deporte: e.sport ?? null,
          delGrupo: false,
          van: [],
          noVan: [],
          afinamiento: e.ventana.afinamiento,
          transicion: e.ventana.transicion,
        };
        out.set(clave, c);
      }
      if (!c.van.some((v) => v.athleteId === m.athleteId)) {
        c.van.push({ athleteId: m.athleteId, nombre: m.nombre, prioridad: prioridadDe(e.priority) });
      }
      if (!c.delGrupo && ORDEN_PRIORIDAD[prioridadDe(e.priority)] < ORDEN_PRIORIDAD[c.prioridad]) {
        c.prioridad = prioridadDe(e.priority);
      }
    }
  }
  for (const c of out.values()) {
    const van = new Set(c.van.map((v) => v.athleteId));
    c.noVan = args.miembros.filter((m) => !van.has(m.athleteId)).map((m) => m.nombre);
    c.van.sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  }
  return [...out.values()].sort(
    (a, b) => ORDEN_PRIORIDAD[a.prioridad] - ORDEN_PRIORIDAD[b.prioridad] || a.fecha.localeCompare(b.fecha),
  );
}

/* -------------------------------------------------------------------------- */
/* La forma y la carga del GRUPO («ver como» el grupo)                        */
/* -------------------------------------------------------------------------- */

function mediana(xs: readonly number[]): number {
  const o = [...xs].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 === 1 ? o[m]! : (o[m - 1]! + o[m]!) / 2;
}

/**
 * LA FORMA DEL GRUPO: la mediana del CTL y la del ATL de sus atletas EL MISMO
 * DÍA (el de su ancla, hoy, y cada día de lo real de antes), de los que tienen
 * ancla. La mediana y no la media: un atleta que entrena el triple no arrastra
 * al grupo. `null` si ninguno tiene ancla. PURA.
 */
export function formaDelGrupo(anclas: ReadonlyArray<AnclaDeForma>): AnclaDeForma | null {
  if (anclas.length === 0) return null;
  const fecha = [...anclas.map((a) => a.fecha)].sort().at(-1)!;
  const deHoy = anclas.filter((a) => a.fecha === fecha);
  const porDia = new Map<string, Array<{ ctl: number; atl: number }>>();
  for (const a of deHoy) {
    for (const p of a.pasado ?? []) (porDia.get(p.fecha) ?? porDia.set(p.fecha, []).get(p.fecha)!).push(p);
  }
  const pasado = [...porDia]
    .sort(([x], [y]) => x.localeCompare(y))
    .map(([dia, ps]) => ({ fecha: dia, ctl: mediana(ps.map((p) => p.ctl)), atl: mediana(ps.map((p) => p.atl)) }));
  return {
    fecha,
    ctl: mediana(deHoy.map((a) => a.ctl)),
    atl: mediana(deHoy.map((a) => a.atl)),
    ...(pasado.length > 0 ? { pasado } : {}),
  };
}

/** Lo que la carga de un hueco necesita de su entreno de referencia. */
export interface EntrenoDeReferencia {
  estructura: unknown;
  /** `workout_blocks.target_duration_seconds`. */
  duracionS: number | null;
  /** La zona de su bloque. */
  zona: string | null;
  /** Su principal en su notación (`workouts.description`): el resto de un hueco con duración pedida. */
  principal?: string | null;
  /** El nivel de su bloque (el factor del calentamiento del marco). */
  nivel?: number | null;
  /** `workout_blocks.target_volume_meters` (el tamaño del calentamiento en el agua). */
  metros?: number | null;
  /**
   * Las piezas REALES de su bloque con sus series (`piezasDelBloque`): el
   * marco del hueco se cuenta con ellas, como se copia. Ausente = sin piezas.
   */
  piezas?: PiezasDeLaSesion | null;
}

/**
 * LO PUESTO EN EL GRUPO: los huecos del plan del grupo (los de todo el grupo,
 * no los de un subgrupo de carrera), cada uno con su TSS en su día y sus
 * horas. Su duración es LA del hueco (`duracionDelHueco`,
 * `semana-del-grupo.ts`: la que él pidió —«2 h bici series Z4»— si la pidió,
 * si no la de su entreno de referencia), la misma que cuentan la tarjeta y el
 * TOTAL de la semana y la que «Aplicar» lleva a `planned_duration_s`. Y su
 * TSS sale como el de esa sesión puesta a un atleta (`medidaDeCarga`,
 * `carga-del-plan.ts`): `tssDeTramo` con esa duración, la estructura del
 * entreno de referencia y la zona — la estructura manda si la hay; si no,
 * duración × zona. La estructura (solo la principal) suma el TSS de su MARCO
 * —las piezas reales del bloque del entreno de referencia y, con duración
 * pedida, el resto— con el MISMO pedido que le llega al atleta
 * (`PedidoDeLaSesion`: la pedida es su `planned_duration_s`; la composición,
 * `componerElMarco`, la de lo que se copia). La fuerza no suma; un hueco de resistencia sin nada con
 * qué estimar es «sin TSS» (no cero). Lleva además lo puesto POR ZONA
 * (`sumarZonasALoPuesto`, el mismo tramo), con lo que el mapa deduce una
 * casilla en blanco. PURA.
 */
export function cargaDeLosHuecos(
  huecos: ReadonlyArray<
    Pick<HuecoDelGrupo, "weekStart" | "dia" | "disciplina" | "zona" | "workoutId" | "borrado" | "carreraId" | "duracionPedidaS" | "marcoEditado"> &
      Partial<Pick<HuecoDelGrupo, "opcional">>
  >,
  entrenos: ReadonlyMap<number, EntrenoDeReferencia>,
): CargaColocada {
  const c: CargaColocada = { porDia: {}, porSemana: {} };
  for (const h of huecos) {
    // Una sesión opcional (decisión 15) no suma a lo previsto.
    if (h.borrado || h.carreraId || h.opcional === true) continue;
    if (!(DISCIPLINAS_DE_RESISTENCIA as readonly string[]).includes(h.disciplina)) continue;
    const fecha = shiftIso(h.weekStart, h.dia - 1);
    const e = h.workoutId != null ? entrenos.get(h.workoutId) : undefined;
    const segundos = positivo(duracionDelHueco({ duracionS: e?.duracionS ?? null, duracionPedidaS: h.duracionPedidaS ?? null }));
    const pedido: PedidoDeLaSesion | null = e
      ? {
          duracionS: h.duracionPedidaS ?? null,
          principal: e.principal ?? null,
          nivel: e.nivel ?? null,
          objetivoDelBloqueS: e.duracionS,
          objetivoDelBloqueM: e.metros ?? null,
          marco: h.marcoEditado ?? null,
          piezas: e.piezas ?? null,
        }
      : null;
    const tramo = { code: h.disciplina, segundos, estructura: e?.estructura ?? null, zona: h.zona ?? e?.zona ?? null };
    const tss = tssDeTramo(tramo, pedido);
    sumarALoPuesto(c, fecha, tss, (segundos ?? 0) / 3600);
    // Y por zona: de aquí deduce el mapa la casilla en blanco (casilla-deducida.ts).
    sumarZonasALoPuesto(c, fecha, [tramo]);
  }
  return c;
}
