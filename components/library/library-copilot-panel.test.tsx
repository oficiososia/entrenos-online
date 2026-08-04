/**
 * El gesto "Hablar de este entreno" visto desde el copiloto: `?about=<id>` →
 * contexto resuelto en servidor → chip a la vista → contexto enviado al agente.
 *
 * Se prueba aquí (RTL) porque el panel del copiloto no se puede pinchar en el
 * navegador de este entorno, y porque lo que importa NO es el pixel sino que lo
 * que enseña el chip sea exactamente lo que viaja en `libraryContext.about`.
 */
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";

import { LibraryCopilotPanel } from "./library-copilot-panel";
import type { LibraryAboutWorkout } from "@/lib/ai/library-context";

/* -------------------------------- Mocks ---------------------------------- */

const h = vi.hoisted(() => ({
  sendSpy: vi.fn(),
  replaceSpy: vi.fn(),
  pushSpy: vi.fn(),
  getWorkoutAbout: vi.fn(),
  searchParams: new URLSearchParams(),
  /** Última función `getExtraBody` que el panel pasó al ChatThread. */
  getExtraBody: null as null | (() => Record<string, unknown>),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => h.searchParams,
  usePathname: () => "/library",
  useRouter: () => ({ replace: h.replaceSpy, push: h.pushSpy, refresh: vi.fn() }),
}));

vi.mock("@/app/(app)/library/copilot-about-actions", () => ({
  getWorkoutAbout: h.getWorkoutAbout,
}));

vi.mock("@/app/(app)/library/copilot-suggestions-actions", () => ({
  getCatalogSuggestions: vi.fn(async () => []),
}));

vi.mock("@/components/chat/chat-thread", () => ({
  ChatThread: (props: {
    getExtraBody?: () => Record<string, unknown>;
    onApiReady?: (api: { send: (t: string) => void }) => void;
  }) => {
    h.getExtraBody = props.getExtraBody ?? null;
    props.onApiReady?.({ send: h.sendSpy });
    return <div data-testid="chat-thread" />;
  },
}));

/* ------------------------------- Fixtures -------------------------------- */

/** Lo que devuelve `getWorkoutAbout` para un peldaño real de natación. */
const ABOUT: LibraryAboutWorkout = {
  workoutId: 987,
  blockId: 144,
  discipline: "natacion",
  zone: "Z4",
  objectiveCode: "umbral",
  objectiveName: "Umbral",
  level: 8,
  rung: 3,
  rungCount: 10,
  text: "4x400 Z4 r=1'",
  hardness: 0.6234,
  density: 0.5,
  continuity: 0.71,
};

function renderPanel() {
  return render(
    <LibraryCopilotPanel
      conversationId="conv-1"
      initialMessages={[]}
      threads={[]}
      activeId="conv-1"
      switching={false}
      onSelectThread={vi.fn()}
      onNewThread={vi.fn()}
      onThreadsChanged={vi.fn()}
      onCollapse={vi.fn()}
    />,
  );
}

/** El contexto que el panel enviaría a /api/chat en este instante. */
function currentContext(): Record<string, unknown> {
  const body = h.getExtraBody?.() ?? {};
  return (body.libraryContext ?? {}) as Record<string, unknown>;
}

beforeEach(() => {
  h.sendSpy.mockClear();
  h.replaceSpy.mockClear();
  h.getWorkoutAbout.mockReset();
  h.getWorkoutAbout.mockResolvedValue(ABOUT);
  h.searchParams = new URLSearchParams("type=block&disc=natacion");
  h.getExtraBody = null;
});
afterEach(cleanup);

describe("LibraryCopilotPanel — entreno en conversación (?about)", () => {
  it("sin ?about no hay chip ni contexto de entreno", async () => {
    renderPanel();
    await screen.findByTestId("chat-thread");

    expect(screen.queryByTestId("about-chip")).toBeNull();
    expect(currentContext().about).toBeUndefined();
    expect(h.getWorkoutAbout).not.toHaveBeenCalled();
  });

  it("con ?about resuelve el entreno y enseña coordenada, dureza y texto", async () => {
    h.searchParams = new URLSearchParams("type=block&disc=natacion&about=987");
    renderPanel();

    const chip = await screen.findByTestId("about-chip");
    expect(h.getWorkoutAbout).toHaveBeenCalledWith(987);
    expect(chip.textContent).toContain("Hablando de este entreno");
    // Coordenada completa + peldaño dentro de la escalera.
    expect(chip.textContent).toContain("Z4 · Umbral · N8 · peldaño 3/10");
    // La dureza medida, no recalculada.
    expect(chip.textContent).toContain("dureza 0.62");
    // El texto del entreno, para reconocerlo sin abrir nada.
    expect(chip.textContent).toContain("4x400 Z4 r=1'");
  });

  it("manda el entreno completo al agente en el contexto del turno", async () => {
    h.searchParams = new URLSearchParams("type=block&disc=natacion&about=987");
    renderPanel();
    await screen.findByTestId("about-chip");

    const ctx = currentContext();
    expect(ctx.view).toBe("block");
    expect(ctx.discipline).toBe("natacion");
    expect(ctx.about).toEqual(ABOUT);
  });

  it("ofrece atajos que hablan del entreno sin que el coach escriba el id", async () => {
    h.searchParams = new URLSearchParams("type=block&disc=natacion&about=987");
    renderPanel();
    await screen.findByTestId("about-chip");

    fireEvent.click(screen.getByRole("button", { name: "Variación más suave" }));
    expect(h.sendSpy).toHaveBeenCalledWith(
      "Hazme una variación más suave de este entreno.",
    );
  });

  it("cerrar el chip quita `about` de la URL y conserva el resto", async () => {
    h.searchParams = new URLSearchParams("type=block&disc=natacion&about=987");
    renderPanel();
    await screen.findByTestId("about-chip");

    fireEvent.click(
      screen.getByRole("button", { name: "Dejar de hablar de este entreno" }),
    );
    expect(h.replaceSpy).toHaveBeenCalledTimes(1);
    const url = h.replaceSpy.mock.calls[0][0] as string;
    expect(url).not.toContain("about=");
    expect(url).toContain("type=block");
    expect(url).toContain("disc=natacion");
  });

  it("si el entreno no se puede resolver no enseña chip ni ensucia el contexto", async () => {
    h.getWorkoutAbout.mockResolvedValue(null);
    h.searchParams = new URLSearchParams("type=block&disc=natacion&about=987");
    renderPanel();

    await waitFor(() => expect(h.getWorkoutAbout).toHaveBeenCalled());
    await waitFor(() => expect(currentContext().about).toBeUndefined());
    expect(screen.queryByTestId("about-chip")).toBeNull();
  });

  it("ignora un ?about que no es un id (no llama al servidor)", async () => {
    h.searchParams = new URLSearchParams("type=block&disc=natacion&about=abc");
    renderPanel();
    await screen.findByTestId("chat-thread");

    expect(h.getWorkoutAbout).not.toHaveBeenCalled();
    expect(screen.queryByTestId("about-chip")).toBeNull();
  });

  it("no rompe el flujo improve: su banner sigue apareciendo", async () => {
    h.searchParams = new URLSearchParams("type=block&disc=natacion&improve=4321");
    renderPanel();
    await screen.findByTestId("chat-thread");

    expect(screen.getByText("Mejorar esta pieza")).toBeDefined();
    expect(currentContext().improveWorkoutId).toBe(4321);
    expect(screen.queryByTestId("about-chip")).toBeNull();
  });
});
