import { redirect } from "next/navigation";

import { terminosUrl } from "@/lib/intervals/oauth";

/**
 * Términos de uso — UN solo texto para las dos apps, como la política de
 * privacidad (`../privacy/page.tsx`). Aquí había un «pendiente de redactar»;
 * los términos viven en la app del atleta (`entrenos-atleta/app/terminos`),
 * pública y sin sesión, y esta ruta solo lleva allí. 307 por el mismo motivo
 * que la política.
 */
export default function TermsPage() {
  redirect(terminosUrl());
}
