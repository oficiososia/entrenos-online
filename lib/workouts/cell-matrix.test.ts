import { describe, it, expect } from "vitest";

import {
  AVISO_TECHO_NIVEL,
  buildCellMatrixSkeleton,
  continuityTargetsFromAnchors,
  esCompuesta,
  esTopeDeHueco,
  motivoDeHueco,
  textoDeHueco,
  mejorCompuesta,
  notacionDeCasilla,
  piezaEfectiva,
  validShapes,
  volumeSteps,
  type CellMatrixSkeleton,
  stepRatioForLevel,
  avisoDeEscalon,
  uniformStepRatios,
  CONTINUITY_MATCH_RATIO,
  DEFAULT_CONTINUITY_TARGETS,
  DEFAULT_MAX_REPS,
  DEFAULT_STEP_RATIO,
  NIVELES,
  STEP_RATIO_BY_LEVEL,
  STEP_RATIO_BY_LEVEL_CATALOGO_COACH,
  STEP_RATIO_BY_LEVEL_CALENDARIO_COACH,
  STEP_RATIO_EVIDENCE_RANGE,
  COACH_CALENDAR_STEP_RATIO,
  STEP_TOLERANCE,
  STEP_BAND,
  VOLUME_TOLERANCE,
  sameContinuity,
} from "@/lib/workouts/cell-matrix";
import { LADDER_DOCTRINE } from "@/lib/workouts/ladder-grammar";

it("el escalón por defecto es +10%, el techo de la banda más segura de Frandsen 2025", () => {
  expect(DEFAULT_STEP_RATIO).toBe(0.1);
  expect(STEP_TOLERANCE).toBe(0.03);
});

/**
 * Los casos vienen de la primera tirada REAL del motor
 * (scripts/eval/_rejilla-celda-z3.md, Terra, 2026-08-14): cada `it` de la
 * primera sección reproduce un fallo concreto que salió allí y comprueba que
 * el esqueleto determinista ya no puede producirlo.
 */
describe("validShapes", () => {
  it("nunca devuelve la pieza corta que el modelo soltó (28x50 en una zona de tempo)", () => {
    const shapes = validShapes(1400, 25, 100);
    expect(shapes.every((s) => s.piece >= 100)).toBe(true);
    expect(shapes.some((s) => s.reps === 28 && s.piece === 50)).toBe(false);
  });

  it("respeta la ley dura de <30 repeticiones", () => {
    // Con pieza mínima de 25 m, 1000 m daría 40x25: queda fuera por repeticiones.
    const shapes = validShapes(1000, 25, 25);
    expect(shapes.every((s) => s.reps <= DEFAULT_MAX_REPS)).toBe(true);
  });

  it("toda pieza es múltiplo de la piscina y el volumen cuadra EXACTO", () => {
    for (const v of [1000, 1200, 1400, 1600]) {
      for (const s of validShapes(v, 25, 100)) {
        expect(s.piece % 25).toBe(0);
        expect(s.reps * s.piece).toBe(v);
      }
    }
  });

  it("ordena de más fraccionado a más continuo (hacia el esfuerzo continuo)", () => {
    const shapes = validShapes(1200, 25, 100);
    const conts = shapes.map((s) => s.continuity);
    expect(conts).toEqual([...conts].sort((a, b) => a - b));
    expect(shapes.at(-1)!.reps).toBe(1); // el último es el continuo
  });

  it("no inventa formas cuando el volumen no se deja partir", () => {
    // 1075 = 43 × 25. Con pieza ≥100 solo cabe el continuo (1075) porque 43 es primo.
    const shapes = validShapes(1075, 25, 100);
    expect(shapes).toHaveLength(1);
    expect(shapes[0]!.reps).toBe(1);
  });
});

describe("buildCellMatrixSkeleton", () => {
  const VOLS = [1000, 1200, 1400];

  it("la fila significa lo MISMO en las tres columnas (era el fallo de fondo)", () => {
    const sk = buildCellMatrixSkeleton({ volumes: VOLS, quantum: 25, minPiece: 100 });
    // La fila de continuidad ≈0,25 debe ser 4 repeticiones en los tres volúmenes:
    // 4x250, 4x300, 4x350. El motor había dado 4x250 / 4x300 / 7x200.
    const fila = sk.rows.find((r) => Math.abs(r.targetContinuity - 0.25) < 1e-9)!;
    expect(fila.cells.map((c) => c?.reps)).toEqual([4, 4, 4]);
    expect(fila.cells.map((c) => c?.piece)).toEqual([250, 300, 350]);
  });

  it("cada columna mantiene su volumen invariante en todas las filas", () => {
    const sk = buildCellMatrixSkeleton({ volumes: VOLS, quantum: 25, minPiece: 100 });
    for (const row of sk.rows) {
      row.cells.forEach((c, i) => {
        if (c) expect(c.reps * c.piece).toBe(VOLS[i]);
      });
    }
  });

  it("la continuidad sube monótona al bajar por las filas", () => {
    const sk = buildCellMatrixSkeleton({ volumes: VOLS, quantum: 25, minPiece: 100 });
    for (let col = 0; col < VOLS.length; col++) {
      const conts = sk.rows.map((r) => r.cells[col]?.continuity).filter((x): x is number => x != null);
      expect(conts).toEqual([...conts].sort((a, b) => a - b));
    }
  });

  it("NO emite dos filas idénticas para llegar a un número (el peldaño duplicado)", () => {
    const sk = buildCellMatrixSkeleton({ volumes: VOLS, quantum: 25, minPiece: 100 });
    const firmas = sk.rows.map((r) => r.cells.map((c) => (c ? `${c.reps}x${c.piece}` : "-")).join("|"));
    expect(new Set(firmas).size).toBe(firmas.length);
  });

  it("el número de filas sale de la geometría, no de la convención de 10", () => {
    // Un volumen primo-en-cuartos deja MUY pocas formas: la matriz debe
    // encogerse sola en vez de rellenar.
    const sk = buildCellMatrixSkeleton({ volumes: [1075], quantum: 25, minPiece: 100 });
    expect(sk.rows).toHaveLength(1);
    expect(sk.avisos.some((a) => a.includes("geometría"))).toBe(true);
  });

  it("declara los huecos en vez de taparlos", () => {
    // 1400 no admite continuidad ~1/12 con pieza ≥200: el hueco debe salir dicho.
    const sk = buildCellMatrixSkeleton({ volumes: [1200, 1400], quantum: 25, minPiece: 200 });
    const conHueco = sk.rows.some((r) => r.cells.includes(null));
    if (conHueco) expect(sk.avisos.some((a) => a.startsWith("hueco:"))).toBe(true);
  });
});

/* ========================================================================== */
/* EL EJE DE FILAS VA ANCLADO EN SUS PELDAÑOS (2026-08-16)                    */
/* ========================================================================== */

