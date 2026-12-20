/**
 * La prosa del entrenador (revisión de intervals.icu, 20-dic-2026). Los textos
 * son de la muestra real de 364 sesiones de Nexo: el 26 % no daba pasos.
 */
import { describe, expect, it } from "vitest";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { reescribirProsa, sinPuntoDeMiles } from "@/lib/workouts/prosa";

const pasos = (texto: string, deporte: "carrera" | "ciclismo" | "natacion") => {
  const r = parseWorkoutDescription(texto, deporte);
  return { status: r.status, steps: JSON.parse(JSON.stringify(r.structure?.steps ?? [])) };
};

describe("sinPuntoDeMiles", () => {
  it("quita el punto de miles de los metros", () => {
    expect(sinPuntoDeMiles("Nado 2.000 m Z2")).toBe("Nado 2000 m Z2");
    expect(sinPuntoDeMiles("1.500")).toBe("1500");
  });
  it("no toca kilómetros, decimales ni horas", () => {
    expect(sinPuntoDeMiles("2.500 km")).toBe("2.500 km");
    expect(sinPuntoDeMiles("1.5 km")).toBe("1.5 km");
    expect(sinPuntoDeMiles("3.10' Z3")).toBe("3.10' Z3");
  });
});

describe("reescribirProsa", () => {
  it.each([
    ["Rodaje 50' Z2", "50' Z2"],
    ["Bici 1h30 Z2 en llano", "90' Z2 en llano"],
    ["Tirada larga 1h15 Z2", "75' Z2"],
    ["Rodaje largo 2h30 Z2 en llano", "150' Z2 en llano"],
    ["Rodaje suave: 50' Z2", "50' Z2"],
    ["1h30Z2", "90'Z2"],
  ])("%s → %s", (de, a) => expect(reescribirProsa(de)).toBe(a));

  it("deja tal cual lo que tiene varias líneas", () => {
    expect(reescribirProsa("Calentamiento\n10' Z1")).toBe("Calentamiento\n10' Z1");
  });
});

describe("parseWorkoutDescription con la prosa de la muestra real", () => {
  it.each([
    ["Rodaje 50' Z2", "carrera"],
    ["Rodaje 50'Z2", "carrera"],
    ["Tirada larga 1h15 Z2", "carrera"],
    ["Bici 1h30 Z2 en llano", "ciclismo"],
    ["1h30 Z2", "ciclismo"],
    ["1h30Z2", "ciclismo"],
    ["Rodaje largo 2h30 Z2 en llano", "ciclismo"],
    ["3x10' Z3 r5'", "ciclismo"],
    ["Nado continuo 2.000 m Z2", "natacion"],
  ] as const)("%s se lee entero", (texto, deporte) => {
    expect(pasos(texto, deporte).status).toBe("parsed");
  });

  it("da los mismos pasos que su notación", () => {
    expect(pasos("Rodaje 50' Z2", "carrera").steps).toEqual(pasos("50' Z2", "carrera").steps);
    expect(pasos("Bici 1h30 Z2 en llano", "ciclismo").steps).toEqual(pasos("90' Z2 en llano", "ciclismo").steps);
    expect(pasos("3x10' Z3 r5'", "ciclismo").steps).toEqual(pasos("3x10'Z3 r=5'", "ciclismo").steps);
  });

  it("2.000 m son dos mil metros, no 2", () => {
    const { steps } = pasos("2.000 m Z2", "natacion");
    expect(steps).toEqual([{ type: "interval", distance_m: 2000, target: { zone: "Z2" } }]);
  });

  it("una cabecera con el total no se tira: mandaría 1.000 m de 2.500 como si fueran todo", () => {
    expect(reescribirProsa("Rodillo 1h: 3x10' Z3 r5'")).toBe("Rodillo 1h: 3x10' Z3 r5'");
    expect(pasos("Nado 2.500 m: 10x100 Z3 r20\"", "natacion").status).not.toBe("parsed");
  });

  it("no inventa: lo que no tiene cuánto sigue sin leerse", () => {
    expect(pasos("carrera Z2 suave", "carrera").status).not.toBe("parsed");
    expect(pasos("ciclismo Z2 suave", "ciclismo").status).not.toBe("parsed");
    expect(pasos("Rodaje 45' Z2 + 6 rectas", "carrera").status).not.toBe("parsed");
  });

  it("lo que ya se leía no cambia", () => {
    for (const [t, d] of [["50' Z2", "carrera"], ["2000m Z2", "natacion"], ["3x10'Z3 r=5'", "ciclismo"]] as const) {
      expect(pasos(t, d).status).toBe("parsed");
    }
  });
});
