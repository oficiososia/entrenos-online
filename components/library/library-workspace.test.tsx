/**
 * El contenedor del copiloto de la biblioteca tras el rediseño: en desktop el
 * panel abre ANCLADO como columna lateral derecha (nunca un popup flotante que
 * tape la celda de la que se habla — encargo del coach, auditoría P1-H/P1-I),
 * con el FAB como conmutador, Escape para cerrar y el abierto persistido; en
 * móvil sigue siendo la Sheet deslizante de siempre.
 *
 * Se prueba con RTL porque el panel no siempre se puede pinchar en el navegador
 * de este entorno; lo que importa es el CONTRATO del contenedor (anclado, no
 * flotante), no el pixel.
 */
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";

import { LibraryWorkspace } from "./library-workspace";

/* -------------------------------- Mocks ---------------------------------- */

const h = vi.hoisted(() => ({
  searchParams: new URLSearchParams(),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => h.searchParams,
}));

vi.mock("@/app/(app)/library/copilot-thread-actions", () => ({
  createLibraryThreadAction: vi.fn(async () => ({ ok: false, error: "no-op" })),
  loadLibraryThreadAction: vi.fn(async () => ({ ok: false, error: "no-op" })),
  listLibraryThreadsAction: vi.fn(async () => ({ ok: true, threads: [] })),
}));

// El panel real ya tiene su propia suite; aquí solo importa el contenedor.
vi.mock("@/components/library/library-copilot-panel", () => ({
  LibraryCopilotPanel: (props: { onCollapse: () => void }) => (
    <div data-testid="copilot-panel">
      <button
        type="button"
        data-testid="panel-collapse"
        onClick={props.onCollapse}
      >
        ocultar
      </button>
    </div>
  ),
}));

/** Stub de matchMedia (jsdom no lo trae): `matches` fija la rama lg. */
function stubMatchMedia(matches: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

const OPEN_KEY = "library-copilot-popup-open-v1";
const OBSOLETE_POS_KEY = "library-copilot-popup-pos-v1";

function workspace() {
  return (
    <LibraryWorkspace
      conversationId="conv-1"
      initialMessages={[]}
      threads={[]}
    >
      <div data-testid="grid">rejilla</div>
    </LibraryWorkspace>
  );
}

/** La columna anclada (o null si no está en el DOM, p. ej. en móvil). */
function aside(): HTMLElement | null {
  return document.getElementById("library-copilot-aside");
}

beforeEach(() => {
  localStorage.clear();
  h.searchParams = new URLSearchParams("type=block&disc=natacion");
  stubMatchMedia(true); // desktop por defecto; los tests de móvil lo cambian
});
afterEach(cleanup);

/* ------------------------------- Desktop ---------------------------------- */

describe("LibraryWorkspace — panel anclado en desktop", () => {
  it("el FAB abre el copiloto como COLUMNA anclada, no como popup flotante", () => {
    render(workspace());

    // Cerrado de inicio: la columna existe pero oculta (conserva el chat al
    // conmutar), y el FAB lo declara.
    const fab = screen.getByRole("button", {
      name: "Abrir copiloto de la biblioteca",
    });
    expect(fab.getAttribute("aria-expanded")).toBe("false");
    expect(aside()?.hidden).toBe(true);

    fireEvent.click(fab);

    // Abierto: columna visible con el panel dentro…
    const panel = aside();
    expect(panel?.hidden).toBe(false);
    expect(within(panel as HTMLElement).getByTestId("copilot-panel")).toBeDefined();
    expect(fab.getAttribute("aria-expanded")).toBe("true");

    // …y NADA de popup: sin role=dialog, sin posición inline (left/top del
    // arrastre), sin fixed. La rejilla sigue montada al lado.
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(panel?.getAttribute("style")).toBeNull();
    expect(panel?.className).not.toContain("fixed");
    expect(screen.getByTestId("grid")).toBeDefined();
  });

  it("el FAB conmuta, Escape cierra y el botón de ocultar del panel también", () => {
    render(workspace());
    const fab = screen.getByRole("button", {
      name: "Abrir copiloto de la biblioteca",
    });

    // Abrir y cerrar con el FAB.
    fireEvent.click(fab);
    expect(aside()?.hidden).toBe(false);
    fireEvent.click(fab);
    expect(aside()?.hidden).toBe(true);

    // Abrir y cerrar con Escape.
    fireEvent.click(fab);
    expect(aside()?.hidden).toBe(false);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(aside()?.hidden).toBe(true);

    // Abrir y cerrar desde el propio panel (onCollapse).
    fireEvent.click(fab);
    fireEvent.click(screen.getByTestId("panel-collapse"));
    expect(aside()?.hidden).toBe(true);
  });

  it("el abierto persiste en la clave de siempre; la clave de posición obsoleta no rompe", () => {
    localStorage.setItem(OPEN_KEY, "true");
    // Restos de la era popup (incluso corruptos) se ignoran sin fallar.
    localStorage.setItem(OBSOLETE_POS_KEY, "{json roto");

    render(workspace());
    expect(aside()?.hidden).toBe(false);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(aside()?.hidden).toBe(true);
    expect(localStorage.getItem(OPEN_KEY)).toBe("false");
    // La posición ni se lee ni se reescribe.
    expect(localStorage.getItem(OBSOLETE_POS_KEY)).toBe("{json roto");
  });

  it("?about= abre el panel anclado; la MISMA señal no lo re-fuerza, una nueva sí", () => {
    h.searchParams = new URLSearchParams("type=block&disc=natacion&about=987");
    const { rerender } = render(workspace());
    expect(aside()?.hidden).toBe(false);

    // El coach lo cierra: la señal ya vista no lo vuelve a abrir.
    fireEvent.keyDown(window, { key: "Escape" });
    rerender(workspace());
    expect(aside()?.hidden).toBe(true);

    // Señal NUEVA (otro gesto: ?improve) → vuelve a abrir.
    h.searchParams = new URLSearchParams("type=block&disc=natacion&improve=55");
    rerender(workspace());
    expect(aside()?.hidden).toBe(false);
  });
});

/* -------------------------------- Móvil ----------------------------------- */

describe("LibraryWorkspace — móvil (< lg) conserva la Sheet", () => {
  it("no hay columna anclada: el FAB abre la hoja deslizante con el panel", async () => {
    stubMatchMedia(false);
    render(workspace());

    // Rama móvil: FAB propio y ninguna columna anclada.
    const fab = screen.getByRole("button", { name: "Abrir copiloto" });
    expect(aside()).toBeNull();

    fireEvent.click(fab);

    // La hoja (dialog de Base UI) trae el panel.
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByTestId("copilot-panel")).toBeDefined();
  });

  it("el onCollapse del panel cierra la hoja", async () => {
    stubMatchMedia(false);
    render(workspace());
    fireEvent.click(screen.getByRole("button", { name: "Abrir copiloto" }));
    await screen.findByRole("dialog");

    fireEvent.click(screen.getByTestId("panel-collapse"));
    expect(screen.queryByTestId("copilot-panel")).toBeNull();
  });
});
