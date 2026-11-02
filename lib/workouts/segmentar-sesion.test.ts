import { describe, it, expect } from "vitest";

import {
  classifySession,
  mergeRuns,
  splitIslands,
  norm,
  maxZone,
  estimateVolume,
  mainZoneOf,
  ETIQUETA_ROL,
  type RolSegmento,
} from "@/lib/workouts/segmentar-sesion";

/**
 * FIJACIÓN DEL SEGMENTADOR PORTADO.
 *
 * Este módulo es el port de `segmenta.mjs` —que vive fuera de este repo, en
 * `historico-tp/extraccion/_script/`— calibrado contra los dos años de
 * prescripciones del entrenador. La equivalencia se verificó sobre el corpus
 * ENTERO —604 descripciones de nado/bici/carrera, 604/604 idénticas— con
 * `scripts/eval/_tp-port-equivalencia.ts` (archivo 2026-10-11-scripts-versionados).
 *
 * Lo que fijan estos tests son casos REALES suyos, sacados de ese corpus. Si
 * alguno se pone rojo, el segmentador se ha descalibrado: NO lo "arregles"
 * cambiando el test. Los umbrales por disciplina son doctrina suya y los
 * recalibra él.
 */

/** Atajo: los tramos como pares [rol, texto]. */
function tramos(desc: string, disc: "natacion" | "ciclismo" | "carrera") {
  return mergeRuns(classifySession(desc, disc)).map(
    (t) => [t.role, t.text] as [RolSegmento | null, string],
  );
}

describe("normalización", () => {
  it("unifica comillas tipográficas, el aspa y los espacios", () => {
    expect(norm("4x50  R’=2’  ×3")).toBe("4x50 R'=2' x3");
    expect(norm('200 “suave”')).toBe('200 "suave"');
  });
});

describe("casos REALES de su corpus — natación", () => {
  /**
   * El caso que justifica todo esto: una sola línea, SIN una sola etiqueta de
   * rol, y las tres partes salen bien. El léxico viejo (`ACCESSORY_HINTS`) no
   * caza absolutamente nada aquí.
   */
  it("saca los tres actos de una línea plana sin etiquetas", () => {
    expect(tramos('3X 200/20"1Z1 4x50/10"Z2 3x 6x50/10" Z6 100Z1', "natacion")).toEqual([
      ["preparation", '3X 200/20"1Z1 4x50/10"Z2'],
      ["main", '3x 6x50/10" Z6'],
      ["cooldown", "100Z1"],
    ]);
  });

  it("admite calentamientos compuestos (varias islas de técnica seguidas)", () => {
    const r = classifySession('3X 200/20"1Z1 4x50/10"Z2 3x 6x50/10" Z6 100Z1', "natacion");
    expect(r.nPrep).toBe(2);
    expect(r.nCool).toBe(1);
    expect(r.forma).toBe("completa");
    expect(r.emitible).toBe(true);
  });

  it("un Z2 de fondo con técnica no asciende a serie principal", () => {
    const r = classifySession(
      '12x75/10" 2/Z1 1/M-ESP-BZA ----- 7x300/15" Z2 BR PA ----- 200Z1',
      "natacion",
    );
    expect(r.forma).toBe("aerobico_o_tecnico");
    expect(r.emitible).toBe(false);
  });
});

describe("casos REALES de su corpus — ciclismo y carrera", () => {
  it("carrera: preparación / principal / vuelta a la calma", () => {
    expect(tramos("15'Z1 5x3'Z5 8'Z1", "carrera")).toEqual([
      ["preparation", "15'Z1"],
      ["main", "5x3'Z5"],
      ["cooldown", "8'Z1"],
    ]);
  });

  it("ciclismo: el toque corto al 100% es ACTIVACIÓN, no serie principal", () => {
    expect(tramos("30' Z1 4x20\" al 100% R’=2’ 4x2' Z4/2' suaves 20'Z1", "ciclismo")).toEqual([
      ["preparation", "30' Z1"],
      ["activation", "4x20\" al 100% R'=2'"],
      ["main", "4x2' Z4/2' suaves"],
      ["cooldown", "20'Z1"],
    ]);
  });

  it("la activación es RELATIVA: sin principal detrás, es el ritual del día previo", () => {
    const r = classifySession("15'Z1 4x40\" progresivos -------- 5'Z1", "carrera");
    expect(r.forma).toBe("ritual_activacion");
    expect(r.nAct).toBe(1);
    expect(r.nPrep).toBe(1);
    expect(r.nCool).toBe(1);
  });

  it("progresivos escritos en metros también son activación", () => {
    const r = classifySession("4x40 progresivos", "carrera");
    expect(r.forma).toBe("ritual_activacion");
    expect(r.nAct).toBe(1);
  });

  it("un bloque largo en zona ya NO es un toque: pasa a serie principal", () => {
    // 20' de trabajo neto supera de largo ACTIVATION_MAX_WORK_S (400 s).
    expect(tramos("20' Z4", "ciclismo")).toEqual([["main", "20' Z4"]]);
  });

  it("una sesión sin números es texto libre y no aporta al catálogo", () => {
    const r = classifySession("paseo", "ciclismo");
    expect(r.forma).toBe("texto_libre");
    expect(r.emitible).toBe(false);
  });
});

