/**
 * semanas-del-equipo.ts — LA TABLA DEL EQUIPO (la vista Temporada de `/athletes`), sin BD y
 * sin pantalla: una fila por atleta, una columna por semana (el lunes), y en
 * cada celda la LETRA del tipo de semana y las HORAS de esa semana (`C 10,5`).
 *
 * NO HAY UN SEGUNDO CALCULADOR. El tipo y las horas de cada semana salen del
 * MISMO código que pinta el mapa de temporada del atleta
 * (`/athletes/[id]/temporada`): del plan guardado a un borrador
 * (`borradorDesdeGuardado`) y de ahí al mapa con la composición ÚNICA que usa
 * esa pantalla (`mapaDelBorrador`, con el atleta «viendo como» él mismo); el tipo que se enseña lo elige
 * `tipoDeSemanaDelMapa`, como en la fila «Tipo» del mapa. Lo único que esta
 * tabla NO pide es la forma (CTL de partida) ni la mezcla de zonas: solo
 * mueven el TSS y los avisos, nunca las horas ni el tipo, y leerlos costaría
 * una consulta de CTL por atleta.
 *
 * Qué hay en cada fila:
 *   · los planes del atleta que están en marcha o por empezar (los que lee
 *     `equipo-queries.ts`); si hay varios, sus semanas se juntan en la misma
 *     fila (un plan no pisa a otro: no se solapan, y si lo hicieran gana el
 *     que empieza después);
 *   · el plan que se abre al tocar al atleta: el que cubre hoy o, si no hay,
 *     el que empieza antes;
 *   · sin plan, la fila existe igual, vacía, con su «Planificar».
 * (Los atletas de prueba no llegan: los quita la lectura antes de leer planes.)
 *
 * Lo llaman `equipo-queries.ts` (la lectura) y la pantalla
 * (`components/periodization/equipo/tabla-del-equipo.tsx`); lo prueba
 * `semanas-del-equipo.test.ts`. Puro: sin reloj (`hoy` entra), sin React.
 */

import { borradorDesdeGuardado, type EstructuraGuardada } from "@/lib/periodization/mapa-temporada/cambios-de-bloques";
import { nombreDeBloque } from "@/lib/periodization/mapa-temporada/borrador";
import { tipoDeSemanaDelMapa } from "@/lib/periodization/mapa-temporada/descargas";
import { mapaDelBorrador, SIN_MEZCLAS, type AtletaParaElMapa } from "@/lib/periodization/mapa-temporada/fuente";
import { lunesDe, semanasDeLaTemporada } from "@/lib/periodization/mapa-temporada/temporada";
import type { MiniSemanaDelBloque } from "@/lib/periodization/mini-semana";
import type { MicrocycleType } from "@/lib/planning/peak-weeks";

/** Un plan del atleta tal como lo necesita la tabla. */
export interface PlanParaElEquipo {
  id: string;
  nombre: string;
  inicio: string;
  fin: string;
  /** Sus bloques y semanas, en la forma del mapa (`leerEstructuraGuardada`). */
  guardado: EstructuraGuardada;
  /**
   * El atleta tal como lo ve ESTE plan, en la forma del mapa (`atletaDelMapa`):
   * su ciclo de recuperación depende del plan (`recovery_cycle_weeks_override`),
   * así que hay uno por plan.
   */
  atleta: AtletaParaElMapa;
  /** Las mini semanas de sus bloques (fail-soft): para que el TSS previsto cuadre con el mapa del plan. */
  miniSemanas?: ReadonlyArray<MiniSemanaDelBloque> | null;
}

export interface CeldaDelEquipo {
  /** Lunes de la semana (la clave de la celda). */
  lunes: string;
  /** El tipo de semana del mapa (`null` si ningún deporte entra esa semana). */
  tipo: MicrocycleType | null;
  /** Horas de la semana, las del mapa (`SemanaMapa.horas_total`). */
  horas: number;
  /** Nombre del bloque (`nombreDeBloque`): su objetivo o «Bloque N». */
  bloque: string;
  /** Primera semana de su bloque: la tabla marca ahí la regla vertical y escribe el nombre del bloque. */
  inicioDeBloque: boolean;
  planId: string;
}

