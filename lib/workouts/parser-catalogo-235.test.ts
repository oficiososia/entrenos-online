import { describe, it, expect } from "vitest"

import { parseWorkoutDescription } from "@/lib/workouts/parser"
import { computeWorkoutHardnessPatch } from "@/lib/workouts/hardness-metrics"
import { CATALOGO_235_PARTIAL } from "@/lib/workouts/parser-catalogo-235-fixture"
import type { Step } from "@/lib/workouts/structure"

/**
 * Ampliación de gramática 2026-08-10: de los 235 `structure_status='partial'`
 * reales del catálogo (los entrenos ricos, de calidad — no los sintéticos),
 * un análisis con la métrica REAL de producción (`computeWorkoutHardnessPatch`
 * con `cellZone`, no un ratio aproximado sobre el total de la sesión) mostró
 * que 171 YA medían bien y solo seguían `partial` por prosa de ejecución
 * genuinamente irreducible (axis 8 — "de pie", "%RZ6", "en llano"…). El hueco
 * REAL eran 54 filas repartidas en 5 familias, cada una verificada contra el
 * `zone_amount` guardado antes de tocar una sola línea:
 *
 *   1. Anidamiento de 2 niveles con DOBLE `/REST` en el mismo leaf
 *      (natación `75/2' Z8/1'`) — el segundo tramo se perdía entero.
 *   2. Punto y coma con `r'=` DENTRO del último paréntesis de una lista
 *      (`Nx(A"; B"; C" r'=N') en llano`) — el tercer tramo se perdía entero.
 *   3. Zona en MEDIO de la expresión, tras un guion (bici Z7 de pie/sentado):
 *      `parseZoneSuffix` solo reconocía zona como SUFIJO.
 *   4. `Puerto Nkm sensación PZx/Zy últimos Nm PZz`: sin gramática para el
 *      tramo medible real (el "últimos…" final).
 *   5. Puntuación colgante (`.`) en el valor de una recuperación `R=`/`R'=`
 *      que tapaba la zona y la tumbaba a "descanso abierto" sin serlo.
 *
 * De esas 54, 45 quedan cubiertas (measurement correcto; algunas además
 * ascienden a `parsed` cuando ya no queda NINGUNA prosa irreducible). 9 se
 * dejan a propósito: 2 por un paréntesis sin cerrar real en el Excel (typo de
 * datos, no de gramática) y 7 por ambigüedad genuina que exigiría adivinar
 * (ver el describe "qué queda sin cubrir" al final). "Partial es mejor que
 * inventar" — más contexto de cada decisión, en `lib/workouts/parser.ts`
 * junto a `tryParseStandSeatedDrill`, `tryParseUltimosTail` y el bucle de
 * `extractSlashRest` en `parseSegment`.
 *
 * Los casos de aquí abajo son TEXTO REAL de `workouts.description` (con su
 * id, para poder ubicarlos si hace falta releer el catálogo), no inventados.
 */

