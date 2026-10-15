import { describe, it, expect } from "vitest";

import {
  AVISO_COMPUESTA_NO_TUYA,
  AVISO_TECHO_NIVEL,
  buildCellMatrixSkeleton,
  continuityTargetsFromAnchors,
  divideEnBloques,
  esCompuesta,
  esTopeDeHueco,
  firmaVisibleDeCasilla,
  notacionDeDescanso,
  salidasDeCasilla,
  motivoDeHueco,
  textoDeHueco,
  mejorCompuesta,
  notacionDeCasilla,
  piezaEfectiva,
  validShapes,
  volumeSteps,
  dosisVecina,
  type CellMatrixSkeleton,
  stepRatioForLevel,
  avisoDeEscalon,
  uniformStepRatios,
  CONTINUITY_MATCH_RATIO,
  DEFAULT_CONTINUITY_TARGETS,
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
  AVISO_SUELO_FILAS,
  DESCANSO_MATCH,
  FILAS_MINIMAS,
  densidadDeFila,
  descansoRelativoDeMedida,
  filasDesdeAnclas,
  mismaBandaDeFila,
  mismaFila,
  repartoDeTramos,
  type BuildMatrixParams,
  type RasgosDeFila,
} from "@/lib/workouts/cell-matrix";
import {
  GRANO_DE_SALIDA_S,
  ZONA_DE_RECUPERACION,
  descansoEnSuRejilla,
  DEFAULT_MAX_REPS,
} from "@/lib/workouts/grano";
import { LADDER_DOCTRINE } from "@/lib/workouts/ladder-grammar";

it("el escalón por defecto es +10%, el techo de la banda más segura de Frandsen 2025", () => {
  expect(DEFAULT_STEP_RATIO).toBe(0.1);
  expect(STEP_TOLERANCE).toBe(0.03);
});

/**
 * Los casos vienen de la primera tirada REAL del motor
 * (docs/diseno/rejilla-celda-z3.md, Terra, 2026-08-14): cada `it` de la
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
      expect(aviso).toContain("+20,0%");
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
      expect(col.avisos.some((a) => a.includes("se pidió +10,0% y el eje da +14,3%"))).toBe(true);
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
    const n = huecosDe(sk);
    expect(huecos[0]!).toContain(`${n} ${n === 1 ? "casilla sigue" : "casillas siguen"}`);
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

describe("notacionDeCasilla con BLOQUES — el paréntesis y las repeticiones de UN bloque", () => {
  it("su `3x(4x1’Z7 r=2’)r=3’Z1` se escribe con el paréntesis y sin multiplicar", () => {
    // Las doce repeticiones se reparten en tres bloques de cuatro. Escribir
    // `3x(12x1'Z7)` sería el mismo entreno tres veces.
    expect(notacionDeCasilla({ reps: 12, piece: 60, bloques: 3 }, "Z7", "s")).toBe("3x(4x1'Z7)");
    expect(notacionDeCasilla({ reps: 12, piece: 60, bloques: 2 }, "Z7", "s")).toBe("2x(6x1'Z7)");
    // Y con un bloque, la notación de siempre: ni paréntesis ni `1x(`.
    expect(notacionDeCasilla({ reps: 12, piece: 60, bloques: 1 }, "Z7", "s")).toBe("12x1'Z7");
    expect(notacionDeCasilla({ reps: 12, piece: 60 }, "Z7", "s")).toBe("12x1'Z7");
  });

  it("una compuesta reparte sus DOS partes, o no se escribe en bloques", () => {
    // Su `3x(100Z6 + 6x25Z6)R=200Z1`: tres y dieciocho se parten en tres.
    expect(
      notacionDeCasilla({ reps: 3, piece: 100, segunda: { reps: 18, piece: 25 }, bloques: 3 }, "Z6", "m"),
    ).toBe("3x(1x100Z6 + 6x25Z6)");
    // Y si una de las dos no divide, se escribe plana: un bloque distinto de los
    // otros no es lo que él escribe ni lo que la fila promete. Ver
    // `divideEnBloques`.
    expect(divideEnBloques({ reps: 3, segunda: { reps: 19, piece: 25 } }, 3)).toBe(false);
    expect(
      notacionDeCasilla({ reps: 3, piece: 100, segunda: { reps: 19, piece: 25 }, bloques: 3 }, "Z6", "m"),
    ).toBe("3x100Z6 + 19x25Z6");
  });
});

describe("notacionDeDescanso con BLOQUES — la `R=` que él no podía ver", () => {
  const fila: RasgosDeFila = {
    continuidad: 1 / 12,
    descansoRelativo: 2,
    descansoCompleto: true,
    reparto: "uniforme",
    bloques: 3,
  };

  it("la recuperación de la serie y la de entre bloques se escriben las DOS, y distintas", () => {
    // `r=` es la de dentro de la serie y `R=` la de entre bloques: en carrera él
    // escribe las dos en minúscula y las separa con el paréntesis
    // (`3x(4x1’Z7 r=2’)r=3’Z1`), y la casilla las pinta seguidas, así que aquí la
    // mayúscula hace ese trabajo. La mayúscula es suya (`R=200Z1`), y las dos
    // llevan SU zona de recuperación.
    expect(notacionDeDescanso({ descanso: 120, entreBloques: 180 }, fila, "s")).toBe(
      "r=2'Z1 R=3'Z1",
    );
    // En metros, igual: su `R=200Z1` de natación, letra por letra.
    expect(notacionDeDescanso({ descanso: 28, entreBloques: 200 }, fila, "m")).toBe(
      "r=28Z1 R=200Z1",
    );
  });

  it("con salida, la `R=` va detrás del ciclo y no lo toca", () => {
    // Su `3x(6x50Z6 C/1’) R=200Z1`, letra por letra.
    expect(
      notacionDeDescanso(
        { salidas: [60], salidasSuyas: [true], entreBloques: 200 },
        { ...fila, descansoDerivado: true },
        "m",
      ),
    ).toBe(`C/1' R=200Z1`);
  });

  it("sin nada dentro de la serie, la `R=` va sola — y sin ella no aparece", () => {
    expect(notacionDeDescanso({ entreBloques: 180 }, fila, "s")).toBe("R=3'Z1");
    expect(notacionDeDescanso({ descanso: 120 }, fila, "s")).toBe("r=2'Z1");
  });

  it("la `R=` no lleva marca `≈` ni `≥`: no sale de ninguna cuenta que cerrar", () => {
    // Las marcas hablan del descanso de la SERIE —si se dedujo del ritmo del
    // nivel o si falta parte de la cuenta—. La recuperación entre bloques está
    // escrita por él en la unidad del trabajo y no depende de eso.
    const flojo = { ...fila, descansoCompleto: false };
    expect(notacionDeDescanso({ descanso: 120, entreBloques: 180 }, flojo, "s")).toBe(
      "r≥2'Z1 R=3'Z1",
    );
    const deducido = { ...fila, descansoDerivado: true };
    expect(notacionDeDescanso({ descanso: 120, entreBloques: 180 }, deducido, "s")).toBe(
      "r≈2'Z1 R=3'Z1",
    );
  });

  it("dos casillas iguales con distinta `R=` NO son la misma casilla", () => {
    // Es lo que impide que la rejilla ofrezca dos veces lo que para él son dos
    // peldaños. Ver `colapsarCasillasRepetidas` en `lib/library/matriz-celda.ts`.
    const a = firmaVisibleDeCasilla(
      { reps: 12, piece: 60, descanso: 120, bloques: 3, entreBloques: 180 },
      fila,
      "Z7",
      "s",
    );
    const b = firmaVisibleDeCasilla(
      { reps: 12, piece: 60, descanso: 120, bloques: 3, entreBloques: 60 },
      fila,
      "Z7",
      "s",
    );
    expect(a).not.toBe(b);
    // Y un mismo `12x1'` de tirada tampoco es la casilla de tres bloques.
    const plana = firmaVisibleDeCasilla({ reps: 12, piece: 60, descanso: 120 }, fila, "Z7", "s");
    expect(plana).not.toBe(a);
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

/* ========================================================================== */
/* LA FILA COMO DENSIDAD — revisión de doctrina del 2026-08-19                */
/* ========================================================================== */

