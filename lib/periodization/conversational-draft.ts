/**
 * Contrato compartido del alta conversacional de periodización (v1 · Básicos).
 *
 * Es la costura de integración entre:
 *  - el extractor (server action `extractDraftPatch`, ver app/(app)/periodization/conversational-actions.ts)
 *  - la UI de superficie partida (components/periodization/conversational-periodization.tsx)
 *
 * Todo lo que vive aquí es PURO y testeable: tipos + merge + validación.
 * Ver docs/specs/alta-conversacional-periodizacion/spec.md
 */

import type { NivelDeDisciplina } from "@/lib/athletes/niveles-por-disciplina";
import type {
  GoalDistance,
  GoalPriority,
  GoalSport,
} from "@/lib/periodization/goal-events-queries";
import type {
  MethodologyCode,
  MethodologyListItem,
} from "@/lib/methodologies/queries";

/** Estado del "lienzo vivo" (los campos del paso Básicos). Editable a mano. */
export interface ConversationalDraft {
  athlete_id: string;
  /** Nombre de la periodización (campo `name` de createPeriodization). */
  periodization_name: string;
  event_name: string;
  /** ISO yyyy-mm-dd o "" */
  event_date: string;
  sport: GoalSport | "";
  distance: GoalDistance | "";
  priority: GoalPriority;
  /** ISO yyyy-mm-dd o "" */
  start_date: string;
  /** ISO yyyy-mm-dd o "" */
  end_date: string;
  /** Se guarda como string para el input; se parsea al enviar. "" = sin especificar. */
  weekly_hours: string;
  /** id de metodología ya resuelto. "" = sin metodología. */
  methodology_id: string;
  /** Preferencias/restricciones en lenguaje natural (acumulativo). */
  preferences_text: string;
  notes: string;
}

export type DraftField = keyof ConversationalDraft;

export function emptyDraft(athleteId = ""): ConversationalDraft {
  return {
    athlete_id: athleteId,
    periodization_name: "",
    event_name: "",
    event_date: "",
    sport: "",
    distance: "",
    priority: "A",
    start_date: "",
    end_date: "",
    weekly_hours: "",
    methodology_id: "",
    preferences_text: "",
    notes: "",
  };
}

/**
 * Parche que devuelve el extractor sobre el borrador. Todos los campos son
 * OPCIONALES: solo se devuelve lo entendido en el último turno. Nunca borra lo
 * que ya hay (salvo corrección explícita del entrenador, que va por edición manual).
 */
export interface DraftPatch {
  athlete_name?: string; // se resuelve a athlete_id por matching difuso
  periodization_name?: string;
  event_name?: string;
  event_date?: string; // ISO
  sport?: GoalSport;
  distance?: GoalDistance;
  priority?: GoalPriority;
  start_date?: string; // ISO
  end_date?: string; // ISO
  weekly_hours?: number;
  methodology_code?: MethodologyCode | null; // null = "sin metodología"
  preferences_text?: string;
  /** Cosas que el extractor no pudo resolver (el copiloto preguntará). */
  ambiguities?: string[];
}

/** Perfil mínimo del atleta que alimenta el saludo/consejo del copiloto. */
export interface AthleteProfileLite {
  first_name: string;
  last_name: string;
  weekly_hours_target: number | null;
  available_days: number[] | null;
  /**
   * Lesiones en vigor y material en lenguaje natural (`fichaDeportivaParaPrompt`,
   * de `athlete_injuries`). `null` = nada que decir. Sustituye al texto libre
   * `constraints_notes`, retirado el 12-oct.
   */
  ficha_deportiva: string | null;
  /** Nivel N1-N10 por disciplina (`athlete_discipline_levels`, el del motor). */
  niveles: NivelDeDisciplina[];
  /** Ciclo de recuperación (N semanas de carga por descarga) — empuja el
   *  troceado de mesociclos hacia bloques compatibles (propose-structure).
   *  Es el ciclo QUE MANDA (excepción → grupo → ficha, `lib/grupos/quien-manda.ts`):
   *  si el atleta está en un grupo, el del grupo. */
  recovery_cycle_weeks: number | null;
  /** De dónde sale `recovery_cycle_weeks` (ausente = de su ficha, sin grupo). */
  recovery_cycle_origen?: "atleta" | "grupo" | "excepcion";
  /** El grupo del atleta, si tiene. Para que el alta lo diga. */
  grupo_nombre?: string | null;
}

