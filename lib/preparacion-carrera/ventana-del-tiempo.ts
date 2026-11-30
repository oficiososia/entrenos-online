/**
 * LA VENTANA DEL TIEMPO de una carrera (QA 30-nov): qué horas pedir de la previsión.
 * Puro y sin servidor: lo usan el motor (`motor/servidor.ts`, al pedir la previsión) y
 * la guía (`guia-carrera.ts`, el corredor de referencia del viento).
 */

/**
 * La ventana del tiempo de una carrera: desde la PRIMERA salida hasta la llegada
 * típica de la ÚLTIMA oleada (QA 30-nov: Valencia sale en nueve oleadas, de 08:15 a
 * 09:35, y la última llega hacia las 14:00). Sin oleadas, la salida y la duración.
 */
export function ventanaDelTiempo(c: { hora_salida: string | null; logistica?: { cajones?: { oleadas?: ReadonlyArray<{ hora: string | null }> | null } | null } | null }, duracionMin: number | null): { hora: string | null; duracionMin: number | null } {
  const min = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
  const horas = (c.logistica?.cajones?.oleadas ?? []).map((o) => o.hora).filter((h): h is string => typeof h === "string" && /^\d{2}:\d{2}$/.test(h)).sort();
  if (horas.length < 2) return { hora: c.hora_salida, duracionMin };
  const extra = min(horas.at(-1)!) - min(horas[0]!);
  return { hora: horas[0]!, duracionMin: (duracionMin ?? 240) + extra };
}
