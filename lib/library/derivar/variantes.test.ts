import { describe, expect, it } from "vitest";

import { COLUMNAS_DE_VARIANTE, alternativasDeDensidad, descansoRedondo, validarVariante, variantesDelPeldano } from "./variantes";

const A = "10x500Z4 r=1'";
const B = "2x(3000Z4 r=3'+2000Z4 r=2'+3x1000Z4 r=1'30)R=4'Z1";

function textos(t: string, disc: "carrera" | "natacion" | "ciclismo" = "carrera") {
  const r = variantesDelPeldano(t, disc, "Z4");
  return Object.fromEntries(COLUMNAS_DE_VARIANTE.map((c) => [c, r[c].ok ? r[c].variante.texto : `✗ ${r[c].motivo}`]));
}

describe("las cuatro variantes, caso A (10x500Z4 r=1')", () => {
  it("salen las cuatro que pide el entrenador", () => {
    expect(textos(A)).toEqual({
      menos_vol: "9x500Z4 r=1'",
      menos_dens: "10x500Z4 r=1'15",
      mas_dens: '10x500Z4 r=45"',
      mas_vol: "11x500Z4 r=1'",
    });
  });
});

describe("caso B (2x(3000+2000+3x1000) R=4')", () => {
  it("el volumen se reparte entre todas las piezas y la densidad toca todos los descansos", () => {
    expect(textos(B)).toEqual({
      menos_vol: "2x(2600Z4 r=2'30+1800Z4 r=1'45+3x900Z4 r=1'15)R=4'Z1",
      menos_dens: "2x(3000Z4 r=3'45+2000Z4 r=2'30+3x1000Z4 r=1'45)R=5'Z1",
      mas_dens: "2x(3000Z4 r=2'15+2000Z4 r=1'30+3x1000Z4 r=1'15)R=3'Z1",
      mas_vol: "2x(3400Z4 r=3'30+2200Z4 r=2'15+3x1100Z4 r=1'45)R=4'Z1",
    });
  });
});

describe("el validador tumba lo que salía antes", () => {
  it("−dens 11x500 (sube el volumen y no toca el descanso)", () => {
    const c = validarVariante(A, "11x500Z4 r=1'", "menos_dens", "carrera", "Z4");
    expect(c.ok).toBe(false);
    expect(c.motivos.join(" ")).toMatch(/volumen cambia/);
  });
  it("+dens 9x600 (más volumen, mismo descanso)", () => {
    expect(validarVariante(A, "9x600Z4 r=1'", "mas_dens", "carrera", "Z4").ok).toBe(false);
  });
  it("+dens 3x1000→2x1500 con el MISMO descanso de la corta no es lo que pide (el de la larga sí)", () => {
    const alt = alternativasDeDensidad(B, "carrera", "Z4", "mas_dens");
    const juntar = alt.validas.find((v) => v.via === "juntar")!;
    expect(juntar.texto).toBe("2x(3000Z4 r=3'+2000Z4 r=2'+2x1500Z4 r=1'45)R=4'Z1");
  });
  it("el volumen se queda en ±5–15 %: 8x500 (−20 %) y 12x500 (+20 %) no valen", () => {
    expect(validarVariante(A, "8x500Z4 r=1'", "menos_vol", "carrera", "Z4").ok).toBe(false);
    expect(validarVariante(A, "12x500Z4 r=1'", "mas_vol", "carrera", "Z4").ok).toBe(false);
    expect(validarVariante("20x200Z4 r=30\"", "23x200Z4 r=30\"", "mas_vol", "carrera", "Z4").ok).toBe(true); // +15 %
  });
  it("cambiar la zona no vale", () => {
    expect(validarVariante(A, "9x500Z3 r=1'", "menos_vol", "carrera", "Z4").ok).toBe(false);
  });
  it("una distancia no redonda no vale", () => {
    // Carrera: múltiplos de 100.
    expect(validarVariante(A, "10x450Z4 r=1'", "menos_vol", "carrera", "Z4").ok).toBe(false);
    expect(validarVariante(A, "9x500Z4 r=1'", "menos_vol", "carrera", "Z4").ok).toBe(true);
    // Agua: de la piscina.
    expect(validarVariante("10x500Z4 r=1'", "10x450Z4 r=1'", "menos_vol", "natacion", "Z4").ok).toBe(true);
    expect(validarVariante("10x500Z4 r=1'", "10x440Z4 r=1'", "menos_vol", "natacion", "Z4").ok).toBe(false);
  });
});

