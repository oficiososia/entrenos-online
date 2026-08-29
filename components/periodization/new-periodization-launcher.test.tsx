// @vitest-environment jsdom

/**
 * Regresión del escape "Prefiero el formulario (me llevo lo rellenado)".
 *
 * El copiloto de /periodization/nueva escribe el borrador en sessionStorage y
 * navega a /periodization?form=1. El launcher debe LEER ese borrador y sembrar
 * el diálogo clásico (NewPeriodizationDialog) para no perder lo que el
 * entrenador ya había dicho.
 *
 * El fallo cubierto: `readDraftHandoff` CONSUME (borra) el borrador — es de un
 * solo uso — y React Strict Mode (dev) invoca el efecto DOS veces al montar.
 * Sin un guard, la segunda pasada ya no encontraba nada y el borrador acababa
 * en `undefined`: el diálogo se abría vacío (o no se abría), y un clic posterior
 * en la lista mostraba el formulario en blanco. Aquí el diálogo real se sustituye
 * por un doble que reproduce su contrato clave: fija `open`/`initialValues` en
 * sus inicializadores de estado (solo al montar), igual que el componente real.
 */

import * as React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

import {
  writeDraftHandoff,
  readDraftHandoff,
  type PeriodizationDraftHandoff,
} from "@/components/periodization/draft-handoff";

// useSearchParams controlable por test.
const { searchRef } = vi.hoisted(() => ({
  searchRef: { current: new URLSearchParams() as URLSearchParams },
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => searchRef.current,
}));

// next/link necesita el contexto del router en runtime; en jsdom basta un <a>
// plano (el enlace primario no es lo que este test verifica).
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string | { toString(): string };
    children?: React.ReactNode;
  }) => (
    <a href={typeof href === "string" ? href : String(href)} {...rest}>
      {children}
    </a>
  ),
}));

// Doble del diálogo clásico. Reproduce el contrato que importa: `open` e
// `initialValues` se fijan AL MONTAR (como el useState del componente real), de
// modo que el remontaje por `key` del launcher es lo único que puede sembrarlo.
vi.mock("@/components/periodization/new-periodization-dialog", () => ({
  NewPeriodizationDialog: (props: {
    autoOpen?: boolean;
    initialValues?: PeriodizationDraftHandoff;
  }) => {
    const [open] = React.useState(!!props.autoOpen);
    const [seed] = React.useState(props.initialValues);
    return (
      <div
        data-testid="dialog"
        data-open={String(open)}
        data-athlete={seed?.athlete_id ?? ""}
        data-name={seed?.periodization_name ?? ""}
        data-methodology={seed?.methodology_id ?? ""}
        data-mesos={String(seed?.mesos?.length ?? 0)}
      />
    );
  },
}));

// Import DESPUÉS de declarar los mocks.
import { NewPeriodizationLauncher } from "@/components/periodization/new-periodization-launcher";

function sampleDraft(): PeriodizationDraftHandoff {
  return {
    athlete_id: "3f2a1c9e-1111-4b2a-8c1d-9e0f1a2b3c4d",
    periodization_name: "Ironman Vitoria 2027",
    start_date: "2026-09-01",
    end_date: "2027-05-30",
    event_name: "Ironman de Vitoria",
    event_date: "2027-05-30",
    priority: "A",
    sport: "triathlon",
    distance: "ironman",
    notes: "Poco tiempo entre semana",
    preferences_text: "Priorizar rodillo entre semana",
    methodology_id: "91a2b3c4-2222-4d5e-8f60-112233445566",
    mesos: [
      {
        phase_code: "base",
        start_date: "2026-09-01",
        end_date: "2026-12-31",
        notes: "",
      },
    ],
  };
}

const athletes = [
  {
    id: "3f2a1c9e-1111-4b2a-8c1d-9e0f1a2b3c4d",
    first_name: "Ana",
    last_name: "López",
  },
];

beforeEach(() => {
  window.sessionStorage.clear();
  searchRef.current = new URLSearchParams();
});

