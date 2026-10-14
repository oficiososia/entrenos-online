/**
 * carreras-efectivas.ts — EL ÚNICO RESOLVEDOR de «a qué carreras va un
 * atleta» y, con la misma regla, «quién va a cada carrera» (el subgrupo de
 * una carrera). Puro: sin BD, sin reloj, sin imports de servidor.
 *
 * ── LA REGLA (decisión del dueño, 14-oct-2026) ──────────────────────────────
 * «Cada uno pueda tener objetivos A, y si varios tienen el mismo, puedan tener
 * el mismo entrenamiento.» Por eso las carreras de un atleta son
 *
 *     las de su GRUPO  ∪  las SUYAS
 *
 * y no «o»: un atleta del grupo Adarraga con su propio Campeonato de España
 * tiene la liga del grupo MÁS su campeonato. Sin duplicar:
 *   · si él tiene participación propia en una carrera del grupo, cuenta la
 *     suya (su prioridad, su plan, sus notas): es lo más específico;
 *   · si tiene una BAJA en una carrera del grupo (`participa = false`), esa
 *     no cuenta para él — y se devuelve en `noVa` para ENSEÑARLA, nunca para
 *     esconderla;
 *   · sin el modelo de carrera (migración 20261014100000 sin aplicar, las
 *     filas no traen `carrera_id`), «la misma carrera» es el mismo día y el
 *     mismo nombre, o el mismo día si la suya está vinculada a un plan (la
 *     regla de antes para la carrera del plan).
 * La excepción `objetivos_propios` de la pertenencia significa ahora «NO
 * HEREDA las carreras del grupo»: la marca el entrenador a propósito, y
 * entonces cuentan solo las suyas.
 *
 * Por encima queda lo que el entrenador fija EN UN PLAN (la carrera vinculada
 * con `periodization_id`): eso lo resuelve `selectPlanTargetEvent` sobre la
 * lista que sale de aquí.
 *
 * ── QUIÉN LO USA ────────────────────────────────────────────────────────────
 *   · `lib/carreras/leer-carreras.ts` (lectura de BD de un atleta o de
 *     varios), por la que pasan el motor (alta, Foto, volumen, reserva del día
 *     de carrera, taper/transición vía selectPlanTargetEvent, diales,
 *     re-siembra, ATP), el copiloto y el MCP, el roster y las fichas.
 *   · `subgruposPorCarrera` (abajo): el calendario de carreras y el plan del
 *     grupo («solo para los que van a X»).
 */

/** De dónde sale una carrera que cuenta para un atleta. */
export type OrigenDeCarrera = "propia" | "grupo";

/** Lo mínimo de una participación que hace falta para resolver. */
export interface FilaDeParticipacion {
  id?: string | null;
  carrera_id?: string | null;
  /** false = baja explícita de una carrera del grupo. Sin columna = true. */
  participa?: boolean | null;
  periodization_id?: string | null;
  event_date?: string | null;
  name?: string | null;
}

/** Lo mínimo del grupo para nombrarlo. */
export interface GrupoDeCarreras {
  id: string;
  nombre: string;
  color: string;
}

export interface EntradaCarrerasEfectivas<T> {
  /** El grupo del atleta, o null. */
  grupo: GrupoDeCarreras | null;
  /** Excepción `objetivos_propios`: no hereda las carreras del grupo. */
  noHereda: boolean;
  /** Sus participaciones (incluidas las bajas). */
  propias: readonly T[];
  /** Las participaciones de su grupo. */
  delGrupo: readonly T[];
}

export interface CarrerasResueltas<T> {
  /** Las que cuentan. Sin heredadas, en el orden de entrada; con heredadas, por fecha. */
  eventos: T[];
  /** De `eventos`, las que vienen del grupo. */
  heredadas: T[];
  /** Carreras del grupo a las que NO va (baja explícita). Para enseñarlas. */
  noVa: T[];
  /** Carreras del grupo que no hereda por la excepción. Para enseñarlas. */
  sinHeredar: T[];
}

function normalizarNombre(n: string | null | undefined): string {
  return (n ?? "").trim().toLocaleLowerCase("es");
}

function porFecha<T extends FilaDeParticipacion>(a: T, b: T): number {
  return (a.event_date ?? "").localeCompare(b.event_date ?? "");
}

/** ¿Es `propia` la misma carrera que `delGrupo`? */
export function esLaMismaCarrera(propia: FilaDeParticipacion, delGrupo: FilaDeParticipacion): boolean {
  if (propia.carrera_id && delGrupo.carrera_id) return propia.carrera_id === delGrupo.carrera_id;
  // Sin el modelo de carrera: mismo día y (mismo nombre, o la suya es la de un plan).
  if (!propia.event_date || propia.event_date !== delGrupo.event_date) return false;
  return propia.periodization_id != null || normalizarNombre(propia.name) === normalizarNombre(delGrupo.name);
}

