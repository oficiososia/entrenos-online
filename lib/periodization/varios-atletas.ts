/**
 * varios-atletas.ts — el «grupo» MÍNIMO sin crear todavía el concepto de grupo:
 * clonar un plan a VARIOS atletas y dar de alta una carrera para VARIOS de una
 * vez, con un informe por atleta.
 *
 * El flujo del dueño: hace el plan del atleta modelo y lo reparte. Clonar ya
 * adapta cada entreno al nivel del destino (clone-level-adaptation.ts); lo que
 * faltaba era hacerlo de un gesto y, sobre todo, DECIR qué nivel se usó con
 * cada uno: un atleta sin nivel declarado en una disciplina recibe el nivel
 * representativo (la media de sus otras disciplinas, o 6 si no tiene ninguno),
 * y eso es una decisión de la máquina que el entrenador tiene que leer, no
 * descubrir.
 *
 * PURO salvo `clonarAVarios`, que recibe la función que clona uno (la server
 * action) inyectada: así el bucle y el informe se prueban sin BD.
 */

/** De dónde sale el nivel con el que se adaptó una disciplina. */
export type OrigenDelNivel =
  /** El que tiene declarado el atleta en esa disciplina. */
  | "declarado"
  /** No lo tiene: la media redondeada de sus otras disciplinas. */
  | "media"
  /** No tiene ninguno: el 6 por defecto del motor. */
  | "por_defecto";

export interface NivelUsado {
  disciplina: string;
  nivel: number;
  origen: OrigenDelNivel;
}

/** Lo que el clonado hizo con los niveles de UN atleta. */
export interface InformeNivelClon {
  /** Una entrada por disciplina con entrenos en el plan. */
  niveles: NivelUsado[];
  /** Sesiones cambiadas por su equivalente al nivel del atleta. */
  adaptadas: number;
  /** Sesiones que se quedaron con el entreno original (ya estaban a su nivel o sin equivalente). */
  conservadas: number;
  /** De esas, cuántas por no tener equivalente en la biblioteca (avisado en el plan). */
  sinEquivalente: number;
}

/**
 * Qué nivel se usó en cada disciplina del plan para este atleta, y de dónde
 * salió. PURA. `disciplinas` son las del plan (las que tienen entrenos), en el
 * orden que se quieran enseñar.
 */
export function nivelesUsados(
  disciplinas: readonly string[],
  declarados: Readonly<Partial<Record<string, number>>>,
  fallbackLevelN: number,
): NivelUsado[] {
  const tieneAlguno = Object.values(declarados).some((n) => typeof n === "number" && Number.isFinite(n));
  return [...new Set(disciplinas)].map((disciplina) => {
    const n = declarados[disciplina];
    if (typeof n === "number" && Number.isFinite(n)) return { disciplina, nivel: n, origen: "declarado" as const };
    return { disciplina, nivel: fallbackLevelN, origen: tieneAlguno ? ("media" as const) : ("por_defecto" as const) };
  });
}

const NOMBRE_DISCIPLINA: Record<string, string> = {
  natacion: "natación",
  ciclismo: "bici",
  carrera: "carrera",
  gimnasio: "gimnasio",
};

/**
 * La frase del informe para UN atleta: «nado N7 · bici N5 · carrera sin nivel:
 * usé N6, la media de sus otras disciplinas». PURA.
 */
export function fraseDeNiveles(niveles: readonly NivelUsado[]): string {
  if (niveles.length === 0) return "Sin entrenos de catálogo que adaptar.";
  return niveles
    .map((n) => {
      const d = NOMBRE_DISCIPLINA[n.disciplina] ?? n.disciplina;
      if (n.origen === "declarado") return `${d} N${n.nivel}`;
      if (n.origen === "media") return `${d} sin nivel: usé N${n.nivel}, la media de sus otras disciplinas`;
      return `${d} sin nivel: usé N${n.nivel} por defecto (no tiene ningún nivel)`;
    })
    .join(" · ");
}

/** ¿A este atleta le falta nivel en alguna disciplina del plan? PURA. */
export function leFaltaNivel(informe: InformeNivelClon | null | undefined): boolean {
  return (informe?.niveles ?? []).some((n) => n.origen !== "declarado");
}

/* -------------------------------------------------------------------------- */
/* Clonar a varios                                                             */
/* -------------------------------------------------------------------------- */