/**
 * Rasgos a mano, para no repetir el objeto entero en cada caso.
 *
 * `bloques` es el cuarto rasgo (2026-08-27) y por defecto vale 1 —de una
 * tirada—, que es lo que midieron siempre los casos de aquí abajo.
 */
const rasgos = (
  continuidad: number,
  descansoRelativo = 0,
  reparto: "uniforme" | "compuesta" = "uniforme",
  bloques = 1,
): RasgosDeFila => ({ continuidad, descansoRelativo, descansoCompleto: true, reparto, bloques });

describe("descansoRelativoDeMedida — recuperación partida por trabajo", () => {
  it("su `10x2'Z4 r=2'` vale 1,00 exacto: el descanso es del tamaño de la pieza", () => {
    // 10 repeticiones de 120 s = 1.200 s de trabajo; el parser emite un `rest`
    // por repetición, así que la recuperación son 10x120 = 1.200 s.
    expect(
      descansoRelativoDeMedida({ recuperacion: 1200, volumen: 1200, continuidad: 0.1 }),
    ).toBeCloseTo(1, 10);
  });

  it("y su `10x2'Z4 r=30\"` vale 0,25 — la cuarta parte, como está escrito", () => {
    expect(
      descansoRelativoDeMedida({ recuperacion: 300, volumen: 1200, continuidad: 0.1 }),
    ).toBeCloseTo(0.25, 10);
  });

  it("dividir entre `trozos − 1` daba 1,111 donde él escribe 1,00 (el defecto que tuvo)", () => {
    // Guardarraíl del error real: con nueve huecos en vez de diez repeticiones
    // la casilla enseñaba `r=133\"` para un `r=2'`. Si alguien vuelve a esa
    // cuenta, este número deja de ser 1.
    const conHuecos = 1200 / (10 - 1) / 120;
    expect(conHuecos).toBeCloseTo(1.111, 3);
    expect(descansoRelativoDeMedida({ recuperacion: 1200, volumen: 1200, continuidad: 0.1 })).not.toBeCloseTo(
      conHuecos,
      3,
    );
  });

  it("un tramo ÚNICO no tiene descanso ENTRE repeticiones: 0, no lo que haya escrito", () => {
    expect(descansoRelativoDeMedida({ recuperacion: 600, volumen: 1200, continuidad: 1 })).toBe(0);
  });

  it("sin trabajo no hay cociente que devolver", () => {
    expect(descansoRelativoDeMedida({ recuperacion: 300, volumen: 0, continuidad: 0.1 })).toBe(0);
    expect(descansoRelativoDeMedida({ recuperacion: 300, volumen: 1200, continuidad: 0 })).toBe(0);
  });
});

describe("repartoDeTramos", () => {
  it("trozos iguales = uniforme; en cuanto hay dos tamaños, compuesta", () => {
    expect(repartoDeTramos([50, 50, 50])).toBe("uniforme");
    expect(repartoDeTramos([100, 25, 25, 25, 25, 25, 25])).toBe("compuesta");
  });

  it("un solo trozo es uniforme, y ninguno también", () => {
    expect(repartoDeTramos([1200])).toBe("uniforme");
    expect(repartoDeTramos([])).toBe("uniforme");
  });
});

describe("densidadDeFila — las DOS expresiones suben la concentración", () => {
  it("trozos más largos con el mismo descanso = más concentrado", () => {
    expect(densidadDeFila(rasgos(0.2, 0.5))).toBeGreaterThan(densidadDeFila(rasgos(0.1, 0.5)));
  });

  it("menos descanso con la misma forma = más concentrado", () => {
    expect(densidadDeFila(rasgos(0.1, 0.25))).toBeGreaterThan(densidadDeFila(rasgos(0.1, 1)));
  });

  it("un tramo continuo sin descanso es la concentración máxima: 1", () => {
    expect(densidadDeFila(rasgos(1, 0))).toBe(1);
  });

  it("es exactamente continuidad × densidad, la misma que mide `measureHardness`", () => {
    // densidad = V/(V+R) = 1/(1+R/V), y `descansoRelativo` ES R/V.
    const V = 1200;
    const R = 600;
    const densidad = V / (V + R);
    expect(densidadDeFila(rasgos(0.1, R / V))).toBeCloseTo(0.1 * densidad, 12);
  });

  it("un descanso negativo no puede inflar la concentración por encima de la forma", () => {
    expect(densidadDeFila(rasgos(0.1, -5))).toBe(0.1);
  });
});

