/**
 * Crea sesiones completas (`workout_sessions` con sus `session_segments`) a partir de un entreno principal,
 * añadiendo calentamiento y vuelta a la calma (`createSessionFromMain`), y sesiones brick de varias piernas
 * (`createBrickSessionFromMains`).
 * Lo llama lib/ai/tools.ts (tools de propuesta de sesión).
 */
import "server-only";

import { createClient } from "@/lib/supabase/server";
import type { SegmentKind } from "@/lib/sessions/types";
import {
  aggregateBrickHardness,
  leadDisciplineOf,
  sessionDisciplineSplit,
  isBrickSession,
  type BrickSegmentInput,
} from "@/lib/workouts/brick-split";

/* -------------------------------------------------------------------------- */
/* Types                                                                       */
/* -------------------------------------------------------------------------- */

export interface SegmentSummary {
  position: number;
  kind: SegmentKind;
  description: string;
  duration_seconds: number | null;
  duration_minutes: number | null;
  workout_id: number | null;
}

export interface CreateSessionResult {
  session_id: string;
  total_duration_seconds: number;
  segments: SegmentSummary[];
}

export interface CreateSessionInput {
  userId: string;
  disciplineCode: "natacion" | "ciclismo" | "carrera";
  mainWorkoutId: number;
  durationTargetMinutes?: number | null;
  /**
   * Nivel del atleta (1-10). Solo filtra las preparaciones de NATACIÓN, que es
   * donde el calentamiento tiene contenido técnico de carga y un N2 no puede
   * ejecutar con sentido lo que un N8 necesita. En bici y carrera se ignora a
   * propósito: su preparación es un ritual invariante.
   */
  levelN?: number | null;
  /** Nombre opcional para la sesión. Si no llega, se autogenera. */
  sessionName?: string | null;
}

/* -------------------------------------------------------------------------- */
/* Fallback texts (kind='free') por disciplina                                 */
/* -------------------------------------------------------------------------- */

/**
 * Respaldos para cuando el catálogo no tiene ninguna pieza de ese rol.
 *
 * Son los literales DOMINANTES del entrenador en 2025-26, no textos
 * inventados: los de antes contaban los progresivos en metros (`4×80m`) y él
 * los cuenta en segundos. Un respaldo que habla otro idioma es peor que no
 * tenerlo, porque nadie lo revisa.
 */
const FALLBACK_WARMUP: Record<CreateSessionInput["disciplineCode"], string> = {
  natacion: '4x100/15" Z1',
  ciclismo: "20' Z1",
  carrera: "20'Z1",
};

const FALLBACK_COOLDOWN: Record<CreateSessionInput["disciplineCode"], string> = {
  natacion: "200Z1",
  ciclismo: "5' Z1",
  carrera: "5' suaves",
};

/* -------------------------------------------------------------------------- */
/* Bucket de duración para preferir plantillas                                 */
/* -------------------------------------------------------------------------- */

type DurationBucket = "corto" | "medio" | "largo";

function bucketFor(durationMinutes: number | null | undefined): DurationBucket {
  if (durationMinutes == null) return "medio";
  if (durationMinutes <= 45) return "corto";
  if (durationMinutes <= 75) return "medio";
  return "largo";
}

/** Centro aproximado en segundos para cada bucket. Usado como referencia abs(). */
function bucketCenterSeconds(b: DurationBucket): number {
  switch (b) {
    case "corto":
      return 30 * 60;
    case "medio":
      return 60 * 60;
    case "largo":
      return 90 * 60;
  }
}

/* -------------------------------------------------------------------------- */
/* Helpers internos                                                            */
/* -------------------------------------------------------------------------- */

async function disciplineIdFromCode(code: string): Promise<number | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("disciplines")
    .select("id")
    .eq("code", code)
    .maybeSingle();
  return data?.id ?? null;
}

/**
 * `piece_kind` de sus calentamientos COMPUESTOS: la pieza entera tal y como la
 * escribió, con sus N series encadenadas (preparación y, la mitad de las veces,
 * también la activación dentro). Se distingue de `preparation`, que es una
 * pieza PLANA de una sola serie.
 */
