/**
 * Tests de `trasladarSesion` y `recortarSesion`: su sesión de texto en bici
 * (misma estructura, metros a tiempo con su ritmo, zonas al tope del destino)
 * y su carrera recortada (lo del medio que pasa del tope se quita; el
 * calentamiento y la vuelta a la calma se quedan). Puro.
 */
import { describe, expect, it } from "vitest";

import { parseWorkoutDescription } from "./parser";
import { PARAMETROS_DEL_TRASLADO, recortarSesion, redondearTiempoEstimado, ritmoDesdeZonas, trasladarSesion } from "./trasladar-sesion";

/** El hueco del grupo del 28-oct (Alejandro, tobillo izquierdo), tal cual está guardado. */
const SU_SESION = "Carrera\n12' Z1\n4x30\" Progresivos\n2x(3x100Z8 r=2')R=5'Z1\n2x2'Z6/2' suaves\n10' suaves";

/** Su ritmo de carrera: Z8 a 2:30/km, Z1 a 5:04/km. */
const SU_RITMO = (z: string | null) => (z === "Z8" ? 150 : z === "Z1" ? 304 : null);

describe("trasladarSesion — su misma sesión en bici", () => {
  it("el caso del 28-oct: la misma estructura, el 3x100 Z8 pasa a segundos con su ritmo", () => {
    const t = trasladarSesion(SU_SESION, { desde: "carrera", a: "ciclismo", ritmo: SU_RITMO })!;
    expect(t.texto).toBe("Ciclismo\n12' Z1\n4x30\" Progresivos\n2x(3x15\"Z8 r=2')R=5'Z1\n2x2'Z6/2' suaves\n10' suaves");
    expect(t.ritmo).toBe("suyo");
    expect(t.alTope).toBe(false);
    expect(t.zona).toBe("Z8");
    // 12' + 2' + 2×(3×(15"+2')+5') + 2×(2'+2') + 10'
    expect(t.duracionS).toBe(720 + 120 + 2 * (3 * 135 + 300) + 480 + 600);
    // Lo lee el lector de notación: en bici, todo en tiempo.
    const p = parseWorkoutDescription(t.texto.split("\n").slice(1).join("\n"), "ciclismo");
    expect(p.status).toBe("parsed");
  });

  it("sin sus zonas, los metros con el ritmo de partida (parámetro a calibrar)", () => {
    const t = trasladarSesion(SU_SESION, { desde: "carrera", a: "ciclismo" })!;
    const z8 = PARAMETROS_DEL_TRASLADO.ritmoDeCarreraPorDefecto.Z8!;
    expect(t.ritmo).toBe("por_defecto");
    expect(t.texto).toContain(`3x${redondearTiempoEstimado(0.1 * z8)}"Z8`);
  });

  it("una zona por encima del tope del destino se baja al tope", () => {
    const t = trasladarSesion(SU_SESION, { desde: "carrera", a: "ciclismo", ritmo: SU_RITMO, topeEnDestino: "Z4" })!;
    expect(t.alTope).toBe(true);
    expect(t.texto).toContain("3x15\"Z4");
    expect(t.texto).toContain("2x2'Z4/2'");
    expect(t.texto).toContain("12' Z1");
  });

  it("los trozos largos en metros salen en minutos como él los escribe", () => {
    const t = trasladarSesion("15' Z1 6x1000Z4 r=200 10'", { desde: "carrera", a: "ciclismo" })!;
    expect(t.texto).toBe("Ciclismo\n15' Z1 6x4'30Z4 r=1'10 10'");
  });

  it("lo que no se lee entero no se traslada", () => {
    expect(trasladarSesion("rodaje por terreno ondulado", { desde: "carrera", a: "ciclismo" })).toBeNull();
    expect(trasladarSesion(SU_SESION, { desde: "carrera", a: "carrera" })).toBeNull();
  });
});

describe("recortarSesion — su carrera con el tope de la etapa", () => {
  it("el caso del 28-oct: se quitan el 3x100 Z8 y el 2x2' Z6; calentamiento, progresivos y vuelta se quedan", () => {
    const r = recortarSesion(SU_SESION, { disciplina: "carrera", tope: "Z2", factor: 1, duracionS: 3690 })!;
    expect(r.texto).toBe("Carrera\n12' Z1\n4x30\" Progresivos\n10' suaves");
    expect(r.quitados).toEqual(["2x(3x100Z8 r=2')R=5'Z1", "2x2'Z6/2' suaves"]);
    expect(r.duracionS).toBe(720 + 120 + 600);
    expect(r.zona).toBe("Z1");
  });

  it("con el factor de volumen, lo que queda se baja en proporción", () => {
    const r = recortarSesion(SU_SESION, { disciplina: "carrera", tope: "Z2", factor: 0.25, duracionS: 3600 })!;
    expect(r.enProporcion).toBe(true);
    expect(r.duracionS!).toBeLessThanOrEqual(960);
    expect(r.texto.startsWith("Carrera\n")).toBe(true);
  });

  it("si todo pasa del tope no queda nada", () => {
    expect(recortarSesion("2x(3x100Z8 r=2')", { disciplina: "carrera", tope: "Z2", factor: 1, duracionS: 1200 })).toBeNull();
  });
});

describe("ritmoDesdeZonas", () => {
  it("el punto medio de su banda", () => {
    const r = ritmoDesdeZonas([{ zoneCode: "Z1", label: "", low: 320, high: 290 }])!;
    expect(r("Z1")).toBe(305);
    expect(r("Z2")).toBeNull();
    expect(ritmoDesdeZonas([])).toBeNull();
  });
});