describe("mismaFila — cuatro rasgos, cuatro varas", () => {
  it("su escalón de descanso (0,083) separa dos filas; la mitad de él, no", () => {
    // El salto con el que él escribe sus escaleras: 10\" sobre piezas de 2'.
    expect(mismaFila(rasgos(0.1, 1.0), rasgos(0.1, 1.0 - 0.0833))).toBe(false);
    // Y la condición puede ser falsa: por debajo del umbral son la misma fila.
    expect(mismaFila(rasgos(0.1, 1.0), rasgos(0.1, 1.0 - 0.04))).toBe(true);
  });

  it("el umbral del descanso es ABSOLUTO: la vara del ±15% relativo no vale aquí", () => {
    // 1,00 y 0,92 distan un 8,3% relativo — dentro del ±15% de la continuidad —
    // y sin embargo son dos peldaños distintos de su escalera.
    expect(sameContinuity(1.0, 1.0 - 0.0833)).toBe(true);
    expect(mismaFila(rasgos(0.1, 1.0), rasgos(0.1, 1.0 - 0.0833))).toBe(false);
  });

  it("el REPARTO separa aunque la forma y el descanso coincidan", () => {
    expect(mismaFila(rasgos(0.11, 0), rasgos(0.11, 0, "compuesta"))).toBe(false);
    // `mismaBandaDeFila` es la misma comparación SIN el reparto: la fila dice
    // qué se busca primero, la casilla dice lo que es.
    expect(mismaBandaDeFila(rasgos(0.11, 0), rasgos(0.11, 0, "compuesta"))).toBe(true);
  });

  it("los BLOQUES separan aunque la forma y el descanso coincidan", () => {
    // EL CASO QUE MOVIÓ EL EJE (2026-08-27). Sus tres peldaños de carrera·Z7·
    // desarrollo_generico·N10 dan los tres continuidad 1/12 y descanso relativo
    // 2,00 clavado —`3x(4x1’Z7 r=2’)r=3’Z1`, `2x(6x1’Z7 r=2’)r=3’Z1` y
    // `12x1’Z7 r=2’`— porque la `r=3’` entre bloques se resta antes de calcular
    // la coordenada de la fila. Lo único que los distingue es en cuántos bloques
    // parten el trabajo. «Tres distintos: falta un eje.»
    const tres = rasgos(1 / 12, 2, "uniforme", 3);
    const dos = rasgos(1 / 12, 2, "uniforme", 2);
    const uno = rasgos(1 / 12, 2, "uniforme", 1);
    expect(mismaFila(tres, dos)).toBe(false);
    expect(mismaFila(dos, uno)).toBe(false);
    expect(mismaFila(tres, uno)).toBe(false);
    // Y la condición puede ser verdadera: con los mismos bloques vuelven a serlo.
    expect(mismaFila(tres, rasgos(1 / 12, 2, "uniforme", 3))).toBe(true);
  });

  it("los BLOQUES no entran en la banda: ahí solo van los rasgos con tolerancia", () => {
    // Igual que el reparto, y por el mismo motivo estructural: `mismaBandaDeFila`
    // compara lo que se mide con una vara (±15% la forma, ±0,05 el descanso), y
    // un recuento de bloques no se mide, se cuenta. Lo que NO se hereda del
    // reparto es su válvula de escape — ver el docblock de `mismaFila`.
    expect(mismaBandaDeFila(rasgos(1 / 12, 2, "uniforme", 3), rasgos(1 / 12, 2, "uniforme", 1))).toBe(
      true,
    );
  });

  it("con los cuatro rasgos iguales, son la misma fila", () => {
    expect(mismaFila(rasgos(0.1, 0.5), rasgos(0.105, 0.52))).toBe(true);
  });

  it("DESCANSO_MATCH queda por debajo del salto con el que él escribe", () => {
    expect(DESCANSO_MATCH).toBe(0.05);
    expect(DESCANSO_MATCH).toBeLessThan(0.0833);
  });
});

describe("filasDesdeAnclas — sus peldaños son las filas", () => {
  /** Su escalera de carrera·Z4·activar·N1: diez `10x2'Z4`, de r=2' a r=30\". */
  const ESCALERA = Array.from({ length: 10 }, (_, i) => rasgos(0.1, 1 - i * 0.0833));

  it("diez `10x2'` con diez descansos son DIEZ filas, no una", () => {
    const filas = filasDesdeAnclas(ESCALERA, []);
    expect(filas).toHaveLength(10);
    expect(filas.every((f) => f.origen === "ancla")).toBe(true);
  });

  it("con la vara vieja —solo la continuidad— serían UNA: el guardarraíl", () => {
    expect(continuityTargetsFromAnchors(ESCALERA.map((r) => r.continuidad), [])).toHaveLength(1);
  });

  it("se ordenan de menos a más concentrado, que es como se baja por la columna", () => {
    const filas = filasDesdeAnclas(ESCALERA, []);
    const orden = filas.map((f) => densidadDeFila(f.rasgos));
    expect([...orden].sort((a, b) => a - b)).toEqual(orden);
    // El primero es el de MÁS descanso y el último el de menos.
    expect(filas[0]!.rasgos.descansoRelativo).toBeCloseTo(1, 6);
    expect(filas[9]!.rasgos.descansoRelativo).toBeCloseTo(1 - 9 * 0.0833, 6);
  });

  it("una compuesta suya tiene fila PROPIA aunque su trozo efectivo coincida", () => {
    const filas = filasDesdeAnclas([rasgos(0.1, 0), rasgos(0.11, 0, "compuesta")], []);
    expect(filas).toHaveLength(2);
    expect(filas.map((f) => f.rasgos.reparto).sort()).toEqual(["compuesta", "uniforme"]);
  });

  it("el relleno hereda el descanso que él escribe aquí, no un cero inventado", () => {
    const filas = filasDesdeAnclas([rasgos(0.1, 0.8), rasgos(0.1, 0.6), rasgos(0.1, 0.4)]);
    const relleno = filas.filter((f) => f.origen === "relleno");
    expect(relleno.length).toBeGreaterThan(0);
    // La MEDIANA de sus tres: 0,6.
    expect(relleno.every((f) => Math.abs(f.rasgos.descansoRelativo - 0.6) < 1e-9)).toBe(true);
    // Y siempre uniforme: una compuesta de relleno sería inventarse que él
    // mezcla dos tamaños a esa continuidad.
    expect(relleno.every((f) => f.rasgos.reparto === "uniforme")).toBe(true);
  });

  it("si el descanso de un ancla está incompleto, el del relleno tampoco se declara completo", () => {
    const filas = filasDesdeAnclas([
      { continuidad: 0.1, descansoRelativo: 0, descansoCompleto: false, reparto: "uniforme", bloques: 1 },
    ]);
    expect(filas.filter((f) => f.origen === "relleno").every((f) => !f.rasgos.descansoCompleto)).toBe(
      true,
    );
  });

  it("sin anclas es la rejilla por defecto, entera y sin descanso", () => {
    const filas = filasDesdeAnclas([]);
    expect(filas).toHaveLength(DEFAULT_CONTINUITY_TARGETS.length);
    expect(filas.every((f) => f.origen === "relleno" && f.rasgos.descansoRelativo === 0)).toBe(true);
  });
});

