// @vitest-environment jsdom

/**
 * Tests de `CoachAthleteThread` — el hilo compartido coach/atleta.
 *
 * Lo que se protege:
 *  1. La MISMA lista se lee al revés desde cada lado: la burbuja propia se
 *     etiqueta "Tú" y la ajena con el papel del otro. Es lo que permite reusar
 *     el componente en el sheet del coach y en la card de `/perfil` sin
 *     duplicarlo.
 *  2. El compositor no deja enviar vacío ni solo-espacios (mismo criterio que
 *     el CHECK de la BD), y NO borra el borrador si el envío falla.
 *  3. El estado vacío dice "todavía no hay mensajes" — no se confunde con el
 *     caso "feature no desplegada", que ni siquiera monta el componente.
 */

import * as React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

import { CoachAthleteThread } from "./coach-athlete-thread";
import type { CoachAthleteMessage } from "@/lib/messages/types";

function msg(over: Partial<CoachAthleteMessage> = {}): CoachAthleteMessage {
  return {
    id: "m1",
    athlete_id: "athlete-1",
    assignment_id: "asg-1",
    sender_user_id: "u1",
    sender_role: "athlete",
    body: "el 3x800 se me hizo eterno",
    created_at: "2026-08-01T19:02:00.000Z",
    read_at: null,
    broadcast_id: null,
    attachment_path: null,
    attachment_kind: null,
    attachment_mime: null,
    attachment_bytes: null,
    attachment_duration_s: null,
    ...over,
  };
}

const THREAD: CoachAthleteMessage[] = [
  msg({ id: "m1", sender_role: "athlete", body: "el 3x800 se me hizo eterno" }),
  msg({
    id: "m2",
    sender_role: "coach",
    body: "Normal, venías de la tirada larga.",
    created_at: "2026-08-02T08:15:00.000Z",
  }),
];

describe("CoachAthleteThread", () => {
  it("desde el COACH: lo suyo es 'Tú' y lo del atleta 'El atleta'", () => {
    render(
      <CoachAthleteThread
        messages={THREAD}
        viewerRole="coach"
        onSubmit={async () => null}
      />,
    );
    expect(screen.getByText(/^Tú/)).toBeTruthy();
    expect(screen.getByText(/El atleta/)).toBeTruthy();
    expect(screen.getByText("el 3x800 se me hizo eterno")).toBeTruthy();
  });

  it("desde el ATLETA: el MISMO hilo se etiqueta al revés", () => {
    render(
      <CoachAthleteThread
        messages={THREAD}
        viewerRole="athlete"
        onSubmit={async () => null}
      />,
    );
    expect(screen.getByText(/Tu entrenador/)).toBeTruthy();
    expect(screen.getByText(/^Tú/)).toBeTruthy();
  });

  it("ordena cronológicamente aunque lleguen desordenados", () => {
    render(
      <CoachAthleteThread
        messages={[THREAD[1], THREAD[0]]}
        viewerRole="coach"
        onSubmit={async () => null}
      />,
    );
    const items = screen.getAllByRole("listitem");
    expect(items[0].textContent).toContain("el 3x800 se me hizo eterno");
    expect(items[1].textContent).toContain("Normal, venías de la tirada larga.");
  });

  it("hilo vacío: mensaje explícito y botón deshabilitado", () => {
    render(
      <CoachAthleteThread
        messages={[]}
        viewerRole="coach"
        onSubmit={async () => null}
        emptyLabel="Todavía no habéis hablado sobre esta sesión."
      />,
    );
    expect(
      screen.getByText("Todavía no habéis hablado sobre esta sesión."),
    ).toBeTruthy();
    const send = screen.getByRole("button", { name: /Enviar/ }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
  });

  it("no deja enviar solo-espacios (mismo criterio que el CHECK de la BD)", () => {
    const onSubmit = vi.fn(async () => null);
    render(
      <CoachAthleteThread messages={[]} viewerRole="coach" onSubmit={onSubmit} />,
    );
    fireEvent.change(screen.getByLabelText("Escribir mensaje"), {
      target: { value: "    " },
    });
    const send = screen.getByRole("button", { name: /Enviar/ }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("envía el borrador y lo limpia cuando va bien", async () => {
    const onSubmit = vi.fn(async () => null);
    render(
      <CoachAthleteThread messages={[]} viewerRole="coach" onSubmit={onSubmit} />,
    );
    const textarea = screen.getByLabelText("Escribir mensaje") as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: "Mañana Z1 corto." } });
    fireEvent.click(screen.getByRole("button", { name: /Enviar/ }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith("Mañana Z1 corto."));
    await waitFor(() => expect(textarea.value).toBe(""));
  });

  it("si el envío falla: muestra el error y CONSERVA lo escrito", async () => {
    const onSubmit = vi.fn(async () => "No hemos podido enviar el mensaje.");
    render(
      <CoachAthleteThread messages={[]} viewerRole="coach" onSubmit={onSubmit} />,
    );
    const textarea = screen.getByLabelText("Escribir mensaje") as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: "Mañana Z1 corto." } });
    fireEvent.click(screen.getByRole("button", { name: /Enviar/ }));

    await waitFor(() =>
      expect(screen.getByText("No hemos podido enviar el mensaje.")).toBeTruthy(),
    );
    expect(textarea.value).toBe("Mañana Z1 corto.");
  });

  it("mientras carga el hilo lo dice, en vez de fingir que está vacío", () => {
    render(
      <CoachAthleteThread
        messages={[]}
        viewerRole="coach"
        onSubmit={async () => null}
        loading
      />,
    );
    expect(screen.getByText("Cargando conversación…")).toBeTruthy();
    expect(screen.queryByRole("listitem")).toBeNull();
  });
});
