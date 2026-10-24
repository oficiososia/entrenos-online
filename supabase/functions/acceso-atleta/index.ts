/**
 * Edge Function `acceso-atleta` — manda el correo de acceso (invitación de
 * Auth) a un atleta recién verificado. La llama la app del entrenador
 * (`lib/altas/acceso-del-atleta.ts`, `supabase.functions.invoke` con SU
 * sesión) tras «Crear atleta» o «Completar ficha», con `{ athleteId, email }`.
 * La lógica y el porqué, en `./acceso.ts`.
 *
 * Desplegada con `verify_jwt = false` A PROPÓSITO: la autenticación la hace
 * la propia función (`auth.getUser(token)`), y todo lo que lee va con el JWT
 * del entrenador (RLS). La clave de servicio (`SUPABASE_SERVICE_ROLE_KEY`, la
 * pone Supabase en el entorno de la función) SOLO invita. Nada de correos ni
 * tokens en los logs.
 *
 * Excluida del `tsc` de Next (`tsconfig.json`): es Deno.
 */

import { createClient } from "npm:@supabase/supabase-js@2.106.1";

import { cabecerasCors, enviarAcceso, REDIRECT_TO, UUID, type ClienteAdmin, type ClienteSesion } from "./acceso.ts";

Deno.serve(async (req: Request) => {
  const cors = cabecerasCors(req.headers.get("origin"));
  const responder = (cuerpo: unknown, status = 200) =>
    new Response(JSON.stringify(cuerpo), { status, headers: { ...cors, "Content-Type": "application/json" } });

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return responder({ error: "metodo" }, 405);

  const token = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return responder({ error: "sin_sesion" }, 401);

  const cuerpo = (await req.json().catch(() => null)) as { athleteId?: unknown; email?: unknown } | null;
  const athleteId = typeof cuerpo?.athleteId === "string" ? cuerpo.athleteId : "";
  const email = typeof cuerpo?.email === "string" ? cuerpo.email.slice(0, 200) : "";
  if (!UUID.test(athleteId) || !email) return responder({ error: "datos_no_validos" }, 400);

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

  const desenlace = await enviarAcceso({
    sesion: sesion as unknown as ClienteSesion,
    admin: admin as unknown as ClienteAdmin | null,
    coachId: data.user.id,
    athleteId,
    emailConfirmado: email,
    redirectTo: REDIRECT_TO,
    registrar: (codigo) => console.warn("[acceso-atleta] invitación fallida:", codigo),
  });
  return responder(desenlace);
});
