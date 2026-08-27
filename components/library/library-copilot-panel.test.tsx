/**
 * El gesto "Hablar de este entreno" visto desde el copiloto: `?about=<id>` →
 * contexto resuelto en servidor → chip a la vista → contexto enviado al agente.
 *
 * Se prueba aquí (RTL) porque el panel del copiloto no se puede pinchar en el
 * navegador de este entorno, y porque lo que importa NO es el pixel sino que lo
 * que enseña el chip sea exactamente lo que viaja en `libraryContext.about`.
 */
import type * as React from "react";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import {
  render,
  screen,
  cleanup,
  fireEvent,
  waitFor,
  act,
} from "@testing-library/react";

import { LibraryCopilotPanel } from "./library-copilot-panel";
import type { ChatStoredMessage } from "@/components/chat/types";
import type {
  LibraryAboutWorkout,
  LibraryGridContext,
} from "@/lib/ai/library-context";

/* -------------------------------- Mocks ---------------------------------- */

const h = vi.hoisted(() => ({
  sendSpy: vi.fn(),
  replaceSpy: vi.fn(),
  pushSpy: vi.fn(),
  getWorkoutAbout: vi.fn(),
  getGridContext: vi.fn(),
  getCatalogSuggestions: vi.fn(),
  searchParams: new URLSearchParams(),
  /** Ruta activa — controlable por test (default "/library"). */
  pathname: "/library",
  /** Última función `getExtraBody` que el panel pasó al ChatThread. */
  getExtraBody: null as null | (() => Record<string, unknown>),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => h.searchParams,
  usePathname: () => h.pathname,
  useRouter: () => ({ replace: h.replaceSpy, push: h.pushSpy, refresh: vi.fn() }),
}));

vi.mock("@/app/(app)/library/copilot-about-actions", () => ({
  getWorkoutAbout: h.getWorkoutAbout,
}));

vi.mock("@/app/(app)/library/copilot-grid-actions", () => ({
  getGridContext: h.getGridContext,
}));