export interface ResultadoClonUno {
  ok: boolean;
  /** Plan nuevo, si se creó. */
  planId?: string;
  error?: string;
  informeNivel?: InformeNivelClon | null;
  partesNoCopiadas?: Array<{ parte: string; motivo: string }>;
}

export interface InformeClonAtleta extends ResultadoClonUno {
  athleteId: string;
  nombre: string;
}

/**
 * Clona a cada atleta EN SERIE (cada clon son cientos de filas; en paralelo
 * competirían por la misma conexión y un fallo dejaría el resto a medias sin
 * saber cuál). Un atleta que falla no para a los demás: su fila del informe
 * lleva el error. Sin repetidos.
 */
export async function clonarAVarios(
  athleteIds: readonly string[],
  nombres: ReadonlyMap<string, string>,
  clonarUno: (athleteId: string) => Promise<ResultadoClonUno>,
): Promise<InformeClonAtleta[]> {
  const out: InformeClonAtleta[] = [];
  for (const athleteId of [...new Set(athleteIds)]) {
    const nombre = nombres.get(athleteId) ?? "Atleta";
    try {
      out.push({ athleteId, nombre, ...(await clonarUno(athleteId)) });
    } catch (err) {
      out.push({ athleteId, nombre, ok: false, error: err instanceof Error ? err.message : "Error inesperado." });
    }
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* Una carrera para varios                                                     */
/* -------------------------------------------------------------------------- */

export interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

/** Los datos de la carrera, ya validados por la acción. */
export interface CarreraParaVarios {
  name: string;
  event_date: string;
  priority: string;
  sport: string | null;
  distance: string | null;
  notes: string | null;
  target_ctl: number | null;
  tsb_target_race_day: number;
}

export interface InformeCarreraAtleta {
  athleteId: string;
  estado: "creada" | "ya_la_tenia" | "error";
  error?: string;
}

/**
 * Da de alta la MISMA carrera (A/B/C) para cada atleta: con la carrera
 * compartida, UNA carrera y una participación por atleta. Uno a uno, para que un
 * atleta que falla (RLS, un dato raro) no tumbe a los demás. Si un atleta ya
 * tiene una carrera con el mismo nombre ese mismo día, no se duplica: se dice.
 * Sin plan vinculado (`periodization_id` null): cada plan la enlaza después.
 */
export async function altaDeCarreraParaVarios(
  supabase: SupabaseLike,
  userId: string,
  athleteIds: readonly string[],
  carrera: CarreraParaVarios,
): Promise<InformeCarreraAtleta[]> {
  const ids = [...new Set(athleteIds)];
  const { data: existentes, error: exErr } = await supabase
    .from("athlete_goal_events")
    .select("athlete_id, name, event_date")
    .in("athlete_id", ids)
    .eq("event_date", carrera.event_date);
  const yaTienen = new Set(
    exErr
      ? []
      : ((existentes ?? []) as Array<{ athlete_id: string; name: string }>)
          .filter((e) => e.name.trim().toLowerCase() === carrera.name.trim().toLowerCase())
          .map((e) => e.athlete_id),
  );
  // UNA carrera para todos (carrera compartida, migración 20261014100000):
  // los que van a la misma carrera forman su subgrupo. Sin la migración, la
  // tabla no existe y cada uno lleva su fila como siempre.
  const nuevos = ids.filter((id) => !yaTienen.has(id));
  let carreraId: string | null = null;
  if (nuevos.length > 1) {
    try {
      const { data: c, error: cErr } = await supabase
        .from("carreras")
        .insert({
          coach_id: userId,
          nombre: carrera.name,
          fecha: carrera.event_date,
          deporte: carrera.sport,
          distancia: carrera.distance,
          alta: "participacion",
        })
        .select("id")
        .single();
      if (!cErr && c) carreraId = (c as { id: string }).id;
    } catch {
      carreraId = null;
    }
  }

  const out: InformeCarreraAtleta[] = [];
  for (const athleteId of ids) {
    if (yaTienen.has(athleteId)) {
      out.push({ athleteId, estado: "ya_la_tenia" });
      continue;
    }
    const { error } = await supabase.from("athlete_goal_events").insert({
      athlete_id: athleteId,
      ...carrera,
      ...(carreraId ? { carrera_id: carreraId } : {}),
      created_by: userId,
      periodization_id: null,
    });
    out.push(error ? { athleteId, estado: "error", error: error.message } : { athleteId, estado: "creada" });
  }
  return out;
}
