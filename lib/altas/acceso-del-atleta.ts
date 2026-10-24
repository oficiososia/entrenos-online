/**
 * EL CORREO DE ACCESO DEL ATLETA al verificar su alta (24-oct-2026). El alta
 * pública de Supabase Auth está cerrada: la cuenta del atleta la crea el
 * servidor por invitación cuando el entrenador pulsa «Crear atleta» o
 * «Completar ficha», y al atleta le llega un correo para poner su contraseña.
 *
 * La invitación la hace la APP DEL ATLETA (`entrenos-atleta`,
 * `app/api/altas/acceso/route.ts` + `lib/altas/acceso.ts`, donde están la
 * validación y el porqué del momento): aquí la clave de servicio está
 * prohibida en runtime (`lib/supabase/no-service-role-in-runtime.test.ts`).
 * Esta app solo le pasa, de servidor a servidor, el token de la sesión del
 * entrenador; allí todo se lee con ESA sesión (RLS) y la clave solo invita.
 *
 * `pedirAcceso` recibe `fetch` y el token para probarlo sin red; lo llama
 * `app/(app)/athletes/altas-actions.ts`. `textoDelAcceso` es lo que ve el
 * entrenador en el aviso.
 */

/** Lo que responde la app del atleta (espejo de `Desenlace` en `entrenos-atleta/lib/altas/acceso.ts`). */
export type Acceso =
  | { estado: "enviado"; email: string }
  | { estado: "ya_tiene_cuenta" }
  | { estado: "no_enviado"; motivo: string };

export async function pedirAcceso(e: {
  baseApp: string;
  token: string | null;
  athleteId: string;
  email: string;
  fetch?: typeof fetch;
}): Promise<Acceso> {
  if (!e.token) return { estado: "no_enviado", motivo: "sin_sesion" };
  const f = e.fetch ?? fetch;
  try {
    const r = await f(`${e.baseApp}/api/altas/acceso`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${e.token}` },
      body: JSON.stringify({ athleteId: e.athleteId, email: e.email }),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    if (!r.ok) return { estado: "no_enviado", motivo: `http_${r.status}` };
    const d = (await r.json()) as Partial<Acceso> | null;
    if (d?.estado === "enviado" && typeof d.email === "string") return { estado: "enviado", email: d.email };
    if (d?.estado === "ya_tiene_cuenta") return { estado: "ya_tiene_cuenta" };
    return { estado: "no_enviado", motivo: typeof (d as { motivo?: unknown })?.motivo === "string" ? (d as { motivo: string }).motivo : "respuesta" };
  } catch {
    return { estado: "no_enviado", motivo: "red" };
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
