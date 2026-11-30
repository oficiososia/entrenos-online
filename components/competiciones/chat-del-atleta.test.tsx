// @vitest-environment jsdom

/**
 * La pestaña «Chat» del expediente (decisión P-2): el hilo en tabla, la IA
 * marcada para las personas («IA») y para las máquinas (`data-ai-generated`),
 * la pregunta de salud sin texto y los estados sin activar / sin mensajes.
 */
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ChatDelAtleta } from "./chat-del-atleta";

describe("ChatDelAtleta", () => {
  it("pinta el hilo: atleta, IA (marcada) y reglas; la de salud, sin texto", () => {
    const { container } = render(
      <ChatDelAtleta
        lectura={{
          ok: true,
          mensajes: [
            { id: "p1", autor: "atleta", texto: "¿Consigna?", deSalud: false, at: "2026-11-30T10:00:00Z", citas: [] },
            { id: "r1", autor: "ia", texto: "La consigna cierra a las 07:45.", deSalud: false, at: "2026-11-30T10:00:01Z", citas: ["Regla H1 del informe · evidencia muy baja"] },
            { id: "p2", autor: "atleta", texto: "[pregunta de salud]", deSalud: true, at: "2026-12-01T10:00:00Z", citas: [] },
            { id: "r2", autor: "reglas", texto: "Respuesta automática, sin IA: …", deSalud: false, at: "2026-12-01T10:00:01Z", citas: [] },
          ],
        }}
      />,
    );
    expect(screen.getByRole("heading", { name: "Chat" })).toBeTruthy();
    expect(screen.getAllByRole("row")).toHaveLength(5);
    const ia = container.querySelectorAll('[data-ai-generated="true"]');
    expect(ia).toHaveLength(1);
    expect(ia[0]!.textContent).toContain("La consigna cierra a las 07:45.");
    expect(screen.getByText("Pregunta de salud (sin texto)")).toBeTruthy();
    expect(container.textContent).not.toContain("[pregunta de salud]");
    // Él sí ve la regla y su grado (al atleta, Nexo le dice «Tu informe»).
    expect(container.textContent).toContain("Regla H1 del informe · evidencia muy baja");
  });

  it("sin mensajes, sin activar o con fallo: lo dice", () => {
    const { rerender } = render(<ChatDelAtleta lectura={{ ok: true, mensajes: [] }} />);
    expect(screen.getByText("Sin mensajes desde que aceptó la política nueva.")).toBeTruthy();
    rerender(<ChatDelAtleta lectura={{ ok: false, sinActivar: true }} />);
    expect(screen.getByRole("status").textContent).toBe("Falta activar el chat en la base.");
    rerender(<ChatDelAtleta lectura={{ ok: false, sinActivar: false }} />);
    expect(screen.getByRole("status").textContent).toBe("No se pudo leer el chat.");
  });
});
