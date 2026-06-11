import "server-only";

import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { createServerClient } from "@supabase/ssr";
import { unstable_cacheTag as cacheTag, unstable_cacheLife as cacheLife } from "next/cache";

// Importar los tipos puros (también re-exportados a continuación para no romper
// imports server existentes). Los componentes "use client" deben importar
// directamente desde "@/lib/library/types" para evitar arrastrar este módulo
// server-only.
import {
  CONTENT_TYPE_DEFAULT,
  CONTENT_TYPE_VALUES,
  GROUP_BY_VALUES,
  GROUP_BY_DEFAULT,
  type ContentType,
  type DisciplineCode,
  type ZoneCode,
  type GroupBy,
  type LibraryCatalog,
  type LibraryFilters,
  type LibraryRow,
  type LibraryQueryResult,
  type GroupedWorkoutCard,
  type GroupedWorkoutGroup,
  type GroupedWorkoutsByDiscipline,
  type SessionCardData,
  type SessionsByDiscipline,
  type TemplateCardData,
  type TemplatesByDiscipline,
  type WorkoutTagBadge,
  type SidebarTipo,
  type SidebarDisc,
  type LibraryNav,
} from "@/lib/library/types";

export type {
  ContentType,
  DisciplineCode,
  ZoneCode,
  GroupBy,
  LibraryCatalog,
  LibraryFilters,
  LibraryRow,
  LibraryQueryResult,
  GroupedWorkoutCard,
  GroupedWorkoutGroup,
  GroupedWorkoutsByDiscipline,
  SessionCardData,
  SessionsByDiscipline,
  TemplateCardData,
  TemplatesByDiscipline,
  WorkoutTagBadge,
  SidebarTipo,
  SidebarDisc,
  LibraryNav,
};
export {
  CONTENT_TYPE_DEFAULT,
  CONTENT_TYPE_VALUES,
  GROUP_BY_VALUES,
  GROUP_BY_DEFAULT,
};

const PER_PAGE_DEFAULT = 50;
const PER_GROUP_LIMIT_DEFAULT = 24;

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

  return { type, disc };
}

// Fetch blocks mixing coach own and system seed
export async function getLibraryBlocksRaw(
  userId: string,
  disc: SidebarDisc,
  cookieList?: Array<{ name: string; value: string }>
) {
  const supabase = cookieList ? createStaticClient(cookieList) : await createClient();

  const { data, error } = await supabase
    .from("workout_blocks")
    .select(`
      id,
      notes,
      structure,
      target_duration_seconds,
      target_volume_meters,
      discipline_id,
      disciplines!inner(code, name),
      owner_user_id,
      workouts(id, description, variation_index)
    `)
    .or(`owner_user_id.is.null,owner_user_id.eq.${userId}`)
    .eq("disciplines.code", disc)
    .order("id", { ascending: false });

  if (error) {
    console.error("[getLibraryBlocks] error:", error);
    return [];
  }

  return data ?? [];
}

export async function getLibraryBlocks(
  userId: string,
  disc: SidebarDisc,
  cookieList?: Array<{ name: string; value: string }>
) {
  if (cookieList) {
    return getLibraryBlocksCached(userId, disc, cookieList);
  }
  return getLibraryBlocksRaw(userId, disc);
}