const PIEZA_COMPUESTA = "warmup";

interface TemplatePick {
  session_id: string;
  /** Qué cubo ganó. `PIEZA_COMPUESTA` = su calentamiento entero, no un trozo. */
  piece_kind: string | null;
  /**
   * TODAS las series de la pieza, en orden de `position`. Una pieza de
   * calentamiento del entrenador puede tener VARIAS (su calentamiento del
   * 23-12-2025 son 2.000 m en cuatro series). Antes esto era UN solo segmento
   * y las demás series se perdían en silencio al construir la sesión.
   */
  segments: Array<{
    custom_description: string | null;
    duration_seconds: number | null;
    volume_meters: number | null;
    swim_role: string | null;
  }>;
}

/** Banda de tamaño que le toca a la PREPARACIÓN de una sesión de N segundos. */
function sizeBandForSession(targetSeconds: number): "corto" | "medio" | "largo" {
  if (targetSeconds <= 45 * 60) return "corto";
  if (targetSeconds <= 75 * 60) return "medio";
  return "largo";
}

/**
 * Elige una pieza del catálogo del entrenador para un rol concreto.
 *
 * Se selecciona por `piece_kind`, NO por `segment_kind`: preparación y
 * activación comparten segmento `warmup` (es el único valor que admite el
 * check), así que filtrar por ahí las mezclaba y devolvía una activación donde
 * tocaba una preparación.
 *
 * Cada rol tiene su criterio, y son distintos porque los datos lo son
 * (167 pares zona↔calentamiento del histórico, `historico-tpnalisis-zona-
 * calentamiento\`):
 *
 *  - `preparation` — por BANDA DE TAMAÑO. Es el único eje que los datos
 *    sostienen: escala con la duración de la sesión, no con la zona ni con el
 *    nivel (escalar por nivel además del tamaño es contar dos veces la misma
 *    variable, y produce al principiante con más calentamiento que serie).
 *    Pesca en DOS cubos: las piezas planas `preparation` y sus calentamientos
 *    COMPUESTOS (`PIEZA_COMPUESTA`), y prefiere los compuestos. Ver el
 *    comentario de la consulta y `lib/ai/swim/warmup-series.ts`.
 *  - `activation` — por FRECUENCIA HISTÓRICA. No tiene eje: la misma
 *    activación precede a Z5 y a Z8 sin variar. Lo que la cambia es la
 *    plantilla vigente 3-4 semanas, que todavía no modelamos; mientras tanto,
 *    la que más escribe es el default honesto.
 *  - `cooldown` — por duración, y a igualdad, por frecuencia.
 *
 * Devuelve `null` si no hay ninguna pieza de ese rol para esa disciplina.
 */
