import "server-only";

import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { createServerClient } from "@supabase/ssr";
import { cacheTag, cacheLife } from "next/cache";

// Importar los tipos puros (también re-exportados a continuación para no romper
// imports server existentes). Los componentes "use client" deben importar
// directamente desde "@/lib/library/types" para evitar arrastrar este módulo
// server-only.
import {
  VALID_ZONE_CODES,
  OBJECTIVE_CODES,
  OBJECTIVE_LABELS,
  type DisciplineCode,
  type ZoneCode,
  type LibraryCatalog,
  type SessionCardData,
  type SessionsByDiscipline,
  type TemplateCardData,
  type TemplatesByDiscipline,
  type SidebarTipo,
  type SidebarDisc,
  type LibraryNav,
  type BlockAxisFilters,
  type ObjectiveCode,
  type StructureStatus,
} from "@/lib/library/types";

export type {
  DisciplineCode,
  ZoneCode,
  LibraryCatalog,
  SessionCardData,
  SessionsByDiscipline,
  TemplateCardData,
  TemplatesByDiscipline,
  SidebarTipo,
  SidebarDisc,
  LibraryNav,
  BlockAxisFilters,
  ObjectiveCode,
  StructureStatus,
};
export {
  VALID_ZONE_CODES,
  OBJECTIVE_CODES,
  OBJECTIVE_LABELS,
};

export const DEFAULT_TIPO: SidebarTipo = "block";
export const DEFAULT_DISC: SidebarDisc = "natacion";

function createStaticClient(cookieList: Array<{ name: string; value: string }>) {
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieList;
        },
        setAll() {}
      }
    }
  );
}

export function parseLibraryNav(
  raw: Record<string, string | string[] | undefined>
): LibraryNav {
  const get = (key: string): string => {
    const v = raw[key];
    if (Array.isArray(v)) return v[0] ?? "";
    return v ?? "";
  };

  const typeVal = get("type");
  const discVal = get("disc");

  const validTypes: SidebarTipo[] = ["block", "warmup", "cooldown", "session"];
  const validDiscs: SidebarDisc[] = ["natacion", "ciclismo", "carrera"];

  const type = validTypes.includes(typeVal as SidebarTipo)
    ? (typeVal as SidebarTipo)
    : DEFAULT_TIPO;

  const disc = validDiscs.includes(discVal as SidebarDisc)
    ? (discVal as SidebarDisc)
    : DEFAULT_DISC;

  // --- Axis filters (only used when type === "block") ---
  const zoneVal = get("zone").toUpperCase();
  const zone = (VALID_ZONE_CODES as ReadonlyArray<string>).includes(zoneVal)
    ? (zoneVal as ZoneCode)
    : null;

  const objVal = get("obj");
  const obj = (OBJECTIVE_CODES as ReadonlyArray<string>).includes(objVal)
    ? (objVal as ObjectiveCode)
    : null;

  const lvlRaw = Number.parseInt(get("lvl"), 10);
  const lvl =
    Number.isFinite(lvlRaw) && lvlRaw >= 1 && lvlRaw <= 10 ? lvlRaw : null;

  const axisFilters: BlockAxisFilters = { zone, obj, lvl };

  return { type, disc, axisFilters };
}



/**
 * Fetches the catalogue rows needed to render the filters. Tiny tables.
 * Memoizado con React.cache para deduplicar por request.
 */
