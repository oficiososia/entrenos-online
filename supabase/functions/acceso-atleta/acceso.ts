/**
 * LA CUENTA DEL ATLETA, POR INVITACIÓN (24-oct-2026) — la lógica de la Edge
 * Function `acceso-atleta` (`./index.ts`). El alta pública de Supabase Auth
 * está cerrada: la cuenta del atleta la crea esta función cuando su
 * entrenador VERIFICA el alta («Crear atleta» o «Completar ficha» en la app
 * del entrenador, `lib/altas/acceso-del-atleta.ts`). Le llega un correo para
 * poner su contraseña en su app (`entrenos-atleta`: `/auth/confirm` →
 * `/poner-contrasena`).
 *
 * Por qué al verificar y no al enviar el cuestionario: antes de verificar no
 * hay ficha en `athletes` a la que enlazar la cuenta (`handle_new_user` enlaza
 * por email SOLO al crear el usuario de Auth), el entrenador puede corregir el
 * correo al crear, puede descartar el alta, y un enlace de grupo vale para
 * muchos envíos: invitar al enviar dejaría cuentas sueltas y abriría el envío
 * de correos a cualquier dirección.
 *
 * Por qué una Edge Function: la clave de servicio está prohibida en el
 * runtime de las dos apps de Vercel (`lib/supabase/no-service-role-in-runtime.test.ts`);
 * la función la tiene en su entorno de Supabase y no sale de allí.
 *
 * SIN IMPORTS y sin nada de Deno: la importan `./index.ts` (Deno) y los tests
 * de Node (`lib/altas/acceso-atleta-funcion.test.ts`). Recibe los clientes
 * para probarlo sin red.
 */

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Adonde vuelve el correo: la app del atleta. */
export const REDIRECT_TO = "https://entrenos-atleta.vercel.app/auth/confirm";

/** Los únicos orígenes de navegador admitidos (las dos apps). La llamada normal es de servidor a servidor. */
export const ORIGENES = ["https://entrenos-online.vercel.app", "https://entrenos-atleta.vercel.app"] as const;

export function cabecerasCors(origen: string | null): Record<string, string> {
  const base: Record<string, string> = { Vary: "Origin" };
  if (origen && (ORIGENES as readonly string[]).includes(origen)) {
    base["Access-Control-Allow-Origin"] = origen;
    base["Access-Control-Allow-Headers"] = "authorization, apikey, content-type, x-client-info";
    base["Access-Control-Allow-Methods"] = "POST, OPTIONS";
  }
  return base;
}

export const normalizarEmail = (e: string | null | undefined) => (e ?? "").trim().toLowerCase();

/** La ficha, leída con la sesión del entrenador (RLS: solo las suyas). */
export interface FichaParaAcceso {
  id: string;
  coach_id: string;
  email: string | null;
  user_id: string | null;
}

/** El alta resuelta que creó o completó la ficha, con su invitación. */
export interface AltaParaAcceso {
  coach_id: string;
  estado: string;
  athlete_id: string | null;
  /** Cuándo envió el atleta el cuestionario (se reescribe en cada reenvío). */
  consentimiento_salud_en: string;
  invitacion: {
    coach_id: string;
    tipo: string;
    athlete_id: string | null;
    caduca_en: string;
    revocada_en: string | null;
  } | null;
}

export type MotivoSinInvitar =
  | "ya_tiene_cuenta"
  | "sin_ficha"
  | "sin_email"
  | "email_distinto"
  | "sin_alta"
  | "alta_de_otro"
  | "enlace_no_valido";

export type Decision = { invitar: true; email: string } | { invitar: false; motivo: MotivoSinInvitar };

/**
 * Se invita SOLO si: la ficha es del entrenador que lo pide y no tiene cuenta;
 * hay un alta suya CREADA que apunta a esa ficha; el enlace por el que llegó
 * era del mismo entrenador, no estaba revocado y no había caducado cuando el
 * atleta lo envió (un «para completar» además apunta a ESA ficha); y el correo
 * que el entrenador confirmó es el de la ficha.
 */
export function decidirAcceso(e: {
  coachId: string;
  emailConfirmado: string;
  ficha: FichaParaAcceso | null;
  alta: AltaParaAcceso | null;
}): Decision {
  const no = (motivo: MotivoSinInvitar): Decision => ({ invitar: false, motivo });
  const { ficha, alta, coachId } = e;
  if (!ficha || ficha.coach_id !== coachId) return no("sin_ficha");
  if (ficha.user_id) return no("ya_tiene_cuenta");
  const email = normalizarEmail(ficha.email);
  if (!EMAIL.test(email)) return no("sin_email");
  if (normalizarEmail(e.emailConfirmado) !== email) return no("email_distinto");

  if (!alta || alta.estado !== "creado" || alta.athlete_id !== ficha.id) return no("sin_alta");
  if (alta.coach_id !== coachId) return no("alta_de_otro");
  const inv = alta.invitacion;
  if (!inv || inv.coach_id !== coachId) return no("alta_de_otro");
  if (inv.revocada_en) return no("enlace_no_valido");
  const enviada = Date.parse(alta.consentimiento_salud_en);
  const caduca = Date.parse(inv.caduca_en);
  if (!Number.isFinite(enviada) || !Number.isFinite(caduca) || enviada > caduca) return no("enlace_no_valido");
  if (inv.tipo === "completar" && inv.athlete_id !== ficha.id) return no("enlace_no_valido");

  return { invitar: true, email };
}

