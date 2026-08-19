// @vitest-environment jsdom

/**
 * Tests de la barra «Ajustes del plan» — los tres controles que hasta hoy solo
 * se podían pedir por chat.
 *
 * LO QUE DE VERDAD IMPORTA AQUÍ es la ley de la casa: NUNCA UN BOTÓN QUE YA SE
 * SABE QUE NO PUEDE FUNCIONAR. Con el plan que hay hoy en la base (sin
 * metodología, sin % por zona y sin horas) los tres ajustes son imposibles, así
 * que en su sitio tiene que haber una frase que diga qué falta — no un botón
 * apagado que solo se descubre pulsándolo, y menos aún un botón vivo que falle.
 *
 * También se prueba la otra mitad, la que no se puede ver en pantalla mientras
 * no haya un plan sembrado: con las precondiciones cumplidas, los tres botones
 * aparecen. Por eso `BarraDeAjustes` está separada del contenedor que lee la
 * base: para poder montarla con datos fijos.
 *
 * Y la tercera: un fallo de lectura se ve COMO FALLO. Una barra que se queda
 * muda cuando la consulta revienta es la forma más silenciosa de mentir.
 */

import * as React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

vi.mock("@/app/(app)/periodization/[id]/propose-actions", () => ({
  fetchCapacidadesDelPlan: vi.fn(),
  proposeGlobalVolume: vi.fn(),
  proposeInverse: vi.fn(),
  proposeZoneShape: vi.fn(),
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

import { BarraDeAjustes } from "./plan-tuning-toolbar";
import type { CapacidadesDelPlan } from "@/lib/periodization/propuestas-de-plan";

const PLAN = "d7ef68d1-30cb-47d9-bf32-1578c27c97a2";

/** El plan real que hay hoy en la base: nada sembrado. */
const PLAN_VIVO: CapacidadesDelPlan = {
  semanas: 3,
  inversaActiva: false,
  volumenGlobal: {
    disponible: false,
    motivo: "Las semanas todavía no tienen horas planificadas. Usa «Rellenar foto» y vuelve.",
  },
  formaDeZonas: {
    disponible: false,
    motivo:
      "Las semanas todavía no tienen repartido el % por zona. Asigna una metodología al plan y usa «Rellenar foto».",
  },
  inversa: {
    disponible: false,
    motivo:
      "Las semanas todavía no tienen repartido el % por zona. Asigna una metodología al plan y usa «Rellenar foto».",
  },
};

const PLAN_LISTO: CapacidadesDelPlan = {
  semanas: 12,
  inversaActiva: false,
  volumenGlobal: { disponible: true, motivo: null },
  formaDeZonas: { disponible: true, motivo: null },
  inversa: { disponible: true, motivo: null },
};

function montar(capacidades: CapacidadesDelPlan | null, error: string | null = null) {
  return render(
    <BarraDeAjustes
      periodizationId={PLAN}
      capacidades={capacidades}
      error={error}
      onCambio={vi.fn()}
    />,
  );
}

describe("nunca un botón que ya se sabe que no puede funcionar", () => {
  it("con el plan sin sembrar no hay ni un solo botón de ajuste", () => {
    montar(PLAN_VIVO);
    expect(screen.queryByRole("button", { name: /Ajustar el volumen/u })).toBeNull();
    expect(screen.queryByRole("button", { name: /Reformar el % por zona/u })).toBeNull();
    expect(screen.queryByRole("button", { name: /Periodización inversa/u })).toBeNull();
  });

  it("en su lugar dice qué falta, con la palabra del entrenador", () => {
    montar(PLAN_VIVO);
    expect(screen.getByText(/Usa «Rellenar foto» y vuelve/u)).toBeTruthy();
    expect(
      screen.getAllByText(/Asigna una metodología al plan y usa «Rellenar foto»/u).length,
    ).toBe(2);
  });

  it("los motivos no llevan jerga ni códigos internos", () => {
    const { container } = montar(PLAN_VIVO);
    const texto = container.textContent ?? "";
    for (const jerga of [
      "microcycle",
      "is_manual_override",
      "zone_targets",
      "periodizationId",
      "set_inverse",
      "_",
    ]) {
      expect(texto.includes(jerga), `la barra no debería decir "${jerga}"`).toBe(false);
    }
  });
});

describe("con las precondiciones cumplidas, los tres se ofrecen", () => {
  it("aparecen los tres botones", () => {
    montar(PLAN_LISTO);
    expect(screen.getByRole("button", { name: /Ajustar el volumen/u })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Reformar el % por zona/u })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Periodización inversa/u })).toBeTruthy();
  });

  it("con la inversa YA activa, el botón ofrece desactivarla y el aviso lo dice", () => {
    montar({ ...PLAN_LISTO, inversaActiva: true });
    expect(screen.getByRole("button", { name: /Desactivar la inversa/u })).toBeTruthy();
    expect(screen.getByText(/los modos de bloque y los diales están bloqueados/u)).toBeTruthy();
  });
});

describe("un fallo se ve como fallo", () => {
  it("la consulta rota se cuenta; no se disfraza de «no hay nada que ajustar»", () => {
    montar(null, "permission denied for table microcycle_zone_targets");
    expect(screen.getByText(/No hemos podido comprobar qué ajustes admite este plan/u)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Ajustar el volumen/u })).toBeNull();
  });

  it("mientras carga lo dice, en vez de desaparecer sin más", () => {
    montar(null, null);
    expect(screen.getByText(/Mirando qué se puede ajustar/u)).toBeTruthy();
  });
});