describe("cobertura del catálogo real: los 235 structure_status='partial'", () => {
  it("guard de regresión: no puede bajar de lo verificado 2026-08-10 (antes: 10 parsed/218 partial/7 unparsed)", () => {
    const tally = { parsed: 0, partial: 0, unparsed: 0 }
    for (const c of CATALOGO_235_PARTIAL) {
      const r = parseWorkoutDescription(c.description, c.discipline)
      tally[r.status]++
    }
    expect(tally.parsed).toBeGreaterThanOrEqual(72)
    expect(tally.unparsed).toBeLessThanOrEqual(2)
    expect(tally.parsed + tally.partial + tally.unparsed).toBe(CATALOGO_235_PARTIAL.length)
  })

  it("nunca lanza sobre ninguna de las 235 descripciones reales", () => {
    for (const c of CATALOGO_235_PARTIAL) {
      expect(() => parseWorkoutDescription(c.description, c.discipline), `#${c.id}`).not.toThrow()
    }
  })

  it("toda fila que da parsed/partial mide su zona AL MENOS la mitad de zone_amount guardado", () => {
    // Mismo criterio de "mina" que docs/ui-review/06-07: el peligro es medir
    // MENOS que la referencia (destruiría dato bueno al guardar desde la UI),
    // no medir más (eso es justo el objetivo de esta tarea).
    //
    // EXCEPCIÓN DECLARADA (2026-08-24): las filas con RAMPA quedan fuera de
    // este guard, y no por comodidad. La `reference` de esas filas es el
    // `zone_amount` que se persistió midiendo la rampa ENTERA como zona de la
    // celda — un `8’ progresivos PZ3 a PZ6` contaba 480 s de Z6. Él decidió
    // que la rampa se reparte entre las zonas que atraviesa («solo el tramo
    // final que llega a Z6»), así que medir MENOS que esa referencia es
    // exactamente lo que se busca aquí: la referencia es el número viejo.
    // Para que la bajada no quede sin vigilar, el `it` siguiente fija los
    // valores nuevos uno a uno.
    for (const c of CATALOGO_235_PARTIAL) {
      if (c.reference == null || c.reference <= 5) continue // referencia ínfima = ruido del propio placeholder legado
      const r = parseWorkoutDescription(c.description, c.discipline)
      if (!r.structure) continue
      if (tieneRampaQueCruzaZona(r.structure.steps)) continue
      const patch = computeWorkoutHardnessPatch(r.structure, { cellZone: c.zone })
      if (patch.zone_amount == null) continue
      expect(patch.zone_amount, `#${c.id} ${c.description}`).toBeGreaterThanOrEqual(c.reference * 0.5)
    }
  })

  it("las filas con rampa miden SOLO el tramo que toca la zona de la celda (decisión suya 2026-08-24)", () => {
    // Las 59 filas del catálogo con rampa son todas de `ciclismo · Z6` y viven
    // en su celda `D.MA`. Aquí se comprueba el número exacto de una de cada
    // forma, sobre el texto real, para que el reparto no pueda cambiar sin que
    // alguien lo vea. `dosis en zona = duración / nº de zonas cruzadas`.
    const casos: { descripcion: string; zona: string; zonaS: number; piezas: number }[] = [
      // PZ5→PZ6 cruza DOS zonas: la mitad de cada rampa es Z6.
      { descripcion: `4x2’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada`, zona: "Z6", zonaS: 240, piezas: 4 },
      // PZ3→PZ6 cruza CUATRO: solo un cuarto de cada rampa llega a Z6.
      { descripcion: `2x(4’ progresivos PZ3 a PZ6)r’:bajada`, zona: "Z6", zonaS: 120, piezas: 2 },
      // Su pirámide: el único trozo de Z6 es el minuto final, y ya se medía así.
      {
        descripcion: `7’PZ4/bajada; 5’ prog PZ4-PZ5/bajada; 3’PZ5/bajada; 1’PZ6/bajada;`,
        zona: "Z6",
        zonaS: 60,
        piezas: 1,
      },
    ]
    for (const c of casos) {
      const r = parseWorkoutDescription(c.descripcion, "ciclismo")
      const patch = computeWorkoutHardnessPatch(r.structure, { cellZone: c.zona })
      expect(patch.zone_amount, c.descripcion).toBe(c.zonaS)
      expect(patch.pieces, c.descripcion).toBe(c.piezas)
    }
  })
})

/** ¿Hay en el árbol una rampa que cambie de zona? (ver la excepción de arriba). */
function tieneRampaQueCruzaZona(steps: readonly Step[]): boolean {
  return steps.some((s) => {
    if (s.type === "ramp" && s.ramp_from?.zone && s.ramp_to?.zone) {
      return s.ramp_from.zone !== s.ramp_to.zone
    }
    return s.children ? tieneRampaQueCruzaZona(s.children) : false
  })
}