async function pickTemplateForSegment(
  disciplineId: number,
  pieceKind: "preparation" | "activation" | "cooldown",
  targetSeconds: number,
  levelN?: number | null,
): Promise<TemplatePick | null> {
  const supabase = await createClient();

  // 1) Piezas del catálogo (owner null) de esa disciplina y ese rol.
  //
  // LA PREPARACIÓN PESCA EN DOS CUBOS (arreglado: sus mejores calentamientos
  // no llegaban al motor). Filtrar por `piece_kind = 'preparation'` a secas
  // dejaba FUERA del sorteo las 51 piezas marcadas `warmup` — que son sus
  // calentamientos del histórico recompuestos ENTEROS, con mediana 3 series y
  // 1.600 m. El efecto medido era demoledor: de las 34 piezas de borde de
  // natación que este sorteo podía ver, **las 34 eran de UNA sola serie**
  // (19 preparación + 7 activación + 8 vuelta a la calma, el 100% de cada
  // grupo), mientras las 51 buenas no entraban nunca. De ahí su "no es nada
  // complejo".
  const cubos = pieceKind === "preparation" ? [pieceKind, PIEZA_COMPUESTA] : [pieceKind];
  const { data: tplSessions } = await supabase
    .from("workout_sessions")
    .select(
      "id, piece_kind, total_duration_estimate_s, size_band, historical_uses, level_min, level_max",
    )
    .eq("kind", "template")
    .is("owner_user_id", null)
    .eq("discipline_id", disciplineId)
    .in("piece_kind", cubos);

  const sessions = tplSessions ?? [];
  if (sessions.length === 0) return null;

  // Nivel: una pieza sin rango sirve a cualquiera (bici, carrera y todas las
  // activaciones). Si el filtro deja el conjunto vacío no se descarta todo —
  // mejor una pieza suya de otro grupo que un respaldo genérico.
  const porNivel =
    levelN == null
      ? sessions
      : sessions.filter(
          (s) =>
            s.level_min == null ||
            s.level_max == null ||
            (levelN >= s.level_min && levelN <= s.level_max),
        );
  const base = porNivel.length > 0 ? porNivel : sessions;

  // La preparación se filtra además por banda de tamaño; misma regla de no
  // vaciar el conjunto. Sus 51 piezas compuestas TIENEN `size_band` las 51, así
  // que este filtro las discrimina igual que a las planas.
  const banda = sizeBandForSession(targetSeconds);
  const candidatas =
    pieceKind === "preparation"
      ? (base.filter((s) => s.size_band === banda).length > 0
          ? base.filter((s) => s.size_band === banda)
          : base)
      : base;

  // 2) Segmentos de esas piezas.
  const sessionIds = candidatas.map((s) => s.id);
  const { data: segs } = await supabase
    .from("session_segments")
    .select(
      "session_id, position, segment_kind, custom_description, duration_seconds, volume_meters, swim_role",
    )
    .in("session_id", sessionIds);

  const segments = segs ?? [];
  if (segments.length === 0) return null;

  // Join: map session_id -> total estimate
  const totalById = new Map<string, number | null>();
  const usosById = new Map<string, number>();
  const kindById = new Map<string, string | null>();
  for (const s of candidatas) {
    totalById.set(s.id, s.total_duration_estimate_s);
    usosById.set(s.id, s.historical_uses ?? 0);
    kindById.set(s.id, s.piece_kind ?? null);
  }

  // LA UNIDAD DE ELECCIÓN ES LA PIEZA, NO EL SEGMENTO (arreglado 2026-08-12).
  // Antes se puntuaba segmento a segmento y se devolvía el mejor: de una pieza
  // compuesta entraba UNA serie en la sesión y las otras se perdían sin log.
  // Ahora se agrupa primero por pieza, se puntúa la pieza entera, y la ganadora
  // entra COMPLETA con sus N series en orden.
  const byPiece = new Map<string, typeof segments>();
  for (const seg of segments) {
    const list = byPiece.get(seg.session_id);
    if (list) list.push(seg);
    else byPiece.set(seg.session_id, [seg]);
  }

  // Ordenar por |total - target|, fallback a la SUMA de duration_seconds de sus
  // series (antes era la de un segmento suelto: con varias series se quedaba corta).
  type Scored = {
    pick: TemplatePick;
    score: number;
    /**
     * Desempate. Hace falta porque en NATACIÓN el `score` de la preparación es
     * un EMPATE UNIVERSAL: ninguna pieza de borde de nado tiene duración
     * escrita (0 de 85 la tienen, verificado), así que `reference` es 0 para
     * todas y `|0 - target|` sale idéntico. Sin desempate ganaba la primera que
     * devolviese el Map, o sea el azar.
     *
     * Ordena: (1) su pieza COMPUESTA antes que la plana — es su calentamiento
     * entero tal y como lo escribió, no un trozo; (2) a igualdad, la que más
     * repitió. Los dos criterios son "lo que más se parece a lo que él hace".
     */
    desempate: number;
  };
  const scored: Scored[] = [];
  for (const [sessionId, list] of byPiece) {
    const sorted = list.slice().sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
    const total = totalById.get(sessionId);
    const ownSum = sorted.reduce((acc, s) => acc + (s.duration_seconds ?? 0), 0);
    const reference = total ?? ownSum;
    // En la activación la duración no discrimina (la mayoría no la tiene
    // escrita: el entrenador no prescribe el descanso entre progresivos), así
    // que manda la frecuencia — negada para que ordene igual, de menor a mayor.
    const score =
      pieceKind === "activation"
        ? -(usosById.get(sessionId) ?? 0)
        : Math.abs(reference - targetSeconds);
    const kind = kindById.get(sessionId) ?? null;
    scored.push({
      pick: {
        session_id: sessionId,
        piece_kind: kind,
        segments: sorted.map((seg) => ({
          custom_description: seg.custom_description,
          duration_seconds: seg.duration_seconds,
          volume_meters: seg.volume_meters,
          swim_role: (seg as { swim_role?: string | null }).swim_role ?? null,
        })),
      },
      score,
      desempate:
        (kind === PIEZA_COMPUESTA ? 0 : 1) * 1_000_000 - (usosById.get(sessionId) ?? 0),
    });
  }
  scored.sort((a, b) => a.score - b.score || a.desempate - b.desempate);
  return scored[0]?.pick ?? null;
}

