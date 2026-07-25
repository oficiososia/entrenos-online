/**
 * Piezas PURAS del copiloto de ALTA de periodización (pantalla `/periodization/nueva`).
 *
 * Este copiloto NO tiene tools: es un `generateObject` de una pasada que devuelve
 * un parche sobre el borrador + un mensaje. Quien crea el plan es la UI (el botón
 * "Crear periodización"), no el modelo. De ahí los tres guardarraíles de este
 * fichero, todos deterministas y testeables sin LLM:
 *
 *  1. **No repreguntar** — `confirmedLines` / `missingRequiredFields` calculan en
 *     código qué está ya cerrado en el borrador y qué falta, y el prompt recibe
 *     esas dos listas en lenguaje de entrenador (nunca UUIDs ni nombres de
 *     columna). El modelo solo puede preguntar por lo que está en "FALTA".
 *  2. **No mentir** — `detectCreateIntent` + `claimsPlanCreated` +
 *     `truthfulCreationReply`: si el copiloto afirma que ha creado el plan pero la
 *     app no lo ha creado, se SUSTITUYE su mensaje por la verdad.
 *  3. **No filtrar tecnicismos** — `sanitizeCopilotReply` traduce cualquier código
 *     interno (`block_issurin`) o nombre de columna (`athlete_id`) que se escape
 *     al mensaje visible.
 *
 * Se importa desde la server action `app/(app)/periodization/conversational-actions.ts`
 * y desde el componente cliente `components/periodization/conversational-periodization.tsx`,
 * así que TODO aquí es puro y agnóstico de entorno (ni `server-only` ni `"use server"`).
 */

import type {
  MethodologyCode,
  MethodologyListItem,
} from "@/lib/methodologies/queries";
import type {
  ConversationalDraft,
  DraftPatch,
} from "@/lib/periodization/conversational-draft";
import type {
  GoalDistance,
  GoalPriority,
  GoalSport,
} from "@/lib/periodization/goal-events-queries";
import {
  distanceLabel,
  isDistanceValidForSport,
} from "@/lib/periodization/distance-options";

/* -------------------------------------------------------------------------- */
/* Tipos                                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Intención del turno según el modelo. `create_plan` = el entrenador ha pedido
 * cerrar y crear el plan; la UI decidirá si puede (borrador completo) o no.
 */
export type DraftIntent = "create_plan" | "continue";

/** Turno de la conversación que se envía como contexto al modelo. */
export interface CopilotTurn {
  role: "assistant" | "user";
  text: string;
}

/** Catálogo mínimo necesario para traducir código interno -> nombre legible. */
export type MethodologyLabel = Pick<MethodologyListItem, "code" | "name">;

/* -------------------------------------------------------------------------- */
/* Etiquetas legibles (idioma de entrenador, nunca códigos)                    */
/* -------------------------------------------------------------------------- */

const SPORT_LABELS: Record<GoalSport, string> = {
  triathlon: "Triatlón",
  run: "Carrera a pie",
  bike: "Ciclismo",
  swim: "Natación",
  duathlon: "Duatlón",
  other: "Otro",
};

const PRIORITY_LABELS: Record<GoalPriority, string> = {
  A: "A - Principal",
  B: "B - Secundario",
  C: "C - Auxiliar",
};

/** Nombre legible de un deporte. Nunca devuelve el código crudo si lo conoce. */
export function sportLabel(sport: GoalSport | ""): string {
  return sport ? (SPORT_LABELS[sport] ?? sport) : "";
}

/** Nombre legible de la prioridad del evento. */
export function priorityLabel(priority: GoalPriority): string {
  return PRIORITY_LABELS[priority] ?? priority;
}

/** Nombre legible de una metodología a partir de su id. "" si no hay ninguna. */
export function methodologyNameById(
  methodologyId: string,
  methodologies: readonly MethodologyListItem[],
): string {
  if (!methodologyId) return "";
  return methodologies.find((m) => m.id === methodologyId)?.name ?? "";
}

/* -------------------------------------------------------------------------- */
/* Qué falta / qué está confirmado                                             */
/* -------------------------------------------------------------------------- */

/**
 * Campos REQUERIDOS que aún faltan para poder crear, en lenguaje de entrenador.
 * Mismo criterio que `requiredComplete` (lib/periodization/conversational-draft).
 * Devuelve [] cuando el borrador ya se puede crear.
 */
