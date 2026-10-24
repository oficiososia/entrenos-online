import { describe, expect, it } from "vitest";

import { computeMmp } from "./mmp";
import { combinarMmp, leerMmpGuardada, mmpDeVatios, VENTANAS_DE_PICOS_S } from "./mmp-guardada";

const constante = (w: number, s: number) => Array.from({ length: s }, () => w);

describe("mmpDeVatios — la serie a 1 s → lo que se guarda", () => {
  it("la misma cuenta que la curva (computeMmp), solo las duraciones con dato", () => {
    const watts = [...constante(200, 300), ...constante(300, 300)];
    const guardada = mmpDeVatios(watts);
    expect(guardada).toEqual({ "5": 300, "10": 300, "30": 300, "60": 300, "120": 300, "300": 300, "600": 250 });
    // Idéntica a lo que da computeMmp sobre el mismo stream y las mismas
    // ventanas (las de siempre de `mmp.ts` no son las mismas en las dos apps).
    const directa = computeMmp([{ activity_id: "x", start_date_local: "", bucket_s: 1, watts }], [...VENTANAS_DE_PICOS_S]);
    for (const p of directa.filter((x) => x.max_watts > 0)) expect(guardada?.[String(p.duration_s)]).toBe(p.max_watts);
  });

  it("llega a 3 h (las ventanas de la curva de picos)", () => {
    const g = mmpDeVatios(constante(180, 3 * 3600 + 5));
    expect(g?.["7200"]).toBe(180);
    expect(g?.["10800"]).toBe(180);
  });

  it("sin un vatio: null (no hay potencia, no es una MMP de ceros)", () => {
    expect(mmpDeVatios(constante(0, 600))).toBeNull();
    expect(mmpDeVatios([])).toBeNull();
    expect(mmpDeVatios([Number.NaN, Number.NaN])).toBeNull();
  });
});

describe("leerMmpGuardada — la forma estricta", () => {
  it("acepta segundos → vatios enteros positivos", () => {
    expect(leerMmpGuardada({ "5": 812, "1200": 281 })).toEqual({ "5": 812, "1200": 281 });
  });

  it("rechaza lo que no tiene la forma (y no lo arregla)", () => {
    for (const malo of [null, [], {}, { "5": 0 }, { "5": -1 }, { "5": 12.5 }, { "5": "812" }, { cinco: 812 }, { "0": 812 }, { "5": 99_999 }]) {
      expect(leerMmpGuardada(malo), JSON.stringify(malo)).toBeNull();
    }
  });
});

describe("combinarMmp — los streams y las MMP guardadas, el mejor por duración", () => {
  const base = computeMmp([{ activity_id: "strava-1", start_date_local: "2026-05-01T08:00:00Z", bucket_s: 1, watts: constante(250, 1200) }]);

  it("donde la guardada es mejor, gana ella con su actividad y su día; donde no, se queda la de los streams", () => {
    const c = combinarMmp(base, [{ activity_id: "tp-1", start_date_local: "2026-05-09T00:00:00+00:00", mmp: { "5": 700, "1200": 240 } }]);
    const p = (s: number) => c.find((x) => x.duration_s === s)!;
    expect(p(5)).toMatchObject({ max_watts: 700, achieved_in_activity_id: "tp-1", achieved_at: "2026-05-09T00:00:00+00:00" });
    expect(p(1200)).toMatchObject({ max_watts: 250, achieved_in_activity_id: "strava-1" });
    // Una duración que la guardada no tiene (1 h) no se toca.
    expect(p(3600)).toEqual(base.find((x) => x.duration_s === 3600));
  });

  it("sin guardadas, la curva es EXACTAMENTE la de los streams", () => {
    expect(combinarMmp(base, [])).toEqual(base);
  });

  it("a igualdad se queda la de los streams", () => {
    const c = combinarMmp(base, [{ activity_id: "tp-1", start_date_local: "2026-05-09", mmp: { "60": 250 } }]);
    expect(c.find((x) => x.duration_s === 60)?.achieved_in_activity_id).toBe("strava-1");
  });

  it("solo guardadas (sin streams): la curva sale de ellas", () => {
    const vacia = computeMmp([]);
    const c = combinarMmp(vacia, [
      { activity_id: "tp-1", start_date_local: "2026-05-09", mmp: { "300": 280 } },
      { activity_id: "tp-2", start_date_local: "2026-05-10", mmp: { "300": 300, "1200": 260 } },
    ]);
    expect(c.find((x) => x.duration_s === 300)).toMatchObject({ max_watts: 300, achieved_in_activity_id: "tp-2", degraded: false });
    expect(c.find((x) => x.duration_s === 3600)?.max_watts).toBe(0);
  });
});
