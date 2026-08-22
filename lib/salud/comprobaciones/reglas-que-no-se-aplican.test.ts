/**
 * EL CORTE QUE SEPARA «SE ENSEÑA» DE «SE USA».
 *
 * Esta comprobación es la única del motor que juzga CÓDIGO, y por eso es la
 * única que puede acusar en falso. Un aviso que acusa en falso deja de mirarse,
 * y entonces el motor entero vale cero — así que el corte se fija aquí, con los
 * casos reales del repo, y no se mueve sin actualizar este fichero.
 *
 * Los dos falsos positivos de abajo son REALES: la primera versión del
 * detector marcó `LAST_LOW_RUNG` y `PATH_B_RUNG_TARGET_HARDNESS`, y las dos sí
 * se usan. Están aquí para que no vuelvan.
 *
 * Módulo puro.
 */
import ts from "typescript";
import { describe, expect, it } from "vitest";

import { clasificarUso, reglasDeFichero } from "./reglas-que-no-se-aplican";

function sf(codigo: string): ts.SourceFile {
  return ts.createSourceFile("prueba.ts", codigo, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
}

/** Clasifica TODAS las apariciones de `nombre` que no sean su declaración. */
function usos(codigo: string, nombre: string): string[] {
  const fuente = sf(codigo);
  const out: string[] = [];
  const visitar = (n: ts.Node): void => {
    if (ts.isIdentifier(n) && n.text === nombre) {
      const p = n.parent;
      const declara =
        (ts.isVariableDeclaration(p) && p.name === n) ||
        ts.isImportSpecifier(p) ||
        (ts.isPropertyAssignment(p) && p.name === n);
      if (!declara) out.push(clasificarUso(n));
    }
    ts.forEachChild(n, visitar);
  };
  ts.forEachChild(fuente, visitar);
  return out;
}

describe("qué cuenta como enseñar una regla", () => {
  it("interpolarla en un aviso es enseñarla", () => {
    // El caso literal: el 80% de 1RM sale en el texto del aviso de gimnasio.
    expect(
      usos("const m = `no bajes del ${INTENSIDAD_MINIMA_PCT_1RM}% de 1RM`;", "INTENSIDAD_MINIMA_PCT_1RM"),
    ).toEqual(["ensena"]);
  });

  it("pegarla a un literal de texto también", () => {
    expect(usos('const m = "mínimo " + MINIMO + "%";', "MINIMO")).toEqual(["ensena"]);
  });

  it("hacerle cuentas y meterla igualmente en el texto sigue siendo enseñarla", () => {
    expect(usos("const m = `${MINIMO * 100} por ciento`;", "MINIMO")).toEqual(["ensena"]);
  });
});

describe("qué cuenta como usarla de verdad", () => {
  it("compararla es usarla", () => {
    expect(usos("if (carga < INTENSIDAD_MINIMA_PCT_1RM) avisar();", "INTENSIDAD_MINIMA_PCT_1RM")).toEqual([
      "usa",
    ]);
  });

  it("pasarla como argumento es usarla — el falso positivo de LAST_LOW_RUNG", () => {
    // `measured.slice(0, LAST_LOW_RUNG)` no es un texto: es el corte de verdad.
    expect(usos("const bajos = medidos.slice(0, LAST_LOW_RUNG);", "LAST_LOW_RUNG")).toEqual(["usa"]);
  });

  it("darla como valor de una propiedad es usarla — el falso positivo de PATH_B", () => {
    expect(
      usos("const cfg = { durezaObjetivo: PATH_B_RUNG_TARGET_HARDNESS };", "PATH_B_RUNG_TARGET_HARDNESS"),
    ).toEqual(["usa"]);
  });

  it("multiplicarla fuera de un texto es usarla", () => {
    expect(usos("const tope = base * FACTOR;", "FACTOR")).toEqual(["usa"]);
  });

  it("devolverla es usarla", () => {
    expect(usos("function f() { return TOPE; }", "TOPE")).toEqual(["usa"]);
  });

  it("un mismo nombre puede enseñarse Y usarse: entonces no se marca", () => {
    const r = usos(
      "if (x < TOPE) { console.log(`el tope es ${TOPE}`); }",
      "TOPE",
    );
    expect(r).toContain("usa");
    expect(r).toContain("ensena");
  });
});

describe("qué se considera un parámetro de doctrina", () => {
  it("un export const en mayúsculas con un número, sí", () => {
    const r = reglasDeFichero(sf("export const INTENSIDAD_MINIMA_PCT_1RM = 80;"), "lib/x.ts");
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ nombre: "INTENSIDAD_MINIMA_PCT_1RM", valor: "80", linea: 1 });
  });

  it("un número negativo, también", () => {
    expect(reglasDeFichero(sf("export const DESVIO = -3;"), "lib/x.ts")).toHaveLength(1);
  });

  it("una etiqueta de texto, NO — no es una regla", () => {
    expect(reglasDeFichero(sf('export const ETIQUETA_HUECO = "sin rellenar";'), "lib/x.ts")).toHaveLength(0);
  });

  it("sin exportar, NO — no es doctrina compartida", () => {
    expect(reglasDeFichero(sf("const TOPE = 8;"), "lib/x.ts")).toHaveLength(0);
  });

  it("en minúsculas, NO — no sigue la convención de parámetro", () => {
    expect(reglasDeFichero(sf("export const tope = 8;"), "lib/x.ts")).toHaveLength(0);
  });

  it("un objeto de pesos, NO — se mira el número suelto, no la tabla", () => {
    expect(
      reglasDeFichero(sf("export const PESOS = { density: 0.3, continuity: 0.7 };"), "lib/x.ts"),
    ).toHaveLength(0);
  });
});