describe("continuityTargetsFromAnchors", () => {
  /**
   * Sus diez peldaños REALES de carrera·Z3·desarrollo_activar·N5 (block 5),
   * medidos con `measureHardness` el 2026-08-16. Todos son 13.000 m en zona;
   * lo que cambia es la forma.
   */
  const BLOCK_5 = [
    0.038461, // 26x500 r=15"
    0.052632, // 18x700 +400
    0.076923, // 13x1000
    0.1, // 10x1300
    0.111888, // 8x1500 +1000
    0.147783, // 6x2000 +1000
    0.218935, // 4x3000 +1000
    0.502959, // 7000+6000
    0.526627, // 8000+5000
    1, // 13000 continuo
  ];

  it("TODA continuidad suya tiene fila (era 6 de 10 con la rejilla por defecto)", () => {
    const targets = continuityTargetsFromAnchors(BLOCK_5).map((t) => t.continuity);
    for (const c of BLOCK_5) {
      expect(targets.some((t) => sameContinuity(t, c))).toBe(true);
    }
    // Y la condición PUEDE ser falsa: con la rejilla por defecto no lo era.
    const conDefault = DEFAULT_CONTINUITY_TARGETS;
    const cubiertos = BLOCK_5.filter((c) => conDefault.some((t) => sameContinuity(t, c)));
    expect(cubiertos).toHaveLength(6);
  });

  it("no fabrica dos filas que sean la misma: dedup con `sameContinuity`", () => {
    const targets = continuityTargetsFromAnchors(BLOCK_5).map((t) => t.continuity);
    for (let i = 1; i < targets.length; i++) {
      expect(sameContinuity(targets[i - 1]!, targets[i]!)).toBe(false);
    }
    // Sus 0,503 y 0,527 son la MISMA fila (4,5% relativo): una sola.
    expect(targets.filter((t) => t > 0.4 && t < 0.7)).toHaveLength(1);
  });

  it("el ANCLA gana al relleno cuando chocan — la fila la pone él", () => {
    // 0,077 (su 13x1000) y 1/12 = 0,0833 caen dentro del ±15%: sobrevive el suyo.
    const targets = continuityTargetsFromAnchors(BLOCK_5);
    const cerca = targets.filter((t) => sameContinuity(t.continuity, 1 / 12));
    expect(cerca).toHaveLength(1);
    expect(cerca[0]!.origen).toBe("ancla");
    expect(cerca[0]!.continuity).toBeCloseTo(0.076923, 5);
  });

  it("el relleno SIGUE entrando donde no choca: la variedad no se recorta", () => {
    // Entre su 0,219 y su 0,503 no hay nada suyo; 1/3 tiene que colarse ahí.
    const targets = continuityTargetsFromAnchors(BLOCK_5);
    const relleno = targets.filter((t) => t.origen === "relleno").map((t) => t.continuity);
    expect(relleno).toContain(1 / 3);
    expect(relleno).toContain(1 / 8);
    expect(relleno.length).toBeGreaterThan(0);
  });

  it("sin anclas se comporta EXACTAMENTE como la rejilla por defecto", () => {
    expect(continuityTargetsFromAnchors([]).map((t) => t.continuity)).toEqual(
      [...DEFAULT_CONTINUITY_TARGETS].sort((a, b) => a - b),
    );
    expect(continuityTargetsFromAnchors([]).every((t) => t.origen === "relleno")).toBe(true);
  });

  it("descarta ceros y negativos en vez de fabricar una fila imposible", () => {
    const targets = continuityTargetsFromAnchors([0, -1, 0.25]);
    expect(targets.every((t) => t.continuity > 0)).toBe(true);
    expect(targets.some((t) => t.origen === "ancla" && t.continuity === 0.25)).toBe(true);
  });

  it("la tolerancia es la MISMA con la que se ubica un entreno (una vara)", () => {
    // Si el dedup usara otra banda, habría filas que `ubicarSemilla` no
    // reconocería como suyas. Se comprueba atándolas: dos anclas separadas justo
    // por encima de la banda son dos filas; justo por debajo, una.
    const justoFuera = [0.1, 0.1 / (1 - CONTINUITY_MATCH_RATIO) + 1e-6];
    const justoDentro = [0.1, 0.1 * (1 + CONTINUITY_MATCH_RATIO * 0.5)];
    expect(continuityTargetsFromAnchors(justoFuera, []).length).toBe(2);
    expect(continuityTargetsFromAnchors(justoDentro, []).length).toBe(1);
  });
});

describe("buildCellMatrixSkeleton con el eje anclado", () => {
  it("una fila anclada en él sobrevive si la geometría la puede realizar", () => {
    // 26x500 = 13.000: la fila 0,0385 existe de verdad a ese volumen.
    const sk = buildCellMatrixSkeleton({
      volumes: [13000],
      quantum: 100,
      minPiece: 400,
      maxPiece: 13000,
      volumeTolerance: VOLUME_TOLERANCE,
      continuityTargets: continuityTargetsFromAnchors([1 / 26, 1 / 13, 1]).map((t) => t.continuity),
    });
    const fila = sk.rows.find((r) => sameContinuity(r.targetContinuity, 1 / 26));
    expect(fila).toBeDefined();
    expect(`${fila!.cells[0]!.reps}x${fila!.cells[0]!.piece}`).toBe("26x500");
  });

  it("«más cercana» se mide en la escala del eje, que es multiplicativa", () => {
    // Con distancia ABSOLUTA, 16x100 (0,0625) empataba entre las filas 0,0417 y
    // 0,0833 y se lo llevaba la primera del array — una forma en la fila de las
    // 24 piezas. En relativo gana 0,0833, que es a la que se parece.
    const sk = buildCellMatrixSkeleton({
      volumes: [1600],
      quantum: 50,
      minPiece: 50,
      maxPiece: 800,
      volumeTolerance: VOLUME_TOLERANCE,
      continuityTargets: [1 / 24, 1 / 12, 1 / 4],
    });
    const fila = sk.rows.find((r) => Math.abs(r.targetContinuity - 1 / 12) < 1e-9);
    expect(fila).toBeDefined();
    expect(`${fila!.cells[0]!.reps}x${fila!.cells[0]!.piece}`).toBe("16x100");
    expect(sk.rows.some((r) => Math.abs(r.targetContinuity - 1 / 24) < 1e-9)).toBe(false);
  });

  it("una fila anclada que la geometría no puede realizar se cae, y se dice", () => {
    // A 1.400 m con grano 25 y pieza ≥100 no hay forma de 24 piezas efectivas.
    const sk = buildCellMatrixSkeleton({
      volumes: [1400],
      quantum: 25,
      minPiece: 100,
      continuityTargets: continuityTargetsFromAnchors([1 / 24]).map((t) => t.continuity),
    });
    expect(sk.rows.some((r) => sameContinuity(r.targetContinuity, 1 / 24))).toBe(false);
    expect(sk.avisos.some((a) => a.includes("geometría"))).toBe(true);
  });

  it("avisa si el eje anclado se pasa de sus 10 filas, pero NO recorta", () => {
    // Recortar significaría borrar una fila suya. Diez anclas separadas + relleno.
    const anclas = [1 / 26, 1 / 19, 1 / 13, 1 / 10, 1 / 7, 1 / 5, 1 / 3, 1 / 2, 1];
    const sk = buildCellMatrixSkeleton({
      volumes: [13000, 14300],
      quantum: 100,
      minPiece: 400,
      maxPiece: 13000,
      volumeTolerance: VOLUME_TOLERANCE,
      continuityTargets: continuityTargetsFromAnchors(anclas).map((t) => t.continuity),
    });
    if (sk.rows.length > NIVELES) {
      expect(sk.avisos.some((a) => a.includes(`más que las ${NIVELES}`))).toBe(true);
    } else {
      // La condición puede ser falsa, y aquí lo es: entonces NO debe avisar.
      expect(sk.avisos.some((a) => a.includes(`más que las ${NIVELES}`))).toBe(false);
    }
  });
});