describe("buildCellMatrixSkeleton con los tres rasgos", () => {
  /** Tres filas con la MISMA forma y tres descansos: su escalera. */
  const TRES_DESCANSOS: RasgosDeFila[] = [rasgos(0.1, 1), rasgos(0.1, 0.5), rasgos(0.1, 0.25)];

  it("las filas que solo cambian el descanso llevan la MISMA forma", () => {
    const sk = buildCellMatrixSkeleton({
      volumes: [1200],
      quantum: 60,
      minPiece: 60,
      maxPiece: 600,
      filas: TRES_DESCANSOS,
    });
    expect(sk.rows).toHaveLength(3);
    for (const row of sk.rows) {
      expect(`${row.cells[0]!.reps}x${row.cells[0]!.piece}`).toBe("10x120");
    }
    // Sin esta agrupación, `assignShapesToTargets` daría el `10x120` a la
    // primera fila y declararía vacías las otras dos.
    expect(sk.rows.every((r) => r.cells[0] !== null)).toBe(true);
  });

  it("y cada una lleva SU descanso: descansoRelativo × pieza efectiva", () => {
    const sk = buildCellMatrixSkeleton({
      volumes: [1200],
      quantum: 60,
      minPiece: 60,
      maxPiece: 600,
      filas: TRES_DESCANSOS,
    });
    expect(sk.rows.map((r) => r.cells[0]!.descanso)).toEqual([120, 60, 30]);
  });

  it("una fila sin descanso no inventa uno: la casilla se queda sin el campo", () => {
    const sk = buildCellMatrixSkeleton({
      volumes: [1200],
      quantum: 60,
      minPiece: 60,
      maxPiece: 600,
      filas: [rasgos(0.1, 0)],
    });
    expect(sk.rows[0]!.cells[0]!.descanso).toBeUndefined();
  });

  it("cada fila declara sus rasgos, y `targetContinuity` es el mismo número", () => {
    const sk = buildCellMatrixSkeleton({
      volumes: [1200],
      quantum: 60,
      minPiece: 60,
      maxPiece: 600,
      filas: TRES_DESCANSOS,
    });
    for (const row of sk.rows) {
      expect(row.rasgos.continuidad).toBe(row.targetContinuity);
    }
  });

  it("una fila COMPUESTA se llena con una serie de dos tamaños, no con una plana", () => {
    const sk = buildCellMatrixSkeleton({
      volumes: [1000],
      quantum: 25,
      minPiece: 25,
      maxPiece: 200,
      compuestas: true,
      vocabulario: [25, 50, 100],
      filas: [rasgos(0.11, 0, "compuesta")],
    });
    expect(sk.rows).toHaveLength(1);
    expect(esCompuesta(sk.rows[0]!.cells[0]!)).toBe(true);
  });

  it("sin `filas`, el eje viejo sigue funcionando igual: uniforme y sin descanso", () => {
    const sk = buildCellMatrixSkeleton({
      volumes: [1200],
      quantum: 60,
      minPiece: 60,
      maxPiece: 600,
      continuityTargets: [0.1, 0.2],
    });
    expect(sk.rows.every((r) => r.rasgos.reparto === "uniforme")).toBe(true);
    expect(sk.rows.every((r) => r.rasgos.descansoRelativo === 0)).toBe(true);
    expect(sk.rows.every((r) => r.cells.every((c) => c === null || c.descanso === undefined))).toBe(
      true,
    );
  });
});

describe("el suelo de 10 filas (2026-08-19)", () => {
  it("son las mismas 10 de su convención de niveles, no una constante aparte", () => {
    expect(FILAS_MINIMAS).toBe(NIVELES);
    expect(FILAS_MINIMAS).toBe(10);
  });

  it("cuando la celda no llega, se dice cuántas faltan — no se rellena", () => {
    const sk = buildCellMatrixSkeleton({
      volumes: [1200],
      quantum: 60,
      minPiece: 60,
      maxPiece: 600,
      filas: [rasgos(0.1, 1), rasgos(0.2, 1)],
    });
    expect(sk.rows.length).toBeLessThan(FILAS_MINIMAS);
    const aviso = sk.avisos.find((a) => a.startsWith(AVISO_SUELO_FILAS));
    expect(aviso).toBeDefined();
    expect(aviso!).toContain(`faltan ${FILAS_MINIMAS - sk.rows.length}`);
    // Y NO se han fabricado filas para llegar: hay exactamente las que caben.
    expect(sk.rows).toHaveLength(2);
  });

  it("y no salta cuando la celda llega al suelo — la condición puede ser falsa", () => {
    const sk = buildCellMatrixSkeleton({
      volumes: [1200],
      quantum: 60,
      minPiece: 60,
      maxPiece: 1200,
      filas: Array.from({ length: 10 }, (_, i) => rasgos(0.1, 1 - i * 0.0833)),
    });
    expect(sk.rows).toHaveLength(10);
    expect(sk.avisos.some((a) => a.startsWith(AVISO_SUELO_FILAS))).toBe(false);
  });
});

/* ========================================================================== */
/* UNA COLUMNA MÁS — el eje crece a mano                                      */
/* ========================================================================== */

describe("dosisVecina — la dosis de la columna que él pide", () => {
  /** natación típica: grano 50 m, repeticiones de 50 a 800. */
  const NADO = { minPiece: 50, maxPiece: 800, maxReps: DEFAULT_MAX_REPS, volumeTolerance: VOLUME_TOLERANCE, unidad: "m" as const };

  it("hacia ARRIBA sube, y el escalón conseguido es positivo", () => {
    const d = dosisVecina(1800, { levelN: 5, sentido: "arriba" }, 50, NADO);
    if (!d.cabe) throw new Error(`debería caber: ${d.motivo}`);
    expect(d.volume).toBeGreaterThan(1800);
    expect(d.real).toBeGreaterThan(0);
    expect(d.volume % 50).toBe(0);
  });

  it("hacia ABAJO se DIVIDE por el escalón, no se resta el mismo número de metros", () => {
    // «Quien hace 10x100 sube uno; quien hace 20 tiene que subir 2» vale igual
    // en las dos direcciones. Bajar un 10% desde 1800 son 1636, no 1800−180.
    const d = dosisVecina(1800, { levelN: 5, sentido: "abajo" }, 50, NADO);
    if (!d.cabe) throw new Error(`debería caber: ${d.motivo}`);
    expect(d.volume).toBeLessThan(1800);
    expect(d.real).toBeLessThan(0);
    // LA DEFINICIÓN de bajar un escalón `r`: `desde / volumen - 1` cae en la
    // banda del escalón. Restando `desde * r` la banda sería otra —más ancha
    // por abajo— y esta comprobación se caería, que es exactamente lo que tiene
    // que pasar: el escalón es proporcional, no una resta de metros.
    const escalonConseguido = 1800 / d.volume - 1;
    const r = stepRatioForLevel(5);
    expect(escalonConseguido).toBeGreaterThanOrEqual(r * STEP_BAND[0] - 1e-9);
    expect(escalonConseguido).toBeLessThanOrEqual(r * STEP_BAND[1] + 1e-9);
  });

  it("EL TECHO solo acota hacia arriba, y viaja con su procedencia", () => {
    const techo = { valor: 1800, procedencia: "el N6 de esta misma celda" };
    const arriba = dosisVecina(1800, { levelN: 5, sentido: "arriba", ceiling: techo }, 50, NADO);
    expect(arriba.cabe).toBe(false);
    if (!arriba.cabe) {
      expect(arriba.codigo).toBe("techo_de_nivel");
      expect(arriba.motivo).toContain("el N6 de esta misma celda");
    }
    // Y la condición puede ser falsa: por debajo el mismo techo no estorba.
    expect(dosisVecina(1800, { levelN: 5, sentido: "abajo", ceiling: techo }, 50, NADO).cabe).toBe(true);
  });

  it("EL SUELO DE REPETICIÓN: por debajo de una repetición no hay serie que escribir", () => {
    // Una celda que él escribe de una tirada (`1x500`): su repetición más
    // corta son los 500 m enteros, así que la dosis de abajo —450 m— no llega
    // ni a una sola repetición y esa columna no existe.
    const d = dosisVecina(500, { levelN: 5, sentido: "abajo" }, 50, { ...NADO, minPiece: 500 });
    expect(d.cabe).toBe(false);
    if (d.cabe) return;
    expect(d.codigo).toBe("suelo_de_repeticion");
    expect(d.motivo).toContain("repetición más corta");
  });

  it("EL GRANO: cuando el escalón no cae en ningún múltiplo, se culpa al múltiplo", () => {
    // 75 m con grano de 25 y escalón del 10%: pediría 82,5 m y el múltiplo más
    // cercano vuelve a ser 75. Su natación·Z6·mantenimiento·N1, literal.
    const d = dosisVecina(75, { levelN: 1, sentido: "arriba" }, 25, { ...NADO, minPiece: 25, maxPiece: 100 });
    expect(d.cabe).toBe(false);
    if (d.cabe) return;
    expect(d.codigo).toBe("grano_de_la_celda");
    expect(d.motivo).toContain("múltiplos de 25 m");
  });
});

