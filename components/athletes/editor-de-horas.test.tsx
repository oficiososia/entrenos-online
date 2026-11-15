// @vitest-environment jsdom

/**
 * EL editor de las horas/semana (referencia, mínimo y máximo): un solo
 * componente con las mismas etiquetas en la ficha del grupo y en la del
 * atleta (16-oct: «¿por qué en uno solo un valor y en el otro tres?»), la
 * regla de la curva de `validateAtpVolumeBand` y su `name` para el FormData
 * solo cuando el anfitrión lo pide.
 */

import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/athletes/grupos/g1",
  useSearchParams: () => new URLSearchParams(""),
}));
const guardar = vi.fn().mockResolvedValue({ ok: true });
vi.mock("@/app/(app)/athletes/grupos-actions", () => ({
  guardarHerenciaDelGrupoAction: (...a: unknown[]) => guardar(...a),
  actualizarCarreraDeGrupoAction: vi.fn(),
  borrarCarreraDeGrupoAction: vi.fn(),
  crearCarreraDeGrupoAction: vi.fn(),
}));
vi.mock("@/components/grupos/grupo-dialogo", () => ({ GrupoDialogo: () => null }));

import { EditorDeHoras, ETIQUETAS_DE_HORAS, valoresDeHoras, type ValoresDeHoras } from "./editor-de-horas";
import { PestanaGrupo } from "@/components/grupos/grupo-ficha";

afterEach(cleanup);

function Anfitrion({ inicial, nombres }: { inicial: ValoresDeHoras; nombres?: boolean }) {
  const [v, setV] = React.useState(inicial);
  return <EditorDeHoras idBase="t" valores={v} onCambio={(c, x) => setV((h) => ({ ...h, [c]: x }))} nombres={nombres} />;
}

describe("EditorDeHoras", () => {
  it("tres campos con las etiquetas de siempre, y sin texto explicativo", () => {
    const { container } = render(<Anfitrion inicial={valoresDeHoras({ weekly_hours_target: 15 })} />);
    expect(screen.getByLabelText("Horas/semana")).toHaveProperty("value", "15");
    expect(screen.getByLabelText("Mínimo")).toHaveProperty("value", "");
    expect(screen.getByLabelText("Máximo")).toHaveProperty("value", "");
    expect(container.querySelectorAll("p")).toHaveLength(0);
    expect(Object.values(ETIQUETAS_DE_HORAS)).toEqual(["Horas/semana", "Mínimo", "Máximo"]);
  });

  it("avisa de la curva con la regla del servidor", () => {
    render(<Anfitrion inicial={valoresDeHoras({ weekly_hours_target: 15 })} />);
    fireEvent.change(screen.getByLabelText("Máximo"), { target: { value: "13" } });
    expect(screen.getByRole("alert").textContent).toBe("El máximo no puede ser menor que las horas/semana.");
    fireEvent.change(screen.getByLabelText("Máximo"), { target: { value: "17" } });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("`name` = la columna, solo si el anfitrión lo pide", () => {
    render(<Anfitrion inicial={valoresDeHoras({})} nombres />);
    expect(screen.getByLabelText("Mínimo").getAttribute("name")).toBe("min_weekly_hours");
    cleanup();
    render(<Anfitrion inicial={valoresDeHoras({})} />);
    expect(screen.getByLabelText("Mínimo").getAttribute("name")).toBeNull();
  });
});

describe("la ficha del GRUPO usa el MISMO editor: tres números, no uno", () => {
  const GRUPO = {
    id: "g1",
    nombre: "Adarraga",
    color: "azul",
    recovery_cycle_weeks: 3,
    available_days: null,
    weekly_hours_target: 15,
    min_weekly_hours: 12,
    max_weekly_hours: 17,
  };

  it("pinta referencia, mínimo y máximo del grupo y los guarda juntos al salir de ellos", async () => {
    guardar.mockClear();
    render(<PestanaGrupo grupo={GRUPO} miembros={[]} />);
    expect(screen.getByLabelText("Horas/semana")).toHaveProperty("value", "15");
    expect(screen.getByLabelText("Mínimo")).toHaveProperty("value", "12");
    expect(screen.getByLabelText("Máximo")).toHaveProperty("value", "17");
    fireEvent.change(screen.getByLabelText("Máximo"), { target: { value: "18" } });
    // Pasar a otro de los tres no guarda: solo al salir del conjunto.
    fireEvent.blur(screen.getByLabelText("Máximo"), { relatedTarget: screen.getByLabelText("Mínimo") });
    expect(guardar).not.toHaveBeenCalled();
    fireEvent.blur(screen.getByLabelText("Máximo"), { relatedTarget: null });
    await vi.waitFor(() => expect(guardar).toHaveBeenCalled());
    expect(guardar.mock.calls[0]![1]).toMatchObject({
      recovery_cycle_weeks: 3,
      weekly_hours_target: "15",
      min_weekly_hours: "12",
      max_weekly_hours: "18",
    });
  });

  it("con la curva rota no guarda", () => {
    guardar.mockClear();
    render(<PestanaGrupo grupo={GRUPO} miembros={[]} />);
    fireEvent.change(screen.getByLabelText("Máximo"), { target: { value: "13" } });
    fireEvent.blur(screen.getByLabelText("Máximo"), { relatedTarget: null });
    expect(guardar).not.toHaveBeenCalled();
  });

  it("el ciclo se guarda al tocarlo, con las horas que hay", async () => {
    guardar.mockClear();
    render(<PestanaGrupo grupo={GRUPO} miembros={[]} />);
    fireEvent.click(screen.getByRole("radio", { name: "Sin fijar" }));
    await vi.waitFor(() => expect(guardar).toHaveBeenCalled());
    expect(guardar.mock.calls[0]![1]).toMatchObject({ recovery_cycle_weeks: null, weekly_hours_target: "15" });
  });
});
