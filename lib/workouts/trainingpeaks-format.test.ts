import { describe, expect, it } from "vitest"

import type { WorkoutStructure } from "@/lib/workouts/structure"
import type { ZoneDefinitionsByDiscipline } from "@/lib/export/trainingpeaks"
import {
  composeTrainingPeaksSession,
  pieceToTrainingPeaks,
  structureToTrainingPeaksLaps,
  workoutToTrainingPeaks,
} from "@/lib/workouts/trainingpeaks-format"

describe("structureToTrainingPeaksLaps — natación", () => {
  it("formatea 8x100 crol palas Z3 + descanso con estilo y material inline", () => {
    const structure: WorkoutStructure = {
      version: 1,
      pool_length_m: 25,
      steps: [
        {
          type: "repeat",
          reps: 8,
          children: [
            {
              type: "interval",
              distance_m: 100,
              stroke: "crol",
              equipment: ["palas"],
              target: { zone: "Z3" },
              send_off_s: 100,
            },
            { type: "rest", duration_s: 20 },
          ],
        },
      ],
    }

    const out = structureToTrainingPeaksLaps(structure, "natacion")

    // El material y el estilo deben verse inline (TP no los modela).
    expect(out).toContain("8x")
    expect(out).toContain("100m")
    expect(out).toContain("crol")
    expect(out).toContain("palas")
    expect(out).toContain("@ Z3")
    expect(out).toContain("c/1'40\"")
    expect(out).toContain("descanso 20\"")
    // Prefijo de piscina como contexto.
    expect(out).toContain("Piscina 25m")
  })

  it("muestra modo y combinación de material (pull-buoy + palas)", () => {
    const structure: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "interval",
          distance_m: 400,
          stroke: "crol",
          mode: "brazada",
          equipment: ["pull_buoy", "palas"],
          target: { zone: "Z2" },
        },
      ],
    }

    const out = structureToTrainingPeaksLaps(structure, "natacion")
    expect(out).toContain("400m")
    expect(out).toContain("crol")
    expect(out).toContain("brazada")
    expect(out).toContain("pull-buoy+palas")
    expect(out).toContain("@ Z2")
  })
})

describe("structureToTrainingPeaksLaps — carrera / ciclismo por zona", () => {
  it("formatea un set de carrera por tiempo y zona", () => {
    const structure: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 4,
          children: [
            {
              type: "interval",
              duration_s: 300,
              target: { zone: "Z4" },
            },
            { type: "rest", duration_s: 90, target: { zone: "Z1" } },
          ],
        },
      ],
    }

    const out = structureToTrainingPeaksLaps(structure, "carrera")
    expect(out).toContain("4x")
    expect(out).toContain("5'")
    expect(out).toContain("@ Z4")
    expect(out).toContain("descanso 1'30\"")
    // No debe inyectar descriptores de natación en carrera.
    expect(out).not.toContain("crol")
    expect(out).not.toContain("nado")
  })

  it("formatea una rampa de ciclismo", () => {
    const structure: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "ramp",
          ramp_from: { zone: "Z2" },
          ramp_to: { zone: "Z5" },
        },
      ],
    }

    const out = structureToTrainingPeaksLaps(structure, "ciclismo")
    expect(out).toContain("progresivo Z2 → Z5")
  })
})