describe("volumeSteps — el eje NO repite una columna", () => {
  it("se para y lo dice cuando el grano no da para otra dosis", () => {
    // Medido sobre el catálogo el 2026-08-21: **13 celdas (2,8%) pintaban al
    // menos dos columnas idénticas** —«75 m · 75 m · 75 m»— porque con la banda
    // del escalón vacía el eje caía en el ideal cuantizado, que es la columna
    // anterior. Y la rejilla ofrecía escribir el mismo entreno dos veces.
    const pasos = volumeSteps(75, { levelN: 1, columns: 2 }, 25, {
      minPiece: 25,
      maxPiece: 100,
      volumeTolerance: VOLUME_TOLERANCE,
    });
    expect(pasos).toHaveLength(1);
    expect(new Set(pasos.map((p) => p.volume)).size).toBe(pasos.length);
    expect(pasos[0]!.avisos.join(" ")).toContain("otra vez");
  });

  it("y NO se para cuando sí hay dosis siguiente — la condición puede ser falsa", () => {
    const pasos = volumeSteps(1400, { levelN: 5, columns: 2 }, 50, {
      minPiece: 50,
      maxPiece: 800,
      volumeTolerance: VOLUME_TOLERANCE,
    });
    expect(pasos.length).toBe(3);
    expect(new Set(pasos.map((p) => p.volume)).size).toBe(3);
  });
});

/* ========================================================================== */
/* LA SALIDA: el descanso de natación escrito como él lo escribe               */
/* ========================================================================== */

describe("salidasDeCasilla — el ciclo, una por parte", () => {
  /** Ritmo medio de Z6 para N10, medido contra la base: 56,1 s/100 m. */
  const RITMO = 56.101190476190474;
  const fila = (descansoRelativo: number, extra: Partial<RasgosDeFila> = {}): RasgosDeFila => ({
    continuidad: 0.05,
    descansoRelativo,
    descansoCompleto: true,
    descansoDerivado: true,
    descansoComo: "salida",
    reparto: "uniforme",
    bloques: 1,
    ...extra,
  });

  it("su `6x50Z6 C/1’` sale de vuelta como `C/1'`", () => {
    // 50 m nadados a 56,1 s/100 son 28,1 s; con un descanso relativo de 1,05 el
    // ciclo son 57,5 s, que en su rejilla de 5" es 1’. Es lo que él escribe.
    const salidas = salidasDeCasilla({ piece: 50 }, fila(1.05), RITMO);
    expect(salidas).toEqual([{ segundos: 60, suya: false }]);
  });

  it("una compuesta trae DOS salidas, una por pieza, y no una media", () => {
    // `6x50 + 12x25` tiene una pieza efectiva de 41,7 m, y él no nada 41,7 m:
    // nada 50 a `C/1’` y 25 a `C/30"`. Son dos ciclos y se dicen los dos.
    const salidas = salidasDeCasilla({ piece: 50, segunda: { reps: 12, piece: 25 } }, fila(1.05), RITMO);
    expect(salidas).toEqual([
      { segundos: 60, suya: false },
      { segundos: 30, suya: false },
    ]);
  });

  it("sin ritmo no se inventa ninguna", () => {
    expect(salidasDeCasilla({ piece: 50 }, fila(1.05), null)).toBeNull();
    expect(salidasDeCasilla({ piece: 50 }, fila(1.05), 0)).toBeNull();
  });

  it("si el descanso NO es una salida suya, no se escribe como si lo fuera", () => {
    // Su `r=100Z1` va en la unidad del trabajo: reescribirlo como ciclo cambiaría
    // su notación por otra. Y con la cuenta incompleta lo que hay es un suelo.
    expect(salidasDeCasilla({ piece: 50 }, fila(1.05, { descansoComo: "trabajo" }), RITMO)).toBeNull();
    expect(salidasDeCasilla({ piece: 50 }, fila(1.05, { descansoComo: "tiempo" }), RITMO)).toBeNull();
    expect(salidasDeCasilla({ piece: 50 }, fila(1.05, { descansoCompleto: false }), RITMO)).toBeNull();
  });

  it("la rejilla de 5\" es la suya, medida: 820 salidas y las 820 lo son", () => {
    expect(GRANO_DE_SALIDA_S).toBe(5);
    // 28,6 s redondea a 30" y no a 29": el número correcto en la notación que no
    // es la suya sigue sin ser lo que él escribe.
    expect(salidasDeCasilla({ piece: 25 }, fila(1.05), RITMO)).toEqual([
      { segundos: 30, suya: false },
    ]);
  });

  /* ======================================================================== */
  /* SU TABLA pieza -> salida manda sobre la deduccion (2026-08-22)           */
  /* ======================================================================== */

  describe("su tabla pieza → salida manda sobre la deducción", () => {
    /**
     * Su tabla de natación·Z6·mantenimiento·N10, leída de sus diez peldaños:
     * 100 → `C/1’45`, 50 → `C/1’`, 25 → `C/30"`. Las tres con cuota del 100%.
     */
    const SUYAS = new Map<number, number>([
      [100, 105],
      [50, 60],
      [25, 30],
    ]);

    it("un solo ratio de fila NO puede acertar en las dos piezas de una compuesta", () => {
      // Ése es el defecto entero, en una línea. Sus salidas implican ratios
      // distintos por pieza —100 → 0,872 y 50 → 1,139— y la fila lleva UNO,
      // así que en una compuesta de 100 y 50 no puede acertar en las dos.
      const cell = { piece: 100, segunda: { reps: 6, piece: 50 } };

      // Con el 0,961 de su celda (la fila que la rejilla da a `6x100 + 6x50`),
      // deducir falla en LAS DOS: `C/1’50"` para el 100 (él pone `C/1’45`) y
      // `C/55"` para el 50 (él pone `C/1’`).
      expect(salidasDeCasilla(cell, fila(0.961), RITMO)).toEqual([
        { segundos: 110, suya: false },
        { segundos: 55, suya: false },
      ]);
      // Y con el 1,050 falla en el 100 —`C/1’55"` contra su `C/1’45`— mientras
      // el 50 acierta de rebote al caer el redondeo de su lado. Que una de las
      // dos salga bien por el grano de 5" no arregla la otra.
      expect(salidasDeCasilla(cell, fila(1.05), RITMO)).toEqual([
        { segundos: 115, suya: false },
        { segundos: 60, suya: false },
      ]);

      // Con su tabla, las dos son las suyas y se declaran suyas — y da igual
      // qué ratio lleve la fila, que es justo lo que se quería.
      for (const r of [0.961, 1.05]) {
        expect(salidasDeCasilla(cell, fila(r), RITMO, { salidasSuyas: SUYAS })).toEqual([
          { segundos: 105, suya: true },
          { segundos: 60, suya: true },
        ]);
      }
    });

    it("la pieza tiene que coincidir EXACTAMENTE: no se interpola", () => {
      // El `12x75Z6` que la rejilla propone en una celda donde él escribe 25, 50
      // y 100 no hereda la salida de nadie. Interpolar entre sus piezas sería
      // inventarle una salida y pintarla con la autoridad de un dato suyo.
      expect(salidasDeCasilla({ piece: 75 }, fila(1.05), RITMO, { salidasSuyas: SUYAS })).toEqual([
        { segundos: 85, suya: false },
      ]);
    });

    it("una parte suya y otra deducida conviven, cada una con su marca", () => {
      const cell = { piece: 100, segunda: { reps: 4, piece: 75 } };
      const salidas = salidasDeCasilla(cell, fila(1.05), RITMO, { salidasSuyas: SUYAS })!;
      expect(salidas.map((x) => x.suya)).toEqual([true, false]);
      expect(
        notacionDeDescanso(
          { salidas: salidas.map((x) => x.segundos), salidasSuyas: salidas.map((x) => x.suya) },
          { descansoCompleto: true, descansoDerivado: true },
          "m",
        ),
      ).toBe(`C/1'45" + C/≈1'25"`);
    });

    it("una tabla vacía o ausente deja la deducción como estaba", () => {
      expect(salidasDeCasilla({ piece: 50 }, fila(1.05), RITMO, {})).toEqual([
        { segundos: 60, suya: false },
      ]);
      expect(salidasDeCasilla({ piece: 50 }, fila(1.05), RITMO, { salidasSuyas: null })).toEqual([
        { segundos: 60, suya: false },
      ]);
      expect(
        salidasDeCasilla({ piece: 50 }, fila(1.05), RITMO, { salidasSuyas: new Map() }),
      ).toEqual([{ segundos: 60, suya: false }]);
    });

    it("las tres condiciones siguen mandando: su tabla no las salta", () => {
      // Tener la tabla NO convierte en salida un descanso que él no escribió
      // como ciclo. La notación la elige él al escribir, no la celda.
      const opts = { salidasSuyas: SUYAS };
      expect(
        salidasDeCasilla({ piece: 50 }, fila(1.05, { descansoComo: "trabajo" }), RITMO, opts),
      ).toBeNull();
      expect(
        salidasDeCasilla({ piece: 50 }, fila(1.05, { descansoCompleto: false }), RITMO, opts),
      ).toBeNull();
      expect(salidasDeCasilla({ piece: 50 }, fila(1.05), null, opts)).toBeNull();
    });
  });
});

