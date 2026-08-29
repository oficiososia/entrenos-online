import { describe, it, expect } from "vitest";

import { buildCellMatrixSkeleton, notacionDeDescanso, type RasgosDeFila } from "@/lib/workouts/cell-matrix";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import {
  CORTE_DE_PIEZA_S,
  HORQUILLA_DE_DESCANSO_S,
  N_MINIMO_DE_HORQUILLA,
  REPERTORIO_DE_DESCANSO_M,
  HORQUILLA_ENTRE_BLOQUES_M,
  acotadoDeDescanso,
  corteDePieza,
  delRepertorio,
  horquillaDeDescanso,
  repertorioDeDescansoM,
} from "@/lib/workouts/repertorio-de-descanso";

describe("delRepertorio — se ELIGE de la lista, nunca fuera", () => {
  it("devuelve el más cercano y jamás un valor de fuera", () => {
    for (const v of [1, 38, 56, 63, 110, 176, 300, 400, 600, 1000]) {
      expect(REPERTORIO_DE_DESCANSO_M).toContain(delRepertorio(v, REPERTORIO_DE_DESCANSO_M));
    }
    expect(delRepertorio(38, REPERTORIO_DE_DESCANSO_M)).toBe(50);
    expect(delRepertorio(63, REPERTORIO_DE_DESCANSO_M)).toBe(50);
    expect(delRepertorio(110, REPERTORIO_DE_DESCANSO_M)).toBe(100);
    expect(delRepertorio(400, REPERTORIO_DE_DESCANSO_M)).toBe(200);
  });

  it("un valor que YA es suyo se queda igual", () => {
    for (const v of REPERTORIO_DE_DESCANSO_M) expect(delRepertorio(v, REPERTORIO_DE_DESCANSO_M)).toBe(v);
  });

  it("el empate exacto sube, como `Math.round`", () => {
    expect(delRepertorio(75, REPERTORIO_DE_DESCANSO_M)).toBe(100);
    expect(delRepertorio(150, REPERTORIO_DE_DESCANSO_M)).toBe(200);
  });

  it("sin lista no hay de dónde elegir: devuelve el valor tal cual", () => {
    expect(delRepertorio(137, [])).toBe(137);
  });
});

describe("la horquilla es SUYA, y sus huecos son dato", () => {
  it("ciclismo·Z5 NO se acota: sólo tiene 2 marcas suyas", () => {
    expect(HORQUILLA_DE_DESCANSO_S["ciclismo|Z5"]).toBeUndefined();
    expect(horquillaDeDescanso("ciclismo", "Z5")).toBeNull();
  });

  it("toda horquilla de la tabla se sostiene en al menos `N_MINIMO_DE_HORQUILLA` marcas", () => {
    for (const [k, h] of Object.entries(HORQUILLA_DE_DESCANSO_S)) {
      expect(h.n, k).toBeGreaterThanOrEqual(N_MINIMO_DE_HORQUILLA);
      expect(h.suelo, k).toBeGreaterThan(0);
      expect(h.techo, k).toBeGreaterThanOrEqual(h.suelo);
    }
  });

  it("la natación no tiene horquilla en segundos: su descanso va en metros", () => {
    expect(horquillaDeDescanso("natacion", "Z6")).toBeNull();
    expect(repertorioDeDescansoM("natacion")).toEqual(REPERTORIO_DE_DESCANSO_M);
    expect(repertorioDeDescansoM("carrera")).toBeNull();
    expect(repertorioDeDescansoM("ciclismo")).toBeNull();
  });

  it("una zona sin entrada no se acota, y no se acota a cero", () => {
    const a = acotadoDeDescanso("carrera", "Z2", "s");
    expect(a.enSegundos(4711)).toBe(4711);
    expect(a.enLaUnidadDelTrabajo(3)).toBe(3);
  });
});

