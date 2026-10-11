/**
 * Lo que se prueba aquí NO es que el objeto tenga la forma que tiene: es que el
 * TEXTO que acaba en el portapapeles del entrenador sea el suyo.
 *
 * Por eso casi ningún caso se para en la `WorkoutStructure`: sigue hasta
 * `structureToTrainingPeaksLaps` y `stepsToIcuWorkoutText`, que son los dos
 * formateadores REALES de la casa. Si mañana uno de ellos cambia de notación,
 * esto se entera — que es justo lo que no pasaba cuando cada pantalla escribía
 * su propio texto.
 *
 * La casilla de referencia es la de su celda de ciclismo·Z4·N10 del bloque 21
 * (`6x8' PZ4, subiendo puerto`): tiempo, potencia y sin descanso escrito, los
 * tres rasgos que hacen difícil este camino.
 *
 * ── LAS COMPUESTAS SON SUYAS, NO INVENTADAS ─────────────────────────────────
 * Las casillas de dos tamaños que se prueban aquí no están escritas a ojo: se
 * han sacado del catálogo con el motor real (`scripts/eval/_compuestas-muestras.ts` (archivo 2026-10-11-scripts-versionados),
 * barrido del 2026-08-18 sobre los 3.416 peldaños de la espina) y cada caso
 * dice de qué celda y de qué entreno semilla sale. Una casilla inventada prueba
 * la aritmética; una suya prueba que lo que él ve en pantalla se copia entero.
 */

import { describe, expect, it } from "vitest";

import {
  avisoDeCasillaSinDescanso,
  casillaAEstructura,
  metricaDeLaEstructura,
  type CasillaDeRejilla,
} from "@/lib/library/casilla-a-estructura";
import { stepsToIcuWorkoutText } from "@/lib/publish/icu-workout-text";
import { isValidStructure, type Step } from "@/lib/workouts/structure";
import { structureToTrainingPeaksLaps } from "@/lib/workouts/trainingpeaks-format";

/** Una casilla como la que produce el esqueleto: forma + volumen. */
function casilla(reps: number, piece: number): CasillaDeRejilla {
  return { reps, piece, volume: reps * piece, volumeDeviation: 0 };
}

/**
 * Una casilla de DOS TAMAÑOS, con el volumen calculado igual que lo calcula
 * `mejorCompuesta`: la suma de las dos partes. Que el helper lo sume en vez de
 * recibirlo suelto es a propósito — así ningún caso puede declarar por accidente
 * un volumen que no es el de su forma, que es justo lo que la guarda persigue.
 */
function compuesta(
  reps: number,
  piece: number,
  repsB: number,
  pieceB: number,
): CasillaDeRejilla {
  return {
    reps,
    piece,
    volume: reps * piece + repsB * pieceB,
    volumeDeviation: 0,
    segunda: { reps: repsB, piece: pieceB },
  };
}

/**
 * Lo que de verdad lleva una estructura, sumado por el test y NO por el módulo
 * que se está probando: si el conversor y su propia guarda compartieran esta
 * función, el test aprobaría los dos a la vez aunque los dos estuvieran mal.
 */
function volumenDe(steps: readonly Step[], unidad: "m" | "s"): number {
  let total = 0;
  for (const s of steps) {
    if (s.type === "repeat") total += (s.reps ?? 1) * volumenDe(s.children ?? [], unidad);
    else if (s.type === "interval") total += (unidad === "m" ? s.distance_m : s.duration_s) ?? 0;
  }
  return total;
}