async function getLibraryBlocksCached(
  userId: string,
  disc: SidebarDisc,
  cookieList: Array<{ name: string; value: string }>
) {
  "use cache";
  cacheTag(`library:blocks:${userId}`);
  cacheLife("minutes");
  return getLibraryBlocksRaw(userId, disc, cookieList);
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

/**
 * Total count of workouts (unfiltered). Used to display "X de Y".
 */
export async function fetchTotalWorkoutsCount(): Promise<number> {
  const supabase = await createClient();
  const { count } = await supabase
    .from("workouts")
    .select("*", { count: "exact", head: true });
  return count ?? 0;
}

interface FilterWorkoutsRpcArgs {
  p_disc: string[] | null;
  p_zone: string[] | null;
  p_obj: string[] | null;
  p_lvl: number[] | null;
  p_q: string | null;
  p_limit: number;
  p_offset: number;
}

/**
 * Calls the legacy `filter_workouts` RPC. Kept available for callers that
 * still need flat paginated results (e.g. server-side debug tools). The UI
 * uses `getGroupedWorkouts` exclusively.
 */
export async function queryLibrary(
  filters: LibraryFilters,
): Promise<LibraryQueryResult> {
  const supabase = await createClient();
  const perPage = filters.perPage > 0 ? filters.perPage : PER_PAGE_DEFAULT;
  const page = Math.max(1, filters.page);
  const offset = (page - 1) * perPage;

  const args: FilterWorkoutsRpcArgs = {
    p_disc: filters.disc.length > 0 ? filters.disc : null,
    p_zone: filters.zone.length > 0 ? filters.zone : null,
    p_obj: filters.obj.length > 0 ? filters.obj : null,
    p_lvl: filters.lvl.length > 0 ? filters.lvl : null,
    p_q: filters.q.trim() ? filters.q.trim() : null,
    p_limit: perPage,
    p_offset: offset,
  };

  const { data, error } = await supabase.rpc(
    "filter_workouts",
    args as unknown as Record<string, unknown>,
  );

  if (error) {
    console.error("[queryLibrary] filter_workouts RPC error:", error);
    return { rows: [], total: 0, totalGlobal: await fetchTotalWorkoutsCount() };
  }

  const rows = (data as LibraryRow[] | null) ?? [];
  const total = rows.length > 0 ? Number(rows[0].total_count) : 0;
  const totalGlobal = await fetchTotalWorkoutsCount();

  return { rows, total, totalGlobal };
}

/* -------------------------------------------------------------------------- */
/* Grouped query (new design)                                                 */
/* -------------------------------------------------------------------------- */

export interface GroupedRowRpc {
  id: number;
  variation_index: number;
  description: string;
  block_id: number;
  target_duration_seconds: number | null;
  target_volume_meters: number | null;
  notes: string | null;
  disc_code: string;
  disc_name: string;
  disc_order: number;
  zone_code: string;
  zone_order: number;
  obj_code: string;
  obj_name: string;
  obj_order: number;
  level_n: number;
  group_key: string;
  group_label: string;
  group_order: number;
  group_count: number;
  total_count: number;
}

export interface GroupedQueryResult {
  group: GroupBy;
  /**
   * Two-level grouping: by discipline first, then by the chosen axis
   * (zone / level / objective) inside each discipline.
   */
  byDiscipline: GroupedWorkoutsByDiscipline[];
  /** Total workouts matching filters across all groups. */
  total: number;
  /** Global catalogue size, for the "X de Y" header. */
  totalGlobal: number;
  /** Per-group limit applied by the RPC (informational). */
  perGroupLimit: number;
}

export interface GetGroupedWorkoutsArgs {
  group: GroupBy;
  disciplines: string[];
  zones: string[];
  objectives: string[];
  levels: number[];
  q: string;
  tags?: string[];
  /**
   * Maximum number of cards per group sent to the client. 0 = no limit.
   * Defaults to PER_GROUP_LIMIT_DEFAULT.
   */
  perGroupLimit?: number;
}

interface FilterWorkoutsGroupedRpcArgs {
  p_group: GroupBy;
  p_disc: string[] | null;
  p_zones: string[] | null;
  p_obj: string[] | null;
  p_lvl: number[] | null;
  p_q: string | null;
  p_per_group_limit: number;
  p_tags: string[] | null;
}

/**
 * Server-side grouped query. Returns up to `perGroupLimit` workouts per group
 * plus the total count per group, so the UI can show "Ver más" without
 * shipping all rows.
 *
 * Falls back to flat `queryLibrary` + client-side grouping if the grouped RPC
 * is unavailable (e.g. migration not yet applied).
 */
export async function getGroupedWorkouts(
  args: GetGroupedWorkoutsArgs,
): Promise<GroupedQueryResult> {
  const supabase = await createClient();
  const perGroupLimit = args.perGroupLimit ?? PER_GROUP_LIMIT_DEFAULT;

  const tags = args.tags ?? [];
  const rpcArgs: FilterWorkoutsGroupedRpcArgs = {
    p_group: args.group,
    p_disc: args.disciplines.length > 0 ? args.disciplines : null,
    p_zones: args.zones.length > 0 ? args.zones : null,
    p_obj: args.objectives.length > 0 ? args.objectives : null,
    p_lvl: args.levels.length > 0 ? args.levels : null,
    p_q: args.q.trim() ? args.q.trim() : null,
    p_per_group_limit: perGroupLimit,
    p_tags: tags.length > 0 ? tags : null,
  };

  const { data, error } = await supabase.rpc(
    "filter_workouts_grouped",
    rpcArgs as unknown as Record<string, unknown>,
  );

  if (error) {
    console.error(
      "[getGroupedWorkouts] filter_workouts_grouped RPC error — falling back to client grouping:",
      error,
    );
    return groupClientSide(args);
  }

  const rows = (data as GroupedRowRpc[] | null) ?? [];
  const totalGlobal = await fetchTotalWorkoutsCount();
  const total = rows.length > 0 ? Number(rows[0].total_count) : 0;

  // Batch-fetch tags for all visible block_ids.
  const blockIds = [...new Set(rows.map((r) => r.block_id))];
  const tagsByBlock = await fetchTagsByBlockIds(supabase, blockIds);

  const byDiscipline = pivotRowsByDiscipline(rows, perGroupLimit, tagsByBlock);

  return {
    group: args.group,
    byDiscipline,
    total,
    totalGlobal,
    perGroupLimit,
  };
}

/**
 * Batch-fetches workout tags for a list of block_ids via `workout_tag_assignments`.
 * Returns a Map<blockId, WorkoutTagBadge[]>.
 *
 * Note: `workout_tag_assignments` is not in the generated DB types (added
 * directly to remote), so we cast through `any` for the query.
 */
async function fetchTagsByBlockIds(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  blockIds: number[],
): Promise<Map<number, WorkoutTagBadge[]>> {
  const result = new Map<number, WorkoutTagBadge[]>();
  if (blockIds.length === 0) return result;

  interface TagAssignmentRow {
    block_id: number;
    workout_tags: {
      code: string;
      label: string;
      dimension: string;
    } | null;
  }

  const { data, error } = await supabase
    .from("workout_tag_assignments")
    .select("block_id, workout_tags(code, label, dimension)")
    .in("block_id", blockIds);

  if (error) {
    // Tags are optional — log but don't fail.
    console.warn("[fetchTagsByBlockIds] error fetching tags (non-fatal):", error);
    return result;
  }

  for (const row of (data ?? []) as TagAssignmentRow[]) {
    if (!row.workout_tags) continue;
    const tag = row.workout_tags;
    if (!tag.code || !tag.label || !tag.dimension) continue;
    const arr = result.get(row.block_id) ?? [];
    arr.push({
      code: tag.code,
      label: tag.label,
      dimension: tag.dimension as WorkoutTagBadge["dimension"],
    });
    result.set(row.block_id, arr);
  }

  return result;
}

interface DisciplineAccumulator {
  discipline: { code: string; name: string; order: number };
  groupsMap: Map<string, GroupedWorkoutGroup>;
}

function pivotRowsByDiscipline(
  rows: GroupedRowRpc[],
  perGroupLimit: number,
  tagsByBlock: Map<number, WorkoutTagBadge[]> = new Map(),
): GroupedWorkoutsByDiscipline[] {
  const byDisc = new Map<string, DisciplineAccumulator>();

  for (const r of rows) {
    let acc = byDisc.get(r.disc_code);
    if (!acc) {
      acc = {
        discipline: {
          code: r.disc_code,
          name: r.disc_name,
          order: Number(r.disc_order),
        },
        groupsMap: new Map(),
      };
      byDisc.set(r.disc_code, acc);
    }

    let group = acc.groupsMap.get(r.group_key);
    if (!group) {
      const groupCount = Number(r.group_count);
      group = {
        key: r.group_key,
        label: r.group_label,
        order: Number(r.group_order),
        totalInGroup: groupCount,
        truncated: perGroupLimit > 0 && groupCount > perGroupLimit,
        workouts: [],
      };
      acc.groupsMap.set(r.group_key, group);
    }
    group.workouts.push({
      id: r.id,
      variation_index: r.variation_index,
      description: r.description,
      block_id: r.block_id,
      target_duration_seconds: r.target_duration_seconds,
      target_volume_meters: r.target_volume_meters,
      notes: r.notes,
      disc_code: r.disc_code,
      zone_code: r.zone_code,
      obj_code: r.obj_code,
      obj_name: r.obj_name,
      level_n: r.level_n,
      tags: tagsByBlock.get(r.block_id) ?? [],
    });
  }

  const out: GroupedWorkoutsByDiscipline[] = [];
  for (const acc of byDisc.values()) {
    const groups = Array.from(acc.groupsMap.values()).sort(
      (a, b) => a.order - b.order || a.label.localeCompare(b.label, "es"),
    );
    const total = groups.reduce((sum, g) => sum + g.totalInGroup, 0);
    out.push({
      discipline: acc.discipline,
      total,
      groups,
    });
  }

  out.sort(
    (a, b) =>
      a.discipline.order - b.discipline.order ||
      a.discipline.name.localeCompare(b.discipline.name, "es"),
  );
  return out;
}

/**
 * Fallback for when the grouped RPC is unavailable. Uses the legacy
 * `filter_workouts` RPC with a high `perPage` and groups in memory by
 * (discipline, group_key).
 */
async function groupClientSide(
  args: GetGroupedWorkoutsArgs,
): Promise<GroupedQueryResult> {
  const perGroupLimit = args.perGroupLimit ?? PER_GROUP_LIMIT_DEFAULT;
  const flat = await queryLibrary({
    disc: args.disciplines,
    zone: args.zones,
    obj: args.objectives,
    lvl: args.levels,
    q: args.q,
    tags: args.tags ?? [],
    page: 1,
    perPage: 5000,
  });

  interface DiscAcc {
    discipline: { code: string; name: string; order: number };
    groupsMap: Map<string, GroupedWorkoutGroup>;
  }
  const byDisc = new Map<string, DiscAcc>();

  for (const r of flat.rows) {
    let acc = byDisc.get(r.disc_code);
    if (!acc) {
      acc = {
        discipline: {
          code: r.disc_code,
          name: r.disc_name,
          order: r.disc_order,
        },
        groupsMap: new Map(),
      };
      byDisc.set(r.disc_code, acc);
    }
    const { key, label, order } = computeGroupMeta(args.group, r);
    let group = acc.groupsMap.get(key);
    if (!group) {
      group = {
        key,
        label,
        order,
        totalInGroup: 0,
        truncated: false,
        workouts: [],
      };
      acc.groupsMap.set(key, group);
    }
    group.totalInGroup += 1;
    if (perGroupLimit <= 0 || group.workouts.length < perGroupLimit) {
      group.workouts.push({
        id: r.id,
        variation_index: r.variation_index,
        description: r.description,
        block_id: r.block_id,
        target_duration_seconds: r.target_duration_seconds,
        target_volume_meters: r.target_volume_meters,
        notes: r.notes,
        disc_code: r.disc_code,
        zone_code: r.zone_code,
        obj_code: r.obj_code,
        obj_name: r.obj_name,
        level_n: r.level_n,
        tags: [],
      });
    }
  }

  const byDiscipline: GroupedWorkoutsByDiscipline[] = [];
  for (const acc of byDisc.values()) {
    const groups = Array.from(acc.groupsMap.values());
    for (const g of groups) {
      g.truncated = perGroupLimit > 0 && g.totalInGroup > g.workouts.length;
    }
    groups.sort(
      (a, b) => a.order - b.order || a.label.localeCompare(b.label, "es"),
    );
    const total = groups.reduce((sum, g) => sum + g.totalInGroup, 0);
    byDiscipline.push({
      discipline: acc.discipline,
      total,
      groups,
    });
  }
  byDiscipline.sort(
    (a, b) =>
      a.discipline.order - b.discipline.order ||
      a.discipline.name.localeCompare(b.discipline.name, "es"),
  );

  return {
    group: args.group,
    byDiscipline,
    total: flat.total,
    totalGlobal: flat.totalGlobal,
    perGroupLimit,
  };
}

function computeGroupMeta(
  group: GroupBy,
  row: LibraryRow,
): { key: string; label: string; order: number } {
  if (group === "level") {
    return {
      key: `L${String(row.level_n).padStart(2, "0")}`,
      label: `Nivel ${row.level_n}`,
      order: row.level_n,
    };
  }
  if (group === "objective") {
    return {
      key: row.obj_code,
      label: row.obj_name,
      order: row.obj_order,
    };
  }
  return {
    key: row.zone_code,
    label: row.zone_code,
    order: row.zone_order,
  };
}

/**
 * Reads filters from URL searchParams (Next 16 plain object).
 */
export function parseLibrarySearchParams(
  raw: Record<string, string | string[] | undefined>,
): LibraryFilters {
  const get = (key: string): string => {
    const v = raw[key];
    if (Array.isArray(v)) return v[0] ?? "";
    return v ?? "";
  };

  const splitCsv = (value: string): string[] =>
    value
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

  const disc = splitCsv(get("disc"));
  const zone = splitCsv(get("zone"));
  const obj = splitCsv(get("obj"));
  const lvl = splitCsv(get("lvl"))
    .map((s) => Number.parseInt(s, 10))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 10);

  const q = get("q");
  const tags = splitCsv(get("tags"));
  const pageRaw = Number.parseInt(get("page"), 10);
  const page = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1;

  return {
    disc,
    zone,
    obj,
    lvl,
    q,
    tags,
    page,
    perPage: PER_PAGE_DEFAULT,
  };
}

/**
 * Parses `?group=` from URL searchParams. Falls back to `zone` for any
 * unrecognised value.
 */
export function parseGroupBy(
  raw: Record<string, string | string[] | undefined>,
): GroupBy {
  const v = raw["group"];
  const value = Array.isArray(v) ? v[0] : v;
  if (value && (GROUP_BY_VALUES as ReadonlyArray<string>).includes(value)) {
    return value as GroupBy;
  }
  return GROUP_BY_DEFAULT;
}

/**
 * Parses `?content=` from URL searchParams. Falls back to `main` for any
 * unrecognised value.
 */
export function parseContentType(
  raw: Record<string, string | string[] | undefined>,
): ContentType {
  const v = raw["content"];
  const value = Array.isArray(v) ? v[0] : v;
  if (
    value &&
    (CONTENT_TYPE_VALUES as ReadonlyArray<string>).includes(value)
  ) {
    return value as ContentType;
  }
  return CONTENT_TYPE_DEFAULT;
}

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