describe("todas las variantes que salen pasan el validador y son distintas", () => {
  const casos: Array<[string, "carrera" | "natacion" | "ciclismo"]> = [
    [A, "carrera"],
    [B, "carrera"],
    ["8x400Z4 r=1'30", "natacion"],
    ["5x6'Z4 r=3'", "ciclismo"],
    ["3x10'Z4 r=5'", "ciclismo"],
    ["4x(5x200Z4 r=30\")R=2'", "natacion"],
  ];
  for (const [t, d] of casos) {
    it(`${d} ${t}`, () => {
      const r = variantesDelPeldano(t, d, "Z4");
      const vistos = new Set<string>([t]);
      for (const c of COLUMNAS_DE_VARIANTE) {
        const x = r[c];
        expect(x.ok, `${c}: ${x.ok ? "" : x.motivo}`).toBe(true);
        if (!x.ok) continue;
        expect(validarVariante(t, x.variante.texto, c, d, "Z4").ok).toBe(true);
        expect(vistos.has(x.variante.texto)).toBe(false);
        vistos.add(x.variante.texto);
      }
    });
  }
});

describe("densidad: descansos o juntar/partir (su respuesta del 20-dic)", () => {
  it("caso A: +dens acorta el descanso o junta (5x1000 con el descanso de la larga)", () => {
    const alt = alternativasDeDensidad(A, "carrera", "Z4", "mas_dens");
    expect(alt.validas.map((v) => [v.via, v.texto])).toEqual([
      ["descansos", '10x500Z4 r=45"'],
      ["juntar", "5x1000Z4 r=1'30"],
    ]);
  });
  it("caso A: −dens alarga el descanso o parte (20x250 con el descanso en proporción)", () => {
    const alt = alternativasDeDensidad(A, "carrera", "Z4", "menos_dens");
    expect(alt.validas.map((v) => [v.via, v.texto])).toEqual([
      ["descansos", "10x500Z4 r=1'15"],
      ["partir", '20x250Z4 r=40"'],
    ]);
  });
  it("el volumen no cambia en ninguna de las dos formas", () => {
    for (const col of ["mas_dens", "menos_dens"] as const) {
      for (const v of alternativasDeDensidad(B, "carrera", "Z4", col).validas) expect(v.medida.volumen).toBe(16000);
    }
  });
  it("sin descansos en tiempo, la densidad sale por juntar o partir", () => {
    const alt = alternativasDeDensidad("6x1000Z4", "carrera", "Z4", "mas_dens");
    expect(alt.validas).toEqual([]); // sin descanso, juntar no cambia la densidad: no se ofrece
  });
  it("partir no pasa de 29 repeticiones", () => {
    const alt = alternativasDeDensidad("16x400Z4 r=1'", "carrera", "Z4", "menos_dens");
    expect(alt.validas.map((v) => v.via)).toEqual(["descansos"]);
  });
});

describe("la rejilla de descansos", () => {
  it("redondea a 15\" desde el minuto y a 5\" por debajo, y siempre se mueve", () => {
    expect(descansoRedondo(45, 60)).toBe(45);
    expect(descansoRedondo(67.5, 90)).toBe(75);
    expect(descansoRedondo(112.5, 90)).toBe(105);
    expect(descansoRedondo(60, 60)).toBe(75); // pedido igual: un paso de la rejilla
  });
});

describe("volumen en tres casillas reales (20-dic)", () => {
  it("bici `R’:` de una sola pieza: 13x2’ → 12x2’ / 14x2’ con el descanso intacto", () => {
    const r = textos("13x2’ PZ4 en llano. R’:2’PZ1", "ciclismo");
    expect(r.menos_vol).toBe("12x2’ PZ4 en llano. R’:2’PZ1");
    expect(r.mas_vol).toBe("14x2’ PZ4 en llano. R’:2’PZ1");
  });
  it("dos piezas que no caben en proporción: ±1 repetición en una sola (antes ±15,9 %)", () => {
    const t = "2x(3x800Z5 r=3’ +4x500Z5 r=1’)r=3’";
    const r = variantesDelPeldano(t, "carrera", "Z5");
    expect(r.menos_vol.ok && r.menos_vol.variante.texto).toBe("2x(3x800Z5 r=3’ +3x500Z5 r=1’)r=3’");
    expect(r.mas_vol.ok && r.mas_vol.variante.texto).toBe("2x(3x800Z5 r=3’ +5x500Z5 r=1’)r=3’");
  });
  it("la `R=` de un Nx de una pieza se escala con ella y la densidad se queda", () => {
    const t = "2x7’ Z5 R=5’Z1";
    const r = variantesDelPeldano(t, "carrera", "Z5");
    expect(r.menos_vol.ok && r.menos_vol.variante.texto).toBe("2x6’ Z5 R=4’15Z1");
    expect(r.mas_vol.ok && r.mas_vol.variante.texto).toBe("2x8’ Z5 R=5’45Z1");
    for (const c of ["menos_vol", "mas_vol"] as const) {
      const x = r[c];
      expect(x.ok && validarVariante(t, x.variante.texto, c, "carrera", "Z5").ok).toBe(true);
    }
  });
});
