/**
 * LA PRUEBA DE QUE UN CALENTAMIENTO SUYO DE 4 SERIES SE VE ENTERO Y SE PUEDE
 * MODIFICAR.
 *
 * Los datos de abajo son LITERALES de producción: la pieza
 * `dace5969-f900-4f2d-8d57-d2bbec9de048` — «Calentamiento natacion · 2000 m en
 * 4 series · 1000 VR», una de las 46 recompuestas desde su histórico, leída de
 * `session_segments` el 2026-08-14 (nlxoxzvtykvjuzbwkubs). No es un fixture
 * inventado: es exactamente lo que hay en la base de datos, con su notación
 * suya sin normalizar y su activación (`preset`) en la cuarta serie.
 *
 * Se prueba con RTL porque en este entorno no hay sesión de navegador con la
 * que pilotar la app (`tests/.auth/coach.json` caducado). Lo que se demuestra
 * aquí es lo que la pantalla PROMETE: las 4 series en orden, con su metraje y
 * su rol; que la canónica no finge un formulario y ofrece duplicar; y que en
 * una pieza suya se puede añadir, quitar, reordenar y reescribir cada serie.
 */

import { describe, it, expect, afterEach, vi } from "vitest";
import {
  render,
  screen,
  cleanup,
  fireEvent,
  within,
} from "@testing-library/react";

/* -------------------------------- Mocks ---------------------------------- */

const h = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  saved: [] as unknown[],
  duplicated: [] as unknown[],
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: h.push, refresh: h.refresh }),
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
  },
}));

vi.mock("@/app/(app)/library/piece-actions", () => ({
  savePieceSeries: vi.fn(async (input: unknown) => {
    h.saved.push(input);
    return { ok: true, series_count: 4, warnings: [] };
  }),
  duplicatePiece: vi.fn(async (input: unknown) => {
    h.duplicated.push(input);
    return { ok: true, session_id: "copia-1" };
  }),
}));

import {
  PieceSeriesEditor,
  type EditableSeries,
} from "./piece-series-editor";
import { savePieceSeries } from "@/app/(app)/library/piece-actions";

/* ------------------------- Su calentamiento real -------------------------- */

const NOMBRE = "Calentamiento natacion · 2000 m en 4 series · 1000 VR";

/** Las 4 series tal cual están en `session_segments`. */
function suCalentamiento(): EditableSeries[] {
  return [
    {
      key: "s1",
      text: "1000 VR",
      segmentKind: "warmup",
      volume: "1000",
      durationMin: "",
      swimRole: "warmup",
      workoutId: null,
    },
    {
      key: "s2",
      text: "3x100 ps 1000 (200N-300Est)",
      segmentKind: "warmup",
      volume: "300",
      durationMin: "",
      swimRole: "warmup",
      workoutId: null,
    },
    {
      key: "s3",
      text: "3x100 pull",
      segmentKind: "warmup",
      volume: "300",
      durationMin: "",
      swimRole: "warmup",
      workoutId: null,
    },
    {
      key: "s4",
      text: "8x50 /1 50tec - 50 Prog",
      segmentKind: "warmup",
      volume: "400",
      durationMin: "",
      swimRole: "preset",
      workoutId: null,
    },
  ];
}

function renderEditor(over: Partial<React.ComponentProps<typeof PieceSeriesEditor>> = {}) {
  return render(
    <PieceSeriesEditor
      sessionId="dace5969-f900-4f2d-8d57-d2bbec9de048"
      initialName={NOMBRE}
      initialNotes={null}
      initialSeries={suCalentamiento()}
      editable
      canonical={false}
      disciplineCode="natacion"
      usedByCount={0}
      {...over}
    />,
  );
}

/**
 * Las filas de serie, en orden. Se filtra por NOMBRE accesible ("Serie N")
 * porque `NotationInput` pinta su vista previa de pasos con `<li>` anidados:
 * un `getAllByRole("listitem")` a secas devolvía 6 donde hay 4.
 */
function serieRows(): HTMLElement[] {
  return screen.getAllByRole("listitem", { name: /^Serie \d+$/ });
}

