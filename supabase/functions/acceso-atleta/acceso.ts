/**
 * EL ENLACE DE ACCESO DEL ATLETA (24-oct-2026) — la lógica de la Edge
 * Function `acceso-atleta` (`./index.ts`). El alta pública de Supabase Auth
 * está cerrada: la cuenta del atleta la crea esta función cuando su
 * entrenador, con el alta ya VERIFICADA («Crear atleta» o «Completar ficha»),
 * pide su ENLACE DE ACCESO desde la ficha (`lib/altas/acceso-del-atleta.ts`).
 * El entrenador lo copia y se lo manda él (WhatsApp); el atleta lo abre, pone
 * su contraseña en su app (`entrenos-atleta`: `/auth/enlace` →
 * `/poner-contrasena`) y entra.
 *
 * SIN CORREO, a propósito: el SMTP por defecto de Supabase limita los envíos
 * (429 `over_email_send_rate_limit`; el 24-oct a dos de tres atletas no les
 * llegó la invitación y su usuario no se creó). `auth.admin.generateLink`
 * crea el usuario (tipo `invite`) o renueva el token (tipo `recovery`) SIN
 * mandar nada; aquí se construye la URL con su `hashed_token`.
 *
 * Qué enlace se da:
 *   · ficha sin cuenta → `invite`: Auth crea el usuario y `handle_new_user`
 *     lo enlaza a la ficha por el correo en el mismo INSERT;
 *   · ficha con cuenta en la que el atleta NO ha entrado nunca
 *     (`last_sign_in_at` vacío) → `recovery`: idempotente, vuelve a valer;
 *   · si ya entró alguna vez → ninguno (`dentro`): que recupere la contraseña
 *     él desde su app. Así el entrenador no entra en la cuenta de un atleta
 *     que ya la usa;
 *   · si Auth ya tiene ese correo y NO es la cuenta de la ficha → ninguno
 *     (`cuenta_ajena`): sería dar la cuenta de otro.
 * Un enlace nuevo del mismo tipo anula el anterior (Auth guarda un token
 * por usuario y tipo), vale UNA vez y caduca a lo que diga «Email OTP
 * Expiration» del proyecto
 * (Auth → Providers → Email; Supabase admite como mucho 24 h).
 *
 * El enlace lleva a `/auth/enlace` (una página con un botón) y NO a
 * `/auth/confirm` (que verifica al abrir): WhatsApp y los escáneres abren el
 * enlace para la vista previa y gastarían el token antes que el atleta.
 *
 * Por qué al verificar y no al enviar el cuestionario: antes de verificar no
 * hay ficha a la que enlazar la cuenta, el entrenador puede corregir el
 * correo al crear, puede descartar el alta, y un enlace de grupo vale para
 * muchos envíos. Por eso `decidirAcceso` exige un alta CREADA del entrenador.
 *
 * Por qué una Edge Function: la clave de servicio está prohibida en el
 * runtime de las dos apps de Vercel (`lib/supabase/no-service-role-in-runtime.test.ts`);
 * la función la tiene en su entorno de Supabase y no sale de allí.
 *
 * SIN IMPORTS y sin nada de Deno: la importan `./index.ts` (Deno) y los tests
 * de Node (`lib/altas/acceso-atleta-funcion.test.ts`). Recibe los clientes
 * para probarlo sin red. Nada de correos, enlaces ni tokens en los logs.
 */

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** La app del atleta, adonde lleva el enlace. */
export const APP_ATLETA = "https://entrenos-atleta.vercel.app";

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

export type TipoDeEnlace = "invite" | "recovery";

/** El enlace que se manda al atleta: la página con botón de su app. */
export function enlaceDeAcceso(app: string, tokenHash: string, tipo: TipoDeEnlace): string {
  return `${app}/auth/enlace?token_hash=${encodeURIComponent(tokenHash)}&type=${tipo}`;
}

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

export type MotivoSinAcceso =
  | "sin_ficha"
  | "sin_email"
  | "email_distinto"
  | "sin_alta"
  | "alta_de_otro"
  | "enlace_no_valido";

export type Decision =
  | { puede: true; email: string; userId: string | null }
  | { puede: false; motivo: MotivoSinAcceso };

/**
 * Hay acceso SOLO si: la ficha es del entrenador que lo pide; hay un alta suya
 * CREADA que apunta a esa ficha; el enlace por el que llegó era del mismo
 * entrenador, no estaba revocado y no había caducado cuando el atleta lo
 * envió (un «para completar» además apunta a ESA ficha); y el correo que se
 * confirma es el de la ficha. Que la ficha ya tenga cuenta no lo impide: qué
 * se da entonces lo decide `generarAcceso`.
 */
export function decidirAcceso(e: {
  coachId: string;
  emailConfirmado: string;
  ficha: FichaParaAcceso | null;
  alta: AltaParaAcceso | null;
}): Decision {
  const no = (motivo: MotivoSinAcceso): Decision => ({ puede: false, motivo });
  const { ficha, alta, coachId } = e;
  if (!ficha || ficha.coach_id !== coachId) return no("sin_ficha");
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

  return { puede: true, email, userId: ficha.user_id };
}

/** `enlace` genera (y crea la cuenta si falta); `estado` solo mira, sin crear cuentas ni gastar tokens. */
export type Accion = "enlace" | "estado";