/* -------------------------------------------------------------------------- */
/* Main workout context (para insertar el segmento `main`)                     */
/* -------------------------------------------------------------------------- */

interface MainWorkoutCtx {
  workout_id: number;
  description: string;
  duration_seconds: number | null;
  volume_meters: number | null;
  /** Dureza medida del workout (0-10). `null` si no se ha computado. */
  hardness: number | null;
}

async function fetchMainWorkoutCtx(workoutId: number): Promise<MainWorkoutCtx | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("workouts")
    .select(
      `id, description, hardness,
       workout_blocks (
         target_duration_seconds, target_volume_meters
       )`,
    )
    .eq("id", workoutId)
    .maybeSingle();
  if (!data) return null;
  const block = data.workout_blocks as unknown as {
    target_duration_seconds: number | null;
    target_volume_meters: number | null;
  } | null;
  return {
    workout_id: data.id,
    description: data.description,
    duration_seconds: block?.target_duration_seconds ?? null,
    volume_meters: block?.target_volume_meters ?? null,
    hardness: data.hardness ?? null,
  };
}

/* -------------------------------------------------------------------------- */
/* Public API                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Crea una `workout_sessions` (kind='session') para el coach actual con tres
 * segmentos: warmup (plantilla o fallback) → main (workout_id) → cooldown
 * (plantilla o fallback). La heurística de selección de plantilla usa el
 * bucket de duración del main + cercanía abs() al centro del bucket.
 *
 * Si no hay plantillas para la disciplina/tipo, inserta un segmento `kind='free'`
 * con un texto autogenerado.
 *
 * El nombre por defecto se compone como "Sesión <disciplina> <hh:mm>".
 */