afterEach(() => {
  cleanup();
  h.saved.length = 0;
  h.duplicated.length = 0;
  vi.clearAllMocks();
});

/* -------------------------------------------------------------------------- */

describe("SE VE ENTERO — las 4 series de su calentamiento", () => {
  it("pinta las 4, en orden, con su notación literal", () => {
    renderEditor({ editable: false, canonical: true });

    const filas = serieRows();
    expect(filas).toHaveLength(4);

    // El orden IMPORTA: se comprueba fila a fila, no con un `getByText` suelto.
    expect(filas[0]!.textContent).toContain("1000 VR");
    expect(filas[1]!.textContent).toContain("3x100 ps 1000 (200N-300Est)");
    expect(filas[2]!.textContent).toContain("3x100 pull");
    expect(filas[3]!.textContent).toContain("8x50 /1 50tec - 50 Prog");
  });

  it("enseña el metraje de cada serie y el total (2.000 m), no solo el nombre", () => {
    renderEditor({ editable: false, canonical: true });
    const filas = serieRows();
    expect(filas[0]!.textContent).toContain("1000 m");
    expect(filas[1]!.textContent).toContain("300 m");
    expect(filas[2]!.textContent).toContain("300 m");
    expect(filas[3]!.textContent).toContain("400 m");
    // 1000+300+300+400 = 2000 m — y ahora la pantalla lo escribe igual que el
    // nombre de la pieza, que ya decía "2000 m".
    expect(screen.getByText(/4 series · 2000 m/)).toBeDefined();
  });

  it("enseña el ROL de cada serie: la cuarta es la ACTIVACIÓN", () => {
    renderEditor({ editable: false, canonical: true });
    const filas = serieRows();
    expect(within(filas[0]!).getByText("Preparación")).toBeDefined();
    expect(within(filas[3]!).getByText("Activación")).toBeDefined();
  });
});

describe("SOLO LECTURA — una pieza que la puerta no abre no finge un formulario", () => {
  // Desde el 2026-08-30 «canónica» ya NO implica solo lectura: la puerta
  // `guardar_series_de_pieza_compartida` abre las cuatro clases de pieza para el
  // entrenador. Lo que sigue sin abrirse son las otras tres (`main_block`,
  // `transition`, `full_session`), y para ésas el mensaje tiene que seguir
  // diciendo qué hacer — que es duplicar.
  it("no hay campos de edición, y se explica que se duplique", () => {
    renderEditor({ editable: false, canonical: true });
    expect(screen.queryByLabelText("Metros de la serie 1")).toBeNull();
    expect(screen.queryByRole("button", { name: /Añadir serie/ })).toBeNull();
    expect(
      screen.getByText(/no es de las que se editan desde aquí/i),
    ).toBeDefined();
    expect(screen.getByText(/Duplícala y edita tu copia/i)).toBeDefined();
  });

  it("«Duplicar para editar» llama a la acción y navega a la copia", async () => {
    renderEditor({ editable: false, canonical: true });
    fireEvent.click(
      screen.getByRole("button", { name: /Duplicar para editar/ }),
    );
    await vi.waitFor(() => expect(h.duplicated).toHaveLength(1));
    expect(h.duplicated[0]).toEqual({
      session_id: "dace5969-f900-4f2d-8d57-d2bbec9de048",
    });
    await vi.waitFor(() =>
      expect(h.push).toHaveBeenCalledWith("/library/piezas/copia-1"),
    );
  });
});

