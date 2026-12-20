/**
 * Tipos y constantes puros de la biblioteca de entrenamientos.
 *
 * Este módulo NO tiene "server-only": se puede importar tanto desde Server
 * Components / server actions como desde componentes "use client". Si alguna
 * vez añades aquí imports server-only (cookies, supabase server client...),
 * romperás el bundle del cliente.
 */

import type { StructureStatus } from "@/lib/workouts/structure";
/**
 * Reusado desde lib/periodization/queries.ts (server-only) para alimentar
 * `SessionBlocksSummary` (components/sessions/session-blocks-summary.tsx)
 * en la card de la biblioteca. `import type` se borra en compilación
 * (tsconfig "isolatedModules"): no arrastra código server-only al bundle de
 * cliente. Mismo patrón que ya usa session-blocks-summary.tsx, consumido a
 * su vez desde árboles "use client" (components/periodization/assignment-card.tsx).
 */
import type { SessionSegmentSummary } from "@/lib/periodization/queries";

export type { StructureStatus, SessionSegmentSummary };
/**
 * NOTA: este `DisciplineCode` es LOCAL a la biblioteca (grupos de
 * calentamiento/cooldown/sesión, `TemplatesByDiscipline`/`SessionsByDiscipline`
 * más abajo). NO es el mismo tipo que `lib/workouts/parser.ts` o
 * `lib/workouts/trainingpeaks-format.ts` exportan bajo el mismo nombre — ese
 * gobierna la notación de pasos y la exportación a TrainingPeaks/ZWO, y
 * "gimnasio" NO entra ahí (no hay notación de pasos ni export de zonas para
 * una sesión de fuerza). Ver `docs/ESTRUCTURA.md` y la nota de `LadderDisc`
 * más abajo antes de propagar este tipo a un fichero nuevo.
 */
export type DisciplineCode = "natacion" | "ciclismo" | "carrera" | "gimnasio";
export type ZoneCode = "Z1" | "Z2" | "Z3" | "Z4" | "Z5" | "Z6" | "Z7" | "Z8";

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
  /**
   * Notación de la pieza para la vista previa de la card: las N series unidas
   * por " · " en orden de `position`. NO es "la descripción del único
   * segmento" — una pieza puede tener varias (sus 46 calentamientos
   * recompuestos tienen de 2 a 5).
   */
  custom_description: string | null;
  /** Volumen de la pieza (m): la SUMA de sus series. */
  volume_meters: number | null;
  /**
   * Cuántas series tiene la pieza. La card lo enseña para que se sepa que hay
   * más dentro antes de abrirla (`/library/piezas/[sessionId]`).
   */
  segment_count: number;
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
  /**
   * Segmentos de la sesión, ordenados por `position` — alimenta
   * `SessionBlocksSummary` en la card de la grilla (reuso del componente ya
   * usado en la celda de periodización). Ver `getUserSessionsRaw` en
   * lib/library/queries.ts para el nested select acotado que los produce.
   */
  segments: SessionSegmentSummary[];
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

/**
 * Card para una TRANSICIÓN (brick): sesión con ≥1 segmento
 * `segment_kind='transition'` (docs/specs/biblioteca-transiciones/design.md).
 * Sin agrupación por disciplina — una transición combina dos, el filtro
 * mono-disciplina de Natación/Bici/Carrera no aplica (ver LibraryTopbar).
 */