export function missingRequiredFields(draft: ConversationalDraft): string[] {
  const missing: string[] = [];
  if (!draft.athlete_id) missing.push("el atleta");
  if (!draft.periodization_name.trim()) missing.push("el nombre del plan");
  if (!draft.start_date) missing.push("la fecha de inicio");
  if (!draft.end_date) missing.push("la fecha de fin");
  if (
    draft.start_date &&
    draft.end_date &&
    draft.start_date > draft.end_date
  ) {
    missing.push("un rango de fechas válido (el fin cae antes que el inicio)");
  }
  return missing;
}

/**
 * Líneas de "YA CONFIRMADO" que se inyectan en el prompt. Es la lista blanca de
 * cosas que el copiloto tiene PROHIBIDO volver a preguntar o pedir que se
 * confirmen. Solo valores resueltos y legibles: ni ids, ni códigos.
 */
export function confirmedLines(
  draft: ConversationalDraft,
  ctx: {
    /** Nombre ya resuelto del atleta seleccionado (del perfil). */
    athleteName?: string | null;
    methodologies: readonly MethodologyListItem[];
  },
): string[] {
  const lines: string[] = [];

  if (draft.athlete_id) {
    const name = ctx.athleteName?.trim();
    lines.push(
      `Atleta: ${name || "el atleta ya seleccionado en el borrador"} (elegido y confirmado)`,
    );
  }
  if (draft.periodization_name.trim()) {
    lines.push(`Nombre del plan: "${draft.periodization_name.trim()}"`);
  }
  if (draft.start_date) lines.push(`Fecha de inicio: ${draft.start_date}`);
  if (draft.end_date) lines.push(`Fecha de fin: ${draft.end_date}`);
  if (draft.event_name.trim()) {
    lines.push(`Prueba objetivo: ${draft.event_name.trim()}`);
  }
  if (draft.event_date) lines.push(`Fecha de la prueba: ${draft.event_date}`);
  if (draft.sport) lines.push(`Deporte: ${sportLabel(draft.sport)}`);
  if (draft.distance) lines.push(`Distancia: ${distanceLabel(draft.distance)}`);
  if (draft.priority) {
    lines.push(`Prioridad de la prueba: ${priorityLabel(draft.priority)}`);
  }
  if (draft.weekly_hours.trim()) {
    lines.push(`Horas por semana en la semana pico: ${draft.weekly_hours.trim()}`);
  }

  const methodologyName = methodologyNameById(
    draft.methodology_id,
    ctx.methodologies,
  );
  if (methodologyName) {
    lines.push(
      `Metodología: ${methodologyName} (YA APLICADA y decidida - no recomiendes ninguna otra)`,
    );
  }
  if (draft.preferences_text.trim()) {
    lines.push(`Preferencias anotadas: ${draft.preferences_text.trim()}`);
  }

  return lines;
}

/* -------------------------------------------------------------------------- */
/* Intención de crear                                                          */
/* -------------------------------------------------------------------------- */

function normalizeText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

/**
 * El entrenador dice explícitamente "no lo crees todavía". Gana siempre sobre
 * los patrones afirmativos.
 */
const CREATE_NEGATIONS: RegExp[] = [
  /\bno\s+(lo|la)?\s*cre[ae]/,
  /\b(aun|todavia)\s+no\b/,
  /\bantes\s+de\s+crear/,
  /\bsin\s+crear/,
  /\bespera\b/,
];

/**
 * Órdenes de cierre del entrenador: "créalo ya", "crea el plan", "guárdalo".
 * Conservador a propósito: preferimos NO auto-crear ante la duda (el modelo
 * también puede marcar la intención, y ambas señales se combinan con OR).
 */
const CREATE_PATTERNS: RegExp[] = [
  /\bcrea(l[oa]|mel[oa]|nosl[oa])\b/,
  /\b(crea|crear|creame|crearlo)\s+(el\s+plan|la\s+periodizacion|el\s+plan\s+ya)\b/,
  /\b(crea|crear)\s+(ya|ahora)\b/,
  /\bda(lo|le)?\s+de\s+alta\b/,
  /\bguarda(l[oa])\b/,
  /\bguarda\s+(el\s+plan|la\s+periodizacion)\b/,
  /\b(hazlo|dale)\s+(ya|ahora)\b/,
  /\badelante\b[^.]*\bcrea/,
];

