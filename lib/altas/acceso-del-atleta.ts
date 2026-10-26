/**
 * EL ENLACE DE ACCESO DEL ATLETA (24-oct-2026). El alta pública de Supabase
 * Auth está cerrada: la cuenta del atleta se crea cuando su entrenador, con el
 * alta ya verificada, pide su enlace desde la ficha y se lo manda él (WhatsApp).
 * Sin correo: el SMTP por defecto de Supabase limita los envíos y a dos
 * atletas no les llegó la invitación.
 *
 * El enlace lo genera la Edge Function `acceso-atleta`
 * (`supabase/functions/acceso-atleta/`, donde están la validación, qué enlace
 * se da y por qué), que tiene la clave de servicio en su entorno de Supabase:
 * en esta app está prohibida en runtime (`lib/supabase/no-service-role-in-runtime.test.ts`).
 * Se la invoca con la sesión del entrenador; allí todo se lee con ESA sesión (RLS).
 *
 * `pedirAcceso` recibe el cliente para probarlo sin red; lo llaman
 * `app/(app)/athletes/altas-actions.ts` (`enlaceDeAccesoAction`, al pulsar) y
 * `accesoDeLaFicha` (la ficha del atleta, para saber qué paso enseña).
 * Una ficha SIN alta verificada (la creó el entrenador a mano, 26-oct-2026)
 * no tiene acceso: antes, el paso que le falta, mandarle «Completar ficha»
 * (`pasoSinAlta`); la Edge Function NO cambia.
 * `textoDelAcceso` es lo que ve el entrenador cuando no hay enlace.
 */

import type { Accion, Desenlace } from "@/supabase/functions/acceso-atleta/acceso";

export type Acceso = Desenlace | { estado: "no_disponible"; motivo: "sin_respuesta" | "datos_no_validos" };

/** Lo mínimo de `supabase.functions` (el cliente con la sesión del entrenador). */
export interface ClienteFunciones {
  functions: {
    invoke(nombre: string, opciones: { body: Record<string, string> }): PromiseLike<{ data: unknown; error: unknown }>;
  };
}

const ESTADOS_SIMPLES = new Set(["sin_cuenta", "sin_entrar", "dentro"]);

export async function pedirAcceso(supabase: ClienteFunciones, athleteId: string, correo: string, accion: Accion): Promise<Acceso> {
  const sin: Acceso = { estado: "no_disponible", motivo: "sin_respuesta" };
  try {
    const { data, error } = await supabase.functions.invoke("acceso-atleta", { body: { athleteId, correo, accion } });
    if (error || !data || typeof data !== "object") return sin;
    const d = data as { estado?: unknown; enlace?: unknown; tipo?: unknown; motivo?: unknown };
    // https (o la app del atleta en local): nunca otro esquema.
    const enlace = typeof d.enlace === "string" ? d.enlace : "";
    if (d.estado === "enlace" && /^(https:\/\/|http:\/\/localhost[:/])/.test(enlace) && (d.tipo === "invite" || d.tipo === "recovery")) {
      return { estado: "enlace", enlace, tipo: d.tipo };
    }
    if (typeof d.estado === "string" && ESTADOS_SIMPLES.has(d.estado)) return { estado: d.estado } as Acceso;
    if (d.estado === "no_disponible" && typeof d.motivo === "string") return { estado: "no_disponible", motivo: d.motivo } as Acceso;
    return sin;
  } catch {
    return sin;
  }
}

/** La frase cuando NO hay enlace (al entrenador, de tú; del atleta, en tercera). */
export function textoDelAcceso(a: Acceso): string {
  if (a.estado === "enlace" || a.estado === "sin_cuenta" || a.estado === "sin_entrar") return "";
  if (a.estado === "dentro") return "Ya ha entrado en su app. Si olvidó la contraseña, que la recupere desde allí.";
  switch (a.motivo) {
    case "email_distinto":
    case "sin_email":
      return "Revisa su email en la ficha.";
    case "cuenta_ajena":
      return "Ese email ya tiene otra cuenta. Revisa su email en la ficha.";
    case "sin_ficha":
    case "sin_alta":
    case "alta_de_otro":
    case "enlace_no_valido":
      return "Esta ficha no viene de un alta verificada.";
    default:
      return "No se ha podido sacar el enlace. Inténtalo de nuevo.";
  }
}

/**
 * El PASO que le falta a la ficha para que su atleta entre en su app, en el
 * orden en que pasa (una sola tarjeta, `components/athletes/acceso-a-su-app.tsx`):
 *   · `mandar_ficha`: la ficha la creó el entrenador (o vino de TrainingPeaks)
 *     y no hay alta verificada. Sin ella no hay acceso (RGPD: el consentimiento
 *     de salud lo da el atleta en el cuestionario), así que se le manda el
 *     enlace «Completar ficha» (invitación `completar` ligada a la ficha);
 *   · `esperando_ficha`: ese enlace ya existe y sigue valiendo (`codigo`, para
 *     volver a copiarlo: no se crea otro);
 *   · `por_verificar`: el atleta ya lo envió y su alta espera en «Por
 *     verificar» (`/athletes`): el entrenador la vuelca en su ficha y entonces
 *     queda CREADA;
 *   · `acceso`: con el alta creada, el enlace de acceso de siempre mientras no
 *     haya entrado (`sin_cuenta` / `sin_entrar`, lo dice la Edge Function).
 * `null`: nada que hacer (ya entró, la ficha ya tiene cuenta por otro camino,
 * o no se pudo leer).
 */