vi.mock("@/app/(app)/library/copilot-suggestions-actions", () => ({
  getCatalogSuggestions: h.getCatalogSuggestions,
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

/**
 * SU REJILLA DE CARRERA, la del defecto del 2026-08-27: abrió el copiloto
 * dentro de carrera·Z7·desarrollo·N10 y le contestó Swim Pro.
 */
const GRID: LibraryGridContext = {
  blockId: 320,
  discipline: "carrera",
  zone: "Z7",
  objectiveCode: "desarrollo_activar",
  objectiveName: "Activar y recuperar",
  level: 10,
  name: "Activar y recuperar",
  unidad: "s",
  peldanos: 4,
  plazasLibres: 6,
  topeEspina: 10,
  columnas: [
    { col: 1, volumen: 630, dosis: "10'30\"", esBase: true },
    { col: 2, volumen: 720, dosis: "12'" },
    { col: 3, volumen: 780, dosis: "13'" },
  ],
  filas: [{ fila: 1, continuidad: 0.5, descansoRelativo: 0.25, reparto: "uniforme" }],
  casillas: [{ fila: 1, col: 1, notacion: "2x5'15\"Z7", volumen: 630, suya: true, peldano: 1 }],
  huecos: [],
};

/** Un mensaje persistido cualquiera: convierte el hilo en "con conversación". */
const STORED_USER_MESSAGE: ChatStoredMessage = {
  id: "m1",
  role: "user",
  content: "Dame un entreno de umbral",
  tool_calls: null,
  created_at: "2026-08-05T09:00:00Z",
};

function renderPanel(
  overrides: Partial<React.ComponentProps<typeof LibraryCopilotPanel>> = {},
) {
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
      {...overrides}
    />,
  );
}

/**
 * El contexto que el panel enviaría a /api/chat en este instante. En `act`:
 * getExtraBody marca además "este hilo ya tiene conversación" (colapsa chips),
 * igual que haría un envío real.
 */
function currentContext(): Record<string, unknown> {
  let body: Record<string, unknown> = {};
  act(() => {
    body = h.getExtraBody?.() ?? {};
  });
  return (body.libraryContext ?? {}) as Record<string, unknown>;
}

beforeEach(() => {
  h.sendSpy.mockClear();
  h.replaceSpy.mockClear();
  h.getWorkoutAbout.mockReset();
  h.getWorkoutAbout.mockResolvedValue(ABOUT);
  h.getGridContext.mockReset();
  h.getGridContext.mockResolvedValue(GRID);
  h.getCatalogSuggestions.mockReset();
  h.getCatalogSuggestions.mockResolvedValue([]);
  h.searchParams = new URLSearchParams("type=block&disc=natacion");
  h.pathname = "/library";
  h.getExtraBody = null;
});
afterEach(cleanup);

/* -------------------------------------------------------------------------- */
/* Disciplina resuelta desde el SEGMENTO de ruta (bug: caía a "natacion")     */
/* -------------------------------------------------------------------------- */

describe("LibraryCopilotPanel — disciplina en /library/celda/[disc]/...", () => {
  it("sin ?disc en la URL, resuelve la disciplina del segmento de ruta (ciclismo, no natacion)", async () => {
    h.pathname = "/library/celda/ciclismo/Z4/desarrollo_habilidad";
    h.searchParams = new URLSearchParams(); // sin ?disc= — el bug real
    renderPanel();
    await screen.findByTestId("chat-thread");

    expect(currentContext().discipline).toBe("ciclismo");
  });

  it("misma celda pero carrera: también resuelve del segmento, no del default", async () => {
    h.pathname = "/library/celda/carrera/Z2/aerobico_basico";
    h.searchParams = new URLSearchParams();
    renderPanel();
    await screen.findByTestId("chat-thread");

    expect(currentContext().discipline).toBe("carrera");
  });

  it("si además hay un ?disc= distinto en la URL, el segmento de ruta gana (es la fuente robusta)", async () => {
    h.pathname = "/library/celda/ciclismo/Z4/desarrollo_habilidad";
    h.searchParams = new URLSearchParams("disc=natacion");
    renderPanel();
    await screen.findByTestId("chat-thread");

    expect(currentContext().discipline).toBe("ciclismo");
  });

  it("fuera de /library/celda/... sigue leyendo el query string como siempre (compatibilidad)", async () => {
    h.pathname = "/library";
    h.searchParams = new URLSearchParams("type=block&disc=ciclismo");
    renderPanel();
    await screen.findByTestId("chat-thread");

    expect(currentContext().discipline).toBe("ciclismo");
  });
});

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

/* -------------------------------------------------------------------------- */
/* Colapso de acciones rápidas y sugerencias (auditoría P1-H)                 */
/* -------------------------------------------------------------------------- */

describe("LibraryCopilotPanel — colapso de sugerencias con conversación", () => {
  const SUGGESTION = {
    id: "s1",
    label: "Cubrir Z4 en natación",
    prompt: "Cubre el hueco de Z4 en natación.",
  };

  it("en hilo vacío enseña acciones rápidas y sugerencias enteras, sin toggle", async () => {
    h.getCatalogSuggestions.mockResolvedValue([SUGGESTION]);
    renderPanel();

    // Estado-vacío útil: todo desplegado.
    await screen.findByRole("button", { name: SUGGESTION.label });
    expect(
      screen.getByRole("button", { name: "Resumir lo que veo" }),
    ).toBeDefined();
    expect(
      screen.getByRole("button", { name: "Recomendar workouts" }),
    ).toBeDefined();
    expect(screen.queryByTestId("suggestions-toggle")).toBeNull();
  });

  it("con mensajes persistidos arranca colapsado a una fila y el toggle lo despliega/repliega", async () => {
    h.getCatalogSuggestions.mockResolvedValue([SUGGESTION]);
    renderPanel({ initialMessages: [STORED_USER_MESSAGE] });
    await screen.findByTestId("chat-thread");

    // Colapsado: ni acciones rápidas ni sugerencias, solo la fila del toggle.
    const toggle = screen.getByTestId("suggestions-toggle");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("button", { name: "Resumir lo que veo" })).toBeNull();
    expect(screen.queryByRole("button", { name: SUGGESTION.label })).toBeNull();

    // Desplegar: vuelve a verse todo.
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(
      screen.getByRole("button", { name: "Resumir lo que veo" }),
    ).toBeDefined();
    await screen.findByRole("button", { name: SUGGESTION.label });

    // Replegar.
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("button", { name: "Resumir lo que veo" })).toBeNull();
  });

  it("el primer envío del hilo (getExtraBody) colapsa los chips en vivo", async () => {
    renderPanel();
    await screen.findByTestId("chat-thread");
    expect(
      screen.getByRole("button", { name: "Resumir lo que veo" }),
    ).toBeDefined();

    // ChatThread evalúa getExtraBody al POSTear el turno: esa es la señal.
    act(() => {
      h.getExtraBody?.();
    });

    expect(screen.queryByRole("button", { name: "Resumir lo que veo" })).toBeNull();
    expect(
      screen.getByTestId("suggestions-toggle").getAttribute("aria-expanded"),
    ).toBe("false");
  });

  it("con conversación activa el chip ?about sigue visible y con sus atajos (el ancla no se colapsa)", async () => {
    h.searchParams = new URLSearchParams("type=block&disc=natacion&about=987");
    renderPanel({ initialMessages: [STORED_USER_MESSAGE] });

    const chip = await screen.findByTestId("about-chip");
    expect(chip.textContent).toContain("Z4 · Umbral · N8 · peldaño 3/10");
    expect(chip.textContent).toContain("4x400 Z4 r=1'");
    expect(
      screen.getByRole("button", { name: "Variación más suave" }),
    ).toBeDefined();
    // Mientras, las acciones genéricas sí están plegadas.
    expect(screen.queryByRole("button", { name: "Resumir lo que veo" })).toBeNull();
  });

  it("cambiar de hilo re-evalúa el colapso con los mensajes del hilo nuevo", async () => {
    const { rerender } = renderPanel({ initialMessages: [STORED_USER_MESSAGE] });
    await screen.findByTestId("chat-thread");
    expect(screen.queryByRole("button", { name: "Resumir lo que veo" })).toBeNull();

    // Hilo nuevo vacío → vuelve el estado-vacío desplegado.
    rerender(
      <LibraryCopilotPanel
        conversationId="conv-2"
        initialMessages={[]}
        threads={[]}
        activeId="conv-2"
        switching={false}
        onSelectThread={vi.fn()}
        onNewThread={vi.fn()}
        onThreadsChanged={vi.fn()}
        onCollapse={vi.fn()}
      />,
    );
    expect(
      await screen.findByRole("button", { name: "Resumir lo que veo" }),
    ).toBeDefined();
    expect(screen.queryByTestId("suggestions-toggle")).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* LA REJILLA — `/library/blocks/[blockId]` (el defecto del 2026-08-27)        */
/* -------------------------------------------------------------------------- */

/**
 * Su queja, literal: abrió el copiloto DENTRO de la rejilla de carrera·Z7·
 * desarrollo·N10 y le contestó Swim Pro preguntándole cuál era el bloque base
 * y si la piscina era de 25 o de 50 m.
 *
 * La causa era que esta ruta no tenía ningún match: el panel solo sabía leer la
 * coordenada del segmento de `/library/celda/…`, y la rejilla no vive ahí. Sin
 * coordenada, la disciplina caía a `natacion` y el enrutador hacía el resto.
 */
describe("LibraryCopilotPanel — rejilla en /library/blocks/[blockId]", () => {
  it("resuelve la disciplina de la REJILLA, no del defecto natacion", async () => {
    h.pathname = "/library/blocks/320";
    h.searchParams = new URLSearchParams(); // sin ?disc= — como en su pantalla
    renderPanel();
    await screen.findByTestId("chat-thread");
    await waitFor(() => expect(currentContext().discipline).toBe("carrera"));
  });

  it("manda la rejilla ENTERA al agente: coordenada, columnas, filas y casillas", async () => {
    h.pathname = "/library/blocks/320";
    h.searchParams = new URLSearchParams();
    renderPanel();
    await screen.findByTestId("chat-thread");

    await waitFor(() => expect(currentContext().grid).toBeDefined());
    const grid = currentContext().grid as LibraryGridContext;
    expect(grid.blockId).toBe(320);
    expect(grid.zone).toBe("Z7");
    expect(grid.level).toBe(10);
    expect(grid.columnas.map((c) => c.dosis)).toEqual(["10'30\"", "12'", "13'"]);
    expect(grid.plazasLibres).toBe(6);
  });

  it("el chip enseña lo mismo que recibe el agente, para que no sea invisible", async () => {
    h.pathname = "/library/blocks/320";
    h.searchParams = new URLSearchParams();
    renderPanel();

    const chip = await screen.findByTestId("grid-chip");
    expect(chip.textContent).toContain("Carrera · Z7 · Activar y recuperar · N10");
    expect(chip.textContent).toContain("4/10 peldaños");
  });

  it("pide la rejilla UNA vez por bloque, con el id del segmento de ruta", async () => {
    h.pathname = "/library/blocks/320";
    renderPanel();
    await screen.findByTestId("grid-chip");
    expect(h.getGridContext).toHaveBeenCalledWith("320");
  });

  it("si la rejilla no se puede resolver no hay chip ni se ensucia el contexto", async () => {
    h.getGridContext.mockResolvedValue(null);
    h.pathname = "/library/blocks/320";
    h.searchParams = new URLSearchParams();
    renderPanel();
    await screen.findByTestId("chat-thread");

    await waitFor(() => expect(h.getGridContext).toHaveBeenCalled());
    expect(screen.queryByTestId("grid-chip")).toBeNull();
    expect(currentContext().grid).toBeUndefined();
    // Y el `blockDetailId` de siempre sigue viajando: es lo único que se sabe.
    expect(currentContext().blockDetailId).toBe("320");
  });

  it("fuera de /library/blocks/... no se pide ninguna rejilla", async () => {
    h.pathname = "/library/celda/ciclismo/Z4/desarrollo_habilidad";
    renderPanel();
    await screen.findByTestId("chat-thread");
    expect(h.getGridContext).not.toHaveBeenCalled();
  });
});