describe("casillaAEstructura", () => {
  /* ------------------------------------------------------------------------ */
  /* reps > 1 en SEGUNDOS — su casilla del bloque 21                          */
  /* ------------------------------------------------------------------------ */

  it("6x8' en segundos → un repeat con un interval de 480 s", () => {
    const res = casillaAEstructura({
      casilla: casilla(6, 480),
      zona: "Z4",
      unidad: "s",
      metrica: "power",
    });
    if (!res.ok) throw new Error(`debería convertir: ${res.motivo}`);

    expect(res.estructura).toEqual({
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 6,
          children: [
            { type: "interval", duration_s: 480, target: { zone: "Z4", metric: "power" } },
          ],
        },
      ],
    });
    // Y pasa la validación del modelo compartido, no solo la del ojo.
    expect(isValidStructure(res.estructura)).toBe(true);
  });

  it("6x8' con potencia → TrainingPeaks lo escribe como él: PZ4 con su % de FTP", () => {
    const res = casillaAEstructura({
      casilla: casilla(6, 480),
      zona: "Z4",
      unidad: "s",
      metrica: "power",
    });
    if (!res.ok) throw new Error(res.motivo);

    expect(structureToTrainingPeaksLaps(res.estructura, "ciclismo")).toBe(
      "6x 8' @ PZ4 (94-105% FTP)",
    );
  });

  it("6x8' → intervals.icu lo escribe en SU mini-lenguaje (`m` son minutos)", () => {
    const res = casillaAEstructura({
      casilla: casilla(6, 480),
      zona: "Z4",
      unidad: "s",
      metrica: "power",
    });
    if (!res.ok) throw new Error(res.motivo);

    expect(stepsToIcuWorkoutText({ steps: res.estructura.steps, discipline: "ciclismo" })).toBe(
      ["6x", "- 8m 94-105%"].join("\n"),
    );
  });

  /* ------------------------------------------------------------------------ */
  /* reps === 1 — la fila más continua de cada rejilla                        */
  /* ------------------------------------------------------------------------ */

  it("reps === 1 NO se envuelve en repeat: emite el interval suelto", () => {
    const res = casillaAEstructura({
      casilla: casilla(1, 2880),
      zona: "Z4",
      unidad: "s",
      metrica: "power",
    });
    if (!res.ok) throw new Error(res.motivo);

    expect(res.estructura.steps).toEqual([
      { type: "interval", duration_s: 2880, target: { zone: "Z4", metric: "power" } },
    ]);
    // Ni rastro de un `repeat` de una vuelta.
    expect(res.estructura.steps.some((s) => s.type === "repeat")).toBe(false);
  });

  it("reps === 1 → sale `48'` a secas en TrainingPeaks y un paso suelto en icu, sin `1x`", () => {
    const res = casillaAEstructura({
      casilla: casilla(1, 2880),
      zona: "Z4",
      unidad: "s",
      metrica: "power",
    });
    if (!res.ok) throw new Error(res.motivo);

    expect(structureToTrainingPeaksLaps(res.estructura, "ciclismo")).toBe(
      "48' @ PZ4 (94-105% FTP)",
    );
    expect(stepsToIcuWorkoutText({ steps: res.estructura.steps, discipline: "ciclismo" })).toBe(
      "- 48m 94-105%",
    );
  });

  /* ------------------------------------------------------------------------ */
  /* METROS — la otra mitad del catálogo                                      */
  /* ------------------------------------------------------------------------ */

  it("en metros usa distance_m, no duration_s", () => {
    const res = casillaAEstructura({ casilla: casilla(7, 200), zona: "Z4", unidad: "m" });
    if (!res.ok) throw new Error(res.motivo);

    const repeticion = res.estructura.steps[0]?.children?.[0];
    expect(repeticion).toEqual({ type: "interval", distance_m: 200, target: { zone: "Z4" } });
    expect(repeticion?.duration_s).toBeUndefined();
  });

  it("7x200 de natación → `200m` en TrainingPeaks y `200 mtr` en icu (allí `m` sería minutos)", () => {
    const res = casillaAEstructura({ casilla: casilla(7, 200), zona: "Z4", unidad: "m" });
    if (!res.ok) throw new Error(res.motivo);

    expect(structureToTrainingPeaksLaps(res.estructura, "natacion")).toBe(
      "7x 200m @ Z4 (94-105% CSS)",
    );
    expect(stepsToIcuWorkoutText({ steps: res.estructura.steps, discipline: "natacion" })).toBe(
      ["7x", "- 200 mtr 94-105% Pace"].join("\n"),
    );
  });

  /* ------------------------------------------------------------------------ */
  /* LA MÉTRICA: presente vs ausente                                          */
  /* ------------------------------------------------------------------------ */

  it("sin métrica NO inventa una: en bici sale `Z4` pelado, sin la `P` y sin el % de FTP", () => {
    const res = casillaAEstructura({ casilla: casilla(6, 480), zona: "Z4", unidad: "s" });
    if (!res.ok) throw new Error(res.motivo);

    expect(res.estructura.steps[0]?.children?.[0]?.target).toEqual({ zone: "Z4" });
    // Una zona de bici a secas es ambigua (pulso o RPE): decirle un % sería
    // inventarse el umbral del que se mide. Mejor `Z4` honesto que `PZ4` falso.
    expect(structureToTrainingPeaksLaps(res.estructura, "ciclismo")).toBe("6x 8' @ Z4");
    expect(structureToTrainingPeaksLaps(res.estructura, "ciclismo")).not.toContain("PZ4");
    expect(structureToTrainingPeaksLaps(res.estructura, "ciclismo")).not.toContain("FTP");
  });

  it("la métrica solo cambia TrainingPeaks: intervals.icu manda el mismo % con y sin ella", () => {
    const con = casillaAEstructura({
      casilla: casilla(6, 480),
      zona: "Z4",
      unidad: "s",
      metrica: "power",
    });
    const sin = casillaAEstructura({ casilla: casilla(6, 480), zona: "Z4", unidad: "s" });
    if (!con.ok || !sin.ok) throw new Error("las dos deberían convertir");

    const texto = (steps: typeof con.estructura.steps) =>
      stepsToIcuWorkoutText({ steps, discipline: "ciclismo" });
    expect(texto(con.estructura.steps)).toBe(texto(sin.estructura.steps));
  });

  it("`metrica: null` se trata como ausente, no como un valor", () => {
    const res = casillaAEstructura({
      casilla: casilla(6, 480),
      zona: "Z4",
      unidad: "s",
      metrica: null,
    });
    if (!res.ok) throw new Error(res.motivo);
    expect(res.estructura.steps[0]?.children?.[0]?.target).toEqual({ zone: "Z4" });
  });

  /* ------------------------------------------------------------------------ */
  /* LOS FALLOS, CON MOTIVO — nunca un null mudo                              */
  /* ------------------------------------------------------------------------ */

  it("reps = 0 no convierte, y dice por qué en castellano", () => {
    const res = casillaAEstructura({ casilla: casilla(0, 480), zona: "Z4", unidad: "s" });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.motivo).toContain("repeticiones");
  });

  it("reps con decimales tampoco: `repeat` exige un entero", () => {
    const res = casillaAEstructura({ casilla: casilla(2.5, 480), zona: "Z4", unidad: "s" });
    expect(res.ok).toBe(false);
  });

  it("una repetición de 0 no convierte", () => {
    const res = casillaAEstructura({ casilla: casilla(6, 0), zona: "Z4", unidad: "s" });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.motivo).toContain("segundos");
  });

  it("sin zona no convierte: copiado así no diría a qué intensidad se hace", () => {
    const res = casillaAEstructura({ casilla: casilla(6, 480), zona: "   ", unidad: "s" });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.motivo).toContain("zona");
  });
});

