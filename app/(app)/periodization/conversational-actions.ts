"use server";

/**
 * Server actions del alta conversacional de periodización (v1 · Básicos).
 *
 * - `extractDraftPatch`: dado el último transcript + el borrador actual + el
 *   perfil del atleta + el catálogo de metodologías, devuelve un PARCHE
 *   estructurado sobre el borrador (DraftPatch) y un mensaje del copiloto
 *   (consejo / siguiente pregunta). Salida estructurada con el AI SDK
 *   (generateObject, modelo gpt-5-mini) reusando el proveedor del repo.
 * - `getAthleteProfileLite`: lee el perfil mínimo del atleta para el saludo.
 *
 * Ver docs/specs/alta-conversacional-periodizacion/spec.md (§5 y §6) y el
 * contrato de tipos en lib/periodization/conversational-draft.ts (NO se toca).
 */

import { generateObject } from "ai";
import { z } from "zod";

import { createClient } from "@/lib/supabase/server";
import { modelFor } from "@/lib/ai/model-config";
import { upsertAthleteField } from "@/lib/athletes/field-actions";
import { isDistanceValidForSport } from "@/lib/periodization/distance-options";
import type {
  AthleteProfileLite,
  DraftPatch,
  ExtractDraftInput,
  ExtractDraftResult,
} from "@/lib/periodization/conversational-draft";
import type {
  GoalDistance,
  GoalPriority,
  GoalSport,
} from "@/lib/periodization/goal-events-queries";
import type { MethodologyCode } from "@/lib/methodologies/queries";

// ─── Enums válidos (para castear/descartar lo que devuelva el LLM) ──────────

const SPORT_VALUES = [
  "triathlon",
  "run",
  "bike",
  "swim",
  "duathlon",
  "other",
] as const satisfies readonly GoalSport[];