export type Desenlace =
  | { estado: "enviado"; email: string }
  | { estado: "ya_tiene_cuenta" }
  | { estado: "no_enviado"; motivo: MotivoSinInvitar | "sin_clave" | "fallo" };

/**
 * La respuesta de `auth.admin.inviteUserByEmail`. Si ya hay un usuario
 * CONFIRMADO con ese correo, Auth contesta `email_exists` (422): no se crea
 * otro; esa persona entra con su contraseña o la recupera. Si existe pero aún
 * no ha puesto la contraseña, Auth reenvía la invitación (reenvío idempotente).
 */
export function desenlaceDeLaInvitacion(
  email: string,
  error: { code?: string; status?: number; message?: string } | null,
): Desenlace {
  if (!error) return { estado: "enviado", email };
  if (error.code === "email_exists" || error.code === "user_already_exists" || /already been registered/i.test(error.message ?? "")) {
    return { estado: "ya_tiene_cuenta" };
  }
  return { estado: "no_enviado", motivo: "fallo" };
}

type Resp<T> = PromiseLike<{ data: T | null; error: { message?: string } | null }>;

/** Lo mínimo del cliente con la sesión del entrenador. */
export interface ClienteSesion {
  from(tabla: string): {
    select(columnas: string): {
      eq(col: string, v: string): {
        maybeSingle(): Resp<unknown>;
        eq(col: string, v: string): {
          order(col: string, o: { ascending: boolean }): { limit(n: number): Resp<unknown[]> };
        };
      };
    };
  };
}

/** Lo mínimo del cliente de administración. */
export interface ClienteAdmin {
  auth: {
    admin: {
      inviteUserByEmail(
        email: string,
        opciones: { redirectTo: string },
      ): PromiseLike<{ error: { code?: string; status?: number; message?: string } | null }>;
    };
  };
}

/**
 * Lee la ficha y su alta con la SESIÓN DEL ENTRENADOR y, si `decidirAcceso`
 * lo permite, invita con el cliente de administración: Auth crea el usuario y
 * `handle_new_user` lo enlaza a la ficha por el correo en el mismo INSERT.
 * `registrar` recibe solo códigos (nunca correos ni tokens).
 */
export async function enviarAcceso(e: {
  sesion: ClienteSesion;
  admin: ClienteAdmin | null;
  coachId: string;
  athleteId: string;
  emailConfirmado: string;
  redirectTo: string;
  registrar?: (codigo: string) => void;
}): Promise<Desenlace> {
  const { data: ficha, error: fErr } = await e.sesion
    .from("athletes")
    .select("id, coach_id, email, user_id")
    .eq("id", e.athleteId)
    .maybeSingle();
  if (fErr) return { estado: "no_enviado", motivo: "fallo" };

  const { data: altas, error: aErr } = await e.sesion
    .from("altas_pendientes")
    .select("coach_id, estado, athlete_id, consentimiento_salud_en, alta_invitaciones(coach_id, tipo, athlete_id, caduca_en, revocada_en)")
    .eq("athlete_id", e.athleteId)
    .eq("estado", "creado")
    .order("resuelta_en", { ascending: false })
    .limit(1);
  if (aErr) return { estado: "no_enviado", motivo: "fallo" };

  const decision = decidirAcceso({
    coachId: e.coachId,
    emailConfirmado: e.emailConfirmado,
    ficha: (ficha as FichaParaAcceso | null) ?? null,
    alta: altaDe(altas?.[0]),
  });
  if (!decision.invitar) {
    return decision.motivo === "ya_tiene_cuenta" ? { estado: "ya_tiene_cuenta" } : { estado: "no_enviado", motivo: decision.motivo };
  }
  if (!e.admin) return { estado: "no_enviado", motivo: "sin_clave" };

  const { error } = await e.admin.auth.admin.inviteUserByEmail(decision.email, { redirectTo: e.redirectTo });
  if (error) e.registrar?.(String(error.code ?? error.status ?? "desconocido"));
  return desenlaceDeLaInvitacion(decision.email, error);
}

function altaDe(fila: unknown): AltaParaAcceso | null {
  if (!fila || typeof fila !== "object") return null;
  const f = fila as Record<string, unknown> & { alta_invitaciones?: unknown };
  const crudo = f.alta_invitaciones;
  const inv = (Array.isArray(crudo) ? crudo[0] : crudo) as AltaParaAcceso["invitacion"] | undefined;
  return {
    coach_id: String(f.coach_id ?? ""),
    estado: String(f.estado ?? ""),
    athlete_id: (f.athlete_id as string | null) ?? null,
    consentimiento_salud_en: String(f.consentimiento_salud_en ?? ""),
    invitacion: inv ?? null,
  };
}