export async function createSessionFromMain(
  input: CreateSessionInput,
): Promise<CreateSessionResult> {
  const { userId, disciplineCode, mainWorkoutId, durationTargetMinutes, levelN, sessionName } =
    input;

  const supabase = await createClient();

  const disciplineId = await disciplineIdFromCode(disciplineCode);
  if (!disciplineId) {
    throw new Error(`Disciplina desconocida: ${disciplineCode}`);
  }

  const main = await fetchMainWorkoutCtx(mainWorkoutId);
  if (!main) {
    throw new Error(`Workout main no encontrado: id=${mainWorkoutId}`);
  }

  const mainMinutes =
    main.duration_seconds != null ? Math.round(main.duration_seconds / 60) : null;
  const targetMinutes = durationTargetMinutes ?? mainMinutes ?? 60;
  const bucket = bucketFor(targetMinutes);
  const targetSecondsForTemplate = bucketCenterSeconds(bucket);

  // Selección de plantillas warmup + cooldown en paralelo.
  // Tres piezas, no dos: el calentamiento del entrenador son DOS actos con
  // criterios distintos — preparación (soltar, escala con el tamaño) y
  // activación (los toques que preparan el trabajo). Su histórico las escribe
  // separadas y por eso el catálogo las guarda separadas.
  const [preparationPick, activationCandidata, cooldownPick] = await Promise.all([
    pickTemplateForSegment(disciplineId, "preparation", targetSecondsForTemplate, levelN),
    pickTemplateForSegment(disciplineId, "activation", targetSecondsForTemplate, levelN),
    pickTemplateForSegment(disciplineId, "cooldown", targetSecondsForTemplate, levelN),
  ]);

  // SI LA PREPARACIÓN YA ES SU CALENTAMIENTO ENTERO, NO SE LE PEGA OTRA
  // ACTIVACIÓN ENCIMA. Sus piezas compuestas traen la activación DENTRO en el
  // 50% de los casos (medido: la última serie de 37 de sus 74 calentamientos
  // es PROG/salidas/Z5+), y en el otro 50% él decidió no ponerla. Añadirle una
  // por fuera sería inventar una decisión suya y, cuando ya la trae, DUPLICAR
  // el trabajo de activación — el mismo error de dosis doble que persigue
  // `enforceSingleSeriesPerBlock`, cometido desde el otro lado.
  const activationPick =
    preparationPick?.piece_kind === PIEZA_COMPUESTA ? null : activationCandidata;

  // 1) Insertar la sesión
  const fallbackName =
    sessionName ??
    `Sesión ${disciplineCode} · ${new Date().toISOString().slice(0, 10)}`;

  // Suma de TODAS las series de cada pieza (una pieza puede traer varias).
  const pieceSeconds = (pick: TemplatePick | null) =>
    (pick?.segments ?? []).reduce((acc, s) => acc + (s.duration_seconds ?? 0), 0);

  const totalEstimate =
    pieceSeconds(preparationPick) +
    pieceSeconds(activationPick) +
    (main.duration_seconds ?? 0) +
    pieceSeconds(cooldownPick);

  const { data: inserted, error: insertSessErr } = await supabase
    .from("workout_sessions")
    .insert({
      name: fallbackName,
      discipline_id: disciplineId,
      owner_user_id: userId,
      kind: "session",
      total_duration_estimate_s: totalEstimate > 0 ? totalEstimate : null,
    })
    .select("id")
    .single();

  if (insertSessErr || !inserted) {
    throw new Error(
      `No se pudo crear la sesión: ${insertSessErr?.message ?? "desconocido"}`,
    );
  }
  const sessionId = inserted.id;

  // 2) Construir los segmentos
  const segmentsToInsert: Array<{
    session_id: string;
    position: number;
    segment_kind: SegmentKind;
    workout_id: number | null;
    custom_description: string | null;
    duration_seconds: number | null;
    volume_meters: number | null;
    swim_role?: string | null;
  }> = [];

  // POSICIÓN CORRELATIVA (antes cableada 1/2/3/4). Una pieza de calentamiento
  // puede traer N series — su calentamiento del 23-12-2025 son cuatro — y con
  // las posiciones fijas la segunda serie pisaba a la activación. El contador
  // recorre todo lo que se inserte, venga de una pieza de una serie o de diez.
  let position = 0;
  const nextPosition = () => ++position;

  /** Vuelca TODAS las series de una pieza elegida, en su orden. */
  const pushPiece = (pick: TemplatePick, segmentKind: SegmentKind) => {
    for (const seg of pick.segments) {
      segmentsToInsert.push({
        session_id: sessionId,
        position: nextPosition(),
        segment_kind: segmentKind,
        workout_id: null,
        custom_description: seg.custom_description,
        duration_seconds: seg.duration_seconds,
        volume_meters: seg.volume_meters,
        // El rol fino (preparación/activación por SERIE) viaja con la serie:
        // sin esto, una pieza compuesta llega a la sesión sin saber cuál de sus
        // series es la que empalma con el principal.
        swim_role: seg.swim_role,
      });
    }
  };

  // Preparación — soltar. `segment_kind` va como "warmup" porque es el único
  // valor que admite el check; el rol fino vive en la pieza (`piece_kind`) y,
  // por serie, en `session_segments.swim_role`.
  if (preparationPick) {
    pushPiece(preparationPick, "warmup");
  } else {
    segmentsToInsert.push({
      session_id: sessionId,
      position: nextPosition(),
      segment_kind: "free",
      workout_id: null,
      custom_description: FALLBACK_WARMUP[disciplineCode],
      duration_seconds: null,
      volume_meters: null,
    });
  }

  // Activación — los toques que preparan el trabajo. Puede no existir: en
  // Z1-Z2 no se pone, y en bici el 73% de sus sesiones no la lleva escrita.
  if (activationPick) {
    pushPiece(activationPick, "warmup");
  }

  // Main
  segmentsToInsert.push({
    session_id: sessionId,
    position: nextPosition(),
    segment_kind: "main",
    workout_id: main.workout_id,
    custom_description: null,
    duration_seconds: main.duration_seconds,
    volume_meters: main.volume_meters,
  });

  // Cooldown
  if (cooldownPick) {
    pushPiece(cooldownPick, "cooldown");
  } else {
    segmentsToInsert.push({
      session_id: sessionId,
      position: nextPosition(),
      segment_kind: "free",
      workout_id: null,
      custom_description: FALLBACK_COOLDOWN[disciplineCode],
      duration_seconds: null,
      volume_meters: null,
    });
  }

  const { error: segErr } = await supabase
    .from("session_segments")
    .insert(segmentsToInsert);

  if (segErr) {
    throw new Error(`No se pudieron crear los segmentos: ${segErr.message}`);
  }

  // 3) Devolver resumen
  const totalSeconds = segmentsToInsert.reduce(
    (acc, s) => acc + (s.duration_seconds ?? 0),
    0,
  );

  const segmentsSummary: SegmentSummary[] = segmentsToInsert.map((s) => ({
    position: s.position,
    kind: s.segment_kind,
    description:
      s.custom_description ??
      (s.segment_kind === "main" ? main.description : ""),
    duration_seconds: s.duration_seconds,
    duration_minutes:
      s.duration_seconds != null ? Math.round(s.duration_seconds / 60) : null,
    workout_id: s.workout_id,
  }));

  return {
    session_id: sessionId,
    total_duration_seconds: totalSeconds,
    segments: segmentsSummary,
  };
}

