import { redirect } from "next/navigation";

import { politicaPrivacidadUrl } from "@/lib/intervals/oauth";

/**
 * Política de privacidad — UN solo texto para las dos apps (decisión del dueño,
 * 23-oct-2026).
 *
 * Aquí había una copia «gemela» de la de la app del atleta que había que
 * cambiar a mano a la vez, y ya no coincidía (responsable y contacto distintos).
 * La que vale es la de la app del atleta (`entrenos-atleta/app/privacidad`):
 * pública, sin sesión, y la que se declara en las altas de intervals.icu y de
 * Garmin. Esta ruta solo lleva allí.
 *
 * 307 y no 308 a propósito: si la política se muda a un dominio propio, un 308
 * se queda guardado en los navegadores apuntando a la URL vieja.
 */
export default function PrivacyPage() {
  redirect(politicaPrivacidadUrl());
}
