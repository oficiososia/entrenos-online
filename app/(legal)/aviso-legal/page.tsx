import { redirect } from "next/navigation";

import { avisoLegalUrl } from "@/lib/intervals/oauth";

/**
 * Aviso legal (LSSI art. 10) — UN solo texto para las dos apps, como la
 * política (`../privacy/page.tsx`) y los términos (`../terms/page.tsx`): vive
 * en la app del atleta (`entrenos-atleta/app/aviso-legal`, pública y sin
 * sesión) y esta ruta solo lleva allí. 307 por el mismo motivo que la política.
 */
export default function AvisoLegalPage() {
  redirect(avisoLegalUrl());
}