describe("notacionDeDescanso — `C/` es suyo, `C/≈` es deducido", () => {
  const marcas = { descansoCompleto: true, descansoDerivado: true } as const;

  it("sin `≈` cuando el número lo escribe él", () => {
    expect(notacionDeDescanso({ salidas: [105], salidasSuyas: [true] }, marcas, "m")).toBe(
      `C/1'45"`,
    );
  });

  it("con `≈` cuando se dedujo del ritmo del nivel", () => {
    expect(notacionDeDescanso({ salidas: [105] }, marcas, "m")).toBe(`C/≈1'45"`);
  });

  it("dos partes se funden solo si dicen lo MISMO y con la MISMA autoridad", () => {
    // Mismo número y misma autoridad: una sola.
    expect(
      notacionDeDescanso({ salidas: [60, 60], salidasSuyas: [true, true] }, marcas, "m"),
    ).toBe(`C/1'`);
    // Mismo número, DISTINTA autoridad: dos, porque son dos afirmaciones
    // distintas sobre el mismo segundo y la pantalla existe para separarlas.
    expect(
      notacionDeDescanso({ salidas: [60, 60], salidasSuyas: [true, false] }, marcas, "m"),
    ).toBe(`C/1' + C/≈1'`);
  });
});

describe("notacionDeDescanso — cuatro marcas, cuatro cosas distintas", () => {
  const base: RasgosDeFila = {
    continuidad: 0.05,
    descansoRelativo: 1,
    descansoCompleto: true,
    reparto: "uniforme",
    bloques: 1,
  };

  it("la salida manda, y dos partes con el mismo ciclo no se dicen dos veces", () => {
    expect(notacionDeDescanso({ descanso: 52, salidas: [60] }, base, "m")).toBe(`C/≈1'`);
    expect(notacionDeDescanso({ descanso: 42, salidas: [60, 30] }, base, "m")).toBe(`C/≈1' + C/≈30"`);
    expect(notacionDeDescanso({ descanso: 42, salidas: [30, 30] }, base, "m")).toBe(`C/≈30"`);
  });

  it("lo que él escribió en TIEMPO vuelve en tiempo, aunque el trabajo vaya en metros", () => {
    expect(
      notacionDeDescanso({ descanso: 14, descansoSegundos: 15 }, { ...base, descansoDerivado: true }, "m"),
    ).toBe(`r≈15"Z1`);
  });

  it("y las tres marcas de siempre siguen intactas", () => {
    expect(notacionDeDescanso({ descanso: 67 }, base, "m")).toBe("r=67Z1");
    expect(notacionDeDescanso({ descanso: 67 }, { ...base, descansoDerivado: true }, "m")).toBe("r≈67Z1");
    expect(notacionDeDescanso({ descanso: 67 }, { ...base, descansoCompleto: false }, "m")).toBe("r≥67Z1");
    expect(notacionDeDescanso({}, base, "m")).toBeNull();
  });

  it("con el trabajo YA en Z1 la zona se calla: no distingue nada", () => {
    // Un `r=2'Z1` dentro de una serie que es Z1 no dice nada que la casilla no
    // diga ya. Ahí vuelve el ` m` de siempre, que es lo que separa el número.
    expect(notacionDeDescanso({ descanso: 67 }, base, "m", "Z1")).toBe("r=67 m");
    expect(notacionDeDescanso({ descanso: 120 }, base, "s", "z1")).toBe("r=2'");
    // Y en cualquier otra zona, la lleva.
    expect(notacionDeDescanso({ descanso: 120 }, base, "s", "Z3")).toBe("r=2'Z1");
  });
});

/* ========================================================================== */
/* LA RECUPERACIÓN: SU ZONA Y SU REJILLA DE VALORES                           */
/* ========================================================================== */

/**
 * Su queja del 2026-08-29, mirando la rejilla de carrera·Z3·N10: *«las
 * recuperaciones no están muy bien sacadas […] la recuperación de los escalones
 * es en zona uno, y además los tiempos no cuadran»*. Las dos mitades, medidas
 * sobre sus 2.989 peldaños (`scripts/eval/_recup-censo.ts` y hermanos).
 */
