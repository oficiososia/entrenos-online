import "server-only";

import { createClient } from "@/lib/supabase/server";

export type DisciplineCode = "natacion" | "ciclismo" | "carrera";
export type ZoneCode = "Z1" | "Z2" | "Z3" | "Z4" | "Z5" | "Z6" | "Z7" | "Z8";

export interface LibraryCatalog {
  disciplines: Array<{
    id: number;
    code: string;
    name: string;
    order_index: number;
  }>;
  zonesByDiscipline: Record<string, Array<{ id: number; code: string; order_index: number }>>;
  allZoneCodes: string[];
  objectives: Array<{ id: number; code: string; name: string; order_index: number }>;
  levels: number[];
  levelRows: Array<{ id: number; n: number }>;
}

export interface LibraryFilters {
  disc: string[];
  zone: string[];
  obj: string[];
  lvl: number[];
  q: string;
  page: number;
  perPage: number;
}

export interface LibraryRow {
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
  total_count: number;
}

export interface LibraryQueryResult {
  rows: LibraryRow[];
  total: number;
  totalGlobal: number;
}

const PER_PAGE_DEFAULT = 50;

/**
 * Fetches the catalogue rows needed to render the filters. Tiny tables.
 */
export async function fetchLibraryCatalog(): Promise<LibraryCatalog> {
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
}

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
 * Calls the `filter_workouts` Postgres RPC with all filters applied.
 * Returns the paginated rows plus the total count of matching workouts.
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

  // The RPC is not in the generated TS types. Cast args + result locally.
  const { data, error } = await supabase.rpc(
    "filter_workouts",
    args as unknown as Record<string, unknown>,
  );

  if (error) {
    // Surface a useful message but don't crash the page — render zero results.
    console.error("[queryLibrary] filter_workouts RPC error:", error);
    return { rows: [], total: 0, totalGlobal: await fetchTotalWorkoutsCount() };
  }

  const rows = (data as LibraryRow[] | null) ?? [];
  const total = rows.length > 0 ? Number(rows[0].total_count) : 0;
  const totalGlobal = await fetchTotalWorkoutsCount();

  return { rows, total, totalGlobal };
}

/**
 * Aggregate counts grouped by (zone, objective) for a given discipline+level.
 * Used by the "Por celda" view.
 */
export interface CellAggregate {
  zone_code: string;
  zone_order: number;
  obj_code: string;
  obj_order: number;
  count: number;
  workout_ids: number[];
}

export async function fetchCellAggregates(args: {
  disciplineCode: string;
  levelN: number;
}): Promise<CellAggregate[]> {
  const supabase = await createClient();

  // Use the RPC with discipline+level filters, no pagination ceiling: 10k cap is safe (302 blocks max).
  const filtered = await queryLibrary({
    disc: [args.disciplineCode],
    zone: [],
    obj: [],
    lvl: [args.levelN],
    q: "",
    page: 1,
    perPage: 5000,
  });

  // Defensive fallback: if the RPC didn't return the rows we expected, query
  // workouts directly with the same filters.
  let rows: Array<{
    zone_code: string;
    zone_order: number;
    obj_code: string;
    obj_order: number;
    id: number;
  }> = filtered.rows.map((r) => ({
    zone_code: r.zone_code,
    zone_order: r.zone_order,
    obj_code: r.obj_code,
    obj_order: r.obj_order,
    id: r.id,
  }));

  if (rows.length === 0) {
    // The RPC may be unavailable; fall back to a typed embedding so the
    // "Por celda" view still shows something usable.
    const { data } = await supabase
      .from("workouts")
      .select(
        `
          id,
          workout_blocks!inner (
            disciplines!inner ( code ),
            zones!inner ( code, order_index ),
            objectives!inner ( code, order_index ),
            athlete_levels!inner ( n )
          )
        `,
      )
      .eq("workout_blocks.disciplines.code", args.disciplineCode)
      .eq("workout_blocks.athlete_levels.n", args.levelN);

    type Embedded = {
      id: number;
      workout_blocks: {
        zones: { code: string; order_index: number } | null;
        objectives: { code: string; order_index: number } | null;
      } | null;
    };
    rows = ((data as unknown as Embedded[] | null) ?? [])
      .map((w) => {
        const z = w.workout_blocks?.zones;
        const o = w.workout_blocks?.objectives;
        if (!z || !o) return null;
        return {
          zone_code: z.code,
          zone_order: z.order_index,
          obj_code: o.code,
          obj_order: o.order_index,
          id: w.id,
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);
  }

  const grouped = new Map<string, CellAggregate>();
  for (const r of rows) {
    const key = `${r.zone_code}::${r.obj_code}`;
    const existing = grouped.get(key);
    if (existing) {
      existing.count += 1;
      existing.workout_ids.push(r.id);
    } else {
      grouped.set(key, {
        zone_code: r.zone_code,
        zone_order: r.zone_order,
        obj_code: r.obj_code,
        obj_order: r.obj_order,
        count: 1,
        workout_ids: [r.id],
      });
    }
  }
  return Array.from(grouped.values()).sort(
    (a, b) => a.zone_order - b.zone_order || a.obj_order - b.obj_order,
  );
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
  const pageRaw = Number.parseInt(get("page"), 10);
  const page = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1;

  return {
    disc,
    zone,
    obj,
    lvl,
    q,
    page,
    perPage: PER_PAGE_DEFAULT,
  };
}