/** Entrada del extractor. transcript === "" => modo apertura (saludo, sin patch). */
export interface ExtractDraftInput {
  transcript: string;
  draft: ConversationalDraft;
  athleteProfile?: AthleteProfileLite | null;
  methodologies: MethodologyListItem[];
  /** ISO yyyy-mm-dd, para resolver fechas relativas. */
  today: string;
}

/** Salida del extractor: parche + mensaje del copiloto (consejo / siguiente pregunta). */
export interface ExtractDraftResult {
  patch: DraftPatch;
  reply: string;
}

interface AthleteLite {
  id: string;
  first_name: string;
  last_name: string;
}

function normalize(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

/** Matching difuso de nombre de atleta contra la lista. Devuelve id o "". */
export function resolveAthleteId(name: string, athletes: AthleteLite[]): string {
  const target = normalize(name);
  if (!target) return "";
  // 1) match exacto de nombre completo
  for (const a of athletes) {
    const full = normalize(`${a.first_name} ${a.last_name}`);
    if (full === target) return a.id;
  }
  // 2) inclusión en cualquier sentido (nombre o apellido sueltos)
  for (const a of athletes) {
    const full = normalize(`${a.first_name} ${a.last_name}`);
    if (full.includes(target) || target.includes(normalize(a.first_name))) {
      return a.id;
    }
  }
  return "";
}

/** Resuelve un code de metodología contra el catálogo. Devuelve id o "". */
export function resolveMethodologyId(
  code: MethodologyCode | null | undefined,
  methodologies: MethodologyListItem[],
): string {
  if (!code) return "";
  const found = methodologies.find((m) => m.code === code);
  return found?.id ?? "";
}

/** Concatena preferencias sin duplicar la frase entera. */
function appendPreferences(prev: string, next: string): string {
  const a = prev.trim();
  const b = next.trim();
  if (!b) return a;
  if (!a) return b;
  if (normalize(a).includes(normalize(b))) return a;
  return `${a}; ${b}`;
}

/**
 * Aplica un parche al borrador. NO pisa los campos que el entrenador haya tocado
 * a mano (`touched`). Resuelve athlete_name->id y methodology_code->id.
 */
export function mergeDraftPatch(
  draft: ConversationalDraft,
  patch: DraftPatch,
  ctx: {
    athletes: AthleteLite[];
    methodologies: MethodologyListItem[];
    touched: ReadonlyArray<DraftField>;
  },
): ConversationalDraft {
  const touched = new Set<DraftField>(ctx.touched);
  const next: ConversationalDraft = { ...draft };

  const set = <K extends DraftField>(key: K, value: ConversationalDraft[K]) => {
    if (touched.has(key)) return; // edición manual manda
    next[key] = value;
  };

  if (patch.athlete_name) {
    const id = resolveAthleteId(patch.athlete_name, ctx.athletes);
    if (id) set("athlete_id", id);
  }
  if (patch.periodization_name) set("periodization_name", patch.periodization_name);
  if (patch.event_name) set("event_name", patch.event_name);
  if (patch.event_date) set("event_date", patch.event_date);
  if (patch.sport) set("sport", patch.sport);
  if (patch.distance) set("distance", patch.distance);
  if (patch.priority) set("priority", patch.priority);
  if (patch.start_date) set("start_date", patch.start_date);
  if (patch.end_date) set("end_date", patch.end_date);
  if (typeof patch.weekly_hours === "number" && !Number.isNaN(patch.weekly_hours)) {
    set("weekly_hours", String(patch.weekly_hours));
  }
  if (patch.methodology_code !== undefined) {
    if (patch.methodology_code === null) {
      set("methodology_id", "");
    } else {
      const id = resolveMethodologyId(patch.methodology_code, ctx.methodologies);
      if (id) set("methodology_id", id);
    }
  }
  if (patch.preferences_text) {
    // preferences_text es acumulativo: se concatena aunque esté "touched"
    next.preferences_text = appendPreferences(
      next.preferences_text,
      patch.preferences_text,
    );
  }

  return next;
}

/** ¿Están los campos requeridos para crear? (mismos que el formulario clásico). */
export function requiredComplete(d: ConversationalDraft): boolean {
  return (
    d.athlete_id.length > 0 &&
    d.periodization_name.trim().length > 0 &&
    d.start_date.length > 0 &&
    d.end_date.length > 0 &&
    d.start_date <= d.end_date
  );
}
