// @vitest-environment jsdom

/**
 * Tests de la CAPA DE ESTADO DE SEMANA sobre `MicrocycleGrid` (Paso 4 de R2):
 * que la interfaz del entrenador distinga una semana PREVISTA de una
 * materializada, que las dos anomalías se vean como problemas, y —lo que más
 * importa para no romper nada— que con el interruptor
 * `MOTOR_HORIZONTE_MATERIALIZACION` APAGADO la semana se pinte como hoy.
 *
 * El interruptor se lee en la PÁGINA (Server Component), no aquí: a este
 * componente el estado le llega por props, y "apagado" es exactamente
 * `horizonte === undefined`. Por eso el caso "como hoy" se prueba omitiendo las
 * props nuevas, que es literalmente lo que hace la página con el flag apagado y
 * lo que hacía cualquier llamante antes de esta pieza.
 *
 * Se mockean las hojas del calendario (día, botones de completar/duplicar/
 * publicar/exportar) porque ninguna participa en lo que se prueba y todas
 * arrastran dnd-kit, portales y server actions.
 */

import * as React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

vi.mock("@/app/(app)/periodization/actions", () => ({
  updateMicrocycleTargetTss: vi.fn(),
}));

vi.mock("./day-cell", () => ({
  DayCell: ({ date }: { date: string }) => (
    <div data-testid="day-cell" data-date={date} />
  ),
}));

vi.mock("./completar-semana-button", () => ({
  CompletarSemanaButton: ({ etiqueta }: { etiqueta?: string }) => <button type="button">{etiqueta}</button>,
}));

vi.mock("./duplicate-week-dialog", () => ({
  DuplicateWeekDialog: () => <button type="button">Duplicar</button>,
}));

vi.mock("@/components/publish/publish-week-button", () => ({
  PublishWeekButton: () => <button type="button">Publicar</button>,
}));

vi.mock("@/components/export/export-buttons", () => ({
  CsvExportButton: () => <button type="button">CSV</button>,
  ZwoExportButton: () => <button type="button">ZWO</button>,
}));

import { ANCHO_MINIMO_SEMANAS, COLUMNAS_SEMANA, MicrocycleGrid, SemanasConCabecera } from "./microcycle-grid";
import type { Horizonte } from "@/lib/periodization/doctrina-horizonte";
import { estadoDeSemana } from "@/lib/periodization/plan-temporal-state";
import type { MicrocycleRow } from "@/lib/periodization/queries";
import type { ResumenSemanaPrevista } from "@/lib/periodization/resumen-semana-prevista";
import { PALABRA_SEMANA_PREVISTA } from "@/lib/periodization/vocabulario-semanas";

/** Hoy congelado: martes. La semana en curso arranca el lunes 2026-09-07. */
const HOY = "2026-09-08";
const SEMANA_EN_CURSO = "2026-09-07";
const SEMANA_PASADA = "2026-08-31";
const SEMANA_FUTURA_LEJOS = "2026-10-05"; // offset +4

const HORIZONTE: Horizonte = { semanas: 2, origen: "doctrina" };

function microciclo(over: Partial<MicrocycleRow> = {}): MicrocycleRow {
  return {
    id: "mc-1",
    week_start: SEMANA_FUTURA_LEJOS,
    notes: null,
    target_tss: null,
    microcycle_type: null,
    assignments: [],
    ...over,
  } as MicrocycleRow;
}

const RESUMEN: ResumenSemanaPrevista = {
  microcycleId: "mc-1",
  weekStart: SEMANA_FUTURA_LEJOS,
  tipo: "CARGA",
  tipoDerivado: false,
  segundosTotales: 5400 + 7200,
  volumen: [
    { code: "natacion", label: "Natación", segundos: 5400, sesiones: 3 },
    { code: "ciclismo", label: "Ciclismo", segundos: 7200, sesiones: 2 },
  ],
  zonas: [
    { code: "Z2", pct: 75 },
    { code: "Z4", pct: 15 },
  ],
  tieneContenido: true,
};