export const fetchLibraryCatalog = cache(
  async function fetchLibraryCatalog(): Promise<LibraryCatalog> {
  const supabase = await createClient();
  const [
    { data: disciplines },
    { data: zones },
    { data: objectives },
    { data: athleteLevels },
  ] = await Promise.all([
    supabase
      .from("disciplines")
      .select("id, code, name, order_index")
      .order("order_index", { ascending: true }),
    supabase
      .from("zones")
      .select("id, code, discipline_id, order_index")
      .order("order_index", { ascending: true }),
    supabase
      .from("objectives")
      .select("id, code, name, order_index")
      .order("order_index", { ascending: true }),
    supabase
      .from("athlete_levels")
      .select("id, n")
      .order("n", { ascending: true }),
  ]);

  const disciplineRows = disciplines ?? [];
  const zoneRows = zones ?? [];
  const objectiveRows = objectives ?? [];

  const codeById = new Map<number, string>();
  for (const d of disciplineRows) codeById.set(d.id, d.code);

  const zonesByDiscipline: Record<
    string,
    Array<{ id: number; code: string; order_index: number }>
  > = {};
  const allZoneCodesSet = new Set<string>();
  for (const z of zoneRows) {
    const dCode = codeById.get(z.discipline_id);
    if (!dCode) continue;
    if (!zonesByDiscipline[dCode]) zonesByDiscipline[dCode] = [];
    zonesByDiscipline[dCode].push({
      id: z.id,
      code: z.code,
      order_index: z.order_index,
    });
    allZoneCodesSet.add(z.code);
  }

  // Sort each discipline's zones by order_index ascending.
  for (const code of Object.keys(zonesByDiscipline)) {
    zonesByDiscipline[code].sort((a, b) => a.order_index - b.order_index);
  }

  const allZoneCodes = Array.from(allZoneCodesSet).sort();

  return {
    disciplines: disciplineRows,
    zonesByDiscipline,
    allZoneCodes,
    objectives: objectiveRows,
    levels: Array.from({ length: 10 }, (_, i) => i + 1),
    levelRows: (athleteLevels ?? []).map((l) => ({ id: l.id, n: l.n })),
  };
},
);
/* -------------------------------------------------------------------------- */
/* Templates (warmup / cooldown) — system + user                              */
/* -------------------------------------------------------------------------- */

interface TemplateQueryArgs {
  segmentKind: "warmup" | "cooldown";
  disciplines: string[]; // codes
  q: string;
}

/**
 * Lista las plantillas (sistema + del coach actual) cuyos segmentos coinciden
 * con `segmentKind`. Filtra por disciplina vía join.
 *
 * RLS: la política `SELECT owner is null OR owner = auth.uid()` ya entrega
 * tanto el seed (owner_user_id NULL) como las sesiones del coach.
 *
 * Las sesiones del coach que sirven como "calentamiento personalizado" tienen
 * `kind='session'` con un único segmento `segment_kind='warmup'` (idem cooldown).
 * Las plantillas del sistema tienen `kind='template'` y un único segmento.
 *
 * Ambas se incluyen en la misma lista. `source` permite distinguir en la UI.
 */