export interface TransitionCardData {
  session_id: string;
  name: string;
  /** `system` = seed del histórico (owner_user_id NULL), `user` = del coach. */
  source: "system" | "user";
  /** Disciplina LÍDER (arranque) — workout_sessions.discipline_id, ya NOT NULL. */
  lead_disc_code: string;
  lead_disc_name: string;
  total_duration_estimate_s: number | null;
  segment_count: number;
  notes: string | null;
  /** Segmentos ordenados por `position` — alimenta `SessionBlocksSummary`. */
  segments: SessionSegmentSummary[];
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

export type SidebarTipo =
  | "block"
  | "warmup"
  | "cooldown"
  | "session"
  | "transition"
  /** «Últimos cambios» de la biblioteca, como pestaña (fase 7). */
  | "cambios";
/**
 * Disciplinas de la barra lateral de Biblioteca. "gimnasio" se sumó
 * 2026-08-11 (decisión del entrenador: "gimnasio es disciplina de verdad, le
 * falta la superficie") — pero NO tiene escalera de niveles (zona × objetivo
 * × 10 peldaños) como las otras tres: su "catálogo" son 39 ejercicios con
 * patrón/material/fases/régimen (`lib/strength/catalog.ts`), no una escalera.
 * Por eso casi nada que consuma `SidebarDisc` debería aceptar "gimnasio" tal
 * cual — usa `LadderDisc` (justo debajo) en todo lo que sea hoja/mapa/celda/
 * notación, y dejar `SidebarDisc` completo solo para el chrome genérico de
 * navegación (topbar, parseLibraryNav, la página que decide qué panel pintar).
 */
export type SidebarDisc = "natacion" | "ciclismo" | "carrera" | "gimnasio";

/**
 * `SidebarDisc` MENOS "gimnasio" — las disciplinas con escalera de niveles.
 * Úsalo en cualquier componente/función que hable de zona, objetivo, nivel o
 * notación de pasos (CatalogMap, CatalogSheet, CellLevelsScreen, la ruta
 * `/library/celda/...`, `getCatalogSheet`): esas piezas no tienen sentido
 * para gimnasio y NO deben poder recibirlo ni en tiempo de compilación. Si
 * necesitas las tres disciplinas de escalera como array, `LADDER_DISCS` de
 * abajo ya las tiene tipadas.
 */
export type LadderDisc = Exclude<SidebarDisc, "gimnasio">;

export const LADDER_DISCS: readonly LadderDisc[] = ["natacion", "ciclismo", "carrera"];

export const VALID_ZONE_CODES: ReadonlyArray<ZoneCode> = [
  "Z1",
  "Z2",
  "Z3",
  "Z4",
  "Z5",
  "Z6",
  "Z7",
  "Z8",
];

export const OBJECTIVE_CODES = [
  "mantenimiento",
  "desarrollo_activar",
  "desarrollo_generico",
  "desarrollo_habilidad",
  "desarrollo_progresion",
] as const;

export type ObjectiveCode = (typeof OBJECTIVE_CODES)[number];

export const OBJECTIVE_LABELS: Record<ObjectiveCode, string> = {
  mantenimiento: "Mantenimiento",
  desarrollo_activar: "Activar",
  desarrollo_generico: "Genérico",
  desarrollo_habilidad: "Habilidad",
  desarrollo_progresion: "Progresión",
};

/**
 * Nombre legible de un objetivo, para cualquier sitio que reciba el CÓDIGO.
 *
 * El código (`desarrollo_progresion`) es la clave del catálogo y viaja por la
 * API; el entrenador no tiene por qué leerlo nunca. Un código desconocido se
 * devuelve tal cual: preferimos enseñar algo feo a esconder un dato.
 */
export function objectiveLabel(code: string | null | undefined): string {
  if (!code) return "";
  return OBJECTIVE_LABELS[code as ObjectiveCode] ?? code;
}

/** Filters specific to the block browsing path (type=block). */
export interface BlockAxisFilters {
  /** Zone code, e.g. "Z4". Absent = no filter. */
  zone: ZoneCode | null;
  /** Objective code, e.g. "desarrollo_habilidad". Absent = no filter. */
  obj: ObjectiveCode | null;
  /** Level N (1-10). Absent = no filter. */
  lvl: number | null;
}

export interface LibraryNav {
  type: SidebarTipo;
  disc: SidebarDisc;
  /** Axis filters — only applicable when type === "block". */
  axisFilters: BlockAxisFilters;
}
