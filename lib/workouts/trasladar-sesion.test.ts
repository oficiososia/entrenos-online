/**
 * Tests de `trasladarSesion` y `recortarSesion`: su sesión de texto en bici
 * (misma estructura, metros a tiempo con su ritmo, zonas al tope del destino)
 * y su carrera recortada (lo del medio que pasa del tope se quita; el
 * calentamiento y la vuelta a la calma se quedan). Puro.
 */
import { describe, expect, it } from "vitest";

import { parseWorkoutDescription } from "./parser";
import {
  PARAMETROS_DEL_TRASLADO,
  REGLAS_DEL_TRASLADO_Y_EL_RECORTE,
  ajustarAlDestino,
  duracionDelTexto,
  esTextoParcial,
  recortarSesion,
  redondearTiempoEstimado,
  ritmoDesdeZonas,
  trasladarSesion,
} from "./trasladar-sesion";

/** El hueco del grupo del 28-oct (Alejandro, tobillo izquierdo), tal cual está guardado. */
const SU_SESION = "Carrera\n12' Z1\n4x30\" Progresivos\n2x(3x100Z8 r=2')R=5'Z1\n2x2'Z6/2' suaves\n10' suaves";

/** Su ritmo de carrera: Z8 a 2:30/km, Z1 a 5:04/km. */
const SU_RITMO = (z: string | null) => (z === "Z8" ? 150 : z === "Z1" ? 304 : null);

