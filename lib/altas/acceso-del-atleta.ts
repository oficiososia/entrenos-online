/**
 * EL CORREO DE ACCESO DEL ATLETA al verificar su alta (24-oct-2026). El alta
 * pública de Supabase Auth está cerrada: la cuenta del atleta se crea por
 * invitación cuando el entrenador pulsa «Crear atleta» o «Completar ficha», y
 * al atleta le llega un correo para poner su contraseña.
 *
 * La invitación la hace la Edge Function `acceso-atleta`
 * (`supabase/functions/acceso-atleta/`, donde están la validación y el porqué
 * del momento), que tiene la clave de servicio en su entorno de Supabase: en
 * esta app está prohibida en runtime (`lib/supabase/no-service-role-in-runtime.test.ts`).
 * Se la invoca con la sesión del entrenador; allí todo se lee con ESA sesión
 * (RLS) y la clave solo invita.
 *
 * `pedirAcceso` recibe el cliente para probarlo sin red; lo llama
 * `app/(app)/athletes/altas-actions.ts`. `textoDelAcceso` es lo que ve el
 * entrenador en el aviso.
 */

import type { Desenlace } from "@/supabase/functions/acceso-atleta/acceso";

export type Acceso = Desenlace | { estado: "no_enviado"; motivo: "sin_respuesta" | "datos_no_validos" };

/** Lo mínimo de `supabase.functions` (el cliente con la sesión del entrenador). */
export interface ClienteFunciones {
  functions: {
    invoke(nombre: string, opciones: { body: Record<string, string> }): PromiseLike<{ data: unknown; error: unknown }>;
  };
}

export async function pedirAcceso(supabase: ClienteFunciones, athleteId: string, email: string): Promise<Acceso> {
  try {
    const { data, error } = await supabase.functions.invoke("acceso-atleta", { body: { athleteId, email } });
    if (error || !data || typeof data !== "object") return { estado: "no_enviado", motivo: "sin_respuesta" };
    const d = data as { estado?: unknown; email?: unknown; motivo?: unknown };
    if (d.estado === "enviado" && typeof d.email === "string") return { estado: "enviado", email: d.email };
    if (d.estado === "ya_tiene_cuenta") return { estado: "ya_tiene_cuenta" };
    if (d.estado === "no_enviado" && typeof d.motivo === "string") return { estado: "no_enviado", motivo: d.motivo } as Acceso;
    return { estado: "no_enviado", motivo: "sin_respuesta" };
  } catch {
    return { estado: "no_enviado", motivo: "sin_respuesta" };
  }
}

/** La frase del aviso tras crear o completar (al entrenador, de tú; del atleta, en tercera). */
export function textoDelAcceso(a: Acceso): { texto: string; aviso: boolean } {
  if (a.estado === "enviado") return { texto: `Le hemos enviado a ${a.email} un correo para poner su contraseña.`, aviso: false };
  if (a.estado === "ya_tiene_cuenta") return { texto: "Ya tenía cuenta: que entre con su contraseña o la recupere.", aviso: false };
  if (a.motivo === "email_distinto" || a.motivo === "sin_email") {
    return { texto: "No se le ha enviado el correo de acceso: revisa su email en la ficha.", aviso: true };
  }
  return { texto: "No se ha podido enviar el correo de acceso.", aviso: true };
}