describe("eje 1 — doble `/REST` en el mismo leaf (natación, anidamiento de 2 niveles)", () => {
  it("#263/#326 — 2x(2x(75/2' Z8/1')) + 400 remadas/técnica/nado Z1: antes unparsed, ahora mide 300 en Z8", () => {
    const r = parseWorkoutDescription(
      `2x(2x(75/2' Z8/1')) + 400 remadas/técnica/nado Z1`,
      "natacion",
    )
    expect(r.structure).toEqual({
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 2,
          children: [
            {
              type: "repeat",
              reps: 2,
              children: [
                { type: "interval", distance_m: 75, target: { zone: "Z8" } },
                { type: "rest", duration_s: 120 },
                { type: "rest", duration_s: 60 },
              ],
            },
          ],
        },
        { type: "interval", distance_m: 400, target: { zone: "Z1" } },
      ],
    })
    const patch = computeWorkoutHardnessPatch(r.structure, { cellZone: "Z8" })
    expect(patch.zone_amount).toBe(300) // 75 × 2 × 2 — coincide con el zone_amount guardado
    // "remadas/técnica/nado" es la intención del coach (axis 8): se conserva
    // literal en executionNotes y por eso NO asciende a parsed — sigue siendo
    // honesto, no es un fallo.
    expect(r.status).toBe("partial")
    expect(r.executionNotes).toBe("remadas/técnica/nado")
  })
})

describe("eje 2 — `;` con recuperación DENTRO del último paréntesis de la lista", () => {
  it("#649 — 2x(60\"PZ6/20\"; 40\"PZ6/20\"; 20\"PZ6/20\" r'=5') en llano: el tercer tramo ya no se pierde", () => {
    const r = parseWorkoutDescription(
      `2x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6/20" r'=5') en llano`,
      "ciclismo",
    )
    const patch = computeWorkoutHardnessPatch(r.structure, { cellZone: "Z6" })
    expect(patch.zone_amount).toBe(240) // (60+40+20) × 2 — antes daba 200 (perdía "20\"PZ6" entero)
    expect(r.status).toBe("partial") // "en llano" sigue siendo prosa de ejecución
    expect(r.warnings).toContain('Cola de grupo no parseable: "en llano"')
  })

  it("#785 — la misma forma con 3 series: 360", () => {
    const r = parseWorkoutDescription(
      `3x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6/20" r'=5') en llano`,
      "ciclismo",
    )
    const patch = computeWorkoutHardnessPatch(r.structure, { cellZone: "Z6" })
    expect(patch.zone_amount).toBe(360)
  })

  it("control — la variante con r' FUERA del paréntesis ya funcionaba antes y sigue exacta", () => {
    const r = parseWorkoutDescription(
      `2x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6/20")r'=3' en llano`,
      "ciclismo",
    )
    const patch = computeWorkoutHardnessPatch(r.structure, { cellZone: "Z6" })
    expect(patch.zone_amount).toBe(240)
  })

  it("control — la ambigüedad genuina SIN zona/tiempo (carrera, escalera desnuda) se sigue rindiendo", () => {
    // "1500/1000/500 r=4'/3'" (sin ninguna Z) es indistinguible entre "más
    // esfuerzos de una escalera" y "descansos encadenados" — el reintento de
    // `extractSlashRest` exige zona o marcador de tiempo YA presentes para no
    // arriesgarse aquí, la misma cautela que ya aplicaba `tryParseSlashSeries`.
    const r = parseWorkoutDescription("1500/1000/500 r=4'/3'", "carrera")
    expect(r.status).toBe("unparsed")
    expect(r.structure).toBeNull()
  })
})

