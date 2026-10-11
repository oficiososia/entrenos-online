"use server"

/**
 * Server actions de edición campo a campo de la ficha del atleta: escribir un
 * campo (`upsertAthleteField`, vía la RPC atómica `upsert_athlete_field_atomic`),
 * leer el atleta con el origen de cada campo (coach o atleta) y su historial de
 * cambios.
 *
 * Lo llaman `app/(app)/perfil/page.tsx`, `components/profile/profile-form.tsx` y
 * `app/(app)/periodization/conversational-actions.ts`.
 */

import { revalidatePath } from "next/cache"
import { z } from "zod"

import { getCurrentUser } from "@/lib/auth"
import { createClient } from "@/lib/supabase/server"
import { syncDayAvailabilityWarning } from "@/lib/periodization/plan-warnings"
import { MODALIDADES_FICHA } from "@/lib/periodization/modalidad"

import {
  ATHLETE_EDITABLE_FIELDS,
  ATHLETE_COACH_ONLY_FIELDS,
  isEditableByAthlete,
} from "./editable-fields"

/* -------------------------------------------------------------------------- */
/* Tipos públicos                                                              */
/* -------------------------------------------------------------------------- */

export type UpdatedByRole = "coach" | "athlete"

export type UpsertFieldResult =
  | { ok: true; updated_by_role: UpdatedByRole }
  | { ok: false; error: string }

export interface FieldOrigin {
  field_name: string
  updated_by_role: UpdatedByRole
  updated_at: string
  /** display_name del profile que hizo el cambio (puede ser null). */
  updated_by_name: string | null
}

export interface FieldHistoryEntry {
  id: number
  old_value: unknown
  new_value: unknown
  updated_by_role: UpdatedByRole
  updated_by_name: string | null
  updated_at: string
}

export interface AthleteWithFieldOrigins {
  athlete: Record<string, unknown> | null
  field_origins: Record<string, FieldOrigin>
}

/* -------------------------------------------------------------------------- */
/* Inyección de cliente / user para tests                                      */
/* -------------------------------------------------------------------------- */

// El cliente Supabase tiene un tipo enorme con generics. Usar `any` aquí es la
// convención del repo (ver lib/library/find-similar-blocks.ts SupabaseLike).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type SupabaseLike = any

interface ActionDeps {
  client?: SupabaseLike
  /** Inyectado para tests; en prod viene de `getCurrentUser()`. */
  userId?: string
}

async function resolveDeps(deps: ActionDeps): Promise<{
  client: SupabaseLike
  userId: string | null
}> {
  let client: SupabaseLike = deps.client
  if (!client) {
    client = await createClient()
  }
  let userId: string | null = deps.userId ?? null
  if (!deps.userId && !deps.client) {
    const user = await getCurrentUser()
    userId = user?.id ?? null
  }
  return { client, userId }
}

/* -------------------------------------------------------------------------- */
/* Schemas por campo (defense-in-depth — valida shape Y size por field)        */
/* -------------------------------------------------------------------------- */

/**
 * Catálogo de schemas por campo. Cubre TODOS los campos editables
 * (compartidos + coach-only). Cada schema permite `null` (clearing).
 *
 * Bounds elegidas:
 *  - horas semanales: 0-100 (sane)
 *  - recovery_cycle_weeks: 2-8 (rango realista periodización)
 *  - available_days: array de 1-7 (lunes-domingo ISO)
 *  - notas: max 2000 chars (~400 palabras)
 *  - birthdate: YYYY-MM-DD (parseable como ISO date)
 */