/* ========================================================================== */
/* LAS SERIES DE DOS TAMAÑOS — un tercio de lo que él escribe                 */
/* ========================================================================== */

describe("casillaAEstructura · casillas compuestas (`a×p + b×q`)", () => {
  /* ------------------------------------------------------------------------ */
  /* natación · Z6 · desarrollo_activar · N1 (bloque 105, semilla workout 1)   */
  /* La semilla es su `3x(5x50Z6 C/1’30) R=100Z1`.                            */
  /* ------------------------------------------------------------------------ */

  it("`7x100 + 2x25` emite LAS DOS series, seguidas y en el orden de la casilla", () => {
    const res = casillaAEstructura({
      casilla: compuesta(7, 100, 2, 25),
      zona: "Z6",
      unidad: "m",
    });
    if (!res.ok) throw new Error(`debería convertir: ${res.motivo}`);

    expect(res.estructura).toEqual({
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 7,
          children: [{ type: "interval", distance_m: 100, target: { zone: "Z6" } }],
        },
        {
          type: "repeat",
          reps: 2,
          children: [{ type: "interval", distance_m: 25, target: { zone: "Z6" } }],
        },
      ],
    });
    expect(isValidStructure(res.estructura)).toBe(true);
  });

  it("`7x100 + 2x25` lleva los 750 m ENTEROS — el defecto era llevarse 700", () => {
    const cell = compuesta(7, 100, 2, 25);
    expect(cell.volume).toBe(750);

    const res = casillaAEstructura({ casilla: cell, zona: "Z6", unidad: "m" });
    if (!res.ok) throw new Error(res.motivo);

    expect(volumenDe(res.estructura.steps, "m")).toBe(750);
  });

  it("`7x100 + 2x25` → las dos series salen en el texto de TrainingPeaks", () => {
    const res = casillaAEstructura({ casilla: compuesta(7, 100, 2, 25), zona: "Z6", unidad: "m" });
    if (!res.ok) throw new Error(res.motivo);

    expect(structureToTrainingPeaksLaps(res.estructura, "natacion")).toBe(
      ["7x 100m @ Z6 (112-120% CSS)", "2x 25m @ Z6 (112-120% CSS)"].join("\n"),
    );
  });

  it("`7x100 + 2x25` → dos bloques en intervals.icu, que es como se escriben allí", () => {
    const res = casillaAEstructura({ casilla: compuesta(7, 100, 2, 25), zona: "Z6", unidad: "m" });
    if (!res.ok) throw new Error(res.motivo);

    expect(stepsToIcuWorkoutText({ steps: res.estructura.steps, discipline: "natacion" })).toBe(
      ["7x", "- 100 mtr 112-120% Pace", "", "2x", "- 25 mtr 112-120% Pace"].join("\n"),
    );
  });

  /* ------------------------------------------------------------------------ */
  /* La SEGUNDA parte de una sola repetición — 618 casillas del catálogo       */
  /* ------------------------------------------------------------------------ */

  it("`8x100 + 1x50`: el `1x` no se envuelve en repeat, sale el cien pelado", () => {
    const res = casillaAEstructura({ casilla: compuesta(8, 100, 1, 50), zona: "Z6", unidad: "m" });
    if (!res.ok) throw new Error(res.motivo);

    expect(res.estructura.steps).toEqual([
      {
        type: "repeat",
        reps: 8,
        children: [{ type: "interval", distance_m: 100, target: { zone: "Z6" } }],
      },
      { type: "interval", distance_m: 50, target: { zone: "Z6" } },
    ]);
    expect(volumenDe(res.estructura.steps, "m")).toBe(850);
    expect(structureToTrainingPeaksLaps(res.estructura, "natacion")).toBe(
      ["8x 100m @ Z6 (112-120% CSS)", "50m @ Z6 (112-120% CSS)"].join("\n"),
    );
  });

  /* ------------------------------------------------------------------------ */
  /* La PRIMERA parte de una sola repetición — el peor caso medido             */
  /* natación · Z6 · desarrollo_habilidad · N1 (bloque 115, semilla workout 2) */
  /* ------------------------------------------------------------------------ */

  it("`1x150 + 6x100`: se llevaba 150 de 750 m (un quinto del entreno); ahora los 750", () => {
    const cell = compuesta(1, 150, 6, 100);
    expect(cell.volume).toBe(750);

    const res = casillaAEstructura({ casilla: cell, zona: "Z6", unidad: "m" });
    if (!res.ok) throw new Error(res.motivo);

    expect(volumenDe(res.estructura.steps, "m")).toBe(750);
    expect(res.estructura.steps).toEqual([
      { type: "interval", distance_m: 150, target: { zone: "Z6" } },
      {
        type: "repeat",
        reps: 6,
        children: [{ type: "interval", distance_m: 100, target: { zone: "Z6" } }],
      },
    ]);
  });

  it("`3x100 + 14x25`: la segunda parte es la larga en repeticiones y también entra entera", () => {
    const res = casillaAEstructura({ casilla: compuesta(3, 100, 14, 25), zona: "Z6", unidad: "m" });
    if (!res.ok) throw new Error(res.motivo);

    expect(volumenDe(res.estructura.steps, "m")).toBe(650);
    expect(structureToTrainingPeaksLaps(res.estructura, "natacion")).toContain("14x 25m");
  });

  /* ------------------------------------------------------------------------ */
  /* SEGUNDOS y POTENCIA — ciclismo·Z6·mantenimiento·N1 (bloque 165, w. 649)   */
  /* Su semilla: `2x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6/20" r’=5’) en llano`.      */
  /* ------------------------------------------------------------------------ */

  it("`3x30\" + 9x20\"` en bici: duración en los dos tramos, y la potencia en los dos", () => {
    const res = casillaAEstructura({
      casilla: compuesta(3, 30, 9, 20),
      zona: "Z6",
      unidad: "s",
      metrica: "power",
    });
    if (!res.ok) throw new Error(res.motivo);

    expect(volumenDe(res.estructura.steps, "s")).toBe(270);
    // Las DOS partes llevan la métrica: media serie en PZ6 y media en Z6 pelada
    // sería un entreno que él no ha escrito.
    for (const paso of res.estructura.steps) {
      const objetivo = paso.type === "repeat" ? paso.children?.[0]?.target : paso.target;
      expect(objetivo).toEqual({ zone: "Z6", metric: "power" });
    }
    expect(res.estructura.steps.every((s) => s.duration_s === undefined || s.distance_m === undefined)).toBe(
      true,
    );
  });

  it("`3x30\" + 9x20\"` → TrainingPeaks e intervals.icu escriben las dos series", () => {
    const res = casillaAEstructura({
      casilla: compuesta(3, 30, 9, 20),
      zona: "Z6",
      unidad: "s",
      metrica: "power",
    });
    if (!res.ok) throw new Error(res.motivo);

    expect(structureToTrainingPeaksLaps(res.estructura, "ciclismo")).toBe(
      ['3x 30" @ PZ6 (112-120% FTP)', '9x 20" @ PZ6 (112-120% FTP)'].join("\n"),
    );
    expect(stepsToIcuWorkoutText({ steps: res.estructura.steps, discipline: "ciclismo" })).toBe(
      ["3x", "- 30s 112-120%", "", "9x", "- 20s 112-120%"].join("\n"),
    );
  });

  /* ------------------------------------------------------------------------ */
  /* LA GUARDA: nunca de menos, y nunca en silencio                           */
  /* ------------------------------------------------------------------------ */

  it("si lo copiado no suma lo que la casilla enseña, NO convierte y dice las dos cifras", () => {
    // Esta casilla no sale del catálogo: es la avería que se quiere impedir —
    // una casilla que dice 300 m y cuya forma solo son 200. En la base no hay
    // ninguna así (medido: 8.491 casillas, las 8.491 coherentes), y por eso hay
    // que construirla para poder probar que la guarda existe y salta.
    const incoherente: CasillaDeRejilla = {
      reps: 4,
      piece: 50,
      volume: 300,
      volumeDeviation: 0,
    };
    const res = casillaAEstructura({ casilla: incoherente, zona: "Z7", unidad: "m" });

    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.motivo).toContain("200 m");
    expect(res.motivo).toContain("300 m");
    // Y habla de la casilla que él está mirando, no de un identificador interno.
    expect(res.motivo).toContain("4x50Z7");
    expect(res.motivo).not.toMatch(/undefined|NaN|\bstep\b/);
  });

  it("la segunda parte rota no convierte, y el motivo dice DÓNDE está el problema", () => {
    const res = casillaAEstructura({
      casilla: {
        reps: 4,
        piece: 50,
        volume: 200,
        volumeDeviation: 0,
        segunda: { reps: 0, piece: 25 },
      },
      zona: "Z7",
      unidad: "m",
    });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.motivo).toContain("segunda serie");
  });
});