/* ══════════════════════════════════════════════════════════════════════════ */
/* CONSTRUCTOR DE BRICK — dos mains de disciplinas distintas + transición       */
/* ══════════════════════════════════════════════════════════════════════════ */

/**
 * Un tramo `main` de un brick: la disciplina del tramo + el workout que lo
 * define. El orden en el array es el orden de ejecución (bici→carrera por
 * defecto, pero soporta cualquier par: nado→bici, nado→carrera…).
 */
export interface BrickLeg {
  disciplineCode: CreateSessionInput["disciplineCode"];
  mainWorkoutId: number;
}

export interface CreateBrickSessionInput {
  userId: string;
  /**
   * Las patas del brick EN ORDEN de ejecución. Normalmente 2 (bici→carrera),
   * pero el modelo admite N (bricks con varios cambios del histórico del coach).
   */
  legs: BrickLeg[];
  /** Nombre opcional. Si no llega, se autogenera ("Brick bici→carrera"). */
  sessionName?: string | null;
  /**
   * Coste de la transición T1/T2 en segundos. Decisión del coach (2026-08-08):
   * SUMA SIMPLE — la transición no recarga por sí sola (default 0, alineado con
   * `TRANSITION_COST` de brick-split). Se deja parametrizable por si el coach le
   * da coste en el futuro sin tocar el constructor.
   */
  transitionSeconds?: number | null;
}

export interface CreateBrickSessionResult extends CreateSessionResult {
  /** Disciplina LÍDER (para icono/listado del día) = `leadDisciplineOf`. */
  lead_discipline: string;
  /** `true` si la sesión resultó realmente un brick (≥2 disciplinas). */
  is_brick: boolean;
  /**
   * Dureza AGREGADA del brick vía `aggregateBrickHardness` (max de las mitades
   * +10%, decisión del coach). `null` si ningún main tenía dureza computada.
   */
  brick_hardness: number | null;
}

/** Etiqueta legible de un brick a partir de sus patas: "Brick bici→carrera". */
function brickLabel(legs: BrickLeg[]): string {
  const nombre: Record<CreateSessionInput["disciplineCode"], string> = {
    natacion: "nado",
    ciclismo: "bici",
    carrera: "carrera",
  };
  return `Brick ${legs.map((l) => nombre[l.disciplineCode]).join("→")}`;
}