describe("volumeSteps", () => {
  const OPTS = { minPiece: 100 };
  /** Un nivel cualquiera; con la tabla por defecto los diez valen +10%. */
  const N5 = { levelN: 5, columns: 1 };

  it("el incremento es PROPORCIONAL: al doble de base, el doble de metros", () => {
    const chico = volumeSteps(1000, N5, 25, OPTS);
    const grande = volumeSteps(2000, N5, 25, OPTS);
    const subeChico = chico[1]!.volume - 1000;
    const subeGrande = grande[1]!.volume - 2000;
    expect(subeGrande).toBeGreaterThan(subeChico);
    // Y en RELATIVO los dos caen en la misma banda: es el mismo estímulo.
    expect(chico[1]!.real).toBeGreaterThanOrEqual(0.05);
    expect(grande[1]!.real).toBeGreaterThanOrEqual(0.05);
  });

  it("el incremento real cae en la banda del escalón pedido, sea cual sea", () => {
    // Se compara contra el ratio RESUELTO, no contra un 0,1 escrito aquí: si él
    // recalibra la tabla el test sigue midiendo la relación, que es lo que la
    // banda promete, y no un número que se quedaría obsoleto en silencio.
    for (const base of [800, 1000, 1400, 1750, 2400]) {
      const pasos = volumeSteps(base, { levelN: 5, columns: 2 }, 25, OPTS);
      const ratio = pasos[0]!.ratio;
      for (const p of pasos.slice(1)) {
        expect(p.real).toBeGreaterThanOrEqual(ratio * STEP_BAND[0] - 1e-9);
        expect(p.real).toBeLessThanOrEqual(ratio * STEP_BAND[1] + 1e-9);
      }
    }
  });

  it("la tolerancia de alineación es RELATIVA, no absoluta", () => {
    // 20x75 (0,050) y 28x50 (0,036) difieren en 0,014 — pasaban la tolerancia
    // absoluta de 0,02 y NO son la misma fila (28% de diferencia relativa).
    expect(sameContinuity(0.05, 1 / 28)).toBe(false);
    // 16x100 (0,0625) y 14x100 (0,0714) sí lo son: 12% relativo.
    expect(sameContinuity(1 / 16, 1 / 14)).toBe(true);
    expect(sameContinuity(0.25, 0.25)).toBe(true);
    expect(sameContinuity(0.5, 0.333)).toBe(false);
  });

  it("ningún volumen de la banda conserva más filas que el elegido", () => {
    const OPTS4 = { minPiece: 50, maxPiece: 800 };
    for (const base of [1400, 1000, 1800, 2000]) {
      const elegido = volumeSteps(base, N5, 25, OPTS4)[1]!;
      const previas = validShapes(base, 25, 50, DEFAULT_MAX_REPS, 800).map((s) => s.continuity);
      const conserva = (v: number) => {
        const formas = validShapes(v, 25, 50, DEFAULT_MAX_REPS, 800);
        return previas.filter((p) => formas.some((f) => sameContinuity(f.continuity, p))).length;
      };
      const ratio = stepRatioForLevel(N5.levelN);
      const lo = Math.ceil((base * (1 + ratio * STEP_BAND[0])) / 25) * 25;
      const hi = Math.floor((base * (1 + ratio * STEP_BAND[1])) / 25) * 25;
      for (let v = lo; v <= hi; v += 25) {
        expect(conserva(elegido.volume)).toBeGreaterThanOrEqual(conserva(v));
      }
    }
  });

  it("elige el volumen que ALINEA con la columna anterior, no el que más formas tiene", () => {
    // Desde 1000 m, 1050 admite 5 formas y 1100 solo 4 — pero 1050 casi no
    // comparte continuidades con 1000 y parte las filas. Debe ganar 1100.
    const pasos = volumeSteps(1000, N5, 25, OPTS);
    expect(pasos[1]!.volume).toBe(1100);
    expect(pasos[1]!.aligned).toBeGreaterThanOrEqual(3);
  });

  it("NO elige un volumen que se deje trocear mal (el 1550 que arruinó la columna)", () => {
    // 1550 solo admite `2x775` y `1x1550` con pieza ≥100: la columna salía con
    // `2x775` repetido en cuatro filas. Desde 1400 al +10%, 1550 está en banda
    // pero debe perder frente a un volumen con más formas.
    const pasos = volumeSteps(1400, N5, 25, OPTS);
    expect(pasos[1]!.volume).not.toBe(1550);
    expect(pasos[1]!.shapes).toBeGreaterThanOrEqual(3);
  });

  it("elegir columnas y pintar la rejilla usan LA MISMA tolerancia (2026-08-15)", () => {
    // El defecto: construirMatrizCelda pintaba con ±3% pero volumeSteps elegía
    // con divisibilidad exacta — el eje se optimizaba contra una rejilla que no
    // es la que se ve. El invariante que lo fija: el `shapes` que reporta cada
    // escalón debe ser EXACTAMENTE lo que validShapes cuenta con esa misma
    // tolerancia. Si alguien vuelve a dejar caer el argumento, esto se pone rojo.
    const OPTS4 = { minPiece: 50, maxPiece: 800, volumeTolerance: VOLUME_TOLERANCE };
    for (const base of [1700, 1800, 2000]) {
      for (const p of volumeSteps(base, N5, 25, OPTS4)) {
        expect(p.shapes).toBe(
          validShapes(p.volume, 25, 50, DEFAULT_MAX_REPS, 800, VOLUME_TOLERANCE).length,
        );
      }
    }
  });

  it("con la banda, un volumen de malos divisores deja de estar ciego a sus formas", () => {
    // 1700 = 68×25: con divisibilidad exacta y pieza ≥50 admite DOS formas.
    // La banda de ±3% ve las demás — que son las que la rejilla pintará.
    const sin = volumeSteps(1700, N5, 25, { minPiece: 50, maxPiece: 800 });
    const con = volumeSteps(1700, N5, 25, {
      minPiece: 50, maxPiece: 800, volumeTolerance: VOLUME_TOLERANCE,
    });
    expect(con[0]!.shapes).toBeGreaterThan(sin[0]!.shapes);
  });

  it("compone sobre el escalón anterior, no sobre la base", () => {
    const pasos = volumeSteps(1000, { levelN: 5, columns: 2 }, 25, OPTS);
    expect(pasos[2]!.volume).toBeGreaterThan(pasos[1]!.volume);
    expect(pasos[2]!.real).toBeCloseTo(pasos[2]!.volume / pasos[1]!.volume - 1, 9);
  });

  it("todo escalón cae en el múltiplo de piscina", () => {
    const tabla = uniformStepRatios(0.07);
    for (const p of volumeSteps(1750, { levelN: 5, columns: 3, table: tabla }, 25, OPTS)) {
      expect(p.volume % 25).toBe(0);
    }
  });
});

/* ========================================================================== */
/* EL ESCALÓN POR NIVEL: que exista no basta — tiene que EJECUTARSE           */
/* ========================================================================== */

