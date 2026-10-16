// @vitest-environment jsdom

/**
 * Tests de la ficha compacta del atleta (pestaña Resumen).
 *
 * Lo que más importa fijar es el CONTRATO con `updateAthlete`: el servidor
 * escribe `null` en todo campo que no llegue en el FormData. Como los campos
 * están repartidos por varias tarjetas y se asocian al `<form>` de la barra de
 * abajo por el atributo `form`, un input que lo pierda BORRARÍA ese dato al
 * guardar. Aquí se construye el FormData real del formulario y se comprueba
 * que están todos, con su valor.
 *
 * Mocks (mismo patrón que athlete-form.test.tsx): las server actions
 * arrastran `lib/auth.ts` (server-only) y no se resuelven en jsdom.
 */

import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("@/app/(app)/athletes/actions", () => ({
  updateAthlete: vi.fn(),
  uploadAthletePhoto: vi.fn(),
  removeAthletePhoto: vi.fn(),
  updateAthleteLevel: vi.fn(),
}));

vi.mock("@/lib/athletes/field-actions", () => ({
  fetchFieldHistory: vi.fn().mockResolvedValue([]),
}));

import {
  AthleteFicha,
  type AthleteFichaValues,
  type FichaDisciplineRow,
} from "./athlete-ficha";

const ATHLETE_ID = "00000000-0000-0000-0000-000000000001";
const ZONES_HREF = `/athletes/${ATHLETE_ID}?tab=zones`;

const VALUES: AthleteFichaValues = {
  first_name: "Ana",
  last_name: "Pérez",
  email: "ana@example.test",
  birthdate: "2000-01-31",
  available_days: [1, 3, 5],
  weekly_hours_target: "10",
  recovery_cycle_weeks: "4",
  min_weekly_hours: "6",
  max_weekly_hours: "13",
  modality: "triathlon",
  includes_gym: true,
  body_weight_kg: "72.5",
  performance_limiter_swim: "economy",
  performance_limiter_bike: "",
  performance_limiter_run: "vo2max",
  gender: "female",
  menstrual_cycle_tracking: true,
  intervals_icu_athlete_id: "i664334",
};

const ROWS: FichaDisciplineRow[] = [
  {
    disciplineId: 1,
    code: "natacion",
    name: "Natación",
    levelN: 5,
    threshold: { kind: "CSS", label: "1:42 /100m" },
    levelRef: { z4: "1:15 /100m", z6: "1:10 /100m" },
    experience: { years: 12, hasLevel: true },
    limiterField: "performance_limiter_swim",
    proposal: null,
  },
  {
    disciplineId: 2,
    code: "ciclismo",
    name: "Ciclismo",
    levelN: 8,
    threshold: { kind: "FTP", label: "2,66 W/kg · 193 W" },
    levelRef: null,
    experience: { years: null, hasLevel: true },
    limiterField: "performance_limiter_bike",
    proposal: { proposedLabel: "2,90 W/kg", currentLabel: "2,66 W/kg" },
  },
  {
    disciplineId: 3,
    code: "carrera",
    name: "Carrera",
    levelN: null,
    threshold: { kind: "Ritmo umbral", label: null },
    levelRef: null,
    experience: { years: null, hasLevel: false },
    limiterField: "performance_limiter_run",
    proposal: null,
  },
  {
    disciplineId: 4,
    code: "gimnasio",
    name: "Gimnasio",
    levelN: null,
    threshold: null,
    levelRef: null,
    experience: null,
    limiterField: null,
    proposal: null,
  },
];

function renderFicha(overrides: Partial<AthleteFichaValues> = {}) {
  return render(
    <AthleteFicha
      athleteId={ATHLETE_ID}
      fieldOrigins={{}}
      defaultValues={{ ...VALUES, ...overrides }}
      disciplines={ROWS}
      experienceAvailable
      zonesHref={ZONES_HREF}
      lesiones={<p>tarjeta de lesiones</p>}
      material={<p>tarjeta de material</p>}
      notasPrivadas={<p>notas privadas</p>}
      conexiones={<p>conexiones</p>}
    />,
  );
}

function fichaFormData(): FormData {
  const form = document.getElementById("ficha-atleta") as HTMLFormElement;
  expect(form).toBeTruthy();
  return new FormData(form);
}

