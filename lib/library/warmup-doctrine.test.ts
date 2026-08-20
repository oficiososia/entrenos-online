import { describe, it, expect } from "vitest";

import {
  BIKE_RUN_WARMUP_SCALING,
  SWIM_WARMUP_SCALING,
  bandaPorZonaBiciCarrera,
  configDelPeldano,
  factorNivelCalentamiento,
  objetivoConNivel,
} from "@/lib/library/warmup-doctrine";

/**
 * `configDelPeldano` es el ÚNICO sitio donde está escrito qué banda manda.
 *
 * Antes esta decisión estaba en seis: `warmup-proposal-for-block` (por zona),
 * `configDelBloque` del reparto (por zona), `resolverBandaBikeRun` (por zona),
 * `proposeBikeRunWarmups` (por RATIO, ignorando la zona que tenía delante), la
 * ficha del bloque (config cruda) y un script de medición. Medido el 2026-08-17
 * sobre las filas reales: 35 de 502 bloques recibían un veredicto distinto según
 * qué pantalla los mirase.
 *
 * Estos tests NO recalibran nada: fijan que los cuatro caminos que ya existían
 * siguen dando los mismos números, ahora escritos una sola vez.
 */
describe("configDelPeldano — qué banda manda, en un solo sitio", () => {
  it("natación: SU banda absoluta (decisión 2026-08-16), venga la zona que venga", () => {
    for (const zona of ["Z1", "Z4", "Z6", null]) {
      const r = configDelPeldano({ disciplineCode: "natacion", mainZone: zona });
      expect(r.fuente).toBe("banda_absoluta");
      expect(r.config.bandaAbsoluta).toEqual(SWIM_WARMUP_SCALING.bandaAbsoluta);
      expect(r.measure).toBe("meters");
      expect(r.porZona).toBeNull();
    }
  });

  it("bici y carrera: manda la ZONA del principal, y la banda entra por `bandaAbsoluta`", () => {
    for (const disciplineCode of ["ciclismo", "carrera"] as const) {
      for (const zona of ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6"]) {
        const z = bandaPorZonaBiciCarrera(zona)!;
        const r = configDelPeldano({ disciplineCode, mainZone: zona });
        expect(r.fuente).toBe("banda_por_zona");
        expect(r.config.bandaAbsoluta).toEqual({ min: z.min, objetivo: z.objetivo, max: z.max });
        expect(r.measure).toBe("seconds");
        // La banda por zona entera viaja con su procedencia (literatura).
        expect(r.porZona?.procedencia).toBeTruthy();
      }
    }
  });

  it("sin zona legible queda el RATIO de respaldo, y se DICE", () => {
    const r = configDelPeldano({ disciplineCode: "ciclismo", mainZone: null });
    expect(r.fuente).toBe("ratio_de_respaldo");
    expect(r.config.bandaAbsoluta).toBeUndefined();
    expect(r.config.targetRatio).toBe(BIKE_RUN_WARMUP_SCALING.targetRatio);
  });

  it("vuelta a la calma: el eje de tamaño se APAGA en las tres disciplinas", () => {
    for (const disciplineCode of ["natacion", "ciclismo", "carrera"] as const) {
      const r = configDelPeldano({ disciplineCode, mainZone: "Z4", kind: "cooldown" });
      expect(r.fuente).toBe("sin_banda_calibrada");
      expect(r.config.bandaAbsoluta).toEqual({
        min: 0,
        objetivo: 0,
        max: Number.MAX_SAFE_INTEGER,
      });
    }
  });

  it("`warmup` es el default: omitir `kind` no apaga nada por descuido", () => {
    const sinKind = configDelPeldano({ disciplineCode: "ciclismo", mainZone: "Z4" });
    const conKind = configDelPeldano({
      disciplineCode: "ciclismo",
      mainZone: "Z4",
      kind: "warmup",
    });
    expect(sinKind).toEqual(conKind);
  });

  it("el `base` solo aporta RATIOS: la banda sigue saliendo de la coordenada", () => {
    // Se le pasa la config de natación a un bloque de bici — el error más gordo
    // que un llamante puede cometer. La banda que sale es la de la ZONA igual.
    const r = configDelPeldano(
      { disciplineCode: "ciclismo", mainZone: "Z4" },
      SWIM_WARMUP_SCALING,
    );
    const z = bandaPorZonaBiciCarrera("Z4")!;
    expect(r.config.bandaAbsoluta).toEqual({ min: z.min, objetivo: z.objetivo, max: z.max });
    // Y los ratios sí son los que se pasaron.
    expect(r.config.targetRatio).toBe(SWIM_WARMUP_SCALING.targetRatio);
  });
});

/**
 * El factor de nivel multiplica TODO el volumen (su corrección del 2026-08-16),
 * acotado a la banda: la banda es suya y el nivel no la puede romper.
 *
 * La fórmula estaba copiada en dos módulos. Aquí vive una vez.
 */
