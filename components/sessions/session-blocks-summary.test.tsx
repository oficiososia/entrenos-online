// @vitest-environment jsdom

/**
 * Tests de componente para SessionBlocksSummary.
 *
 * Cubre la regresión que motivó este componente: la celda de periodización
 * aplanaba la sesión a 3 chips fijos (warmup/main/cooldown), perdiendo
 * cualquier segmento adicional (técnica, pre-serie, pull...) y el orden real.
 *
 *  A. Pinta TODOS los segmentos, en orden por `position` (no solo 3 tipos fijos).
 *  B. El segmento `main` se destaca (zona + negrita).
 *  C. Segmentos sin `main` no muestran badge de zona.
 *  D. Truncamiento con "+N más" cuando hay más de `maxVisible` segmentos.
 *  E. Estado vacío.
 *  F. Fallback a la etiqueta del tipo cuando no hay descripción.
 */

import { describe, it, expect } from "vitest"
import { render, screen } from "@testing-library/react"

import { SessionBlocksSummary } from "./session-blocks-summary"
import type { SessionSegmentSummary } from "@/lib/periodization/queries"

function segment(
  overrides: Partial<SessionSegmentSummary> & { id: string; position: number },
): SessionSegmentSummary {
  return {
    segment_kind: "free",
    workout: null,
    custom_description: null,
    duration_seconds: null,
    volume_meters: null,
    notes: null,
    ...overrides,
  }
}

describe("A/B/C. SessionBlocksSummary — secuencia completa y destacado del main", () => {
  it("pinta las 6 filas de una sesión warmup+drill+preset+main+pull+cooldown, en orden", () => {
    const segments: SessionSegmentSummary[] = [
      segment({
        id: "s1",
        position: 1,
        segment_kind: "warmup",
        custom_description: "200 suave",
      }),
      segment({
        id: "s2",
        position: 2,
        segment_kind: "free",
        custom_description: "4x50 técnica cambios",
      }),
      segment({
        id: "s3",
        position: 3,
        segment_kind: "free",
        custom_description: "200 pre-series progresivo",
      }),
      segment({
        id: "s4",
        position: 4,
        segment_kind: "main",
        workout: {
          id: 1,
          description: "8x100 Z4 r=20\"",
          variation_index: 0,
          structure: null,
          block: {
            id: 1,
            target_duration_seconds: 720,
            target_volume_meters: 800,
            progression_rules: null,
            default_warmup_session_id: null,
            default_cooldown_session_id: null,
            disc_code: "natacion",
            zone_code: "Z4",
            obj_code: "desarrollo_generico",
            obj_name: "Genérico",
            level_n: 5,
          },
        },
      }),
      segment({
        id: "s5",
        position: 5,
        segment_kind: "free",
        custom_description: "200 pull",
        volume_meters: 200,
      }),
      segment({
        id: "s6",
        position: 6,
        segment_kind: "cooldown",
        custom_description: "100 suave",
      }),
    ]

    render(<SessionBlocksSummary segments={segments} />)

    const rows = screen.getAllByRole("listitem")
    expect(rows).toHaveLength(6)

    // El orden visual sigue `position`, no el orden de inserción del array
    // ni un agrupado por tipo.
    const texts = rows.map((r) => r.textContent)
    expect(texts[0]).toContain("200 suave")
    expect(texts[1]).toContain("4x50 técnica cambios")
    expect(texts[2]).toContain("200 pre-series progresivo")
    expect(texts[3]).toContain("8x100 Z4")
    expect(texts[4]).toContain("200 pull")
    expect(texts[5]).toContain("100 suave")
  })

  it("el segmento main muestra el badge de zona (aria-label 'Zona Z4')", () => {
    const segments: SessionSegmentSummary[] = [
      segment({ id: "s1", position: 1, segment_kind: "warmup", custom_description: "200 suave" }),
      segment({
        id: "s2",
        position: 2,
        segment_kind: "main",
        workout: {
          id: 1,
          description: "8x100 Z4",
          variation_index: 0,
          structure: null,
          block: {
            id: 1,
            target_duration_seconds: 720,
            target_volume_meters: 800,
            progression_rules: null,
            default_warmup_session_id: null,
            default_cooldown_session_id: null,
            disc_code: "natacion",
            zone_code: "Z4",
            obj_code: "desarrollo_generico",
            obj_name: "Genérico",
            level_n: 5,
          },
        },
      }),
    ]

    render(<SessionBlocksSummary segments={segments} />)
    expect(screen.getByLabelText("Zona Z4")).toBeTruthy()
  })

  it("un segmento no-main con volumen NO muestra badge de zona, muestra el volumen", () => {
    const segments: SessionSegmentSummary[] = [
      segment({
        id: "s1",
        position: 1,
        segment_kind: "free",
        custom_description: "200 pull",
        volume_meters: 200,
      }),
    ]

    render(<SessionBlocksSummary segments={segments} />)
    expect(screen.queryByLabelText(/^Zona /)).toBeNull()
    expect(screen.getByText("200 m")).toBeTruthy()
  })
})

describe("D. SessionBlocksSummary — truncamiento", () => {
  it("con más de maxVisible segmentos, muestra el límite + indicador '+N más'", () => {
    const segments: SessionSegmentSummary[] = Array.from({ length: 9 }, (_, i) =>
      segment({
        id: `s${i + 1}`,
        position: i + 1,
        segment_kind: "free",
        custom_description: `Bloque ${i + 1}`,
      }),
    )

    render(<SessionBlocksSummary segments={segments} maxVisible={6} />)

    // 6 filas de contenido + 1 fila de "+3 más" = 7 <li>
    const rows = screen.getAllByRole("listitem")
    expect(rows).toHaveLength(7)
    expect(screen.getByText("+3 más")).toBeTruthy()
  })

  it("con exactamente maxVisible segmentos, no muestra indicador de truncado", () => {
    const segments: SessionSegmentSummary[] = Array.from({ length: 6 }, (_, i) =>
      segment({
        id: `s${i + 1}`,
        position: i + 1,
        segment_kind: "free",
        custom_description: `Bloque ${i + 1}`,
      }),
    )

    render(<SessionBlocksSummary segments={segments} maxVisible={6} />)
    expect(screen.getAllByRole("listitem")).toHaveLength(6)
    expect(screen.queryByText(/más$/)).toBeNull()
  })
})

describe("E/F. SessionBlocksSummary — vacío y fallback de etiqueta", () => {
  it("con 0 segmentos, muestra 'Sin bloques.'", () => {
    render(<SessionBlocksSummary segments={[]} />)
    expect(screen.getByText("Sin bloques.")).toBeTruthy()
  })

  it("segmento sin workout ni custom_description cae a la etiqueta del tipo", () => {
    const segments: SessionSegmentSummary[] = [
      segment({ id: "s1", position: 1, segment_kind: "transition" }),
    ]
    render(<SessionBlocksSummary segments={segments} />)
    expect(screen.getByText("Transición")).toBeTruthy()
  })
})