describe("carrera y bici — se acota arriba y abajo, y la proporción manda dentro", () => {
  it("el caso suyo: su `r=14’` de carrera·Z3 baja a su techo de 4’", () => {
    const a = acotadoDeDescanso("carrera", "Z3", "s");
    expect(a.enLaUnidadDelTrabajo(840)).toBe(240); // 14’ → 4’, su máximo en Z3
    expect(a.enLaUnidadDelTrabajo(60)).toBe(120); //   1’ → 2’, su mínimo en Z3
  });

  it("en ciclismo·Z7 el `5’` que él nunca escribe baja a su `3’`", () => {
    expect(acotadoDeDescanso("ciclismo", "Z7", "s").enSegundos(300)).toBe(180);
  });

  it("un valor DE DENTRO no se toca: la densidad de la fila sigue mandando", () => {
    const a = acotadoDeDescanso("carrera", "Z4", "s");
    for (const v of [30, 60, 90, 120, 180, 240, 300]) expect(a.enSegundos(v)).toBe(v);
  });

  it("los extremos son SUYOS, así que acotar no puede borrarle un número", () => {
    // Su `5’` de carrera·Z4 (26 veces) y su `8’` de carrera·Z8 sobreviven.
    expect(acotadoDeDescanso("carrera", "Z4", "s").enSegundos(300)).toBe(300);
    expect(acotadoDeDescanso("carrera", "Z8", "s").enSegundos(480)).toBe(480);
    expect(acotadoDeDescanso("carrera", "Z6", "s").enSegundos(15)).toBe(15);
  });

  it("la horquilla en segundos NO toca los metros de una celda de carrera", () => {
    // `8x500Z4 r=1’`: el trabajo va en metros y `descanso` son METROS. Ahí no
    // hay repertorio medido y no se inventa uno.
    const a = acotadoDeDescanso("carrera", "Z4", "m");
    expect(a.enLaUnidadDelTrabajo(137)).toBe(137);
    expect(a.enMetros(137)).toBe(137);
    // pero la recuperación que él escribió en TIEMPO sí se acota
    expect(a.enSegundos(900)).toBe(300);
  });
});

describe("natación — se ELIGE de su lista, y las dos marcas son dos listas", () => {
  it("los números que hoy salen y no se pueden nadar caen en su lista", () => {
    const a = acotadoDeDescanso("natacion", "Z6", "m");
    expect(a.enLaUnidadDelTrabajo(38)).toBe(50);
    expect(a.enLaUnidadDelTrabajo(56)).toBe(50);
    expect(a.enLaUnidadDelTrabajo(63)).toBe(50);
    expect(a.enLaUnidadDelTrabajo(110)).toBe(100);
    expect(a.enLaUnidadDelTrabajo(300)).toBe(200);
    expect(a.enLaUnidadDelTrabajo(400)).toBe(200);
  });

  it("la `R=` entre bloques se ACOTA, no se elige: aplanarla borra peldaños", () => {
    const z6 = acotadoDeDescanso("natacion", "Z6", "m");
    expect(z6.entreBloques(400)).toBe(300);
    expect(z6.entreBloques(600)).toBe(300);
    expect(z6.entreBloques(50)).toBe(100);
    // SUS DOS PELDAÑOS de `3x(5x100Z6 + 1x50Z6)` se separan por 225 contra 191.
    // Elegir de una lista los mandaba los dos al 200 y los convertía en uno.
    expect(z6.entreBloques(225)).toBe(225);
    expect(z6.entreBloques(191)).toBe(191);
  });

  it("y NO le borra sus 400/500/600 de natación·Z8, que son de esa zona", () => {
    const z8 = acotadoDeDescanso("natacion", "Z8", "m");
    for (const v of [400, 500, 600]) expect(z8.entreBloques(v)).toBe(v);
    // el techo de Z6 son 300: un rango único se los habría llevado por delante
    expect(acotadoDeDescanso("natacion", "Z6", "m").entreBloques(600)).toBe(300);
  });

  it("cada zona de nado tiene la suya, y todas se sostienen en marcas suyas", () => {
    for (const [k, h] of Object.entries(HORQUILLA_ENTRE_BLOQUES_M)) {
      expect(h.n, k).toBeGreaterThanOrEqual(N_MINIMO_DE_HORQUILLA);
      expect(h.techo, k).toBeGreaterThanOrEqual(h.suelo);
    }
    expect(HORQUILLA_ENTRE_BLOQUES_M["natacion|Z8"]).toEqual({ suelo: 400, techo: 600, n: 20 });
  });
});

