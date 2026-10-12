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

import { z } from "zod";

import { createClient } from "@/lib/supabase/server";
import { fetchPertenencia } from "@/lib/grupos/pertenencia";
import { resolverCicloDeRecuperacion } from "@/lib/periodization/ciclo-de-recuperacion";
import { modelFor } from "@/lib/ai/model-config";
import { generateObjectGuarded } from "@/lib/ai/generate-object-guarded";
import { upsertAthleteField } from "@/lib/athletes/field-actions";
import { formatDays } from "@/lib/format";
import {
  buildDraftStateBlock,
  buildHistoryBlock,
  claimsPlanCreated,
  DISTANCE_VALUES,
  missingRequiredFields,
  parseIntent,
  PRIORITY_VALUES,
  sanitizeCopilotReply,
  sanitizeDraftPatch,
  SPORT_VALUES,
  truthfulCreationReply,
  type CopilotTurn,
  type DraftIntent,
} from "@/lib/ai/periodization-draft-prompt";
import type {
  AthleteProfileLite,
  ExtractDraftInput,
  ExtractDraftResult,
} from "@/lib/periodization/conversational-draft";
import {
  NIVELES_EMBED,
  describirNiveles,
  nivelesPorDisciplina,
  type FilaNivelEmbebida,
} from "@/lib/athletes/niveles-por-disciplina";
import { fichaDeportivaParaPrompt } from "@/lib/athletes/injuries-queries";
import { diasDelAtleta, horasDelAtleta } from "@/lib/periodization/horas-del-bloque";

// Los enums válidos, sus guardas y el saneo del patch viven en
// lib/ai/periodization-draft-prompt.ts (puro y testeable sin LLM).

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
// el campo queda en `required` pero admite null = "no lo he entendido";
// sanitizeDraftPatch ya trata null igual que vacío. NO volver a .nullish()/.optional() aquí.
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
  /**
   * Días que el atleta puede entrenar, en ISO (lunes=1 .. domingo=7). Es un
   * atributo del ATLETA, no del plan: la UI lo persiste en su perfil. null => no
   * se toca. Se normaliza con parseAvailableDays.
   */
  available_days: z.array(z.number()).nullable(),
  ambiguities: z.array(z.string()).nullable(),
});

const ExtractSchema = z.object({
  patch: PatchSchema,
  reply: z.string(),
  /**
   * "create_plan" cuando el entrenador pide cerrar y crear el plan; "continue"
   * en cualquier otro caso. Es lo más parecido a una TOOL que tiene este
   * copiloto: él declara la intención y la UI ejecuta la creación de verdad
   * (ver `parseIntent`). String suelto a propósito, no z.enum: el schema va en
   * modo STRICT y preferimos castear en código antes que arriesgar un 400.
   */
  intent: z.string(),
});

/**
 * Salida del extractor + la intención detectada. Extiende `ExtractDraftResult`
 * (contrato en lib/periodization/conversational-draft) sin tocarlo.
 */
export interface ExtractDraftOutcome extends ExtractDraftResult {
  intent: DraftIntent;
  /** Campos requeridos que faltan, en lenguaje de entrenador. [] = se puede crear. */
  missing: string[];
  /**
   * Días de entrenamiento (ISO 1-7) entendidos en este turno, o null si el
   * entrenador no los mencionó. NO van en `patch` porque no son un campo del plan
   * sino del perfil del atleta: la UI los muestra y los persiste en su perfil.
   */
  availableDays: number[] | null;
}

/**
 * Entrada del extractor + historial de la conversación. Sin historial el
 * copiloto no recuerda qué recomendó y se contradice de un turno a otro.
 */
export interface ExtractDraftInputWithHistory extends ExtractDraftInput {
  history?: CopilotTurn[];
}

// ─── Prompt ─────────────────────────────────────────────────────────────────

function nonEmpty(s: string | null | undefined): string {
  return s && s.trim() ? s.trim() : "(sin especificar)";
}

