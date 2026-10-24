/**
 * Semántica del dominio: el extracto que orienta al modelo (`describe_domain`)
 * y los catálogos vivos (`list_methodologies` / `list_phases` / `list_zones`).
 *
 * `DOMAIN_SUMMARY` está HARDCODEADO a propósito, no leído de `docs/bd/` en
 * runtime: en Vercel el bundle de una route handler no arrastra ficheros
 * markdown del repo, y un `readFile` en caliente sería un fallo silencioso en
 * producción. El precio es que hay que mantener los dos sincronizados — por
 * eso el texto dice de dónde viene y `docs/bd/README.md` ya obliga a tocar esa
 * carpeta en toda migración que cambie el esquema.
 *
 * Módulo puro salvo las tres funciones de catálogo, que reciben el cliente por
 * parámetro.
 */

import { dbError, type McpToolError } from "@/lib/mcp/contract";
import type { McpSupabase } from "@/lib/mcp/client";

/* -------------------------------------------------------------------------- */
/* describe_domain                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Mapa mental mínimo para que un modelo externo opere sin ingeniería inversa.
 * Sintetiza `docs/bd/{DATABASE_SCHEMA,JSONB_SCHEMAS,RPC_REFERENCE}.md`; se
 * queda en lo que cambia una decisión (cadenas de propiedad, vocabularios
 * cerrados, invariantes) y NO reproduce las ~57 tablas una a una.
 */
export const DOMAIN_SUMMARY = `
# Entrenos Online — mapa de dominio para agentes (extracto de docs/bd/)

## Qué es esto
App de UN entrenador de triatlón que planifica a sus atletas. Postgres en
Supabase (~57 tablas). Este servidor MCP es de LECTURA + PROPUESTA: puede leer
todo el dominio del coach y crear propuestas 'pending', pero NUNCA escribe el
calendario. Materializar una propuesta es siempre un clic del coach en la app
(«Propuestas de IA», en la temporada del atleta) — doctrina "propone-no-pisa".

## Jerarquía del plan (de arriba abajo)
athletes -> periodizations (plan con fechas y metodología)
  -> mesocycles (bloque de 3-6 semanas, con FASE, "modo del coach" y su MINI
     SEMANA: mesocycle_week_sessions si el bloque tiene la suya; si no, rige la
     semana tipo de la temporada, periodization_day_preferences)
    -> microcycles (semana; week_start SIEMPRE lunes)
      -> workout_assignments (sesión colocada en un día)
Toda la cadena hereda la propiedad de athletes.coach_id.

## Catálogo de entrenos (la "biblioteca")
workout_families (entreno lógico; ata los 10 niveles)
  -> workout_blocks (CELDA = disciplina x zona x objetivo x nivel N1..N10)
    -> workouts (PELDAÑOS de la celda, variation_index 1..10)
Un peldaño es la MISMA sesión con otra FORMA: del 1 (troceado, blando) al 10
(continuo, duro). La "dureza" (workouts.hardness, 0..1) es DERIVADA de
workouts.structure junto con density, continuity, pieces, longest_bout,
zone_amount, recovery_amount, measure_unit. Nunca se editan a mano.

## Vocabularios CERRADOS (usa exactamente estos códigos)
- disciplinas: natacion | ciclismo | carrera  (+ 'gimnasio' SOLO en
  mesocycle_discipline_intent)
- zonas: Z1..Z8 (por disciplina; Z4 ~ umbral, cruza el 1.0 del umbral)
- objetivos: mantenimiento | desarrollo_activar | desarrollo_habilidad |
  desarrollo_progresion | desarrollo_generico
- fases (training_phases.code): base | especifico | pico | descarga |
  transicion | mantenimiento. OJO: las tablas de metodología aceptan ADEMÁS el
  vocabulario legado base|build|peak|race.
- modo del bloque (mesocycles.coach_block_mode): base | calidad | descarga |
  afinamiento
- loading_pattern: 4+1 | 3+1 | 2+1 | 1+1 | custom (semanas carga+descarga)
- microcycle_type: CARGA | IMPACTO | REC
- niveles: N1..N10 (athlete_discipline_levels, uno por disciplina, INDEPENDIENTES)
- prioridad de evento: A (taper completo) | B (taper 2-3 días) | C (train-through)
- distancias de evento: sprint | olympic | 70.3 | ironman | half_marathon |
  marathon | 5k | 10k | ultra | custom
- días de la semana: 1=lunes .. 7=domingo (ISO), en athletes.available_days y
  en periodization_day_preferences

## Umbrales y zonas del atleta (cascada de 3 niveles)
1. level_thresholds: referencia por (nivel x disciplina)
2. athlete_thresholds: umbral CANÓNICO del atleta, lo escribe SOLO el coach
   (natación s/100m, carrera s/km, ciclismo FTP en W/kg)
3. athlete_zone_overrides: override manual de una zona concreta
zone_definitions da el % (pct_low/pct_high) de cada zona sobre el umbral.
El atleta puede PROPONER un umbral (athlete_threshold_proposals) — decide el
coach. No existe zone_definitions.thresholds; no lo inventes.

## Carga: dos monedas
- TSS (workout_assignments.planned_tss, microcycles.target_tss) y el PMC
  (ctl/atl/tsb), que NO está en ninguna tabla: se calcula al vuelo desde el
  TSS de las ACTIVIDADES (intervals_activities y trainingpeaks_activities
  fundidas: la misma sesión por las dos vías cuenta una vez; Strava se retiró
  el 24-oct-2026) y las correcciones del coach
  (workout_assignments.actual_tss con actual_tss_source='coach'). El ctl/tsb
  que devuelven list_athletes y get_athlete_context es el de hoy.
- ECO (escuela Cejuela, la metodología ancla del proyecto): minutos en zona x
  valor de zona x factor de disciplina (carrera 1.0, natación 0.75, ciclismo 0.5).

## structure (el JSONB central de workouts/workout_blocks)
{ version: 1, steps: Step[], pool_length_m? } con
Step = { type: 'repeat'|'interval'|'rest'|'ramp', reps?, children?,
         distance_m? XOR duration_s?, target?: {zone, metric, pct_low, pct_high,
         modifier}, send_off_s?, stroke?, mode?, equipment?, ramp_from?,
         ramp_to?, note? }
Ejemplo (10x4'Z4 con 1'30" de descanso):
{"version":1,"steps":[{"type":"repeat","reps":10,"children":[
  {"type":"interval","duration_s":240,"target":{"zone":"Z4"}},
  {"type":"rest","duration_s":90}]}]}
Natación va en METROS (distance_m) y con send_off_s para las salidas "c/".

## Propuestas (la única escritura de este MCP)
ai_workout_proposals: user_id (el coach) + microcycle_id + scheduled_date +
(workout_id | session_id | proposed_workout_structure+meta) + rationale +
status pending|accepted|rejected. El coach acepta en la app y la RPC
accept_proposal_atomic (o create_workout_and_assign si el workout es nuevo)
crea el workout_assignment real en una transacción.

## Lo que este MCP NO expone (a propósito)
Tokens (intervals_icu_connections), credenciales, y
cualquier escritura directa de calendario, plan, catálogo o perfil.

## Dónde está la verdad completa
docs/bd/DATABASE_SCHEMA.md (tablas y RLS), docs/bd/JSONB_SCHEMAS.md (cada
columna JSONB con ejemplo real), docs/bd/RPC_REFERENCE.md (firmas de las RPCs),
docs/bd/MCP.md (este servidor).
`.trim();