describe("eje 3 — zona en MEDIO de la expresión: drill de pie/sentado de bici Z7", () => {
  it("#679 — 3x(2x 40\"Z7 - 10\" de pie + 30\" sentado r':2') R':4' Z1 → llega a parsed", () => {
    const r = parseWorkoutDescription(
      `3x(2x 40"Z7 - 10" de pie + 30" sentado r':2') R':4' Z1`,
      "ciclismo",
    )
    expect(r.status).toBe("parsed") // antes: partial, con "40\"Z7 - 10\" de pie" entero perdido
    expect(r.structure).toEqual({
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 3,
          children: [
            {
              type: "repeat",
              reps: 2,
              children: [{ type: "interval", duration_s: 40, target: { zone: "Z7" } }],
            },
            { type: "interval", duration_s: 10, target: { zone: "Z7" }, note: "de pie" },
            { type: "interval", duration_s: 30, target: { zone: "Z7" }, note: "sentado" },
            { type: "rest", duration_s: 120 },
            { type: "rest", duration_s: 240, target: { zone: "Z1" } },
          ],
        },
      ],
    })
    // Fórmula verificada contra las 30 celdas reales de esta familia:
    // outerReps × (mainSec × innerReps + standSec + sentadoSec).
    const patch = computeWorkoutHardnessPatch(r.structure, { cellZone: "Z7" })
    expect(patch.zone_amount).toBe(360) // 3 × (40×2 + 10 + 30)
  })

  it("#951 — inner=3, outer=4: la fórmula escala en los dos anillos de repetición", () => {
    const r = parseWorkoutDescription(
      `4x(3x 40"Z7 - 10" de pie + 30" sentado r':2') R':4' Z1`,
      "ciclismo",
    )
    expect(r.status).toBe("parsed")
    const patch = computeWorkoutHardnessPatch(r.structure, { cellZone: "Z7" })
    expect(patch.zone_amount).toBe(640) // 4 × (40×3 + 10 + 30)
  })

  it("#693 — duraciones distintas (50\"/20\") siguen la misma fórmula", () => {
    const r = parseWorkoutDescription(
      `3x(2x 50"Z7 - 20" de pie + 30" sentado r':2') R':4' Z1`,
      "ciclismo",
    )
    expect(r.status).toBe("parsed")
    const patch = computeWorkoutHardnessPatch(r.structure, { cellZone: "Z7" })
    expect(patch.zone_amount).toBe(450) // 3 × (50×2 + 20 + 30)
  })

  it("no se dispara sobre un 'de pie' normal fuera de esta forma exacta (no falso positivo)", () => {
    // La forma existente `extractModifiers` (cola simple, sin guion en medio)
    // sigue viva para el resto del catálogo: esto NO debe pasar por el drill.
    const r = parseWorkoutDescription(`8x1' cuesta 5-7% PZ6 de pie r'=1'15 PZ2`, "ciclismo")
    expect(r.ok).toBe(true)
    const rep = r.structure!.steps[0]
    const interval = rep.children!.find((s) => s.type === "interval")!
    expect(interval.target?.modifier).toMatch(/de pie/)
  })
})

describe("eje 4 — 'Puerto Nkm sensación PZx/Zy últimos Nm PZz': solo el tramo explícito es medible", () => {
  it("#1263 — Puerto 4km sensacion PZ4/Z5 últimos 300m PZ6: antes unparsed, ahora mide el tramo real", () => {
    const r = parseWorkoutDescription(`Puerto 4km sensacion PZ4/Z5 últimos 300m PZ6`, "ciclismo")
    expect(r.structure).toEqual({
      version: 1,
      steps: [{ type: "interval", distance_m: 300, target: { zone: "Z6", metric: "power" } }],
    })
    expect(r.status).toBe("partial")
    // "Puerto 4km sensación PZ4/Z5" describe el puerto entero (contexto, no
    // medida) — se conserva literal, no se tira.
    expect(r.executionNotes).toBe("Puerto 4km sensacion PZ4/Z5")
  })

  it("#1271/#1281 — el mismo puerto con distinto tramo final (600m / 1000m)", () => {
    const r600 = parseWorkoutDescription(`Puerto 4km sensacion PZ4/Z5 últimos 600m PZ6`, "ciclismo")
    expect(r600.structure!.steps[0].distance_m).toBe(600)
    const r1000 = parseWorkoutDescription(`Puerto 4km sensacion PZ4/Z5 últimos 1000m PZ6`, "ciclismo")
    expect(r1000.structure!.steps[0].distance_m).toBe(1000)
  })
})