export async function getWarmupOrCooldownTemplatesRaw(
  args: TemplateQueryArgs,
  cookieList?: Array<{ name: string; value: string }>
): Promise<{ byDiscipline: TemplatesByDiscipline[]; total: number }> {
  const supabase = cookieList ? createStaticClient(cookieList) : await createClient();

  // Filtro disciplina (códigos → ids).
  let disciplineIdsFilter: number[] | null = null;
  if (args.disciplines.length > 0) {
    const { data: discRows } = await supabase
      .from("disciplines")
      .select("id, code")
      .in("code", args.disciplines);
    disciplineIdsFilter = (discRows ?? []).map((d) => d.id);
    if (disciplineIdsFilter.length === 0) {
      // ningún code coincide
      return { byDiscipline: [], total: 0 };
    }
  }

  // 1. Trae los segmentos del kind solicitado.
  let segQuery = supabase
    .from("session_segments")
    .select(
      "session_id, segment_kind, custom_description, duration_seconds, volume_meters",
    )
    .eq("segment_kind", args.segmentKind);

  // Filtro de búsqueda en custom_description del segmento.
  const qTrim = args.q.trim();
  if (qTrim.length > 0) {
    segQuery = segQuery.ilike("custom_description", `%${qTrim}%`);
  }

  const { data: segs, error: segErr } = await segQuery;
  if (segErr) {
    console.error("[getWarmupOrCooldownTemplates] segs error:", segErr);
    return { byDiscipline: [], total: 0 };
  }
  const segRows = segs ?? [];
  if (segRows.length === 0) {
    return { byDiscipline: [], total: 0 };
  }

  const sessionIds = Array.from(new Set(segRows.map((s) => s.session_id)));

  // 2. Trae las sesiones referenciadas (RLS aplica).
  let sessQuery = supabase
    .from("workout_sessions")
    .select(
      "id, name, kind, owner_user_id, discipline_id, total_duration_estimate_s",
    )
    .in("id", sessionIds);
  if (disciplineIdsFilter !== null) {
    sessQuery = sessQuery.in("discipline_id", disciplineIdsFilter);
  }

  const { data: sessions, error: sessErr } = await sessQuery;
  if (sessErr) {
    console.error("[getWarmupOrCooldownTemplates] sessions error:", sessErr);
    return { byDiscipline: [], total: 0 };
  }
  const sessionRows = sessions ?? [];

  // 3. Catálogo de disciplinas para denormalizar code/name/order.
  const { data: discAll } = await supabase
    .from("disciplines")
    .select("id, code, name, order_index");
  const discById = new Map<
    number,
    { code: string; name: string; order: number }
  >();
  for (const d of discAll ?? []) {
    discById.set(d.id, {
      code: d.code,
      name: d.name,
      order: d.order_index,
    });
  }

  // 4. Join + pivot por disciplina.
  const segBySession = new Map<string, (typeof segRows)[number]>();
  for (const s of segRows) {
    // Cada plantilla tiene exactamente 1 segmento del kind; sesiones del coach
    // también: el dialog crea sesiones de 1 segmento.
    segBySession.set(s.session_id, s);
  }

  const byDiscMap = new Map<string, TemplatesByDiscipline>();
  let total = 0;
  for (const s of sessionRows) {
    const seg = segBySession.get(s.id);
    if (!seg) continue;
    const disc = discById.get(s.discipline_id);
    if (!disc) continue;
    const card: TemplateCardData = {
      session_id: s.id,
      name: s.name,
      source: s.owner_user_id === null ? "system" : "user",
      segment_kind: args.segmentKind,
      disc_code: disc.code,
      disc_name: disc.name,
      total_duration_estimate_s: s.total_duration_estimate_s,
      custom_description: seg.custom_description,
      volume_meters: seg.volume_meters,
    };
    let bucket = byDiscMap.get(disc.code);
    if (!bucket) {
      bucket = {
        discipline: {
          code: disc.code,
          name: disc.name,
          order: disc.order,
        },
        total: 0,
        cards: [],
      };
      byDiscMap.set(disc.code, bucket);
    }
    bucket.cards.push(card);
    bucket.total += 1;
    total += 1;
  }

  const byDiscipline = Array.from(byDiscMap.values());
  // Ordenar disciplinas por order, cards por (source asc => system primero, luego user) y nombre.
  byDiscipline.sort(
    (a, b) =>
      a.discipline.order - b.discipline.order ||
      a.discipline.name.localeCompare(b.discipline.name, "es"),
  );
  for (const d of byDiscipline) {
    d.cards.sort((a, b) => {
      if (a.source !== b.source) {
        return a.source === "system" ? -1 : 1;
      }
      const aDur = a.total_duration_estimate_s ?? 0;
      const bDur = b.total_duration_estimate_s ?? 0;
      if (aDur !== bDur) return aDur - bDur;
      return a.name.localeCompare(b.name, "es");
    });
  }

  return { byDiscipline, total };
}

export async function getWarmupOrCooldownTemplates(
  args: TemplateQueryArgs,
  userId?: string,
  cookieList?: Array<{ name: string; value: string }>
) {
  if (userId && cookieList) {
    return getWarmupOrCooldownTemplatesCached(userId, args, cookieList);
  }
  return getWarmupOrCooldownTemplatesRaw(args);
}

