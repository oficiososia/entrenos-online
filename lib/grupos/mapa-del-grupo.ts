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
 * Y la ENTRADA del motor «viendo como» un atleta (`entradaDelMapa`), que la
 * pantalla recalcula a cada gesto en el navegador.
 *
 * Lo llaman `mapa-del-grupo-queries.ts`, el mapa de temporada
 * (`components/periodization/mapa-temporada/`) y `mapa-del-grupo.test.ts`.
 */

import type { ConVentana } from "@/lib/carreras/leer-carreras";
import { distanciaDeTexto } from "@/lib/carreras/carrera";
import type { DiasDeVentana } from "@/lib/carreras/ventana-de-carrera";
import type { EventDistance, EventPriority } from "@/lib/planning/event-windows";
import type { CarreraMapa, EntradaMapaTemporada, MezclaDeZonas } from "@/lib/periodization/mapa-temporada/tipos";
import { aBloquesDelMotor, finDelBorrador, type BorradorDelMapa } from "@/lib/periodization/mapa-temporada/borrador";
import type { Modality } from "@/lib/periodization/discipline-volume";
import type { FourPhase } from "@/lib/periodization/phase-map";
import { distanceToBand } from "@/lib/periodization/zone-emphasis";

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

export interface QuienVaAlMapa {
  athleteId: string;
  nombre: string;
  prioridad: EventPriority;
}

/** Una carrera encima del mapa. */
export interface CarreraDelMapa {
  /** carrera_id o «fecha|nombre». */
  clave: string;
  /** `carreras.id` si está el modelo de carreras compartidas. */
  carreraId: string | null;
  nombre: string;
  fecha: string;
  /** La del grupo si es del grupo; si no, la más alta entre los que van. */
  prioridad: EventPriority;
  distancia: string | null;
  deporte: string | null;
  /** ¿Es una carrera del GRUPO (para todos) o de un subgrupo? */
  delGrupo: boolean;
  van: QuienVaAlMapa[];
  /** Miembros del grupo para los que NO cuenta (baja, no hereda, no apuntado). */
  noVan: string[];
  afinamiento: DiasDeVentana | null;
  transicion: DiasDeVentana | null;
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
/* La entrada del motor, «viendo como» un atleta                               */
/* -------------------------------------------------------------------------- */

/** Lo de un atleta que el mapa necesita (lo resuelve `mapa-del-grupo-queries.ts`). */
export interface AtletaParaElMapa {
  horas: number | null;
  horasMaximas: number | null;
  ciclo: number | null;
  ctl: number | null;
  modalidad: Modality;
  edad: number | null;
  incluyeGimnasio: boolean;
  carreras: CarreraMapa[];
}

/**
 * La carrera que fija la distancia de referencia del mapa (reparto de tiempo
 * entre deportes y banda de la metodología): la ÚLTIMA A dentro del mapa —el
 * objetivo de la temporada—; si no hay A, la última carrera dentro; si no,
 * ninguna (el reparto neutro, olímpico).
 */
export function carreraDeReferencia(carreras: readonly CarreraMapa[], inicio: string, fin: string): CarreraMapa | null {
  const dentro = carreras.filter((c) => c.fecha >= inicio && c.fecha <= fin).sort((a, b) => a.fecha.localeCompare(b.fecha));
  return [...dentro].reverse().find((c) => c.prioridad === "A") ?? dentro[dentro.length - 1] ?? null;
}

/**
 * La entrada de `calcularMapaTemporada` para un borrador, «viendo como» un
 * atleta del grupo (su CTL de partida, sus horas, su ciclo, sus carreras) o,
 * sin atleta, como el grupo (sus horas y su ciclo, sus carreras y sin CTL:
 * el grupo no tiene forma propia). PURA.
 */
export function entradaDelMapa(args: {
  borrador: BorradorDelMapa;
  atleta: AtletaParaElMapa | null;
  grupo: { horas: number | null; ciclo: number | null };
  carrerasDelGrupo: CarreraMapa[];
  mezclasPorBanda: Record<"short" | "long" | "all", Partial<Record<FourPhase, MezclaDeZonas>>>;
}): EntradaMapaTemporada {
  const { borrador, atleta } = args;
  const carreras = atleta ? atleta.carreras : args.carrerasDelGrupo;
  const ref = carreraDeReferencia(carreras, borrador.inicio, finDelBorrador(borrador));
  const distancia: EventDistance = ref?.distancia ?? "custom";
  return {
    bloques: aBloquesDelMotor(borrador),
    carreras,
    horas_semana_referencia: atleta ? atleta.horas : args.grupo.horas,
    horas_maximas_semana: atleta?.horasMaximas ?? null,
    ciclo_semanas_de_carga: atleta ? atleta.ciclo : args.grupo.ciclo,
    ctl_inicial: atleta?.ctl ?? null,
    modalidad: atleta?.modalidad ?? "triathlon",
    distancia_referencia: distancia,
    edad_atleta: atleta?.edad ?? null,
    incluye_gimnasio: atleta?.incluyeGimnasio ?? true,
    mezclas_de_zonas: args.mezclasPorBanda[distanceToBand(distancia)],
  };
}
