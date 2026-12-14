import { type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import {
  CABECERA_NONCE,
  modoCspScripts,
  nombreDeLaCabeceraCsp,
  nonceNuevo,
  politicaDeScripts,
} from "@/lib/seguridad/csp-scripts";

export async function proxy(request: NextRequest) {
  // CSP de scripts con nonce (lib/seguridad/csp-scripts.ts): en la PETICIÓN para
  // que Next ponga el nonce a sus scripts, y en la respuesta para el navegador.
  // Report-Only salvo `CSP_SCRIPTS=estricta` (ver la cabecera de ese módulo).
  const modo = modoCspScripts();
  if (modo === "apagada") return await updateSession(request);
  const nonce = nonceNuevo();
  const cabecera = nombreDeLaCabeceraCsp(modo);
  const politica = politicaDeScripts(nonce, { dev: process.env.NODE_ENV === "development" });
  const respuesta = await updateSession(request, { [CABECERA_NONCE]: nonce, [cabecera]: politica });
  respuesta.headers.set(cabecera, politica);
  return respuesta;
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