describe("el escalón del eje de volumen es un parámetro POR NIVEL", () => {
  it("la tabla tiene una fila por nivel de la base (10, N1..N10)", () => {
    expect(NIVELES).toBe(10);
    expect(STEP_RATIO_BY_LEVEL).toHaveLength(NIVELES);
    expect(STEP_RATIO_BY_LEVEL_CATALOGO_COACH).toHaveLength(NIVELES);
    expect(STEP_RATIO_BY_LEVEL_CALENDARIO_COACH).toHaveLength(NIVELES);
  });

  it("el default es el de la literatura, uniforme, y NO inventa una curva por nivel", () => {
    // Que el parámetro se pueda fijar por nivel no significa que deba variar:
    // eso lo decide él. Si algún día estos diez dejan de ser iguales, que sea
    // porque alguien lo escribió a propósito y este test se lo dijo.
    expect([...STEP_RATIO_BY_LEVEL]).toEqual(new Array(NIVELES).fill(DEFAULT_STEP_RATIO));
  });

  it("lee la fila que toca: N1 es la primera y N10 la última", () => {
    const tabla = [0.05, 0.06, 0.07, 0.08, 0.09, 0.1, 0.11, 0.12, 0.13, 0.14] as const;
    expect(stepRatioForLevel(1, tabla)).toBeCloseTo(0.05, 9);
    expect(stepRatioForLevel(7, tabla)).toBeCloseTo(0.11, 9);
    expect(stepRatioForLevel(10, tabla)).toBeCloseTo(0.14, 9);
  });

  it("un nivel que no existe REVIENTA en vez de caer calladamente en N10", () => {
    for (const malo of [0, 11, -1, 5.5, NaN]) {
      expect(() => stepRatioForLevel(malo)).toThrow(RangeError);
    }
    expect(() => stepRatioForLevel(1)).not.toThrow();
    expect(() => stepRatioForLevel(10)).not.toThrow();
  });

  it("su ×1,20 de calendario NO se re-teclea: sale de LADDER_DOCTRINE", () => {
    // La sexta copia de un número de doctrina es cómo empiezan las divergencias
    // de este repositorio. Si él mueve la doctrina de escaleras, esto se mueve.
    expect(COACH_CALENDAR_STEP_RATIO).toBeCloseTo(LADDER_DOCTRINE.volumeStepRatio - 1, 9);
    expect(STEP_RATIO_BY_LEVEL_CALENDARIO_COACH[4]).toBeCloseTo(COACH_CALENDAR_STEP_RATIO, 9);
  });

  it("su catálogo medido SÍ varía por nivel, y por eso sirve para probar el eje", () => {
    const curva = [...STEP_RATIO_BY_LEVEL_CATALOGO_COACH];
    expect(new Set(curva).size).toBeGreaterThan(1);
    // Medido 2026-08-15 (scripts/tmp-medir-escalon-volumen-por-nivel.ts):
    // 987 transiciones que suben, mediana global ×1,143. Ningún nivel se sale
    // de la horquilla 11-17%.
    for (const r of curva) {
      expect(r).toBeGreaterThanOrEqual(0.11);
      expect(r).toBeLessThanOrEqual(0.17);
    }
  });

  describe("el aviso de horquilla se EJECUTA, y su condición puede ser falsa", () => {
    it("NO salta con la tabla en uso (+10%): está dentro de la evidencia", () => {
      for (let n = 1; n <= NIVELES; n++) expect(avisoDeEscalon(n)).toBeNull();
      const [lo, hi] = STEP_RATIO_EVIDENCE_RANGE;
      expect(DEFAULT_STEP_RATIO).toBeGreaterThanOrEqual(lo);
      expect(DEFAULT_STEP_RATIO).toBeLessThanOrEqual(hi);
    });

    it("SALTA con su ×1,20 de calendario, que es +20% y se sale por arriba", () => {
      const aviso = avisoDeEscalon(5, STEP_RATIO_BY_LEVEL_CALENDARIO_COACH);
      expect(aviso).toContain("+20.0%");
      expect(aviso).toContain("fuera de la horquilla");
    });

    it("SALTA también por abajo (+2%), no solo por arriba", () => {
      expect(avisoDeEscalon(3, uniformStepRatios(0.02))).toContain("fuera de la horquilla");
    });

    it("con su catálogo medido salta en UN nivel: N5 (+16,7%) pasa del 15%", () => {
      // Esto no es un fallo del código: es el dato. Nueve de sus diez niveles
      // caben en la horquilla de la literatura y N5 se sale por arriba. Queda
      // fijado en un test para que la próxima medición tenga que dar la cara si
      // lo cambia — y para que él lo vea al elegir tabla.
      const saltan: number[] = [];
      for (let n = 1; n <= NIVELES; n++) {
        if (avisoDeEscalon(n, STEP_RATIO_BY_LEVEL_CATALOGO_COACH) !== null) saltan.push(n);
      }
      expect(saltan).toEqual([5]);
    });

    it("el aviso VIAJA en cada columna del eje, no se queda en la función", () => {
      const OPTS = { minPiece: 100 };
      const conAviso = volumeSteps(
        1000,
        { levelN: 5, columns: 2, table: STEP_RATIO_BY_LEVEL_CALENDARIO_COACH },
        25,
        OPTS,
      );
      expect(conAviso.every((p) => p.avisos.some((a) => a.includes("fuera de la horquilla")))).toBe(true);
      const sinAviso = volumeSteps(1000, { levelN: 5, columns: 2 }, 25, OPTS);
      expect(sinAviso.every((p) => p.avisos.every((a) => !a.includes("fuera de la horquilla")))).toBe(true);
    });
  });

  describe("STEP_TOLERANCE deja de ser decorativa: avisa de lo que no se ha podido dar", () => {
    const OPTS = { minPiece: 50, maxPiece: 800 };
    const desvio = (p: { real: number; nominal: number }) => Math.abs(p.real - p.nominal);

    it("avisa cuando el eje no da lo pedido: a 1400 m se pide +10% y salen +14,3%", () => {
      const pasos = volumeSteps(1400, { levelN: 5, columns: 1 }, 25, OPTS);
      const col = pasos[1]!;
      expect(col.volume).toBe(1600);
      expect(col.real).toBeCloseTo(1600 / 1400 - 1, 9);
      expect(desvio(col)).toBeGreaterThan(STEP_TOLERANCE);
      expect(col.avisos.some((a) => a.includes("se pidió +10.0% y el eje da +14.3%"))).toBe(true);
    });

    it("NO avisa cuando el eje sí da lo pedido: a 1000 m el +10% sale clavado", () => {
      const col = volumeSteps(1000, { levelN: 5, columns: 1 }, 25, OPTS)[1]!;
      expect(col.volume).toBe(1100);
      expect(desvio(col)).toBeLessThanOrEqual(STEP_TOLERANCE);
      expect(col.avisos).toEqual([]);
    });

    it("el aviso y el desvío no se contradicen NUNCA, sobre bases reales", () => {
      // La regla y su condición, atadas: si hay aviso hay desvío y al revés.
      for (const base of [1000, 1200, 1400, 1600, 1800, 2000, 2400]) {
        for (const p of volumeSteps(base, { levelN: 5, columns: 2 }, 25, OPTS).slice(1)) {
          const dice = p.avisos.some((a) => a.includes("de margen"));
          expect(dice).toBe(desvio(p) > STEP_TOLERANCE);
        }
      }
    });
  });

  describe("EL PARÁMETRO SE USA DE VERDAD, de punta a punta", () => {
    const OPTS = { minPiece: 50, maxPiece: 800 };
    /** Escalones separados a propósito: +6% en N2, +14% en N8. */
    const TABLA = [0.1, 0.06, 0.1, 0.1, 0.1, 0.1, 0.1, 0.14, 0.1, 0.1] as const;

    it("cambiar la fila del nivel CAMBIA los volúmenes de la matriz", () => {
      // Si `volumeSteps` aceptara el nivel y luego siguiera con la constante,
      // estas dos listas saldrían idénticas. Es el fallo que este repositorio
      // repite: un parámetro que se acepta, se documenta y no se aplica.
      const lento = volumeSteps(1400, { levelN: 2, columns: 2, table: TABLA }, 25, OPTS);
      const rapido = volumeSteps(1400, { levelN: 8, columns: 2, table: TABLA }, 25, OPTS);
      expect(lento.map((p) => p.volume)).not.toEqual(rapido.map((p) => p.volume));
      expect(rapido.at(-1)!.volume).toBeGreaterThan(lento.at(-1)!.volume);
      expect(lento[0]!.ratio).toBeCloseTo(0.06, 9);
      expect(rapido[0]!.ratio).toBeCloseTo(0.14, 9);
    });

    it("cada columna dice de qué nivel y de qué escalón viene", () => {
      const pasos = volumeSteps(1400, { levelN: 8, columns: 2, table: TABLA }, 25, OPTS);
      expect(pasos.every((p) => p.levelN === 8)).toBe(true);
      expect(pasos.every((p) => Math.abs(p.ratio - 0.14) < 1e-9)).toBe(true);
      // Y el incremento pedido de cada columna es ese ratio, no otro.
      for (const p of pasos.slice(1)) expect(p.nominal).toBeCloseTo(0.14, 9);
    });

    it("el escalón del nivel llega hasta el ESQUELETO que ve el generador", () => {
      // El último eslabón puro: los volúmenes que `buildCellMatrixSkeleton`
      // convierte en columnas y que el prompt del generador enseña casilla a
      // casilla. Si el nivel se perdiera en medio, las dos matrices tendrían
      // las mismas columnas.
      const columnas = (levelN: number) =>
        buildCellMatrixSkeleton({
          volumes: volumeSteps(1400, { levelN, columns: 2, table: TABLA }, 25, OPTS).map((p) => p.volume),
          quantum: 25,
          minPiece: 50,
          maxPiece: 800,
        }).volumes;
      expect(columnas(2)).not.toEqual(columnas(8));
    });

    it("con dos columnas el escalón compone, y el nivel decide cuánto", () => {
      const pasos = volumeSteps(2000, { levelN: 8, columns: 2, table: TABLA }, 25, OPTS);
      const totalReal = pasos.at(-1)!.volume / pasos[0]!.volume - 1;
      // Dos escalones del 14% componen a ~+30%; la banda de búsqueda permite
      // desviarse, pero no hasta parecer un escalón del 10% (que daría ~+21%).
      expect(totalReal).toBeGreaterThan(0.21);
    });
  });
});