async function getWarmupOrCooldownTemplatesCached(
  userId: string,
  args: TemplateQueryArgs,
  cookieList: Array<{ name: string; value: string }>
) {
  "use cache";
  cacheTag(`library:templates:${userId}`);
  cacheLife("minutes");
  return getWarmupOrCooldownTemplatesRaw(args, cookieList);
}


/* -------------------------------------------------------------------------- */
/* User sessions (compuestas)                                                 */
/* -------------------------------------------------------------------------- */

interface SessionQueryArgs {
  disciplines: string[];
  q: string;
}

/**
 * Lista las sesiones compuestas (`kind='session'`) del usuario actual. Excluye
 * las sesiones que el dialog crea como "calentamiento/suave personalizado"
 * (heurística: sesión con 1 único segmento warmup|cooldown) — esas aparecen en
 * sus respectivos toggles.
 *
 * RLS ya filtra por `owner_user_id = auth.uid() OR owner_user_id IS NULL`.
 * Forzamos `owner_user_id` no nulo para excluir el seed.
 */
export async function getUserSessionsRaw(
  args: SessionQueryArgs,
  cookieList?: Array<{ name: string; value: string }>
): Promise<{ byDiscipline: SessionsByDiscipline[]; total: number }> {
  const supabase = cookieList ? createStaticClient(cookieList) : await createClient();

  let disciplineIdsFilter: number[] | null = null;
  if (args.disciplines.length > 0) {
    const { data: discRows } = await supabase
      .from("disciplines")
      .select("id, code")
      .in("code", args.disciplines);
    disciplineIdsFilter = (discRows ?? []).map((d) => d.id);
    if (disciplineIdsFilter.length === 0) {
      return { byDiscipline: [], total: 0 };
    }
  }

  let sessQuery = supabase
    .from("workout_sessions")
    .select(
      "id, name, notes, discipline_id, total_duration_estimate_s, owner_user_id",
    )
    .eq("kind", "session")
    .not("owner_user_id", "is", null);
  if (disciplineIdsFilter !== null) {
    sessQuery = sessQuery.in("discipline_id", disciplineIdsFilter);
  }
  const qTrim = args.q.trim();
  if (qTrim.length > 0) {
    sessQuery = sessQuery.ilike("name", `%${qTrim}%`);
  }

  const { data: sessions, error: sessErr } = await sessQuery;
  if (sessErr) {
    console.error("[getUserSessions] error:", sessErr);
    return { byDiscipline: [], total: 0 };
  }
  const sessionRows = sessions ?? [];
  if (sessionRows.length === 0) {
    return { byDiscipline: [], total: 0 };
  }

  const sessionIds = sessionRows.map((s) => s.id);

  // Cuenta de segmentos y detección de "calentamiento/suave personalizado".
  const { data: segRows } = await supabase
    .from("session_segments")
    .select("session_id, segment_kind")
    .in("session_id", sessionIds);

  const segmentsBySession = new Map<
    string,
    { count: number; kinds: Set<string> }
  >();
  for (const seg of segRows ?? []) {
    let entry = segmentsBySession.get(seg.session_id);
    if (!entry) {
      entry = { count: 0, kinds: new Set() };
      segmentsBySession.set(seg.session_id, entry);
    }
    entry.count += 1;
    entry.kinds.add(seg.segment_kind);
  }

  // Catálogo de disciplinas.
  const { data: discAll } = await supabase
    .from("disciplines")
    .select("id, code, name, order_index");
  const discById = new Map<
    number,
    { code: string; name: string; order: number }
  >();
  for (const d of discAll ?? []) {
    discById.set(d.id, { code: d.code, name: d.name, order: d.order_index });
  }

  const byDiscMap = new Map<string, SessionsByDiscipline>();
  let total = 0;
  for (const s of sessionRows) {
    const seg = segmentsBySession.get(s.id);
    // Excluye sesiones-de-1-segmento warmup|cooldown (son los "personalizados").
    if (
      seg &&
      seg.count === 1 &&
      (seg.kinds.has("warmup") || seg.kinds.has("cooldown"))
    ) {
      continue;
    }
    const disc = discById.get(s.discipline_id);
    if (!disc) continue;
    const card: SessionCardData = {
      session_id: s.id,
      name: s.name,
      disc_code: disc.code,
      disc_name: disc.name,
      total_duration_estimate_s: s.total_duration_estimate_s,
      segment_count: seg?.count ?? 0,
      notes: s.notes,
    };
    let bucket = byDiscMap.get(disc.code);
    if (!bucket) {
      bucket = {
        discipline: {
          code: disc.code,
          name: disc.name,
          order: disc.order,
        },
        total: 0,
        cards: [],
      };
      byDiscMap.set(disc.code, bucket);
    }
    bucket.cards.push(card);
    bucket.total += 1;
    total += 1;
  }

  const byDiscipline = Array.from(byDiscMap.values());
  byDiscipline.sort(
    (a, b) =>
      a.discipline.order - b.discipline.order ||
      a.discipline.name.localeCompare(b.discipline.name, "es"),
  );
  for (const d of byDiscipline) {
    d.cards.sort((a, b) => a.name.localeCompare(b.name, "es"));
  }
  return { byDiscipline, total };
}

