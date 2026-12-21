/**
 * lib/temporada/ultimos-cambios-queries.ts — «ÚLTIMOS CAMBIOS» DE UNA
 * TEMPORADA contra la base: apuntar un cambio ANTES de escribirlo
 * (`apuntarAntesDe`: instantánea + fila de la lista), leer la lista de 7 días
 * y deshacer uno.
 *
 * La lista va en la tabla GENÉRICA `ultimos_cambios` (la crea la biblioteca,
 * migración 20261220120000 de su rama) con `ambito = 'periodizacion'`; aquí se
 * lee y se escribe directamente detrás de esta interfaz pequeña, sin importar
 * `lib/ultimos-cambios/`, para unificarlo cuando las dos estén en `main`.
 *
 * Fail-soft: sin `ultimos_cambios` o sin `temporada_instantaneas`,
 * `apuntarAntesDe` devuelve `null` sin leer la temporada y la escritura que
 * venga después va como hoy; la lista dice que el historial no está activado.
 * NUNCA lanza al apuntar: un fallo del historial no tumba una escritura.
 *
 * Solo temporadas de ATLETA: la de un grupo vive en `group_plan_slots` (con
 * revisiones que viajan a cada atleta) y su instantánea queda por diseñar.
 *
 * SIEMPRE POR DUEÑO (`owner_id`), no solo por RLS: la política
 * `super_admin_todo` (migración 20261220160000) abre todas las filas a la
 * cuenta super admin, que sin el filtro leería, desharía y purgaría los
 * cambios de otros entrenadores (y su `limit(500)` se llenaría con los de
 * todos). Leer, purgar y deshacer piden el dueño (`ownerId`, obligatorio: el
 * `user.id` de la action). `apuntarCambioAMano` lo admite opcional porque lo
 * llaman las actions de periodización (`app/(app)/periodization/…` y
 * `lib/periodization/sesion-opcional-escritura.ts`) sin pasarlo; si no llega,
 * se toma de la sesión (`auth.getUser()`).
 *
 * Lo llaman las actions de `app/(app)/temporada/ultimos-cambios-actions.ts`;
 * lo prueba `ultimos-cambios-queries.test.ts` (PGlite).
 */

import { isMissingRelationError } from "@/lib/errores-de-esquema";

import { instantaneaDe } from "./instantanea";
import {
  TABLA_INSTANTANEAS,
  borrarInstantanea,
  leerInstantanea,
  leerTemporada,
  purgarInstantaneas,
  restaurarInstantanea,
  guardarInstantanea,
  type RestauracionHecha,
  type SupabaseLike,
} from "./instantanea-queries";
import {
  DIAS_QUE_SE_GUARDAN,
  aMarcarAlDeshacer,
  apunteDeCambio,
  cambiosDeLaTemporada,
  desdeCuando,
  esDeshacerDeTemporada,
  type CambioDeTemporada,
  type FilaDeUltimoCambio,
  type TipoDeCambioDeTemporada,
} from "./ultimos-cambios";

export const TABLA_CAMBIOS = "ultimos_cambios";
const COLUMNAS = "id, ambito, created_at, que, donde, deshacer, deshecho_at";

/**
 * El dueño por el que se filtra en `apuntarCambioAMano`: el que pasa quien
 * llama o, si no, el de la sesión. `null` solo con un cliente sin `auth` (los dobles de los tests): ahí
 * manda la RLS.
 */
