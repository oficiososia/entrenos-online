/**
 * material-de-sesion.ts — EL MATERIAL QUE PIDE UNA SESIÓN ENTERA, con lo que
 * se hace con cada uno: «Pull 800 m · Palas 800 m · Tubo 800 m · Aletas 800 m»
 * (25-oct-2026: «una línea con el material que va a necesitar […] sumando el
 * total de todo»).
 *
 * Es la UNIÓN del material de cada paso, sin repetir, con los metros (o el
 * tiempo) que se hacen con él: cada repetición cuenta, también las de los
 * bloques anidados («2x 8x75 pa» = 1200 m de palas). Un paso con dos piezas de
 * material suma a las dos. Los descansos no suman.
 *
 * Un paso en modo `brazada` lleva PULL aunque su `equipment` no lo diga: en su
 * notación el nado de brazos solo se escribe `BR`, y `BR` es el pull (dictado
 * 2026-10-25). Hace falta por las estructuras guardadas ANTES de esa fecha
 * (9 entrenos del catálogo, medido el 25-oct): el lector de entonces dejaba
 * `BR` en el modo y no en el material, y sin esto su pull no saldría.
 *
 * Lee la estructura que YA devuelve el lector (`equipment` de cada paso,
 * `lib/workouts/structure.ts`), así que el vocabulario (`BR` = pull, `PA`,
 * `AL`, `TUBO`…) vive en un solo sitio: `lib/workouts/vocabulario-natacion.ts`.
 * Fuera del agua el lector no saca material, y entonces la lista sale vacía.
 *
 * La llama `entreno-por-bloques.ts` (el campo `material` de la maqueta) y la
 * pintan, encima de los bloques, la vista por bloques de las dos apps. PURO.
 * ESPEJO idéntico entre entrenos-online y entrenos-atleta.
 */

import type { Step, SwimEquipment } from "@/lib/workouts/structure"

/** Un material de la sesión y lo que se hace con él. */
export interface MaterialDeSesion {
  material: SwimEquipment
  /** «Pull», «Palas», «Tubo», «Aletas»… */
  etiqueta: string
  /** Metros con ese material; null si no se mide en metros (o no se leyó entero). */
  metros: number | null
  /** Segundos con ese material; null si no se mide en tiempo (o no se leyó entero). */
  segundos: number | null
}

/** El nombre de cada material, como lo dice él (`snorkel` es su «tubo»; `pull_buoy`, su `BR`). */
export const NOMBRE_DE_MATERIAL: Readonly<Record<SwimEquipment, string>> = {
  pull_buoy: "pull",
  palas: "palas",
  snorkel: "tubo",
  aletas: "aletas",
  tabla: "tabla",
  banda: "banda",
  paracaidas: "paracaídas",
}

/** El orden de la línea: el del ejemplo suyo («Pull · Palas · Tubo · Aletas»), y lo demás detrás. */
const ORDEN: readonly SwimEquipment[] = ["pull_buoy", "palas", "snorkel", "aletas", "tabla", "banda", "paracaidas"]

const mayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** El material de todos los pasos, sin repetir, con su volumen. Vacío si no lleva ninguno. */
export function materialDeSesion(steps: readonly Step[]): MaterialDeSesion[] {
  const acc = new Map<SwimEquipment, { m: number; s: number }>()
  const recorrer = (ss: readonly Step[], mult: number) => {
    for (const st of ss) {
      if (st.type === "repeat") {
        recorrer(st.children ?? [], mult * Math.max(1, st.reps ?? 1))
        continue
      }
      if (st.type === "rest") continue
      const material = new Set(st.equipment ?? [])
      if (st.mode === "brazada") material.add("pull_buoy")
      for (const e of material) {
        const a = acc.get(e) ?? { m: 0, s: 0 }
        a.m += (st.distance_m ?? 0) * mult
        a.s += (st.duration_s ?? 0) * mult
        acc.set(e, a)
      }
    }
  }
  recorrer(steps, 1)
  return [...acc.entries()]
    .sort(([a], [b]) => ORDEN.indexOf(a) - ORDEN.indexOf(b))
    .map(([material, { m, s }]) => ({
      material,
      etiqueta: mayuscula(NOMBRE_DE_MATERIAL[material] ?? material),
      metros: m > 0 ? Math.round(m) : null,
      segundos: s > 0 ? Math.round(s) : null,
    }))
}
