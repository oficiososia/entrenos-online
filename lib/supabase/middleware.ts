/**
 * `updateSession`: refresca el token de sesión de Supabase en cada petición y
 * escribe las cookies actualizadas en la respuesta.
 *
 * Lo llama `proxy.ts`, en la raíz del repo.
 */
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { fetchConTiempos } from "./tiempos";

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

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
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // IMPORTANT: do not run code between createServerClient and getUser().
  // Doing so can cause hard-to-debug random logouts. Calling getUser here
  // refreshes the auth token and writes the updated cookies to the response.
  await supabase.auth.getUser();

  return supabaseResponse;
}