describe("structureToTrainingPeaksLaps — metric (potencia vs FC)", () => {
  it("prefija P a la zona cuando el target es de POTENCIA (ciclismo)", () => {
    const structure: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 8,
          children: [
            {
              type: "interval",
              duration_s: 60,
              target: { zone: "Z6", metric: "power" },
            },
            { type: "rest", duration_s: 20, target: { zone: "Z2", metric: "power" } },
          ],
        },
      ],
    }

    const out = structureToTrainingPeaksLaps(structure, "ciclismo")
    expect(out).toContain("@ PZ6")
    expect(out).toContain("descanso 20\" @ PZ2")
    // Nunca "Z6"/"Z2" a secas cuando hay metric power (se perdería la distinción).
    expect(out).not.toMatch(/@ Z6\b/)
  })

  it("NO prefija nada cuando metric es undefined (FC por defecto) — sin ruido", () => {
    const structure: WorkoutStructure = {
      version: 1,
      steps: [{ type: "interval", duration_s: 300, target: { zone: "Z4" } }],
    }
    const out = structureToTrainingPeaksLaps(structure, "carrera")
    expect(out).toContain("@ Z4")
    expect(out).not.toContain("PZ4")
  })

  it("una rampa de potencia conserva el prefijo P en ambos extremos, con su % de FTP", () => {
    const structure: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "ramp",
          ramp_from: { zone: "Z5", metric: "power" },
          ramp_to: { zone: "Z6", metric: "power" },
        },
      ],
    }
    const out = structureToTrainingPeaksLaps(structure, "ciclismo")
    // Z5 ciclismo: 102-123% FTP. Z6 ciclismo (PAM): 123-129% FTP (zonas de Cejuela por deporte desde el 21-oct-2026 (ZONAS_POR_DEPORTE)).
    expect(out).toBe("progresivo PZ5 (102-123% FTP) → PZ6 (123-129% FTP)")
  })

  it("no ensucia natación/carrera sin metric explícito (regresión de los tests previos)", () => {
    const structure: WorkoutStructure = {
      version: 1,
      steps: [{ type: "interval", distance_m: 200, target: { zone: "Z2" } }],
    }
    const out = structureToTrainingPeaksLaps(structure, "natacion")
    expect(out).toContain("@ Z2")
    expect(out).not.toContain("P")
  })
})

/* -------------------------------------------------------------------------- */
/* % del umbral al copiar (docs/specs/trainingpeaks-export/notacion-estilo-tp.md, opción 2) */
/* -------------------------------------------------------------------------- */