export type PasoDeLaFicha =
  | { paso: "mandar_ficha" }
  | { paso: "esperando_ficha"; codigo: string }
  | { paso: "por_verificar"; altaId: string }
  | { paso: "acceso"; estado: "sin_cuenta" | "sin_entrar" };

/** La invitación «completar» de una ficha, con el alta que haya llegado por ella. */
export interface InvitacionDeLaFicha {
  codigo: string;
  caducaEn: string;
  revocada: boolean;
  usada: boolean;
  /** Las altas que llegaron por ella (como mucho una). */
  altas: ReadonlyArray<{ id: string; estado: string }>;
}

/**
 * PURO: el paso de una ficha SIN alta creada. Sin cuenta (`user_id`) y con el
 * alta por cuestionario disponible; si no, `null`. Un alta pendiente manda
 * sobre cualquier enlace (ya lo envió); si no, el enlace que siga valiendo.
 */
export function pasoSinAlta(e: {
  conCuenta: boolean;
  altaDisponible: boolean;
  invitaciones: readonly InvitacionDeLaFicha[];
  ahora: number;
}): PasoDeLaFicha | null {
  if (e.conCuenta) return null;
  for (const i of e.invitaciones) {
    const pendiente = i.altas.find((a) => a.estado === "pendiente");
    if (pendiente) return { paso: "por_verificar", altaId: pendiente.id };
  }
  if (!e.altaDisponible) return null;
  const vale = e.invitaciones.find(
    (i) => !i.revocada && !i.usada && i.altas.length === 0 && Date.parse(i.caducaEn) > e.ahora,
  );
  return vale ? { paso: "esperando_ficha", codigo: vale.codigo } : { paso: "mandar_ficha" };
}

type Lectura<T> = PromiseLike<{ data: T | null; error: unknown }>;

/** Lo mínimo del cliente para leer la ficha, su alta y su invitación (sesión del entrenador, RLS). */
export interface ClienteFicha extends ClienteFunciones {
  from(tabla: string): {
    select(columnas: string): {
      eq(col: string, v: string): {
        maybeSingle(): Lectura<unknown>;
        eq(col: string, v: string): Lectura<unknown[]> & { limit(n: number): Lectura<unknown[]> };
      };
      in(col: string, v: string[]): Lectura<unknown[]>;
    };
  };
}

/**
 * Para la ficha del atleta: qué paso enseña la tarjeta «Acceso a su app»
 * (`PasoDeLaFicha`) o nada (`null`). Con un alta creada pregunta a la Edge
 * Function en modo `estado` (sin crear nada) y solo si la ficha tiene email;
 * sin ella, ni la llama: mira la invitación `completar` de la ficha.
 */
export async function accesoDeLaFicha(
  supabase: ClienteFicha,
  athleteId: string,
  opciones: { altaDisponible: boolean; ahora?: number },
): Promise<PasoDeLaFicha | null> {
  const { data: ficha, error } = await supabase.from("athletes").select("email, user_id").eq("id", athleteId).maybeSingle();
  if (error || !ficha) return null;
  const { email, user_id } = ficha as { email?: string | null; user_id?: string | null };
  const { data: altas, error: aErr } = await supabase
    .from("altas_pendientes")
    .select("id")
    .eq("athlete_id", athleteId)
    .eq("estado", "creado")
    .limit(1);
  if (aErr) return null;
  if (altas?.length) {
    if (!email) return null;
    const a = await pedirAcceso(supabase, athleteId, email, "estado");
    return a.estado === "sin_cuenta" || a.estado === "sin_entrar" ? { paso: "acceso", estado: a.estado } : null;
  }
  if (user_id) return null;

  const { data: inv, error: iErr } = await supabase
    .from("alta_invitaciones")
    .select("id, codigo, caduca_en, revocada_en, usada_en")
    .eq("athlete_id", athleteId)
    .eq("tipo", "completar");
  if (iErr) return null;
  const filas = (inv ?? []) as Array<{ id: string; codigo: string; caduca_en: string; revocada_en: string | null; usada_en: string | null }>;
  let deCadaUna = new Map<string, Array<{ id: string; estado: string }>>();
  if (filas.length > 0) {
    const { data: llegadas, error: lErr } = await supabase
      .from("altas_pendientes")
      .select("id, estado, invitacion_id")
      .in(
        "invitacion_id",
        filas.map((f) => f.id),
      );
    if (lErr) return null;
    deCadaUna = new Map();
    for (const l of (llegadas ?? []) as Array<{ id: string; estado: string; invitacion_id: string }>) {
      deCadaUna.set(l.invitacion_id, [...(deCadaUna.get(l.invitacion_id) ?? []), { id: l.id, estado: l.estado }]);
    }
  }
  return pasoSinAlta({
    conCuenta: false,
    altaDisponible: opciones.altaDisponible,
    ahora: opciones.ahora ?? Date.now(),
    invitaciones: filas.map((f) => ({
      codigo: f.codigo,
      caducaEn: f.caduca_en,
      revocada: f.revocada_en != null,
      usada: f.usada_en != null,
      altas: deCadaUna.get(f.id) ?? [],
    })),
  });
}
