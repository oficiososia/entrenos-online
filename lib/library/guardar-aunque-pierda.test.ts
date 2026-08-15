import { describe, it, expect, vi, afterEach } from "vitest"

import { guardarAunquePierda } from "@/lib/library/guardar-aunque-pierda"

/**
 * La mitad de cliente de "guardar no destruye": el entrenador ve el número y
 * decide. Lo que se prueba aquí es que NO se puede perder contenido sin pasar
 * por su respuesta, y que decir que no deja las cosas como estaban.
 */

const PERDIDA = { resumen: "Se perderían 6.600 m de entreno." }

afterEach(() => vi.restoreAllMocks())

describe("guardarAunquePierda", () => {
  it("no pregunta nada cuando el guardado sale bien", async () => {
    const confirm = vi.spyOn(window, "confirm")
    const intentar = vi.fn(async () => ({ ok: true }))
    const res = await guardarAunquePierda(intentar)
    expect(res).toEqual({ ok: true })
    expect(intentar).toHaveBeenCalledTimes(1)
    expect(intentar).toHaveBeenCalledWith(false)
    expect(confirm).not.toHaveBeenCalled()
  })

  it("un error normal se devuelve tal cual, sin preguntar", async () => {
    const confirm = vi.spyOn(window, "confirm")
    const intentar = vi.fn(async () => ({ ok: false, error: "Zona no válida." }))
    const res = await guardarAunquePierda(intentar)
    expect(res).toEqual({ ok: false, error: "Zona no válida." })
    expect(confirm).not.toHaveBeenCalled()
  })

  it("enseña EL NÚMERO antes de dejar perder nada", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false)
    const intentar = vi.fn(async () => ({ ok: false, error: "x", perdida: PERDIDA }))
    await guardarAunquePierda(intentar)
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(confirm.mock.calls[0]![0]).toContain("6.600 m")
  })

  it("si dice que NO, no se reintenta y no queda error que enseñar", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false)
    const intentar = vi.fn(async () => ({ ok: false, error: "x", perdida: PERDIDA }))
    const res = await guardarAunquePierda(intentar)
    expect(res).toBeNull()
    expect(intentar).toHaveBeenCalledTimes(1)
  })

  it("si dice que SÍ, se reintenta CONFIRMANDO — manda él", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true)
    const intentar = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, error: "x", perdida: PERDIDA })
      .mockResolvedValueOnce({ ok: true })
    const res = await guardarAunquePierda(intentar)
    expect(res).toEqual({ ok: true })
    expect(intentar).toHaveBeenCalledTimes(2)
    expect(intentar).toHaveBeenNthCalledWith(1, false)
    expect(intentar).toHaveBeenNthCalledWith(2, true)
  })
})
