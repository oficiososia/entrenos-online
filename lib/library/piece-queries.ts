/**
 * Lectura de la ficha de una pieza de la biblioteca (`fetchPieceDetail`, `fetchPieceName`,
 * `fetchFamiliasQueUsanLaPieza`) con sus series, para la ruta /library/piezas/[sessionId].
 * Lo llaman app/(app)/library/piezas/[sessionId]/page.tsx y su layout.tsx.
 * Está separado de lib/library/queries.ts, que es un fichero grande en el que se añadió este módulo sin tocarlo.
 */
import "server-only";

import { createClient } from "@/lib/supabase/server";

import {
  readPieceProvenance,
  type PieceProvenance,
} from "@/lib/library/piece-provenance";
import { isSwimRole, type SwimRole } from "@/lib/library/piece-series-order";

/**
 * LA PIEZA CON SUS N SERIES — lectura de la ficha `/library/piezas/[sessionId]`.
 *
 * POR QUÉ UNA SOLA RUTA PARA LAS CUATRO PESTAÑAS: Calentamientos, Vueltas a la
 * calma, Sesiones y Transiciones pintan tarjetas de la MISMA tabla
 * (`workout_sessions`), con el mismo hijo (`session_segments` ordenado por
 * `position`). Lo que cambia entre pestañas es cómo se FILTRA la lista, no qué
 * es cada fila. Por eso no hay cuatro rutas de detalle: hay una, y la etiqueta
 * de arriba sale de `piece_kind`.
 *
 * NO se toca `lib/library/queries.ts` (fichero grande, en curso por otro
 * trabajo) — este módulo es aditivo y solo lo consume la ficha nueva.
 *
 * QUÉ NO ENTRA AQUÍ: `workout_blocks`. Un bloque principal ya tiene su ficha
 * (`/library/blocks/[blockId]`, otra tabla, id numérico) y su propio banco de
 * trabajo. Esta ruta es para las piezas que viven en `workout_sessions`.
 */

/** Valores del CHECK `workout_sessions_piece_kind_check`. */
export type PieceKindCode =
  | "warmup"
  | "preparation"
  | "activation"
  | "main_block"
  | "cooldown"
  | "transition"
  | "full_session";

/** Valores del CHECK `session_segments_segment_kind_check`. */
export type SegmentKindCode =
  | "warmup"
  | "main"
  | "cooldown"
  | "transition"
  | "free";

export const PIECE_KIND_LABELS: Record<PieceKindCode, string> = {
  warmup: "Calentamiento",
  preparation: "Preparación",
  activation: "Activación",
  main_block: "Bloque principal",
  cooldown: "Vuelta a la calma",
  transition: "Transición",
  full_session: "Sesión completa",
};

export const SEGMENT_KIND_LABELS: Record<SegmentKindCode, string> = {
  warmup: "Calentamiento",
  main: "Principal",
  cooldown: "Vuelta a la calma",
  transition: "Transición",
  free: "Libre",
};

/** Cuántos chips de bloque pinta la ficha como mucho, por papel. */
const MAX_CHIPS_DE_BLOQUE = 24;

export function asPieceKind(v: string | null | undefined): PieceKindCode | null {
  return v != null && v in PIECE_KIND_LABELS ? (v as PieceKindCode) : null;
}

/**
 * Los cuatro `piece_kind` que la puerta `guardar_series_de_pieza_compartida`
 * acepta — los mismos, y en el mismo orden, que su cláusula `in (...)` y que la
 * de `renombrar_pieza_de_calentamiento`. Son las 111 piezas compartidas de hoy.
 *
 * `main_block`, `transition` y `full_session` quedan FUERA a propósito: una
 * sesión completa compartida no es una pieza, y abrirle la escritura no es lo
 * que él pidió. Si esta lista y la de la función divergen, la pantalla ofrece
 * un formulario que la base de datos rechaza — por eso el número está aquí y no
 * repartido.
 */
const PIECE_KINDS_EDITABLES_COMPARTIDAS = new Set<PieceKindCode>([
  "warmup",
  "preparation",
  "activation",
  "cooldown",
]);

