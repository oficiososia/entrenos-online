/**
 * aviso-semanas-del-entrenador.ts — la FRASE con la que la pantalla dice que el
 * motor no tocó las semanas del entrenador. PURA y sin dependencias de BD, para
 * que la puedan importar los componentes de cliente (toasts de «Rellenar foto»,
 * diales y carácter de bloque) sin arrastrar el motor al bundle.
 *
 * La regla vive en `semanas-del-entrenador.ts`; aquí solo está cómo se cuenta.
 * La pantalla tutea al entrenador («tus semanas»).
 */

import { formatShortDate } from "./utils";

/**
 * «No he tocado 2 semanas tuyas (5 ene, 12 ene).» — o cadena vacía si no hubo
 * ninguna. Con más de 4 semanas no se enumeran las fechas (el toast no es un
 * listado). Empieza con espacio para poder concatenarse tras otra frase.
 */
export function fraseSemanasDelEntrenador(
  n: number | null | undefined,
  weekStarts?: readonly string[] | null,
): string {
  if (n == null || !Number.isFinite(n) || n <= 0) return "";
  const fechas =
    weekStarts && weekStarts.length > 0 && weekStarts.length <= 4
      ? ` (${weekStarts.map(formatShortDate).join(", ")})`
      : "";
  return n === 1
    ? ` No he tocado 1 semana tuya${fechas}: ya tenía entrenos que pusiste tú.`
    : ` No he tocado ${n} semanas tuyas${fechas}: ya tenían entrenos que pusiste tú.`;
}