/* ========================================================================== */
/* EL TECHO DEL EJE DE VOLUMEN: el nivel fija el máximo, no la tasa            */
/* ========================================================================== */

describe("el techo del eje de volumen (VolumeAxisSpec.ceiling)", () => {
  const OPTS = { minPiece: 400, maxPiece: 13000, volumeTolerance: VOLUME_TOLERANCE };
  /**
   * Su celda REAL de carrera·Z3·desarrollo_activar. Columna de niveles entera y
   * poblada (medido 2026-08-16, `workout_blocks.zone_volume_meters`):
   *   N1 7.000 · N2 8.000 · N3 9.000 · N4 11.000 · N5 13.000 · N6 15.000 …
   * El techo del N5 son los 15.000 del N6 (block 6).
   */
  const N5_CARRERA = 13000;
  const TECHO_N6 = { valor: 15000, procedencia: "workout_blocks 6, zone_volume_meters" };

  it("NINGUNA columna cruza el techo, por muchas que se pidan", () => {
    for (const columnas of [1, 2, 3, 4, 6]) {
      const pasos = volumeSteps(
        N5_CARRERA,
        { levelN: 5, columns: columnas, ceiling: TECHO_N6 },
        100,
        OPTS,
      );
      for (const p of pasos) expect(p.volume).toBeLessThanOrEqual(TECHO_N6.valor);
    }
  });

  it("el aviso SALTA cuando el eje se para, con el techo, su procedencia y «subir de nivel»", () => {
    const pasos = volumeSteps(N5_CARRERA, { levelN: 5, columns: 4, ceiling: TECHO_N6 }, 100, OPTS);
    const ultima = pasos.at(-1)!;
    expect(ultima.topeDeNivel).toBe(true);
    const aviso = ultima.avisos.find((a) => a.startsWith(AVISO_TECHO_NIVEL))!;
    expect(aviso).toBeDefined();
    expect(aviso).toContain("15000");
    expect(aviso).toContain("workout_blocks 6");
    expect(aviso).toContain("SUBIR DE NIVEL");
  });

  it("y NO salta en una celda corta que ni se acerca — la condición puede ser falsa", () => {
    const pasos = volumeSteps(N5_CARRERA, { levelN: 5, columns: 1, ceiling: TECHO_N6 }, 100, OPTS);
    expect(pasos.every((p) => p.topeDeNivel !== true)).toBe(true);
    expect(pasos.flatMap((p) => p.avisos).some((a) => a.startsWith(AVISO_TECHO_NIVEL))).toBe(false);
    expect(pasos).toHaveLength(2);
  });

  it("sin techo el eje sube igual que siempre: nada cambia si nadie lo pasa", () => {
    const sin = volumeSteps(N5_CARRERA, { levelN: 5, columns: 4 }, 100, OPTS);
    const nulo = volumeSteps(N5_CARRERA, { levelN: 5, columns: 4, ceiling: null }, 100, OPTS);
    const declarado = volumeSteps(
      N5_CARRERA,
      { levelN: 5, columns: 4, ceiling: { valor: null, procedencia: "no hay N6" } },
      100,
      OPTS,
    );
    expect(nulo.map((p) => p.volume)).toEqual(sin.map((p) => p.volume));
    expect(declarado.map((p) => p.volume)).toEqual(sin.map((p) => p.volume));
    // Y sin techo llegan más lejos que con él: el techo está HACIENDO algo.
    const con = volumeSteps(N5_CARRERA, { levelN: 5, columns: 4, ceiling: TECHO_N6 }, 100, OPTS);
    expect(sin.at(-1)!.volume).toBeGreaterThan(con.at(-1)!.volume);
  });

  it("si el techo cae DENTRO de la banda, la columna se recorta en vez de perderse", () => {
    // Desde 13.000 al +10%, la banda va de 13.700 a 14.900. Con el techo en
    // 14.400 la columna sigue existiendo, tocando el techo o por debajo.
    const pasos = volumeSteps(
      13000,
      { levelN: 5, columns: 1, ceiling: { valor: 14400, procedencia: "test" } },
      100,
      OPTS,
    );
    expect(pasos).toHaveLength(2);
    expect(pasos[1]!.volume).toBeLessThanOrEqual(14400);
    expect(pasos[1]!.volume).toBeGreaterThan(13000);
  });

  it("con la base YA en el techo no se genera ni una columna, y se dice", () => {
    const pasos = volumeSteps(
      13000,
      { levelN: 5, columns: 3, ceiling: { valor: 13000, procedencia: "test" } },
      100,
      OPTS,
    );
    expect(pasos).toHaveLength(1);
    expect(pasos[0]!.topeDeNivel).toBe(true);
    expect(pasos[0]!.avisos.some((a) => a.startsWith(AVISO_TECHO_NIVEL))).toBe(true);
  });
});