/* ========================================================================== */

describe("avisoDeCasillaSinDescanso", () => {
  it("con reps > 1 avisa con SU cifra y en SU notación (48', no 2880 s)", () => {
    expect(
      avisoDeCasillaSinDescanso({ casilla: casilla(6, 480), zona: "Z4", unidad: "s" }),
    ).toBe("sin descanso: sale como 48' seguidos en Z4");
  });

  it("en metros dice la unidad, que un total suelto la necesita", () => {
    expect(
      avisoDeCasillaSinDescanso({ casilla: casilla(7, 200), zona: "Z4", unidad: "m" }),
    ).toBe("sin descanso: sale como 1400 m seguidos en Z4");
  });

  it("con una sola repetición NO avisa: ahí no falta ningún descanso", () => {
    expect(
      avisoDeCasillaSinDescanso({ casilla: casilla(1, 2880), zona: "Z4", unidad: "s" }),
    ).toBeNull();
  });

  it("nunca dice segundos crudos", () => {
    const aviso = avisoDeCasillaSinDescanso({
      casilla: casilla(4, 720),
      zona: "Z4",
      unidad: "s",
    })!;
    expect(aviso).toContain("48'");
    expect(aviso).not.toContain("2880");
    expect(aviso).not.toMatch(/\bs\b/);
  });

  /* ------------------------------------------------------------------------ */
  /* Compuestas: los trozos se cuentan en LAS DOS partes                      */
  /* ------------------------------------------------------------------------ */

  it("una compuesta avisa con el volumen de las DOS partes (750, no 700)", () => {
    expect(
      avisoDeCasillaSinDescanso({ casilla: compuesta(7, 100, 2, 25), zona: "Z6", unidad: "m" }),
    ).toBe("sin descanso: sale como 750 m seguidos en Z6");
  });

  it("`1x150 + 6x100` SÍ avisa: son siete trozos aunque su `reps` valga 1", () => {
    // Éste es el agujero medido: 831 casillas compuestas del catálogo tenían la
    // primera parte de una sola repetición y se quedaban sin aviso — justo las
    // que más volumen llevan fuera de la primera serie.
    expect(
      avisoDeCasillaSinDescanso({ casilla: compuesta(1, 150, 6, 100), zona: "Z6", unidad: "m" }),
    ).toBe("sin descanso: sale como 750 m seguidos en Z6");
  });

  it("`1x100 + 1x50` también avisa: dos trozos ya son un descanso sin escribir", () => {
    expect(
      avisoDeCasillaSinDescanso({ casilla: compuesta(1, 100, 1, 50), zona: "Z6", unidad: "m" }),
    ).toBe("sin descanso: sale como 150 m seguidos en Z6");
  });

  /* ------------------------------------------------------------------------ */
  /* Y CALLA CUANDO EL DESCANSO SÍ VIAJA                                      */
  /* ------------------------------------------------------------------------ */

  it("CON SALIDA no avisa: el ciclo va dentro de lo que se copia", () => {
    // Seguir diciendo «el descanso lo pones tú en el destino» cuando el descanso
    // va dentro es mentir en la otra dirección — él lo escribiría dos veces.
    expect(
      avisoDeCasillaSinDescanso({
        casilla: { ...casilla(9, 100), salidas: [105], salidasSuyas: [true] },
        zona: "Z6",
        unidad: "m",
      }),
    ).toBeNull();
  });

  it("CON descanso en la unidad del trabajo tampoco avisa", () => {
    expect(
      avisoDeCasillaSinDescanso({
        casilla: { ...casilla(8, 100), descanso: 30 },
        zona: "Z6",
        unidad: "m",
        rasgos: { descansoCompleto: true },
      }),
    ).toBeNull();
  });

  it("pero SIGUE AVISANDO donde de verdad no hay nada — su celda de puerto", () => {
    // Ciclismo·Z4·activar·N10: cinco peldaños sin una sola recuperación escrita.
    // Ahí el aviso es tan cierto hoy como ayer, y por eso no se ha quitado.
    expect(
      avisoDeCasillaSinDescanso({ casilla: casilla(6, 600), zona: "Z4", unidad: "s" }),
    ).toBe("sin descanso: sale como 60' seguidos en Z4");
  });
});

