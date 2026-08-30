import { describe, expect, it } from "vitest";

import {
  computeProyeccionAtp,
  semanasHasta,
  MARGEN_MANTENIMIENTO,
  type ProyeccionAtpInput,
} from "@/lib/planning/proyeccion-atp";

/** Caso base: triatleta, evento A olímpico, sin ajuste de edad ni ciclo. */
function base(over: Partial<ProyeccionAtpInput> = {}): ProyeccionAtpInput {
  return {
    ctl_actual: 15,
    ctl_objetivo_coach: null,
    semanas: 16,
    disciplina: "triathlon",
    prioridad: "A",
    distancia: "olympic",
    edad_atleta: null,
    semanas_de_carga_por_ciclo: null,
    ...over,
  };
}

describe("computeProyeccionAtp — LA pregunta del entrenador", () => {
  it("«CTL 15, 16 semanas, quiere 60»: contesta con TSS semanal y dice que SÍ es segura", () => {
    const p = computeProyeccionAtp(base({ ctl_objetivo_coach: 60 }));

    // 45 puntos de CTL en 16 semanas = 2,81/sem, por debajo del cap 4,5.
    expect(p.ctl_objetivo).toBe(60);
    expect(p.objetivo_procedencia).toBe("coach");
    expect(p.rampa_pedida).toBeCloseTo(2.81, 2);
    expect(p.cap).toBeCloseTo(4.5, 2);
    expect(p.dentro_del_cap).toBe(true);
    expect(p.exceso).toBeNull();
    // 60 TSS/día × 7 × 1,05 de amortización de deload.
    expect(p.tss_semanal).toBe(441);
    expect(p.tss_diario).toBe(60);
    expect(p.regimen).toBe("rampa");
    expect(p.avisos.filter((a) => a.gravedad === "critico")).toHaveLength(0);
  });

  it("la misma subida en 6 semanas se pasa del cap, y dice CUÁNTO y qué alcanza de verdad", () => {
    const p = computeProyeccionAtp(base({ ctl_objetivo_coach: 60, semanas: 6 }));

    expect(p.rampa_pedida).toBeCloseTo(7.5, 2);
    expect(p.cap).toBeCloseTo(4.5, 2);
    expect(p.dentro_del_cap).toBe(false);
    expect(p.exceso).toBeCloseTo(3, 2);
    // 45 puntos a 4,5/sem = 10 semanas.
    expect(p.semanas_necesarias).toBe(10);
    // Con la rampa capada solo llega a 15 + 4,5×6 = 42.
    expect(p.ctl_objetivo).toBe(42);

    const critico = p.avisos.find((a) => a.clave === "rampa_excede_cap");
    expect(critico?.gravedad).toBe("critico");
    expect(critico?.texto).toContain("10 semanas");
    expect(critico?.texto).toContain("42");
  });

  it("carrera pura lleva el sub-cap 5 de D-B, no el 8", () => {
    const tri = computeProyeccionAtp(
      base({ ctl_actual: 40, ctl_objetivo_coach: 90, semanas: 8 }),
    );
    const run = computeProyeccionAtp(
      base({
        ctl_actual: 40,
        ctl_objetivo_coach: 90,
        semanas: 8,
        disciplina: "running",
        distancia: "marathon",
      }),
    );

    // min(0,30×40, 8) = 8   vs   min(0,30×40, 5) = 5
    expect(tri.cap).toBeCloseTo(8, 2);
    expect(run.cap).toBeCloseTo(5, 2);
    expect(run.ctl_objetivo).toBeLessThan(tri.ctl_objetivo);
  });
});