const FieldValueSchemas = {
  // Editables por coach + atleta
  // Vocabulario desde `MODALIDADES_FICHA` (modalidad.ts), que espeja el CHECK
  // de la columna — no un enum escrito a mano que pueda divergir de la BD.
  modality: z.enum(MODALIDADES_FICHA).nullable(),
  includes_gym: z.boolean().nullable(),
  weekly_hours_target: z.number().min(0).max(100).nullable(),
  min_weekly_hours: z.number().min(0).max(100).nullable(),
  max_weekly_hours: z.number().min(0).max(100).nullable(),
  current_fitness_level: z.enum(["weak", "strong"]).nullable(),
  recovery_cycle_weeks: z.number().int().min(2).max(8).nullable(),
  available_days: z.array(z.number().int().min(1).max(7)).max(7).nullable(),
  birthdate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  // Coach-only
  coach_notes: z.string().max(2000).nullable(),
  constraints_notes: z.string().max(2000).nullable(),
  notes: z.string().max(2000).nullable(),
  /**
   * Material y entorno (ficha deportiva, spec §2.3). JSONB opaco: aquí solo se
   * valida que sea un OBJETO plano y acotado; el esquema de claves lo impone
   * `EquipmentPayload` en la action de la ficha y `parseEquipmentProfile` al
   * leerlo (lib/athletes/injuries.ts). `null` limpia el campo.
   */
  equipment_profile: z
    .record(z.string().max(40), z.unknown())
    .refine((o) => Object.keys(o).length <= 30, {
      message: "demasiadas claves en el perfil de material",
    })
    .nullable(),
} as const

type FieldName = keyof typeof FieldValueSchemas

/**
 * Conjunto canónico de todos los nombres de campo editables (compartidos +
 * coach-only). Validamos el string contra este set ANTES de mapear a schema.
 */
const ALL_EDITABLE_FIELDS = new Set<string>([
  ...ATHLETE_EDITABLE_FIELDS,
  ...ATHLETE_COACH_ONLY_FIELDS,
])

function validateFieldValue(
  field: string,
  value: unknown,
):
  | { ok: true; value: unknown }
  | { ok: false; error: string } {
  const schema = FieldValueSchemas[field as FieldName]
  if (!schema) {
    return { ok: false, error: `Campo "${field}" no editable.` }
  }
  const parsed = schema.safeParse(value)
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]
    return {
      ok: false,
      error: `Valor inválido para "${field}": ${firstIssue?.message ?? "validación fallida"}.`,
    }
  }
  return { ok: true, value: parsed.data }
}

/* -------------------------------------------------------------------------- */
/* Schemas de input de las server actions                                      */
/* -------------------------------------------------------------------------- */

const UpsertFieldInput = z.object({
  athleteId: z.string().uuid(),
  // Validamos longitud/forma básica; el value-per-field lo hace validateFieldValue.
  field: z.string().min(1).max(50),
  value: z.unknown(),
})

const FetchOriginsInput = z.object({
  athleteId: z.string().uuid(),
})

const FetchHistoryInput = z.object({
  athleteId: z.string().uuid(),
  field: z.enum(ATHLETE_EDITABLE_FIELDS),
  limit: z.number().int().min(1).max(100).default(20),
})

/* -------------------------------------------------------------------------- */
/* upsertAthleteField                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Actualiza UN campo del atleta y registra el cambio en
 * `athlete_field_history`.
 *
 * Rol determinado server-side por la RPC `upsert_athlete_field_atomic`:
 *  - `coach`  si `athletes.coach_id = auth.uid()`
 *  - `athlete` si `athletes.user_id = auth.uid()`
 *  - 403 en cualquier otro caso (RLS).
 *
 * La RPC ejecuta UPDATE + INSERT en la MISMA transacción (atómico) —
 * eliminamos el rollback best-effort manual que existía antes.
 *
 * Defense-in-depth:
 *  1. Validación de input (athleteId UUID, field string, value unknown).
 *  2. Validación shape+size del value por campo (FieldValueSchemas).
 *  3. Rol resuelto pre-RPC (necesario para enforcement editable-por-atleta).
 *  4. RPC atómica `upsert_athlete_field_atomic`, SECURITY DEFINER desde la
 *     migración 20260815120000. La autorización la hace la propia función
 *     (coach dueño o el propio atleta), con lista blanca de campos por rol y
 *     con el rol declarado atado a `auth.uid()` real.
 *
 * Por qué DEFINER y no una policy de UPDATE: el atleta NO tiene policy de
 * escritura sobre `athletes`, y con SECURITY INVOKER su UPDATE afectaba a 0
 * filas SIN dar error — mientras el INSERT de historial sí pasaba y la función
 * devolvía el `old_value`. Resultado: toast verde, cambio descartado, historial
 * afirmando que ocurrió, y el motor de periodización planificando con las horas
 * y los días viejos. Una policy amplia habría dejado al atleta escribir
 * `coach_id` o `coach_notes`; la RPC ya tenía la lista blanca y solo le faltaba
 * poder ejecutar el UPDATE y comprobar quién llama.
 *
 * Y la guarda que generaliza: si el UPDATE no toca ninguna fila, la función
 * REVIENTA. Un guardado que no guarda no puede reportarse como éxito.
 *
 * Errores en español.
 */