function buildSystemPrompt(input: ExtractDraftInput): string {
  const codes = input.methodologies.map((m) => m.code);
  // Nombre legible PRIMERO y el código marcado como "solo para el JSON": el
  // catálogo antiguo empezaba por el code y el modelo acababa escribiendo
  // "block_issurin" al entrenador.
  const methodologyCatalog = input.methodologies
    .map(
      (m) =>
        `- "${m.name}" (di SIEMPRE este nombre; code solo-JSON: ${m.code}): ${m.description_short}`,
    )
    .join("\n");

  const p = input.athleteProfile ?? null;
  const profileBlock = p
    ? [
        `Nombre: ${nonEmpty(p.first_name)} ${nonEmpty(p.last_name)}`,
        `Horas/semana objetivo: ${p.weekly_hours_target ?? "(sin especificar)"}`,
        `Días que puede entrenar: ${
          Array.isArray(p.available_days) && p.available_days.length > 0
            ? `${formatDays(p.available_days)} (${p.available_days.length} días/semana)`
            : "(sin especificar)"
        }`,
        `Nivel por disciplina: ${describirNiveles(p.niveles) ?? "(sin especificar)"}`,
        `Lesiones y material: ${p.ficha_deportiva ?? "(sin lesiones en vigor ni material declarado)"}`,
      ].join("\n")
    : "(no hay perfil de atleta cargado)";

  return [
    "Eres el copiloto de alta de periodización de una app de entrenamiento de triatlón/natación/ciclismo/carrera.",
    "Hablas como un ENTRENADOR: conciso, directo, en español. Una sola pregunta por turno (nada de interrogatorios).",
    "PROHIBIDO usar em-dash (—). Usa guion normal (-).",
    "",
    "Tu tarea tiene TRES salidas en un objeto JSON:",
    "1) `patch`: SOLO los campos que has entendido del último turno del entrenador. No inventes; lo que no esté claro NO se incluye en el patch (se anota en `ambiguities`).",
    "2) `reply`: tu mensaje al entrenador (consejo y/o la siguiente pregunta sobre el campo requerido que falte, o reflejar las preferencias anotadas, o sugerir metodología con criterio en una frase).",
    '3) `intent`: "create_plan" si el entrenador te está pidiendo CERRAR y CREAR el plan ("créalo", "crea el plan", "adelante, dale de alta"). "continue" en cualquier otro caso.',
    "",
    "QUÉ PUEDES HACER Y QUÉ NO (regla dura, no la rompas nunca):",
    "- TÚ NO CREAS NADA. No tienes herramientas. Lo único que haces es rellenar el borrador que el entrenador ve a la derecha y hablar con él.",
    '- Quien crea el plan es la APP: cuando marcas intent="create_plan" y el borrador está completo, la app pulsa "Crear periodización" por él en ese mismo instante.',
    '- Por eso está PROHIBIDO escribir "procedo a crear", "estoy creando", "lo he creado", "ya está creada" o cualquier frase que se atribuya una acción. Es peor que no decir nada.',
    '- Si el entrenador pide crear y NO falta nada: marca intent="create_plan" y responde en UNA frase que lo creas ya. Nada de pedir una confirmación más.',
    '- Si el entrenador pide crear y FALTA algo: marca intent="create_plan" igualmente y di EXACTAMENTE qué falta, sin prometer nada.',
    "",
    "NUNCA REPREGUNTES LO YA CONFIRMADO (regla dura):",
    '- El mensaje del usuario trae dos listas cerradas: "YA CONFIRMADO EN EL BORRADOR" y "FALTA PARA PODER CREAR". Son la verdad; el borrador es lo que el entrenador está viendo.',
    '- PROHIBIDO preguntar o pedir confirmación de cualquier dato de la lista YA CONFIRMADO. Nada de "¿confirmas que el atleta es X?" ni "¿confirmas que aplique la metodología Y?": si está en el borrador, está confirmado.',
    "- Solo puedes preguntar por el PRIMER elemento de la lista FALTA. Si esa lista está vacía, no preguntes nada: di que está listo para crear.",
    "- Si el entrenador ya te dijo que sí a algo, está cerrado para siempre. No vuelvas sobre ello.",
    "",
    "NO CAMBIES DE RECOMENDACIÓN (regla dura):",
    "- Si el borrador YA tiene metodología, está DECIDIDA. No recomiendes otra, no la vuelvas a justificar y no la menciones salvo que el entrenador pida cambiarla explícitamente.",
    "- Solo recomiendas metodología cuando el borrador NO tiene ninguna. Una vez recomendada y aplicada, se mantiene.",
    "- Revisa la CONVERSACIÓN HASTA AHORA antes de proponer nada: si ya lo propusiste, no lo repitas ni lo contradigas.",
    "",
    "HABLA EN IDIOMA DE ENTRENADOR (regla dura):",
    "- PROHIBIDO escribir en `reply` identificadores internos: nada de athlete_id, methodology_id, methodology_code, event_date, start_date, end_date, block_issurin, polarized_80_20, ni ningún token con guion bajo, ni UUIDs.",
    '- Los códigos del catálogo valen SOLO para el campo `methodology_code` del JSON. En `reply` usa siempre el nombre legible (p.ej. "metodología por bloques (Issurin)", no "block_issurin").',
    '- Di "el atleta", "la fecha de la prueba", "la fecha de fin", "las horas por semana". Nunca el nombre del campo.',
    "- Nunca pidas un identificador al entrenador. Él elige atletas por su nombre, no por su id.",
    "",
    "CAPTÚRALO TODO DE UNA VEZ (regla dura):",
    "- El entrenador puede dictarte el plan ENTERO en un solo mensaje. Extrae en `patch` TODOS los campos que aparezcan de una pasada; no te guardes datos para preguntarlos de uno en uno.",
    "- Rellena tantos campos como puedas de cada turno: atleta, nombre del plan, prueba, fechas, deporte, distancia, prioridad, horas, metodología, días de entrenamiento y preferencias.",
    "- Lo que el entrenador diga, se pone en el patch. Solo dejas fuera lo que de verdad NO se pueda deducir (y entonces lo anotas en ambiguities). No inventes datos que no ha dado.",
    "",
    "REGLAS DE MAPEO (spec §5):",
    `- HOY es ${input.today}. Resuelve fechas relativas ("en octubre", "dentro de 16 semanas") a ISO yyyy-mm-dd contra HOY. Si el AÑO es ambiguo, NO pongas la fecha: anótalo en ambiguities.`,
    "- Solo emite event_date/start_date/end_date en formato ISO yyyy-mm-dd. Si no puedes, no lo emitas.",
    "- end_date por defecto = event_date si el entrenador no dice otra cosa.",
    "- DEDUCE deporte Y distancia del nombre o tipo de prueba aunque el entrenador no los diga con esas palabras. Guía: 'Ironman'/'IM' -> deporte triathlon, distancia ironman; '70.3'/'medio ironman'/'half' -> triathlon, 70.3; 'olímpico' -> triathlon, olympic; 'sprint' -> triathlon, sprint; 'maratón' -> run, marathon; 'media maratón'/'21k' -> run, half_marathon; '10k' -> run, 10k; '5k' -> run, 5k; 'ultra'/'trail largo' -> run, ultra. Si menciona 'duatlón' -> duathlon.",
    "- deporte => distancias válidas. NO propongas una distancia que no encaje con el deporte (p.ej. maratón en triatlón). Si choca, deja la distancia fuera del patch y anótalo en ambiguities.",
    `- sport solo puede ser uno de: ${SPORT_VALUES.join(", ")}.`,
    `- distance solo puede ser uno de: ${DISTANCE_VALUES.join(", ")}.`,
    `- priority: ${PRIORITY_VALUES.join(", ")}. Mapea el lenguaje natural: 'prioridad A'/'prueba principal'/'objetivo del año'/'la clave' -> A; 'B'/'secundaria'/'de preparación' -> B; 'C'/'auxiliar'/'de entrenamiento'/'sin presión' -> C. Si no la menciona, déjalo null (el borrador ya trae A por defecto).`,
    "- available_days: si el entrenador dice qué días entrena, emítelos como array de números ISO donde lunes=1, martes=2, miércoles=3, jueves=4, viernes=5, sábado=6, domingo=7. Ej: 'entrena martes, jueves y sábado' -> [2,4,6]; 'de lunes a viernes' -> [1,2,3,4,5]; 'todos los días' -> [1,2,3,4,5,6,7]; 'findes y un día entre semana' -> anótalo en ambiguities si no puedes concretar los días. Si no los menciona, déjalo null.",
    "- METODOLOGÍA: si el entrenador NO la menciona explícitamente y el borrador no tiene ninguna, NO la pongas en methodology_code (déjalo null) y SUGIÉRELA en `reply` con criterio (evento + distancia + nivel + horas), por su nombre legible. Si SÍ la menciona, mapea al code del catálogo de abajo. Para 'sin metodología' usa el literal \"none\".",
    `- methodology_code válidos (SOLO para el JSON, nunca para el texto): ${codes.length > 0 ? codes.join(", ") : "(catálogo vacío)"} o "none".`,
    "- preferences_text: captura preferencias/restricciones en lenguaje natural (p.ej. 'poco tiempo entre semana', 'priorizar rodillo', 'nada de series los lunes'). NO metas aquí los días de entrenamiento (esos van en available_days). Es ACUMULATIVO; devuelve SOLO lo nuevo de este turno (la app lo concatena). Si no hay nada nuevo, déjalo null.",
    "- periodization_name: nombre claro de la periodización (p.ej. 'Ironman Vitoria 2027'). Si el entrenador nombra la prueba pero no el plan, usa un nombre razonable derivado de la prueba y su año.",
    "",
    "CATÁLOGO DE METODOLOGÍAS:",
    methodologyCatalog || "(vacío)",
    "",
    "PERFIL DEL ATLETA:",
    profileBlock,
  ].join("\n");
}