describe("SE PUEDE MODIFICAR — sobre una pieza suya", () => {
  it("reescribir el texto de la serie 3 y guardar manda las 4 series en orden", async () => {
    renderEditor();

    const caja = screen.getByLabelText(
      "Notación de la serie 3",
    ) as HTMLTextAreaElement;
    fireEvent.change(caja, { target: { value: "4x100 pull con paletas" } });

    fireEvent.click(screen.getByRole("button", { name: /Guardar cambios/ }));
    await vi.waitFor(() => expect(h.saved).toHaveLength(1));

    const enviado = h.saved[0] as {
      series: Array<{ text: string; volume_meters: number | null; swim_role: string | null }>;
    };
    expect(enviado.series.map((s) => s.text)).toEqual([
      "1000 VR",
      "3x100 ps 1000 (200N-300Est)",
      "4x100 pull con paletas",
      "8x50 /1 50tec - 50 Prog",
    ]);
    // Los metros y el rol de las demás no se pierden por el camino.
    expect(enviado.series.map((s) => s.volume_meters)).toEqual([
      1000, 300, 300, 400,
    ]);
    expect(enviado.series[3]!.swim_role).toBe("preset");
  });

  it("añadir una serie: pasan a ser 5", async () => {
    renderEditor();
    fireEvent.click(screen.getByRole("button", { name: /Añadir serie/ }));
    expect(serieRows()).toHaveLength(5);
    // La nueva hereda el tipo de tramo de la anterior (no cae en "libre").
    fireEvent.change(screen.getByLabelText("Notación de la serie 5"), {
      target: { value: "200 Z1 suave" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Guardar cambios/ }));
    await vi.waitFor(() => expect(h.saved).toHaveLength(1));
    const enviado = h.saved[0] as { series: Array<{ segment_kind: string }> };
    expect(enviado.series).toHaveLength(5);
    expect(enviado.series[4]!.segment_kind).toBe("warmup");
  });

  it("quitar la serie 2: pasan a ser 3 y desaparece su texto", () => {
    renderEditor();
    fireEvent.click(screen.getByRole("button", { name: "Quitar la serie 2" }));
    const filas = serieRows();
    expect(filas).toHaveLength(3);
    expect(filas[1]!.textContent).toContain("3x100 pull");
    expect(screen.queryByDisplayValue("3x100 ps 1000 (200N-300Est)")).toBeNull();
  });

  it("no se puede quitar la última serie: una pieza sin series no es una pieza", () => {
    render(
      <PieceSeriesEditor
        sessionId="x"
        initialName="Una sola"
        initialNotes={null}
        initialSeries={[suCalentamiento()[0]!]}
        editable
        canonical={false}
        disciplineCode="natacion"
        usedByCount={0}
      />,
    );
    const btn = screen.getByRole("button", { name: "Quitar la serie 1" });
    expect(btn).toHaveProperty("disabled", true);
  });

  it("reordenar: subir la 4ª la pone tercera", () => {
    renderEditor();
    fireEvent.click(screen.getByRole("button", { name: "Subir la serie 4" }));
    const filas = serieRows();
    expect(filas[2]!.textContent).toContain("8x50 /1 50tec - 50 Prog");
    expect(filas[3]!.textContent).toContain("3x100 pull");
  });
});

describe("EL ORDEN AVISA, PERO NO IMPIDE", () => {
  it("subir la activación dispara el aviso de doctrina", () => {
    renderEditor();
    expect(screen.queryByRole("status")).toBeNull();

    // La activación (serie 4) sube a la 3ª: queda una serie detrás de ella.
    fireEvent.click(screen.getByRole("button", { name: "Subir la serie 4" }));

    const aviso = screen.getByRole("status");
    expect(aviso!.textContent).toMatch(/La activación va la última/);
    expect(aviso!.textContent).toMatch(/95%/);
  });

  it("y aun así deja guardar — es su decisión", async () => {
    renderEditor();
    fireEvent.click(screen.getByRole("button", { name: "Subir la serie 4" }));

    const guardar = screen.getByRole("button", { name: /Guardar cambios/ });
    expect(guardar).toHaveProperty("disabled", false);
    fireEvent.click(guardar);
    await vi.waitFor(() => expect(h.saved).toHaveLength(1));
    expect(savePieceSeries).toHaveBeenCalledTimes(1);
  });
});

describe("AVISOS DE CONSECUENCIA", () => {
  it("dice cuántos bloques usan la pieza antes de tocarla, no después", () => {
    renderEditor({ usedByCount: 22 });
    expect(
      screen.getByText(/22 bloques del catálogo usan esta pieza/),
    ).toBeDefined();
  });

  it("sin bloques que la usen, no se inventa el aviso", () => {
    renderEditor({ usedByCount: 0 });
    expect(screen.queryByText(/bloques del catálogo usan/)).toBeNull();
  });
});