export function asSegmentKind(
  v: string | null | undefined,
): SegmentKindCode | null {
  return v != null && v in SEGMENT_KIND_LABELS ? (v as SegmentKindCode) : null;
}

export interface PieceSeries {
  /** `session_segments.id` (uuid). */
  id: string;
  position: number;
  segmentKind: SegmentKindCode;
  /** Notación de la serie. `null` solo cuando la serie referencia un `workout`. */
  text: string | null;
  durationSeconds: number | null;
  volumeMeters: number | null;
  notes: string | null;
  swimRole: SwimRole | null;
  /**
   * Cuando la serie NO es texto libre sino una referencia a un entreno del
   * catálogo (`session_segments.workout_id`). Su notación es del entreno, no de
   * la serie: se enseña, pero no se reescribe desde aquí.
   */
  workout: { id: number; description: string | null } | null;
}

export interface PieceDetail {
  id: string;
  name: string;
  /** `session` | `template`. */
  kind: string;
  pieceKind: PieceKindCode | null;
  notes: string | null;
  disciplineCode: string | null;
  disciplineName: string | null;
  totalDurationEstimateS: number | null;
  historicalUses: number | null;
  sizeBand: string | null;
  levelMin: number | null;
  levelMax: number | null;
  /** `true` cuando `owner_user_id IS NULL`: la pieza es del catálogo compartido. */
  isCanonical: boolean;
  /** `true` solo si el usuario actual es el dueño (RLS deja UPDATE/DELETE directo). */
  isOwn: boolean;
  /**
   * `true` si la pantalla puede ofrecer el formulario — por lo suyo o por la
   * puerta `guardar_series_de_pieza_compartida` (migración 20260830183744).
   *
   * NO es «RLS me deja»: para una pieza compartida RLS sigue diciendo que no, y
   * la escritura pasa por la función `security definer`. Se calcula con las
   * MISMAS condiciones que comprueba esa función (entrenador · pieza compartida
   * · uno de los cuatro `piece_kind` que son piezas de verdad), porque una
   * pantalla que ofrece guardar donde la puerta va a negarse es exactamente el
   * editor que falla en silencio que este repo persigue.
   */
  isEditable: boolean;
  provenance: PieceProvenance;
  series: PieceSeries[];
  /** Suma de `volume_meters` de las series que lo declaran. `null` si ninguna. */
  totalVolumeMeters: number | null;
  /** Suma de `duration_seconds` de las series que lo declaran. `null` si ninguna. */
  totalDurationSeconds: number | null;
  /**
   * MUESTRA acotada de los bloques que usan esta pieza — como mucho
   * `MAX_CHIPS_DE_BLOQUE` por papel. Para contar, `usedByCount`.
   */
  usedByBlocks: Array<{ id: number; role: "warmup" | "cooldown" }>;
  /**
   * Cuántos bloques la usan DE VERDAD (`count: exact`). Medido el 2026-08-30:
   * 84 de las 112 piezas no las usa ninguno, la mediana de las que sí es 7, y
   * dos piezas de bici/carrera las usan 309 y 310 bloques. Este número es el
   * que se le enseña al entrenador antes de guardar y el que comprueba la
   * puerta `guardar_series_de_pieza_compartida`.
   */
  usedByCount: number;
}

type Embed<T> = T | T[] | null;
function pick<T>(e: Embed<T> | undefined): T | null {
  if (e === null || e === undefined) return null;
  return Array.isArray(e) ? (e[0] ?? null) : e;
}

/**
 * Carga una pieza con TODAS sus series, en orden. Devuelve `null` cuando no
 * existe o RLS no la deja ver (la page llama a `notFound()`).
 *
 * QUIÉN PUEDE ESCRIBIR, Y POR DÓNDE. Son DOS caminos, no uno:
 *   · la pieza es SUYA (`owner_user_id = auth.uid()`) → RLS la deja escribir
 *     directamente (`workout_sessions_owner_update`, `session_segments_owner_write`);
 *   · la pieza es del catálogo COMPARTIDO (`owner_user_id IS NULL`) → RLS dice
 *     que no, y desde el 2026-08-30 la escritura pasa por la puerta
 *     `guardar_series_de_pieza_compartida`, que solo abre para el entrenador.
 * Hasta esa fecha solo existía el primero, y por eso la ficha enseñaba la lista
 * sin controles y ofrecía duplicar.
 *
 * `isCoach` se pasa desde la page (`getCurrentProfile()`), no se consulta aquí:
 * el perfil ya está memoizado por request y volver a pedirlo sería una segunda
 * ida a la base por la misma fila.
 */