/**
 * ¿El entrenador está pidiendo CREAR el plan ya? Determinista, sin LLM: es la
 * red de seguridad para el fallo "le digo créalo cinco veces y no lo crea".
 */
export function detectCreateIntent(transcript: string): boolean {
  const text = normalizeText(transcript);
  if (!text.trim()) return false;
  if (CREATE_NEGATIONS.some((re) => re.test(text))) return false;
  return CREATE_PATTERNS.some((re) => re.test(text));
}

/** Castea el `intent` crudo del modelo. Cualquier cosa rara => "continue". */
export function parseIntent(raw: unknown): DraftIntent {
  return raw === "create_plan" ? "create_plan" : "continue";
}

/* -------------------------------------------------------------------------- */
/* "Afirma lo que no hace"                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Frases con las que el copiloto se atribuye una creación que NO puede ejecutar
 * ("Listo. Procedo a crear...", "ya está creada"). Si la app no ha creado nada,
 * el mensaje se sustituye por `truthfulCreationReply`.
 */
const CREATION_CLAIM_PATTERNS: RegExp[] = [
  /\b(procedo|paso|voy)\s+a\s+(crear|generar|dar\s+de\s+alta)/,
  /\bestoy\s+(creando|generando)/,
  /\b(lo|la)\s+estoy\s+creando/,
  /\bhe\s+(creado|generado|dado\s+de\s+alta)/,
  /\bhemos\s+creado/,
  /\b(plan|periodizacion)\s+(ya\s+)?(creado|creada|generado|generada)/,
  /\b(creado|creada)\s+(el\s+plan|la\s+periodizacion)/,
  /\bya\s+(esta|queda)\s+(creado|creada|guardado|guardada)/,
  /\b(queda|dejo)\s+(creado|creada)/,
  /\bcre(o|are)\s+(el\s+plan|la\s+periodizacion)\b/,
  /\bcreando\s+(el\s+plan|la\s+periodizacion)/,
  /\bacabo\s+de\s+crear/,
];

/**
 * ¿El mensaje del copiloto afirma (o promete como hecho) que ha creado el plan?
 * Se evalúa sobre el texto sin tildes para tolerar "está"/"esta", "creé"/"cree".
 */
export function claimsPlanCreated(reply: string): boolean {
  const text = normalizeText(reply);
  return CREATION_CLAIM_PATTERNS.some((re) => re.test(text));
}

/** Une una lista en español natural: "a, b y c". */
function joinEs(items: readonly string[]): string {
  if (items.length === 0) return "";
  if (items.length === 1) return items[0];
  return `${items.slice(0, -1).join(", ")} y ${items[items.length - 1]}`;
}

/**
 * Mensaje HONESTO cuando el entrenador pide crear pero la app no ha creado nada.
 * Nunca promete una acción: o dice qué falta, o dice que pulse el botón.
 */
export function truthfulCreationReply(missing: readonly string[]): string {
  if (missing.length === 0) {
    return "El borrador está completo. Pulsa Crear periodización y lo cierro.";
  }
  return `Todavía no puedo crear el plan: falta ${joinEs(missing)}. Dímelo y lo cierro.`;
}

/** Mensaje cuando la app SÍ ha lanzado la creación en este turno. */
export function creationLaunchedReply(planName: string): string {
  const name = planName.trim();
  return name
    ? `Creando el plan "${name}". Te llevo a los objetivos de los bloques.`
    : "Creando el plan. Te llevo a los objetivos de los bloques.";
}

/* -------------------------------------------------------------------------- */
/* Saneo del mensaje visible (cero códigos internos)                           */
/* -------------------------------------------------------------------------- */

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Nombres de columna / campos internos que se han visto (o se podrían ver)
 * filtrados al chat. Se ordenan por longitud descendente al aplicar para que
 * `weekly_hours_target` gane a `weekly_hours`.
 */
const FIELD_JARGON: Record<string, string> = {
  athlete_id: "el atleta",
  athlete_name: "el nombre del atleta",
  methodology_id: "la metodología",
  methodology_code: "la metodología",
  periodization_id: "el plan",
  periodization_name: "el nombre del plan",
  event_name: "el nombre de la prueba",
  event_date: "la fecha de la prueba",
  start_date: "la fecha de inicio",
  end_date: "la fecha de fin",
  weekly_hours_target: "las horas por semana",
  weekly_hours: "las horas por semana",
  preferences_text: "las preferencias",
  phase_code: "la fase",
  mesocycle_id: "el mesociclo",
  available_days: "los días disponibles",
  constraints_notes: "las restricciones",
};

