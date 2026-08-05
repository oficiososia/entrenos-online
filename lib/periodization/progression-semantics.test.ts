/**
 * Tests de `parseProgressionSemantics`.
 *
 * La regla que se verifica una y otra vez aquí es UNA: **ante la duda, null**.
 * Un `null` lo traduce el motor a "haz lo de siempre" (la rampa por dureza),
 * que es el comportamiento que el atleta ya recibía. Cualquier otra cosa —
 * asumir una dirección, dar por buena una versión desconocida, tomar por
 * bendecido lo que no lo está— cambiaría el entreno de alguien basándose en un
 * dato que nadie escribió.
 */

import { describe, it, expect } from "vitest";
import { parseProgressionSemantics } from "./progression-semantics";

/** El payload REAL del block 124 (nado Z6 · habilidad · N10), la celda ejemplar. */
const BLOCK_124 = {
  v: 1,
  direccion: "rotacion",
  volumen_zona: "constante",
  esqueleto: "~1.800 m Z6 en 2–3 bloques con R=100–200 Z1",
  perilla: "cada peldaño una forma distinta de gastar los 1.800",
  linealidad: { dureza: -0.324, volumen: -0.174, medidos: 10, calculada_en: "2026-08-05" },
  confianza: "alta",
  origen: "agente",
  flags: ["mecanica_contradice", "za_falsos_parser", "deriva_pieza_larga"],
  nota: null,
};

describe("parseProgressionSemantics — el camino feliz", () => {
  it("lee el payload real de una celda de rotación entero", () => {
    const s = parseProgressionSemantics(BLOCK_124);
    expect(s).not.toBeNull();
    expect(s!.direccion).toBe("rotacion");
    expect(s!.volumenZona).toBe("constante");
    expect(s!.confianza).toBe("alta");
    expect(s!.origen).toBe("agente");
    expect(s!.linealidad).toEqual({ dureza: -0.324, volumen: -0.174, medidos: 10 });
    expect(s!.flags).toEqual(["mecanica_contradice", "za_falsos_parser", "deriva_pieza_larga"]);
    expect(s!.esqueleto).toContain("1.800 m Z6");
    expect(s!.nota).toBeNull();
  });

  it("lee una celda `hacia_continuo · creciente` (el combo de las 63 de carrera)", () => {
    const s = parseProgressionSemantics({
      ...BLOCK_124,
      direccion: "hacia_continuo",
      volumen_zona: "creciente",
    });
    expect(s!.direccion).toBe("hacia_continuo");
    expect(s!.volumenZona).toBe("creciente");
  });

  it("acepta la linealidad servida como STRING (numeric de PostgREST)", () => {
    // Mismo motivo por el que `AssignmentOwnershipFields.planned_tss` acepta
    // los dos tipos: un `numeric` de Postgres puede llegar como texto.
    const s = parseProgressionSemantics({
      ...BLOCK_124,
      linealidad: { dureza: "0.818", volumen: null, medidos: "10" },
    });
    expect(s!.linealidad).toEqual({ dureza: 0.818, volumen: null, medidos: 10 });
  });

  it("la prosa y la señal son OPCIONALES: sin ellas la semántica sigue siendo válida", () => {
    // El motor decide con los DOS EJES, no con el texto. Una celda a la que el
    // coach le borró la perilla en el popover no puede dejar de ser una rotación.
    const s = parseProgressionSemantics({
      v: 1,
      direccion: "rotacion",
      volumen_zona: "constante",
      confianza: "alta",
      origen: "coach",
    });
    expect(s).not.toBeNull();
    expect(s!.direccion).toBe("rotacion");
    expect(s!.esqueleto).toBeNull();
    expect(s!.perilla).toBeNull();
    expect(s!.linealidad).toBeNull();
    expect(s!.flags).toEqual([]);
    expect(s!.origen).toBe("coach");
  });
});

describe("parseProgressionSemantics — ante la duda, null", () => {
  it("null / undefined (los 140 bloques sin el campo)", () => {
    expect(parseProgressionSemantics(null)).toBeNull();
    expect(parseProgressionSemantics(undefined)).toBeNull();
  });

  it("cualquier cosa que no sea un objeto plano", () => {
    for (const raw of ["rotacion", 1, true, [], [BLOCK_124]]) {
      expect(parseProgressionSemantics(raw)).toBeNull();
    }
  });

  it("una VERSIÓN que este motor no sabe leer", () => {
    // Si alguien sube a v2 es porque el significado de algún campo cambió.
    // Interpretarlo a medias sería exactamente el error que el parser evita.
    expect(parseProgressionSemantics({ ...BLOCK_124, v: 2 })).toBeNull();
    expect(parseProgressionSemantics({ ...BLOCK_124, v: undefined })).toBeNull();
    expect(parseProgressionSemantics({ ...BLOCK_124, v: "uno" })).toBeNull();
  });

  it("una DIRECCIÓN fuera del enum, o ausente", () => {
    expect(parseProgressionSemantics({ ...BLOCK_124, direccion: "ciclica" })).toBeNull();
    expect(parseProgressionSemantics({ ...BLOCK_124, direccion: null })).toBeNull();
    expect(parseProgressionSemantics({ ...BLOCK_124, direccion: "" })).toBeNull();
  });

  it("un VOLUMEN fuera del enum — incluido el `sobre_fijo` que el coach descartó", () => {
    // Q1 del piloto: el coach respondió (2026-08-04) que NO se crea el tercer
    // valor; esa columna está sin cerrar. Si apareciera en BD, es un dato que
    // este motor no sabe interpretar y debe ignorar, no adivinar.
    expect(parseProgressionSemantics({ ...BLOCK_124, volumen_zona: "sobre_fijo" })).toBeNull();
    expect(parseProgressionSemantics({ ...BLOCK_124, volumen_zona: undefined })).toBeNull();
  });
});

describe("parseProgressionSemantics — los defaults son los CONSERVADORES", () => {
  it("sin confianza declarada se asume la MÁS BAJA (el motor no se apartará de su ruta)", () => {
    const s = parseProgressionSemantics({ ...BLOCK_124, confianza: undefined });
    expect(s!.confianza).toBe("baja");
  });

  it("una confianza fuera del enum también cae a `baja`", () => {
    expect(parseProgressionSemantics({ ...BLOCK_124, confianza: "altísima" })!.confianza).toBe("baja");
  });

  it("sin origen declarado se asume `agente`: nunca se toma por canon del coach por descuido", () => {
    expect(parseProgressionSemantics({ ...BLOCK_124, origen: undefined })!.origen).toBe("agente");
    expect(parseProgressionSemantics({ ...BLOCK_124, origen: "chatgpt" })!.origen).toBe("agente");
  });

  it("los flags basura se filtran, no invalidan la celda", () => {
    const s = parseProgressionSemantics({
      ...BLOCK_124,
      flags: ["sobre_fijo", "", "   ", 7, null, "sin_cerrar"],
    });
    expect(s!.flags).toEqual(["sobre_fijo", "sin_cerrar"]);
  });

  it("un `flags` que no es array degrada a lista vacía", () => {
    expect(parseProgressionSemantics({ ...BLOCK_124, flags: "sobre_fijo" })!.flags).toEqual([]);
  });
});