describe("structureToTrainingPeaksLaps — % del umbral (opción 2: solo al copiar)", () => {
  // Los 3 fixtures de abajo son estructuras REALES del catálogo (Supabase
  // nlxoxzvtykvjuzbwkubs, `workouts.structure`, solo lectura) — no inventadas.

  it("natación (workout #2 del catálogo, \"3x(100Z6 r=100Z1 + 6x25 Z6 C/45\\\")R=200Z1\"): el umbral de piscina es CSS, no 'umbral' genérico", () => {
    const structure: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 3,
          children: [
            { type: "interval", target: { zone: "Z6" }, distance_m: 100 },
            { type: "rest", target: { zone: "Z1" }, distance_m: 100 },
            {
              type: "repeat",
              reps: 6,
              children: [
                { type: "interval", target: { zone: "Z6" }, distance_m: 25, send_off_s: 45 },
              ],
            },
            { type: "rest", target: { zone: "Z1" }, distance_m: 200 },
          ],
        },
      ],
    }
    const out = structureToTrainingPeaksLaps(structure, "natacion")
    expect(out).toBe(
      '3x (100m @ Z6 (122-128% CSS) + descanso 100m @ Z1 (60-82% CSS) + 6x 25m @ Z6 (122-128% CSS) c/45" + descanso 200m @ Z1 (60-82% CSS))',
    )
  })

  it("ciclismo con potencia (workout #661, \"2x4x30\\\" PZ6 cuesta 3-4% r'=1' PZ2 R'=3' Z1\"): PZ lleva % FTP, la Z1 final sin metric NO inventa uno", () => {
    const structure: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 2,
          children: [
            {
              type: "repeat",
              reps: 4,
              children: [
                {
                  type: "interval",
                  target: { zone: "Z6", metric: "power", modifier: "cuesta 3-4%" },
                  duration_s: 30,
                },
                { type: "rest", target: { zone: "Z2", metric: "power" }, duration_s: 60 },
              ],
            },
          ],
        },
        { type: "rest", target: { zone: "Z1" }, duration_s: 180 },
      ],
    }
    const out = structureToTrainingPeaksLaps(structure, "ciclismo")
    expect(out).toBe(
      "2x (4x 30\" @ PZ6 (123-129% FTP) cuesta 3-4% / descanso 1' @ PZ2 (73-78% FTP))\ndescanso 3' @ Z1",
    )
    // La Z1 de cierre no lleva metric "power": zona ambigua (FC/RPE), sin
    // tabla — nunca se le inventa un % de FTP.
    expect(out).not.toMatch(/Z1 \(/)
  })

  it("carrera con series por distancia (workout #1370, \"4x(1000Z4 r=2’ +2x500Z4 r=1’)R=2’Z1\"): usa 'umbral' (sin nombre propio equivalente a CSS)", () => {
    const structure: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 4,
          children: [
            { type: "interval", target: { zone: "Z4" }, distance_m: 1000 },
            { type: "rest", duration_s: 120 },
            {
              type: "repeat",
              reps: 2,
              children: [
                { type: "interval", target: { zone: "Z4" }, distance_m: 500 },
                { type: "rest", duration_s: 60 },
              ],
            },
            { type: "rest", target: { zone: "Z1" }, duration_s: 120 },
          ],
        },
      ],
    }
    const out = structureToTrainingPeaksLaps(structure, "carrera")
    expect(out).toBe(
      "4x (1000m @ Z4 (98-102% umbral) + descanso 2' + 2x 500m @ Z4 (98-102% umbral) / descanso 1' + descanso 2' @ Z1 (60-86% umbral))",
    )
  })

  it("metric 'hr' explícito nunca lleva %: no hay tabla de umbral de FC en este modelo", () => {
    const structure: WorkoutStructure = {
      version: 1,
      steps: [{ type: "interval", duration_s: 300, target: { zone: "Z4", metric: "hr" } }],
    }
    const out = structureToTrainingPeaksLaps(structure, "carrera")
    expect(out).toBe("5' @ Z4")
    expect(out).not.toContain("%")
  })

  it("zona sin definición en la tabla cae a la zona sola, nunca inventa un %", () => {
    const structure: WorkoutStructure = {
      version: 1,
      steps: [{ type: "interval", distance_m: 200, target: { zone: "Z4" } }],
    }
    const sinDefiniciones: ZoneDefinitionsByDiscipline = new Map()
    const out = structureToTrainingPeaksLaps(structure, "natacion", sinDefiniciones)
    expect(out).toBe("200m @ Z4")
  })

  it("acepta una tabla de definiciones custom por el 3er parámetro (misma fuente que lib/export/trainingpeaks.ts)", () => {
    const structure: WorkoutStructure = {
      version: 1,
      steps: [{ type: "interval", duration_s: 60, target: { zone: "Z4" } }],
    }
    const custom: ZoneDefinitionsByDiscipline = new Map([
      ["carrera", new Map([["Z4", { zoneCode: "Z4", pctLow: 0.9, pctHigh: 1.0 }]])],
    ]);
    const out = structureToTrainingPeaksLaps(structure, "carrera", custom)
    expect(out).toBe("1' @ Z4 (90-100% umbral)")
  })

  it("una rampa sin metric explícito en ciclismo tampoco inventa % (zona ambigua FC/RPE)", () => {
    const structure: WorkoutStructure = {
      version: 1,
      steps: [
        { type: "ramp", ramp_from: { zone: "Z2" }, ramp_to: { zone: "Z5" } },
      ],
    }
    const out = structureToTrainingPeaksLaps(structure, "ciclismo")
    expect(out).toBe("progresivo Z2 → Z5")
  })
})

