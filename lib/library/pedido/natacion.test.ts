import { describe, expect, it } from "vitest";

import {
  PALANCAS,
  instruccionDePalanca,
  mismaFormaQue,
  palancaParaElPedido,
  palancasDe,
  reglasDeVocabularioDeNatacion,
  vocabularioDeNatacion,
} from "@/lib/library/pedido/natacion";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { GLOSARIO, MARCAS_DE_CARGA } from "@/lib/workouts/vocabulario-natacion";

describe("el vocabulario: derivado del glosario, solo lo que el lector lee", () => {
  it("cada marca de carga del glosario se lee entera dentro de una serie (no se cae ninguna en silencio)", () => {
    for (const m of MARCAS_DE_CARGA) {
      const serie = m.clase === "contraste" ? `8x50 ${m.ejemplo}` : `6x200Z2 ${m.ejemplo}`;
      expect(parseWorkoutDescription(serie, "natacion").status, serie).toBe("parsed");
    }
    const v = vocabularioDeNatacion();
    expect(v.marcas.respiracion.map((m) => m.ejemplo)).toEqual(["RESP C3", "RESP C3-C5"]);
    expect(v.marcas.ritmo.map((m) => m.ejemplo)).toEqual(["RT200"]);
    expect(v.marcas.contraste.length).toBe(2);
  });

  it("todo el material del glosario está en las reglas; las de una letra y lo que no lee (N1BZ), no", () => {
    const reglas = reglasDeVocabularioDeNatacion().join("\n");
    for (const g of GLOSARIO.filter((x) => x.clase === "material")) expect(reglas, g.sigla).toContain(g.sigla);
    for (const sigla of ["BR", "PN", "ESP", "EST", "PMD", "PUÑOS", "VML", "RESP C3-C5", "RT200", "1Z4-1Z1"]) expect(reglas, sigla).toContain(sigla);
    expect(reglas).not.toMatch(/N1BZ/);
    expect(reglas).not.toMatch(/\bM \(mariposa\)|\bN \(nado\)/);
  });

  it("si el glosario cambia, cambia el prompt: cada etiqueta sale con SUS siglas", () => {
    const material = vocabularioDeNatacion().grupos.find((g) => g.titulo === "material")!;
    expect(material.entradas.find((e) => e.etiqueta === "aletas")?.siglas).toEqual(["AL", "ALETA", "ALETAS"]);
    expect(material.entradas.find((e) => e.etiqueta === "tubo")?.siglas).toEqual(["TUBO"]);
  });
});

describe("la palanca", () => {
  it("lee las palancas que ya usan sus textos", () => {
    expect([...palancasDe("7x200/20\" BR PA Z2 7x200/20\" Z2")]).toEqual(["material"]);
    expect([...palancasDe("8x100Z4 RESP C3-C5 C/1’40")]).toEqual(["respiracion"]);
    expect([...palancasDe("8x25/10\" 1Z4-1Z1")]).toEqual(["contraste"]);
    // La X son ESTILOS (él, 17-oct): contraste y estilo a la vez.
    expect([...palancasDe("12x50 (25X-25Z1)")]).toEqual(["contraste", "estilo"]);
    expect([...palancasDe("8x100Z4 espalda")]).toEqual(["estilo"]);
    expect([...palancasDe("8x100Z6 RT200 C/1’45")]).toEqual(["ritmo"]);
    expect([...palancasDe("3x(5x50Z6 C/1’30) R=100Z1")]).toEqual([]);
  });

  it("es determinista y cambia en cada pulsación: nunca repite una palanca ya usada mientras quede otra", () => {
    expect(palancaParaElPedido([])).toBe("material");
    expect(palancaParaElPedido(["3x(5x50Z6 C/1’30) R=100Z1"])).toBe(palancaParaElPedido(["3x(5x50Z6 C/1’30) R=100Z1"]));
    // Simula pulsar cinco veces: cada propuesta, con la palanca pedida, entra en `excluir`.
    const EJEMPLO_DE_PALANCA: Record<string, string> = {
      material: "8x100Z6 BR PA C/1’45",
      respiracion: "8x100Z6 RESP C3 C/1’45",
      contraste: "8x100 1Z6-1Z1",
      estilo: "8x100Z6 ESP C/1’45",
      ritmo: "8x100Z6 RT200 C/1’45",
    };
    const excluir = ["3x(10x50Z6 C/1’) R=200Z1", "6x150/60\"Z6"];
    const vistas: string[] = [];
    for (let i = 0; i < PALANCAS.length; i++) {
      const p = palancaParaElPedido(excluir);
      vistas.push(p);
      excluir.push(EJEMPLO_DE_PALANCA[p]!);
    }
    expect(new Set(vistas).size).toBe(PALANCAS.length);
  });

  it("la instrucción lleva el vocabulario de esa palanca (derivado)", () => {
    expect(instruccionDePalanca("material", "Z6")).toMatch(/MATERIAL .*AL.*PA.*TUBO/);
    expect(instruccionDePalanca("respiracion", "Z6")).toContain("RESP C3-C5");
    expect(instruccionDePalanca("contraste", "Z6")).toContain("1Z4-1Z1");
    expect(instruccionDePalanca("estilo", "Z6")).toContain("ESP");
    expect(instruccionDePalanca("ritmo", "Z6")).toContain("RT200");
  });
});

describe("la misma forma con otros números (reutiliza `diferencias`)", () => {
  it("mismas partes y mismas repeticiones con otros números: la misma forma", () => {
    expect(mismaFormaQue("3x(8x50Z6 C/1’15) R=200Z1", ["6x150/60\"Z6", "3x(10x50Z6 C/1’) R=200Z1"])).toBe("3x(10x50Z6 C/1’) R=200Z1");
    expect(mismaFormaQue("10x100Z6 C/1’45", ["8x100Z6 C/1’40"])).toBe("8x100Z6 C/1’40");
  });

  it("otra forma, otra zona u otra palanca: no", () => {
    expect(mismaFormaQue("2x(6x50Z6 C/1’ + 6x25Z6 C/30\")R=200Z1", ["3x(10x50Z6 C/1’) R=200Z1"])).toBeNull();
    expect(mismaFormaQue("8x100Z6 BR PA C/1’45", ["8x100Z6 C/1’40"])).toBeNull();
    expect(mismaFormaQue("8x100 1Z6-1Z1", ["8x100Z6 C/1’40"])).toBeNull();
    expect(mismaFormaQue("8x100Z6 C/1’40", [])).toBeNull();
  });
});