const DISTANCE_VALUES = [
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

const PRIORITY_VALUES = ["A", "B", "C"] as const satisfies readonly GoalPriority[];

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

// ─── Esquema de salida del LLM ──────────────────────────────────────────────
// Todo opcional / nullable: el modelo solo devuelve lo entendido. Castearemos y
// validaremos contra los enums DESPUÉS (descartando lo inválido) en vez de
// confiar ciegamente en el LLM.

// TODOS los campos .nullable() (NO .nullish()/.optional()): con @ai-sdk/openai en
// STRICT mode (Structured Outputs, por defecto), un campo .optional()/.nullish() se
// EXCLUYE del `required` del JSON Schema. Si NINGÚN campo es required, OpenAI RECHAZA
// la petición con 400 ("required must include every key in properties") en CADA
// llamada no-apertura; el try/catch de extractDraftPatch la traga y el copiloto
// devuelve el fallbackReply enlatado SIN rellenar el borrador (bug de producción:
// "Tomo nota. ¿Me confirmas la prueba objetivo y la fecha?" en bucle). Con .nullable()
// el campo queda en `required` pero admite null = "no lo he entendido"; sanitizePatch
// ya trata null igual que vacío. NO volver a .nullish()/.optional() aquí.
const PatchSchema = z.object({
  athlete_name: z.string().nullable(),
  periodization_name: z.string().nullable(),
  event_name: z.string().nullable(),
  event_date: z.string().nullable(),
  sport: z.string().nullable(),
  distance: z.string().nullable(),
  priority: z.string().nullable(),
  start_date: z.string().nullable(),
  end_date: z.string().nullable(),
  weekly_hours: z.number().nullable(),
  /**
   * code de metodología o el literal "none" para "sin metodología". null/""
   * => no se toca. Se valida contra el catálogo recibido.
   */
  methodology_code: z.string().nullable(),
  preferences_text: z.string().nullable(),
  ambiguities: z.array(z.string()).nullable(),
});

const ExtractSchema = z.object({
  patch: PatchSchema,
  reply: z.string(),
});

type RawPatch = z.infer<typeof PatchSchema>;

// ─── Prompt ─────────────────────────────────────────────────────────────────

function nonEmpty(s: string | null | undefined): string {
  return s && s.trim() ? s.trim() : "(sin especificar)";
}

function buildSystemPrompt(input: ExtractDraftInput): string {
  const codes = input.methodologies.map((m) => m.code);
  const methodologyCatalog = input.methodologies
    .map((m) => `- ${m.code}: ${m.name} — ${m.description_short}`)
    .join("\n");

  const p = input.athleteProfile ?? null;
  const profileBlock = p
    ? [
        `Nombre: ${nonEmpty(p.first_name)} ${nonEmpty(p.last_name)}`,
        `Horas/semana objetivo: ${p.weekly_hours_target ?? "(sin especificar)"}`,
        `Días disponibles/semana: ${
          Array.isArray(p.available_days) && p.available_days.length > 0
            ? p.available_days.length
            : "(sin especificar)"
        }`,
        `Nivel/condición: ${nonEmpty(p.current_fitness_level)}`,
        `Restricciones/notas: ${nonEmpty(p.constraints_notes)}`,
      ].join("\n")
    : "(no hay perfil de atleta cargado)";

  return [
    "Eres el copiloto de alta de periodización de una app de entrenamiento de triatlón/natación/ciclismo/carrera.",
    "Hablas como un ENTRENADOR: conciso, directo, en español. Una sola pregunta por turno (nada de interrogatorios).",
    "PROHIBIDO usar em-dash (—). Usa guion normal (-).",
    "",
    "Tu tarea tiene DOS salidas en un objeto JSON:",
    "1) `patch`: SOLO los campos que has entendido del último turno del entrenador. No inventes; lo que no esté claro NO se incluye en el patch (se anota en `ambiguities`).",
    "2) `reply`: tu mensaje al entrenador (consejo y/o la siguiente pregunta sobre el campo requerido que falte, o reflejar las preferencias anotadas, o sugerir metodología con criterio en una frase).",
    "",
    "REGLAS DE MAPEO (spec §5):",
    `- HOY es ${input.today}. Resuelve fechas relativas ("en octubre", "dentro de 16 semanas") a ISO yyyy-mm-dd contra HOY. Si el AÑO es ambiguo, NO pongas la fecha: anótalo en ambiguities.`,
    "- Solo emite event_date/start_date/end_date en formato ISO yyyy-mm-dd. Si no puedes, no lo emitas.",
    "- end_date por defecto = event_date si el entrenador no dice otra cosa.",
    "- deporte => distancias válidas. NO propongas una distancia que no encaje con el deporte (p.ej. maratón en triatlón). Si choca, deja la distancia fuera del patch y anótalo en ambiguities.",
    `- sport solo puede ser uno de: ${SPORT_VALUES.join(", ")}.`,
    `- distance solo puede ser uno de: ${DISTANCE_VALUES.join(", ")}.`,
    `- priority solo puede ser uno de: ${PRIORITY_VALUES.join(", ")} (por defecto A si el entrenador la menciona como principal).`,
    "- METODOLOGÍA: si el entrenador NO la menciona explícitamente, NO la pongas en methodology_code (déjalo null). Solo SUGIÉRELA en `reply` con criterio (evento + distancia + nivel + horas). Si SÍ la menciona, mapea al code del catálogo de abajo. Para 'sin metodología' usa el literal \"none\".",
    `- methodology_code válidos: ${codes.length > 0 ? codes.join(", ") : "(catálogo vacío)"} o "none".`,
    "- preferences_text: captura preferencias/restricciones en lenguaje natural (p.ej. 'poco tiempo entre semana', 'priorizar rodillo'). Es ACUMULATIVO; devuelve SOLO lo nuevo de este turno (la app lo concatena). Si no hay nada nuevo, déjalo null.",
    "- periodization_name: nombre claro de la periodización (p.ej. 'Ironman Vitoria 2027').",
    "",
    "CATÁLOGO DE METODOLOGÍAS:",
    methodologyCatalog || "(vacío)",
    "",
    "PERFIL DEL ATLETA:",
    profileBlock,
  ].join("\n");
}

function buildUserPrompt(input: ExtractDraftInput): string {
  const d = input.draft;
  const draftState = [
    `athlete_id: ${d.athlete_id || "(vacío)"}`,
    `periodization_name: ${d.periodization_name || "(vacío)"}`,
    `event_name: ${d.event_name || "(vacío)"}`,
    `event_date: ${d.event_date || "(vacío)"}`,
    `sport: ${d.sport || "(vacío)"}`,
    `distance: ${d.distance || "(vacío)"}`,
    `priority: ${d.priority}`,
    `start_date: ${d.start_date || "(vacío)"}`,
    `end_date: ${d.end_date || "(vacío)"}`,
    `weekly_hours: ${d.weekly_hours || "(vacío)"}`,
    `methodology_id: ${d.methodology_id || "(vacío)"}`,
    `preferences_text: ${d.preferences_text || "(vacío)"}`,
  ].join("\n");

  return [
    "ESTADO ACTUAL DEL BORRADOR (no lo repitas tal cual; úsalo para saber qué falta):",
    draftState,
    "",
    "Campos REQUERIDOS para poder crear: atleta, nombre de la periodización, fecha de inicio, fecha de fin (inicio <= fin).",
    "",
    "ÚLTIMO TURNO DEL ENTRENADOR (transcripción):",
    `"${input.transcript}"`,
    "",
    "Devuelve el patch (solo lo entendido) y tu reply (un consejo y/o UNA pregunta sobre el siguiente requerido que falte).",
  ].join("\n");
}

// Apertura: transcript === "". Saludo proactivo leyendo el perfil + 1ª pregunta
// sobre el campo requerido que falte. Patch vacío. (spec §6.1)
function buildOpeningPrompt(input: ExtractDraftInput): string {
  const d = input.draft;
  const missing: string[] = [];
  if (!d.athlete_id) missing.push("el atleta");
  if (!d.periodization_name && !d.event_name) missing.push("la prueba objetivo");
  if (!d.start_date) missing.push("la fecha de inicio");
  if (!d.end_date && !d.event_date) missing.push("la fecha del evento/fin");

  const firstMissing = missing[0] ?? "los detalles del plan";

  return [
    "Es el INICIO de la conversación: abre tú, sin esperar input. Genera SOLO el campo `reply`; el `patch` debe ir VACÍO (sin campos).",
    "Saluda en una frase y, leyendo el perfil del atleta del system prompt (horas, días, restricciones, nivel), haz un comentario breve y útil.",
    `Luego haz UNA pregunta sobre el primer campo requerido que falta: ${firstMissing}.`,
    "Tono entrenador, conciso, español. Cero em-dash.",
    "Ejemplo de estilo: \"Hola. Para Miguel veo 8 h/sem y 4 días disponibles. ¿Hacia qué prueba y fecha planificamos?\"",
  ].join("\n");
}

// ─── Saneo del patch (cast + descartar inválidos contra enums) ──────────────

function sanitizePatch(raw: RawPatch, input: ExtractDraftInput): DraftPatch {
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
    // si no es un deporte válido, simplemente se descarta.
  }
  if (raw.distance) {
    if (isDistance(raw.distance)) {
      // Validar coherencia deporte -> distancia. El deporte de referencia es el
      // del patch (si llega) o el ya presente en el borrador.
      const refSport: GoalSport | "" =
        patch.sport ?? (isSport(input.draft.sport) ? input.draft.sport : "");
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
    } else if (input.methodologies.some((m) => m.code === code)) {
      patch.methodology_code = code as MethodologyCode;
    }
    // code desconocido => se descarta (no se inventa metodología).
  }
  if (raw.preferences_text && raw.preferences_text.trim()) {
    patch.preferences_text = raw.preferences_text.trim();
  }
  if (ambiguities.length > 0) {
    patch.ambiguities = ambiguities;
  }
  return patch;
}