const baseProps = {
  numero: 1,
  mesoStart: "2026-08-01",
  mesoEnd: "2026-12-31",
  periodizationId: "perio-1",
  allMicrocycles: [],
};

beforeEach(() => {
  vi.clearAllMocks();
});

/* -------------------------------------------------------------------------- */

describe("Interruptor APAGADO ⇒ la semana se pinta como hoy", () => {
  it("sin horizonte no aparece ni la palabra «Prevista» ni ninguna anomalía", () => {
    render(
      <MicrocycleGrid
        {...baseProps}
        microcycle={microciclo({ week_start: SEMANA_FUTURA_LEJOS })}
      />,
    );
    expect(screen.queryByText(PALABRA_SEMANA_PREVISTA)).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByText(/Ver los días de la semana/)).toBeNull();
    // Los siete días siguen ahí, desplegados, como siempre.
    expect(screen.getAllByTestId("day-cell")).toHaveLength(7);
  });

  it("una semana EN CURSO sin entrenos tampoco alarma con el interruptor apagado", () => {
    render(
      <MicrocycleGrid
        {...baseProps}
        microcycle={microciclo({ week_start: SEMANA_EN_CURSO })}
      />,
    );
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getAllByTestId("day-cell")).toHaveLength(7);
  });

  it("pasarle el estado SIN horizonte no pinta nada: el horizonte manda", () => {
    render(
      <MicrocycleGrid
        {...baseProps}
        microcycle={microciclo({ week_start: SEMANA_FUTURA_LEJOS })}
        estado={estadoDeSemana({ week_start: SEMANA_FUTURA_LEJOS, entrenos: 0 }, HOY)}
        resumenPrevisto={RESUMEN}
      />,
    );
    expect(screen.queryByText(PALABRA_SEMANA_PREVISTA)).toBeNull();
    expect(screen.getAllByTestId("day-cell")).toHaveLength(7);
  });
});

/* -------------------------------------------------------------------------- */