describe("computeProyeccionAtp — no todo plan es una rampa hacia arriba", () => {
  it("objetivo por debajo del margen del 5% ⇒ MANTENIMIENTO", () => {
    // 47 < 50 × 0,95 = 47,5
    const p = computeProyeccionAtp(
      base({ ctl_actual: 50, ctl_objetivo_coach: 47 }),
    );
    expect(p.regimen).toBe("mantenimiento");
    expect(p.avisos.some((a) => a.clave === "mantenimiento")).toBe(true);
    expect(p.ctl_objetivo).toBe(47);
  });

  it("la decisión del coach es «< 0,95», NO «≤»: justo en 0,95 todavía es sostener", () => {
    const justo = 50 * MARGEN_MANTENIMIENTO; // 47,5
    const p = computeProyeccionAtp(
      base({ ctl_actual: 50, ctl_objetivo_coach: justo }),
    );
    expect(p.regimen).toBe("sostener");
  });

  it("objetivo dentro del margen ⇒ SOSTENER, y no se avisa de rampa", () => {
    const p = computeProyeccionAtp(
      base({ ctl_actual: 50, ctl_objetivo_coach: 49 }),
    );
    expect(p.regimen).toBe("sostener");
    expect(p.dentro_del_cap).toBe(true);
    expect(p.avisos.some((a) => a.clave === "sostener")).toBe(true);
  });

  it("bajar de CTL no se capa: la rampa negativa pasa entera", () => {
    const p = computeProyeccionAtp(
      base({ ctl_actual: 80, ctl_objetivo_coach: 40, semanas: 4 }),
    );
    expect(p.rampa_pedida).toBeCloseTo(-10, 2);
    expect(p.dentro_del_cap).toBe(true);
    expect(p.exceso).toBeNull();
    expect(p.ctl_objetivo).toBe(40);
  });
});

describe("computeProyeccionAtp — sin objetivo del coach", () => {
  it("cae al fallback +10% de D-B y lo DECLARA como default, no como medida", () => {
    const p = computeProyeccionAtp(base({ ctl_actual: 100 }));
    expect(p.ctl_objetivo).toBe(110);
    expect(p.objetivo_procedencia).toBe("defecto");
    expect(p.rampa_pedida).toBeNull();

    const aviso = p.avisos.find((a) => a.clave === "sin_objetivo");
    expect(aviso).toBeDefined();
    expect(aviso?.texto).toContain("+10%");
  });

  it("los avisos NO nombran pantallas ni pestañas: el enlace lo pone la UI", () => {
    // Un aviso que dice dónde pulsar solo lo puede escribir quien puede
    // pulsarlo. Este módulo es puro y lo consumen varias superficies.
    for (const caso of [
      base({ ctl_actual: 100 }),
      base({ semanas: 3 }),
      base({ ctl_objetivo_coach: 60, semanas: 6 }),
      base({ ctl_actual: 50, ctl_objetivo_coach: 47 }),
    ]) {
      for (const aviso of computeProyeccionAtp(caso).avisos) {
        expect(aviso.texto).not.toMatch(/pesta[ñn]a|pantalla|pulsa|haz clic|men[úu]/i);
      }
    }
  });

  it("NO es el +15% viejo", () => {
    expect(computeProyeccionAtp(base({ ctl_actual: 100 })).ctl_objetivo).not.toBe(115);
  });
});

describe("computeProyeccionAtp — ventana del evento y reparto de semanas", () => {
  it("A olímpico a 16 semanas: 1 semana de descarga, 15 de carga, 3 REC dentro", () => {
    const p = computeProyeccionAtp(base({ ctl_objetivo_coach: 60 }));
    expect(p.semanas_descarga).toBe(1);
    expect(p.semanas_carga).toBe(15);
    expect(p.microciclos).toHaveLength(15);
    expect(p.semanas_rec).toBe(3);
    expect(p.ventana_insuficiente).toBe(false);
    expect(p.ventana.taper_days).toBe(7);
    expect(p.ventana.recovery_days).toBe(14);
    expect(p.ventana.target_tsb).toEqual({ min: 15, max: 25 });
  });

  it("ventana corta: el suelo de 4 semanas de carga se come la descarga y se AVISA", () => {
    const p = computeProyeccionAtp(base({ semanas: 3 }));
    expect(p.semanas_descarga).toBe(0);
    expect(p.ventana_insuficiente).toBe(true);
    const aviso = p.avisos.find((a) => a.clave === "ventana_insuficiente");
    expect(aviso?.gravedad).toBe("critico");
    expect(aviso?.texto).toContain("7 días");
  });

  it("prioridad C no afina por doctrina, y eso NO es ventana insuficiente", () => {
    const p = computeProyeccionAtp(base({ prioridad: "C", semanas: 12 }));
    expect(p.semanas_descarga).toBe(0);
    expect(p.ventana_insuficiente).toBe(false);
    expect(p.avisos.some((a) => a.clave === "ventana_insuficiente")).toBe(false);
  });

  it("el ciclo de recuperación del atleta manda sobre el 3+1 por defecto", () => {
    const porDefecto = computeProyeccionAtp(base({ ctl_objetivo_coach: 60 }));
    const con2mas1 = computeProyeccionAtp(
      base({ ctl_objetivo_coach: 60, semanas_de_carga_por_ciclo: 2 }),
    );
    // 2+1 mete una descarga cada 3 semanas: más REC que 3+1 en la misma ventana.
    expect(con2mas1.semanas_rec).toBeGreaterThan(porDefecto.semanas_rec);
  });

  it("el ajuste de edad alarga la recuperación desde los 50", () => {
    const joven = computeProyeccionAtp(base({ edad_atleta: 30 }));
    const veterano = computeProyeccionAtp(base({ edad_atleta: 55 }));
    expect(veterano.ventana.recovery_days).toBeGreaterThan(
      joven.ventana.recovery_days,
    );
  });
});