describe("eje 5 — puntuación colgante (`.`) en el valor de una recuperación", () => {
  it("#695 — R'=3'. antes de otra R: el punto ya no tumba la medida a descanso abierto", () => {
    const r = parseWorkoutDescription(
      `2x30" al 100% R'=3'. R:5'Z1  + 3x20" al 100% R'=2'`,
      "ciclismo",
    )
    expect(r.status).toBe("parsed") // antes: partial (el "R'=3'." caía a "descanso abierto")
    expect(r.structure).toEqual({
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 2,
          children: [
            {
              type: "interval",
              duration_s: 30,
              target: { modifier: "al 100%", pct_low: 100, pct_high: 100 },
            },
            { type: "rest", duration_s: 180 },
            { type: "rest", duration_s: 300, target: { zone: "Z1" } },
          ],
        },
        {
          type: "repeat",
          reps: 3,
          children: [
            {
              type: "interval",
              duration_s: 20,
              target: { modifier: "al 100%", pct_low: 100, pct_high: 100 },
            },
            { type: "rest", duration_s: 120 },
          ],
        },
      ],
    })
  })

  it("#427 (texto real, con el punto) — 'R=100Z1. (95%RZ6)': el punto ya no rompe la zona del descanso", () => {
    const r = parseWorkoutDescription(
      `4x50/15" + 4x(250/200Z1 + 200/200Z1 + 100)R=100Z1. (95%RZ6)`,
      "natacion",
    )
    const grupo = r.structure!.steps[1]
    const ultimoRest = grupo.children![grupo.children!.length - 1]
    // Antes del fix: rest sin medida (nota "100Z1.", degraded). Ahora: rest
    // medido en Z1, como todos sus hermanos de la misma familia.
    expect(ultimoRest).toEqual({ type: "rest", distance_m: 100, target: { zone: "Z1" } })
  })
})

describe("qué queda deliberadamente SIN cubrir — partial es mejor que inventar", () => {
  it("#565/#648 — paréntesis sin cerrar (typo real del Excel, no un hueco de gramática)", () => {
    // Falta el ')' de cierre en el dato ORIGINAL. Tolerar CUALQUIER paréntesis
    // sin cerrar asumiendo que cierra al final del texto rompería el test de
    // robustez de más abajo ("3x(2x100Z6" debe seguir sin ok) — no hay señal
    // para distinguir un typo real de una entrada deliberadamente incompleta,
    // así que se deja como está: se rinde, no adivina dónde iba el ')'.
    const r = parseWorkoutDescription(
      `3x(3x75 c/2:45 Z8 + 600 remadas/técnica/nado Z1`,
      "natacion",
    )
    expect(r.status).toBe("unparsed")
  })

  it("#427/#451/#467/#534/#593/#617 — bare number final sin zona propia dentro de un grupo con hermanos Z1", () => {
    // "...+ 100)" — el último término de la tripleta no lleva su propio "/Z1"
    // como sus dos hermanos ("250/200Z1", "200/200Z1"). Matemáticamente
    // encajaría que heredase Z1 (así cuadra con el zone_amount guardado), pero
    // eso es una inferencia sin señal textual explícita — justo el tipo de
    // "adivinar un número" que la tarea pide evitar. Se deja `partial`.
    const r = parseWorkoutDescription(
      `4x50/15" + 4x(250/200Z1 + 200/200Z1 + 100)R=100Z1. (95%RZ6)`,
      "natacion",
    )
    expect(r.status).toBe("partial")
    const grupo = r.structure!.steps[1]
    const bareInterval = grupo.children!.find(
      (s) => s.type === "interval" && s.distance_m === 100,
    )!
    expect(bareInterval.target).toBeUndefined()
  })
})
