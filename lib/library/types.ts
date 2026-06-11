/**
 * Tipos y constantes puros de la biblioteca de entrenamientos.
 *
 * Este módulo NO tiene "server-only": se puede importar tanto desde Server
 * Components / server actions como desde componentes "use client". Si alguna
 * vez añades aquí imports server-only (cookies, supabase server client...),
 * romperás el bundle del cliente.
 */

export type DisciplineCode = "natacion" | "ciclismo" | "carrera";
export type ZoneCode = "Z1" | "Z2" | "Z3" | "Z4" | "Z5" | "Z6" | "Z7" | "Z8";
export type GroupBy = "zone" | "level" | "objective";

export const GROUP_BY_VALUES: ReadonlyArray<GroupBy> = [
  "zone",
  "level",
  "objective",
];
export const GROUP_BY_DEFAULT: GroupBy = "zone";

/* -------------------------------------------------------------------------- */
/* Content type (Principal / Calentamiento / Suave / Sesiones)                */
/* -------------------------------------------------------------------------- */

/**
 * Tipo de contenido visible en `/library`.
 * - `main`      — workouts (bloques principales) — comportamiento histórico.
 * - `warmup`    — calentamientos (plantillas del sistema + del coach).
 * - `cooldown`  — vueltas a la calma (plantillas + del coach).
 * - `sessions`  — sesiones compuestas del coach (kind='session').
 * - `my_blocks` — bloques propios del coach (`workout_blocks.owner_user_id = auth.uid()`).
 */
export type ContentType =
  | "main"
  | "warmup"
  | "cooldown"
  | "sessions"
  | "my_blocks";

export const CONTENT_TYPE_VALUES: ReadonlyArray<ContentType> = [
  "main",
  "warmup",
  "cooldown",
  "sessions",
  "my_blocks",
];

export const CONTENT_TYPE_DEFAULT: ContentType = "main";

/** Card minimalista para una plantilla / segmento de warmup-cooldown. */
export interface TemplateCardData {
  /** ID de la sesión `workout_sessions`. */
  session_id: string;
  /** Nombre de la sesión. */
  name: string;
  /** `system` cuando es plantilla del seed (owner_user_id IS NULL). */
  source: "system" | "user";
  /** `warmup` | `cooldown` — heredado del único segmento de la plantilla. */
  segment_kind: "warmup" | "cooldown";
  /** Código de disciplina (`natacion` | `ciclismo` | `carrera`). */
  disc_code: string;
  disc_name: string;
  /** Duración total estimada de la sesión (s). */
  total_duration_estimate_s: number | null;
  /** Descripción libre del único segmento (preview en la card). */
  custom_description: string | null;
  /** Volumen del segmento (m). */
  volume_meters: number | null;
}

/** Card para una sesión compuesta del usuario. */
export interface SessionCardData {
  session_id: string;
  name: string;
  disc_code: string;
  disc_name: string;
  total_duration_estimate_s: number | null;
  segment_count: number;
  notes: string | null;
}

/** Plantillas / sesiones agrupadas por disciplina, mismo shape que workouts. */
export interface TemplatesByDiscipline {
  discipline: {
    code: DisciplineCode | string;
    name: string;
    order: number;
  };
  total: number;
  cards: TemplateCardData[];
}

export interface SessionsByDiscipline {
  discipline: {
    code: DisciplineCode | string;
    name: string;
    order: number;
  };
  total: number;
  cards: SessionCardData[];
}

export interface LibraryCatalog {
  disciplines: Array<{
    id: number;
    code: string;
    name: string;
    order_index: number;
  }>;
  zonesByDiscipline: Record<
    string,
    Array<{ id: number; code: string; order_index: number }>
  >;
  allZoneCodes: string[];
  objectives: Array<{
    id: number;
    code: string;
    name: string;
    order_index: number;
  }>;
  levels: number[];
  levelRows: Array<{ id: number; n: number }>;
}

export interface LibraryFilters {
  disc: string[];
  zone: string[];
  obj: string[];
  lvl: number[];
  q: string;
  tags: string[];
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

export interface WorkoutTagBadge {
  code: string;
  label: string;
  dimension: "fisiologico" | "estructura" | "contexto" | "enfoque";
}

export interface GroupedWorkoutCard {
  id: number;
  variation_index: number;
  description: string;
  block_id: number;
  target_duration_seconds: number | null;
  target_volume_meters: number | null;
  notes: string | null;
  disc_code: string;
  zone_code: string;
  obj_code: string;
  obj_name: string;
  level_n: number;
  /** Tags for this block (populated by server, may be empty). */
  tags: WorkoutTagBadge[];
  /** True when the block has progression_rules (auto-progression enabled). */
  has_auto_progression?: boolean;
}

export interface GroupedWorkoutGroup {
  /** Stable identifier (e.g. "Z4", "L05", "umbral"). */
  key: string;
  /** Human-readable label (e.g. "Z4", "Nivel 5", "Umbral"). */
  label: string;
  /** Numeric order for stable sorting of groups. */
  order: number;
  /** Total number of workouts matching filters in this group (within the discipline). */
  totalInGroup: number;
  /** Whether the RPC truncated rows for this group. */
  truncated: boolean;
  /** The (possibly truncated) workouts shown in this group. */
  workouts: GroupedWorkoutCard[];
}

/**
 * Second-level grouping: workouts grouped first by discipline, then by the
 * chosen group axis (zone / level / objective) inside each discipline.
 */
export interface GroupedWorkoutsByDiscipline {
  discipline: {
    code: DisciplineCode | string;
    name: string;
    order: number;
  };
  /** Sum of `totalInGroup` across all `groups` for this discipline. */
  total: number;
  groups: GroupedWorkoutGroup[];
}

export type SidebarTipo = "block" | "warmup" | "cooldown" | "session";
export type SidebarDisc = "natacion" | "ciclismo" | "carrera";

export interface LibraryNav {
  type: SidebarTipo;
  disc: SidebarDisc;
}

