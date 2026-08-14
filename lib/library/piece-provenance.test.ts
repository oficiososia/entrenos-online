import { describe, it, expect } from "vitest";

import { readPieceProvenance } from "@/lib/library/piece-provenance";

/**
 * Las tres notas de abajo son LITERALES de producción (leídas de
 * `workout_sessions.notes` el 2026-08-14, proyecto nlxoxzvtykvjuzbwkubs),
 * recortadas solo en longitud. Si la siembra cambia de marcador, estos tests
 * caen — que es exactamente lo que deben hacer.
 */
const NOTA_RECOMPUESTA =
  "[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 3 series, 1800 m, la última de activación. Literal suyo, sin normalizar ni generar. Escrito 2 veces (2024-12-27, 2025-01-07). Temporadas: 2425.";

const NOTA_COMPUESTA =
  '[compuesto-de-sus-series-20260812] COMPUESTO — él NO escribió este calentamiento. Es una combinación de 2 series REALES suyas, copiadas literales (texto y metros) de sus calentamientos recompuestos: ni una se ha estirado, acortado ni reescrito. Serie 1: «4x50/10" 25X-25Z1» (200 m…).';

const NOTA_SUELTA =
  "Escrito 5 veces en la temporada 2025-26. Literal del entrenador, sin normalizar.";

describe("readPieceProvenance", () => {
  it("distingue lo COMPUESTO de lo suyo entero — la distinción que pidió ver", () => {
    const compuesta = readPieceProvenance(NOTA_COMPUESTA);
    const suya = readPieceProvenance(NOTA_RECOMPUESTA);

    expect(compuesta.kind).toBe("compuesto");
    expect(compuesta.synthesized).toBe(true);
    expect(suya.kind).toBe("historico");
    expect(suya.synthesized).toBe(false);
  });

  it("no confunde 'recompuesto' con 'compuesto' (uno contiene al otro como subcadena)", () => {
    // `[recompuesto-historico-…]` contiene "compuesto". Un `includes` ingenuo
    // lo clasificaría como sintético y le pondría al entrenador "él NO escribió
    // esto" encima de 46 calentamientos que sí escribió.
    expect(readPieceProvenance(NOTA_RECOMPUESTA).kind).toBe("historico");
  });

  it("saca el marcador del texto para poder enseñar la nota tal cual", () => {
    const p = readPieceProvenance(NOTA_RECOMPUESTA);
    expect(p.marker).toBe("recompuesto-historico-20260812");
    expect(p.detail?.startsWith("Calentamiento REAL")).toBe(true);
    expect(p.detail).not.toContain("[");
  });

  it("lee 'Escrito N veces' de la prosa", () => {
    expect(readPieceProvenance(NOTA_SUELTA).timesWritten).toBe(5);
    expect(readPieceProvenance(NOTA_SUELTA).kind).toBe("escrito");
    expect(readPieceProvenance(NOTA_RECOMPUESTA).timesWritten).toBe(2);
  });

  it("cae en historical_uses cuando la nota no lo dice", () => {
    expect(readPieceProvenance("Nota libre.", 4).timesWritten).toBe(4);
    // Las 5 compuestas tienen historical_uses NULL A PROPÓSITO: él nunca
    // escribió el conjunto. Ese NULL no se rellena con un 0 inventado.
    expect(readPieceProvenance(NOTA_COMPUESTA, null).timesWritten).toBe(null);
  });

  it("una COPIA no se hace pasar por el original, aunque arrastre su nota", () => {
    // Lo que planta `duplicatePiece`: marcador de copia + la prosa del original
    // (ya sin el marcador de este). Sin la rama de copia, el "Literal suyo /
    // Escrito 2 veces" heredado la clasificaría como pieza suya original.
    const copia = readPieceProvenance(
      `[copia-de-1299a8db-20260814] Copia de «Calentamiento natacion · 1750 m en 4 series».\n\nProcedencia del original: Calentamiento REAL del entrenador, recompuesto entero desde su histórico. Literal suyo, sin normalizar. Escrito 2 veces.`,
    );
    expect(copia.kind).toBe("copia");
    expect(copia.synthesized).toBe(false);
    // Y no hereda el recuento: él no escribió la copia 2 veces.
    expect(copia.timesWritten).toBe(null);
  });

  it("una pieza sin rastro es 'creada en la app', no 'suya'", () => {
    for (const notes of [null, undefined, "", "   ", "Notas del coach."]) {
      expect(readPieceProvenance(notes).kind).toBe("app");
      expect(readPieceProvenance(notes).synthesized).toBe(false);
    }
  });

  it("una pieza sin notas no revienta y no deja detalle vacío", () => {
    const p = readPieceProvenance(null);
    expect(p.detail).toBe(null);
    expect(p.marker).toBe(null);
    expect(p.label.length).toBeGreaterThan(0);
  });
});