describe("AthleteFicha — el contrato con updateAthlete", () => {
  it("el FormData lleva TODOS los campos que lee el servidor, con su valor", () => {
    renderFicha();
    const fd = fichaFormData();

    // Los mismos `formData.get(...)` que hace `updateAthlete`.
    const esperado: Record<string, string> = {
      first_name: "Ana",
      last_name: "Pérez",
      email: "ana@example.test",
      birthdate: "2000-01-31",
      weekly_hours_target: "10",
      recovery_cycle_weeks: "4",
      min_weekly_hours: "6",
      max_weekly_hours: "13",
      modality: "triathlon",
      includes_gym: "true",
      body_weight_kg: "72.5",
      performance_limiter_swim: "economy",
      performance_limiter_bike: "",
      performance_limiter_run: "vo2max",
      gender: "female",
      menstrual_cycle_tracking: "true",
      intervals_icu_athlete_id: "i664334",
    };
    for (const [campo, valor] of Object.entries(esperado)) {
      expect(fd.has(campo), `falta «${campo}» en el envío`).toBe(true);
      expect(fd.getAll(campo), `«${campo}» va repetido`).toHaveLength(1);
      expect(fd.get(campo), `«${campo}» cambia de valor`).toBe(valor);
    }
    expect(fd.getAll("available_days")).toEqual(["1", "3", "5"]);
  });

  it("los años viajan solo donde hay nivel (es su fila) y nunca en gimnasio", () => {
    renderFicha();
    const fd = fichaFormData();
    expect(fd.get("years_experience_1")).toBe("12");
    expect(fd.get("years_experience_2")).toBe("");
    expect(fd.has("years_experience_3")).toBe(false);
    expect(fd.has("years_experience_4")).toBe(false);
  });

  it("sin género femenino, el seguimiento del ciclo se envía apagado", () => {
    renderFicha({ gender: "male", menstrual_cycle_tracking: true });
    expect(fichaFormData().get("menstrual_cycle_tracking")).toBe("false");
  });

  it("ya no hay «notas antiguas»: la ficha no envía ningún campo `notes`", () => {
    renderFicha();
    expect(screen.queryByText("Notas antiguas (solo lectura)")).toBeNull();
    expect(fichaFormData().has("notes")).toBe(false);
  });
});

describe("AthleteFicha — la tabla por disciplina", () => {
  it("el umbral es de solo lectura y lleva a Zonas, su único sitio", () => {
    renderFicha();
    const enlace = screen.getByRole("link", {
      name: /CSS de Natación: 1:42 \/100m\. Editar en Zonas/,
    });
    expect(enlace.getAttribute("href")).toBe(ZONES_HREF);
    expect(
      screen.getByRole("link", {
        name: /Fijar Ritmo umbral de Carrera en Zonas/,
      }),
    ).toBeTruthy();
    // Ningún input de umbral en la ficha: no hay dos fuentes de verdad.
    const fd = fichaFormData();
    for (const key of fd.keys()) expect(key).not.toMatch(/threshold|ftp|css/i);
  });

  it("la propuesta pendiente se ve en su fila y lleva a donde se decide", () => {
    renderFicha();
    const propuesta = screen.getByTestId("ficha-threshold-proposal");
    expect(propuesta.textContent).toContain("Propuesta:");
    expect(propuesta.textContent).toContain("2,90 W/kg");
    expect(propuesta.textContent).toContain("decidir");
    expect(propuesta.getAttribute("href")).toBe(ZONES_HREF);
  });

  it("sin nivel, los años piden declararlo antes", () => {
    renderFicha();
    expect(screen.getByText("Declara antes su nivel")).toBeTruthy();
  });

  it("el centinela __clear__ no llega a pantalla", () => {
    const { container } = renderFicha({ performance_limiter_swim: "" });
    expect(container.textContent).not.toContain("__clear__");
  });
});

describe("AthleteFicha — todo a la vista", () => {
  it("no pliega nada: ninguna sección en <details>, todas las tarjetas pintadas", () => {
    const { container } = renderFicha();
    expect(container.querySelector("details")).toBeNull();
    for (const texto of [
      "tarjeta de lesiones",
      "tarjeta de material",
      "notas privadas",
      "conexiones",
    ]) {
      expect(screen.getByText(texto)).toBeTruthy();
    }
  });

  it("un icono de historial por campo, pegado a SU etiqueta", () => {
    renderFicha();
    const botones = screen.getAllByRole("button", { name: /historial/i });
    // nacimiento, peso, género, ciclo, modalidad, días, horas/semana, mínimo,
    // máximo, ciclo de recuperación, fuerza y 3 limitadores. (El «nivel de
    // forma» salió el 12-oct: el nivel es el N1-N10 por disciplina.)
    expect(botones.length).toBe(14);
    for (const boton of botones) {
      const grupo = boton.parentElement!;
      expect(
        grupo.querySelectorAll("button").length,
        `fila con varios «Historial»: ${grupo.parentElement?.textContent}`,
      ).toBe(1);
    }
  });
});

describe("AthleteFicha — las horas con el editor compartido (el mismo del grupo)", () => {
  it("referencia, mínimo y máximo con las etiquetas del editor", () => {
    renderFicha();
    expect(screen.getByLabelText("Horas/semana")).toHaveProperty("value", "10");
    expect(screen.getByLabelText("Mínimo")).toHaveProperty("value", "6");
    expect(screen.getByLabelText("Máximo")).toHaveProperty("value", "13");
  });
});
