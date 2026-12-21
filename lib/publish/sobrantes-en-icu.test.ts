import { describe, expect, it } from "vitest";

import { asignacionesEnIcu, sobrantesEnIcu } from "./sobrantes-en-icu";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";
const HOY = "2026-12-21";

const ev = (id: number, ext: string | null, fecha = "2026-12-22T00:00:00") => ({ id, external_id: ext, start_date_local: fecha });

describe("sobrantesEnIcu", () => {
  it("quita la sesión borrada del plan y deja la que sigue", () => {
    const r = sobrantesEnIcu({
      enIcu: [ev(1, `eo-${A}`), ev(2, `eo-${B}`)],
      publicados: [`eo-${A}`],
      fallidas: [],
      existentes: new Set([A]),
      hoy: HOY,
    });
    expect(r).toEqual([{ id: 2, external_id: `eo-${B}` }]);
  });

  it("no toca lo que no es nuestro, lo pasado ni lo que existe en otra semana", () => {
    const r = sobrantesEnIcu({
      enIcu: [ev(1, null), ev(2, "zwift-123"), ev(3, `eo-${B}`, "2026-12-20T07:00:00"), ev(4, `eo-${C}`), ev(5, "eo-no-es-uuid")],
      publicados: [],
      fallidas: [],
      existentes: new Set([C]),
      hoy: HOY,
    });
    expect(r).toEqual([]);
  });

  it("una sesión que hoy no se pudo componer sigue en el plan: no se quita", () => {
    const r = sobrantesEnIcu({ enIcu: [ev(1, `eo-${A}`)], publicados: [], fallidas: [A], existentes: new Set(), hoy: HOY });
    expect(r).toEqual([]);
  });

  it("un brick que cambia de tramos: el tramo de más y el evento entero de antes sobran", () => {
    const r = sobrantesEnIcu({
      enIcu: [ev(1, `eo-${A}`), ev(2, `eo-${A}-t1`), ev(3, `eo-${A}-t2`), ev(4, `eo-${A}-t3`)],
      publicados: [`eo-${A}-t1`, `eo-${A}-t2`],
      fallidas: [],
      existentes: new Set([A]),
      hoy: HOY,
    });
    expect(r.map((x) => x.id)).toEqual([1, 4]);
  });

  it("asignacionesEnIcu: solo las nuestras con uuid, sin repetir", () => {
    expect(asignacionesEnIcu([ev(1, `eo-${A}-t1`), ev(2, `eo-${A}-t2`), ev(3, "eo-x"), ev(4, null)])).toEqual([A]);
  });
});
