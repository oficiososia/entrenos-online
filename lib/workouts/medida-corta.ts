/**
 * medida-corta.ts — LO QUE MIDE UNA SESIÓN en la cabecera de su tarjeta de
 * vista previa («45′», «1h30′», «2400 m», «12,5 km»), como en las tarjetas del
 * calendario: los metros de un nado, el tiempo de lo demás y, si no se dice
 * ninguno (un peldaño de la biblioteca no trae ni minutos ni metros pedidos),
 * el total que se lee de su propio texto, solo si se lee entero
 * (`entrenoPorBloques`). La usan `components/workouts/tarjeta-de-entreno.tsx`,
 * `components/periodization/tabla-de-peldanos.tsx` y el editor de cada copia
 * (`components/grupos/plan-del-grupo/duplicar-semana-del-grupo.tsx`). PURO.
 */

import { partirLibre } from "@/lib/periodization/disciplina-del-libre";
import { isDisciplineCode } from "@/lib/workouts/codigos";
import { entrenoPorBloques, tiempoCorto } from "@/lib/workouts/entreno-por-bloques";

export function medidaCorta(m: {
  disciplina: string | null | undefined;
  duracionS?: number | null;
  distanciaM?: number | null;
  /** Sin duración ni distancia: el total de este texto, si se lee entero. */
  texto?: string | null;
}): string | null {
  const metros = m.distanciaM != null && m.distanciaM > 0 ? m.distanciaM : null;
  if (m.disciplina === "natacion" && metros != null) return `${Math.round(metros)} m`;
  if (m.duracionS != null && m.duracionS > 0) return tiempoCorto(m.duracionS);
  if (metros != null) return `${(Math.round(metros / 100) / 10).toLocaleString("es-ES")} km`;
  if (m.texto?.trim() && isDisciplineCode(m.disciplina)) return entrenoPorBloques(partirLibre(m.texto).cuerpo, m.disciplina)?.total ?? null;
  return null;
}