describe("trasladarSesion — su misma sesión en bici", () => {
  it("el caso del 28-oct: la misma estructura, el 3x100 Z8 pasa a segundos con su ritmo", () => {
    const t = trasladarSesion(SU_SESION, { desde: "carrera", a: "ciclismo", ritmo: SU_RITMO })!;
    expect(t.texto).toBe("Ciclismo\n12' Z1\n4x30\" Progresivos\n2x(3x15\"Z8 r=2')R=5'Z1\n2x2'Z6/2' suaves\n10' suaves");
    expect(t.ritmo).toBe("suyo");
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

  it("trasladar solo traslada: las zonas se quedan (el tope del destino lo pone `ajustarAlDestino`)", () => {
    const t = trasladarSesion(SU_SESION, { desde: "carrera", a: "ciclismo", ritmo: SU_RITMO })!;
    expect(t.texto).toContain("3x15\"Z8");
    expect(t.texto).toContain("2x2'Z6/2'");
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

describe("recortarSesion — la batería del 2-nov: tope de duración, textos parciales y esfuerzos al máximo", () => {
  it("con `topeS`, su texto entero se baja en proporción hasta el tope de duración", () => {
    const r = recortarSesion("Carrera\n65'Z1", { disciplina: "carrera", tope: null, factor: 1, duracionS: 3900, topeS: 1800 })!;
    expect(r).toMatchObject({ texto: "Carrera\n30'Z1", duracionS: 1800, enProporcion: true });
  });

  it("un texto que solo dice la serie (la sesión dura más que él) no se encoge: baja el tiempo de la sesión", () => {
    const r = recortarSesion('Ciclismo\n2x(6x10" ALL OUT)', { disciplina: "ciclismo", tope: null, factor: 0.5, duracionS: 5160 })!;
    expect(r).toMatchObject({ texto: 'Ciclismo\n2x(6x10" ALL OUT)', duracionS: 2700, quitados: [], enProporcion: true });
  });

  it("un trozo al máximo sin zona (ALL OUT) pasa cualquier tope: se quita como un Z8", () => {
    const r = recortarSesion(`Ciclismo\n15'Z1 2x(6x10" ALL OUT) 10'Z1`, { disciplina: "ciclismo", tope: "Z2", factor: 1, duracionS: 3600 })!;
    expect(r.quitados).toEqual(['2x(6x10" ALL OUT)']);
    expect(r.texto).toBe("Ciclismo\n15'Z1 10'Z1");
  });
});

describe("duracionDelTexto y esTextoParcial", () => {
  it("lo que dura su texto (los metros con su ritmo) y si es solo la serie de una sesión más larga", () => {
    expect(duracionDelTexto("Carrera\n40'Z1", "carrera")).toBe(2400);
    expect(duracionDelTexto('Ciclismo\n2x(6x10" ALL OUT)', "ciclismo")).toBe(120);
    expect(esTextoParcial(120, 5160)).toBe(true);
    expect(esTextoParcial(3700, 3690)).toBe(false);
    expect(esTextoParcial(120, null)).toBe(false);
  });
});

describe("ajustarAlDestino — el tope del destino QUITA la pieza y lo suave se junta (rondas 2-3)", () => {
  const EN_BICI = "Ciclismo\n12' Z1\n4x30\" Progresivos\n2x(3x15\"Z8 r=2')R=5'Z1\n2x2'Z6/2' suaves\n10' suaves";
  const BICI_S = 720 + 120 + 2 * (3 * 135 + 300) + 480 + 600;
  const igual = { factorSuave: 1, factorCalidad: 1, zonaDeRelleno: "Z1" };

  it("lo que pasa del tope se quita (nunca `3x15\"Z2`) y el hueco se completa en suave antes de la vuelta a la calma", () => {
    const a = ajustarAlDestino(EN_BICI, { disciplina: "ciclismo", tope: "Z2", duracionDeLaSesionS: BICI_S, ...igual });
    if ("noCabe" in a) throw new Error(a.noCabe);
    expect(a.quitados).toEqual(["2x(3x15\"Z8 r=2')R=5'Z1", "2x2'Z6/2' suaves"]);
    expect(a.texto).toBe("Ciclismo\n12' Z1\n4x30\" Progresivos\n32' Z1\n10' suaves");
    expect(Math.abs(a.duracionS - BICI_S)).toBeLessThanOrEqual(60);
  });

  it("si no queda nada por debajo del tope, no cabe", () => {
    const a = ajustarAlDestino('Carrera\n2x(6x10" ALL OUT)', { disciplina: "carrera", tope: "Z2", duracionDeLaSesionS: 5160, ...igual });
    expect(a).toEqual({ noCabe: "no queda nada por debajo de Z2" });
  });

  it("tras quitar y completar, lo suave seguido de la misma zona se junta; «10' suaves» se queda aparte", () => {
    expect(ajustarAlDestino("Carrera\n20'Z1 3x10'Z3/3'Z1 10'Z1", { disciplina: "carrera", tope: "Z2", duracionDeLaSesionS: 4140, ...igual })).toMatchObject({ texto: "Carrera\n69'Z1", duracionS: 4140 });
    expect(ajustarAlDestino("Carrera\n20'Z1 3x10'Z3/3'Z1 10' suaves", { disciplina: "carrera", tope: "Z2", duracionDeLaSesionS: 4140, ...igual })).toMatchObject({ texto: "Carrera\n59'Z1 10' suaves" });
  });
});

describe("ajustarAlDestino — la investigación del 2-nov (docs/investigacion/lesion-traslado-y-recorte.md §5.1)", () => {
  const R = REGLAS_DEL_TRASLADO_Y_EL_RECORTE;
  const biciACarrera = { factorSuave: R.biciACarrera, factorCalidad: R.biciACarrera, zonaDeRelleno: "Z1", sprints: R.sprintsDeBiciACarrera };
  const carreraABici = { factorSuave: R.carreraABiciSuave, factorCalidad: R.carreraABiciCalidad, zonaDeRelleno: "Z1" };

  it("C1 · bici → carrera ×0,5 también en series: el trozo y su zona se quedan, salen repeticiones enteras", () => {
    const a = ajustarAlDestino("Carrera\n20'Z1 3x10'Z3/3'Z1 10'Z1", { disciplina: "carrera", tope: null, duracionDeLaSesionS: 4140, ...biciACarrera });
    if ("noCabe" in a) throw new Error(a.noCabe);
    expect(a.duracionS).toBeLessThanOrEqual(4140 * 0.5 * 1.1);
    expect(a.texto).toMatch(/x10'Z3/);
    expect(a.texto).not.toMatch(/3x10'Z3/);
  });

  it("C1 · los sprints máximos de bici no se corren al máximo: pasan a progresivos, al ×0,5 de la sesión", () => {
    const a = ajustarAlDestino('Carrera\n2x(6x10" ALL OUT)', { disciplina: "carrera", tope: null, duracionDeLaSesionS: 5160, ...biciACarrera });
    expect(a).toMatchObject({ texto: 'Carrera\n2x(6x10" progresivos)', duracionS: 2580 });
  });

  it("C1 · el tope de la sesión (1,10 × su carrera más larga de 30 días) manda sobre el factor", () => {
    const a = ajustarAlDestino("Carrera\n100'Z1", { disciplina: "carrera", tope: null, duracionDeLaSesionS: 6000, ...biciACarrera, topeS: 1980 });
    expect(a).toMatchObject({ texto: "Carrera\n33'Z1", duracionS: 1980 });
  });

  it("C2 · carrera → bici: lo suave ×2, la calidad ×1", () => {
    expect(ajustarAlDestino("Ciclismo\n65'Z1", { disciplina: "ciclismo", tope: null, duracionDeLaSesionS: 3900, ...carreraABici })).toMatchObject({ texto: "Ciclismo\n130'Z1", duracionS: 7800 });
    const EN_BICI = "Ciclismo\n12' Z1\n4x30\" Progresivos\n2x(3x15\"Z8 r=2')R=5'Z1\n2x2'Z6/2' suaves\n10' suaves";
    const a = ajustarAlDestino(EN_BICI, { disciplina: "ciclismo", tope: null, duracionDeLaSesionS: 3330, ...carreraABici });
    if ("noCabe" in a) throw new Error(a.noCabe);
    expect(a.texto).toBe("Ciclismo\n24' Z1\n4x30\" Progresivos\n2x(3x15\"Z8 r=2')R=5'Z1\n2x2'Z6/2' suaves\n20' suaves");
  });

  it("C2 · con un tope de duración en bici, el tope", () => {
    expect(ajustarAlDestino("Ciclismo\n65'Z1", { disciplina: "ciclismo", tope: null, duracionDeLaSesionS: 3900, ...carreraABici, topeS: 3600 })).toMatchObject({ texto: "Ciclismo\n60'Z1", duracionS: 3600 });
  });

  it("un texto parcial (solo la serie) conserva el tiempo de su sesión, al factor de lo suave", () => {
    expect(ajustarAlDestino('Carrera\n6x40" Progresivos', { disciplina: "carrera", tope: null, duracionDeLaSesionS: 3120, ...biciACarrera })).toMatchObject({ texto: 'Carrera\n6x40" Progresivos', duracionS: 1560 });
  });
});

describe("recortarSesion — C3, el orden del recorte (docs/investigacion/lesion-traslado-y-recorte.md §5.2)", () => {
  it("primero lo suave hasta su suelo, luego repeticiones enteras: «3x1'Z5» pasa a «2x1'Z5», no a «3x40\"Z5»", () => {
    const r = recortarSesion("Carrera\n10'Z1 3x1'Z5/2'Z1 10'Z1", { disciplina: "carrera", tope: null, factor: 1, duracionS: 1740, topeS: 900 })!;
    expect(r.texto).toBe("Carrera\n5'Z1 2x1'Z5/2'Z1 5'Z1");
  });

  it("solo con una repetición que aún no cabe, se acortan trozo y pausa en proporción, nunca por debajo de 1′ en Z5", () => {
    const r = recortarSesion("Carrera\n5'Z1 1x6'Z5/3'Z1 5'Z1", { disciplina: "carrera", tope: null, factor: 1, duracionS: 1140, topeS: 900 })!;
    expect(r.texto).toBe("Carrera\n5'Z1 1x3'Z5/2'Z1 5'Z1");
    const suelo = recortarSesion("Carrera\n5'Z1 1x6'Z5/3'Z1 5'Z1", { disciplina: "carrera", tope: null, factor: 1, duracionS: 1140, topeS: 660 })!;
    expect(suelo.texto).toMatch(/1x1'Z5\//);
  });

  it("en andar-correr (vuelta que limita el tiempo), Z4-Z5 pasan a Z1-Z2", () => {
    const r = recortarSesion("Carrera\n10'Z1 3x3'Z4/2'Z1 10'Z1", { disciplina: "carrera", tope: null, factor: 0.5, duracionS: 2100, andarCorrer: true })!;
    expect(r.texto).not.toMatch(/Z4|Z5/);
    expect(r.zona).toBe("Z1");
  });
});