describe("Semana PREVISTA — creíble, no rota", () => {
  function pintar(resumen: ResumenSemanaPrevista | null = RESUMEN) {
    return render(
      <MicrocycleGrid
        {...baseProps}
        microcycle={microciclo({ week_start: SEMANA_FUTURA_LEJOS })}
        horizonte={HORIZONTE}
        estado={estadoDeSemana({ week_start: SEMANA_FUTURA_LEJOS, entrenos: 0 }, HOY)}
        resumenPrevisto={resumen}
      />,
    );
  }

  it("se llama «Prevista» y no dice «vacío» en ninguna parte", () => {
    const { container } = pintar();
    expect(screen.getAllByText(PALABRA_SEMANA_PREVISTA).length).toBeGreaterThan(0);
    expect(container.textContent ?? "").not.toMatch(/vac[íi]/i);
    expect(container.textContent ?? "").not.toMatch(/error/i);
  });

  it("enseña lo que SÍ tiene: tipo, horas totales, volumen por disciplina y zonas", () => {
    const { container } = pintar();
    const texto = container.textContent ?? "";
    expect(texto).toContain("Carga");
    expect(texto).toContain("3:30"); // 5400 + 7200 s
    expect(texto).toContain("Natación");
    expect(texto).toContain("1:30");
    expect(texto).toContain("Ciclismo");
    expect(texto).toContain("2:00");
    expect(texto).toContain("3 sesiones");
    expect(texto).toContain("Z2");
    expect(texto).toContain("75%");
  });

  it("dice con calma cuándo se le pondrán los entrenos", () => {
    const { container } = pintar();
    const texto = container.textContent ?? "";
    expect(texto).toContain("cuando la semana entra en el horizonte");
    // offset +4, horizonte 2 ⇒ le toca dentro de 3 semanas.
    expect(texto).toContain("Le toca dentro de 3 semanas");
  });

  it("NO se pinta como aviso: el distintivo lleva tono «previsto», no grave", () => {
    const { container } = pintar();
    const badge = container.querySelector('[data-estado="sembrada"][data-tono]');
    expect(badge?.getAttribute("data-tono")).toBe("previsto");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("el resumen va ENCIMA de los siete días, que siguen a la vista (nada plegado)", () => {
    pintar();
    // «Que nada quede oculto al entrenador»: el coach puede poner algo a mano
    // por delante del horizonte (el horizonte es un suelo, no un techo).
    expect(screen.queryByText("Ver los días de la semana")).toBeNull();
    expect(screen.getAllByTestId("day-cell")).toHaveLength(7);
  });

  it("sin nada que enseñar NO promete contenido: los días se quedan desplegados", () => {
    pintar({ ...RESUMEN, tieneContenido: false, volumen: [], zonas: [], tipo: null });
    expect(screen.queryByText("Ver los días de la semana")).toBeNull();
    // La palabra sigue estando (el distintivo de la cabecera), pero sin panel.
    expect(screen.getAllByText(PALABRA_SEMANA_PREVISTA).length).toBe(1);
  });

  it("sin resumen (la Foto no está hecha) tampoco se pliega nada", () => {
    pintar(null);
    expect(screen.queryByText("Ver los días de la semana")).toBeNull();
    expect(screen.getAllByTestId("day-cell")).toHaveLength(7);
  });
});

/* -------------------------------------------------------------------------- */

describe("Las dos ANOMALÍAS se ven como problemas", () => {
  it("hueco_en_curso: lo más grave — el atleta no sabe qué hacer HOY", () => {
    render(
      <MicrocycleGrid
        {...baseProps}
        microcycle={microciclo({ week_start: SEMANA_EN_CURSO })}
        horizonte={HORIZONTE}
        estado={estadoDeSemana({ week_start: SEMANA_EN_CURSO, entrenos: 0 }, HOY)}
      />,
    );
    const aviso = screen.getByRole("status");
    expect(aviso.getAttribute("data-estado")).toBe("hueco_en_curso");
    expect(aviso.textContent ?? "").toMatch(/no sabe qué hacer hoy/i);
    expect(aviso.className).toContain("red");
    // No se pliega nada: hay que poder actuar sobre los días ahora mismo.
    expect(screen.getAllByTestId("day-cell")).toHaveLength(7);
  });

  it("hueco_vivido: aviso, y habla del hueco en el histórico", () => {
    render(
      <MicrocycleGrid
        {...baseProps}
        microcycle={microciclo({ week_start: SEMANA_PASADA })}
        horizonte={HORIZONTE}
        estado={estadoDeSemana({ week_start: SEMANA_PASADA, entrenos: 0 }, HOY)}
      />,
    );
    const aviso = screen.getByRole("status");
    expect(aviso.getAttribute("data-estado")).toBe("hueco_vivido");
    expect(aviso.textContent ?? "").toMatch(/hueco en el histórico/i);
    expect(aviso.className).toContain("amber");
  });

  it("una semana en curso CON entrenos no es anomalía", () => {
    render(
      <MicrocycleGrid
        {...baseProps}
        microcycle={microciclo({ week_start: SEMANA_EN_CURSO })}
        horizonte={HORIZONTE}
        estado={estadoDeSemana({ week_start: SEMANA_EN_CURSO, entrenos: 5 }, HOY)}
      />,
    );
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByText("En curso")).toBeTruthy();
  });

  it("una semana futura CON entrenos se marca como materializada, no como prevista", () => {
    render(
      <MicrocycleGrid
        {...baseProps}
        microcycle={microciclo({ week_start: SEMANA_FUTURA_LEJOS })}
        horizonte={HORIZONTE}
        estado={estadoDeSemana({ week_start: SEMANA_FUTURA_LEJOS, entrenos: 4 }, HOY)}
        resumenPrevisto={RESUMEN}
      />,
    );
    expect(screen.queryByText(PALABRA_SEMANA_PREVISTA)).toBeNull();
    expect(screen.getByText("Con entrenos")).toBeTruthy();
    expect(screen.queryByText("Ver los días de la semana")).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */

describe("La FILA de la semana — todo a la vista", () => {
  const sesion = (id: string, autoria: "tuya" | "maquina") =>
    ({
      id,
      microcycle_id: "mc-1",
      scheduled_date: SEMANA_FUTURA_LEJOS,
      scheduled_time: null,
      status: "planned",
      autoria,
    }) as unknown as MicrocycleRow["assignments"][number];

  it("número, fechas, tipo y de quién son las sesiones, sin abrir nada", () => {
    const { container } = render(
      <MicrocycleGrid
        {...baseProps}
        numero={3}
        tipoSemana="REC"
        microcycle={microciclo({
          week_start: "2027-01-04",
          assignments: [sesion("a", "tuya"), sesion("b", "tuya"), sesion("c", "maquina")],
        })}
      />,
    );
    const texto = container.textContent ?? "";
    expect(texto).toContain("Sem 3");
    expect(texto).toContain("4 ene–10 ene");
    expect(texto).toContain("Descarga");
    expect(texto).toContain("3 sesiones");
    expect(texto).not.toContain("tuyas");
    expect(texto).toContain("1 de la máquina");
    // Con algo puesto, la máquina «Completa»; vacía, «Rellena». Las dos a la vista.
    expect(screen.getByText("Completar")).toBeTruthy();
    expect(container.querySelector('[data-semana-fila="mc-1"]')).not.toBeNull();
  });

  it("una semana vacía por delante ofrece «Rellenar»; una vivida no ofrece nada", () => {
    const { unmount } = render(
      <MicrocycleGrid {...baseProps} microcycle={microciclo({ week_start: "2027-01-04" })} />,
    );
    expect(screen.getByText("Rellenar")).toBeTruthy();
    unmount();
    render(<MicrocycleGrid {...baseProps} microcycle={microciclo({ week_start: "2026-01-05" })} />);
    expect(screen.queryByText("Rellenar")).toBeNull();
    expect(screen.queryByText("Completar")).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */

describe("La cabecera de la semana en el iPad (QA 16-oct)", () => {
  const sesion = (over: Record<string, unknown> = {}) =>
    ({
      id: "a1",
      microcycle_id: "mc-1",
      scheduled_date: SEMANA_FUTURA_LEJOS,
      scheduled_time: null,
      status: "planned",
      autoria: "tuya",
      ...over,
    }) as unknown as MicrocycleRow["assignments"][number];

  it("el objetivo de TSS lleva su etiqueta a la vista, no en un `title`", () => {
    const { container } = render(<MicrocycleGrid {...baseProps} microcycle={microciclo()} />);
    expect(screen.getByLabelText("TSS objetivo")).toBeTruthy();
    expect(container.querySelector('[title="Objetivo de TSS de la semana"]')).toBeNull();
  });

  it("nada de la cabecera depende del hover: ningún `title`", () => {
    const { container } = render(
      <MicrocycleGrid {...baseProps} microcycle={microciclo({ assignments: [sesion({ athlete_rpe: 7 })] })} />,
    );
    // El distintivo de feedback está, con su texto; y sin `title` detrás.
    expect(screen.getByText(/1 con feedback/)).toBeTruthy();
    expect(container.querySelectorAll("[title]")).toHaveLength(0);
  });

  it("la semana cabe sin desplazarse de lado en el iPad horizontal con el lateral abierto (1052 px)", () => {
    const rem = (x: string) => Number(x.replace("rem", ""));
    const cols = COLUMNAS_SEMANA.match(/grid-cols-\[(.+?)\]/)![1]!;
    const minimos = [...cols.matchAll(/minmax\(([\d.]+rem)/g)].map((m) => rem(m[1]!));
    // Cabecera (con el total debajo) + 7 días (repeat): ni una columna más.
    expect(minimos).toHaveLength(2);
    // Y 7 huecos de gap-1 (0,25 rem) entre las 8 columnas.
    const repeticiones = Number(cols.match(/repeat\((\d+)/)![1]);
    const suma = minimos[0]! + repeticiones * minimos[1]! + repeticiones * 0.25;
    expect(ANCHO_MINIMO_SEMANAS).toBe(`min-w-[${suma}rem]`);
    expect(suma * 16).toBeLessThanOrEqual(1052);
    // Y en el iPad vertical (1024 con el lateral plegado: 862 px): el domingo no se corta.
    expect(suma * 16).toBeLessThanOrEqual(862);
  });

  it("las filas de acciones dan a cada botón 36 px a la vista y 8-12 px de hueco al tacto", () => {
    render(<MicrocycleGrid {...baseProps} microcycle={microciclo({ week_start: "2027-01-04", assignments: [sesion()] })} />);
    for (const nombre of ["Duplicar", "Completar", "Publicar", "ZWO", "CSV"]) {
      const fila = screen.getByRole("button", { name: nombre }).parentElement!;
      expect(fila.className).toContain("pointer-coarse:[&_button]:h-9");
      expect(fila.className).toContain("pointer-coarse:gap-x-2");
      expect(fila.className).toContain("pointer-coarse:gap-y-3");
    }
  });
});

/* -------------------------------------------------------------------------- */

describe("El total, debajo de la semana a la izquierda (dueño, 16-oct)", () => {
  const carrera = (id: string, segundos: number) =>
    ({
      id,
      microcycle_id: "mc-1",
      scheduled_date: SEMANA_FUTURA_LEJOS,
      scheduled_time: null,
      status: "planned",
      autoria: "tuya",
      session: null,
      workout: {
        id: 1,
        description: "rodaje",
        block: { id: 1, disc_code: "carrera", zone_code: "Z2", target_duration_seconds: segundos, target_volume_meters: null },
      },
    }) as unknown as MicrocycleRow["assignments"][number];

  const totalDeLaSemana = () => document.querySelector("[data-resumen-total]") as HTMLElement;

  it("va al final de la cabecera de la semana; la fila son la cabecera y los siete días, sin novena columna", () => {
    render(<MicrocycleGrid {...baseProps} microcycle={microciclo({ assignments: [carrera("a1", 2700)] })} horasObjetivo={10} />);
    const resumen = document.querySelector("[data-resumen-semana]") as HTMLElement;
    const cabecera = resumen.parentElement!;
    const fila = cabecera.parentElement!;
    expect(cabecera.textContent).toContain("Sem 1");
    expect(cabecera.lastElementChild).toBe(resumen);
    expect(fila.firstElementChild).toBe(cabecera);
    expect(fila.children).toHaveLength(8);
    expect(totalDeLaSemana().textContent).toContain("0:45");
    expect(totalDeLaSemana().textContent).toContain("/ 10 h");
  });

  it("la cabecera de días no tiene columna «Total»", () => {
    const { container } = render(<SemanasConCabecera>{null}</SemanasConCabecera>);
    const dias = container.querySelector('[aria-hidden="true"]')!;
    expect(dias.children).toHaveLength(8);
    expect(dias.textContent).not.toMatch(/total/i);
  });

  it("sigue a lo puesto: al poner, mover o quitar una sesión, el total se rehace con lo nuevo", () => {
    const { rerender } = render(<MicrocycleGrid {...baseProps} microcycle={microciclo({ assignments: [carrera("a1", 2700)] })} />);
    expect(totalDeLaSemana().textContent).toContain("0:45");
    rerender(
      <MicrocycleGrid {...baseProps} microcycle={microciclo({ assignments: [carrera("a1", 2700), carrera("a2", 3600)] })} />,
    );
    expect(totalDeLaSemana().textContent).toContain("1:45");
    rerender(<MicrocycleGrid {...baseProps} microcycle={microciclo({ assignments: [] })} />);
    expect(totalDeLaSemana().textContent).toContain("0:00");
  });

  it("si las asignaciones no se pudieron leer, el total dice «—»", () => {
    render(<MicrocycleGrid {...baseProps} microcycle={microciclo()} horasObjetivo={10} lecturaFallida />);
    const resumen = document.querySelector("[data-resumen-semana]") as HTMLElement;
    expect(resumen.textContent).not.toContain("0:00");
    expect(resumen.textContent).not.toContain("0 ses");
    expect(totalDeLaSemana().textContent).toContain("—");
  });
});
