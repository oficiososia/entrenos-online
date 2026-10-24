/**
 * `formaPrevista` (lib/actividades/metrics.ts): la ÚNICA proyección de CTL/ATL/TSB.
 * Lo que fija: arranca en el DÍA DEL ANCLA (nunca en el borde del plan), lo
 * anterior al ancla es la serie real, un día sin carga es descanso, y la
 * semana se lee en su domingo.
 */
import { describe, expect, it } from "vitest";

import { ALPHA_ATL, ALPHA_CTL, pasoEwma } from "@/lib/planning/doctrina-carga";
import { formaPrevista, type AnclaDeForma } from "./metrics";

/** La recursión a mano, día a día, para comparar. */
function aMano(ctl: number, atl: number, cargas: number[]) {
  const out: Array<{ ctl: number; atl: number; tsb: number }> = [];
  for (const c of cargas) {
    ctl = pasoEwma(ctl, c, ALPHA_CTL);
    atl = pasoEwma(atl, c, ALPHA_ATL);
    out.push({ ctl, atl, tsb: ctl - atl });
  }
  return out;
}

describe("formaPrevista", () => {
  const ancla: AnclaDeForma = { fecha: "2026-10-15", ctl: 40, atl: 55 };

  it("proyecta desde el DÍA DEL ANCLA: los días entre hoy y el inicio del plan cuentan", () => {
    // Ancla el jueves 15; el plan empieza el lunes 19. Se entrena el 16, 17 y 18.
    const carga = new Map([
      ["2026-10-16", 100],
      ["2026-10-17", 100],
      ["2026-10-18", 100],
      ["2026-10-19", 60],
    ]);
    const forma = formaPrevista(ancla, carga, "2026-10-19", "2026-10-19");
    expect(forma).toHaveLength(1);
    const esperado = aMano(40, 55, [100, 100, 100, 60]).at(-1)!;
    expect(forma[0]!.ctl).toBeCloseTo(esperado.ctl, 10);
    expect(forma[0]!.atl).toBeCloseTo(esperado.atl, 10);
    expect(forma[0]!.origen).toBe("prevista");
    // Y NO es reiniciar en el borde del plan con el ancla (el fallo de antes).
    const reiniciado = aMano(40, 55, [60]).at(-1)!;
    expect(Math.abs(forma[0]!.tsb - reiniciado.tsb)).toBeGreaterThan(5);
  });

  it("un plan YA empezado: sus días pasados son la serie real, y lo de después sigue del ancla", () => {
    const conPasado: AnclaDeForma = {
      ...ancla,
      pasado: [
        { fecha: "2026-10-12", ctl: 38, atl: 30 },
        { fecha: "2026-10-13", ctl: 38.5, atl: 40 },
        { fecha: "2026-10-14", ctl: 39.2, atl: 48 },
      ],
    };
    const forma = formaPrevista(conPasado, new Map(), "2026-10-12", "2026-10-18");
    expect(forma.map((p) => p.fecha)).toEqual([
      "2026-10-12",
      "2026-10-13",
      "2026-10-14",
      "2026-10-15",
      "2026-10-16",
      "2026-10-17",
      "2026-10-18",
    ]);
    expect(forma.slice(0, 4).every((p) => p.origen === "real")).toBe(true);
    expect(forma[0]).toMatchObject({ ctl: 38, atl: 30, tsb: 8 });
    expect(forma[3]).toMatchObject({ ctl: 40, atl: 55, tsb: -15 });
    // Del ancla en adelante, descanso (sin carga): la recursión desde 40/55.
    const esperado = aMano(40, 55, [0, 0, 0]);
    forma.slice(4).forEach((p, i) => expect(p.tsb).toBeCloseTo(esperado[i]!.tsb, 10));
  });

  it("sin la serie de antes, los días anteriores al ancla NO salen (no se inventan)", () => {
    const forma = formaPrevista(ancla, new Map(), "2026-10-12", "2026-10-16");
    expect(forma.map((p) => p.fecha)).toEqual(["2026-10-15", "2026-10-16"]);
  });

  it("la semana se lee en su domingo: la carga de toda la semana pesa, repartida en sus días", () => {
    const lunes = "2026-10-19";
    const dias = Array.from({ length: 7 }, (_, i) => `2026-10-${19 + i}`);
    const enUnDia = formaPrevista(ancla, new Map([[lunes, 700]]), lunes, "2026-10-25");
    const repartida = formaPrevista(ancla, new Map(dias.map((d) => [d, 100])), lunes, "2026-10-25");
    expect(enUnDia.at(-1)!.fecha).toBe("2026-10-25");
    // Misma carga semanal, distinto día: el domingo NO da lo mismo (el ATL lo
    // nota) — la sesión cuenta en SU día, no repartida.
    expect(enUnDia.at(-1)!.tsb).not.toBeCloseTo(repartida.at(-1)!.tsb, 1);
    const esperado = aMano(40, 55, [0, 0, 0, 700, 0, 0, 0, 0, 0, 0]).at(-1)!;
    expect(enUnDia.at(-1)!.tsb).toBeCloseTo(esperado.tsb, 10);
  });

  it("cargas no finitas o negativas son descanso; una ventana al revés no da nada", () => {
    const a = formaPrevista(ancla, new Map([["2026-10-16", Number.NaN], ["2026-10-17", -50]]), "2026-10-16", "2026-10-17");
    const b = formaPrevista(ancla, new Map(), "2026-10-16", "2026-10-17");
    expect(a).toEqual(b);
    expect(formaPrevista(ancla, new Map(), "2026-10-20", "2026-10-19")).toEqual([]);
  });
});
