import { describe, expect, it } from "vitest";

import { medirEnSuNotacion } from "./nado-en-su-notacion";
import { adaptarTecnicaDelNado, cabeEnLaLinea, carenciasParaElAtleta, ejerciciosDelNado, semillaDeLaTecnica, textoDeLosCambios } from "./tecnica-por-atleta";

// Un miércoles de swim-pro en su notación (muestras del 26-oct).
const MIERCOLES = `4x150/15" AL Z1 RESP C3-C5\n6x100/10" 25DESC-25Z1-25REM-25Z1\n6x100/15" BR PA TUBO (25 REM-25Z1)\n3x200/20" Z1 RESP C3\n8x50/10" PROG 1-4\n200Z1`;
// Su jueves con los tres recobros en rotación.
const RECOBROS = `8x75/15" AL 25ESP-25BZ-25Z1\n6x100/10" 1- 25 RECOBRO TOCANDO CABEZA-75Z1 1- 25 RECOBRO TOCANDO AGUA-75Z1 1- 25 RECOBRO BRAZO ESTIRADO-75Z1\n6x50/10" PROG 1-3\n200Z1`;
const Z3 = `8x50/10" 25 PMD-25 Z1\n4x25/20" AL OND SUB\n6x50/10" PULL 25 REM-25 Z1\n200/20" RESP C3-C5\n5x200/20" Z3\n200 Z1`;

describe("ejerciciosDelNado — sus ejercicios de técnica que se pueden cambiar", () => {
  it("en el orden en que salen, sin «PM» dentro de «PMD», y sin su VML ni su SUB OND", () => {
    expect(ejerciciosDelNado(MIERCOLES)).toEqual(["DESC", "REM"]);
    expect(ejerciciosDelNado(Z3)).toEqual(["PMD", "REM"]);
    expect(ejerciciosDelNado(`4x150/15" AL VML\n4x25/20" AL OND SUB`)).toEqual([]);
  });
});