/**
 * Construye la sesión BRICK REAL: una `workout_sessions` cuyos `session_segments`
 * son, en orden: main de la 1ª disciplina (con SU `discipline_id`) → un segmento
 * `segment_kind='transition'` (el T1/T2, distinto de la FASE `transicion` de
 * Friel) → main de la 2ª disciplina (con SU `discipline_id`). Para N patas se
 * intercala una transición entre cada par consecutivo.
 *
 * DECISIONES DEL COACH aplicadas (2026-08-08) vía los hooks de `brick-split`:
 *  - Cabecera `workout_sessions.discipline_id` = `leadDisciplineOf(split)` — solo
 *    para icono/etiqueta del día; los segmentos llevan su disciplina REAL, y la
 *    carga/horas se reparten por segmento en el plumbing (analysis-queries,
 *    fetch-foto-core) — este constructor NO duplica esa lógica.
 *  - Transición: `duration_seconds = transitionSeconds` (default 0 = suma simple).
 *  - Dureza agregada = `aggregateBrickHardness` (max de las mitades +10%),
 *    devuelta en el resultado (no hay columna de dureza en `workout_sessions`;
 *    el plumbing la recalcula por segmento cuando la necesita).
 *
 * A diferencia de `createSessionFromMain`, un brick NO envuelve en preparación /
 * activación / vuelta a la calma: cada main ya trae su propia estructura, y el
 * valor del brick es el ENCADENADO limpio de las dos disciplinas con la
 * transición entre medias.
 */
