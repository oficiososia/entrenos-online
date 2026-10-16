import { describe, expect, it } from "vitest";
import { corregirLasDosis } from "./dosis";
import { leerPedido } from "./leer-pedido";
import { CELDAS_ORACULO } from "@/lib/library/derivar/oraculo-fixture";
import { esDelEntrenador } from "@/lib/library/version-lineage";

describe("corregirLasDosis — la pieza de la IA, a SUS números", () => {
  it("ciclismo·Z4: `4x6’ PZ4 r=2’PZ2` → 7’ (lo más cercano de lo que él escribe)", () => {
    const r = corregirLasDosis("4x6’ PZ4 r=2’PZ2", "ciclismo", "Z4");
    expect(r.texto).toBe("4x7’ PZ4 r=2’PZ2");
    expect(r.correcciones).toEqual(["6' → 7': lo más cercano de lo que él escribe en ciclismo·Z4"]);
  });

  it("ciclismo·Z4: `3x5’ PZ4` también sale a 7’; y `55\"` a 1’ (su grano)", () => {
    expect(corregirLasDosis("3x5’ PZ4 r=2’PZ1", "ciclismo", "Z4").texto).toBe("3x7’ PZ4 r=2’PZ1");
    const r = corregirLasDosis("14x55\" PZ4 r=1’PZ1", "ciclismo", "Z4");
    expect(r.texto).toBe("14x1’ PZ4 r=1’PZ1");
    expect(r.correcciones[0]).toMatch(/su grano en ciclismo·Z4/);
  });

  it("si su pedido DIJO la pieza («tres series de 5 minutos»), se queda 5’", () => {
    const pedido = leerPedido("bici 1 h tres series de 5 minutos en zona 4");
    expect(pedido.serie?.trabajo).toBe(300);
    const r = corregirLasDosis("3x5’ PZ4 r=2’PZ1", "ciclismo", "Z4", null, pedido);
    expect(r.texto).toBe("3x5’ PZ4 r=2’PZ1");
    expect(r.correcciones).toEqual([]);
  });

  it("carrera·Z3: su vocabulario {2’, 6’, 7’, 8’, 40’, 80’} — 5’ → 6’", () => {
    const r = corregirLasDosis("4x5’Z3 r=1’Z1", "carrera", "Z3");
    expect(r.texto).toBe("4x6’Z3 r=1’Z1");
  });

  it("carrera·Z3: un 20’ sin bastantes suyas de esa magnitud no salta a 40’: se queda en su grano", () => {
    expect(corregirLasDosis("20’Z3", "carrera", "Z3").texto).toBe("20’Z3");
  });

  it("natación: la distancia a su grano de piscina (180 → 175); el descanso no se toca", () => {
    const r = corregirLasDosis("6x180Z4 r=100Z1", "natacion", "Z4");
    expect(r.texto).toBe("6x175Z4 r=100Z1");
    expect(r.correcciones).toEqual(["180 → 175: su grano en natacion·Z4"]);
  });

  it("los descansos no se tocan (son de descansos.ts)", () => {
    expect(corregirLasDosis("4x7’ PZ4 r=2’10\"PZ1", "ciclismo", "Z4").texto).toBe("4x7’ PZ4 r=2’10\"PZ1");
  });
});

describe("sus peldaños de N10 vuelven sin cambiar", () => {
  for (const c of CELDAS_ORACULO) {
    const n10 = c.niveles.find((n) => n.n === 10);
    const suyos = (n10?.peldanos ?? []).filter((p) => esDelEntrenador(p.src)).map((p) => p.t);
    if (suyos.length === 0) continue;
    it(`${c.disciplina}·${c.zona}·${c.objetivo}: ${suyos.length} peldaños, con su celda`, () => {
      for (const t of suyos) expect(corregirLasDosis(t, c.disciplina, c.zona, suyos).texto).toBe(t.trim());
    });
    it(`${c.disciplina}·${c.zona}·${c.objetivo}: y sin su celda (su disciplina·zona y su grano)`, () => {
      for (const t of suyos) expect(corregirLasDosis(t, c.disciplina, c.zona).texto).toBe(t.trim());
    });
  }
});
