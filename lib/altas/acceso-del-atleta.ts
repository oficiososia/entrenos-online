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
 * `accesoDeLaFicha` (la ficha del atleta, para saber si enseña el botón).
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

/** Lo mínimo del cliente para leer la ficha y su alta (sesión del entrenador). */
export interface ClienteFicha extends ClienteFunciones {
  from(tabla: string): {
    select(columnas: string): {
      eq(col: string, v: string): {
        maybeSingle(): PromiseLike<{ data: unknown; error: unknown }>;
        eq(col: string, v: string): { limit(n: number): PromiseLike<{ data: unknown[] | null; error: unknown }> };
      };
    };
  };
}

/**
 * Para la ficha del atleta: si toca enseñar el botón del enlace
 * (`sin_cuenta` o `sin_entrar`) o nada (`null`). Solo pregunta a la función
 * si la ficha tiene email y viene de un alta creada; si no, ni la llama.
 */
export async function accesoDeLaFicha(supabase: ClienteFicha, athleteId: string): Promise<"sin_cuenta" | "sin_entrar" | null> {
  const { data: ficha, error } = await supabase.from("athletes").select("email").eq("id", athleteId).maybeSingle();
  const email = (ficha as { email?: string | null } | null)?.email;
  if (error || !email) return null;
  const { data: altas, error: aErr } = await supabase
    .from("altas_pendientes")
    .select("id")
    .eq("athlete_id", athleteId)
    .eq("estado", "creado")
    .limit(1);
  if (aErr || !altas?.length) return null;
  const a = await pedirAcceso(supabase, athleteId, email, "estado");
  return a.estado === "sin_cuenta" || a.estado === "sin_entrar" ? a.estado : null;
}
