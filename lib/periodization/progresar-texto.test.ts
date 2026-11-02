import { describe, expect, it } from "vitest";

import { partirLibre } from "./disciplina-del-libre";
import {
  cambiarElTrozo,
  duracionDelRodajeLargo,
  enlazarTextoASuPeldano,
  esCalidad,
  esRodaje,
  esSerieSinZona,
  progresarTexto,
  respetaSusZonas,
  SUBIDA_DEL_RODAJE_LARGO,
  zonasEscritas,
} from "./progresar-texto";
import { caeEnSuTecho } from "./progresar-por-tendencia";

/**
 * La semana REAL del grupo (19-oct-2026, 14 huecos, 12 de texto de TP): con
 * «Progresar» antes del 25-oct todos los textos se copiaban idénticos. Su
 * decisión: los rodajes Z1 largos suben, los cortos se copian; lo demás sube
 * por su palanca si el lector lo lee entero. El umbral y la subida de los
 * largos están MEDIDOS en su histórico (25-oct): bici desde 130’ a +15’,
 * carrera desde 60’ a +5’, el nado no sube por duración.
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

  it("los rodajes cortos se copian igual: carrera 40’, bici 90’ y 120’ (su rodaje normal), el rodillo 4x22’ y el nado de 60’", () => {
    for (const [disciplina, texto, duracionS] of [
      ["carrera", "40'Z1", 2400],
      ["ciclismo", "90'Z1", 5400],
      ["ciclismo", "120'Z1", 7200],
      ["ciclismo", "4x22' faciles.", 6000],
      ["natacion", "60'Z1", 3600],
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
  it("dos semanas de carga desde la base suben dos pasos (170’ → 195’, en su grano de 15’)", () => {
    expect(progresarTexto({ ...base, pasos: 2, texto: "170'Z1", disciplina: "ciclismo", duracionS: 10200 }).texto).toBe("195'Z1");
  });

  it("su escalera medida: la bici sube +15’ (135→150, 150→165, 210→225) y la carrera +5’ (60→65, 85→90)", () => {
    for (const [disciplina, de, a] of [
      ["ciclismo", 135, 150],
      ["ciclismo", 150, 165],
      ["ciclismo", 210, 225],
      ["carrera", 60, 65],
      ["carrera", 85, 90],
    ] as const) {
      const r = progresarTexto({ ...base, texto: `${de}'Z1`, disciplina, duracionS: de * 60 });
      expect(r).toMatchObject({ texto: `${a}'Z1`, motivo: "sube_rodaje_largo", duracionS: a * 60 });
    }
  });

  it("descarga y cero pasos: se copia igual, y lo dice", () => {
    expect(progresarTexto({ ...base, descarga: true, texto: "170'Z1", disciplina: "ciclismo" }).motivo).toBe("descarga");
    expect(progresarTexto({ ...base, pasos: 0, texto: "170'Z1", disciplina: "ciclismo" }).motivo).toBe("base");
  });

  it("en el afinamiento el rodaje largo no sube; en las fases de carga sube igual (sin señal por fase)", () => {
    expect(progresarTexto({ ...base, fase: "taper", texto: "170'Z1", disciplina: "ciclismo" }).motivo).toBe("fase_sin_subida");
    for (const fase of ["base", "build", "peak", "maintenance"] as const) {
      expect(progresarTexto({ ...base, fase, texto: "170'Z1", disciplina: "ciclismo" }).texto).toBe("180'Z1");
    }
  });

  it("el umbral es un parámetro: con la carrera desde 30’, el de 40’ también sube", () => {
    const r = progresarTexto({
      ...base,
      texto: "40'Z1",
      disciplina: "carrera",
      parametros: { rodajeLargoDesdeS: { ciclismo: 7800, carrera: 1800, natacion: null } },
    });
    expect(r).toMatchObject({ cambia: true, motivo: "sube_rodaje_largo" });
  });

  it("la duración del rodaje cae SIEMPRE en la banda medida (+5-17 %) por paso, en minutos enteros", () => {
    const s = SUBIDA_DEL_RODAJE_LARGO;
    for (const grano of [s.granoS.ciclismo, s.granoS.carrera]) {
      for (const min of [30, 40, 47, 65, 90, 125, 170, 240]) {
        const v = min * 60;
        const d = duracionDelRodajeLargo(v, 1, s.porFase.base, s, grano);
        expect(d / v - 1).toBeGreaterThanOrEqual(s.min - 1e-9);
        expect(d / v - 1).toBeLessThanOrEqual(s.max + 1e-9);
        expect(d % 60).toBe(0);
      }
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

describe("progresarTexto — IMPACTO: la calidad sube también (decisión del 29-oct-2026)", () => {
  // La semana del 26-oct de Adarraga (CARGA) duplicada a la del 2-nov (IMPACTO).
  const MIERCOLES = `12' Z1\n4x30" Progresivos\n2x(3x100Z8 r=2')R=5'Z1\n2x2'Z6/2' suaves\n10' suaves`;
  const NADO_VIERNES = `2x400/20" 100Z1-100 (puños-ok-manos-prog)-100Z1-100RESC C3-C5.\n2x200/15" AL 75Z1-25PROG\n2x100/15" 5CL PROOG - 5CLZ1\n-----\n3x\n4x25/15"Z8\n2x100/10" BR\n4x25/10" PN pos.\n200 TUBO pa\n-----\n200Z1`;
  const impacto = { ...base, impacto: true };

  it("las series sin zona son calidad, no rodaje: `esSerieSinZona` y `esCalidad`", () => {
    expect(esSerieSinZona(`2x(6x10" ALL OUT)`, "ciclismo")).toBe(true);
    expect(esSerieSinZona(`6x40" Progresivos`, "carrera")).toBe(true);
    // Un rodaje partido en minutos, un rodaje de una pieza y un nado no lo son.
    expect(esSerieSinZona("4x22' faciles.", "ciclismo")).toBe(false);
    expect(esSerieSinZona("45'Z1", "carrera")).toBe(false);
    expect(esSerieSinZona(`8x50/10" Z1`, "natacion")).toBe(false);
    expect(esCalidad(`6x40" Progresivos`, "carrera")).toBe(true);
    expect(esCalidad("45'Z1", "carrera")).toBe(false);
    expect(esCalidad(MIERCOLES, "carrera")).toBe(true);
  });

  it("en IMPACTO las series sin zona suben por su palanca; en CARGA se copian como antes", () => {
    const bici = { texto: `2x(6x10" ALL OUT)`, disciplina: "ciclismo" as const, duracionS: 5160 };
    // Una vuelta más (3x) es +50 % de lo que lee el lector, sobre su techo (+25 %): una repetición dentro (2-nov-2026).
    expect(progresarTexto({ ...impacto, ...bici })).toMatchObject({ texto: `2x(7x10" ALL OUT)`, cambia: true, motivo: "sube_palanca", duracionS: 5180 });
    expect(progresarTexto({ ...base, ...bici })).toMatchObject({ texto: bici.texto, cambia: false, motivo: "rodaje_corto" });
    const rectas = { texto: `6x40" Progresivos`, disciplina: "carrera" as const, duracionS: 3120 };
    expect(progresarTexto({ ...impacto, ...rectas })).toMatchObject({ texto: `7x40" Progresivos`, motivo: "sube_palanca", duracionS: 3160 });
    expect(progresarTexto({ ...base, ...rectas })).toMatchObject({ cambia: false, motivo: "rodaje_corto" });
  });

  it("en IMPACTO una sesión de varias piezas sube por su parte MÁS ALTA (la Z8, no la Z6); en CARGA, meseta", () => {
    const r = progresarTexto({ ...impacto, texto: MIERCOLES, disciplina: "carrera", duracionS: 3690 });
    expect(r).toMatchObject({ cambia: true, motivo: "sube_palanca" });
    expect(r.texto).toBe(MIERCOLES.replace("2x(3x100Z8", "3x(3x100Z8"));
    // El lector no mide en tiempo 3x100 (metros sin ritmo): la duración no se inventa.
    expect(r.duracionS).toBe(3690);
    expect(progresarTexto({ ...base, texto: MIERCOLES, disciplina: "carrera", duracionS: 3690 })).toMatchObject({ texto: MIERCOLES, cambia: false, motivo: "meseta" });
  });

  it("en IMPACTO un nado sube por su calidad más alta dentro de su techo: una vuelta más (+600 m, +18 %) lo pasa; una repetición de la Z8 en cada vuelta", () => {
    const r = progresarTexto({ ...impacto, texto: NADO_VIERNES, disciplina: "natacion", duracionS: 3374, distanciaM: 3400 });
    expect(r).toMatchObject({ cambia: true, motivo: "sube_palanca" });
    expect(r.texto).toBe(NADO_VIERNES.replace(`4x25/15"Z8`, `5x25/15"Z8`));
    // 25 m más en cada una de sus 3 vueltas, al ritmo de la sesión.
    expect(r.distanciaM).toBe(3475);
    expect(r.duracionS).toBe(Math.round((3374 * 3475) / 3400));
    expect(progresarTexto({ ...base, texto: NADO_VIERNES, disciplina: "natacion", duracionS: 3374, distanciaM: 3400 })).toMatchObject({ cambia: false, motivo: "dosis_sin_medir" });
  });

  it("lo que ninguna parte deja medir se copia con su motivo; la descarga y los rodajes no cambian por ser IMPACTO", () => {
    const tecnica = `2x\n500 LOCOMOTOR Z2-Z1. BR PA\n4x50/10" tubo (nado perfecto) PROG 1-4\n-----\n200 Z1`;
    expect(progresarTexto({ ...impacto, texto: tecnica, disciplina: "natacion" })).toMatchObject({ cambia: false, motivo: "dosis_sin_medir" });
    expect(progresarTexto({ ...impacto, descarga: true, texto: `6x40" Progresivos`, disciplina: "carrera" })).toMatchObject({ cambia: false, motivo: "descarga" });
    expect(progresarTexto({ ...impacto, texto: "45'Z1", disciplina: "carrera", duracionS: 2700 })).toMatchObject({ cambia: false, motivo: "rodaje_corto" });
    expect(progresarTexto({ ...impacto, texto: "170'Z1", disciplina: "ciclismo", duracionS: 10200 })).toMatchObject({ texto: "180'Z1", motivo: "sube_rodaje_largo" });
  });

  it("un nado que sube una repetición mueve también su duración y su distancia (antes se quedaban)", () => {
    const r = progresarTexto({ ...base, texto: `12x75/10" Z2`, disciplina: "natacion", duracionS: 900, distanciaM: 900 });
    expect(r).toMatchObject({ texto: `13x75/10" Z2`, distanciaM: 975, duracionS: 975 });
  });
});

describe("cambiarElTrozo — el trozo de la serie principal de un nado", () => {
  it("con salida, la salida en proporción y en su grano de 5\"", () => {
    const r = cambiarElTrozo({ texto: "10x100 C/1'40 Z3", disciplina: "natacion", sentido: 1, duracionS: 1000, distanciaM: 1000 });
    expect(r?.valor).toBe(100);
    expect(r?.cambio?.texto).toBe("10x125 C/2'05 Z3");
    expect(r?.cambio?.distanciaM).toBe(1250);
  });

  it("de 25 no se baja", () => {
    const r = cambiarElTrozo({ texto: "8x25 Z6/20\"", disciplina: "natacion", sentido: -1 });
    expect(r?.valor).toBe(25);
    expect(r?.cambio).toBeNull();
  });

  it("un nado de una pieza no tiene trozo", () => {
    expect(cambiarElTrozo({ texto: "2000 Z1", disciplina: "natacion", sentido: 1 })).toBeNull();
  });
});

describe("la palanca no rompe su techo, y una sesión suave no cambia de zonas (2-nov-2026)", () => {
  it("una palanca que salta por encima de su techo medido no se da (nado 2X → 3X, +50 %)", () => {
    const n = `2X 1400Z1 4x200/15" Z2`;
    const r = progresarTexto({ ...base, texto: n, disciplina: "natacion", duracionS: 3826, distanciaM: 4400 });
    expect(r.texto).not.toContain("3X");
    expect(caeEnSuTecho(n, r.texto, "natacion")).toBe(true);
  });
  it("tampoco en IMPACTO: 3x(3x20\") → 4x(…) es +33 % en bici corta (techo +25 %)", () => {
    const n = `3x(3x20" al 100% R’=3’ ) R’=5’Z1`;
    const r = progresarTexto({ ...base, impacto: true, texto: n, disciplina: "ciclismo", duracionS: 8400 });
    expect(caeEnSuTecho(n, r.texto, "ciclismo")).toBe(true);
    const c = `3x(2'Z4-1'Z1-1'Z4-1'Z1-1'Z4-1'Z1) 4x(30"Z6-1'30 Z1)`;
    expect(caeEnSuTecho(c, progresarTexto({ ...base, impacto: true, texto: c, disciplina: "carrera", duracionS: 3720 }).texto, "carrera")).toBe(true);
  });
  it("las zonas que escribe un texto, también pegadas a los metros («25Z2»)", () => {
    expect(zonasEscritas("16'Z1 4x1'Z5/1'z1 10'Z1")).toEqual(["Z1", "Z5"]);
    expect(zonasEscritas(`12x75/10" 6/Z1 6/25Z1-25Z2-25Z1 pa`)).toEqual(["Z1", "Z2"]);
  });
  it("una sesión SUAVE no cambia sus zonas; la calidad sí puede cambiar de forma", () => {
    const suave = `6x100/10" 3Z1-1EST 6x100/10" AL 1- RESP C3/C5 1- PN 4 POS. 2x100/20" PROG 2x800 LOCOMOTOR Z1-Z2 200Z1`;
    expect(respetaSusZonas(suave, `4x200/10" TUBO BR pa 75Z1-25 MAX DESL. 400AL PA Z1 200Z1`, "natacion")).toBe(false);
    expect(respetaSusZonas(suave, `12x75/10" 6/Z1 6/25Z1-25Z2-25Z1 pa 200 Z1`, "natacion")).toBe(true);
    expect(respetaSusZonas("10'Z1 2x6' Z4/2' suave 10'Z1", "15'Z1 6x3' Z4/2' 5'Z1", "carrera")).toBe(true);
  });
  it("la calidad cambia de forma pero no de función: sus zonas de calidad (Z3 y más) se quedan (el juez ciego, 2-nov-2026)", () => {
    // Bici de IMPACTO Z4+Z5+Z6 → «5x5' Z4 EN SUBIDA» pierde su Z5 y su Z6.
    expect(respetaSusZonas("4x3'Z4 4x2'Z5 4x1' Z6", "5x5' Z4 EN SUBIDA", "ciclismo")).toBe(false);
    // El nado con su única serie Z4/Z6 no pasa a una técnica Z1.
    const conCalidad = `10x100/20" 2-Z1 2-AL 50 ESP/50Z1 ------ 2x 4x100/15"Z4 4x50/30"Z6 100 Z1 ------ 200Z1`;
    expect(respetaSusZonas(conCalidad, `4x200/10" TUBO BR pa 75Z1-25 MAX DESL. 3x 4x75/10" 25PM LAT 200Z1`, "natacion")).toBe(false);
    expect(respetaSusZonas("16'Z1 4x40\" PROG 10x1'Z5/1'Z1 10'Z1", "20'Z1 8x1'Z5/1'Z1 3x30\" 10'Z1", "carrera")).toBe(true);
  });
});
