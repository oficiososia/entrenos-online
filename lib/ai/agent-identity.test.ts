import { describe, it, expect } from "vitest"

import {
  AGENT_ACCENTS,
  AGENT_IDS,
  AGENT_META,
  accentIndexFor,
  agentInitials,
  allAgentIdentities,
  isAgentId,
  resolveAgentIdentity,
} from "@/lib/ai/agent-identity"

/**
 * El candado de la IDENTIDAD del agente en el chat.
 *
 * El bug que estos tests impiden que vuelva: el hilo pintaba todos los
 * mensajes con el mismo icono gris y con el `agent_name` congelado en la fila
 * de `ai_messages`. Es decir, (a) no se distinguía quién respondía y (b) al
 * renombrar un agente los mensajes viejos seguían diciendo el nombre antiguo
 * para siempre.
 */

describe("registro — todo agente puede presentarse", () => {
  it("cada agente trae nombre corto, tagline y ranura de color válida", () => {
    for (const id of AGENT_IDS) {
      const meta = AGENT_META[id]
      expect(meta.shortName.trim().length).toBeGreaterThan(0)
      expect(meta.tagline.trim().length).toBeGreaterThan(0)
      if (meta.accentIndex !== undefined) {
        expect(meta.accentIndex).toBeGreaterThanOrEqual(0)
        expect(meta.accentIndex).toBeLessThan(AGENT_ACCENTS.length)
      }
    }
  })

  it("dos agentes no comparten color: el color es la señal de un vistazo", () => {
    const slots = allAgentIdentities().map((a) => a.accent.tint)
    expect(new Set(slots).size).toBe(slots.length)
  })

  it("todo agente del registro resuelve a una identidad con icono", () => {
    for (const agent of allAgentIdentities()) {
      expect(agent.known).toBe(true)
      expect(agent.icon).not.toBeNull()
      expect(agent.initials.length).toBeGreaterThan(0)
    }
  })
})

describe("resolveAgentIdentity — el registro manda sobre el nombre persistido", () => {
  it("un agente conocido usa el nombre del REGISTRO, no el guardado en la fila", () => {
    // Mensaje escrito antes del renombre: la fila dice "Agente Natación".
    const identity = resolveAgentIdentity("natacion", "Agente Natación")
    expect(identity?.name).toBe("Swim Pro")
    expect(identity?.known).toBe(true)
  })

  it("un id desconocido cae al nombre persistido y sigue teniendo color", () => {
    const identity = resolveAgentIdentity("ciclismo_v0", "Agente Ciclismo")
    expect(identity?.known).toBe(false)
    expect(identity?.name).toBe("Agente Ciclismo")
    expect(identity?.initials).toBe("C")
    expect(AGENT_ACCENTS).toContain(identity?.accent)
  })

  it("sin id pero con nombre, se firma con el nombre", () => {
    const identity = resolveAgentIdentity(null, "Agente Viejo")
    expect(identity?.known).toBe(false)
    expect(identity?.shortName).toBe("Agente Viejo")
  })

  it("sin id y sin nombre no hay firma (mensajes previos a la migración)", () => {
    expect(resolveAgentIdentity(null, null)).toBeNull()
    expect(resolveAgentIdentity("", "")).toBeNull()
    expect(resolveAgentIdentity(undefined)).toBeNull()
  })
})

describe("accentIndexFor — color estable para cualquier id", () => {
  it("es determinista: el mismo id da siempre la misma ranura", () => {
    expect(accentIndexFor("ciclismo")).toBe(accentIndexFor("ciclismo"))
    expect(accentIndexFor("un-agente-nuevo")).toBe(accentIndexFor("un-agente-nuevo"))
  })

  it("siempre cae dentro de la paleta (incluso con hash negativo)", () => {
    const ids = ["a", "zzzzzzzzzzzzzzzz", "natacion", "", "ñ", "agente-2027", "🏊"]
    for (const id of ids) {
      const i = accentIndexFor(id)
      expect(Number.isInteger(i)).toBe(true)
      expect(i).toBeGreaterThanOrEqual(0)
      expect(i).toBeLessThan(AGENT_ACCENTS.length)
    }
  })
})

describe("agentInitials", () => {
  it("salta las palabras vacías ('Agente Natación' → 'N')", () => {
    expect(agentInitials("Agente Natación")).toBe("N")
    expect(agentInitials("Agente de Planificación")).toBe("P")
  })

  it("coge hasta dos iniciales", () => {
    expect(agentInitials("Swim Pro")).toBe("SP")
  })

  it("nunca devuelve vacío", () => {
    expect(agentInitials("").length).toBeGreaterThan(0)
    expect(agentInitials("   ").length).toBeGreaterThan(0)
    // Solo palabras vacías: cae al nombre crudo en vez de quedarse en blanco.
    expect(agentInitials("Agente")).toBe("A")
  })
})

describe("isAgentId — filtro de lo que llega del cliente", () => {
  it("acepta los del registro y rechaza el resto", () => {
    expect(isAgentId("natacion")).toBe(true)
    expect(isAgentId("biblioteca")).toBe(true)
    expect(isAgentId("planificacion")).toBe(true)
    expect(isAgentId("__proto__")).toBe(false)
    expect(isAgentId("otro")).toBe(false)
    expect(isAgentId(null)).toBe(false)
    expect(isAgentId(42)).toBe(false)
  })
})