export async function upsertAthleteField(
  input: z.infer<typeof UpsertFieldInput>,
  deps: ActionDeps = {},
): Promise<UpsertFieldResult> {
  // 1. Validar input básico.
  const parsed = UpsertFieldInput.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Datos no válidos.",
    }
  }

  const { athleteId, field, value } = parsed.data

  // 2. Validar que el field es uno de los editables conocidos.
  if (!ALL_EDITABLE_FIELDS.has(field)) {
    return { ok: false, error: `Campo "${field}" no editable.` }
  }

  // 3. Validar shape + size del value por campo.
  const valueValidation = validateFieldValue(field, value)
  if (!valueValidation.ok) {
    return { ok: false, error: valueValidation.error }
  }
  const validatedValue = valueValidation.value

  // 4. Auth + client.
  const { client, userId } = await resolveDeps(deps)
  if (!userId) {
    return { ok: false, error: "Sesión expirada. Vuelve a iniciar sesión." }
  }

  // 5. Resolver rol (necesario para pasar a la RPC y para enforcement de
  //    campos coach-only en perfil de atleta).
  const { data: athleteAuth, error: authErr } = await client
    .from("athletes")
    .select("coach_id, user_id")
    .eq("id", athleteId)
    .maybeSingle()

  if (authErr) {
    console.error("[upsertAthleteField:auth]", authErr)
    return { ok: false, error: "No hemos podido cargar el atleta." }
  }
  if (!athleteAuth) {
    return { ok: false, error: "Atleta no encontrado." }
  }

  let role: UpdatedByRole
  if (athleteAuth.coach_id === userId) {
    role = "coach"
  } else if (athleteAuth.user_id === userId) {
    role = "athlete"
  } else {
    return { ok: false, error: "No tienes permiso para editar este atleta." }
  }

  // Si es athlete, sólo puede tocar campos de la lista compartida.
  if (role === "athlete" && !isEditableByAthlete(field)) {
    return { ok: false, error: "No tienes permiso para editar este campo." }
  }

  // 6. Llamar RPC atómica. La función PG hace UPDATE athletes + INSERT history
  //    en una sola transacción y devuelve el old_value como jsonb.
  const { error: rpcError } = await client.rpc("upsert_athlete_field_atomic", {
    p_athlete_id: athleteId,
    p_field_name: field,
    p_new_value: validatedValue,
    p_updated_by: userId,
    p_updated_by_role: role,
  })

  if (rpcError) {
    console.error("[upsertAthleteField:rpc]", rpcError)
    // Mapear códigos de error PG a mensajes en español:
    //  - P0002 → atleta no encontrado (no debería ocurrir tras paso 5).
    //  - 22023 → invalid_parameter_value → campo no editable / valor inválido.
    //  - 42501 → insufficient_privilege → RLS bloqueó.
    const code = (rpcError as { code?: string }).code
    if (code === "P0002") {
      return { ok: false, error: "Atleta no encontrado." }
    }
    if (code === "22023") {
      return {
        ok: false,
        error: "Campo no editable o valor inválido.",
      }
    }
    if (code === "42501") {
      return { ok: false, error: "No tienes permiso para editar este atleta." }
    }
    return { ok: false, error: "No hemos podido guardar el cambio." }
  }

  // 6b. DÍAS DISPONIBLES: si han cambiado, los planes YA GENERADOS conservan
  //     sus fechas — nadie los recoloca. Hasta ahora eso era una pérdida
  //     silenciosa: el banner de desfase no puede verlo (compara la rejilla
  //     contra el calendario, y esto no toca ninguna de las dos tablas) y el
  //     atleta puede cambiarlos él mismo desde /perfil sin que el coach se
  //     entere. Se recalcula el aviso `dias_disponibles_cambiados` de sus
  //     planes (y se retira solo cuando el conflicto desaparece).
  //
  //     NO-FATAL a propósito: el campo ya está guardado y eso es lo que pidió
  //     el usuario; un fallo calculando un AVISO no puede convertirse en un
  //     "no hemos podido guardar el cambio".
  if (field === "available_days") {
    try {
      const sync = await syncDayAvailabilityWarning(client, athleteId)
      if (!sync.ok) {
        console.error("[upsertAthleteField:diasDisponibles]", sync.error)
      }
    } catch (err) {
      console.error("[upsertAthleteField:diasDisponibles] threw", err)
    }
  }

  // 7. Revalidate paths.
  revalidatePath(`/athletes/${athleteId}`, "page")
  revalidatePath("/perfil", "page")
  // El aviso nuevo vive en la página del plan, no en la ficha: sin esto el
  // coach no lo vería hasta el siguiente refresco natural.
  revalidatePath("/periodization", "page")

  return { ok: true, updated_by_role: role }
}