// ─── Acción principal ────────────────────────────────────────────────────────

/**
 * Extrae un parche estructurado sobre el borrador + un mensaje del copiloto.
 *
 * - transcript === "" => MODO APERTURA: saludo proactivo + 1ª pregunta; patch vacío.
 * - con transcript => extrae el patch y responde con UNA pregunta / consejo.
 *
 * Nunca lanza al cliente: ante error devuelve patch vacío + reply de fallback.
 */
export async function extractDraftPatch(
  input: ExtractDraftInput,
): Promise<ExtractDraftResult> {
  const isOpening = input.transcript.trim() === "";

  try {
    const system = buildSystemPrompt(input);
    const prompt = isOpening
      ? buildOpeningPrompt(input)
      : buildUserPrompt(input);

    const { object } = await generateObject({
      // gpt-5-mini: structured output con constraints (mismo criterio que el
      // resto del repo, ver lib/ai/model-config.ts). Resuelto vía modelFor
      // para que la elección de modelo/proveedor viva en un solo sitio.
      model: modelFor("conversational_draft_extraction"),
      schema: ExtractSchema,
      schemaName: "ConversationalDraftExtraction",
      schemaDescription:
        "Parche estructurado sobre el borrador de periodización + mensaje del copiloto.",
      system,
      prompt,
    });

    const reply = object.reply?.trim() || fallbackReply(input, isOpening);

    // En apertura forzamos patch vacío aunque el modelo devuelva algo.
    const patch = isOpening ? {} : sanitizePatch(object.patch, input);

    return { patch, reply };
  } catch (err) {
    console.error("[extractDraftPatch]", err);
    return { patch: {}, reply: fallbackReply(input, isOpening) };
  }
}