export interface DomainDescription {
  resumen: string;
  /** Recordatorio de la postura, repetido fuera del markdown para que no se pierda al truncar. */
  postura: string;
  documentacion: string[];
}

export function describeDomain(): DomainDescription {
  return {
    resumen: DOMAIN_SUMMARY,
    postura:
      "Este servidor es de LECTURA + PROPUESTA. Ninguna tool escribe el calendario, el plan ni el catálogo: propose_assignment crea una propuesta 'pending' que el coach acepta (o rechaza) en la app.",
    documentacion: [
      "docs/bd/DATABASE_SCHEMA.md",
      "docs/bd/JSONB_SCHEMAS.md",
      "docs/bd/RPC_REFERENCE.md",
      "docs/bd/MCP.md",
    ],
  };
}

/* -------------------------------------------------------------------------- */
/* Catálogos vivos                                                            */
/* -------------------------------------------------------------------------- */

export interface MethodologyItem {
  id: string;
  code: string;
  name: string;
  descripcion: string | null;
  cuando_usar: string[];
  cuando_no_usar: string[];
  deportes: string[];
  modalidades: string[];
}

/**
 * Metodologías seleccionables en un plan. NO se devuelve
 * `ai_system_instructions` (es el prompt interno del motor: ni es dominio ni
 * le sirve al modelo externo, y ocupa cientos de tokens por fila).
 */