describe("structureToTrainingPeaksLaps — estructura nula / inválida", () => {
  it("devuelve cadena vacía con structure null", () => {
    expect(structureToTrainingPeaksLaps(null, "natacion")).toBe("")
  })

  it("devuelve cadena vacía con structure sin pasos", () => {
    const empty: WorkoutStructure = { version: 1, steps: [] }
    expect(structureToTrainingPeaksLaps(empty, "carrera")).toBe("")
  })

  it("devuelve cadena vacía con un jsonb de forma desconocida", () => {
    expect(structureToTrainingPeaksLaps({ blocks: [] }, "ciclismo")).toBe("")
  })
})

describe("workoutToTrainingPeaks — dual", () => {
  it("devuelve laps + descripción saneada", () => {
    const structure: WorkoutStructure = {
      version: 1,
      steps: [
        { type: "interval", distance_m: 200, target: { zone: "Z2" } },
      ],
    }

    const { laps, description } = workoutToTrainingPeaks(
      structure,
      "  Técnica de crol: brazada larga, rolido.  ",
      "natacion",
    )
    expect(laps).toContain("200m")
    expect(laps).toContain("@ Z2")
    expect(description).toBe("Técnica de crol: brazada larga, rolido.")
  })

  it("cae a cadenas vacías con structure y description nulos", () => {
    const { laps, description } = workoutToTrainingPeaks(null, null, "carrera")
    expect(laps).toBe("")
    expect(description).toBe("")
  })
})

describe("pieceToTrainingPeaks — calentamiento/vuelta a la calma", () => {
  it("un segmento con solo texto suelto (custom_description) va a laps, no a description", () => {
    const out = pieceToTrainingPeaks(
      [{ text: "10' Z1 · 3' Z2 · 2' Z3" }],
      "carrera",
    )
    expect(out.laps).toBe("10' Z1 · 3' Z2 · 2' Z3")
    expect(out.description).toBe("")
  })

  it("un segmento con workout (structure) formatea laps y separa su description como prosa", () => {
    const out = pieceToTrainingPeaks(
      [
        {
          structure: {
            version: 1,
            steps: [{ type: "interval", duration_s: 600, target: { zone: "Z1" } }],
          },
          text: "Rodaje suave, técnica de brazada.",
        },
      ],
      "natacion",
    )
    expect(out.laps).toContain("10' @ Z1")
    expect(out.description).toBe("Rodaje suave, técnica de brazada.")
  })

  it("varios segmentos se concatenan en orden", () => {
    const out = pieceToTrainingPeaks(
      [{ text: "10' Z1" }, { text: "4x40\" prog a Z5" }],
      "carrera",
    )
    expect(out.laps).toBe("10' Z1\n4x40\" prog a Z5")
  })

  it("sin segmentos devuelve cadenas vacías", () => {
    const out = pieceToTrainingPeaks([], "ciclismo")
    expect(out.laps).toBe("")
    expect(out.description).toBe("")
  })
})