/** Las carreras que cuentan para UN atleta. PURA. */
export function carrerasEfectivas<T extends FilaDeParticipacion>(e: EntradaCarrerasEfectivas<T>): CarrerasResueltas<T> {
  const van = e.propias.filter((p) => p.participa !== false);
  const bajas = e.propias.filter((p) => p.participa === false);
  if (!e.grupo) return { eventos: [...van], heredadas: [], noVa: [], sinHeredar: [] };
  if (e.noHereda) return { eventos: [...van], heredadas: [], noVa: [], sinHeredar: [...e.delGrupo] };

  const heredadas: T[] = [];
  const noVa: T[] = [];
  for (const g of e.delGrupo) {
    if (g.participa === false) continue; // una fila de grupo nunca es baja (CHECK); defensivo
    if (bajas.some((b) => esLaMismaCarrera(b, g))) {
      noVa.push(g);
      continue;
    }
    if (van.some((p) => esLaMismaCarrera(p, g))) continue; // cuenta la suya
    heredadas.push(g);
  }
  // Sin heredadas, el orden de entrada (el de siempre, bit a bit, para quien
  // desempate por orden); con heredadas, por fecha (orden estable).
  const eventos = heredadas.length > 0 ? [...van, ...heredadas].sort(porFecha) : [...van];
  return { eventos, heredadas, noVa, sinHeredar: [] };
}

/* -------------------------------------------------------------------------- */
/* El subgrupo de cada carrera (la misma regla, al revés)                      */
/* -------------------------------------------------------------------------- */

/** Una participación con su dueño, como la lee el calendario. */
export interface ParticipacionDeCalendario extends FilaDeParticipacion {
  id: string;
  carrera_id: string;
  athlete_id: string | null;
  group_id: string | null;
  priority: string;
}

/** La pertenencia de un atleta a su grupo, lo justo para heredar. */
export interface PertenenciaDeCalendario {
  athleteId: string;
  groupId: string;
  /** Excepción `objetivos_propios`: no hereda las carreras del grupo. */
  noHereda: boolean;
}

export interface QuienVa {
  athleteId: string;
  /** «propia» = apuntado él; «grupo» = la hereda de su grupo. */
  via: OrigenDeCarrera;
  /** La prioridad que cuenta para él (la suya si está apuntado; la del grupo si la hereda). */
  prioridad: "A" | "B" | "C";
  /** Su participación (si va «propia») o la del grupo (si la hereda). */
  participacionId: string;
  grupoId: string | null;
}

export interface QuienNoVa {
  athleteId: string;
  grupoId: string;
  motivo: "baja" | "no_hereda";
  /** La participación de baja (para «volver a apuntarle»). null si es por la excepción. */
  participacionId: string | null;
}

export interface SubgrupoDeCarrera {
  van: QuienVa[];
  noVan: QuienNoVa[];
  /** Grupos apuntados a la carrera. */
  grupos: string[];
}

function prioridad(p: string): "A" | "B" | "C" {
  return p === "A" || p === "B" ? p : "C";
}

/**
 * Quién va a cada carrera: el subgrupo de una carrera son los atletas para los
 * que esa carrera CUENTA según `carrerasEfectivas` (misma función: lo que se
 * ve en el calendario es lo que lee el motor). PURA.
 */
export function subgruposPorCarrera(
  participaciones: readonly ParticipacionDeCalendario[],
  pertenencias: readonly PertenenciaDeCalendario[],
): Map<string, SubgrupoDeCarrera> {
  const propiasDe = new Map<string, ParticipacionDeCalendario[]>();
  const delGrupoDe = new Map<string, ParticipacionDeCalendario[]>();
  for (const p of participaciones) {
    if (p.athlete_id) propiasDe.set(p.athlete_id, [...(propiasDe.get(p.athlete_id) ?? []), p]);
    else if (p.group_id) delGrupoDe.set(p.group_id, [...(delGrupoDe.get(p.group_id) ?? []), p]);
  }
  const grupoDe = new Map(pertenencias.map((m) => [m.athleteId, m] as const));
  const atletas = new Set<string>([...propiasDe.keys(), ...pertenencias.filter((m) => delGrupoDe.has(m.groupId)).map((m) => m.athleteId)]);

  const out = new Map<string, SubgrupoDeCarrera>();
  const de = (carreraId: string): SubgrupoDeCarrera => {
    let s = out.get(carreraId);
    if (!s) {
      s = { van: [], noVan: [], grupos: [] };
      out.set(carreraId, s);
    }
    return s;
  };
  for (const [groupId, filas] of delGrupoDe) for (const f of filas) de(f.carrera_id).grupos.push(groupId);

  for (const athleteId of [...atletas].sort()) {
    const m = grupoDe.get(athleteId) ?? null;
    const propias = propiasDe.get(athleteId) ?? [];
    const delGrupo = m ? (delGrupoDe.get(m.groupId) ?? []) : [];
    const r = carrerasEfectivas({
      grupo: m ? { id: m.groupId, nombre: "", color: "" } : null,
      noHereda: m?.noHereda ?? false,
      propias,
      delGrupo,
    });
    const heredadas = new Set(r.heredadas);
    for (const ev of r.eventos) {
      de(ev.carrera_id).van.push({
        athleteId,
        via: heredadas.has(ev) ? "grupo" : "propia",
        prioridad: prioridad(ev.priority),
        participacionId: ev.id,
        grupoId: m?.groupId ?? null,
      });
    }
    for (const g of r.noVa) {
      const baja = propias.find((p) => p.participa === false && esLaMismaCarrera(p, g)) ?? null;
      de(g.carrera_id).noVan.push({ athleteId, grupoId: m!.groupId, motivo: "baja", participacionId: baja?.id ?? null });
    }
    for (const g of r.sinHeredar) {
      if (propias.some((p) => p.participa !== false && esLaMismaCarrera(p, g))) continue; // apuntado él: va
      de(g.carrera_id).noVan.push({ athleteId, grupoId: m!.groupId, motivo: "no_hereda", participacionId: null });
    }
  }
  return out;
}