/* -------------------------------------------------------------------------- */
/* fetchAthleteWithFieldOrigins                                                */
/* -------------------------------------------------------------------------- */

/**
 * Devuelve el atleta + un mapa `field_name -> último cambio` (quién, cuándo, rol).
 * Si un campo no tiene history, NO aparece en `field_origins`.
 *
 * Guard explícito (defense-in-depth además de RLS): comprobamos coach_id/user_id
 * antes del SELECT principal y devolvemos null si el caller no es ni coach ni
 * el propio atleta.
 *
 * Si RLS no permite leer el atleta, devuelve `null` (no lanza).
 */
export async function fetchAthleteWithFieldOrigins(
  input: z.infer<typeof FetchOriginsInput>,
  deps: ActionDeps = {},
): Promise<AthleteWithFieldOrigins | null> {
  const parsed = FetchOriginsInput.safeParse(input)
  if (!parsed.success) return null

  const { client, userId } = await resolveDeps(deps)
  if (!userId) return null

  const { athleteId } = parsed.data

  // 0. Guard explícito server-side: ¿es el caller coach o athlete del registro?
  const { data: athleteAuth, error: authErr } = await client
    .from("athletes")
    .select("coach_id, user_id")
    .eq("id", athleteId)
    .maybeSingle()

  if (authErr) {
    console.error("[fetchAthleteWithFieldOrigins:auth]", authErr)
    return null
  }
  if (!athleteAuth) return null
  if (athleteAuth.coach_id !== userId && athleteAuth.user_id !== userId) {
    return null
  }

  // 1. Atleta completo.
  const { data: athleteRow, error: athleteErr } = await client
    .from("athletes")
    .select("*")
    .eq("id", athleteId)
    .maybeSingle()

  if (athleteErr || !athleteRow) {
    if (athleteErr) console.error("[fetchAthleteWithFieldOrigins]", athleteErr)
    return null
  }

  // 2. Historial: para cada field, último cambio.
  // Cogemos TODO el history del atleta (acotado a campos editables) y
  // reducimos en memoria al más reciente por field. Es O(n) y suficiente para
  // un atleta — la cardinalidad real es pequeña.
  const { data: historyRows } = await client
    .from("athlete_field_history")
    .select("field_name, updated_by, updated_by_role, updated_at")
    .eq("athlete_id", athleteId)
    .in("field_name", ATHLETE_EDITABLE_FIELDS as readonly string[])
    .order("updated_at", { ascending: false })

  const latestByField = new Map<
    string,
    { updated_by: string; updated_by_role: UpdatedByRole; updated_at: string }
  >()
  for (const row of (historyRows ?? []) as Array<{
    field_name: string
    updated_by: string
    updated_by_role: UpdatedByRole
    updated_at: string
  }>) {
    if (!latestByField.has(row.field_name)) {
      latestByField.set(row.field_name, {
        updated_by: row.updated_by,
        updated_by_role: row.updated_by_role,
        updated_at: row.updated_at,
      })
    }
  }

  // 3. Resolver display_name de los user ids involucrados.
  const userIds = Array.from(
    new Set([...latestByField.values()].map((v) => v.updated_by)),
  )

  const nameByUserId = new Map<string, string | null>()
  if (userIds.length > 0) {
    const { data: profileRows } = await client
      .from("profiles")
      .select("id, display_name")
      .in("id", userIds)
    for (const p of (profileRows ?? []) as Array<{
      id: string
      display_name: string | null
    }>) {
      nameByUserId.set(p.id, p.display_name ?? null)
    }
  }

  // 4. Compose field_origins.
  const fieldOrigins: Record<string, FieldOrigin> = {}
  for (const [field, latest] of latestByField.entries()) {
    fieldOrigins[field] = {
      field_name: field,
      updated_by_role: latest.updated_by_role,
      updated_at: latest.updated_at,
      updated_by_name: nameByUserId.get(latest.updated_by) ?? null,
    }
  }

  return {
    athlete: athleteRow as Record<string, unknown>,
    field_origins: fieldOrigins,
  }
}