export async function fetchPieceDetail(
  sessionId: string,
  currentUserId: string,
  isCoach: boolean,
): Promise<PieceDetail | null> {
  const supabase = await createClient();

  const { data: session, error } = await supabase
    .from("workout_sessions")
    .select(
      [
        "id",
        "name",
        "kind",
        "piece_kind",
        "notes",
        "owner_user_id",
        "total_duration_estimate_s",
        "historical_uses",
        "size_band",
        "level_min",
        "level_max",
        "disciplines(code, name)",
      ].join(", "),
    )
    .eq("id", sessionId)
    .maybeSingle();

  if (error) {
    console.error("[fetchPieceDetail] session:", error);
    return null;
  }
  if (!session) return null;

  const s = session as unknown as {
    id: string;
    name: string;
    kind: string;
    piece_kind: string | null;
    notes: string | null;
    owner_user_id: string | null;
    total_duration_estimate_s: number | null;
    historical_uses: number | null;
    size_band: string | null;
    level_min: number | null;
    level_max: number | null;
    disciplines: Embed<{ code: string; name: string }>;
  };

  const [segsRes, warmupUseRes, cooldownUseRes] = await Promise.all([
    supabase
      .from("session_segments")
      .select(
        "id, position, segment_kind, custom_description, duration_seconds, volume_meters, notes, swim_role, workout_id, workouts(id, description)",
      )
      .eq("session_id", sessionId)
      .order("position", { ascending: true }),
    // DÓNDE SE USA — sin esto, editar la pieza sería a ciegas.
    //
    // `count: "exact"` y NO `data.length`: PostgREST corta la respuesta en
    // 1.000 filas y `.limit()` no lo levanta, así que contar los ids traídos
    // daría 1.000 en cuanto una pieza pase de ahí — y hoy ya hay dos de las que
    // cuelgan 309 y 310 bloques. La lista de ids se pide APARTE y acotada,
    // porque la ficha solo pinta 24 chips; el número que se le enseña al coach
    // (y que la puerta de la base de datos va a comprobar) sale del `count`.
    supabase
      .from("workout_blocks")
      .select("id", { count: "exact" })
      .eq("default_warmup_session_id", sessionId)
      .order("id", { ascending: true })
      .range(0, MAX_CHIPS_DE_BLOQUE - 1),
    supabase
      .from("workout_blocks")
      .select("id", { count: "exact" })
      .eq("default_cooldown_session_id", sessionId)
      .order("id", { ascending: true })
      .range(0, MAX_CHIPS_DE_BLOQUE - 1),
  ]);

  if (segsRes.error) {
    console.error("[fetchPieceDetail] segments:", segsRes.error);
    return null;
  }

  type SegRow = {
    id: string;
    position: number;
    segment_kind: string;
    custom_description: string | null;
    duration_seconds: number | null;
    volume_meters: number | null;
    notes: string | null;
    swim_role: string | null;
    workout_id: number | null;
    workouts: Embed<{ id: number; description: string | null }>;
  };

  const series: PieceSeries[] = ((segsRes.data ?? []) as unknown as SegRow[])
    .slice()
    .sort((a, b) => a.position - b.position)
    .map((row) => {
      const w = pick(row.workouts);
      return {
        id: row.id,
        position: row.position,
        segmentKind: asSegmentKind(row.segment_kind) ?? "free",
        text: row.custom_description,
        durationSeconds: row.duration_seconds,
        volumeMeters: row.volume_meters,
        notes: row.notes,
        swimRole: isSwimRole(row.swim_role) ? row.swim_role : null,
        workout: w ? { id: w.id, description: w.description } : null,
      };
    });

  const volumes = series
    .map((x) => x.volumeMeters)
    .filter((v): v is number => v != null);
  const durations = series
    .map((x) => x.durationSeconds)
    .filter((v): v is number => v != null);

  const disc = pick(s.disciplines);
  const isCanonical = s.owner_user_id === null;
  const isOwn = s.owner_user_id === currentUserId;
  const pieceKind = asPieceKind(s.piece_kind);

  const usedByBlocks: PieceDetail["usedByBlocks"] = [
    ...((warmupUseRes.data ?? []) as Array<{ id: number }>).map((b) => ({
      id: b.id,
      role: "warmup" as const,
    })),
    ...((cooldownUseRes.data ?? []) as Array<{ id: number }>).map((b) => ({
      id: b.id,
      role: "cooldown" as const,
    })),
  ];
  // El TOTAL sale del `count` exacto, no de los ids traídos (ver arriba).
  const usedByCount =
    (warmupUseRes.count ?? usedByBlocks.filter((b) => b.role === "warmup").length) +
    (cooldownUseRes.count ?? usedByBlocks.filter((b) => b.role === "cooldown").length);

  return {
    id: s.id,
    name: s.name,
    kind: s.kind,
    pieceKind,
    notes: s.notes,
    disciplineCode: disc?.code ?? null,
    disciplineName: disc?.name ?? null,
    totalDurationEstimateS: s.total_duration_estimate_s,
    historicalUses: s.historical_uses,
    sizeBand: s.size_band,
    levelMin: s.level_min,
    levelMax: s.level_max,
    isCanonical,
    isOwn,
    // Las MISMAS condiciones que comprueba la puerta, ni una menos: si aquí se
    // dijera `true` donde la función va a negarse, el coach vería un formulario
    // que no guarda.
    isEditable:
      isOwn ||
      (isCanonical &&
        isCoach &&
        pieceKind != null &&
        PIECE_KINDS_EDITABLES_COMPARTIDAS.has(pieceKind)),
    provenance: readPieceProvenance(s.notes, s.historical_uses),
    series,
    totalVolumeMeters:
      volumes.length > 0 ? volumes.reduce((a, b) => a + b, 0) : null,
    totalDurationSeconds:
      durations.length > 0 ? durations.reduce((a, b) => a + b, 0) : null,
    usedByBlocks,
    usedByCount,
  };
}