/* ========================================================================== */
/* EL RADIO DE ACCIÓN — a cuántos bloques afecta guardar                      */
/* ========================================================================== */

describe("A cuántos bloques afecta: la confirmación de dos pasos", () => {
  /**
   * Medido el 2026-08-30: 84 de las 112 piezas no las usa ningún bloque, la
   * mediana de las que sí es 7, y DOS piezas de bici/carrera las usan 309 y 310.
   * O sea que el mismo botón puede cambiar cero bloques o 310. Lo que se prueba
   * aquí es que los dos casos NO se comportan igual.
   */
  it("sin bloques colgados guarda al primer clic, y manda used_by_count: 0", async () => {
    renderEditor({ usedByCount: 0 });
    fireEvent.change(screen.getByLabelText("Nombre de la pieza"), {
      target: { value: "Otro nombre" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Guardar cambios/ }));
    await vi.waitFor(() => expect(h.saved).toHaveLength(1));
    expect((h.saved[0] as { used_by_count: number }).used_by_count).toBe(0);
  });

  it("con 6 bloques el primer clic NO guarda: arma la confirmación y dice cuántos", async () => {
    renderEditor({ usedByCount: 6 });
    fireEvent.change(screen.getByLabelText("Nombre de la pieza"), {
      target: { value: "Otro nombre" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Guardar cambios/ }));

    expect(h.saved).toHaveLength(0);
    expect(
      screen.getByRole("button", { name: "Sí, cambiar 6 bloques" }),
    ).toBeDefined();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDefined();

    // El segundo clic sí guarda, con la cuenta dentro.
    fireEvent.click(screen.getByRole("button", { name: "Sí, cambiar 6 bloques" }));
    await vi.waitFor(() => expect(h.saved).toHaveLength(1));
    expect((h.saved[0] as { used_by_count: number }).used_by_count).toBe(6);
  });

  it("tocar algo después de armar la confirmación la DESARMA", async () => {
    renderEditor({ usedByCount: 6 });
    const nombre = screen.getByLabelText("Nombre de la pieza");
    fireEvent.change(nombre, { target: { value: "Otro nombre" } });
    fireEvent.click(screen.getByRole("button", { name: /Guardar cambios/ }));
    expect(
      screen.getByRole("button", { name: "Sí, cambiar 6 bloques" }),
    ).toBeDefined();

    // Lo que se confirmó era el contenido de ese momento, no el de después.
    fireEvent.change(nombre, { target: { value: "Y otro más" } });
    await vi.waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Sí, cambiar 6 bloques" }),
      ).toBeNull(),
    );
    expect(h.saved).toHaveLength(0);
  });

  it("cancelar desarma y no escribe nada", async () => {
    renderEditor({ usedByCount: 310 });
    fireEvent.change(screen.getByLabelText("Nombre de la pieza"), {
      target: { value: "Otro nombre" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Guardar cambios/ }));
    expect(
      screen.getByRole("button", { name: "Sí, cambiar 310 bloques" }),
    ).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.getByRole("button", { name: /Guardar cambios/ })).toBeDefined();
    expect(h.saved).toHaveLength(0);
  });
});

/* ========================================================================== */
/* La marca de procedencia vive en `notes` — borrarla se avisa                */
/* ========================================================================== */

describe("La procedencia vive en las notas, y borrarla se dice", () => {
  const NOTA = '[recompuesto-historico-20260812] Calentamiento REAL del entrenador.';

  it("quitar la marca entre corchetes saca un aviso", () => {
    renderEditor({ initialNotes: NOTA });
    expect(screen.queryByText(/marca de procedencia/i)).toBeNull();
    fireEvent.change(screen.getByLabelText("Notas de la pieza"), {
      target: { value: "Calentamiento REAL del entrenador." },
    });
    expect(screen.getByText(/marca de procedencia/i)).toBeDefined();
  });

  it("si la nota no traía marca, no se inventa el aviso", () => {
    renderEditor({ initialNotes: "una nota cualquiera" });
    fireEvent.change(screen.getByLabelText("Notas de la pieza"), {
      target: { value: "otra nota" },
    });
    expect(screen.queryByText(/marca de procedencia/i)).toBeNull();
  });
});