function fallbackReply(input: ExtractDraftInput, isOpening: boolean): string {
  if (isOpening) {
    const name = input.athleteProfile?.first_name?.trim();
    return name
      ? `Hola. Vamos a montar el plan de ${name}. ¿Hacia qué prueba y fecha planificamos?`
      : "Hola. ¿Hacia qué prueba y fecha planificamos?";
  }
  return "Tomo nota. ¿Me confirmas la prueba objetivo y la fecha?";
}

// ─── Captura de horas/semana objetivo en el perfil del atleta ───────────────

/**
 * Persiste `weekly_hours_target` del atleta a partir del valor capturado en el
 * lienzo del alta conversacional (campo "Horas/semana (semana pico)").
 *
 * Reutiliza `upsertAthleteField`, que valida el rango (0-100), comprueba el rol
 * via RLS y registra el cambio en `athlete_field_history`. Devuelve un resultado
 * sencillo; el llamante NO debe bloquear la creación de la periodización si esto
 * falla (la captura es best-effort, ver spec §8).
 *
 * @param rawHours string del input (ej. "8", "8.5"). Vacío o inválido => no-op.
 */
export async function setAthleteWeeklyHoursTarget(
  athleteId: string,
  rawHours: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!athleteId) return { ok: false, error: "Falta el atleta." };

  const trimmed = (rawHours ?? "").trim();
  if (!trimmed) return { ok: true }; // vacío => no se toca

  const parsed = Number(trimmed.replace(",", "."));
  if (!Number.isFinite(parsed) || parsed < 0) {
    return { ok: false, error: "Horas/semana no válidas." };
  }

  const res = await upsertAthleteField({
    athleteId,
    field: "weekly_hours_target",
    value: parsed,
  });
  return res.ok ? { ok: true } : { ok: false, error: res.error };
}

// ─── Perfil del atleta (saludo del copiloto) ─────────────────────────────────

/**
 * Lee el perfil mínimo del atleta para alimentar el saludo/consejo del copiloto.
 * Devuelve null si no existe o ante error. Usa el cliente Supabase server-side
 * estándar del repo (lib/supabase/server).
 */
export async function getAthleteProfileLite(
  athleteId: string,
): Promise<AthleteProfileLite | null> {
  if (!athleteId) return null;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("athletes")
      .select(
        "first_name, last_name, weekly_hours_target, available_days, constraints_notes, current_fitness_level",
      )
      .eq("id", athleteId)
      .maybeSingle();

    if (error) {
      console.error("[getAthleteProfileLite]", error);
      return null;
    }
    if (!data) return null;

    return {
      first_name: data.first_name ?? "",
      last_name: data.last_name ?? "",
      weekly_hours_target: data.weekly_hours_target ?? null,
      available_days: (data.available_days as number[] | null) ?? null,
      constraints_notes: data.constraints_notes ?? null,
      current_fitness_level: data.current_fitness_level ?? null,
    };
  } catch (err) {
    console.error("[getAthleteProfileLite]", err);
    return null;
  }
}
