import { describe, expect, it } from "vitest";

import {
  unificarEntreno,
  type MedirNotacion,
  type PiezaDelEntreno,
} from "@/lib/publish/entreno-unificado";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";

/* -------------------------------------------------------------------------- */
/* Material REAL del catálogo del entrenador (no inventado)                   */
/* -------------------------------------------------------------------------- */

/** Su celda de nado Z8 (`workouts` #257, fixture del catálogo). Ojo al ’ U+2019. */
const CELDA_Z8 = "2x(2x(50/1’45 + 25 Z8/1’)) + 400 remadas/técnica/nado Z1";
/** Su pieza de calentamiento de nado (`session_segments.custom_description`). */
const CALENTAMIENTO_NADO = '800/20" AL PA Z1';
/** Su vuelta a la calma de nado. */
const VUELTA_NADO = '4x100/15" Z1';
/** Su celda de bici del bloque 21, con el contexto pegado a la serie. */
const CELDA_BICI = "6x8’ PZ4, subiendo puerto";

/** Un `medir` de mentira, para no meter el parser (~2.900 líneas) en el test. */
function medirFalso(mapa: Record<string, Step[]>): MedirNotacion {
  return (notacion) => mapa[notacion] ?? null;
}

const UN_PASO: Step[] = [{ type: "interval", duration_s: 480, target: { zone: "Z4" } }];
const DOS_PASOS: Step[] = [
  { type: "interval", distance_m: 800, target: { zone: "Z1" } },
  { type: "rest", duration_s: 20 },
];

function estructura(steps: Step[]): WorkoutStructure {
  return { version: 1, steps };
}

/* -------------------------------------------------------------------------- */

describe("unificarEntreno — la descripción es SU notación, tal cual", () => {
  it("con UNA sola pieza la descripción es la notación IDÉNTICA, byte a byte", () => {
    const { descripcion } = unificarEntreno({
      piezas: [{ parte: "main", notacion: CELDA_Z8 }],
    });
    // No `toContain`: se exige igualdad exacta. Un rótulo, un salto de línea o
    // una comilla cambiada aquí ya sería «un carácter distinto».
    expect(descripcion).toBe(CELDA_Z8);
  });

  it("no re-escribe la notación cuando además la mide: la gráfica no toca el texto", () => {
    const { descripcion, pasos } = unificarEntreno({
      piezas: [{ parte: "main", notacion: CELDA_BICI }],
      medir: medirFalso({ [CELDA_BICI]: UN_PASO }),
    });
    expect(descripcion).toBe(CELDA_BICI);
    expect(pasos).toHaveLength(1);
  });

  it("con las TRES partes, cada notación sigue apareciendo entera y sin tocar", () => {
    const { descripcion } = unificarEntreno({
      piezas: [
        { parte: "main", notacion: CELDA_Z8 },
        { parte: "warmup", notacion: CALENTAMIENTO_NADO },
        { parte: "cooldown", notacion: VUELTA_NADO },
      ],
    });
    for (const suyo of [CALENTAMIENTO_NADO, CELDA_Z8, VUELTA_NADO]) {
      expect(descripcion).toContain(suyo);
    }
  });

  it("el ORDEN es calentamiento → principal → vuelta, lo diga como lo diga el llamante", () => {
    const { descripcion, aportaciones } = unificarEntreno({
      piezas: [
        { parte: "cooldown", notacion: VUELTA_NADO },
        { parte: "main", notacion: CELDA_Z8 },
        { parte: "warmup", notacion: CALENTAMIENTO_NADO },
      ],
    });
    expect(aportaciones.map((a) => a.parte)).toEqual(["warmup", "main", "cooldown"]);
    expect(descripcion.indexOf(CALENTAMIENTO_NADO)).toBeLessThan(descripcion.indexOf(CELDA_Z8));
    expect(descripcion.indexOf(CELDA_Z8)).toBeLessThan(descripcion.indexOf(VUELTA_NADO));
  });

  it("con varias partes rotula cada una para que se sepa dónde acaba el calentamiento", () => {
    const { descripcion } = unificarEntreno({
      piezas: [
        { parte: "warmup", notacion: CALENTAMIENTO_NADO },
        { parte: "main", notacion: CELDA_Z8 },
      ],
    });
    expect(descripcion).toBe(`Calentamiento:\n${CALENTAMIENTO_NADO}\n\nPrincipal:\n${CELDA_Z8}`);
  });
});