/**
 * Nombre de la pieza para la migaja de pan del layout — SELECT mínimo, mismo
 * patrón que `fetchBlockDisplayName` para `/library/blocks/[blockId]`.
 */
export async function fetchPieceName(sessionId: string): Promise<string | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("workout_sessions")
    .select("name")
    .eq("id", sessionId)
    .maybeSingle();
  if (error || !data) return null;
  return data.name;
}

/* -------------------------------------------------------------------------- */
/* Los peldaños desde los que se sirve una pieza                               */
/* -------------------------------------------------------------------------- */

/** Un bloque que usa la pieza, con lo que hace falta para calcular su ajuste. */
export interface BloqueQueUsaLaPieza {
  id: number;
  levelN: number | null;
  zona: string | null;
  /** Los cuatro campos que consume `mainAmountForScaling` (`CellVolumeSource`). */
  zone_volume_seconds: number | null;
  zone_volume_meters: number | null;
  target_volume_meters: number | null;
  target_duration_seconds: number | null;
}

/** Los peldaños de UNA familia que usan esta pieza. */
export interface FamiliaQueUsaLaPieza {
  familyId: string;
  disciplina: string | null;
  zona: string | null;
  objetivo: string | null;
  bloques: BloqueQueUsaLaPieza[];
}

/**
 * DE QUÉ FAMILIAS CUELGA UNA PIEZA, con sus peldaños — para poder enseñar en la
 * ficha cómo se sirve en cada nivel.
 *
 * NO se reutiliza `usedByBlocks` de `fetchPieceDetail`: esa lista está acotada a
 * `MAX_CHIPS_DE_BLOQUE` porque solo pinta chips, y calcular los tramos con una
 * muestra daría una respuesta que parece completa y no lo es. Aquí se pagina con
 * `.range()` contra el `count` exacto — PostgREST corta en 1.000 filas y
 * `.limit()` no lo levanta; hoy la pieza más colgada suma 310 bloques, pero el
 * tope no es el nuestro y crece solo.
 *
 * LOS BLOQUES SIN `family_id` SE AGRUPAN POR SU COORDENADA (disciplina · zona ·
 * objetivo), que es lo que una familia ES. Ni se tiran —eso escondería
 * precisamente los que están sueltos— ni se pinta uno por bloque: medido el
 * 2026-08-30, la vuelta a la calma de bici/carrera cuelga de 310 bloques, 98 de
 * ellos sin `family_id`, y una tarjeta por bloque suelto daban **123 tarjetas
 * para una sola pieza**. Agrupando por coordenada son 35, que es el número real
 * de coordenadas distintas donde esa pieza se sirve.
 */
