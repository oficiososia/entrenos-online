import { type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function proxy(request: NextRequest) {
  return await updateSession(request);
}

export const config = {
  // Excluye assets estáticos del middleware. Cada request que entra al
  // middleware ejecuta `supabase.auth.getClaims()` (verifica el JWT en local;
  // refresca el token si ha caducado), así que evitar invocaciones para
  // favicons, manifest, sw, fuentes, mapas, etc. reduce latencia y coste.
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|sw\\.js|manifest\\.webmanifest|icon\\.svg|icon-maskable\\.svg|.*\\.(?:ico|png|jpg|jpeg|svg|gif|webp|woff|woff2|ttf|css|js|map|xml|txt)).*)",
  ],
};
