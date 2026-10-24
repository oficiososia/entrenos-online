/**
 * Edge Function `acceso-atleta` — da el ENLACE DE ACCESO de un atleta
 * verificado (sin correo: el entrenador lo copia y se lo manda él). La llama
 * la app del entrenador (`lib/altas/acceso-del-atleta.ts`,
 * `supabase.functions.invoke` con SU sesión) con
 * `{ athleteId, correo, accion: "enlace" | "estado" }`. La lógica y el
 * porqué, en `./acceso.ts`.
 *
 * El campo es `correo` (no `email`, como en la versión que mandaba el correo)
 * a propósito: mientras convivan, la función vieja rechaza la llamada nueva
 * (400) en vez de mandar una invitación, y esta rechaza la vieja.
 *
 * Desplegada con `verify_jwt = false` A PROPÓSITO: la autenticación la hace
 * la propia función (`auth.getUser(token)`), y todo lo que lee va con el JWT
 * del entrenador (RLS). La clave de servicio (`SUPABASE_SERVICE_ROLE_KEY`, la
 * pone Supabase en el entorno de la función) SOLO consulta el usuario y
 * genera el enlace. Nada de correos, enlaces ni tokens en los logs.
 *
 * Excluida del `tsc` de Next (`tsconfig.json`): es Deno.
 */

import { createClient } from "npm:@supabase/supabase-js@2.106.1";

import { APP_ATLETA, cabecerasCors, generarAcceso, UUID, type ClienteAdmin, type ClienteSesion } from "./acceso.ts";

Deno.serve(async (req: Request) => {
  const cors = cabecerasCors(req.headers.get("origin"));
  const responder = (cuerpo: unknown, status = 200) =>
    new Response(JSON.stringify(cuerpo), {
      status,
      headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
    });

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return responder({ error: "metodo" }, 405);

  const token = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return responder({ error: "sin_sesion" }, 401);

  const cuerpo = (await req.json().catch(() => null)) as { athleteId?: unknown; correo?: unknown; accion?: unknown } | null;
  const athleteId = typeof cuerpo?.athleteId === "string" ? cuerpo.athleteId : "";
  const correo = typeof cuerpo?.correo === "string" ? cuerpo.correo.slice(0, 200) : "";
  const accion = cuerpo?.accion === "enlace" || cuerpo?.accion === "estado" ? cuerpo.accion : null;
  if (!UUID.test(athleteId) || !correo || !accion) return responder({ error: "datos_no_validos" }, 400);

  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const sesion = createClient(url, anon, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await sesion.auth.getUser(token);
  if (error || !data.user) return responder({ error: "sin_sesion" }, 401);

  const clave = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const admin = clave
    ? createClient(url, clave, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } })
    : null;

  const desenlace = await generarAcceso({
    sesion: sesion as unknown as ClienteSesion,
    admin: admin as unknown as ClienteAdmin | null,
    coachId: data.user.id,
    athleteId,
    emailConfirmado: correo,
    accion,
    app: APP_ATLETA,
    registrar: (codigo) => console.warn("[acceso-atleta] sin enlace:", codigo),
  });
  return responder(desenlace);
});