describe("adaptarTecnicaDelNado — su ejercicio, la misma sesión", () => {
  it("el codo caído recibe PUÑOS en el trozo de DESC; los metros, las repeticiones y el resto, iguales", () => {
    const r = adaptarTecnicaDelNado(MIERCOLES, ["agarre_codo_caido"], "a:s1");
    expect(r.cambios).toEqual([{ de: "DESC", a: "PUÑOS", carencia: "agarre_codo_caido" }]);
    expect(r.texto).toContain(`6x100/10" 25 PUÑOS-25Z1-25REM-25Z1`);
    expect(medirEnSuNotacion(r.texto).metros).toBe(medirEnSuNotacion(MIERCOLES).metros);
    expect(r.texto.replace(/PUÑOS/, "DESC").replace("25 DESC", "25DESC")).toBe(MIERCOLES);
  });
  it("un ejercicio suyo que ya va a la carencia se queda (REM para el agarre, PMD para el rolido)", () => {
    expect(adaptarTecnicaDelNado(MIERCOLES, ["agarre_codo_caido"], "a:s1").cambios.map((c) => c.de)).not.toContain("REM");
    expect(adaptarTecnicaDelNado(Z3, ["rolido_cadera"], "a:s1").cambios.map((c) => c.de)).not.toContain("PMD");
  });
  it("varias carencias se reparten entre los ejercicios; cada recobro, uno distinto", () => {
    const r = adaptarTecnicaDelNado(RECOBROS, ["agarre_codo_caido"], "a:s1");
    expect(r.cambios.length).toBe(3);
    expect(new Set(r.cambios.map((c) => c.a)).size).toBe(3);
    expect(medirEnSuNotacion(r.texto).metros).toBe(medirEnSuNotacion(RECOBROS).metros);
  });
  it("nunca deja una incoherencia: RESP no entra en un trozo con tubo", () => {
    const r = adaptarTecnicaDelNado(MIERCOLES, ["respiracion"], "a:s1");
    expect(r.texto).not.toMatch(/TUBO[^\n]*RESP|RESP[^\n]*TUBO \(/);
  });
  it("determinista: la misma semilla, el mismo nado; sin carencias, el del grupo tal cual", () => {
    expect(adaptarTecnicaDelNado(Z3, ["patada"], "a:s1")).toEqual(adaptarTecnicaDelNado(Z3, ["patada"], "a:s1"));
    expect(adaptarTecnicaDelNado(Z3, [], "a:s1")).toEqual({ texto: Z3, cambios: [] });
  });
});

describe("carenciasParaElAtleta y la semilla", () => {
  it("las suyas; sin ninguna declarada, las del grupo", () => {
    expect(carenciasParaElAtleta({ carencias: ["patada"], nota: null }, { carencias: ["respiracion"], nota: null })).toEqual(["patada"]);
    expect(carenciasParaElAtleta({ carencias: [], nota: "algo" }, { carencias: ["respiracion"], nota: null })).toEqual(["respiracion"]);
    expect(carenciasParaElAtleta(null, null)).toEqual([]);
  });
  it("la misma semilla durante un tramo de semanas (su foco dura varias semanas)", () => {
    expect(semillaDeLaTecnica("a", "2026-10-26")).toBe(semillaDeLaTecnica("a", "2026-10-28"));
    expect(textoDeLosCambios([{ de: "PMD", a: "PUÑOS", carencia: "agarre_codo_caido" }])).toBe("PMD → PUÑOS (agarre / codo caído)");
  });
});

describe("juicio del 26-oct: el sustituto cabe en su línea, y RESP no es un ejercicio", () => {
  const MIERCOLES_SP = `500Z1\n8x50/15" AL 25 PMD RESP C3-C5-25Z1\n8x50/15" TUBO 25 RECOBRO TOCANDO AGUA-25Z1\n8x25/10" PROG 1-4\n12x100/15" 1- BR PA TUBO 25 REM-75Z1 1- BR 50 VML-50Z1 1- 100Z1\n300Z1`;
  const JUEVES_SP = `4x100/10" 1- Z1 1- RESP C3-C5\n8x50/10" AL 25 RECOBRO BRAZO ESTIRADO-25 Z1\n6x50/10" AL 25 PMD-25 Z1\n8x25/10" PROG 1-4\n4x200/20" TUBO PULL Z1\n4x150/15" VML Z1`;
  const GONZALO = ["rolido_cadera", "posicion_cuerpo"] as const;
  it("con pull (BR) no entra un ejercicio de patada: el REM de «BR PA TUBO» no pasa a DESC ni a PIES", () => {
    for (const semilla of ["7a2f1fe3-f807-4a24-bf86-e43b1f26ba79:s1", "a:s1", "b:s2", "c:s3"]) {
      const r = adaptarTecnicaDelNado(MIERCOLES_SP, [...GONZALO], semilla);
      const linea = r.texto.split("\n").find((l) => /BR PA TUBO/.test(l))!;
      expect(linea, semilla).not.toMatch(/\b(?:DESC|PIES|GAMBRILL|PN)\b/);
    }
  });
  it("RESP nunca entra de sustituto (para el rolido, un ejercicio de rolido o el suyo se queda)", () => {
    for (const semilla of ["7a2f1fe3-f807-4a24-bf86-e43b1f26ba79:s1", "a:s1", "b:s2"]) {
      const r = adaptarTecnicaDelNado(JUEVES_SP, [...GONZALO], semilla);
      expect(r.cambios.map((c) => c.a).join(" "), semilla).not.toMatch(/RESP/);
    }
  });
  it("cabeEnLaLinea: lo que necesita y lo que no admite", () => {
    const pies = { id: "x", name: "patada con tabla", aka: [], carencias: ["patada"], focus: "", cues: [], equipment: ["tabla"], mode: "patada" } as unknown as Parameters<typeof cabeEnLaLinea>[0];
    expect(cabeEnLaLinea(pies, "PIES TABLA", `8x50/10" 25 PMD-25 Z1`)).toBe(false); // necesita tabla
    expect(cabeEnLaLinea(pies, "PIES TABLA", `8x50/10" TABLA 25 PMD-25 Z1`)).toBe(true);
    const desc = { ...pies, mode: "nado", equipment: [] } as unknown as Parameters<typeof cabeEnLaLinea>[0];
    expect(cabeEnLaLinea(desc, "DESC", `6x100/15" BR PA TUBO (25 REM-25Z1)`)).toBe(false); // patada con pull
    expect(cabeEnLaLinea(desc, "DESC", `8x50/10" 25 PMD-25 Z1`)).toBe(true);
  });
});