export interface FilaDelEquipo {
  atleta: { id: string; nombre: string };
  /** Su grupo, si está en uno. */
  grupo: { id: string; nombre: string } | null;
  planes: Array<{ id: string; nombre: string; inicio: string; fin: string }>;
  /** El plan que abre «tocar al atleta»; `null` = sin plan. */
  planAbierto: { id: string; nombre: string } | null;
  /** Por lunes. */
  celdas: Record<string, CeldaDelEquipo>;
  /**
   * Los bloques de sus planes en marcha o por venir, tal como se guardaron
   * (la Temporada del equipo pinta con ellos sus barras del año,
   * lib/temporada/equipo.ts).
   */
  bloques: Array<{ inicio: string; fin: string; phase_code: string | null; objetivo: string | null }>;
  /** Sus carreras (las efectivas, de todos sus planes y sin plan): las marcas A/B/C del año. */
  carreras: Array<{ nombre: string; fecha: string; prioridad: "A" | "B" | "C" }>;
}


/**
 * Las celdas de UN plan del atleta: el mapa del plan (el mismo cálculo que
 * pinta `/athletes/[id]/temporada`) recortado a las semanas del plan.
 */
export function celdasDelPlan(plan: PlanParaElEquipo): CeldaDelEquipo[] {
  const atleta = plan.atleta;
  const borrador = borradorDesdeGuardado(plan.guardado, atleta.ciclo);
  const mapa = mapaDelBorrador({
    borrador,
    atleta,
    grupo: { horas: atleta.horas, ciclo: atleta.ciclo },
    carrerasDelGrupo: atleta.carreras,
    mezclasPorBanda: SIN_MEZCLAS,
    miniSemanas: plan.miniSemanas ?? null,
  });
  const out: CeldaDelEquipo[] = [];
  let previo: number | null = null;
  for (const s of [...mapa.semanas].sort((a, b) => a.inicio.localeCompare(b.inicio))) {
    // Las semanas fuera de los bloques (la transición de una carrera tras el
    // plan) no son del plan: en el mapa salen «sin plan».
    if (s.bloque == null) {
      previo = null;
      continue;
    }
    out.push({
      lunes: s.inicio,
      tipo: tipoDeSemanaDelMapa(s),
      horas: s.horas_total,
      bloque: nombreDeBloque(borrador, s.bloque),
      inicioDeBloque: previo !== s.bloque,
      planId: plan.id,
    });
    previo = s.bloque;
  }
  return out;
}

/** El plan que se abre al tocar al atleta: el que cubre hoy; si no, el que empieza antes. */
export function planParaAbrir<T extends { inicio: string; fin: string }>(planes: readonly T[], hoy: string): T | null {
  const lista = [...planes].sort((a, b) => a.inicio.localeCompare(b.inicio));
  return lista.find((p) => p.inicio <= hoy && p.fin >= hoy) ?? lista[0] ?? null;
}

/** La fila de un atleta con sus planes. */
export function filaDelEquipo(args: AtletaConPlanes & { hoy: string }): FilaDelEquipo {
  const { planes, hoy } = args;
  const celdas: Record<string, CeldaDelEquipo> = {};
  for (const plan of [...planes].sort((a, b) => a.inicio.localeCompare(b.inicio))) {
    for (const c of celdasDelPlan(plan)) celdas[c.lunes] = c;
  }
  const abierto = planParaAbrir(planes, hoy);
  return {
    atleta: { id: args.id, nombre: args.nombre },
    grupo: args.grupo,
    planes: planes.map((p) => ({ id: p.id, nombre: p.nombre, inicio: p.inicio, fin: p.fin })),
    planAbierto: abierto ? { id: abierto.id, nombre: abierto.nombre } : null,
    celdas,
    bloques: planes.flatMap((p) =>
      p.guardado.bloques.map((b) => ({ inicio: b.inicio, fin: b.fin, phase_code: b.phase_code, objetivo: b.objetivo })),
    ),
    carreras: (args.carreras ?? planes[0]?.atleta.carreras ?? []).map((c) => ({ nombre: c.nombre, fecha: c.fecha, prioridad: c.prioridad })),
  };
}