/* ========================================================================== */
/* EL DESCANSO SE COPIA — y con la marca que le toca                          */
/*                                                                            */
/* Esto se llevaba «la FORMA, sin el descanso», y era tolerable mientras la    */
/* casilla tampoco lo enseñara. Dejó de serlo el 2026-08-22, cuando la         */
/* rejilla pasó a escribir SU salida (`C/1'45"`, sacada de sus peldaños) en    */
/* vez de una interpolada: copiar y perderla es borrar un dato suyo.          */
/* ========================================================================== */

/** Su celda de natación·Z6·N10: la salida del 100 es `C/1’45` y la escribe él. */
const SALIDA_100 = 105;
/** Y la del 50, `C/1’`. */
const SALIDA_50 = 60;

/** Los `send_off_s` del árbol, en orden, con los `repeat` sin expandir. */
function salidasDe(steps: readonly Step[]): number[] {
  const out: number[] = [];
  for (const s of steps) {
    if (typeof s.send_off_s === "number") out.push(s.send_off_s);
    if (s.children) out.push(...salidasDe(s.children));
  }
  return out;
}

/** Los `rest` del árbol, en orden, con su cantidad y su unidad. */
function descansosDe(steps: readonly Step[]): Array<{ m?: number; s?: number }> {
  const out: Array<{ m?: number; s?: number }> = [];
  for (const s of steps) {
    if (s.type === "rest") {
      out.push(s.distance_m != null ? { m: s.distance_m } : { s: s.duration_s });
    }
    if (s.children) out.push(...descansosDe(s.children));
  }
  return out;
}