/* -------------------------------------------------------------------------- */
/* fetchFieldHistory                                                           */
/* -------------------------------------------------------------------------- */

/**
 * Historial completo (DESC por fecha) de UN campo concreto del atleta.
 * Sin acceso RLS → `[]` (no lanza).
 *
 * Guard explícito: confirma que el caller es coach o athlete del registro
 * antes de consultar el historial.
 */
export async function fetchFieldHistory(
  input: z.infer<typeof FetchHistoryInput>,
  deps: ActionDeps = {},
): Promise<FieldHistoryEntry[]> {
  const parsed = FetchHistoryInput.safeParse(input)
  if (!parsed.success) return []

  const { client, userId } = await resolveDeps(deps)
  if (!userId) return []

  const { athleteId, field, limit } = parsed.data

  // Guard explícito server-side.
  const { data: athleteAuth, error: authErr } = await client
    .from("athletes")
    .select("coach_id, user_id")
    .eq("id", athleteId)
    .maybeSingle()

  if (authErr) {
    console.error("[fetchFieldHistory:auth]", authErr)
    return []
  }
  if (!athleteAuth) return []
  if (athleteAuth.coach_id !== userId && athleteAuth.user_id !== userId) {
    return []
  }

  const { data: rows, error } = await client
    .from("athlete_field_history")
    .select(
      "id, old_value, new_value, updated_by, updated_by_role, updated_at",
    )
    .eq("athlete_id", athleteId)
    .eq("field_name", field)
    .order("updated_at", { ascending: false })
    .limit(limit)

  if (error || !rows) {
    if (error) console.error("[fetchFieldHistory]", error)
    return []
  }

  const typedRows = rows as Array<{
    id: number
    old_value: unknown
    new_value: unknown
    updated_by: string
    updated_by_role: UpdatedByRole
    updated_at: string
  }>

  // Resolver display_name de los usuarios.
  const userIds = Array.from(new Set(typedRows.map((r) => r.updated_by)))
  const nameByUserId = new Map<string, string | null>()
  if (userIds.length > 0) {
    const { data: profileRows } = await client
      .from("profiles")
      .select("id, display_name")
      .in("id", userIds)
    for (const p of (profileRows ?? []) as Array<{
      id: string
      display_name: string | null
    }>) {
      nameByUserId.set(p.id, p.display_name ?? null)
    }
  }

  return typedRows.map((r) => ({
    id: r.id,
    old_value: r.old_value,
    new_value: r.new_value,
    updated_by_role: r.updated_by_role,
    updated_by_name: nameByUserId.get(r.updated_by) ?? null,
    updated_at: r.updated_at,
  }))
}

// Note: AthleteEditableField is defined in ./editable-fields — import from there.
// "use server" modules cannot re-export type-only symbols via Turbopack.