async function duenoDe(supabase: SupabaseLike, ownerId?: string | null): Promise<string | null> {
  if (ownerId) return ownerId;
  const auth = (supabase as { auth?: { getUser?: () => Promise<{ data?: { user?: { id?: string } | null } }> } }).auth;
  if (!auth?.getUser) return null;
  try {
    const { data } = await auth.getUser();
    return data?.user?.id ?? null;
  } catch {
    return null;
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const delDueno = (q: any, dueno: string | null) => (dueno ? q.eq("owner_id", dueno) : q);

/** ¿Están las dos tablas? Sin ellas, el historial está apagado. */
export async function historialDisponible(supabase: SupabaseLike): Promise<boolean> {
  try {
    for (const t of [TABLA_CAMBIOS, TABLA_INSTANTANEAS]) {
      const { error } = await supabase.from(t).select("id").limit(1);
      if (error) {
        if (!isMissingRelationError(error)) console.error(`[ultimos-cambios] comprobar ${t}:`, error.message);
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

/** La temporada, si este entrenador la ve (la RLS decide). */
export async function temporadaVisible(supabase: SupabaseLike, planId: string): Promise<{ id: string; group_id: string | null } | null> {
  const { data, error } = await supabase.from("periodizations").select("id, group_id").eq("id", planId).maybeSingle();
  if (error || !data) return null;
  return data as { id: string; group_id: string | null };
}

/**
 * Guarda la temporada ENTERA como está y apunta el cambio que viene. Devuelve
 * el id de la fila de la lista, o `null` si el historial está apagado, la
 * temporada no es de un atleta o algo falla (nunca lanza).
 */
export async function apuntarAntesDe(
  supabase: SupabaseLike,
  args: { planId: string; tipo: TipoDeCambioDeTemporada; donde?: string | null; detalle?: string | null },
): Promise<string | null> {
  try {
    if (!(await historialDisponible(supabase))) return null;
    const plan = await temporadaVisible(supabase, args.planId);
    if (!plan || plan.group_id) return null;
    const temporada = await leerTemporada(supabase, args.planId);
    if (!temporada) return null;
    const instantaneaId = await guardarInstantanea(supabase, args.planId, instantaneaDe(temporada));
    if (!instantaneaId) return null;
    const apunte = apunteDeCambio({
      tipo: args.tipo,
      donde: args.donde ?? null,
      detalle: args.detalle ?? null,
      deshacer: { instantanea_id: instantaneaId, periodization_id: args.planId },
    });
    const { data, error } = await supabase.from(TABLA_CAMBIOS).insert(apunte).select("id").maybeSingle();
    const id = (data as { id?: string } | null)?.id ?? null;
    if (error || !id) {
      if (error) console.error("[ultimos-cambios] apuntar:", error.message);
      await borrarInstantanea(supabase, instantaneaId);
      return null;
    }
    return id;
  } catch (err) {
    console.error("[ultimos-cambios] apuntar:", err);
    return null;
  }
}

export type LecturaDeCambios = { ok: true; sinTabla: boolean; data: CambioDeTemporada[] } | { ok: false; error: string };

/** Los cambios SUYOS de la temporada de los últimos 7 días. Purga de paso lo suyo de más de 30. */
export async function listarCambios(
  supabase: SupabaseLike,
  planId: string,
  ahora: Date,
  ownerId: string,
): Promise<LecturaDeCambios> {
  if (!(await historialDisponible(supabase))) return { ok: true, sinTabla: true, data: [] };
  const dueno = ownerId;
  const { data, error } = await delDueno(supabase.from(TABLA_CAMBIOS).select(COLUMNAS), dueno)
    .eq("ambito", "periodizacion")
    .gte("created_at", desdeCuando(ahora))
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) return { ok: false, error: "No he podido leer los últimos cambios." };

  const viejo = desdeCuando(ahora, DIAS_QUE_SE_GUARDAN);
  try {
    await delDueno(supabase.from(TABLA_CAMBIOS).delete(), dueno).eq("ambito", "periodizacion").lte("created_at", viejo);
  } catch {
    /* no fatal */
  }
  await purgarInstantaneas(supabase, planId, dueno, viejo);

  return { ok: true, sinTabla: false, data: cambiosDeLaTemporada((data ?? []) as FilaDeUltimoCambio[], planId, ahora) };
}

export interface CambioDeshecho extends RestauracionHecha {
  planId: string;
  /** Filas marcadas deshechas: este cambio y los posteriores. */
  deshechos: number;
}

/**
 * Deshace un cambio: vuelve la temporada a la instantánea de antes de él y
 * marca deshechos él y los posteriores de la misma temporada (por qué, en la
 * cabecera de `ultimos-cambios.ts`). Lo hecho por el atleta no se toca.
 */
export async function deshacerCambio(
  supabase: SupabaseLike,
  cambioId: string,
  ownerId: string,
): Promise<{ ok: true; data: CambioDeshecho } | { ok: false; error: string }> {
  const dueno = ownerId;
  const { data, error } = await delDueno(supabase.from(TABLA_CAMBIOS).select(COLUMNAS), dueno).eq("id", cambioId).maybeSingle();
  if (error) {
    return { ok: false, error: isMissingRelationError(error) ? "El historial aún no está activado en la base." : "No he podido leer ese cambio." };
  }
  const cambio = data as FilaDeUltimoCambio | null;
  if (!cambio || cambio.ambito !== "periodizacion" || !esDeshacerDeTemporada(cambio.deshacer)) return { ok: false, error: "No encuentro ese cambio." };
  if (cambio.deshecho_at) return { ok: false, error: "Ese cambio ya estaba deshecho." };
  const planId = cambio.deshacer.periodization_id;

  const plan = await temporadaVisible(supabase, planId);
  if (!plan) return { ok: false, error: "No encuentro esa temporada." };
  const inst = await leerInstantanea(supabase, cambio.deshacer.instantanea_id);
  if (!inst || inst.periodization_id !== planId) return { ok: false, error: "Ya no está guardado cómo era la temporada antes de ese cambio." };

  const r = await restaurarInstantanea(supabase, planId, inst.contenido, cambio.deshacer.instantanea_id);
  if (!r.ok) return r;

  const vivos = await delDueno(supabase.from(TABLA_CAMBIOS).select(COLUMNAS), dueno)
    .eq("ambito", "periodizacion")
    .gte("created_at", cambio.created_at)
    .is("deshecho_at", null);
  const ids = aMarcarAlDeshacer(vivos.error ? [] : ((vivos.data ?? []) as FilaDeUltimoCambio[]), cambio);
  const { error: mErr } = await supabase.from(TABLA_CAMBIOS).update({ deshecho_at: new Date().toISOString() }).in("id", ids);
  if (mErr) console.error("[ultimos-cambios] marcar deshecho:", mErr.message);

  return { ok: true, data: { ...r.data, planId, deshechos: mErr ? 0 : ids.length } };
}

/** Minutos en que varios cambios a mano seguidos cuentan como UNO (una sola instantánea, la de antes del primero). */
export const MINUTOS_DE_UN_CAMBIO_A_MANO = 10;

/** Lo que hace falta de una fila para decidir si se junta con ella. */
export interface ApunteReciente {
  id: string;
  owner_id?: string | null;
  tipo: string;
  created_at: string;
  deshecho_at: string | null;
  deshacer: unknown;
}

/**
 * ¿Con qué apunte se junta un cambio a mano en `planId`? Con el ÚLTIMO apunte
 * de esa temporada (de quien sea), y solo si ese último es un `a_mano` suyo,
 * sin deshacer y de dentro de la ventana. Si entre medias hay otro apunte
 * (una aplicación del grupo, un «Rellenar»…), el cambio a mano abre fila
 * nueva: si se juntara con el de antes, deshacerlo se llevaría también lo
 * que hizo el otro (M10). `recientes` va del más nuevo al más viejo.
 */
export function apunteAMano(recientes: ApunteReciente[], planId: string, dueno: string | null, desde: string): string | null {
  const ultimo = recientes.find((r) => esDeshacerDeTemporada(r.deshacer) && r.deshacer.periodization_id === planId);
  if (!ultimo) return null;
  if (ultimo.tipo !== "a_mano" || ultimo.deshecho_at) return null;
  if (new Date(ultimo.created_at).getTime() < new Date(desde).getTime()) return null;
  // Solo un apunte SUYO junta los cambios: el super admin no se cuela en el de otro.
  if (dueno && ultimo.owner_id && ultimo.owner_id !== dueno) return null;
  return ultimo.id;
}

/**
 * Antes de un cambio A MANO en una sesión (crear, editar, mover, quitar):
 * busca su temporada y apunta el cambio. Varios cambios a mano SEGUIDOS en
 * la misma temporada (menos de `MINUTOS_DE_UN_CAMBIO_A_MANO` desde el último
 * apunte, y que ese último sea el a mano) son uno solo: arrastrar cinco
 * sesiones no deja cinco filas ni lee la temporada cinco veces. Cualquier
 * otro apunte entre medias corta la racha (`apunteAMano`). Nunca lanza.
 */
export async function apuntarCambioAMano(
  supabase: SupabaseLike,
  donde: { assignmentId: string } | { microcycleId: string },
  ahora = new Date(),
  ownerId?: string | null,
): Promise<string | null> {
  try {
    if (!(await historialDisponible(supabase))) return null;
    const res =
      "assignmentId" in donde
        ? await supabase
            .from("workout_assignments")
            .select("microcycles ( mesocycles ( periodization_id ) )")
            .eq("id", donde.assignmentId)
            .maybeSingle()
        : await supabase.from("microcycles").select("mesocycles ( periodization_id )").eq("id", donde.microcycleId).maybeSingle();
    if (res.error || !res.data) return null;
    const d = res.data as {
      microcycles?: { mesocycles?: { periodization_id?: string } | null } | null;
      mesocycles?: { periodization_id?: string } | null;
    };
    const planId = d.microcycles?.mesocycles?.periodization_id ?? d.mesocycles?.periodization_id ?? null;
    if (!planId) return null;

    const desde = new Date(ahora.getTime() - MINUTOS_DE_UN_CAMBIO_A_MANO * 60_000).toISOString();
    // Los apuntes de la ventana de TODOS los dueños que la RLS deja ver (un
    // entrenador, los suyos; el super admin, todos): el último de la temporada
    // decide, sea de quien sea. Del más nuevo al más viejo; si el tope dejara
    // fuera el último, no se encuentra y se abre fila nueva (lo seguro).
    const recientes = await supabase
      .from(TABLA_CAMBIOS)
      .select("id, owner_id, tipo, created_at, deshecho_at, deshacer")
      .eq("ambito", "periodizacion")
      .gte("created_at", desde)
      .order("created_at", { ascending: false })
      .limit(200);
    if (!recientes.error) {
      const yaHay = apunteAMano((recientes.data ?? []) as ApunteReciente[], planId, await duenoDe(supabase, ownerId), desde);
      if (yaHay) return yaHay;
    }

    return await apuntarAntesDe(supabase, { planId, tipo: "a_mano" });
  } catch (err) {
    console.error("[ultimos-cambios] apuntar a mano:", err);
    return null;
  }
}