describe("la `R=` entre bloques fuera del agua — se acota donde hay corpus", () => {
  it("ciclismo·Z7: sus 30 marcas son todas de 2’, así que 9’ baja a 2’", () => {
    expect(acotadoDeDescanso("ciclismo", "Z7", "s").entreBloques(540)).toBe(120);
  });

  it("la `R=` en metros NO se acota con la horquilla en segundos, ni al revés", () => {
    // natación·Z6 en metros: [100, 300]. Si se leyera la tabla de segundos, un
    // `R=250` de una celda de nado saldría machacado por un techo de 5’.
    expect(acotadoDeDescanso("natacion", "Z6", "m").entreBloques(250)).toBe(250);
    expect(acotadoDeDescanso("carrera", "Z6", "m").entreBloques(250)).toBe(250);
  });

  it("carrera·Z6: dentro de su 1’–5’ no se toca; fuera, a su extremo", () => {
    const a = acotadoDeDescanso("carrera", "Z6", "s");
    for (const v of [60, 120, 180, 240, 300]) expect(a.entreBloques(v)).toBe(v);
    expect(a.entreBloques(840)).toBe(300);
    expect(a.entreBloques(30)).toBe(60);
  });

  it("carrera·Z3 NO se acota: cero marcas suyas entre bloques, y el hueco es dato", () => {
    // Es la celda que él abrió: su `2x(...)r=2’Z1` sale como `R=14’Z1` y sigue
    // saliendo. Rellenar el hueco con la horquilla de otra zona sería inventar.
    expect(acotadoDeDescanso("carrera", "Z3", "s").entreBloques(840)).toBe(840);
  });

  it("el repertorio de nado NO se aplica a carrera ni a bici", () => {
    expect(acotadoDeDescanso("carrera", "Z6", "m").enMetros(38)).toBe(38);
    expect(acotadoDeDescanso("ciclismo", "Z6", "m").enMetros(38)).toBe(38);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
   DE PUNTA A PUNTA: la rejilla escribe, y lo escrito vuelve a entrar
   ══════════════════════════════════════════════════════════════════════════ */

describe("el CORTE DE PIEZA: la Z7 de carrera son dos horquillas, no una", () => {
  it("sólo carrera·Z7 tiene corte — en bici no se puede trazar y en nado no hay qué partir", () => {
    expect(Object.keys(CORTE_DE_PIEZA_S)).toEqual(["carrera|Z7"]);
    expect(corteDePieza("ciclismo", "Z7")).toBeNull();
    expect(corteDePieza("natacion", "Z7")).toBeNull();
    expect(corteDePieza("carrera", "Z6")).toBeNull();
  });

  it("el corte está en 60 s y cae en el hueco de su distribución (60–75 s)", () => {
    const c = corteDePieza("carrera", "Z7")!;
    expect(c.piezaS).toBe(60);
    expect(c.hueco[0]).toBeLessThanOrEqual(c.piezaS);
    expect(c.hueco[1]).toBeGreaterThan(c.piezaS);
  });

  it("los dos lados se sostienen en población suya, y el largo NO baja del corto", () => {
    for (const [k, c] of Object.entries(CORTE_DE_PIEZA_S)) {
      for (const lado of [c.corta, c.larga]) {
        expect(lado.n, k).toBeGreaterThanOrEqual(N_MINIMO_DE_HORQUILLA);
        expect(lado.techo, k).toBeGreaterThanOrEqual(lado.suelo);
      }
      // El corte existe porque el descanso SUBE al pasar de pieza corta a larga.
      // Si algún día se recalibra y esto deja de cumplirse, no es un corte.
      expect(c.larga.suelo, k).toBeGreaterThanOrEqual(c.corta.suelo);
    }
  });

  it("una pieza de 1’20 no se acota igual que una de 20\": el suelo sube de 1’30 a 3’", () => {
    const corta = horquillaDeDescanso("carrera", "Z7", 20)!;
    const larga = horquillaDeDescanso("carrera", "Z7", 80)!;
    expect(corta.suelo).toBe(90);
    expect(larga.suelo).toBe(180);
    // El corte mismo cae en el lado CORTO: sus `1’` van con `2’`.
    expect(horquillaDeDescanso("carrera", "Z7", 60)!.suelo).toBe(90);
    expect(horquillaDeDescanso("carrera", "Z7", 61)!.suelo).toBe(180);
  });

  it("sin pieza sigue valiendo la horquilla de la zona entera — nada cambia donde no se sabe", () => {
    expect(horquillaDeDescanso("carrera", "Z7")).toEqual(HORQUILLA_DE_DESCANSO_S["carrera|Z7"]);
    expect(horquillaDeDescanso("carrera", "Z7", null)).toEqual(
      HORQUILLA_DE_DESCANSO_S["carrera|Z7"],
    );
  });

  it("una zona SIN corte ignora la pieza: bici·Z7 acota igual con 40\" que con 2’", () => {
    const a = acotadoDeDescanso("ciclismo", "Z7", "s");
    expect(a.enSegundos(300, 40)).toBe(180);
    expect(a.enSegundos(300, 120)).toBe(180);
    expect(a.enSegundos(30, 40)).toBe(60);
  });

  it("el acotado aplica el corte: un descanso de 1’ sube a 3’ sólo si la pieza pasa del corte", () => {
    const a = acotadoDeDescanso("carrera", "Z7", "s");
    expect(a.enSegundos(60, 30)).toBe(90); // pieza corta → su suelo es 1’30
    expect(a.enSegundos(60, 90)).toBe(180); // pieza larga → su suelo es 3’
    expect(a.enSegundos(150, 90)).toBe(180); // 2’30 en pieza larga → 3’
    expect(a.enSegundos(210, 30)).toBe(210); // dentro de la horquilla: no se toca
    expect(a.enSegundos(600, 90)).toBe(240); // el techo es el mismo a los dos lados
  });

  it("en una celda escrita en METROS el corte no se aplica: ahí la pieza no está en segundos", () => {
    // Su carrera·Z7 en metros (`5x200Z7 r=2’`) tiene la pieza en metros. Un 200
    // interpretado como «200 segundos» cruzaría el corte por accidente.
    const enMetros = acotadoDeDescanso("carrera", "Z7", "m");
    expect(enMetros.enSegundos(60, 200)).toBe(60);
    expect(enMetros.enSegundos(60, 20)).toBe(60);
  });
});

const fila = (r: Partial<RasgosDeFila>): RasgosDeFila => ({
  continuidad: 1 / 4,
  descansoRelativo: 2,
  descansoCompleto: true,
  descansoDerivado: false,
  descansoComo: "trabajo",
  reparto: "uniforme",
  bloques: 1,
  ...r,
});

describe("la rejilla, de punta a punta", () => {
  it("carrera·Z3: sin acotar escribe `r=14’Z1`; con su horquilla, `r=4’Z1`", () => {
    const params = {
      volumes: [1800],
      quantum: 30,
      minPiece: 120,
      maxPiece: 600,
      filas: [fila({ continuidad: 1 / 6, descansoRelativo: 2.33 })],
    };
    const sin = buildCellMatrixSkeleton(params);
    const con = buildCellMatrixSkeleton({
      ...params,
      acotarDescanso: acotadoDeDescanso("carrera", "Z3", "s"),
    });
    const celda = (e: typeof sin) => e.rows[0]?.cells[0] ?? null;
    const a = celda(sin);
    const b = celda(con);
    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    expect(a!.descanso).toBeGreaterThan(240);
    expect(b!.descanso).toBe(240);
    // El apóstrofo que escribe la rejilla es el ASCII de `notacionDeDosis`, no
    // el suyo (U+2019). Aquí se comprueba lo que sale de verdad.
    expect(notacionDeDescanso(b!, con.rows[0]!.rasgos, "s", "Z3")).toBe("r=4'Z1");
  });

  it("carrera·Z7: la MISMA fila escribe `r=1’30` con pieza de 30\" y `r=3’` con pieza de 1’30", () => {
    // Misma densidad de fila (descansoRelativo bajo) y mismo acotado: lo único
    // que cambia es el tamaño de la pieza, y con eso cambia la horquilla.
    const acotarDescanso = acotadoDeDescanso("carrera", "Z7", "s");
    const casilla = (volumen: number, continuidad: number) =>
      buildCellMatrixSkeleton({
        volumes: [volumen],
        quantum: 5,
        minPiece: 15,
        maxPiece: 120,
        filas: [fila({ continuidad, descansoRelativo: 0.5 })],
        acotarDescanso,
      }).rows[0]?.cells[0] ?? null;

    const corta = casilla(240, 1 / 8); // 8x30"
    const larga = casilla(360, 1 / 4); // 4x1’30
    expect(corta).not.toBeNull();
    expect(larga).not.toBeNull();
    expect(corta!.volume * corta!.continuity).toBeLessThanOrEqual(60);
    expect(larga!.volume * larga!.continuity).toBeGreaterThan(60);
    expect(corta!.descanso).toBe(90); // su suelo por debajo del corte
    expect(larga!.descanso).toBe(180); // su suelo por encima
  });

  it("natación·Z6: el descanso sale de su lista y la `R=` cae en su rango", () => {
    const esqueleto = buildCellMatrixSkeleton({
      volumes: [1200],
      quantum: 25,
      minPiece: 50,
      maxPiece: 400,
      filas: [fila({ continuidad: 1 / 8, descansoRelativo: 0.75, bloques: 3, entreBloquesRelativo: 3 })],
      acotarDescanso: acotadoDeDescanso("natacion", "Z6", "m"),
    });
    const cell = esqueleto.rows[0]?.cells[0];
    expect(cell).toBeTruthy();
    expect(REPERTORIO_DE_DESCANSO_M).toContain(cell!.descanso);
    const h = HORQUILLA_ENTRE_BLOQUES_M["natacion|Z6"]!;
    expect(cell!.entreBloques).toBeGreaterThanOrEqual(h.suelo);
    expect(cell!.entreBloques).toBeLessThanOrEqual(h.techo);
  });

  it("IDA Y VUELTA: lo que escribe con la zona puesta vuelve a entrar por el parser", () => {
    const casos: Array<[string, "natacion" | "carrera" | "ciclismo"]> = [
      ["8x200Z6 r=100Z1", "natacion"],
      ["8x200Z6 r=50Z1", "natacion"],
      ["3x(4x100Z6 r=200Z1) R=300Z1", "natacion"],
      ["3x(4x100Z6 r=100Z1) R=150Z1", "natacion"],
      ["5x5’Z3 r=4’Z1", "carrera"],
      ["10x1’Z6 r=15\"Z1", "carrera"],
      ["6x3’Z7 r=3’Z1", "ciclismo"],
    ];
    for (const [texto, disciplina] of casos) {
      const r = parseWorkoutDescription(texto, disciplina);
      expect(r.ok, texto).toBe(true);
      expect(r.unparsedRemainder ?? "", texto).toBe("");
    }
  });
});
