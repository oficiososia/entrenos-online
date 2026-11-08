import { describe, expect, it } from "vitest";

import { partirLibre } from "./disciplina-del-libre";
import {
  cambiarElTrozo,
  cambiarLaSerie,
  duracionDelRodajeLargo,
  esSesionDeTest,
  limpiarRodaje,
  unaRepeticionMasDelNado,
  enlazarTextoASuPeldano,
  esCalidad,
  esRodaje,
  esSerieSinZona,
  progresarTexto,
  respetaSusZonas,
  SUBIDA_DEL_RODAJE_LARGO,
  zonasEscritas,
} from "./progresar-texto";
import { caeEnSuTecho, duracionTrasElCambio } from "./progresar-por-tendencia";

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

  it("la carrera con cambios de ritmo (hasta Z7): 3→4 vueltas es +33 % por su propia razón (techo +20 %) y dentro no hay repeticiones: meseta (4-nov-2026)", () => {
    // Caso 12 del banco: el juez ciego cazó la serie Z5/Z6/Z7 de 3 a 4 vueltas como el mando más grande de la semana.
    const texto = `16'Z1 4x40" PROG 3x1'Z5/1'Z1/1'Z6/1'Z1/30"Z7/1'Z1 10'Z1`;
    const r = progresarTexto({ ...base, texto, disciplina: "carrera", duracionS: 3000, distanciaM: 10121 });
    expect(r).toMatchObject({ texto, cambia: false, motivo: "meseta" });
    // Ni los progresivos de calentar, que no son de dentro de sus vueltas.
    expect(r.texto).not.toContain(`5x40"`);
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

  it("en IMPACTO una sesión de varias piezas sube UN paso por su pieza más alta que quepa: la Z8 no cabe por su propia razón, la Z6 sí; en CARGA, meseta", () => {
    const r = progresarTexto({ ...impacto, texto: MIERCOLES, disciplina: "carrera", duracionS: 3690 });
    expect(r).toMatchObject({ cambia: true, motivo: "sube_palanca" });
    // 2x(3x100Z8) → 3x(…) es ×1,5 en sus metros y 2x(4x100Z8) ×1,33: el lector no la mide entera (metros sin
    // ritmo) y su paso se acota por su propia razón contra el techo de carrera larga (+10 %). La Z6 se alarga un minuto.
    expect(r.texto).toBe(MIERCOLES.replace("2x2'Z6", "2x3'Z6"));
    // Y la duración se mueve con lo que declara de más (2 × 1'), aunque el lector no la mida entera.
    expect(r.duracionS).toBe(3690 + 120);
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

describe("progresarTexto — la sesión que el lector no mide entera (4-nov-2026, banco de la ronda 3)", () => {
  it("caso 2: la pista en metros sin ritmo ya no sube a 3x (+50 %) con su duración congelada; en un hueco de 62’, una repetición dentro (ronda 4, C3)", () => {
    const pista = `2x(8x200Z6 r=30"Z1)R=5’Z1`;
    expect(progresarTexto({ ...base, texto: pista, disciplina: "carrera", duracionS: 3708 })).toMatchObject({ texto: `2x(9x200Z6 r=30"Z1)R=5’Z1`, cambia: true });
    // En una carrera corta (+20 %), una repetición dentro (×1,125), y su duración a su ritmo (el de su hueco, creíble).
    const corta = progresarTexto({ ...base, texto: pista, disciplina: "carrera", duracionS: 3000 });
    expect(corta.texto).toBe(`2x(9x200Z6 r=30"Z1)R=5’Z1`);
    // 2 × 30" de descanso más y 400 m al ritmo de su hueco ((3000 − 1080) / 3200 = 0,6 s/m).
    expect(corta.duracionS).toBe(3000 + 60 + 400 * 0.6);
  });

  it("caso 3: metros y minutos mezclados, 3x no cabe; se alarga su PRINCIPAL (la de 1000 Z6), no las zancadas (ronda 4, C5)", () => {
    const mezcla = `20'Z1 4x40" progresivos -------- 2x 1000/1' Z6 800/1' Z6 600/1' Z6 5' Z1 6x30"Z8 / 30"andando. -------- 5'Z1`;
    const r = progresarTexto({ ...base, texto: mezcla, disciplina: "carrera", duracionS: 3850, distanciaM: 15271 });
    expect(r.texto).toBe(mezcla.replace(`2x 1000/1'`, `2x 1100/1'`));
    // Mueve metros (2 vueltas × 100 m): su duración, a su ritmo, el de su hueco llevado a su banda creíble (0,15 s/m): +30 s.
    expect(r).toMatchObject({ duracionS: 3880, distanciaM: 15390 });
  });
});

describe("progresarTexto — IMPACTO en sus textos de TP de UNA línea: la pieza de calidad más alta sube (4-nov-2026)", () => {
  const impacto = { ...base, impacto: true };
  it("caso 6, nado del martes: su principal 22x100 Z4 entre `------` en la misma línea → 23x100", () => {
    const t = `10x100/20" 2-Z1 2-AL 50 ESP/50Z1 2-AL 50 PN LAT/50 PROG 2-RESP C3-C5 2-5CL PROG/5CLZ1 ------ 22x100/15"Z4 ------ 3x200/20" AL 200Z1`;
    const r = progresarTexto({ ...impacto, texto: t, disciplina: "natacion", duracionS: 3490, distanciaM: 4000 });
    expect(r).toMatchObject({ texto: t.replace("22x100", "23x100"), cambia: true, motivo: "sube_palanca", distanciaM: 4100 });
    // En CARGA, como antes: una cantidad que el lector no mide, se copia.
    expect(progresarTexto({ ...base, texto: t, disciplina: "natacion", duracionS: 3490, distanciaM: 4000 })).toMatchObject({ cambia: false, motivo: "dosis_sin_medir" });
  });
  it("caso 7, nado del jueves: en IMPACTO su serie de CALIDAD (Z5 o más) sube aunque mida menos que la Z4 (ronda 4d: 4x50 Z6 → 5x50, en sus dos vueltas)", () => {
    const t = `10x100/20" 2-Z1 2-AL 50 ESP/50Z1 2-AL 50 PN LAT/50 PROG 2-RESP C3-C5 2-5CL PROG/5CLZ1 ------ 2x 4x100/15"Z4 4x50/30"Z6 100 Z1 ------ 200Z1`;
    const r = progresarTexto({ ...impacto, texto: t, disciplina: "natacion", duracionS: 2537, distanciaM: 2700 });
    expect(r.texto).toBe(t.replace(`4x50/30"Z6`, `5x50/30"Z6`));
    // (Sus metros, en su notación: el `2x` va pegado a los 4x100, como en el C12 de los jueces; +50.)
    expect(r.distanciaM).toBe(2750);
  });
  it("caso 6, bici de varias piezas: sube la de más volumen en calidad (la Z4 de 3’, un minuto: +33 %, dentro del salto)", () => {
    const r = progresarTexto({ ...impacto, texto: "4x3'Z4 4x2'Z5 4x1' Z6", disciplina: "ciclismo", duracionS: 5880 });
    expect(r).toMatchObject({ texto: "4x4'Z4 4x2'Z5 4x1' Z6", duracionS: 6120 });
  });
  it("caso 6, carrera de dos piezas sin repeticiones: se alarga un minuto la más alta", () => {
    expect(progresarTexto({ ...impacto, texto: "10' progresivos a Z6 10' Z5", disciplina: "carrera", duracionS: 2700 })).toMatchObject({
      texto: "11' progresivos a Z6 10' Z5",
      duracionS: 2760,
    });
  });
});

describe("ronda 3b (4-nov-2026): lo que cazaron el validador y los jueces", () => {
  const impacto = { ...base, impacto: true };

  it("IMPACTO no sube un calentamiento Z2: la calidad es desde Z3, y una serie sin zona es calidad", () => {
    // La Z6 no tiene palanca (1’ → 2’ es +100 %, y sus vueltas no son de la pieza): meseta, no 11’Z2.
    expect(progresarTexto({ ...impacto, texto: "10'Z2 3x(1'Z6 1'Z1) 5'Z1", disciplina: "carrera", duracionS: 1500 })).toMatchObject({ cambia: false, motivo: "meseta" });
    // Los progresivos sí son lo que sube, no los 20’ de Z2.
    expect(progresarTexto({ ...impacto, texto: `20'Z2 6x40" Progresivos 10'Z1`, disciplina: "carrera", duracionS: 2400 })).toMatchObject({
      texto: `20'Z2 7x40" Progresivos 10'Z1`,
      duracionS: 2440,
    });
  });

  it("el texto que sube no rompe sus caracteres (º, Ñ): se reescriben solo sus números", () => {
    const t = `6x100/10" 1º 75Z1-25 DESC 2º PUÑOS 22x100/15"Z4 200Z1`;
    const r = progresarTexto({ ...impacto, texto: t, disciplina: "natacion", duracionS: 3000, distanciaM: 3000 });
    expect(r.texto).toBe(t.replace("22x100", "23x100"));
    expect(r.texto).not.toContain("\uFFFD");
  });

  it("la duración por partes también BAJA, y con un ritmo de TP que no se cree, el de su banda (nunca igual ni sin cota)", () => {
    // 9.000 s para 3.200 m y 1.080 s de descanso: (9000 − 1080) / 3200 = 2,5 s/m no se cree; su banda llega a 0,6.
    const r = cambiarLaSerie({ texto: `2x(8x200Z6 r=30"Z1)R=5'Z1`, disciplina: "carrera", delta: -1, duracionS: 9000 });
    expect(r?.cambio?.duracionS).toBe(9000 - 540 - 1600 * 0.6);
  });

  it("un TEST es lo que él nombra «PRUEBA» o «test» en su título (caso 1: `800l`, `PMAX`, `4KM Z4`)", () => {
    expect(esSesionDeTest("Natación · prueba 1\n800l")).toBe(true);
    expect(esSesionDeTest("Ciclismo · PRUEBA 2\n10x 5\" PMAX 15\"Z6 1' Z1 2'Z2")).toBe(true);
    expect(esSesionDeTest("Carrera · test 5 km")).toBe(true);
    expect(esSesionDeTest("Carrera · FARLEK\n20'Z1 4x(2'Z4-1'Z1)")).toBe(false);
  });

  it("el nado de más cuando faltan horas de nado: una repetición de su serie principal, también en sus nados de técnica (caso 2)", () => {
    const t = `8x75/10" 1-Z1 1-M-ESP-BZ 1-PN 1-PROG Z3 2x 8x50/10" TUBO BR (25REM-25Z1) 8x25/10" PROG 1-4 22x100/10" BR PA Z2 200Z1`;
    const r = unaRepeticionMasDelNado({ texto: t, duracionS: 4026, distanciaM: 4200 });
    // Los metros, en SU notación (ronda 4c, `metrosDelCambio`: el `2x` va pegado a los 8x50, no alcanza a los 100): +100 m.
    expect(r).toMatchObject({ texto: t.replace("22x100", "23x100"), distanciaM: 4300, duracionS: Math.round((4026 * 4300) / 4200) });
  });
});

describe("duelo r3 vs r3b: la serie principal del nado es la de `piezaPrincipal` (caso 6, 4-nov-2026)", () => {
  it("el lunes sube su serie Z2 (2x200 → 3x200), no el 8x50 de progresivos", () => {
    const t = `6x100/10" AL pa 1- M/ESP/BZ/CR 1- 25 SUB/50Z1 6x100/10" 1- 50 PN LAT C6 PAT/50 PROG 1- RESP C3-C5 8x50/10" prog 1-4 4X (1BRPA-1PA-1pa-1N) 400/30" Z2 2x200/20 Z2 200Z1`;
    const r = unaRepeticionMasDelNado({ texto: t, duracionS: 3650, distanciaM: 4200 });
    expect(r?.texto).toBe(t.replace("2x200/20 Z2", "3x200/20 Z2"));
    expect(r!.distanciaM!).toBeGreaterThan(4200);
  });
});

describe("ronda 4c: el nado sube SOLO por su serie principal (los jueces del AJUSTE: C14, C16, C17, C18, C5)", () => {
  const mas = (texto: string, distanciaM: number) => unaRepeticionMasDelNado({ texto, duracionS: 3000, distanciaM })?.texto ?? null;
  it("su serie Z2 o más de más metros; un Z1 solo si es el nado entero", () => {
    expect(mas(`8x100/10" Z1 12x100/10" BR PA Z2 200Z1`, 2200)).toBe(`8x100/10" Z1 13x100/10" BR PA Z2 200Z1`);
    expect(mas(`8x500/30" Z1`, 4000)).toBe(`9x500/30" Z1`);
  });
  it("nunca un calentamiento Z1, una pieza de dentro de otra (`1º 8x100` de un `5x800`) ni un progresivo", () => {
    expect(mas(`8x100/10" Z1 ---- 2x 300/15" AL 50Z1/50ESP 6x75/10" PUÑOS-OK-MANOS 8x50/15" PROG 1-3 ---- 2x300/15" MAT CRUZ`, 3700)).toBeNull();
    expect(mas(`5x800/40" 1º 8x100/10" Z1 2º 2x400/30" 100Z1-100PROGZ2 3º,4º LOCMOOTOR Z1-Z3 5º Z1`, 4000)).toBeNull();
    expect(mas(`6x100/10" Z1 4x50/20" prog Z3 200Z1`, 1000)).toBeNull();
  });
});

describe("ronda 4d: en IMPACTO, la serie de CALIDAD del nado es la que sube (C3 del AJUSTE)", () => {
  const D2 = `9x200 3/ 25 DESC - 25 PN ESP - 100Z1 3/ PROG Z2 pa 3/ 5 CL PROG - 5 CLZ1 2x 9x50 C/50" 200 BR 4x150/10" AL (25 SUB - 125 Z1) 200Z1`;
  it("su cabecera dice Z6 y ninguna pieza la escribe: su serie a salida fija (`2x 9x50 C/50\"` → `2x 10x50`)", () => {
    const r = progresarTexto({ ...base, impacto: true, texto: D2, disciplina: "natacion", duracionS: 3500, distanciaM: 3900, zonaDeLaSesion: "Z6" });
    expect(r.texto).toBe(D2.replace("2x 9x50", "2x 10x50"));
  });
  it("un PROG nunca es la principal: `4x50/20\" prog Z3` no sube en IMPACTO", () => {
    const t = `3X 4x200/10" I/Z1 II/25N-25X 4x100/10" AL 25Z3-75Z1 (cada 100 salto un 25 la Z3) 4x50/20" prog Z3`;
    const r = progresarTexto({ ...base, impacto: true, texto: t, disciplina: "natacion", duracionS: 3700, distanciaM: 4100 });
    expect(r.texto).not.toContain(`5x50/20" prog Z3`);
  });
  it("búsqueda amplia (la natación sigue corta en IMPACTO): otra serie con zona, también la Z1 que no es medio nado", () => {
    const t = `8x150/10" Z1 3X 6x25/10" PN tabla 6x25/5" prog 1-3 400 Z1 pa 6x100/10" AL. 25M-75 Z1 100Z1`;
    expect(unaRepeticionMasDelNado({ texto: t, distanciaM: 4000, duracionS: 3800 })).toBeNull();
    expect(unaRepeticionMasDelNado({ texto: t, distanciaM: 4000, duracionS: 3800, busqueda: "amplia" })?.texto).toBe(t.replace("8x150", "9x150"));
  });
  it("ni en la búsqueda amplia un calentamiento Z1: el de su primera parte (`8x100 Z1 ----`) o el primero que no es claramente su serie", () => {
    const parte = `8x100/10" Z1 ---- 2x 300/15" AL 50Z1/50ESP 6x75/10" PUÑOS-OK-MANOS 6x25/15" PROG 1-6 ---- 2x300/15" MAT CRUZ`;
    expect(unaRepeticionMasDelNado({ texto: parte, distanciaM: 3200, duracionS: 2900, busqueda: "amplia" })).toBeNull();
    const primero = `6x100/10" Z1 2x300/20" MAT CRUZ 6x100/10" Z1`;
    expect(unaRepeticionMasDelNado({ texto: primero, distanciaM: 1800, duracionS: 1700, busqueda: "amplia" })?.texto).toBe(`6x100/10" Z1 2x300/20" MAT CRUZ 7x100/10" Z1`);
  });
});

describe("ronda 4b: los rodajes se escriben limpios sin recortar ni inflar (el validador)", () => {
  it("un registro se limpia hacia ARRIBA en su grano: `36'24\"` → 40’ (no 35’), `3'30\"` → 4’ (no 5’)", () => {
    expect(limpiarRodaje({ texto: `36'24"Z1`, disciplina: "carrera", duracionS: 2184 })).toMatchObject({ texto: "40'Z1", duracionS: 2400 });
    expect(limpiarRodaje({ texto: `3'30"Z1`, disciplina: "carrera", duracionS: 210 })).toMatchObject({ texto: "4'Z1", duracionS: 240 });
    expect(limpiarRodaje({ texto: "45'Z1", disciplina: "carrera", duracionS: 2700 })).toBeNull();
  });
  it("«tras cada bloque» en un hueco que no llena: crece en su proporción (C11: 2 bloques de 16’ → 18’), no solo los 2’ escritos", () => {
    const r = progresarTexto({ ...base, texto: "16' cotinuos despues de cada bloque de fuerza", disciplina: "carrera", duracionS: 2880, pasos: 1 });
    // Sin serie, su regla: un rodaje corto se copia; la cuenta se prueba con la de la duración.
    expect(r.cambia).toBe(false);
    expect(duracionTrasElCambio({ antes: "16' tras cada bloque", despues: "18' tras cada bloque", disciplina: "carrera", duracionS: 2880, distanciaM: null })).toEqual({ duracionS: 3240, distanciaM: null });
    // Y sin «cada», lo escrito de más, sumado (el C18).
    expect(duracionTrasElCambio({ antes: "10x1'Z6/2' suaves", despues: "12x1'Z6/2' suaves", disciplina: "ciclismo", duracionS: 7200, distanciaM: null })).toEqual({ duracionS: 7560, distanciaM: null });
  });
});

describe("ronda 4: la pieza PRINCIPAL es la de más volumen en calidad, nunca las zancadas (C5, C6, C7 del AJUSTE)", () => {
  it("IMPACTO (C6): `… 2x1000/1' Z6 2x800/1' Z6 … 6x30\"Z8` sube la serie Z6, no las zancadas Z8", () => {
    const texto = `15'Z1 4x40" progresivos -------- 2x1000/1' Z6 2x800/1' Z6 2x600/1' Z6 2x400/1' Z6 5' Z1 6x30"Z8 / 30"andando. -------- 5'Z1`;
    const r = progresarTexto({ ...base, impacto: true, texto, disciplina: "carrera", duracionS: 3840 });
    expect(r).toMatchObject({ texto: texto.replace(`2x1000/1'`, `2x1100/1'`), cambia: true, duracionS: 3888 });
  });

  it("IMPACTO (C7): `6x2' Z5 6' Z4 6x30\" Z6` sube la principal Z5, no los 30\" Z6", () => {
    const r = progresarTexto({ ...base, impacto: true, texto: `6x2' Z5 6' Z4 6x30" Z6`, disciplina: "carrera", duracionS: 3420 });
    expect(r).toMatchObject({ texto: `7x2' Z5 6' Z4 6x30" Z6`, cambia: true, duracionS: 3540 });
    expect(r.texto).not.toBe(`6x2' Z5 6' Z4 6x30" Z6`);
    expect(r.texto.startsWith(`6x2' Z5`)).toBe(false);
  });
});
