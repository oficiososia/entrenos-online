import { describe, expect, it } from "vitest";

import { partirLibre } from "./disciplina-del-libre";
import {
  duracionDelRodajeLargo,
  enlazarTextoASuPeldano,
  esRodaje,
  progresarTexto,
  SUBIDA_DEL_RODAJE_LARGO,
} from "./progresar-texto";

/**
 * La semana REAL del grupo (19-oct-2026, 14 huecos, 12 de texto de TP): con
 * «Progresar» antes del 25-oct todos los textos se copiaban idénticos. Su
 * decisión: los rodajes Z1 largos suben +5-10 %, los cortos se copian; lo demás
 * sube por su palanca si el lector lo lee entero.
 */
const base = { pasos: 1, descarga: false, fase: "base" as const };

describe("progresarTexto — los textos de la semana del 19-oct", () => {
  it("rodaje largo de bici (170’ Z1): sube a 180’ (+5,9 %), con su duración", () => {
    const r = progresarTexto({ ...base, texto: "170'Z1", disciplina: "ciclismo", duracionS: 10200 });
    expect(r).toMatchObject({ texto: "180'Z1", cambia: true, motivo: "sube_rodaje_largo", duracionS: 10800 });
  });

  it("rodaje largo de carrera (65’ Z1): sube a 70’ y la distancia en proporción", () => {
    const r = progresarTexto({ ...base, texto: "65'Z1", disciplina: "carrera", duracionS: 3900, distanciaM: 14200 });
    expect(r).toMatchObject({ texto: "70'Z1", cambia: true, motivo: "sube_rodaje_largo", duracionS: 4200 });
    expect(r.distanciaM).toBe(15290);
  });

  it("los rodajes cortos se copian igual: carrera 40’, bici 90’ y el rodillo 4x22’ fáciles", () => {
    for (const [disciplina, texto, duracionS] of [
      ["carrera", "40'Z1", 2400],
      ["ciclismo", "90'Z1", 5400],
      ["ciclismo", "4x22' faciles.", 6000],
    ] as const) {
      const r = progresarTexto({ ...base, texto, disciplina, duracionS });
      expect(r).toMatchObject({ texto, cambia: false, motivo: "rodaje_corto", duracionS });
    }
  });

  it("la carrera con cambios de ritmo (hasta Z7) sube por su palanca: una repetición más de la serie", () => {
    const texto = `16'Z1 4x40" PROG 3x1'Z5/1'Z1/1'Z6/1'Z1/30"Z7/1'Z1 10'Z1`;
    const r = progresarTexto({ ...base, texto, disciplina: "carrera", duracionS: 3000, distanciaM: 10121 });
    expect(r.motivo).toBe("sube_palanca");
    expect(r.texto).toBe(`16'Z1 4x40" PROG 4x1'Z5/1'Z1/1'Z6/1'Z1/30"Z7/1'Z1 10'Z1`);
    expect(r.duracionS).toBeGreaterThan(3000);
  });

  it("los nados de técnica (Z1-Z2 con cantidades que el lector no mide) se copian igual", () => {
    const texto = `6x100/10" 75Z1-25DESC 8x100/10" AL N1BZO 8x50/10" PROG 1-3 (Z1-Z2)`;
    const r = progresarTexto({ ...base, texto, disciplina: "natacion", duracionS: 2682, distanciaM: 3000 });
    expect(r.cambia).toBe(false);
    expect(["rodaje_corto", "dosis_sin_medir"]).toContain(r.motivo);
  });
});