export async function fetchFamiliasQueUsanLaPieza(
  sessionId: string,
): Promise<FamiliaQueUsaLaPieza[]> {
  const supabase = await createClient();
  const COLUMNAS =
    "id, family_id, level_id, discipline_id, zone_id, objective_id, " +
    "zone_volume_seconds, zone_volume_meters, " +
    "target_volume_meters, target_duration_seconds, " +
    "zones(code), disciplines(code), objectives(code), athlete_levels(n)";

  type Fila = {
    id: number;
    family_id: string | null;
    level_id: number | null;
    discipline_id: number | null;
    zone_id: number | null;
    objective_id: number | null;
    zone_volume_seconds: number | null;
    zone_volume_meters: number | null;
    target_volume_meters: number | null;
    target_duration_seconds: number | null;
    zones: Embed<{ code: string }>;
    disciplines: Embed<{ code: string }>;
    objectives: Embed<{ code: string }>;
    athlete_levels: Embed<{ n: number }>;
  };

  const PAGINA = 1000;
  const filas: Fila[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error, count } = await supabase
      .from("workout_blocks")
      .select(COLUMNAS, { count: "exact" })
      .or(
        `default_warmup_session_id.eq.${sessionId},default_cooldown_session_id.eq.${sessionId}`,
      )
      .order("id", { ascending: true })
      .range(desde, desde + PAGINA - 1);
    if (error) {
      console.error("[fetchFamiliasQueUsanLaPieza]", error);
      return [];
    }
    const pagina = (data ?? []) as unknown as Fila[];
    filas.push(...pagina);
    if (pagina.length < PAGINA) {
      if (count != null && filas.length !== count) {
        // No se devuelve media respuesta como si fuera entera: media lista de
        // peldaños produce tramos falsos, que es peor que no enseñar la sección.
        console.error(
          `[fetchFamiliasQueUsanLaPieza] descuadre: ${filas.length} leídas, count exacto ${count}`,
        );
        return [];
      }
      break;
    }
  }

  const porFamilia = new Map<string, FamiliaQueUsaLaPieza>();
  for (const f of filas) {
    const clave =
      f.family_id ??
      `coord:${f.discipline_id ?? "?"}/${f.zone_id ?? "?"}/${f.objective_id ?? "?"}`;
    let fam = porFamilia.get(clave);
    if (!fam) {
      fam = {
        familyId: clave,
        disciplina: pick(f.disciplines)?.code ?? null,
        zona: pick(f.zones)?.code ?? null,
        objetivo: pick(f.objectives)?.code ?? null,
        bloques: [],
      };
      porFamilia.set(clave, fam);
    }
    fam.bloques.push({
      id: f.id,
      levelN: pick(f.athlete_levels)?.n ?? null,
      zona: pick(f.zones)?.code ?? null,
      zone_volume_seconds: f.zone_volume_seconds,
      zone_volume_meters: f.zone_volume_meters,
      target_volume_meters: f.target_volume_meters,
      target_duration_seconds: f.target_duration_seconds,
    });
  }
  for (const fam of porFamilia.values()) {
    fam.bloques.sort((a, b) => (a.levelN ?? 0) - (b.levelN ?? 0));
  }
  // Primero las familias con MÁS peldaños: son las que enseñan si el nivel
  // cambia algo. Una de un solo peldaño no puede decir nada de eso, y en una
  // pieza muy colgada son la mayoría.
  return [...porFamilia.values()].sort(
    (a, b) => b.bloques.length - a.bloques.length,
  );
}