describe("computeProyeccionAtp — el atleta REAL de la base (medido 2026-08-30)", () => {
  /**
   * Único atleta con CTL: 15,79 el 2026-08-29, 91 días de PMC, evento A
   * olímpico el 2026-09-20 y `target_ctl` sin fijar. Fijado como test para que
   * la tarjeta no pueda cambiar de respuesta sin que alguien lo vea.
   */
  it("CTL 15,79 · 3 semanas · sin objetivo ⇒ 125 TSS/sem y ventana insuficiente", () => {
    const p = computeProyeccionAtp({
      ctl_actual: 15.7858,
      ctl_objetivo_coach: null,
      semanas: 3,
      disciplina: "triathlon",
      prioridad: "A",
      distancia: "olympic",
      edad_atleta: 22,
      semanas_de_carga_por_ciclo: null,
    });

    expect(p.ctl_objetivo).toBe(17); // 15,79 × 1,10 redondeado
    expect(p.objetivo_procedencia).toBe("defecto");
    expect(p.tss_semanal).toBe(125); // 17 × 7 × 1,05
    expect(p.cap).toBeCloseTo(4.74, 2); // 0,30 × 15,79 (por debajo del 8)
    expect(p.dentro_del_cap).toBe(true);
    expect(p.ventana_insuficiente).toBe(true);
    expect(p.semanas_carga).toBe(3);
    expect(p.microciclos).toEqual(["CARGA", "CARGA", "IMPACTO"]);
    expect(p.avisos.map((a) => a.clave)).toEqual([
      "ventana_insuficiente",
      "sin_objetivo",
    ]);
  });
});

describe("computeProyeccionAtp — entradas imposibles", () => {
  it("sin semanas no hay plan que proyectar", () => {
    expect(() => computeProyeccionAtp(base({ semanas: 0 }))).toThrow(/semanas/);
    expect(() => computeProyeccionAtp(base({ semanas: -4 }))).toThrow(/semanas/);
  });

  it("CTL negativo o no finito falla pronto", () => {
    expect(() => computeProyeccionAtp(base({ ctl_actual: -1 }))).toThrow(/ctl_actual/);
    expect(() => computeProyeccionAtp(base({ ctl_actual: Number.NaN }))).toThrow(
      /ctl_actual/,
    );
  });

  it("CTL 0 (atleta sin histórico) no revienta: cap 0 y objetivo 0", () => {
    const p = computeProyeccionAtp(base({ ctl_actual: 0 }));
    expect(p.cap).toBe(0);
    expect(p.ctl_objetivo).toBe(0);
  });
});

describe("semanasHasta", () => {
  it("redondea hacia arriba: 21 días son 3 semanas, 22 son 4", () => {
    expect(semanasHasta("2026-08-30", "2026-09-20")).toBe(3);
    expect(semanasHasta("2026-08-30", "2026-09-21")).toBe(4);
  });

  it("un evento pasado no se proyecta hacia atrás: sale <= 0", () => {
    expect(semanasHasta("2026-08-30", "2026-08-01")).toBeLessThan(0);
    expect(semanasHasta("2026-08-30", "2026-08-30")).toBe(0);
  });

  it("fecha basura ⇒ 0, nunca NaN", () => {
    expect(semanasHasta("no-es-fecha", "2026-09-20")).toBe(0);
  });
});
