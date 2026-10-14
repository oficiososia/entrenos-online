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