describe("el techo de tramo continuo (maxPiece)", () => {
  it("no propone 1x1700 en umbral cuando el techo de la zona son 800 m", () => {
    const shapes = validShapes(1700, 25, 50, DEFAULT_MAX_REPS, 800);
    expect(shapes.every((s) => s.piece <= 800)).toBe(true);
    expect(shapes.some((s) => s.reps === 1)).toBe(false);
  });

  it("con techo, la fila más continua ya no es el bloque entero", () => {
    const sk = buildCellMatrixSkeleton({
      volumes: [1400, 1600],
      quantum: 25,
      minPiece: 50,
      maxPiece: 800,
    });
    for (const row of sk.rows) {
      for (const c of row.cells) {
        if (c) expect(c.piece).toBeLessThanOrEqual(800);
      }
    }
  });
});

describe("la banda de tolerancia del volumen (±3%)", () => {
  /** Filas que se pueden recorrer de punta a punta: sin ellas el eje no sirve. */
  const recorribles = (vols: number[], tol: number, minPiece = 100, maxPiece?: number) => {
    const sk = buildCellMatrixSkeleton({ volumes: vols, quantum: 25, minPiece, maxPiece, volumeTolerance: tol });
    return sk.rows.filter((r) => r.cells.every((c) => c !== null)).length;
  };

  it("desatasca el eje de volumen: MÁS filas recorribles con banda que sin ella", () => {
    // Es lo único que importa del eje: si la fila se corta, no se puede recorrer.
    for (const vols of [[1000, 1100, 1200], [1400, 1600, 1800], [1800, 2000, 2250], [1700, 1900, 2100]]) {
      const sin = recorribles(vols, 0, 50, 800);
      const con = recorribles(vols, VOLUME_TOLERANCE, 50, 800);
      expect(con).toBeGreaterThanOrEqual(sin);
    }
    // El caso que estaba peor: 1700/1900/2100 pasaba de 2 filas recorribles.
    expect(recorribles([1700, 1900, 2100], VOLUME_TOLERANCE, 50, 800)).toBeGreaterThan(
      recorribles([1700, 1900, 2100], 0, 50, 800),
    );
  });

  it("NUNCA se sale de la banda declarada", () => {
    for (const vols of [[1000, 1100, 1200], [1750, 1900, 2050], [900, 1000, 1100]]) {
      const sk = buildCellMatrixSkeleton({
        volumes: vols, quantum: 25, minPiece: 50, maxPiece: 800, volumeTolerance: VOLUME_TOLERANCE,
      });
      for (const row of sk.rows) {
        for (const c of row.cells) {
          if (c) expect(c.volumeDeviation).toBeLessThanOrEqual(VOLUME_TOLERANCE + 1e-9);
        }
      }
    }
  });

  it("sin tolerancia se comporta EXACTAMENTE como antes (divisibilidad exacta)", () => {
    const sk = buildCellMatrixSkeleton({ volumes: [1000, 1200], quantum: 25, minPiece: 100 });
    for (const row of sk.rows) {
      for (const c of row.cells) {
        if (c) {
          expect(c.reps * c.piece).toBe(c.volume);
          expect(c.volumeDeviation).toBe(0);
        }
      }
    }
  });

  it("la pieza SIEMPRE cae en la cuadrícula, aunque el volumen se relaje", () => {
    // Lo que se relaja es cuántas piezas caben, NUNCA la pieza: no existe un 4x180.
    const sk = buildCellMatrixSkeleton({
      volumes: [1700, 1900], quantum: 25, minPiece: 50, maxPiece: 800, volumeTolerance: VOLUME_TOLERANCE,
    });
    for (const row of sk.rows) {
      for (const c of row.cells) {
        if (c) expect(c.piece % 25).toBe(0);
      }
    }
  });

  it("declara la desviación en vez de esconderla", () => {
    const sk = buildCellMatrixSkeleton({
      volumes: [1700], quantum: 25, minPiece: 50, maxPiece: 800, volumeTolerance: VOLUME_TOLERANCE,
    });
    const conDesvio = sk.rows.flatMap((r) => r.cells).filter((c) => c && c.volumeDeviation > 0);
    // A 1700 (=68x25, con pocos divisores) la banda tiene que estar trabajando.
    expect(conDesvio.length).toBeGreaterThan(0);
    for (const c of conDesvio) expect(c!.volume).not.toBe(1700);
  });
});

describe("sin repeticiones dentro de una columna", () => {
  it("deja HUECO en vez de repetir la misma forma (el 2x775 cuatro veces)", () => {
    // 1550 solo tiene dos formas: si se piden 7 continuidades, cinco casillas
    // deben quedar vacías, no rellenas con la misma serie.
    const sk = buildCellMatrixSkeleton({ volumes: [1550], quantum: 25, minPiece: 100 });
    const usadas = sk.rows.map((r) => r.cells[0]).filter((c) => c != null).map((c) => `${c!.reps}x${c!.piece}`);
    expect(new Set(usadas).size).toBe(usadas.length);
  });

  it("avisa de que un volumen se deja trocear mal", () => {
    const sk = buildCellMatrixSkeleton({ volumes: [1550], quantum: 25, minPiece: 100 });
    expect(sk.avisos.some((a) => a.includes("se deja trocear mal"))).toBe(true);
  });

  it("ninguna forma se repite en ninguna columna, en varios volúmenes reales", () => {
    for (const vols of [[1000, 1100, 1200], [1400, 1600, 1800], [800, 900, 1000]]) {
      const sk = buildCellMatrixSkeleton({ volumes: vols, quantum: 25, minPiece: 100 });
      vols.forEach((_, col) => {
        const usadas = sk.rows
          .map((r) => r.cells[col])
          .filter((c) => c != null)
          .map((c) => `${c!.reps}x${c!.piece}`);
        expect(new Set(usadas).size).toBe(usadas.length);
      });
    }
  });
});

/* ========================================================================== */
/* SERIES DE DOS TAMAÑOS: el relleno de los «no cabe» (2026-08-18)            */
/* ========================================================================== */

/**
 * Los parámetros NO están elegidos: son los que `matriz-celda.ts` MIDE en su
 * celda real de natación·Z7·desarrollo_generico·N2 (`workout_blocks` 196) —
 * piscina de 25, repeticiones de 25 a 100 y las tres distancias que él escribe
 * ahí. La celda entera, con sus diez peldaños, se prueba en
 * `lib/library/matriz-celda.test.ts`.
 */
const Z7_N2 = {
  quantum: 25,
  minPiece: 25,
  maxPiece: 100,
  maxReps: DEFAULT_MAX_REPS,
  tolerance: VOLUME_TOLERANCE,
  vocabulario: [25, 50, 75],
} as const;

/** Las filas de esa celda, ancladas en las continuidades de sus diez peldaños. */
const FILAS_Z7 = [1 / 12, 0.1327, 0.1563, 0.2, 0.25, 1 / 3];
/** La fila donde él tiene un `2x(1x75; 4x25)` y la rejilla no tenía nada. */
const FILA_1327 = 1;