describe("la recuperación se escribe como él la escribe", () => {
  const fila: RasgosDeFila = {
    continuidad: 0.1,
    descansoRelativo: 1,
    descansoCompleto: true,
    reparto: "uniforme",
    bloques: 1,
  };

  it("SU zona de recuperación es Z1 — 1.735 de 1.735 marcas suyas con zona", () => {
    expect(ZONA_DE_RECUPERACION).toBe("Z1");
  });

  it("los restos despejados caen en SU rejilla: 5\" por debajo de 2', 30\" por encima", () => {
    // Los tres números que él vio en su celda y no reconoció como suyos.
    expect(descansoEnSuRejilla(293)).toBe(300); // 4'53" → 5'
    expect(descansoEnSuRejilla(67)).toBe(65); //  1'07" → 1'05"
    expect(descansoEnSuRejilla(129)).toBe(120); // 2'09" → 2'
    expect(descansoEnSuRejilla(284)).toBe(270); // 4'44" → 4'30"
    expect(descansoEnSuRejilla(450)).toBe(450); // 7'30" ya es medio minuto justo
  });

  it("el umbral no baila: 118\" y 122\" acaban los dos en 2'", () => {
    expect(descansoEnSuRejilla(118)).toBe(120);
    expect(descansoEnSuRejilla(122)).toBe(120);
  });

  it("por debajo del minuto NO se sube a 15\": sus 20\" y 45\" existen", () => {
    // Subir el grano a 15" borraría el 36,4% de esa banda de su catálogo.
    expect(descansoEnSuRejilla(20)).toBe(20);
    expect(descansoEnSuRejilla(45)).toBe(45);
    expect(descansoEnSuRejilla(36)).toBe(35);
    // Y nunca sale un cero: un descanso que existe no se puede escribir a nada.
    expect(descansoEnSuRejilla(2)).toBe(5);
    expect(descansoEnSuRejilla(0)).toBe(0);
  });

  it("la casilla entera se escribe como su peldaño: `5x5'Z3 r=3'Z1`", () => {
    // Su #2709 dice `5x(5’Z3+3’Z1)`; la rejilla lo escribe con `r=`, que es su
    // notación dominante (el 99,2% de sus recuperaciones dentro de la serie en
    // carrera), y la misma zona.
    expect(
      firmaVisibleDeCasilla({ reps: 5, piece: 300, descanso: 178 }, fila, "Z3", "s"),
    ).toBe("5x5'Z3 r=3'Z1");
  });
});

describe("firmaVisibleDeCasilla — la vara es lo que se VE", () => {
  const fila = (extra: Partial<RasgosDeFila> = {}): RasgosDeFila => ({
    continuidad: 0.1,
    descansoRelativo: 1,
    descansoCompleto: true,
    reparto: "uniforme",
    bloques: 1,
    ...extra,
  });

  it("misma forma y distinto descanso son DOS casillas: su escalera se conserva", () => {
    const a = firmaVisibleDeCasilla({ reps: 10, piece: 120, descanso: 120 }, fila(), "Z4", "s");
    const b = firmaVisibleDeCasilla({ reps: 10, piece: 120, descanso: 30 }, fila(), "Z4", "s");
    expect(a).not.toBe(b);
  });

  it("dos casillas que se pintan igual tienen la MISMA firma, vengan de donde vengan", () => {
    const a = firmaVisibleDeCasilla({ reps: 18, piece: 50, descanso: 57, salidas: [60] }, fila(), "Z6", "m");
    const b = firmaVisibleDeCasilla({ reps: 18, piece: 50, descanso: 53, salidas: [60] }, fila(), "Z6", "m");
    expect(a).toBe(b);
  });
});

/* ========================================================================== */
/* `rellenoCompuesto`: el interruptor que apaga la compuesta de RELLENO       */
/*                                                                            */
/* Aquí se prueba solo la geometría. Quién lo pone en `false` —y con qué       */
/* cuenta— vive en `lib/library/anclas-de-celda.ts` (`repartoDeFormas`) y se   */
/* prueba allí y en `matriz-celda.test.ts`.                                   */
/* ========================================================================== */

describe("rellenoCompuesto — la forma de dos tamaños no siempre es de la celda", () => {
  /** El caso de su carrera·Z7: piezas de 300 a 700 en múltiplos de 100. */
  const base: Omit<BuildMatrixParams, "filas"> = {
    volumes: [1800, 2500],
    quantum: 100,
    minPiece: 300,
    maxPiece: 700,
    volumeTolerance: VOLUME_TOLERANCE,
    compuestas: true,
    vocabulario: [300, 400, 500, 600, 700],
  };

  const filasUniformes: RasgosDeFila[] = [rasgos(1 / 6), rasgos(1 / 4)];

  it("encendido (el de siempre) rellena huecos con series de dos tamaños", () => {
    const sk = buildCellMatrixSkeleton({ ...base, filas: filasUniformes });
    const compuestas = sk.rows.flatMap((r) => r.cells.filter((c) => c !== null && esCompuesta(c)));
    expect(compuestas.length).toBeGreaterThan(0);
    // Y ninguna casilla trae forma descartada: no se ha descartado nada.
    expect(sk.rows.every((r) => r.compuestaDescartada === undefined)).toBe(true);
  });

  it("apagado, esas casillas se quedan en blanco Y GUARDAN la forma retirada", () => {
    const sk = buildCellMatrixSkeleton({ ...base, filas: filasUniformes, rellenoCompuesto: false });
    const compuestas = sk.rows.flatMap((r) => r.cells.filter((c) => c !== null && esCompuesta(c)));
    expect(compuestas).toEqual([]);

    const retiradas = sk.rows.flatMap((r) => (r.compuestaDescartada ?? []).filter((c) => c !== null));
    expect(retiradas.length).toBeGreaterThan(0);
    for (const c of retiradas) expect(esCompuesta(c!)).toBe(true);
    // La forma retirada está donde la casilla está VACÍA, nunca donde hay forma.
    for (const r of sk.rows) {
      (r.compuestaDescartada ?? []).forEach((d, i) => {
        if (d !== null) expect(r.cells[i]).toBeNull();
      });
    }
  });

  it("apagado se DICE, con su código de aviso", () => {
    const sk = buildCellMatrixSkeleton({ ...base, filas: filasUniformes, rellenoCompuesto: false });
    expect(sk.avisos.some((a) => a.startsWith(AVISO_COMPUESTA_NO_TUYA))).toBe(true);
  });

  it("las UNIFORMES no se tocan: lo que ya cuadraba sigue cuadrando", () => {
    const conRelleno = buildCellMatrixSkeleton({ ...base, filas: filasUniformes });
    const sin = buildCellMatrixSkeleton({ ...base, filas: filasUniformes, rellenoCompuesto: false });
    const uniformes = (sk: typeof conRelleno) =>
      sk.rows.flatMap((r) =>
        r.cells.filter((c) => c !== null && !esCompuesta(c)).map((c) => `${c!.reps}x${c!.piece}`),
      );
    expect(uniformes(sin)).toEqual(uniformes(conRelleno));
  });

  it("NO toca las filas COMPUESTAS suyas: ahí la forma es de él por definición", () => {
    // Una fila compuesta existe porque un peldaño suyo mezcla dos tamaños. Si
    // este interruptor la vaciara, borraría entrenos suyos de su propio mapa —
    // que es el defecto B del 2026-08-19 con otro nombre.
    const filas: RasgosDeFila[] = [rasgos(1 / 6), rasgos(1 / 4, 0, "compuesta")];
    const sk = buildCellMatrixSkeleton({ ...base, filas, rellenoCompuesto: false });
    const enFilaCompuesta = sk.rows
      .filter((r) => r.rasgos.reparto === "compuesta")
      .flatMap((r) => r.cells.filter((c) => c !== null));
    expect(enFilaCompuesta.length).toBeGreaterThan(0);
    expect(enFilaCompuesta.every((c) => esCompuesta(c!))).toBe(true);
  });
});