describe("casillaAEstructura · el descanso viaja con la copia", () => {
  it("LA SALIDA SUYA VA A `send_off_s`, no a un `rest` inventado", () => {
    // Un ciclo NO es un descanso: es el reloj de la serie. Convertirlo a `rest`
    // obligaría a restar «lo que sobra tras nadar la repetición» —una cuenta que
    // aquí no se hace— y a escribirlo en una notación que él reserva para otra
    // cosa. El modelo ya tiene el campo, y los dos formateadores lo imprimen.
    const r = casillaAEstructura({
      casilla: { ...casilla(9, 100), salidas: [SALIDA_100], salidasSuyas: [true] },
      zona: "Z6",
      unidad: "m",
    });
    if (!r.ok) throw new Error(r.motivo);
    expect(salidasDe(r.estructura.steps)).toEqual([SALIDA_100]);
    expect(descansosDe(r.estructura.steps)).toEqual([]);
    expect(isValidStructure(r.estructura)).toBe(true);
  });

  it("y LLEGA AL TEXTO que se pega: `c/1'45\"` en las dos vías", () => {
    // El punto entero. Hasta hoy este texto salía sin reloj y el entrenador
    // tenía que volver a escribirlo a mano en el destino — el número que la
    // rejilla se acababa de molestar en sacar de sus peldaños.
    const r = casillaAEstructura({
      casilla: { ...casilla(9, 100), salidas: [SALIDA_100], salidasSuyas: [true] },
      zona: "Z6",
      unidad: "m",
    });
    if (!r.ok) throw new Error(r.motivo);
    expect(structureToTrainingPeaksLaps(r.estructura, "natacion")).toContain("c/1'45\"");
    expect(
      stepsToIcuWorkoutText({ steps: r.estructura.steps, discipline: "natacion" }),
    ).toContain("c/1m45");
  });

  it("UNA SALIDA POR PARTE en la compuesta: la segunda serie no se queda sin reloj", () => {
    const r = casillaAEstructura({
      casilla: {
        ...compuesta(3, 100, 4, 50),
        salidas: [SALIDA_100, SALIDA_50],
        salidasSuyas: [true, true],
      },
      zona: "Z6",
      unidad: "m",
    });
    if (!r.ok) throw new Error(r.motivo);
    expect(salidasDe(r.estructura.steps)).toEqual([SALIDA_100, SALIDA_50]);
  });

  it("ENTERA O NADA: con menos salidas que series se dice, no se copia a medias", () => {
    // Aplicar por índice dejaría la segunda serie sin ciclo y el texto saldría
    // con la mitad del reloj puesto. Es la misma regla que la guarda de volumen
    // un piso más abajo: nunca un dato parcial servido como si fuera el dato.
    const r = casillaAEstructura({
      casilla: { ...compuesta(3, 100, 4, 50), salidas: [SALIDA_100], salidasSuyas: [true] },
      zona: "Z6",
      unidad: "m",
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.motivo).toContain("1 salida para 2 series");
    expect(r.motivo).toContain("sin su ciclo");
  });

  it("el descanso en METROS sale como `rest` en metros, uno por repetición", () => {
    const r = casillaAEstructura({
      casilla: { ...casilla(8, 100), descanso: 30 },
      zona: "Z6",
      unidad: "m",
      rasgos: { descansoCompleto: true },
    });
    if (!r.ok) throw new Error(r.motivo);
    expect(descansosDe(r.estructura.steps)).toEqual([{ m: 30 }]);
    // Y va DENTRO del `repeat`, que es lo que lo hace uno por repetición.
    expect(r.estructura.steps[0]!.type).toBe("repeat");
    expect(r.estructura.steps[0]!.children).toHaveLength(2);
  });

  it("SU `r=15\"` en tiempo vuelve en tiempo, aunque el trabajo vaya en metros", () => {
    // Su `18x50Z4 r=8"` existe: la unidad la elige ÉL al escribir, no la elige
    // la celda. Darle la vuelta a metros es el mismo defecto que convertir su
    // `c/1’` a `r≈45 m`, solo que con otra cara.
    const r = casillaAEstructura({
      casilla: { ...casilla(8, 200), descansoSegundos: 15, descanso: 40 },
      zona: "Z4",
      unidad: "m",
      rasgos: { descansoCompleto: true },
    });
    if (!r.ok) throw new Error(r.motivo);
    expect(descansosDe(r.estructura.steps)).toEqual([{ s: 15 }]);
  });

  it("fuera del agua el descanso va en segundos, como el trabajo", () => {
    const r = casillaAEstructura({
      casilla: { ...casilla(10, 120), descanso: 120 },
      zona: "Z4",
      unidad: "s",
      rasgos: { descansoCompleto: true },
    });
    if (!r.ok) throw new Error(r.motivo);
    expect(descansosDe(r.estructura.steps)).toEqual([{ s: 120 }]);
    expect(structureToTrainingPeaksLaps(r.estructura, "carrera")).toContain("2'");
  });

  it("UN SOLO TROZO no lleva descanso: un `1x48'` es el tramo continuo que dice ser", () => {
    const r = casillaAEstructura({
      casilla: { ...casilla(1, 2880), descanso: 60 },
      zona: "Z4",
      unidad: "s",
      rasgos: { descansoCompleto: true },
    });
    if (!r.ok) throw new Error(r.motivo);
    expect(descansosDe(r.estructura.steps)).toEqual([]);
    expect(r.descanso).toBeNull();
  });

  it("LA GUARDA DE VOLUMEN SIGUE CUADRANDO: el descanso no es trabajo", () => {
    // Que la suma no se mueva al meter la recuperación es la prueba de que se ha
    // añadido descanso y no volumen de más. Si un `rest` contara, esta casilla
    // saldría de 1.040 m y la casilla marca 800.
    const r = casillaAEstructura({
      casilla: { ...casilla(8, 100), descanso: 30 },
      zona: "Z6",
      unidad: "m",
      rasgos: { descansoCompleto: true },
    });
    if (!r.ok) throw new Error(r.motivo);
    expect(volumenDe(r.estructura.steps, "m")).toBe(800);
  });
});

/* ========================================================================== */
/* LA RECUPERACIÓN VA EN SU ZONA — su queja del 2026-08-29                    */
/* ========================================================================== */

/** Las zonas de los `rest` del árbol, en orden. `null` = ese `rest` no trae. */
function zonasDeLosDescansos(steps: readonly Step[]): Array<string | null> {
  const out: Array<string | null> = [];
  for (const s of steps) {
    if (s.type === "rest") out.push(s.target?.zone ?? null);
    if (s.children) out.push(...zonasDeLosDescansos(s.children));
  }
  return out;
}

describe("casillaAEstructura · la recuperación va en Z1, como él la escribe", () => {
  it("el `rest` copiado lleva su zona — el mismo árbol que el parser saca de su notación", () => {
    // Su `10+8+6+4+2’Z3 r=3’Z1` (#2302) se lee como `rest 180 s @ Z1`. Lo que se
    // copia tiene que ser ese árbol y no un hueco mudo, o el reloj del atleta
    // recibe un descanso sin intensidad donde él prescribió zona uno.
    const r = casillaAEstructura({
      casilla: { ...casilla(5, 300), descanso: 180 },
      zona: "Z3",
      unidad: "s",
      rasgos: { descansoCompleto: true },
    });
    if (!r.ok) throw new Error(r.motivo);
    expect(zonasDeLosDescansos(r.estructura.steps)).toEqual(["Z1"]);
    expect(descansosDe(r.estructura.steps)).toEqual([{ s: 180 }]);
    expect(isValidStructure(r.estructura)).toBe(true);
  });

  it("y el valor cae en SU rejilla: un resto despejado de 4'53\" se copia como 5'", () => {
    const r = casillaAEstructura({
      casilla: { ...casilla(5, 300), descanso: 293 },
      zona: "Z3",
      unidad: "s",
      rasgos: { descansoCompleto: true },
    });
    if (!r.ok) throw new Error(r.motivo);
    expect(descansosDe(r.estructura.steps)).toEqual([{ s: 300 }]);
    expect(r.descanso?.notacion).toBe("r=5'Z1");
  });

  it("con el trabajo YA en Z1 el `rest` sale sin zona: no distingue nada", () => {
    const r = casillaAEstructura({
      casilla: { ...casilla(4, 600), descanso: 120 },
      zona: "Z1",
      unidad: "s",
      rasgos: { descansoCompleto: true },
    });
    if (!r.ok) throw new Error(r.motivo);
    expect(zonasDeLosDescansos(r.estructura.steps)).toEqual([null]);
  });

  it("la recuperación ENTRE BLOQUES también lleva su zona (su `R=200Z1`)", () => {
    const r = casillaAEstructura({
      casilla: { ...casilla(12, 60), descanso: 120, bloques: 3, entreBloques: 180 },
      zona: "Z7",
      unidad: "s",
      rasgos: { descansoCompleto: true },
    });
    if (!r.ok) throw new Error(r.motivo);
    expect(zonasDeLosDescansos(r.estructura.steps)).toEqual(["Z1", "Z1"]);
    expect(r.descanso?.notacion).toBe("r=2'Z1 R=3'Z1");
  });

  it("EL CICLO NO ES UN DESCANSO: la salida sigue sin zona ni redondeo nuevo", () => {
    const r = casillaAEstructura({
      casilla: { ...casilla(9, 100), salidas: [SALIDA_100], salidasSuyas: [true] },
      zona: "Z6",
      unidad: "m",
    });
    if (!r.ok) throw new Error(r.motivo);
    expect(zonasDeLosDescansos(r.estructura.steps)).toEqual([]);
    expect(r.descanso?.notacion).toBe("C/1'45\"");
  });
});

describe("casillaAEstructura · LAS MARCAS, que son el dato", () => {
  it("`C/` cuando la salida es SUYA — y `suyo` lo dice", () => {
    const r = casillaAEstructura({
      casilla: { ...casilla(9, 100), salidas: [SALIDA_100], salidasSuyas: [true] },
      zona: "Z6",
      unidad: "m",
    });
    if (!r.ok) throw new Error(r.motivo);
    expect(r.descanso).toEqual({ notacion: "C/1'45\"", marca: "C/", suyo: true });
  });

  it("`C/≈` cuando se dedujo del ritmo del NIVEL: no se le atribuye", () => {
    const r = casillaAEstructura({
      casilla: { ...casilla(12, 75), salidas: [85], salidasSuyas: [false] },
      zona: "Z6",
      unidad: "m",
    });
    if (!r.ok) throw new Error(r.motivo);
    expect(r.descanso?.marca).toBe("C/≈");
    expect(r.descanso?.suyo).toBe(false);
    expect(r.descanso?.notacion).toContain("≈");
  });

  it("UNA SUYA Y OTRA DEDUCIDA: el conjunto vale lo que su parte más floja", () => {
    // `C/1'45" + C/≈1'25"`. Decir «este descanso es tuyo» de un par donde la
    // mitad la dedujimos nosotros es la media verdad que el `≈` existe para
    // impedir. Y las dos partes se escriben, que fundirlas borraría la marca.
    const r = casillaAEstructura({
      casilla: {
        ...compuesta(3, 100, 4, 75),
        salidas: [SALIDA_100, 85],
        salidasSuyas: [true, false],
      },
      zona: "Z6",
      unidad: "m",
    });
    if (!r.ok) throw new Error(r.motivo);
    expect(r.descanso?.marca).toBe("C/≈");
    expect(r.descanso?.suyo).toBe(false);
    expect(r.descanso?.notacion).toBe("C/1'45\" + C/≈1'25\"");
  });

  it("`r=` lo escribió él · `r≈` se dedujo · `r≥` es un mínimo", () => {
    const base = { ...casilla(8, 100), descanso: 30 };
    const con = (rasgos: { descansoCompleto: boolean; descansoDerivado?: boolean }) => {
      const r = casillaAEstructura({ casilla: base, zona: "Z6", unidad: "m", rasgos });
      if (!r.ok) throw new Error(r.motivo);
      return r.descanso!;
    };
    expect(con({ descansoCompleto: true })).toEqual({
      // Con la zona pegada y sin ` m`, que es como él lo escribe (`r=100Z1`) y
      // lo único que vuelve a entrar por el parser. Ver `notacionDeDescanso`.
      notacion: "r=30Z1",
      marca: "r=",
      suyo: true,
    });
    expect(con({ descansoCompleto: true, descansoDerivado: true }).marca).toBe("r≈");
    expect(con({ descansoCompleto: false }).marca).toBe("r≥");
    // Y solo `r=` se declara suyo: las otras dos son cuentas nuestras.
    expect(con({ descansoCompleto: true, descansoDerivado: true }).suyo).toBe(false);
    expect(con({ descansoCompleto: false }).suyo).toBe(false);
  });

  it("SIN RASGOS se marca lo más flojo (`r≥`), nunca lo más fuerte", () => {
    // En la duda no se atribuye. Marcar `r=` sin saber si la cuenta está entera
    // sería firmar con su nombre un número que a lo mejor no es suyo.
    const r = casillaAEstructura({
      casilla: { ...casilla(8, 100), descanso: 30 },
      zona: "Z6",
      unidad: "m",
    });
    if (!r.ok) throw new Error(r.motivo);
    expect(r.descanso?.marca).toBe("r≥");
    expect(r.descanso?.suyo).toBe(false);
  });

  it("sin descanso ninguno, `descanso` es `null` — que NO es lo mismo que `r≥`", () => {
    // `null` significa «esta casilla no lo tiene»; `r≥` significa «lo tiene y es
    // un mínimo». Confundirlos sería servir una ausencia como un dato o al revés.
    const r = casillaAEstructura({ casilla: casilla(6, 480), zona: "Z4", unidad: "s" });
    if (!r.ok) throw new Error(r.motivo);
    expect(r.descanso).toBeNull();
  });
});

/* ========================================================================== */

describe("metricaDeLaEstructura", () => {
  it("encuentra la métrica dentro de un repeat (que es donde vive de verdad)", () => {
    expect(
      metricaDeLaEstructura({
        version: 1,
        steps: [
          {
            type: "repeat",
            reps: 6,
            children: [
              { type: "interval", duration_s: 480, target: { zone: "Z4", metric: "power" } },
            ],
          },
        ],
      }),
    ).toBe("power");
  });

  it("devuelve la PRIMERA del árbol, en preorden", () => {
    expect(
      metricaDeLaEstructura({
        version: 1,
        steps: [
          { type: "interval", duration_s: 600, target: { zone: "Z1", metric: "hr" } },
          {
            type: "repeat",
            reps: 6,
            children: [
              { type: "interval", duration_s: 480, target: { zone: "Z4", metric: "power" } },
            ],
          },
        ],
      }),
    ).toBe("hr");
  });

  it("mira también los extremos de una rampa, que no tiene target propio", () => {
    expect(
      metricaDeLaEstructura({
        version: 1,
        steps: [
          {
            type: "ramp",
            ramp_from: { zone: "Z5", metric: "power" },
            ramp_to: { zone: "Z6", metric: "power" },
          },
        ],
      }),
    ).toBe("power");
  });

  it("sin métrica escrita devuelve undefined — no adivina por la disciplina", () => {
    expect(
      metricaDeLaEstructura({
        version: 1,
        steps: [{ type: "interval", duration_s: 480, target: { zone: "Z4" } }],
      }),
    ).toBeUndefined();
  });

  it("un jsonb que no es una estructura válida devuelve undefined, sin reventar", () => {
    expect(metricaDeLaEstructura(null)).toBeUndefined();
    expect(metricaDeLaEstructura({ pasos: [] })).toBeUndefined();
    expect(metricaDeLaEstructura("6x8' PZ4")).toBeUndefined();
  });
});