describe("mejorCompuesta", () => {
  it("LA CASILLA QUE MOTIVÓ ESTO: a 300 m no cabía nada uniforme en esa fila", () => {
    // El diagnóstico, comprobado aquí y no de memoria: con repeticiones IGUALES
    // esa fila no existe a 300 m. Haría falta una pieza de ~40 m, que no está en
    // la cuadrícula de una piscina de 25.
    const uniformes = validShapes(300, 25, 25, DEFAULT_MAX_REPS, 100, VOLUME_TOLERANCE);
    expect(uniformes.some((s) => sameContinuity(s.continuity, FILAS_Z7[FILA_1327]!))).toBe(false);

    const c = mejorCompuesta(300, FILA_1327, FILAS_Z7, Z7_N2);
    expect(c).not.toBeNull();
    // Volumen EXACTO y repartido entre las dos partes.
    expect(c!.reps * c!.piece + c!.segunda!.reps * c!.segunda!.piece).toBe(300);
    expect(c!.volume).toBe(300);
    expect(c!.volumeDeviation).toBe(0);
    // Y cae en la fila que se le pidió, con la misma vara que juzga aguas abajo.
    expect(sameContinuity(c!.continuity, FILAS_Z7[FILA_1327]!)).toBe(true);
    // Las dos piezas son distancias suyas.
    expect(Z7_N2.vocabulario).toContain(c!.piece);
    expect(Z7_N2.vocabulario).toContain(c!.segunda!.piece);
  });

  it("la pieza larga va primero: se lee como él lo escribe", () => {
    const c = mejorCompuesta(300, FILA_1327, FILAS_Z7, Z7_N2)!;
    expect(c.piece).toBeGreaterThan(c.segunda!.piece);
    expect(notacionDeCasilla(c, "Z7", "m")).toBe("4x50Z7 + 4x25Z7");
  });

  it("NO se salta la ley dura de las repeticiones para rellenar", () => {
    // Con tope de 7 la única forma de esa casilla (8 trozos) deja de ser legal:
    // la respuesta correcta vuelve a ser «no cabe», no una compuesta ilegal.
    expect(mejorCompuesta(300, FILA_1327, FILAS_Z7, { ...Z7_N2, maxReps: 7 })).toBeNull();
  });

  it("las dos piezas respetan el mínimo, el máximo y el grano", () => {
    for (const v of [300, 350, 375, 400, 450]) {
      for (let i = 0; i < FILAS_Z7.length; i++) {
        const c = mejorCompuesta(v, i, FILAS_Z7, Z7_N2);
        if (!c) continue;
        for (const p of [c.piece, c.segunda!.piece]) {
          expect(p % Z7_N2.quantum).toBe(0);
          expect(p).toBeGreaterThanOrEqual(Z7_N2.minPiece);
          expect(p).toBeLessThanOrEqual(Z7_N2.maxPiece);
        }
        expect(c.reps + c.segunda!.reps).toBeLessThanOrEqual(Z7_N2.maxReps);
        expect(c.volumeDeviation).toBeLessThanOrEqual(VOLUME_TOLERANCE + 1e-9);
      }
    }
  });

  it("SU VOCABULARIO cambia la forma elegida, no solo la marca", () => {
    // Con sus tres distancias sale `4x50 + 4x25`. Diciéndole que en esta celda
    // solo escribe 75, esa forma tiene las DOS piezas inventadas y se descarta:
    // gana la que sí toca una distancia suya. La condición puede ser falsa.
    const conTodas = mejorCompuesta(300, FILA_1327, FILAS_Z7, Z7_N2)!;
    const soloSetentaYCinco = mejorCompuesta(300, FILA_1327, FILAS_Z7, {
      ...Z7_N2,
      vocabulario: [75],
    })!;
    expect(notacionDeCasilla(conTodas, "", "m")).toBe("4x50 + 4x25");
    expect(soloSetentaYCinco).not.toBeNull();
    expect([soloSetentaYCinco.piece, soloSetentaYCinco.segunda!.piece]).toContain(75);
    expect(notacionDeCasilla(soloSetentaYCinco, "", "m")).not.toBe("4x50 + 4x25");
  });

  it("un hueco honesto: cuando no hay forma razonable devuelve null", () => {
    // La fila más continua (1/3) a 450 m pide trozos de 150 y el tope de tramo
    // continuo de esta celda son 100. Ni uniforme ni compuesta: se dice.
    expect(mejorCompuesta(450, FILAS_Z7.length - 1, FILAS_Z7, Z7_N2)).toBeNull();
  });
});

describe("buildCellMatrixSkeleton con series de dos tamaños", () => {
  const VOLS_Z7 = [300, 350, 375, 400, 450];
  const base = {
    volumes: VOLS_Z7,
    quantum: 25,
    minPiece: 25,
    maxPiece: 100,
    continuityTargets: FILAS_Z7,
    volumeTolerance: VOLUME_TOLERANCE,
  };
  const conCompuestas = { ...base, compuestas: true, vocabulario: [25, 50, 75] };
  const huecosDe = (sk: CellMatrixSkeleton) =>
    sk.rows.reduce((n, r) => n + r.cells.filter((c) => c === null).length, 0);

  it("APAGADO por defecto: quien no sepa leerlas no las recibe", () => {
    const sk = buildCellMatrixSkeleton(base);
    expect(sk.rows.flatMap((r) => r.cells).some((c) => c?.segunda !== undefined)).toBe(false);
  });

  it("rellena los huecos de su celda Z7·N2 y lo dice con un número", () => {
    const sin = buildCellMatrixSkeleton(base);
    const con = buildCellMatrixSkeleton(conCompuestas);
    expect(huecosDe(sin)).toBeGreaterThan(huecosDe(con));
    expect(con.rows.length).toBeGreaterThanOrEqual(sin.rows.length);
    expect(con.avisos.some((a) => a.includes("DOS tamaños de repetición"))).toBe(true);
  });

  it("LA UNIFORME SIEMPRE GANA: donde ya había una, la casilla no cambia", () => {
    const sin = buildCellMatrixSkeleton(base);
    const con = buildCellMatrixSkeleton(conCompuestas);
    con.rows.forEach((row) => {
      const gemela = sin.rows.find((r) => r.targetContinuity === row.targetContinuity);
      row.cells.forEach((c, j) => {
        const antes = gemela?.cells[j] ?? null;
        if (antes === null) return;
        expect(c?.segunda).toBeUndefined();
        expect(`${c?.reps}x${c?.piece}`).toBe(`${antes.reps}x${antes.piece}`);
      });
    });
  });

  it("ninguna forma se repite en dos filas de la misma columna", () => {
    const sk = buildCellMatrixSkeleton(conCompuestas);
    VOLS_Z7.forEach((_, col) => {
      const usadas = sk.rows
        .map((r) => r.cells[col])
        .filter((c) => c != null)
        .map((c) => notacionDeCasilla(c!, "", "m"));
      expect(new Set(usadas).size).toBe(usadas.length);
    });
  });

  it("el volumen de la columna sigue siendo la invariante, también en las compuestas", () => {
    const sk = buildCellMatrixSkeleton(conCompuestas);
    sk.rows.forEach((row) => {
      row.cells.forEach((c, j) => {
        if (!c) return;
        const suma = c.reps * c.piece + (c.segunda ? c.segunda.reps * c.segunda.piece : 0);
        expect(suma).toBe(c.volume);
        expect(Math.abs(c.volume - VOLS_Z7[j]!) / VOLS_Z7[j]!).toBeLessThanOrEqual(
          VOLUME_TOLERANCE + 1e-9,
        );
      });
    });
  });

  it("toda compuesta cae DENTRO de la banda de su fila — la uniforme no lo garantiza", () => {
    // Asimetría a propósito, y conviene no perderla: `assignShapesToTargets`
    // coloca cada forma uniforme en la fila más cercana AUNQUE se salga de la
    // banda (medido en `cell-matrix-generator.ts`: 12 de 73 casillas). El
    // relleno compuesto no hereda eso — descarta sin contemplaciones lo que no
    // cae en la fila—, porque generar con una vara y juzgar con otra aguas abajo
    // es lo que hacía nacer casillas ya rechazadas.
    const sk = buildCellMatrixSkeleton(conCompuestas);
    let vistas = 0;
    for (const row of sk.rows) {
      for (const c of row.cells) {
        if (!c?.segunda) continue;
        vistas += 1;
        expect(sameContinuity(c.continuity, row.targetContinuity)).toBe(true);
      }
    }
    expect(vistas).toBeGreaterThan(0);
  });

  it("los huecos que quedan se declaran UNA vez, no uno por casilla", () => {
    const sk = buildCellMatrixSkeleton(conCompuestas);
    const huecos = sk.avisos.filter((a) => a.startsWith("hueco:"));
    expect(huecos).toHaveLength(1);
    expect(huecos[0]!).toContain(`${huecosDe(sk)} casilla(s)`);
  });
});