/* ========================================================================== */
/* LAS CUATRO COMBINACIONES: serie en distancia o tiempo × descanso en las dos */
/* ========================================================================== */

describe("las CUATRO combinaciones de serie y descanso (2026-08-29)", () => {
  const fila = (extra: Partial<RasgosDeFila> = {}): RasgosDeFila => ({
    continuidad: 1 / 8,
    descansoRelativo: 0,
    descansoCompleto: false,
    reparto: "uniforme",
    bloques: 1,
    ...extra,
  });

  it("1. serie en DISTANCIA con descanso en DISTANCIA — lo de siempre", () => {
    // `9x200Z6 r=100Z1`: los dos en metros, `measureHardness` los suma y el
    // descanso sale del eje de la fila.
    expect(
      notacionDeDescanso({ descanso: 100 }, fila({ descansoRelativo: 0.5, descansoCompleto: true }), "m", "Z6"),
    ).toBe("r=100Z1");
  });

  it("2. serie en DISTANCIA con descanso en TIEMPO — su `8x500Z4 r=1’`", () => {
    // El caso masivo: 611 peldaños suyos de carrera. El descanso vuelve EN
    // SEGUNDOS, no traducido a metros, y con `r=` porque el número es suyo:
    // que la cuenta en metros esté incompleta no lo convierte en un mínimo.
    expect(notacionDeDescanso({ descansoSegundos: 60 }, fila(), "m", "Z4")).toBe("r=1'Z1");
  });

  it("3. serie en TIEMPO con descanso en TIEMPO — su `10x2’Z4 r=2’`", () => {
    expect(
      notacionDeDescanso({ descanso: 120 }, fila({ descansoRelativo: 1, descansoCompleto: true }), "s", "Z4"),
    ).toBe("r=2'Z1");
  });

  it("4. serie en TIEMPO con descanso en DISTANCIA — `5x4’Z4 R=400Z1`", () => {
    // No hay ninguno en su catálogo (medido: cero), pero la combinación existe
    // y se escribe en METROS, sin traducir. Ver `MatrixCell.descansoMetros`.
    expect(notacionDeDescanso({ descansoMetros: 400 }, fila(), "s", "Z4")).toBe("r=400Z1");
  });

  it("la marca de la OTRA unidad nunca es `r≥`: el número es exacto, no un mínimo", () => {
    // `r≥` dice «falta parte de la cuenta». La cuenta que falta es la de la
    // unidad del TRABAJO; del descanso escrito en la otra unidad no falta nada.
    expect(notacionDeDescanso({ descansoSegundos: 30 }, fila(), "m", "Z6")).toBe("r=30\"Z1");
    expect(notacionDeDescanso({ descansoMetros: 200 }, fila(), "s", "Z6")).toBe("r=200Z1");
    // Y en la unidad del trabajo sigue siendo `r≥`, que es lo de siempre.
    expect(notacionDeDescanso({ descanso: 100 }, fila(), "m", "Z6")).toBe("r≥100Z1");
  });

  it("pero SÍ conserva el `r≈` cuando la cuenta se cerró con el ritmo del nivel", () => {
    expect(
      notacionDeDescanso(
        { descansoSegundos: 30 },
        fila({ descansoCompleto: true, descansoDerivado: true }),
        "m",
        "Z6",
      ),
    ).toBe("r≈30\"Z1");
  });

  it("el descanso en tiempo pasa por SU rejilla de valores y el de metros no", () => {
    // 5" por debajo de 2’ (`GRANO_DE_DESCANSO_S`). En metros no se redondea:
    // aplicar ahí su rejilla movería la MAGNITUD, que la fija el eje de densidad.
    expect(notacionDeDescanso({ descansoSegundos: 32 }, fila(), "m", "Z4")).toBe("r=30\"Z1");
    expect(notacionDeDescanso({ descansoMetros: 67 }, fila(), "s", "Z4")).toBe("r=67Z1");
  });

  it("la `R=` entre bloques sigue detrás en las cuatro", () => {
    expect(
      notacionDeDescanso({ descansoSegundos: 60, entreBloques: 180 }, fila({ bloques: 3 }), "m", "Z4"),
    ).toBe("r=1'Z1 R=180Z1");
  });

  it("el eje de la fila devuelve el descanso cruzado a su unidad, `relativo × pieza`", () => {
    // La MISMA regla que el descanso de la fila, sin ninguna conversión entre
    // metros y segundos: `descansoOtraUnidad` es segundos POR METRO de pieza.
    // Medido sobre sus 720 peldaños de «metros con descanso en tiempo»: la
    // regla proporcional acierta en el 60,8% de 5.588 pares contra el 34,6% de
    // dejarlo constante. Su natación·Z6 lo enseña: 50 m → 30" y 75 m → 45".
    const sk = buildCellMatrixSkeleton({
      volumes: [400],
      quantum: 25,
      minPiece: 25,
      maxPiece: 400,
      filas: [fila({ continuidad: 1 / 8, descansoOtraUnidad: { valor: 0.6, unidad: "s" } })],
    });
    const cell = sk.rows[0]!.cells[0]!;
    expect(cell.piece).toBe(50);
    expect(cell.descansoSegundos).toBe(30);
    expect(cell.descansoMetros).toBeUndefined();
  });

  it("y en el otro sentido escribe METROS, no segundos", () => {
    const sk = buildCellMatrixSkeleton({
      volumes: [960],
      quantum: 30,
      minPiece: 30,
      maxPiece: 960,
      filas: [fila({ continuidad: 1 / 4, descansoOtraUnidad: { valor: 400 / 240, unidad: "m" } })],
    });
    const cell = sk.rows[0]!.cells[0]!;
    expect(cell.piece).toBe(240);
    expect(cell.descansoMetros).toBe(400);
    expect(cell.descansoSegundos).toBeUndefined();
  });

  it("las filas de RELLENO heredan el descanso cruzado del ancla, como heredan el suyo", () => {
    // Sin esto, en una celda donde él escribe `8x500Z4 r=1’` las filas ancladas
    // escribirían el descanso y las de relleno seguirían mudas: dos mitades de
    // la misma rejilla diciendo cosas distintas del mismo eje.
    const ancla = fila({ continuidad: 1 / 8, descansoOtraUnidad: { valor: 0.12, unidad: "s" } });
    const filas = filasDesdeAnclas([ancla], [0.5]);
    const relleno = filas.find((f) => f.origen === "relleno");
    expect(relleno?.rasgos.descansoOtraUnidad).toEqual({ valor: 0.12, unidad: "s" });
  });
});