describe("composeTrainingPeaksSession — calentamiento + principal + vuelta", () => {
  const main: WorkoutStructure = {
    version: 1,
    steps: [
      {
        type: "repeat",
        reps: 4,
        children: [
          { type: "interval", duration_s: 105, target: { zone: "Z6" } },
          { type: "rest", duration_s: 180 },
        ],
      },
    ],
  }
  const mainDual = workoutToTrainingPeaks(main, null, "carrera")

  it("con warmup y cooldown presentes, antepone encabezado por sección en orden calentamiento→principal→vuelta", () => {
    const warmup = pieceToTrainingPeaks([{ text: "10' Z1 · 3' Z2 · 2' Z3" }], "carrera")
    const cooldown = pieceToTrainingPeaks([{ text: "10' Z1" }], "carrera")

    const { laps } = composeTrainingPeaksSession({ main: mainDual, warmup, cooldown })

    const warmupIdx = laps.indexOf("Calentamiento:")
    const mainIdx = laps.indexOf("Principal:")
    const cooldownIdx = laps.indexOf("Vuelta a la calma:")
    expect(warmupIdx).toBeGreaterThanOrEqual(0)
    expect(mainIdx).toBeGreaterThan(warmupIdx)
    expect(cooldownIdx).toBeGreaterThan(mainIdx)
    expect(laps).toContain("10' Z1 · 3' Z2 · 2' Z3")
    expect(laps).toContain("4x")
    expect(laps).toContain("10' Z1")
  })

  it("sin warmup ni cooldown (bloque sin asociación) el resultado es IDÉNTICO al de solo main — sin encabezado, sin romper el caso de hoy", () => {
    const { laps, description } = composeTrainingPeaksSession({ main: mainDual })
    expect(laps).toBe(mainDual.laps)
    expect(description).toBe(mainDual.description)
    expect(laps).not.toContain("Principal:")
  })

  it("warmup null explícito (sin inventar uno) se omite igual que undefined", () => {
    const { laps } = composeTrainingPeaksSession({ main: mainDual, warmup: null, cooldown: null })
    expect(laps).toBe(mainDual.laps)
  })

  it("pieza presente pero sin texto (laps y description vacíos) no deja hueco ni encabezado huérfano", () => {
    const emptyWarmup = pieceToTrainingPeaks([], "carrera")
    const { laps } = composeTrainingPeaksSession({ main: mainDual, warmup: emptyWarmup })
    expect(laps).toBe(mainDual.laps)
    expect(laps).not.toContain("Calentamiento:")
  })

  it("compone también la descripción cuando calentamiento/principal/vuelta aportan prosa", () => {
    const mainWithDesc = workoutToTrainingPeaks(main, "Series de calidad, foco en cadencia.", "carrera")
    const warmup = pieceToTrainingPeaks(
      [{ structure: { version: 1, steps: [{ type: "interval", duration_s: 600, target: { zone: "Z1" } }] }, text: "Activa tobillos." }],
      "carrera",
    )
    const { description } = composeTrainingPeaksSession({ main: mainWithDesc, warmup })
    expect(description).toContain("Calentamiento:\nActiva tobillos.")
    expect(description).toContain("Principal:\nSeries de calidad, foco en cadencia.")
  })
})

/* -------------------------------------------------------------------------- */
/* El contexto de ejecución en los laps (2026-08-17)                           */
/* -------------------------------------------------------------------------- */

describe("workoutToTrainingPeaks — el contexto cierra la estructura", () => {
  /** Su bloque 21: `6x8’ PZ4, subiendo puerto`, ya parseado. */
  const seisPorOcho = {
    version: 1 as const,
    steps: [
      {
        type: "repeat" as const,
        reps: 6,
        children: [
          {
            type: "interval" as const,
            duration_s: 480,
            target: { zone: "Z4", metric: "power" as const },
          },
        ],
      },
    ],
  }

  it("el contexto va como última línea de los laps", () => {
    const dual = workoutToTrainingPeaks(
      seisPorOcho,
      "6x8’ PZ4, subiendo puerto",
      "ciclismo",
      { contexto: "subiendo puerto" },
    )
    expect(dual.laps).toBe("6x 8' @ PZ4 (98-102% FTP)\nsubiendo puerto")
  })

  it("sin contexto, los laps salen EXACTAMENTE igual que antes", () => {
    const sin = workoutToTrainingPeaks(seisPorOcho, "6x8’ PZ4", "ciclismo")
    const conNulo = workoutToTrainingPeaks(seisPorOcho, "6x8’ PZ4", "ciclismo", {
      contexto: null,
    })
    expect(conNulo.laps).toBe(sin.laps)
    expect(sin.laps).toBe("6x 8' @ PZ4 (98-102% FTP)")
  })

  it("no repite un contexto que la estructura ya imprime", () => {
    const dual = workoutToTrainingPeaks(
      {
        version: 1,
        steps: [{ type: "interval", duration_s: 600, note: "subiendo puerto" }],
      },
      "10' PZ4 subiendo puerto",
      "ciclismo",
      { contexto: "subiendo puerto" },
    )
    expect(dual.laps).toBe("10' — subiendo puerto")
  })
})