describe("NewPeriodizationLauncher — escape 'Prefiero el formulario'", () => {
  it("con ?form=1 y borrador guardado, SIEMBRA el diálogo aunque Strict Mode duplique el efecto", async () => {
    // Este es el fallo reportado: bajo Strict Mode, la doble ejecución del
    // efecto consumía el borrador y el diálogo se abría en blanco.
    writeDraftHandoff(sampleDraft());
    searchRef.current = new URLSearchParams("form=1");

    render(
      <React.StrictMode>
        <NewPeriodizationLauncher athletes={athletes} />
      </React.StrictMode>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("dialog").getAttribute("data-athlete")).toBe(
        sampleDraft().athlete_id,
      );
    });
    const d = screen.getByTestId("dialog");
    expect(d.getAttribute("data-open")).toBe("true");
    expect(d.getAttribute("data-name")).toBe("Ironman Vitoria 2027");
    expect(d.getAttribute("data-methodology")).toBe(sampleDraft().methodology_id);
    expect(d.getAttribute("data-mesos")).toBe("1");
  });

  it("con ?form=1 y borrador guardado, siembra el diálogo también sin Strict Mode (paridad prod)", async () => {
    writeDraftHandoff(sampleDraft());
    searchRef.current = new URLSearchParams("form=1");

    render(<NewPeriodizationLauncher athletes={athletes} />);

    await waitFor(() => {
      expect(screen.getByTestId("dialog").getAttribute("data-athlete")).toBe(
        sampleDraft().athlete_id,
      );
    });
    expect(screen.getByTestId("dialog").getAttribute("data-open")).toBe("true");
  });

  it("con ?form=1 pero SIN borrador, auto-abre el diálogo en blanco (no se queda cerrado)", async () => {
    searchRef.current = new URLSearchParams("form=1");

    render(
      <React.StrictMode>
        <NewPeriodizationLauncher athletes={athletes} />
      </React.StrictMode>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("dialog").getAttribute("data-open")).toBe(
        "true",
      );
    });
    expect(screen.getByTestId("dialog").getAttribute("data-athlete")).toBe("");
  });

  it("sin ?form (botón de la lista): el diálogo queda cerrado y en blanco, sin consumir un borrador pendiente", async () => {
    // El botón de la LISTA comparte componente con el del copiloto, pero NO debe
    // sembrarse ni tocar un borrador que aún no se ha reclamado.
    writeDraftHandoff(sampleDraft());

    render(
      <React.StrictMode>
        <NewPeriodizationLauncher athletes={athletes} />
      </React.StrictMode>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("dialog")).toBeTruthy();
    });
    const d = screen.getByTestId("dialog");
    expect(d.getAttribute("data-open")).toBe("false");
    expect(d.getAttribute("data-athlete")).toBe("");
    // La ruta de la lista no lee sessionStorage: el borrador sigue disponible.
    expect(readDraftHandoff()).not.toBeNull();
  });
});

describe("NewPeriodizationLauncher — entrada a 'Comparar atletas'", () => {
  // Aserciones con DOM plano (getAttribute/propiedades), sin matchers de
  // jest-dom: no está cableado en este proyecto (setupFiles: [] en
  // vitest.config.ts, ver el mismo comentario en validation-queue-panel.test.tsx).
  // Nota: Base UI's <Button> pone role="button" SIEMPRE, incluso cuando
  // `render={<Link/>}` monta un <a href> por debajo — por eso se consulta
  // por rol "button" también en el caso habilitado, y el destino se verifica
  // leyendo el atributo `href` directamente.

  it("sin comparableCount (llamante que no lo pasa), el botón se deshabilita con motivo", () => {
    render(<NewPeriodizationLauncher athletes={athletes} />);

    const btn = screen.getByRole("button", { name: "Comparar atletas" });
    expect((btn as HTMLButtonElement).disabled).toBe(true);
    expect(btn.getAttribute("title")).toBe(
      "Crea al menos 2 periodizaciones para comparar atletas entre sí",
    );
    expect(btn.tagName).toBe("BUTTON");
  });

  it("con 0 o 1 periodización, el botón queda VISIBLE pero deshabilitado (no se oculta)", () => {
    render(<NewPeriodizationLauncher athletes={athletes} comparableCount={1} />);

    const btn = screen.getByRole("button", { name: "Comparar atletas" });
    expect(btn).toBeTruthy();
    expect((btn as HTMLButtonElement).disabled).toBe(true);
  });

  it("con 2+ periodizaciones, navega a /periodization/comparar (no queda disabled)", () => {
    render(<NewPeriodizationLauncher athletes={athletes} comparableCount={2} />);

    const link = screen.getByRole("button", { name: "Comparar atletas" });
    expect(link.tagName).toBe("A");
    expect(link.getAttribute("href")).toBe("/periodization/comparar");
    expect(link.hasAttribute("disabled")).toBe(false);
  });
});