/** Una entrada de la lectura: el atleta, su grupo y sus planes en marcha o por empezar. */
export interface AtletaConPlanes {
  id: string;
  nombre: string;
  grupo: { id: string; nombre: string } | null;
  planes: readonly PlanParaElEquipo[];
  /** Sus carreras aunque no tenga plan (ausente = las del atleta de su primer plan). */
  carreras?: ReadonlyArray<{ nombre: string; fecha: string; prioridad: "A" | "B" | "C" }>;
}

/**
 * Todas las filas del equipo, en el orden de la pantalla: los atletas de cada
 * grupo juntos (grupos por nombre; los que no tienen grupo, al final) y, dentro,
 * por nombre. Los atletas de prueba ya llegan quitados: los quita la lectura
 * (`equipo-queries.ts`) ANTES de leer sus planes.
 */
export function construirEquipo(args: { atletas: readonly AtletaConPlanes[]; hoy: string }): FilaDelEquipo[] {
  return args.atletas
    .map((a) => filaDelEquipo({ ...a, hoy: args.hoy }))
    .sort((a, b) => {
      if (a.grupo && !b.grupo) return -1;
      if (!a.grupo && b.grupo) return 1;
      const porGrupo = (a.grupo?.nombre ?? "").localeCompare(b.grupo?.nombre ?? "", "es");
      return porGrupo !== 0 ? porGrupo : a.atleta.nombre.localeCompare(b.atleta.nombre, "es");
    });
}

/** Las filas por grupo, en su orden; `grupo = null` es «sin grupo» y solo hay una sección así si también hay grupos. */
export function seccionesPorGrupo(filas: readonly FilaDelEquipo[]): Array<{ grupo: { id: string; nombre: string } | null; filas: FilaDelEquipo[] }> {
  const out: Array<{ grupo: { id: string; nombre: string } | null; filas: FilaDelEquipo[] }> = [];
  for (const f of filas) {
    const ultima = out[out.length - 1];
    if (ultima && (ultima.grupo?.id ?? null) === (f.grupo?.id ?? null)) ultima.filas.push(f);
    else out.push({ grupo: f.grupo, filas: [f] });
  }
  return out;
}

/** Semanas que se ven como poco, de la primera con plan (la temporada: medio año). */
export const SEMANAS_MINIMAS_DEL_EQUIPO = 26;

/**
 * Las columnas: los lunes de la primera semana con plan a la última, y como
 * poco `SEMANAS_MINIMAS_DEL_EQUIPO` (sin ningún plan, desde la semana de hoy).
 * La semana de HOY entra siempre, aunque los planes empiecen después o hayan
 * acabado: es la referencia de la tabla (su columna va marcada).
 */
export function columnasDelEquipo(filas: readonly FilaDelEquipo[], hoy: string): string[] {
  const lunes = new Set<string>([lunesDe(hoy)]);
  for (const f of filas) for (const l of Object.keys(f.celdas)) lunes.add(l);
  const ordenados = [...lunes].sort();
  const desde = ordenados[0]!;
  return semanasDeLaTemporada({
    semanasDelPlan: ordenados.map((l) => ({ lunes: l, bloque: 0 })),
    inicioDelPlan: desde,
    carreras: [],
    semanasMinimas: SEMANAS_MINIMAS_DEL_EQUIPO,
  }).map((s) => s.lunes);
}