describe("progresarTexto — la semana y el mesociclo", () => {
  it("dos semanas de carga desde la base suben dos pasos (170’ → 190’ en base)", () => {
    expect(progresarTexto({ ...base, pasos: 2, texto: "170'Z1", disciplina: "ciclismo", duracionS: 10200 }).texto).toBe("190'Z1");
  });

  it("descarga y cero pasos: se copia igual, y lo dice", () => {
    expect(progresarTexto({ ...base, descarga: true, texto: "170'Z1", disciplina: "ciclismo" }).motivo).toBe("descarga");
    expect(progresarTexto({ ...base, pasos: 0, texto: "170'Z1", disciplina: "ciclismo" }).motivo).toBe("base");
  });

  it("en el afinamiento el rodaje largo no sube; en el pico apunta a +10 %", () => {
    expect(progresarTexto({ ...base, fase: "taper", texto: "170'Z1", disciplina: "ciclismo" }).motivo).toBe("fase_sin_subida");
    expect(progresarTexto({ ...base, fase: "peak", texto: "170'Z1", disciplina: "ciclismo" }).texto).toBe("185'Z1");
  });

  it("el umbral es un parámetro: con la carrera desde 30’, el de 40’ también sube", () => {
    const r = progresarTexto({
      ...base,
      texto: "40'Z1",
      disciplina: "carrera",
      parametros: { rodajeLargoDesdeS: { ciclismo: 7200, carrera: 1800, natacion: null } },
    });
    expect(r).toMatchObject({ cambia: true, motivo: "sube_rodaje_largo" });
  });

  it("la duración del rodaje cae SIEMPRE en la banda +5-10 % por paso", () => {
    for (const min of [30, 40, 47, 65, 90, 125, 170, 240]) {
      const v = min * 60;
      const d = duracionDelRodajeLargo(v, 1, 0.05, SUBIDA_DEL_RODAJE_LARGO);
      expect(d / v - 1).toBeGreaterThanOrEqual(0.05 - 1e-9);
      expect(d / v - 1).toBeLessThanOrEqual(0.1 + 1e-9);
      expect(d % 60).toBe(0);
    }
  });
});

describe("esRodaje y partirLibre", () => {
  it("rodaje = todo en Z1 o sin zona", () => {
    expect(esRodaje("170'Z1", "ciclismo")).toBe(true);
    expect(esRodaje("4x22' faciles.", "ciclismo")).toBe(true);
    expect(esRodaje("3x8' Z4 r=2'", "ciclismo")).toBe(false);
  });

  it("la cabecera del Libre se queda; el cuerpo es lo que sube", () => {
    const p = partirLibre("Ciclismo · RODILLO\n4x22' faciles.");
    expect(p).toMatchObject({ cabecera: "Ciclismo · RODILLO", cuerpo: "4x22' faciles." });
    expect(p.volver("5x22' faciles.")).toBe("Ciclismo · RODILLO\n5x22' faciles.");
    expect(partirLibre("40'Z1 suave").cabecera).toBeNull();
  });
});

describe("enlazarTextoASuPeldano", () => {
  const c = (over: Partial<Parameters<typeof enlazarTextoASuPeldano>[3][number]>) => ({
    workoutId: 1,
    texto: "3x8' Z4 r=2'",
    source: "coach_imported",
    familyId: "fam",
    levelId: 5,
    suyosEnSuEscalera: 3,
    ...over,
  });

  it("casa con el peldaño SUYO que es el mismo entreno (misma firma), en una escalera con más suyos", () => {
    expect(enlazarTextoASuPeldano("3x8’Z4 r=2’", "ciclismo", "Z4", [c({})])?.workoutId).toBe(1);
  });

  it("no casa con uno de máquina, ni con una escalera de un solo peldaño suyo, ni con otro texto", () => {
    expect(enlazarTextoASuPeldano("3x8' Z4 r=2'", "ciclismo", "Z4", [c({ source: "machine_generated" })])).toBeNull();
    expect(enlazarTextoASuPeldano("3x8' Z4 r=2'", "ciclismo", "Z4", [c({ suyosEnSuEscalera: 1 })])).toBeNull();
    expect(enlazarTextoASuPeldano("3x9' Z4 r=2'", "ciclismo", "Z4", [c({})])).toBeNull();
  });

  it("entre varios: la escalera con más suyos, luego el nivel más bajo", () => {
    const r = enlazarTextoASuPeldano("3x8' Z4 r=2'", "ciclismo", "Z4", [
      c({ workoutId: 2, levelId: 3, suyosEnSuEscalera: 2 }),
      c({ workoutId: 3, levelId: 7, suyosEnSuEscalera: 5 }),
      c({ workoutId: 4, levelId: 6, suyosEnSuEscalera: 5 }),
    ]);
    expect(r?.workoutId).toBe(4);
  });
});
