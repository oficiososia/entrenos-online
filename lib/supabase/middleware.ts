/**
 * `updateSession`: refresca el token de sesión de Supabase en cada petición y
 * escribe las cookies actualizadas en la respuesta.
 *
 * Lo llama `proxy.ts`, en la raíz del repo. ESPEJO de
 * entrenos-atleta/lib/supabase/middleware.ts — adaptado: aquí con el medidor
 * opcional `fetchConTiempos` (PERF_SUPABASE); los dos con `getClaims()` en vez
 * de `getUser()` desde el 14-nov-2026. Aquí además acepta cabeceras de
 * PETICIÓN extra (el nonce y la CSP de scripts de `proxy.ts`, auditoría 13-dic).
 */
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { fetchConTiempos } from "./tiempos";

export async function updateSession(request: NextRequest, cabecerasExtra: Record<string, string> = {}) {
  // Las cabeceras de la petición SE RECONSTRUYEN cada vez: `request.cookies.set`
  // (abajo) reescribe la cookie del token refrescado en `request.headers`, y las
  // extra van encima.
  const siguiente = () => {
    const headers = new Headers(request.headers);
    for (const [k, v] of Object.entries(cabecerasExtra)) headers.set(k, v);
    return NextResponse.next({ request: { headers } });
  };
  let supabaseResponse = siguiente();

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { fetch: fetchConTiempos() },
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          supabaseResponse = siguiente();
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // IMPORTANT: do not run code between createServerClient and getClaims().
  // Doing so can cause hard-to-debug random logouts. getClaims() refreshes the
  // auth token when it has expired (and writes the updated cookies to the
  // response), like getUser() did, but verifies the JWT LOCALLY with the
  // project's public key (ES256, JWKS cached in process memory) instead of
  // asking the Auth server on every request: one network round trip less per
  // navigation and per prefetch (14-nov-2026). Supabase's recommended call
  // for the proxy/middleware since asymmetric signing keys.
  await supabase.auth.getClaims();

  return supabaseResponse;
}