describe("objetivoConNivel — el nivel adapta el volumen sin salirse de SU banda", () => {
  const banda = { min: 600, max: 900, objetivo: 750 };

  it("N1 baja y N10 sube, dentro del rango del factor", () => {
    expect(factorNivelCalentamiento(1)).toBeCloseTo(0.8, 9);
    expect(factorNivelCalentamiento(10)).toBeCloseTo(1.1, 9);
    expect(objetivoConNivel(banda, 1)).toBe(Math.round(750 * 0.8));
    expect(objetivoConNivel(banda, 10)).toBe(Math.round(750 * 1.1));
  });

  it("nunca se sale de la banda, ni por abajo ni por arriba", () => {
    const estrecha = { min: 700, max: 760, objetivo: 750 };
    expect(objetivoConNivel(estrecha, 1)).toBe(700);
    expect(objetivoConNivel(estrecha, 10)).toBe(760);
  });

  it("sin nivel el factor es 1 y el objetivo no se mueve", () => {
    expect(objetivoConNivel(banda, null)).toBe(750);
    expect(objetivoConNivel(banda, undefined)).toBe(750);
  });

  it("sin banda no se inventa un objetivo", () => {
    expect(objetivoConNivel(null, 5)).toBeNull();
  });
});

/* ══════════════════════════════════════════════════════════════════════════ */
/* SU RECALIBRACIÓN DEL 2026-08-20 — el suelo de bici y carrera               */
/* ══════════════════════════════════════════════════════════════════════════ */

/**
 * *"Creo que no debería bajar de los 10, hasta los 20 por ejemplo de un N10."*
 *
 * Estos tests NO comprueban una implementación: comprueban que los dos números
 * que él dijo siguen ahí. Si alguien recalibra sin ser él, se caen.
 */
describe("bandaPorZonaBiciCarrera — el suelo de 10' y el techo de 20' (2026-08-20)", () => {
  it("Z3 en adelante: banda 10-20' y suelo duro de 10'", () => {
    for (const zona of ["Z3", "Z4", "Z5", "Z6", "Z7", "Z8"]) {
      const z = bandaPorZonaBiciCarrera(zona)!;
      expect([zona, z.min]).toEqual([zona, 600]); // 10'
      expect([zona, z.max]).toEqual([zona, 1200]); // 20'
      expect([zona, z.suelo]).toEqual([zona, 600]); // el tope DURO, también 10'
      expect([zona, z.objetivo]).toEqual([zona, 1100]);
    }
  });

  it("el objetivo es el que hace que N10 aterrice en SUS 20 minutos", () => {
    const z4 = bandaPorZonaBiciCarrera("Z4")!;
    // 1.100 × 1,10 = 1.210, acotado al techo de la banda = 1.200 s = 20'.
    expect(objetivoConNivel(z4, 10)).toBe(1200);
    // Y ningún nivel baja del suelo que él puso.
    for (let n = 1; n <= 10; n += 1) {
      expect([n, objetivoConNivel(z4, n)! >= 600]).toEqual([n, true]);
    }
  });

  it("Z1-Z2 NO se toca: sigue con mínimo 0 y su suelo heredado de 8'", () => {
    for (const zona of ["Z1", "Z2"]) {
      const z = bandaPorZonaBiciCarrera(zona)!;
      expect([zona, z.min, z.objetivo, z.max]).toEqual([zona, 0, 450, 600]);
      // 480 NO es suyo: es lo que quedaba del suelo global. Está aquí a la vista
      // —y no borrado— porque contradice su propio `min: 0`, y bajarlo a 0 es SU
      // decisión. Ver `BandaPorZona.suelo`.
      expect([zona, z.suelo]).toEqual([zona, 480]);
      expect(z.opcional).toBe(true);
    }
  });
});

/**
 * EL DEFECTO DE FONDO, fijado: el suelo era UNO SOLO para las tres zonas, así
 * que no podía valer 10' en Z3+ y 0 en Z1-Z2 a la vez. Ahora sale de la zona.
 */
describe("configDelPeldano — el suelo duro sale de la ZONA, no de la disciplina", () => {
  it("sirve el suelo de cada zona en `minAbsolute`, que es lo que ya leía todo el mundo", () => {
    expect(
      configDelPeldano({ disciplineCode: "carrera", mainZone: "Z4" }).config.minAbsolute,
    ).toBe(600);
    expect(
      configDelPeldano({ disciplineCode: "ciclismo", mainZone: "Z3" }).config.minAbsolute,
    ).toBe(600);
    expect(
      configDelPeldano({ disciplineCode: "carrera", mainZone: "Z1" }).config.minAbsolute,
    ).toBe(480);
  });

  it("NATACIÓN no se roza: su piso sigue siendo el de su metodología (400 m)", () => {
    for (const zona of ["Z1", "Z4", "Z8", null]) {
      const r = configDelPeldano({ disciplineCode: "natacion", mainZone: zona });
      expect([zona, r.config.minAbsolute]).toEqual([zona, SWIM_WARMUP_SCALING.minAbsolute]);
      expect([zona, r.config.bandaAbsoluta]).toEqual([zona, SWIM_WARMUP_SCALING.bandaAbsoluta]);
    }
  });

  it("sin zona queda el respaldo por ratio, y su suelo también son los 10' suyos", () => {
    const r = configDelPeldano({ disciplineCode: "carrera", mainZone: null });
    expect(r.fuente).toBe("ratio_de_respaldo");
    expect(r.config.minAbsolute).toBe(600);
    expect(BIKE_RUN_WARMUP_SCALING.minAbsolute).toBe(600);
  });
});