describe("unificarEntreno — los pasos de las tres partes van a un solo array", () => {
  it("concatena en orden: los del calentamiento primero y los de la vuelta al final", () => {
    const { pasos } = unificarEntreno({
      piezas: [
        { parte: "main", notacion: CELDA_BICI, structure: estructura(UN_PASO) },
        { parte: "warmup", notacion: CALENTAMIENTO_NADO, structure: estructura(DOS_PASOS) },
      ],
    });
    // 2 del calentamiento + 1 del principal, y el primero es el del calentamiento:
    // es lo que hace que el fichero abra con `<Warmup>` y no con la serie.
    expect(pasos).toHaveLength(3);
    expect(pasos[0]).toEqual(DOS_PASOS[0]);
    expect(pasos[2]).toEqual(UN_PASO[0]);
  });

  it("la ESTRUCTURA guardada manda sobre medir la notación", () => {
    // En esta casa re-parsear por encima de un árbol sembrado a mano es un
    // defecto conocido: si hay estructura, no se vuelve a medir el texto.
    const { pasos, aportaciones } = unificarEntreno({
      piezas: [{ parte: "main", notacion: CELDA_BICI, structure: estructura(UN_PASO) }],
      medir: medirFalso({ [CELDA_BICI]: DOS_PASOS }),
    });
    expect(pasos).toEqual(UN_PASO);
    expect(aportaciones[0]!.origen).toBe("estructura");
  });

  it("sin estructura guardada mide la notación: es el ÚNICO modo de que sus calentamientos dibujen", () => {
    // Sus 231 segmentos de pieza son los 231 texto suelto: sin medirlo, el
    // calentamiento que él asoció no aporta un solo paso al fichero.
    const { pasos, aportaciones } = unificarEntreno({
      piezas: [{ parte: "warmup", notacion: CALENTAMIENTO_NADO }],
      medir: medirFalso({ [CALENTAMIENTO_NADO]: DOS_PASOS }),
    });
    expect(pasos).toEqual(DOS_PASOS);
    expect(aportaciones[0]!.origen).toBe("notacion");
  });

  it("si el parser no sabe medirla, la notación sigue viajando ENTERA y sin pasos", () => {
    // Uno de sus 54 casos que el parser no mide: no se pierde una letra.
    const suyo = "1000 variando entre pies y tecnica nado Z1.";
    const { descripcion, pasos, aportaciones } = unificarEntreno({
      piezas: [{ parte: "main", notacion: suyo }],
      medir: medirFalso({}),
    });
    expect(descripcion).toBe(suyo);
    expect(pasos).toEqual([]);
    expect(aportaciones[0]!.origen).toBe("ninguna");
  });

  it("SIN `medir` se queda corto a propósito, nunca de más (predicción del cliente)", () => {
    // El navegador no lleva el parser. Prometer una gráfica que luego no llega
    // es peor que quedarse corto.
    const { pasos, descripcion } = unificarEntreno({
      piezas: [{ parte: "warmup", notacion: CALENTAMIENTO_NADO }],
    });
    expect(pasos).toEqual([]);
    expect(descripcion).toBe(CALENTAMIENTO_NADO);
  });
});

describe("unificarEntreno — lo que no hay no se inventa", () => {
  it("una pieza sin notación NI pasos no deja rótulo ni hueco", () => {
    const piezas: PiezaDelEntreno[] = [
      { parte: "warmup", notacion: "   " },
      { parte: "main", notacion: CELDA_Z8 },
      { parte: "cooldown", notacion: null },
    ];
    const { descripcion, aportaciones } = unificarEntreno({ piezas });
    expect(aportaciones).toHaveLength(1);
    expect(descripcion).toBe(CELDA_Z8);
  });

  it("sin ninguna pieza con contenido devuelve vacío, no una cadena con rótulos", () => {
    const { descripcion, pasos, aportaciones } = unificarEntreno({
      piezas: [{ parte: "main", notacion: null }],
    });
    expect(descripcion).toBe("");
    expect(pasos).toEqual([]);
    expect(aportaciones).toEqual([]);
  });

  it("una estructura guardada inválida no rompe: cae a medir la notación", () => {
    const { pasos, aportaciones } = unificarEntreno({
      piezas: [{ parte: "main", notacion: CELDA_BICI, structure: { version: 1, steps: [] } }],
      medir: medirFalso({ [CELDA_BICI]: UN_PASO }),
    });
    expect(pasos).toEqual(UN_PASO);
    expect(aportaciones[0]!.origen).toBe("notacion");
  });
});

describe("unificarEntreno — varias series de la misma parte", () => {
  it("las agrupa bajo UN solo rótulo, no repite «Calentamiento:» por cada serie", () => {
    // Su pieza de calentamiento de nado tiene DOS series (`session_segments`).
    // Con un rótulo por serie parecían dos calentamientos distintos.
    const primera = '8x100/10" AL M/ESP/BR pies ondulatorios/CR';
    const segunda = "2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1";
    const { descripcion } = unificarEntreno({
      piezas: [
        { parte: "warmup", notacion: primera },
        { parte: "warmup", notacion: segunda },
        { parte: "main", notacion: CELDA_Z8 },
      ],
    });
    expect(descripcion).toBe(
      `Calentamiento:\n${primera}\n${segunda}\n\nPrincipal:\n${CELDA_Z8}`,
    );
    expect(descripcion.match(/Calentamiento:/g)).toHaveLength(1);
  });
});