export async function createBrickSessionFromMains(
  input: CreateBrickSessionInput,
): Promise<CreateBrickSessionResult> {
  const { userId, legs, sessionName } = input;
  const transitionSeconds = input.transitionSeconds ?? 0;

  if (legs.length < 2) {
    throw new Error(
      `Un brick necesita al menos 2 patas de disciplinas distintas; recibí ${legs.length}.`,
    );
  }

  const supabase = await createClient();

  // 1) Resolver disciplina→id y contexto de cada main, en paralelo.
  const disciplineIds = await Promise.all(
    legs.map((l) => disciplineIdFromCode(l.disciplineCode)),
  );
  legs.forEach((l, i) => {
    if (!disciplineIds[i]) {
      throw new Error(`Disciplina desconocida en la pata ${i + 1}: ${l.disciplineCode}`);
    }
  });

  const mains = await Promise.all(legs.map((l) => fetchMainWorkoutCtx(l.mainWorkoutId)));
  mains.forEach((m, i) => {
    if (!m) {
      throw new Error(`Workout main no encontrado en la pata ${i + 1}: id=${legs[i].mainWorkoutId}`);
    }
  });

  // 2) Reparto por disciplina (para líder) usando la primitiva pura. La
  //    transición hereda la disciplina de la sesión (discipline_id null); su
  //    coste, si lo hay, NO se atribuye a ninguna disciplina en el split.
  const splitInput: BrickSegmentInput[] = mains.map((m, i) => ({
    disciplineCode: legs[i].disciplineCode,
    durationSeconds: m!.duration_seconds,
    volumeMeters: m!.volume_meters,
  }));
  // La disciplina de la SESIÓN (fallback de herencia) es la de arranque: la 1ª
  // pata. El split la usa solo para segmentos sin disciplina (aquí ninguno de
  // los mains la omite; la transición sí heredará esta).
  const startCode = legs[0].disciplineCode;
  const split = sessionDisciplineSplit(splitInput, startCode);
  const leadCode = leadDisciplineOf(split) ?? startCode;
  const leadDisciplineId =
    disciplineIds[legs.findIndex((l) => l.disciplineCode === leadCode)] ??
    disciplineIds[0]!;

  // Dureza agregada del brick (max de las mitades +10%). Solo con las mitades
  // que tienen dureza computada; null si ninguna la tiene.
  const halves = mains
    .map((m) => m!.hardness)
    .filter((h): h is number => h != null);
  const brickHardness = halves.length > 0 ? aggregateBrickHardness(halves) : null;

  // 3) Insertar la sesión (cabecera con la disciplina LÍDER).
  const name = sessionName ?? brickLabel(legs);
  const mainsSeconds = mains.reduce((acc, m) => acc + (m!.duration_seconds ?? 0), 0);
  const transitionsTotal = transitionSeconds * (legs.length - 1);
  const totalEstimate = mainsSeconds + transitionsTotal;

  const { data: inserted, error: insertSessErr } = await supabase
    .from("workout_sessions")
    .insert({
      name,
      discipline_id: leadDisciplineId,
      owner_user_id: userId,
      kind: "session",
      total_duration_estimate_s: totalEstimate > 0 ? totalEstimate : null,
    })
    .select("id")
    .single();

  if (insertSessErr || !inserted) {
    throw new Error(
      `No se pudo crear la sesión brick: ${insertSessErr?.message ?? "desconocido"}`,
    );
  }
  const sessionId = inserted.id;

  // 4) Segmentos: main(disc1) → transition → main(disc2) → … Cada main lleva su
  //    discipline_id REAL; la transición lo deja null (hereda la líder).
  const segmentsToInsert: Array<{
    session_id: string;
    position: number;
    segment_kind: SegmentKind;
    workout_id: number | null;
    discipline_id: number | null;
    custom_description: string | null;
    duration_seconds: number | null;
    volume_meters: number | null;
  }> = [];

  const nombreDisc: Record<CreateSessionInput["disciplineCode"], string> = {
    natacion: "nado",
    ciclismo: "bici",
    carrera: "carrera",
  };

  let position = 1;
  for (let i = 0; i < legs.length; i++) {
    const m = mains[i]!;
    // Main de esta pata, con SU disciplina.
    segmentsToInsert.push({
      session_id: sessionId,
      position: position++,
      segment_kind: "main",
      workout_id: m.workout_id,
      discipline_id: disciplineIds[i]!,
      custom_description: null,
      duration_seconds: m.duration_seconds,
      volume_meters: m.volume_meters,
    });

    // Transición ENTRE patas (no tras la última). `segment_kind='transition'` es
    // el T1/T2 intra-brick (kind de la tabla), distinto de la FASE 'transicion'.
    // Hereda la disciplina de la sesión (discipline_id = null).
    if (i < legs.length - 1) {
      const from = nombreDisc[legs[i].disciplineCode];
      const to = nombreDisc[legs[i + 1].disciplineCode];
      segmentsToInsert.push({
        session_id: sessionId,
        position: position++,
        segment_kind: "transition",
        workout_id: null,
        discipline_id: null,
        custom_description: `Transición ${from}→${to}`,
        duration_seconds: transitionSeconds > 0 ? transitionSeconds : null,
        volume_meters: null,
      });
    }
  }

  const { error: segErr } = await supabase
    .from("session_segments")
    .insert(segmentsToInsert);

  if (segErr) {
    throw new Error(`No se pudieron crear los segmentos del brick: ${segErr.message}`);
  }

  // 5) Resumen. `isBrickSession` sobre el reparto efectivo confirma que salió un
  //    brick real (≥2 disciplinas distintas entre los segmentos).
  const totalSeconds = segmentsToInsert.reduce(
    (acc, s) => acc + (s.duration_seconds ?? 0),
    0,
  );

  const segmentsSummary: SegmentSummary[] = segmentsToInsert.map((s) => {
    // Para la descripción de un `main` recuperamos su contexto por workout_id.
    const mainCtx =
      s.segment_kind === "main"
        ? mains.find((m) => m!.workout_id === s.workout_id) ?? null
        : null;
    return {
      position: s.position,
      kind: s.segment_kind,
      description: s.custom_description ?? mainCtx?.description ?? "",
      duration_seconds: s.duration_seconds,
      duration_minutes:
        s.duration_seconds != null ? Math.round(s.duration_seconds / 60) : null,
      workout_id: s.workout_id,
    };
  });

  return {
    session_id: sessionId,
    total_duration_seconds: totalSeconds,
    segments: segmentsSummary,
    lead_discipline: leadCode,
    is_brick: isBrickSession(splitInput, startCode),
    brick_hardness: brickHardness,
  };
}
