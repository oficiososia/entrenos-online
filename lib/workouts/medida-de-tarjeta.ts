/**
 * medida-de-tarjeta.ts — LA MEDIDA de arriba a la derecha de la tarjeta de una
 * sesión en la semana («3000 m», «1h 10'»). UNA regla para las dos semanas:
 * la del grupo (`tarjetaDeHueco`, lib/grupos/semana-del-grupo.ts) y la del
 * atleta (`components/periodization/assignment-card.tsx`).
 *
 * El NADO se mide en METROS (25-oct-2026: «el volumen en natación me lo pones
 * en metros en las tarjetitas»): los que fija el entreno o la sesión (la
 * distancia pedida del hueco, la planificada que trae TrainingPeaks, la del
 * bloque del catálogo) y, si no hay ninguno, los que mide el lector en su
 * texto (`metrosLeidos`). Antes un nado de texto libre enseñaba su TIEMPO
 * («44'42"») aunque su distancia estaba en la fila. Solo si no hay metros
 * creíbles cae al tiempo.
 *
 * Las demás disciplinas, como siempre: `formatBlockTarget` (los metros del
 * bloque si los fija, si no el tiempo). PURO; lo prueba `medida-de-tarjeta.test.ts`.
 *
 * `metrosDelNado` es el NÚMERO de esa misma regla: con él suma sus metros el
 * total de la semana del grupo (`cargaDeHueco`, lib/grupos/semana-del-grupo.ts),
 * para que la columna izquierda cuente lo mismo que enseñan las tarjetas.
 */

import { formatBlockTarget, formatVolume, MEDIDA_MINIMA_CREIBLE_M } from "@/lib/format"
import { partirLibre } from "@/lib/periodization/disciplina-del-libre"
import { metrosLeidos } from "@/lib/workouts/entreno-por-bloques"

/**
 * Los metros de un NADO por la regla de la tarjeta: la distancia del plan, si
 * no la del bloque, si no la que mide el lector en su texto; solo los
 * creíbles (`MEDIDA_MINIMA_CREIBLE_M`). null = no se mide en metros.
 */
export function metrosDelNado(args: {
  metros: number | null | undefined
  distanciaPlan?: number | null
  texto?: string | null
}): number | null {
  const { metros = null, distanciaPlan = null, texto = null } = args
  for (const m of [distanciaPlan, metros]) if (m != null && m >= MEDIDA_MINIMA_CREIBLE_M) return m
  const leidos = texto ? metrosLeidos(partirLibre(texto).cuerpo, "natacion") : null
  return leidos != null && leidos >= MEDIDA_MINIMA_CREIBLE_M ? leidos : null
}

export function medidaDeTarjeta(args: {
  /** Código de disciplina (`natacion`, `ciclismo`…), o null si no se sabe. */
  disciplina: string | null | undefined
  /** La duración que manda (la pedida o la del plan, si no la del catálogo). */
  segundos: number | null | undefined
  /** Los metros del bloque del catálogo (`target_volume_meters`). */
  metros: number | null | undefined
  /** La distancia del PLAN: la pedida en el hueco o la planificada de la asignación. Solo cuenta en el nado. */
  distanciaPlan?: number | null
  /** El texto del entreno: en natación, sin metros, se miden los suyos. */
  texto?: string | null
}): string | null {
  const { disciplina, segundos = null, metros = null, distanciaPlan = null, texto = null } = args
  if (disciplina === "natacion") {
    const m = metrosDelNado({ metros, distanciaPlan, texto })
    if (m != null) return formatVolume(m)
    return formatBlockTarget({ target_duration_seconds: segundos, target_volume_meters: null })
  }
  return formatBlockTarget({ target_duration_seconds: segundos, target_volume_meters: metros })
}