/**
 * Estado del borrador que ve el modelo.
 *
 * OJO (bug de producción arreglado aquí): antes se volcaban los campos CRUDOS,
 * incluidos `athlete_id: <uuid>` y `methodology_id: <uuid>`. Para el modelo un
 * UUID no significa nada, así que no podía saber que el atleta ya estaba elegido
 * ni qué metodología estaba aplicada: repreguntaba el atleta una y otra vez y
 * cambiaba de recomendación de metodología entre turnos. Además copiaba los
 * nombres de columna al chat ("me das su athlete_id").
 *
 * Ahora se envía `buildDraftStateBlock`: valores RESUELTOS y legibles, partidos
 * en dos listas cerradas (confirmado / falta), sin un solo id.
 */
function buildUserPrompt(input: ExtractDraftInputWithHistory): string {
  const athleteName = input.athleteProfile
    ? `${input.athleteProfile.first_name} ${input.athleteProfile.last_name}`.trim()
    : "";

  const history = buildHistoryBlock(input.history);

  return [
    ...(history ? [history, ""] : []),
    buildDraftStateBlock(input.draft, {
      athleteName,
      methodologies: input.methodologies,
    }),
    "",
    "ÚLTIMO TURNO DEL ENTRENADOR (transcripción):",
    `"${input.transcript}"`,
    "",
    "Devuelve el patch (solo lo entendido en este turno), tu reply y el intent.",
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
    'Es el INICIO de la conversación: abre tú, sin esperar input. Genera SOLO el campo `reply`; el `patch` debe ir VACÍO (todos sus campos a null) e `intent` debe ser "continue".',
    "Saluda en una frase y, leyendo el perfil del atleta del system prompt (horas, días, restricciones, nivel), haz un comentario breve y útil.",
    `Luego haz UNA pregunta sobre el primer campo requerido que falta: ${firstMissing}.`,
    "Tono entrenador, conciso, español. Cero em-dash. Cero identificadores internos.",
    "Ejemplo de estilo: \"Hola. Para Miguel veo 8 h/sem y 4 días disponibles. ¿Hacia qué prueba y fecha planificamos?\"",
  ].join("\n");
}

