// @vitest-environment jsdom

/**
 * El texto bajo «Progresar los entrenos» dice lo que pasa CON EL INTERRUPTOR
 * COMO ESTÁ, igual que el de «Reemplazar». Antes decía siempre «Activado: cada
 * semana sube un peldaño…» aunque estuviera apagado, y el entrenador leía que
 * iba a progresar cuando iba a copiar tal cual (barrido funcional del 13-oct).
 */

import * as React from "react"
import { describe, it, expect, vi } from "vitest"
import { render, screen, fireEvent } from "@testing-library/react"

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }))
vi.mock("@/app/(app)/periodization/actions", () => ({
  duplicateMicrocycleAssignments: vi.fn(),
  previewDuplicateWeeks: vi.fn(() => new Promise(() => {})),
}))

import { DuplicateWeekDialog } from "./duplicate-week-dialog"

const SEMANAS = [
  { id: "a", week_start: "2026-10-19" },
  { id: "b", week_start: "2026-10-26" },
  { id: "c", week_start: "2026-11-02" },
]

function abrir(initialProgresar?: boolean) {
  render(
    <DuplicateWeekDialog
      sourceMicrocycleId="a"
      sourceWeekStart="2026-10-19"
      sourceAssignmentsCount={12}
      allMicrocycles={SEMANAS}
      initialProgresar={initialProgresar}
    />,
  )
  fireEvent.click(screen.getByRole("button", { name: /Duplicar semana/ }))
}

describe("DuplicateWeekDialog · texto de «Progresar»", () => {
  it("apagado: dice que copia sin cambiar de peldaño, no que progresa", () => {
    abrir(false)
    expect(screen.queryByText(/Activado: cada semana sube un peldaño/)).toBeNull()
    expect(screen.getByText(/Desactivado: copia los mismos entrenos/)).toBeTruthy()
  })

  it("encendido: explica la progresión", () => {
    abrir(true)
    expect(screen.getByText(/Activado: cada semana sube un peldaño/)).toBeTruthy()
  })
})