describe("piezaEfectiva y la notación de una casilla", () => {
  it("con piezas iguales es la pieza, clavada", () => {
    for (const s of validShapes(1200, 25, 100)) {
      expect(piezaEfectiva(s)).toBeCloseTo(s.piece, 9);
    }
  });

  it("en una compuesta cae ENTRE los dos tamaños, y NO es el recuento", () => {
    const c = mejorCompuesta(300, FILA_1327, FILAS_Z7, Z7_N2)!;
    const efectiva = piezaEfectiva(c);
    expect(efectiva).toBeGreaterThan(c.segunda!.piece);
    expect(efectiva).toBeLessThan(c.piece);
    // `4x50 + 4x25` son OCHO trozos literales y 41,7 m de trozo efectivo: el
    // recuento y la coordenada de la fila no son el mismo número.
    expect(efectiva).toBeCloseTo(41.67, 1);
    expect(1 / c.continuity).not.toBeCloseTo(c.reps + c.segunda!.reps, 1);
  });

  it("la zona va en las DOS partes: lo que se pinta tiene que volver a parsear", () => {
    const c = mejorCompuesta(300, FILA_1327, FILAS_Z7, Z7_N2)!;
    expect(notacionDeCasilla(c, "Z7", "m")).toBe("4x50Z7 + 4x25Z7");
    // Uniforme y en tiempo: su notación de bici, sin cambios.
    expect(notacionDeCasilla({ reps: 16, piece: 60 }, "PZ4", "s")).toBe("16x1'PZ4");
    expect(esCompuesta({ segunda: undefined })).toBe(false);
    expect(esCompuesta(c)).toBe(true);
  });
});

/* ========================================================================== */
/* POR QUÉ UNA CASILLA SE QUEDA EN BLANCO                                     */
/* ========================================================================== */

/**
 * El caso REAL que abrió esto: su celda de natación·Z6·N? del bloque 105, donde
 * la fila de trozos de ≈100 m se queda sin casilla a 750 y a 850 m. Los números
 * no están elegidos: son los que la pantalla enseñaba el 2026-08-18 con dos
 * casillas diciendo «no cabe» y sin decir por qué.
 */
describe("motivoDeHueco — un hueco sabe explicarse en términos de entreno", () => {
  /** Los topes de su celda Z6 del bloque 105, medidos de sus propios peldaños. */
  const Z6_105 = { minPiece: 25, maxPiece: 100, maxReps: DEFAULT_MAX_REPS };

  it("la fila de ≈100 m a 750 m: pide trozos de 125 y el tope de la celda son 100", () => {
    // Seis trozos de 750 m son 125 m cada uno. Su repetición más larga aquí
    // son 100: por eso no hay casilla, y eso es lo que hay que poder decir.
    const m = motivoDeHueco({ volumen: 750, continuidadFila: 1 / 6, ...Z6_105 });
    expect(m.clase).toBe("pieza-larga");
    expect(m.pedida).toBe(125);
    expect(m.limite).toBe(100);
    expect(esTopeDeHueco(m)).toBe(true);
    expect(textoDeHueco(m, "m")).toBe(
      "pediría trozos de 125 m y el más largo de esta celda son 100 m",
    );
  });

  it("la misma fila a 850 m: la cifra CAMBIA con la columna", () => {
    // Que las dos casillas del bloque 105 dijeran lo mismo sería la señal de
    // que el motivo no se está calculando, sino escribiendo a mano.
    const m = motivoDeHueco({ volumen: 850, continuidadFila: 1 / 6, ...Z6_105 });
    expect(m.pedida).toBe(142);
    expect(textoDeHueco(m, "m")).toContain("trozos de 142 m");
  });

  it("por debajo del piso lo dice al REVÉS, y cita el piso, no el techo", () => {
    // Trozos de 12 m en una celda donde lo más corto que él escribe son 25.
    const m = motivoDeHueco({ volumen: 600, continuidadFila: 1 / 50, ...Z6_105 });
    expect(m.clase).toBe("pieza-corta");
    expect(m.limite).toBe(25);
    expect(textoDeHueco(m, "m")).toBe(
      "pediría trozos de 12 m y el más corto de esta celda son 25 m",
    );
  });

  it("el tope de repeticiones es doctrina suya, y se cita con su número", () => {
    // 40 trozos de 25 m caben de sobra por tamaño (25 está entre 25 y 100),
    // así que lo único que cierra la casilla es el «<30 repeticiones SIEMPRE».
    const m = motivoDeHueco({ volumen: 1000, continuidadFila: 1 / 40, ...Z6_105 });
    expect(m.clase).toBe("muchas-repes");
    expect(m.repes).toBe(40);
    expect(m.limite).toBe(DEFAULT_MAX_REPS);
    expect(textoDeHueco(m, "m")).toBe("saldrían 40 repeticiones y el tope son 29");
  });

  it("sin tope que citar NO se inventa una norma: es aritmética y se dice como tal", () => {
    // 7 trozos de 750 m son 107,1 m… que pasa de 100. Se busca uno que caiga
    // DENTRO del rango y aun así no cuadre: 750 en 10 trozos de 75 sí cuadra,
    // pero 700/9 = 77,8 no cae en múltiplos de 25.
    const m = motivoDeHueco({ volumen: 700, continuidadFila: 1 / 9, ...Z6_105 });
    expect(m.clase).toBe("sin-reparto");
    // LA CLAVE: no hay límite que citar, y no se rellena con uno plausible.
    expect(m.limite).toBeNull();
    expect(esTopeDeHueco(m)).toBe(false);
    expect(textoDeHueco(m, "m")).toBe(
      "en trozos de ≈78 m no cuadra con repeticiones iguales ni en dos tamaños",
    );
  });

  it("en TIEMPO habla en su notación, nunca en segundos crudos", () => {
    // Su bici: 6 trozos de 3.600 s son 600 s = 10'. Un «600 s» aquí sería la
    // misma avería que ya se arregló en las cabeceras de columna.
    const m = motivoDeHueco({
      volumen: 3600,
      continuidadFila: 1 / 6,
      minPiece: 60,
      maxPiece: 480,
      maxReps: DEFAULT_MAX_REPS,
    });
    expect(m.clase).toBe("pieza-larga");
    expect(textoDeHueco(m, "s")).toBe("pediría trozos de 10' y el más largo de esta celda son 8'");
  });

  it("el orden de los topes es el de `validShapes`: manda el tamaño, no el recuento", () => {
    // 40 trozos de 12,5 m violan LAS DOS cosas (pieza corta y >29 repes). Lo
    // que se enseña es la pieza, que es lo que `validShapes` mira primero: si
    // se enseñara el recuento, el entrenador subiría el tope de repeticiones y
    // la casilla seguiría vacía.
    const m = motivoDeHueco({ volumen: 500, continuidadFila: 1 / 40, ...Z6_105 });
    expect(m.clase).toBe("pieza-corta");
  });
});
