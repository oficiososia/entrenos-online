// @vitest-environment jsdom

/**
 * Regresión de la ATRIBUCIÓN en el hilo del copiloto.
 *
 * El bug que arregla: el entrenador no sabía qué agente le respondía. La firma
 * SÍ se persistía (`ai_messages.agent_id` / `agent_name`, migración
 * 20260626190000) pero en pantalla todos los mensajes salían con el mismo icono
 * gris y el nombre en el token de texto más débil de la app.
 *
 * Lo que se blinda aquí:
 *  1. Cada respuesta lleva la firma del agente que la escribió.
 *  2. El nombre sale del REGISTRO por `agent_id`, no del `agent_name` congelado
 *     en la fila: renombrar un agente no puede dejar mintiendo al historial.
 *  3. Un `agent_id` desconocido (agente retirado) sigue firmando con el nombre
 *     guardado, en vez de desaparecer.
 *  4. Un mensaje sin agente (anterior a la migración) no inventa ninguno.
 *  5. Mientras genera, la burbuja dice QUIÉN está pensando.
 */

import * as React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

import { ChatMessage, type UiMessage } from "@/components/chat/chat-message";

function assistant(
  agent: UiMessage["agent"],
  text = "Aquí tienes la serie.",
): UiMessage {
  return {
    id: "m1",
    role: "assistant",
    parts: text ? [{ type: "text", text, state: "done" }] : [],
    agent,
  };
}

describe("ChatMessage — quién firma la respuesta", () => {
  it("firma con el nombre del REGISTRO, no con el guardado en la fila", () => {
    // Fila escrita antes del renombre a "Swim Pro".
    render(<ChatMessage message={assistant({ id: "natacion", name: "Agente Natación" })} />);
    expect(screen.getAllByText("Swim Pro").length).toBeGreaterThan(0);
    expect(screen.queryByText("Agente Natación")).toBeNull();
  });

  it("cada agente firma con su propio nombre", () => {
    const { unmount } = render(
      <ChatMessage message={assistant({ id: "biblioteca", name: "x" })} />,
    );
    expect(screen.getAllByText("Biblioteca").length).toBeGreaterThan(0);
    unmount();

    render(<ChatMessage message={assistant({ id: "planificacion", name: "x" })} />);
    expect(screen.getAllByText("Planificación").length).toBeGreaterThan(0);
  });

  it("un agente retirado sigue firmando con el nombre persistido", () => {
    render(<ChatMessage message={assistant({ id: "ciclismo_v0", name: "Agente Ciclismo" })} />);
    expect(screen.getAllByText("Agente Ciclismo").length).toBeGreaterThan(0);
  });

  it("sin agente no se inventa firma (mensajes previos a la migración)", () => {
    render(<ChatMessage message={assistant(null)} />);
    expect(screen.queryByText("Swim Pro")).toBeNull();
    expect(screen.queryByText("Biblioteca")).toBeNull();
  });

  it("el mensaje del coach no lleva firma de agente", () => {
    render(
      <ChatMessage
        message={{
          id: "u1",
          role: "user",
          parts: [{ type: "text", text: "hazme un Z4", state: "done" }],
        }}
      />,
    );
    expect(screen.queryByText("Swim Pro")).toBeNull();
  });

  it("`showAgentHeader=false` calla el nombre pero mantiene el avatar", () => {
    render(
      <ChatMessage
        message={assistant({ id: "natacion", name: "Swim Pro" })}
        showAgentHeader={false}
      />,
    );
    // El avatar conserva el nombre accesible aunque la firma visible se calle.
    expect(screen.getAllByText("Swim Pro").length).toBe(1);
  });
});

describe("ChatMessage — estado de generación con nombre", () => {
  it("mientras piensa dice QUIÉN piensa", () => {
    render(<ChatMessage message={assistant({ id: "natacion", name: "Swim Pro" }, "")} thinking />);
    expect(screen.getByTestId("agent-thinking").textContent).toContain(
      "Swim Pro está pensando…",
    );
  });

  it("con texto ya escrito no repite el bloque de 'pensando'", () => {
    render(
      <ChatMessage
        message={assistant({ id: "natacion", name: "Swim Pro" }, "Ya voy…")}
        thinking
      />,
    );
    expect(screen.queryByTestId("agent-thinking")).toBeNull();
    // …pero la firma sí anuncia que sigue escribiendo.
    expect(screen.getByText("escribiendo…")).toBeTruthy();
  });
});