/**
 * ¿Merece la pena traducir este código de metodología? Si el nombre legible ya
 * contiene el código como palabra (code "cejuela" -> name "Cejuela"), no hay
 * nada técnico que arreglar y sustituir solo duplicaría texto.
 */
function needsTranslation(code: string, name: string): boolean {
  if (!code || !name) return false;
  const asWord = new RegExp(`\\b${escapeRegExp(code)}\\b`, "i");
  return !asWord.test(name);
}

/**
 * Traduce a idioma de entrenador cualquier tecnicismo que se haya escapado al
 * mensaje visible: códigos de metodología (`block_issurin`), nombres de columna
 * (`athlete_id`), em-dash y comillas de código.
 *
 * Es un guardarraíl, no la solución: el prompt ya prohíbe escribirlos y ya no
 * recibe ids crudos. Esto garantiza que un despiste del modelo no llegue al
 * entrenador.
 */
export function sanitizeCopilotReply(
  reply: string,
  methodologies: readonly MethodologyLabel[] = [],
): string {
  let out = reply;

  // 1) Códigos de metodología -> nombre legible del catálogo.
  for (const m of methodologies) {
    if (!needsTranslation(m.code, m.name)) continue;
    const re = new RegExp(`[\`"']?\\b${escapeRegExp(m.code)}\\b[\`"']?`, "gi");
    out = out.replace(re, m.name);
  }

  // 2) Nombres de campo internos -> etiqueta de entrenador (más largos primero).
  const keys = Object.keys(FIELD_JARGON).sort((a, b) => b.length - a.length);
  for (const key of keys) {
    const re = new RegExp(`[\`"']?\\b${escapeRegExp(key)}\\b[\`"']?`, "gi");
    out = out.replace(re, FIELD_JARGON[key]);
  }

  // 3) Restos de formato de código y em-dash (el prompt ya los prohíbe).
  out = out.replace(/`([^`\n]*)`/g, "$1");
  out = out.replace(/[—–]/g, "-");

  return out.replace(/[ \t]{2,}/g, " ").trim();
}

/* -------------------------------------------------------------------------- */
/* Bloques del prompt                                                          */
/* -------------------------------------------------------------------------- */

/** Cuántos turnos previos se envían como contexto (suficiente y barato). */
export const HISTORY_TURNS = 10;

/**
 * Historial reciente en texto plano. Sin él, el copiloto no recuerda qué
 * recomendó y se contradice de un turno a otro.
 */
export function buildHistoryBlock(
  history: readonly CopilotTurn[] | undefined,
): string {
  const turns = (history ?? []).slice(-HISTORY_TURNS);
  if (turns.length === 0) return "";
  const lines = turns.map(
    (t) => `${t.role === "user" ? "Entrenador" : "Tú"}: ${t.text.trim()}`,
  );
  return [
    "CONVERSACIÓN HASTA AHORA (el más reciente al final). No repitas lo que ya has dicho ni",
    "vuelvas a recomendar lo que ya recomendaste:",
    ...lines,
  ].join("\n");
}

/**
 * Bloque de estado del borrador con DOS listas cerradas: lo confirmado (tabú
 * para preguntas) y lo que falta (lo único preguntable). En lenguaje de
 * entrenador, sin un solo id ni nombre de columna.
 */
export function buildDraftStateBlock(
  draft: ConversationalDraft,
  ctx: {
    athleteName?: string | null;
    methodologies: readonly MethodologyListItem[];
  },
): string {
  const confirmed = confirmedLines(draft, ctx);
  const missing = missingRequiredFields(draft);

  const parts: string[] = [];

  parts.push(
    "YA CONFIRMADO EN EL BORRADOR - PROHIBIDO volver a preguntarlo o pedir que se confirme:",
  );
  parts.push(
    confirmed.length > 0
      ? confirmed.map((l) => `- ${l}`).join("\n")
      : "- (todavía no hay nada confirmado)",
  );
  parts.push("");

  if (missing.length > 0) {
    parts.push(
      "FALTA PARA PODER CREAR - es lo ÚNICO sobre lo que puedes preguntar:",
    );
    parts.push(missing.map((l) => `- ${l}`).join("\n"));
    parts.push("");
    parts.push(
      "Pregunta por el PRIMERO de esa lista. Una sola pregunta. Nada más.",
    );
  } else {
    parts.push(
      "NO FALTA NADA: el borrador ya se puede crear. NO hagas ninguna pregunta ni pidas",
    );
    parts.push(
      "confirmaciones. Di en una frase que está listo e invita a crearlo.",
    );
  }

  return parts.join("\n");
}

/* -------------------------------------------------------------------------- */
/* Saneo del patch del extractor (LLM crudo -> DraftPatch validado)            */
/* -------------------------------------------------------------------------- */

/**
 * Valores de enum aceptados. Se exponen para que el prompt del extractor
 * (conversational-actions.ts) enumere exactamente lo que el modelo puede emitir,
 * y para castear/descartar aquí lo que devuelva.
 */
export const SPORT_VALUES = [
  "triathlon",
  "run",
  "bike",
  "swim",
  "duathlon",
  "other",
] as const satisfies readonly GoalSport[];

export const DISTANCE_VALUES = [
  "sprint",
  "olympic",
  "70.3",
  "ironman",
  "half_marathon",
  "marathon",
  "5k",
  "10k",
  "ultra",
  "custom",
] as const satisfies readonly GoalDistance[];

export const PRIORITY_VALUES = [
  "A",
  "B",
  "C",
] as const satisfies readonly GoalPriority[];

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isSport(v: unknown): v is GoalSport {
  return typeof v === "string" && (SPORT_VALUES as readonly string[]).includes(v);
}
function isDistance(v: unknown): v is GoalDistance {
  return (
    typeof v === "string" && (DISTANCE_VALUES as readonly string[]).includes(v)
  );
}
function isPriority(v: unknown): v is GoalPriority {
  return (
    typeof v === "string" && (PRIORITY_VALUES as readonly string[]).includes(v)
  );
}
function isIsoDate(v: unknown): v is string {
  return typeof v === "string" && ISO_DATE.test(v);
}

/**
 * Nombres de día -> ISO (lunes=1 .. domingo=7). Incluye las iniciales de la app
 * (L/M/X/J/V/S/D, donde M=martes y X=miércoles, ver lib/format WEEKDAY_LABELS) y
 * las formas naturales que puede soltar la transcripción de voz. Es una red de
 * seguridad: el modelo ya recibe la orden de emitir números ISO en el prompt.
 */
const DAY_NAME_TO_ISO: Record<string, number> = {
  lunes: 1, lun: 1, l: 1, monday: 1, mon: 1,
  martes: 2, mart: 2, mar: 2, ma: 2, m: 2, tuesday: 2, tue: 2,
  miercoles: 3, mierc: 3, mier: 3, mie: 3, x: 3, wednesday: 3, wed: 3,
  jueves: 4, juev: 4, jue: 4, j: 4, thursday: 4, thu: 4,
  viernes: 5, vier: 5, vie: 5, v: 5, friday: 5, fri: 5,
  sabado: 6, sab: 6, s: 6, saturday: 6, sat: 6,
  domingo: 7, dom: 7, d: 7, sunday: 7, sun: 7,
};

/**
 * Normaliza los días disponibles que devuelve el extractor a ISO 1-7 únicos y
 * ordenados. Acepta números (lo esperado) y, defensivamente, cadenas con número
 * o con nombre de día. Devuelve null si no hay nada válido (no se toca el perfil).
 */
export function parseAvailableDays(raw: unknown): number[] | null {
  if (!Array.isArray(raw)) return null;
  const out = new Set<number>();
  for (const item of raw) {
    if (typeof item === "number") {
      if (Number.isInteger(item) && item >= 1 && item <= 7) out.add(item);
    } else if (typeof item === "string") {
      const t = item.trim();
      if (/^\d+$/.test(t)) {
        const n = Number(t);
        if (n >= 1 && n <= 7) out.add(n);
      } else {
        const n = DAY_NAME_TO_ISO[normalizeText(t)];
        if (n) out.add(n);
      }
    }
  }
  if (out.size === 0) return null;
  return [...out].sort((a, b) => a - b);
}

/**
 * Forma cruda del patch tal y como lo emite el modelo (todo nullable). Es el
 * `z.infer` del PatchSchema del extractor sin acoplarnos a Zod aquí.
 */
export interface RawDraftPatch {
  athlete_name?: string | null;
  periodization_name?: string | null;
  event_name?: string | null;
  event_date?: string | null;
  sport?: string | null;
  distance?: string | null;
  priority?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  weekly_hours?: number | null;
  methodology_code?: string | null;
  preferences_text?: string | null;
  available_days?: ReadonlyArray<number | string> | null;
  ambiguities?: string[] | null;
}

/**
 * Castea y valida la salida cruda del modelo contra los enums y la coherencia
 * deporte->distancia, descartando lo inválido en vez de confiar en el LLM. Puro
 * y testeable sin llamar al modelo (ver periodization-draft-prompt.test.ts).
 *
 * Separa `availableDays` del `DraftPatch` a propósito: los días disponibles NO
 * son un campo del borrador de la periodización sino un atributo del ATLETA (se
 * persisten en su perfil), así que viajan aparte hasta la UI.
 */
export function sanitizeDraftPatch(
  raw: RawDraftPatch,
  ctx: {
    /** Deporte ya presente en el borrador, para validar la distancia. */
    draftSport: GoalSport | "";
    /** Códigos de metodología válidos del catálogo. */
    methodologyCodes: readonly string[];
  },
): { patch: DraftPatch; availableDays: number[] | null } {
  const patch: DraftPatch = {};
  const ambiguities: string[] = Array.isArray(raw.ambiguities)
    ? [...raw.ambiguities]
    : [];

  if (raw.athlete_name && raw.athlete_name.trim()) {
    patch.athlete_name = raw.athlete_name.trim();
  }
  if (raw.periodization_name && raw.periodization_name.trim()) {
    patch.periodization_name = raw.periodization_name.trim();
  }
  if (raw.event_name && raw.event_name.trim()) {
    patch.event_name = raw.event_name.trim();
  }
  if (raw.event_date) {
    if (isIsoDate(raw.event_date)) patch.event_date = raw.event_date;
    else ambiguities.push(`fecha del evento no resuelta: "${raw.event_date}"`);
  }
  if (raw.start_date) {
    if (isIsoDate(raw.start_date)) patch.start_date = raw.start_date;
    else ambiguities.push(`fecha de inicio no resuelta: "${raw.start_date}"`);
  }
  if (raw.end_date) {
    if (isIsoDate(raw.end_date)) patch.end_date = raw.end_date;
    else ambiguities.push(`fecha de fin no resuelta: "${raw.end_date}"`);
  }
  if (raw.sport) {
    if (isSport(raw.sport)) patch.sport = raw.sport;
    // deporte inválido => se descarta.
  }
  if (raw.distance) {
    if (isDistance(raw.distance)) {
      // Validar coherencia deporte -> distancia. El deporte de referencia es el
      // del patch (si llega) o el ya presente en el borrador.
      const refSport: GoalSport | "" =
        patch.sport ?? (isSport(ctx.draftSport) ? ctx.draftSport : "");
      if (
        !refSport ||
        raw.distance === "custom" ||
        isDistanceValidForSport(raw.distance, refSport)
      ) {
        patch.distance = raw.distance;
      } else {
        ambiguities.push(
          `la distancia "${raw.distance}" no encaja con el deporte "${refSport}"`,
        );
      }
    }
  }
  if (raw.priority && isPriority(raw.priority)) {
    patch.priority = raw.priority;
  }
  if (typeof raw.weekly_hours === "number" && !Number.isNaN(raw.weekly_hours)) {
    if (raw.weekly_hours > 0 && raw.weekly_hours <= 40) {
      patch.weekly_hours = raw.weekly_hours;
    }
  }
  if (raw.methodology_code !== undefined && raw.methodology_code !== null) {
    const code = raw.methodology_code.trim();
    if (code === "none" || code === "") {
      patch.methodology_code = null;
    } else if (ctx.methodologyCodes.includes(code)) {
      patch.methodology_code = code as MethodologyCode;
    }
    // code desconocido => se descarta (no se inventa metodología).
  }
  if (raw.preferences_text && raw.preferences_text.trim()) {
    patch.preferences_text = raw.preferences_text.trim();
  }

  const availableDays = parseAvailableDays(raw.available_days);

  if (ambiguities.length > 0) {
    patch.ambiguities = ambiguities;
  }
  return { patch, availableDays };
}