export async function getUserSessions(
  args: SessionQueryArgs,
  userId?: string,
  cookieList?: Array<{ name: string; value: string }>
) {
  if (userId && cookieList) {
    return getUserSessionsCached(userId, args, cookieList);
  }
  return getUserSessionsRaw(args);
}

async function getUserSessionsCached(
  userId: string,
  args: SessionQueryArgs,
  cookieList: Array<{ name: string; value: string }>
) {
  "use cache";
  cacheTag(`library:sessions:${userId}`);
  cacheLife("minutes");
  return getUserSessionsRaw(args, cookieList);
}

/* -------------------------------------------------------------------------- */
/* Catalog sheet (hoja del catálogo)                                          */
/* -------------------------------------------------------------------------- */

/**
 * One row of data per workout_block for the catalog sheet view.
 * Columns of the sheet are pivoted from (zone × parent_code × obj_code).
 */
export interface CatalogSheetRow {
  id: number;                  // workout_blocks.id
  zone_code: string;           // e.g. "Z4"
  zone_order: number;
  parent_code: string;         // "desarrollo" | "mantenimiento"
  obj_code: string;            // sub-objetivo code
  obj_name: string;            // sub-objetivo display name
  obj_order: number;
  level_n: number;             // 1-10
  /** Block name (coach Excel title), if any. */
  name: string | null;
  /** Base variation (variation_index=1) notation text — for inline editing. */
  description: string | null;
  /** Todos los peldaños (variaciones) de la celda, ordenados por variation_index.
   *  Each entry carries peldano_locked so the editor can show per-step lock state.
   *  id is the workouts.id — required to call togglePeldanoLock server action. */
  peldanos: Array<{ id: number; idx: number; text: string; peldano_locked: boolean }>;
  target_volume_meters: number | null;
  target_duration_seconds: number | null;
  /** Canonical zone volume from coach Excel — minutes-in-zone (time disciplines). */
  zone_volume_seconds: number | null;
  /** Canonical zone volume from coach Excel — meters-in-zone (distance disciplines). */
  zone_volume_meters: number | null;
  /** Count of workouts (ladder steps) attached to this block. */
  ladder_count: number;
  // ── F4: familia / override state ─────────────────────────────────────────
  /** UUID of the workout_family this block belongs to, or null if standalone. */
  family_id: string | null;
  /** True when this level was manually overridden and is no longer auto-derived. */
  level_locked: boolean;
}