export type Desenlace =
  | { estado: "enlace"; enlace: string; tipo: TipoDeEnlace }
  /** (solo con `estado`) Sin cuenta todavía: el enlace la creará. */
  | { estado: "sin_cuenta" }
  /** (solo con `estado`) Con cuenta, sin haber entrado nunca. */
  | { estado: "sin_entrar" }
  /** Ya entró alguna vez: no se le da enlace. */
  | { estado: "dentro" }
  | { estado: "no_disponible"; motivo: MotivoSinAcceso | "cuenta_ajena" | "sin_clave" | "fallo" };

type ErrorAuth = { code?: string; status?: number; message?: string } | null;
type Resp<T> = PromiseLike<{ data: T | null; error: { message?: string } | null }>;

/** Auth ya tiene un usuario con ese correo. */
export const yaExiste = (error: ErrorAuth) =>
  !!error &&
  (error.code === "email_exists" || error.code === "user_already_exists" || /already been registered/i.test(error.message ?? ""));

const codigoDe = (error: ErrorAuth, porDefecto: string) => String(error?.code ?? error?.status ?? porDefecto);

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
      getUserById(id: string): PromiseLike<{
        data: { user: { email?: string | null; last_sign_in_at?: string | null } | null } | null;
        error: ErrorAuth;
      }>;
      generateLink(p: { type: TipoDeEnlace; email: string }): PromiseLike<{
        data: { properties?: { hashed_token?: string | null } | null } | null;
        error: ErrorAuth;
      }>;
    };
  };
}

/**
 * Lee la ficha y su alta con la SESIÓN DEL ENTRENADOR y, si `decidirAcceso`
 * lo permite, da el enlace con el cliente de administración (`invite`,
 * `recovery`, `dentro` o `cuenta_ajena`: ver la cabecera). Con
 * `accion: "estado"` dice qué se podría dar, sin tocar nada.
 * `registrar` recibe solo códigos (nunca correos, enlaces ni tokens).
 */
export async function generarAcceso(e: {
  sesion: ClienteSesion;
  admin: ClienteAdmin | null;
  coachId: string;
  athleteId: string;
  emailConfirmado: string;
  accion: Accion;
  app: string;
  registrar?: (codigo: string) => void;
}): Promise<Desenlace> {
  const fallo = (codigo: string): Desenlace => {
    e.registrar?.(codigo);
    return { estado: "no_disponible", motivo: "fallo" };
  };

  const leerFicha = async (): Promise<FichaParaAcceso | null | undefined> => {
    const { data, error } = await e.sesion
      .from("athletes")
      .select("id, coach_id, email, user_id")
      .eq("id", e.athleteId)
      .maybeSingle();
    return error ? undefined : ((data as FichaParaAcceso | null) ?? null);
  };

  const ficha = await leerFicha();
  if (ficha === undefined) return fallo("lectura_ficha");

  const { data: altas, error: aErr } = await e.sesion
    .from("altas_pendientes")
    .select("coach_id, estado, athlete_id, consentimiento_salud_en, alta_invitaciones(coach_id, tipo, athlete_id, caduca_en, revocada_en)")
    .eq("athlete_id", e.athleteId)
    .eq("estado", "creado")
    .order("resuelta_en", { ascending: false })
    .limit(1);
  if (aErr) return fallo("lectura_alta");

  const decision = decidirAcceso({ coachId: e.coachId, emailConfirmado: e.emailConfirmado, ficha, alta: altaDe(altas?.[0]) });
  if (!decision.puede) return { estado: "no_disponible", motivo: decision.motivo };
  if (!e.admin) return { estado: "no_disponible", motivo: "sin_clave" };
  const admin = e.admin.auth.admin;

  const generar = async (tipo: TipoDeEnlace, email: string) => {
    const { data, error } = await admin.generateLink({ type: tipo, email });
    const hash = data?.properties?.hashed_token;
    if (error || !hash) return { ok: false as const, error };
    return { ok: true as const, desenlace: { estado: "enlace", enlace: enlaceDeAcceso(e.app, hash, tipo), tipo } as Desenlace };
  };

  const conCuenta = async (userId: string): Promise<Desenlace> => {
    const { data, error } = await admin.getUserById(userId);
    const u = data?.user;
    if (error || !u?.email) return fallo(codigoDe(error, "sin_usuario"));
    // La cuenta enlazada (`athletes.user_id`) tiene que ser la del correo de
    // la ficha: si alguien apuntó `user_id` a la cuenta de otro, un `recovery`
    // le daría esa cuenta a quien pide el enlace (auditoría oct-2026, A2).
    if (normalizarEmail(u.email) !== decision.email) {
      e.registrar?.("email_cuenta_distinto");
      return { estado: "no_disponible", motivo: "cuenta_ajena" };
    }
    if (u.last_sign_in_at) return { estado: "dentro" };
    if (e.accion === "estado") return { estado: "sin_entrar" };
    const r = await generar("recovery", u.email);
    return r.ok ? r.desenlace : fallo(codigoDe(r.error, "sin_token"));
  };

  if (decision.userId) return conCuenta(decision.userId);
  if (e.accion === "estado") return { estado: "sin_cuenta" };

  const r = await generar("invite", decision.email);
  if (r.ok) return r.desenlace;
  if (!yaExiste(r.error)) return fallo(codigoDe(r.error, "sin_token"));

  // Auth ya tiene ese correo. Si es porque otra petición acaba de crear la
  // cuenta de ESTA ficha, se sigue con ella; si no, es la cuenta de otro.
  const otraVez = await leerFicha();
  if (otraVez?.user_id) return conCuenta(otraVez.user_id);
  return { estado: "no_disponible", motivo: "cuenta_ajena" };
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
