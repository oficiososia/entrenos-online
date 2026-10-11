import { describe, it, expect, vi, afterEach } from "vitest"

import { streamChat } from "@/lib/chat/sse-client"

/**
 * EL CONTEXTO TIENE QUE VIAJAR EN EL CUERPO, no solo dentro del texto.
 *
 * ── El desajuste que esto cierra ───────────────────────────────────────────
 * El cajón de voz de periodización en móvil
 * (`components/periodization/periodization-voice-drawer.tsx`) es el ÚNICO
 * consumidor de `streamChat`, y metía el atleta y la periodización como TEXTO
 * dentro del mensaje (un preámbulo `[Contexto]`). Eso lo lee el MODELO, pero no
 * el SERVIDOR: `app/api/chat/route.ts` decide con `planningContext` —no con el
 * texto— tres cosas que el preámbulo no puede tocar:
 *
 *   1. resolver la METODOLOGÍA activa del plan (`resolveMethodologyContext`),
 *   2. declararle el atleta al agente (`buildPlanningContextSection`),
 *   3. dejar abierta la rama que desvía un turno de natación a Swim Pro
 *      (`planningContext != null && isSwimAgentIntent(...)`).
 *
 * Sin el campo, el turno caía en el último `else` de la ruta: planificación a
 * secas, sin metodología, sin atleta y sin desvío posible.
 *
 * No se puede comprobar en pantalla sin micrófono, así que se cobra aquí: lo
 * que importa es el CUERPO de la petición, y eso se ve con un `fetch` de
 * mentira.
 */

function fetchDeMentira() {
  const visto: { body: Record<string, unknown> | null } = { body: null }
  const impl = vi.fn(async (_url: unknown, init?: { body?: unknown }) => {
    visto.body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>
    return {
      ok: true,
      // Un stream vacío: aquí no se prueba el parseo, se prueba lo que se manda.
      body: new ReadableStream({ start: (c) => c.close() }),
      text: async () => "",
    } as unknown as Response
  })
  vi.stubGlobal("fetch", impl)
  return visto
}

async function consumir(gen: AsyncGenerator<unknown, void, void>) {
  for await (const _ of gen) {
    /* se agota el generador para que el fetch llegue a ocurrir */
  }
}

const MENSAJES = [
  { id: "local-1", role: "user" as const, parts: [{ type: "text", text: "hola" }] },
]

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("streamChat — el cuerpo de la petición", () => {
  it("manda planningContext cuando se le da", async () => {
    const visto = fetchDeMentira()
    await consumir(
      streamChat({
        conversationId: "c1",
        messages: MENSAJES,
        planningContext: {
          surface: "planning",
          athleteId: "a1",
          athleteName: "Miguel",
          periodizationId: "p1",
        },
      }),
    )

    expect(visto.body).not.toBeNull()
    const ctx = visto.body!.planningContext as Record<string, unknown>
    expect(ctx, "sin esto la ruta no resuelve metodología ni desvía a natación").toBeTruthy()
    expect(ctx.athleteId).toBe("a1")
    expect(ctx.periodizationId).toBe("p1")
    expect(ctx.surface).toBe("planning")
  })

  it("sin contexto el cuerpo queda IGUAL que antes (sin la clave)", async () => {
    const visto = fetchDeMentira()
    await consumir(streamChat({ conversationId: "c1", messages: MENSAJES }))

    // `undefined` no viaja en JSON: quien no mande contexto manda lo de siempre.
    expect(Object.keys(visto.body!).sort()).toEqual(["conversationId", "messages"])
  })
})