async function getCatalogSheetRaw(
  userId: string,
  disc: SidebarDisc,
  cookieList: Array<{ name: string; value: string }>
): Promise<CatalogSheetRow[]> {
  const client = createStaticClient(cookieList);

  const { data, error } = await client
    .from("workout_blocks")
    .select(
      "id, name, target_volume_meters, target_duration_seconds, zone_volume_seconds, zone_volume_meters, family_id, level_locked, disciplines!inner(code), zones!inner(code, order_index), objectives!inner(code, name, order_index, parent_code), athlete_levels!inner(n), workouts(id, description, variation_index, peldano_locked)"
    )
    .or(`owner_user_id.is.null,owner_user_id.eq.${userId}`)
    .eq("disciplines.code", disc);

  if (error) {
    console.error("[getCatalogSheet] error:", error);
    return [];
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (data ?? []).map((row: any) => {
    // PostgREST returns joins as single objects or arrays — handle both shapes.
    const zone = Array.isArray(row.zones) ? row.zones[0] : row.zones;
    const obj = Array.isArray(row.objectives) ? row.objectives[0] : row.objectives;
    const level = Array.isArray(row.athlete_levels) ? row.athlete_levels[0] : row.athlete_levels;
    const workouts = Array.isArray(row.workouts) ? row.workouts : [];

    // Base variation (variation_index=1, else lowest index) holds the notation
    // text the coach typed — used to pre-fill the inline cell editor.
    const sortedWorkouts = [...workouts].sort(
      (a, b) => (a.variation_index ?? 0) - (b.variation_index ?? 0),
    );
    const baseWorkout = sortedWorkouts[0];
    const peldanos = sortedWorkouts
      .map((w: { id: number; variation_index: number; description: string | null; peldano_locked: boolean | null }) => ({
        id: w.id as number,
        idx: w.variation_index,
        text: (w.description ?? "").trim(),
        peldano_locked: w.peldano_locked ?? false,
      }))
      .filter((p: { text: string }) => p.text.length > 0);

    return {
      id: row.id as number,
      zone_code: (zone?.code as string) ?? "",
      zone_order: (zone?.order_index as number) ?? 0,
      parent_code: (obj?.parent_code as string) ?? "",
      obj_code: (obj?.code as string) ?? "",
      obj_name: (obj?.name as string) ?? "",
      obj_order: (obj?.order_index as number) ?? 0,
      level_n: (level?.n as number) ?? 0,
      name: (row.name as string | null) ?? null,
      description: (baseWorkout?.description as string | null) ?? null,
      peldanos,
      target_volume_meters: (row.target_volume_meters as number | null) ?? null,
      target_duration_seconds: (row.target_duration_seconds as number | null) ?? null,
      zone_volume_seconds: (row.zone_volume_seconds as number | null) ?? null,
      zone_volume_meters: (row.zone_volume_meters as number | null) ?? null,
      ladder_count: Array.isArray(workouts) ? workouts.length : 0,
      // F4: familia / override state
      family_id: (row.family_id as string | null) ?? null,
      level_locked: (row.level_locked as boolean | null) ?? false,
    };
  });
}

async function getCatalogSheetCached(
  userId: string,
  disc: SidebarDisc,
  cookieList: Array<{ name: string; value: string }>
): Promise<CatalogSheetRow[]> {
  "use cache";
  // Busted by any block mutation (same broad tag as coverage matrix).
  cacheTag(`library:blocks:${userId}`);
  // Narrow tag for per-disc invalidation if needed.
  cacheTag(`library:sheet:${userId}:${disc}`);
  cacheLife("minutes");
  return getCatalogSheetRaw(userId, disc, cookieList);
}

/**
 * Returns all blocks for a discipline, shaped for the catalog sheet (hoja).
 * Cached with `library:blocks:{userId}` — busted by any block mutation.
 * Always requires cookieList for RLS-safe cookie injection.
 */
export async function getCatalogSheet(
  userId: string,
  disc: SidebarDisc,
  cookieList: Array<{ name: string; value: string }>
): Promise<CatalogSheetRow[]> {
  return getCatalogSheetCached(userId, disc, cookieList);
}