describe("parámetros por disciplina — son doctrina suya, no conveniencia", () => {
  /**
   * Natación admite 14 islas de preparación porque sus calentamientos de nado
   * son compuestos; bici y carrera, 3. Este test lo fija sin depender del
   * valor exacto: comprueba que natación tolera MUCHAS más que carrera.
   */
  it("natación tolera un calentamiento mucho más largo que carrera", () => {
    const nado = "4x50/10\" AL 4x50/10\" PN 4x50/10\" BR 4x50/10\" ESP 4x50/10\" PA 200Z1";
    const rNado = classifySession(nado, "natacion");
    expect(rNado.nPrep).toBeGreaterThan(3);

    const corre = "5'Z1 5'Z1 5'Z1 5'Z1 5'Z1 5'Z1 8'Z1";
    const rCorre = classifySession(corre, "carrera");
    expect(rCorre.nPrep).toBeLessThanOrEqual(3);
  });
});

describe("islas", () => {
  it("parte por sus separadores, no por líneas", () => {
    const isl = splitIslands("15'Z1 5x3'Z5 8'Z1");
    expect(isl.map((i) => i.text)).toEqual(["15'Z1", "5x3'Z5", "8'Z1"]);
  });

  it("cada isla sabe su sitio exacto en el original", () => {
    const texto = "15'Z1 5x3'Z5 8'Z1";
    for (const i of splitIslands(texto)) {
      expect(texto.slice(i.start, i.end)).toBe(i.text);
    }
  });

  it("no parte por un descanso escrito con barra", () => {
    // "4x2' Z4/2' suaves": el "/2'" es el descanso, no una isla nueva.
    const isl = splitIslands("4x2' Z4/2' suaves");
    expect(isl).toHaveLength(1);
  });
});

describe("volumen y zona — INTERPRETACIÓN, aparte del literal", () => {
  it("natación mide en metros y resuelve multiplicadores encadenados", () => {
    expect(estimateVolume("2X 4x100", "natacion")).toEqual({ unidad: "m", cantidad: 800 });
  });

  it("ciclismo y carrera miden en segundos de trabajo, sin los descansos", () => {
    expect(estimateVolume("5x3'", "carrera")).toEqual({ unidad: "s", cantidad: 900 });
  });

  it("la zona de la serie principal sale de su máximo", () => {
    expect(maxZone("4x50Z2 8x100Z6")).toBe(6);
    expect(mainZoneOf("3x 6x50/10\" Z6")).toBe("Z6");
    expect(mainZoneOf('6x200 al 100%')).toBe("al 100%");
    expect(mainZoneOf("")).toBeNull();
  });
});

describe("vocabulario de pantalla", () => {
  it("cada papel tiene nombre en su idioma, nunca el código crudo", () => {
    expect(ETIQUETA_ROL.preparation).toBe("Calentamiento");
    expect(ETIQUETA_ROL.main).toBe("Serie principal");
    expect(ETIQUETA_ROL.cooldown).toBe("Vuelta a la calma");
    for (const v of Object.values(ETIQUETA_ROL)) expect(v).not.toMatch(/_/);
  });
});

describe("bordes", () => {
  it("una descripción vacía no revienta", () => {
    const r = classifySession("   ", "natacion");
    expect(r.forma).toBe("vacia");
    expect(r.islands).toHaveLength(0);
    expect(r.emitible).toBe(false);
  });
});

import { esEsfuerzoMaximo } from "./segmentar-sesion";

describe("esEsfuerzoMaximo — un «tope» suelto no es un esfuerzo máximo (validador del 2-nov)", () => {
  it("«a tope», «al 100 %», «all out», «a muerte», «máximo», «PMAX» sí", () => {
    for (const t of ["6x10\" a tope", "5x6\" al 100%", "2x(6x10\" ALL OUT)", "4x20\" a muerte", "8x15\" máximo", "6x8\" PMAX"]) expect(esEsfuerzoMaximo(t)).toBe(true);
  });
  it("«FC tope 150» y «tope Z2» no", () => {
    expect(esEsfuerzoMaximo("45' Z2 con FC tope 150")).toBe(false);
    expect(esEsfuerzoMaximo("Rodaje suave 50', tope Z2")).toBe(false);
  });
});
