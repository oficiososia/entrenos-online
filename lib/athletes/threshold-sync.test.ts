import { describe, it, expect } from "vitest";

import {
  buildPhysiologyMirror,
  cargaDeLaDisciplina,
  computeMissingPhysiology,
  deriveCyclingWatts,
  deriveCyclingWkg,
  ftpAGuardar,
  mensajeUmbralGuardado,
  physiologyTrasDescartar,
} from "./threshold-sync";

describe("deriveCyclingWatts", () => {
  it("w/kg × peso → vatios redondeados", () => {
    expect(deriveCyclingWatts(4.2, 60)).toBe(252);
  });

  it("redondea al entero más cercano", () => {
    expect(deriveCyclingWatts(4.25, 61)).toBe(Math.round(4.25 * 61));
  });

  it("sin peso → null", () => {
    expect(deriveCyclingWatts(4.2, null)).toBeNull();
  });

  it("sin w/kg → null", () => {
    expect(deriveCyclingWatts(null, 60)).toBeNull();
  });

  it("w/kg <= 0 → null", () => {
    expect(deriveCyclingWatts(0, 60)).toBeNull();
    expect(deriveCyclingWatts(-1, 60)).toBeNull();
  });

  it("peso <= 0 → null", () => {
    expect(deriveCyclingWatts(4.2, 0)).toBeNull();
    expect(deriveCyclingWatts(4.2, -70)).toBeNull();
  });

  it("valores no finitos → null", () => {
    expect(deriveCyclingWatts(Number.NaN, 60)).toBeNull();
    expect(deriveCyclingWatts(4.2, Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe("deriveCyclingWkg", () => {
  it("vatios ÷ peso → w/kg con 2 decimales", () => {
    expect(deriveCyclingWkg(252, 60)).toBe(4.2);
  });

  it("redondea a 2 decimales", () => {
    expect(deriveCyclingWkg(250, 60)).toBeCloseTo(4.17, 2);
  });

  it("sin vatios → null", () => {
    expect(deriveCyclingWkg(null, 60)).toBeNull();
  });

  it("sin peso → null", () => {
    expect(deriveCyclingWkg(250, null)).toBeNull();
  });

  it("es la inversa aproximada de deriveCyclingWatts", () => {
    const watts = deriveCyclingWatts(4.2, 60);
    expect(watts).not.toBeNull();
    const wkg = deriveCyclingWkg(watts, 60);
    expect(wkg).toBeCloseTo(4.2, 1);
  });
});

describe("buildPhysiologyMirror", () => {
  it("natación → copia el pace tal cual a css_swim_s_per_100m", () => {
    const patch = buildPhysiologyMirror({
      code: "natacion",
      thresholdPaceSeconds: 90,
      thresholdCyclingDecimal: null,
      cyclingWatts: null,
      bodyWeightKg: null,
    });
    expect(patch).toEqual({ css_swim_s_per_100m: 90 });
  });

  it("carrera → copia el pace tal cual a threshold_pace_s_per_km", () => {
    const patch = buildPhysiologyMirror({
      code: "carrera",
      thresholdPaceSeconds: 220,
      thresholdCyclingDecimal: null,
      cyclingWatts: null,
      bodyWeightKg: null,
    });
    expect(patch).toEqual({ threshold_pace_s_per_km: 220 });
  });

  it("carrera con pace null (limpiar) → mirror también a null (mismo campo, no clobbea otros)", () => {
    const patch = buildPhysiologyMirror({
      code: "carrera",
      thresholdPaceSeconds: null,
      thresholdCyclingDecimal: null,
      cyclingWatts: null,
      bodyWeightKg: null,
    });
    expect(patch).toEqual({ threshold_pace_s_per_km: null });
  });

  it("ciclismo con vatios explícitos → usa el valor tal cual (no fuerza el derivado)", () => {
    const patch = buildPhysiologyMirror({
      code: "ciclismo",
      thresholdPaceSeconds: null,
      thresholdCyclingDecimal: 4.2,
      cyclingWatts: 260, // el coach lo sabe mejor que la derivación (peso desactualizado, etc.)
      bodyWeightKg: 60,
    });
    expect(patch).toEqual({ ftp_watts: 260 });
  });

  it("ciclismo sin vatios pero con peso → deriva de w/kg × peso", () => {
    const patch = buildPhysiologyMirror({
      code: "ciclismo",
      thresholdPaceSeconds: null,
      thresholdCyclingDecimal: 4.2,
      cyclingWatts: null,
      bodyWeightKg: 60,
    });
    expect(patch).toEqual({ ftp_watts: 252 });
  });

  it("ciclismo sin vatios y sin peso → ftp_watts null (no se puede derivar)", () => {
    const patch = buildPhysiologyMirror({
      code: "ciclismo",
      thresholdPaceSeconds: null,
      thresholdCyclingDecimal: 4.2,
      cyclingWatts: null,
      bodyWeightKg: null,
    });
    expect(patch).toEqual({ ftp_watts: null });
  });

  it("solo toca la clave de SU disciplina — nunca las otras dos", () => {
    const swim = buildPhysiologyMirror({
      code: "natacion",
      thresholdPaceSeconds: 80,
      thresholdCyclingDecimal: null,
      cyclingWatts: null,
      bodyWeightKg: null,
    });
    expect(Object.keys(swim)).toEqual(["css_swim_s_per_100m"]);

    const bike = buildPhysiologyMirror({
      code: "ciclismo",
      thresholdPaceSeconds: null,
      thresholdCyclingDecimal: 4.0,
      cyclingWatts: 240,
      bodyWeightKg: 60,
    });
    expect(Object.keys(bike)).toEqual(["ftp_watts"]);
  });
});

describe("computeMissingPhysiology — por disciplina, la FC umbral es el respaldo", () => {
  const nada = {
    ftpWatts: null,
    thresholdHr: null,
    thresholdPaceSPerKm: null,
    cssSwimSPer100m: null,
  };
  const claves = (input: Parameters<typeof computeMissingPhysiology>[0]) =>
    computeMissingPhysiology(input).map((m) => m.key);

  it("nada → las tres disciplinas, en orden natación · ciclismo · carrera", () => {
    expect(claves(nada)).toEqual(["natacion", "ciclismo", "carrera"]);
  });

  it("solo FC umbral → ninguna: las tres calculan carga por FC", () => {
    expect(claves({ ...nada, thresholdHr: 165 })).toEqual([]);
  });

  it("solo CSS → faltan ciclismo y carrera", () => {
    expect(claves({ ...nada, cssSwimSPer100m: 90 })).toEqual([
      "ciclismo",
      "carrera",
    ]);
  });

  it("nada en bici (sin FTP ni FC) → solo ciclismo, y nombra con qué tendría carga", () => {
    const missing = computeMissingPhysiology({
      ...nada,
      cssSwimSPer100m: 90,
      thresholdPaceSPerKm: 220,
    });
    expect(missing).toEqual([
      { key: "ciclismo", label: "ciclismo (FTP en vatios o FC umbral)" },
    ]);
  });

  it("caso f9c8 (193 W, 220 s/km, CSS 70, sin FC) → ninguna: su TSS se calcula", () => {
    expect(
      claves({
        ftpWatts: 193,
        thresholdHr: null,
        thresholdPaceSPerKm: 220,
        cssSwimSPer100m: 70,
      }),
    ).toEqual([]);
  });

  it("la FC umbral NUNCA sale como faltante suelto (max_hr tampoco: ninguna fórmula la usa)", () => {
    const keys: string[] = claves({ ...nada, ftpWatts: 250 });
    expect(keys).toEqual(["natacion", "carrera"]);
    expect(keys).not.toContain("threshold_hr");
    expect(keys).not.toContain("max_hr");
  });
});

describe("cargaDeLaDisciplina — con qué se calcula HOY el TSS", () => {
  const espejoF9c8 = {
    cssSwimSPer100m: 70,
    thresholdPaceSPerKm: 220,
    ftpWatts: 193,
  };

  it("caso f9c8 carrera: sin umbral propio y el espejo lleva la propuesta del atleta", () => {
    expect(
      cargaDeLaDisciplina({
        code: "carrera",
        umbralPropio: null,
        propuesta: { paceSeconds: 220, cyclingDecimal: null },
        physiology: espejoF9c8,
        bodyWeightKg: 72.5,
      }),
    ).toEqual({ de: "propuesta", valor: 220 });
  });

  it("caso f9c8 bici: 193 W a 72,5 kg = 2,66 W/kg propuestos", () => {
    expect(
      cargaDeLaDisciplina({
        code: "ciclismo",
        umbralPropio: null,
        propuesta: { paceSeconds: null, cyclingDecimal: 2.66 },
        physiology: espejoF9c8,
        bodyWeightKg: 72.5,
      }),
    ).toEqual({ de: "propuesta", valor: 193 });
  });

  it("caso f9c8 natación: el espejo lleva su CSS propia (70 = 70)", () => {
    expect(
      cargaDeLaDisciplina({
        code: "natacion",
        umbralPropio: { paceSeconds: 70, cyclingDecimal: null },
        propuesta: null,
        physiology: espejoF9c8,
        bodyWeightKg: 72.5,
      }),
    ).toEqual({ de: "propio", valor: 70 });
  });

  it("ritmo propio distinto del espejo y sin propuesta → «otro» (un dato viejo)", () => {
    expect(
      cargaDeLaDisciplina({
        code: "carrera",
        umbralPropio: { paceSeconds: 210, cyclingDecimal: null },
        propuesta: null,
        physiology: espejoF9c8,
        bodyWeightKg: null,
      }).de,
    ).toBe("otro");
  });

  it("bici con W/kg propio y vatios tecleados distintos de W/kg × peso → «propio» (su test de potencia)", () => {
    expect(
      cargaDeLaDisciplina({
        code: "ciclismo",
        umbralPropio: { paceSeconds: null, cyclingDecimal: 3.5 },
        propuesta: null,
        physiology: { ...espejoF9c8, ftpWatts: 260 },
        bodyWeightKg: 72.5,
      }).de,
    ).toBe("propio");
  });

  it("bici con W/kg propio pero el espejo lleva la propuesta → «propuesta»", () => {
    expect(
      cargaDeLaDisciplina({
        code: "ciclismo",
        umbralPropio: { paceSeconds: null, cyclingDecimal: 3.5 },
        propuesta: { paceSeconds: null, cyclingDecimal: 2.66 },
        physiology: espejoF9c8,
        bodyWeightKg: 72.5,
      }).de,
    ).toBe("propuesta");
  });

  it("espejo vacío → «nada» (la carga cae a la FC, si la hay)", () => {
    expect(
      cargaDeLaDisciplina({
        code: "carrera",
        umbralPropio: null,
        propuesta: null,
        physiology: { ...espejoF9c8, thresholdPaceSPerKm: null },
        bodyWeightKg: null,
      }),
    ).toEqual({ de: "nada", valor: null });
  });
});

describe("ftpAGuardar — el FTP de la fila de bici sale SOLO de lo que él tocó", () => {
  const base = {
    wkgEditado: undefined,
    vatiosEditados: undefined,
    wkgSuyo: null,
    vatiosSuyos: null,
    bodyWeightKg: 72.5,
  };

  it("caso f9c8: con el 5,20 del nivel en la fila, tocar solo los vatios guarda vatios ÷ peso, NO el 5,20", () => {
    expect(ftpAGuardar({ ...base, vatiosEditados: 290 })).toEqual({
      ok: true,
      wkg: 4,
      vatios: 290,
    });
  });

  it("solo vatios y sin peso, sin W/kg propio → falta el peso (no se inventa el W/kg)", () => {
    expect(
      ftpAGuardar({ ...base, vatiosEditados: 290, bodyWeightKg: null }),
    ).toEqual({ ok: false, falta: "peso" });
  });

  it("solo vatios y sin peso, con W/kg propio → se queda su W/kg y van sus vatios", () => {
    expect(
      ftpAGuardar({
        ...base,
        vatiosEditados: 300,
        wkgSuyo: 4,
        bodyWeightKg: null,
      }),
    ).toEqual({ ok: true, wkg: 4, vatios: 300 });
  });

  it("solo W/kg → ese W/kg y vatios null (el servidor los deriva; los de antes descuadrarían el par)", () => {
    expect(
      ftpAGuardar({ ...base, wkgEditado: 4.2, wkgSuyo: 4, vatiosSuyos: 290 }),
    ).toEqual({ ok: true, wkg: 4.2, vatios: null });
  });

  it("los dos → los dos, tal cual", () => {
    expect(ftpAGuardar({ ...base, wkgEditado: 4.2, vatiosEditados: 300 })).toEqual({
      ok: true,
      wkg: 4.2,
      vatios: 300,
    });
  });

  it("vacía los vatios con W/kg propio → su W/kg, vatios derivados por el servidor", () => {
    expect(
      ftpAGuardar({ ...base, vatiosEditados: null, wkgSuyo: 4, vatiosSuyos: 290 }),
    ).toEqual({ ok: true, wkg: 4, vatios: null });
  });

  it("vacía los vatios con el W/kg del nivel en la fila → falta el FTP", () => {
    expect(ftpAGuardar({ ...base, vatiosEditados: null })).toEqual({
      ok: false,
      falta: "ftp",
    });
  });

  it("vacía el W/kg con sus vatios en la fila → W/kg = sus vatios ÷ peso, y van sus vatios", () => {
    expect(
      ftpAGuardar({ ...base, wkgEditado: null, wkgSuyo: 4, vatiosSuyos: 290 }),
    ).toEqual({ ok: true, wkg: 4, vatios: 290 });
  });
});

describe("mensajeUmbralGuardado — el aviso cuenta lo que pasó con el TSS", () => {
  it("recalculado: dice cuántas actividades, y es un éxito", () => {
    const m = mensajeUmbralGuardado({
      estado: "recalculado",
      actualizadas: 12,
      sinBase: 0,
      bloqueadas: 0,
    });
    expect(m.tono).toBe("ok");
    expect(m.texto).toContain("TSS recalculado en 12 actividades");
  });

  it("bloqueadas por permisos: es un aviso, no un éxito", () => {
    const m = mensajeUmbralGuardado({
      estado: "recalculado",
      actualizadas: 3,
      sinBase: 0,
      bloqueadas: 2,
    });
    expect(m.tono).toBe("aviso");
    expect(m.texto).toContain("2 actividades no se dejaron recalcular");
  });

  it("FC: no habla de zonas (la FC no las mueve) y la máxima sola no es un aviso", () => {
    const r = mensajeUmbralGuardado({ estado: "recalculado", actualizadas: 5, sinBase: 0, bloqueadas: 0 }, "fc");
    expect(r).toEqual({ tono: "ok", texto: "FC guardada y TSS recalculado en 5 actividades." });
    const soloMax = mensajeUmbralGuardado({ estado: "sin_cambio", motivo: "la FC máxima no entra en el TSS." }, "fc");
    expect(soloMax.tono).toBe("ok");
    expect(soloMax.texto).not.toMatch(/zonas/i);
    const fallido = mensajeUmbralGuardado({ estado: "fallido", motivo: "x" }, "fc");
    expect(fallido.tono).toBe("aviso");
    expect(fallido.texto).toContain("Recalcular TSS");
  });

  it("fallido o sin cambio: nunca promete «TSS al día»", () => {
    for (const tss of [
      { estado: "fallido", motivo: "x" } as const,
      { estado: "sin_cambio", motivo: "falta el peso" } as const,
    ]) {
      const m = mensajeUmbralGuardado(tss);
      expect(m.tono).toBe("aviso");
      expect(m.texto).not.toMatch(/TSS al día/);
    }
  });
});

describe("physiologyTrasDescartar — descartar devuelve el TSS al umbral del entrenador", () => {
  const vacio = { cssSwimSPer100m: null, thresholdPaceSPerKm: null, ftpWatts: null };

  it("carrera: physiology lleva el ritmo del atleta y el entrenador no tiene umbral → se vacía", () => {
    expect(
      physiologyTrasDescartar({
        code: "carrera",
        propuesta: { paceSeconds: 220, cyclingDecimal: null },
        physiology: { ...vacio, thresholdPaceSPerKm: 220 },
        umbralDelEntrenador: null,
        bodyWeightKg: 72.5,
      }),
    ).toEqual({ threshold_pace_s_per_km: null });
  });

  it("ciclismo: 193 W a 72,5 kg es la propuesta 2,66 W/kg → vuelve al W/kg del entrenador en vatios", () => {
    expect(
      physiologyTrasDescartar({
        code: "ciclismo",
        propuesta: { paceSeconds: null, cyclingDecimal: 2.66 },
        physiology: { ...vacio, ftpWatts: 193 },
        umbralDelEntrenador: { paceSeconds: null, cyclingDecimal: 3 },
        bodyWeightKg: 72.5,
      }),
    ).toEqual({ ftp_watts: 218 });
  });

  it("si physiology NO lleva el valor propuesto (lo puso el entrenador), no se toca", () => {
    expect(
      physiologyTrasDescartar({
        code: "ciclismo",
        propuesta: { paceSeconds: null, cyclingDecimal: 2.66 },
        physiology: { ...vacio, ftpWatts: 260 },
        umbralDelEntrenador: { paceSeconds: null, cyclingDecimal: 3.5 },
        bodyWeightKg: 72.5,
      }),
    ).toBeNull();
    expect(
      physiologyTrasDescartar({
        code: "natacion",
        propuesta: { paceSeconds: 88, cyclingDecimal: null },
        physiology: { ...vacio, cssSwimSPer100m: 70 },
        umbralDelEntrenador: { paceSeconds: 70, cyclingDecimal: null },
        bodyWeightKg: null,
      }),
    ).toBeNull();
  });
});