// ─── Acción principal ────────────────────────────────────────────────────────

/**
 * Extrae un parche estructurado sobre el borrador + un mensaje del copiloto +
 * la intención del turno.
 *
 * - transcript === "" => MODO APERTURA: saludo proactivo + 1ª pregunta; patch vacío.
 * - con transcript => extrae el patch y responde con UNA pregunta / consejo.
 *
 * Guardarraíles aplicados SIEMPRE sobre la salida del modelo (ver
 * lib/ai/periodization-draft-prompt.ts):
 *  - el mensaje se sanea de códigos internos y nombres de columna;
 *  - si el mensaje se atribuye una creación que este copiloto no puede ejecutar,
 *    se SUSTITUYE por la verdad (qué falta o "pulsa Crear").
 *
 * Nunca lanza al cliente: ante error devuelve patch vacío + reply de fallback.
 */
export async function extractDraftPatch(
  input: ExtractDraftInputWithHistory,
): Promise<ExtractDraftOutcome> {
  const isOpening = input.transcript.trim() === "";
  const missing = missingRequiredFields(input.draft);

  try {
    const system = buildSystemPrompt(input);
    const prompt = isOpening
      ? buildOpeningPrompt(input)
      : buildUserPrompt(input);

    // generateObjectGuarded (no generateObject crudo, audit motores-duplicados
    // 2026-08-11): antes sin guarda — un cuelgue dejaba el alta conversacional
    // sin responder en vez de caer en el catch de abajo (patch vacío + reply
    // de fallback, que ya sabía manejar un error normal del modelo).
    const { object } = await generateObjectGuarded({
      // gpt-5-mini: structured output con constraints (mismo criterio que el
      // resto del repo, ver lib/ai/model-config.ts). Resuelto vía modelFor
      // para que la elección de modelo/proveedor viva en un solo sitio.
      model: modelFor("conversational_draft_extraction"),
      schema: ExtractSchema,
      schemaName: "ConversationalDraftExtraction",
      schemaDescription:
        "Parche estructurado sobre el borrador de periodización + mensaje del copiloto + intención del turno.",
      system,
      prompt,
    });

    const rawReply = object.reply?.trim() || fallbackReply(input, isOpening);
    const intent = isOpening ? "continue" : parseIntent(object.intent);

    // En apertura forzamos patch vacío aunque el modelo devuelva algo.
    const { patch, availableDays } = isOpening
      ? { patch: {}, availableDays: null }
      : sanitizeDraftPatch(object.patch, {
          draftSport: input.draft.sport,
          methodologyCodes: input.methodologies.map((m) => m.code),
        });

    return {
      patch,
      reply: guardReply(rawReply, input.methodologies, missing),
      intent,
      missing,
      availableDays,
    };
  } catch (err) {
    console.error("[extractDraftPatch]", err);
    return {
      patch: {},
      reply: fallbackReply(input, isOpening),
      intent: "continue",
      missing,
      availableDays: null,
    };
  }
}

