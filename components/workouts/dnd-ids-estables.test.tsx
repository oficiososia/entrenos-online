// @vitest-environment jsdom

/**
 * Los `<DndContext>` llevan un `id` estable entre servidor y cliente.
 *
 * Sin `id`, dnd-kit numera el `aria-describedby` de cada asa de arrastre con
 * un contador GLOBAL del módulo («DndDescribedBy-0», «-1»…). El servidor y el
 * navegador cuentan cada uno por su lado, así que el HTML no casa y React
 * avisa de hidratación en cada asa (medido en el barrido del 13-oct en
 * /library/new y /sessions/new). Con `useId()` el id es el mismo en los dos
 * lados porque sale de la posición en el árbol, no de un contador.
 *
 * La comprobación es de código: ningún `<DndContext` de components/ se queda
 * sin `id`. El efecto (cero avisos de hidratación en esas dos pantallas) se
 * verificó en vivo con Playwright.
 */

import { readFileSync, readdirSync, statSync } from "node:fs"
import path from "node:path"
import { describe, it, expect } from "vitest"

describe("DndContext con id estable", () => {
  it("ningún <DndContext> de components/ se queda sin id", () => {
    const raiz = path.resolve(__dirname, "..")
    const sinId: string[] = []
    const recorrer = (dir: string) => {
      for (const nombre of readdirSync(dir)) {
        const p = path.join(dir, nombre)
        if (statSync(p).isDirectory()) {
          recorrer(p)
          continue
        }
        if (!/\.tsx$/.test(nombre) || /\.test\.tsx$/.test(nombre)) continue
        const src = readFileSync(p, "utf8")
        for (const m of src.matchAll(/<DndContext\b([^>]*)>/g)) {
          if (!/\bid=/.test(m[1]!)) sinId.push(path.relative(raiz, p))
        }
      }
    }
    recorrer(raiz)
    expect(sinId).toEqual([])
  })
})