export async function listMethodologies(
  supabase: McpSupabase,
): Promise<{ metodologias: MethodologyItem[]; ancla: string } | McpToolError> {
  const { data, error } = await supabase
    .from("training_methodologies")
    .select(
      "id, code, name, description_short, when_to_use, when_not_to_use, applicable_sports, applicable_modalities, display_order, is_active",
    )
    .eq("is_active", true)
    .order("display_order", { ascending: true });

  if (error) return dbError(error, "list_methodologies");

  return {
    // La doctrina por defecto del motor (memoria del proyecto: ECO como moneda
    // primaria, zonas ancladas a VT1/VT2, distribución y periodización de esa
    // escuela). El modelo debe saber cuál es el default antes de proponer otra.
    ancla: "cejuela",
    metodologias: (data ?? []).map((m) => ({
      id: m.id,
      code: m.code,
      name: m.name,
      descripcion: m.description_short ?? null,
      cuando_usar: m.when_to_use ?? [],
      cuando_no_usar: m.when_not_to_use ?? [],
      deportes: m.applicable_sports ?? [],
      modalidades: m.applicable_modalities ?? [],
    })),
  };
}

export interface PhaseItem {
  id: number;
  code: string;
  name: string;
  orden: number;
}

export async function listPhases(
  supabase: McpSupabase,
): Promise<
  | { fases: PhaseItem[]; codigos_legado: string[]; modos_de_bloque: string[] }
  | McpToolError
> {
  const { data, error } = await supabase
    .from("training_phases")
    .select("id, code, name, order_index")
    .order("order_index", { ascending: true });

  if (error) return dbError(error, "list_phases");

  return {
    fases: (data ?? []).map((p) => ({
      id: p.id,
      code: p.code,
      name: p.name,
      orden: p.order_index,
    })),
    // Convivencia documentada en DATABASE_SCHEMA.md §1: las tablas de
    // metodología aceptan además este vocabulario antiguo.
    codigos_legado: ["base", "build", "peak", "race"],
    modos_de_bloque: ["base", "calidad", "descarga", "afinamiento"],
  };
}

export interface ZoneItem {
  disciplina: string;
  code: string;
  orden: number;
  /** Fracción BAJA del umbral (velocidad o FTP). null si no hay definición. */
  pct_low: number | null;
  pct_high: number | null;
  etiqueta: string | null;
}

/**
 * Zonas del catálogo por disciplina, cruzadas con `zone_definitions` (el % del
 * umbral que cada zona representa). Sin `disciplina` devuelve las tres.
 */
export async function listZones(
  supabase: McpSupabase,
  disciplina?: string | null,
): Promise<{ zonas: ZoneItem[]; nota: string } | McpToolError> {
  const { data: disciplines, error: dErr } = await supabase
    .from("disciplines")
    .select("id, code, name, order_index")
    .order("order_index", { ascending: true });
  if (dErr) return dbError(dErr, "list_zones (disciplines)");

  const wanted = (disciplines ?? []).filter(
    (d) => !disciplina || d.code === disciplina,
  );
  if (wanted.length === 0) {
    return dbError(
      { code: "", message: `disciplina '${disciplina}' desconocida` },
      "list_zones",
    );
  }
  const ids = wanted.map((d) => d.id);
  const codeById = new Map(wanted.map((d) => [d.id, d.code] as const));

  const [zonesRes, defsRes] = await Promise.all([
    supabase
      .from("zones")
      .select("discipline_id, code, order_index")
      .in("discipline_id", ids)
      .order("order_index", { ascending: true }),
    supabase
      .from("zone_definitions")
      .select("discipline_id, zone_code, pct_low, pct_high, label")
      .in("discipline_id", ids),
  ]);

  if (zonesRes.error) return dbError(zonesRes.error, "list_zones (zones)");

  // zone_definitions es opcional: si falla, las zonas siguen siendo útiles sin
  // sus porcentajes (fail-soft, no tumbamos la tool entera por el adorno).
  const defs = new Map<string, { pct_low: number; pct_high: number; label: string | null }>();
  for (const d of defsRes.data ?? []) {
    defs.set(`${d.discipline_id}:${d.zone_code}`, {
      pct_low: d.pct_low,
      pct_high: d.pct_high,
      label: d.label ?? null,
    });
  }

  const zonas: ZoneItem[] = (zonesRes.data ?? []).map((z) => {
    const def = defs.get(`${z.discipline_id}:${z.code}`);
    return {
      disciplina: codeById.get(z.discipline_id) ?? String(z.discipline_id),
      code: z.code,
      orden: z.order_index,
      pct_low: def?.pct_low ?? null,
      pct_high: def?.pct_high ?? null,
      etiqueta: def?.label ?? null,
    };
  });

  return {
    zonas,
    nota: "pct_low/pct_high son fracciones de la VELOCIDAD umbral (o del FTP en ciclismo). El umbral del atleta vive en athlete_thresholds; los overrides por zona, en athlete_zone_overrides.",
  };
}
