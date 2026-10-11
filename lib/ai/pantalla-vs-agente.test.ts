import { describe, it, expect } from "vitest"

import { routeLibraryAgent, agentToolNames, esTurnoDeRejilla } from "@/lib/ai/agent-router"
import { chatTools } from "@/lib/ai/tools"
import { GRID_QUICK_PROMPTS } from "@/components/library/quick-prompts"

/**
 * UN CHIP ES UNA PROMESA: lo que la pantalla ofrece tiene que poder cumplirlo
 * el agente al que enruta ese mismo texto.
 *
 * ── EL DESAJUSTE QUE ESTO CIERRA ───────────────────────────────────────────
 * `grow_cell_matrix` solo la tiene el agente de BIBLIOTECA (`agent-tools.ts`),
 * y a propósito: la rejilla es de cualquier disciplina y su motor no sabe de
 * piscinas. Pero el chip «Añadir una columna» manda un texto con «nueva» y
 * «propones», que disparan `CREATE_INTENT_RE`; en una rejilla de NATACIÓN eso
 * hacía saltar `discipline === "natacion" && wantsCreate → natacion` y el turno
 * se iba a Swim Pro, que NO lleva la tool que la pantalla acababa de ofrecer.
 *
 * Carrera y bici se salvaban por casualidad: las salvaba la puerta de
 * disciplina, que solo cierra en esas dos.
 *
 * Y es EXACTAMENTE la frase de los dos turnos del 27-ago —«añádeme una columna
 * más larga a esta rejilla, solo propónmela»— que costaron $2,58 y devolvieron
 * cero caracteres.
 *
 * Solo se prueban las ramas DETERMINISTAS del router (las que no llaman a
 * gpt-5-nano): todos estos textos las disparan antes de llegar al clasificador.
 */

const DISCIPLINAS = ["natacion", "ciclismo", "carrera"] as const

describe("los chips de la REJILLA enrutan a un agente que tiene la tool", () => {
  it("grow_cell_matrix existe y la tiene biblioteca (y solo ella)", () => {
    expect(Object.keys(chatTools)).toContain("grow_cell_matrix")
    expect(agentToolNames("biblioteca")).toContain("grow_cell_matrix")
    expect(agentToolNames("natacion")).not.toContain("grow_cell_matrix")
  })

  for (const chip of GRID_QUICK_PROMPTS) {
    for (const discipline of DISCIPLINAS) {
      it(`«${chip.label}» en ${discipline} → agente con grow_cell_matrix`, async () => {
        const agente = await routeLibraryAgent({
          userText: chip.prompt,
          discipline,
          hasGrid: true,
        })
        expect(
          agentToolNames(agente),
          `el chip «${chip.label}» en ${discipline} enrutó a "${agente}", que NO lleva grow_cell_matrix`,
        ).toContain("grow_cell_matrix")
      })
    }
  }

  it("la frase LITERAL de los dos turnos del 27-ago, en las tres disciplinas", async () => {
    const suya = "añádeme una columna más larga a esta rejilla, solo propónmela"
    for (const discipline of DISCIPLINAS) {
      const agente = await routeLibraryAgent({ userText: suya, discipline, hasGrid: true })
      expect(agente, `en ${discipline} fue a "${agente}"`).toBe("biblioteca")
    }
  })

  it("nombrar el deporte NO saca un turno de rejilla de su agente", async () => {
    // La puerta de rejilla decide QUIÉN TIENE LA HERRAMIENTA, no quién sabe del
    // tema: el esqueleto de la columna lo pone la aritmética de la celda,
    // anclada en SUS peldaños, y no el generador de natación.
    const agente = await routeLibraryAgent({
      userText: "añade una columna de 8x100 crol a esta rejilla",
      discipline: "natacion",
      hasGrid: true,
    })
    expect(agente).toBe("biblioteca")
  })
})

describe("la puerta de rejilla NO se come los turnos que no son de rejilla", () => {
  it("sin rejilla abierta, el router se comporta como antes", async () => {
    expect(
      await routeLibraryAgent({
        userText: "hazme otra distinta",
        discipline: "natacion",
        hasGrid: false,
      }),
    ).toBe("natacion")
  })

  it("con rejilla abierta, crear un entreno de natación sigue yendo a Swim Pro", async () => {
    // No nombra la rejilla: no es una operación sobre ella.
    expect(
      await routeLibraryAgent({
        userText: "genérame una serie de técnica de crol con palas",
        discipline: "natacion",
        hasGrid: true,
      }),
    ).toBe("natacion")
    expect(
      await routeLibraryAgent({
        userText: "hazme un 8x100 c/1'45",
        discipline: "natacion",
        hasGrid: true,
      }),
    ).toBe("natacion")
  })

  it("esTurnoDeRejilla no confunde «celda» ni «bloque» — su léxico y el del código están cruzados", () => {
    expect(esTurnoDeRejilla("añade una columna a esta rejilla")).toBe(true)
    expect(esTurnoDeRejilla("progresa la fila 3")).toBe(true)
    expect(esTurnoDeRejilla("qué casillas están en blanco")).toBe(true)
    expect(esTurnoDeRejilla("otra dosis más larga")).toBe(true)
    // «bloque» y «celda» son ambiguas entre su vocabulario y el del código:
    // no pueden decidir nada por sí solas.
    expect(esTurnoDeRejilla("hazme un bloque de técnica")).toBe(false)
    expect(esTurnoDeRejilla("mejora esta celda")).toBe(false)
  })
})