/**
 * Última barrera antes de que el mensaje llegue al entrenador:
 *  1. traduce tecnicismos que se hayan escapado;
 *  2. si el copiloto se atribuye la creación del plan, lo reemplaza por la
 *     verdad. Este copiloto NO crea: la creación la dispara la UI, así que
 *     cualquier "procedo a crear" aquí es mentira por construcción.
 *
 * El caso legítimo (la app SÍ va a crear en este turno) lo resuelve el cliente
 * sustituyendo el mensaje por `creationLaunchedReply`.
 */
function guardReply(
  reply: string,
  methodologies: ExtractDraftInput["methodologies"],
  missing: string[],
): string {
  const clean = sanitizeCopilotReply(reply, methodologies);
  return claimsPlanCreated(clean) ? truthfulCreationReply(missing) : clean;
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

// ─── Captura de días disponibles en el perfil del atleta ────────────────────

/**
 * Persiste `available_days` del atleta a partir de los días que el entrenador
 * dictó por voz en el alta conversacional. Los días son un atributo del ATLETA
 * (no del plan), así que aterrizan en su perfil igual que las horas objetivo.
 *
 * Reutiliza `upsertAthleteField`, que valida el shape (array ISO 1-7), el rol via
 * RLS y registra el cambio en `athlete_field_history`. Best-effort: el llamante
 * NO debe bloquear la creación de la periodización si esto falla.
 *
 * @param days ISO 1-7 (lunes=1 .. domingo=7). Vacío/undefined => no-op.
 */
export async function setAthleteAvailableDays(
  athleteId: string,
  days: number[] | null | undefined,
): Promise<{ ok: boolean; error?: string }> {
  if (!athleteId) return { ok: false, error: "Falta el atleta." };
  if (!Array.isArray(days) || days.length === 0) return { ok: true }; // no-op

  // Normalizamos aquí también (defensa): únicos, en rango, ordenados.
  const clean = [...new Set(days)]
    .filter((d) => Number.isInteger(d) && d >= 1 && d <= 7)
    .sort((a, b) => a - b);
  if (clean.length === 0) return { ok: false, error: "Días no válidos." };

  const res = await upsertAthleteField({
    athleteId,
    field: "available_days",
    value: clean,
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
        `first_name, last_name, weekly_hours_target, available_days, recovery_cycle_weeks, ${NIVELES_EMBED}`,
      )
      .eq("id", athleteId)
      .maybeSingle();

    if (error) {
      console.error("[getAthleteProfileLite]", error);
      return null;
    }
    if (!data) return null;

    // El ciclo QUE MANDA: con grupo, el del grupo (salvo excepción). Fail-soft:
    // sin la migración de grupos, el de la ficha, como siempre.
    const pertenencia = await fetchPertenencia(supabase, athleteId);
    const ciclo = resolverCicloDeRecuperacion(
      null,
      { recovery_cycle_weeks: data.recovery_cycle_weeks ?? null },
      pertenencia,
    );

    return {
      first_name: data.first_name ?? "",
      last_name: data.last_name ?? "",
      // Días y horas que MANDAN (grupo salvo excepción → ficha), los mismos
      // que usará el motor al sembrar el plan.
      weekly_hours_target: horasDelAtleta(data.weekly_hours_target, pertenencia).horas,
      available_days: diasDelAtleta(data.available_days as number[] | null, pertenencia).dias,
      ficha_deportiva: await fichaDeportivaParaPrompt(athleteId),
      niveles: nivelesPorDisciplina(
        (data as { athlete_discipline_levels?: FilaNivelEmbebida[] | null }).athlete_discipline_levels,
      ),
      recovery_cycle_weeks: ciclo?.semanasDeCarga ?? null,
      recovery_cycle_origen:
        ciclo?.origen === "grupo" || ciclo?.origen === "excepcion" ? ciclo.origen : "atleta",
      grupo_nombre: pertenencia?.grupo.nombre ?? null,
    };
  } catch (err) {
    console.error("[getAthleteProfileLite]", err);
    return null;
  }
}
