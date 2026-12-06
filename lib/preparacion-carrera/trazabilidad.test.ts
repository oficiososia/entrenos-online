import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { IDS_DE_REGLA, PARAMETROS_POR_DEFECTO, type Parametro } from "./reglas";

/**
 * TRAZABILIDAD DE LAS CIFRAS (auditoría legal 29-nov,
 * docs/legal/preparar-carrera/AUDITORIA-2026-11.md §4): cada número del
 * informe sale de un parámetro de `reglas.ts` con su regla, su grado y su
 * `fuente`; esta prueba comprueba que esa fuente ES un estudio de la
 * bibliografía de los briefs (§11 «Referencias», con su DOI o PMID) o que el
 * parámetro dice que no lo es (`propuesta`, `extrapolado` o grado
 * `muy_baja`/`ausente`: el entrenador lo ve en la revisión).
 *
 * NO crea un segundo registro de fuentes: la bibliografía vive en los briefs
 * (un concepto, un sitio) y la regla, en `reglas.ts`. Si mañana se añaden las
 * reglas de otro autor (AUDITORIA §4.3), entran por el mismo sitio y esta
 * prueba las mira igual.
 *
 * Es un TRINQUETE: lo que hoy no se resuelve está en `SIN_RESOLVER_HOY`; uno
 * nuevo hace fallar la prueba; uno arreglado, también (para borrarlo de la lista).
 */

const BRIEFS = [
  "docs/investigacion/preparar-carrera-evidencia.md",
  "docs/investigacion/hidratacion-y-calor-evidencia.md",
  // La regla CA (el calentamiento, pc-reglas-1.2) cita su propio brief.
  "docs/metodologias/calentamiento-precarrera.md",
  // R1/R2 (lo tolerado + un escalón) y R8 (la sesión larga), pc-reglas-1.5: su brief corto.
  "docs/investigacion/entrenar-el-intestino-y-tirada-larga.md",
];

/** Las entradas numeradas de la sección «## 11. Referencias» de cada brief, cada una en una línea. */
function referencias(): string[] {
  const fuera: string[] = [];
  for (const f of BRIEFS) {
    const texto = readFileSync(path.join(process.cwd(), f), "utf8");
    const desde = texto.indexOf("## 11. Referencias");
    expect(desde, `${f} sin «## 11. Referencias»`).toBeGreaterThan(-1);
    const resto = texto.slice(desde + 1);
    const hasta = resto.search(/\n## /);
    const seccion = hasta === -1 ? resto : resto.slice(0, hasta);
    let actual = "";
    for (const linea of seccion.split("\n")) {
      if (/^\d+\.\s/.test(linea)) {
        if (actual) fuera.push(actual);
        actual = linea;
      } else if (actual && /^\s+\S/.test(linea)) {
        actual += ` ${linea.trim()}`;
      } else if (actual) {
        fuera.push(actual);
        actual = "";
      }
    }
    if (actual) fuera.push(actual);
  }
  return fuera;
}

/** Siglas de organismo → cómo aparecen en la referencia. */
const ALIAS: Record<string, RegExp> = {
  ACSM: /ACSM|American College of Sports Medicine/,
  DGE: /\(DGE\)|German Nutrition Society/,
  IOC: /\bIOC\b|International Olympic Committee/,
  // «COI», las siglas en español del IOC (TM.cafeina_desde_fraccion, 6-dic).
  COI: /\bIOC\b|International Olympic Committee/,
  ISSN: /\bISSN\b|International Society of Sports Nutrition/i,
  EFSA: /\bEFSA\b/,
};

/** Las citas «Apellido AAAA» de una `fuente` (también «Mantzios 2022 y Ely 2007»). */
const citasDe = (fuente: string): Array<{ autor: string; anio: string }> =>
  [...fuente.matchAll(/([A-ZÁÉÍÓÚÑ][A-Za-zÁÉÍÓÚáéíóúñü-]+)\s+(\d{4})\b/g)].map((m) => ({ autor: m[1]!, anio: m[2]! }));

function resuelve(cita: { autor: string; anio: string }, refs: readonly string[]): boolean {
  const autor = ALIAS[cita.autor] ?? new RegExp(`\\b${cita.autor}\\b`);
  return refs.some((r) => autor.test(r) && new RegExp(`\\(${cita.anio}[a-z]?\\)|\\b${cita.anio}\\b`).test(r) && /DOI|PMID|doi\.org|https?:\/\//.test(r));
}

const PARAMETROS = Object.entries(PARAMETROS_POR_DEFECTO).flatMap(([regla, bloque]) =>
  Object.entries(bloque as Record<string, Parametro<unknown>>).map(([clave, p]) => ({ id: `${regla}.${clave}`, regla, p })),
);

/**
 * Lo que hoy NO se resuelve (cita sin estudio en la bibliografía, o sin cita
 * y sin decir que es propuesta). Cada uno es una tarea de la AUDITORIA §4.2.
 */
const SIN_RESOLVER_HOY: readonly string[] = [
  // «brief §9 R1»: cita el brief, no un estudio; grado «baja» sin `propuesta`.
  "R1.techo_sin_intestino_gh",
];

describe("trazabilidad de los parámetros de las reglas", () => {
  const refs = referencias();

  it("los briefs tienen su bibliografía (con DOI o PMID)", () => {
    expect(refs.length).toBeGreaterThan(50);
  });

  it("cada bloque de parámetros es una regla con código (o la duración, que traza R1/R7)", () => {
    const sinCodigo = Object.keys(PARAMETROS_POR_DEFECTO).filter((r) => !(IDS_DE_REGLA as readonly string[]).includes(r));
    // `duracion` no tiene código propio: sus cifras salen con la traza de R1 (duración del informe) y R7.
    expect(sinCodigo).toEqual(["duracion"]);
  });

  it("cada parámetro cita un estudio de la bibliografía o se declara propuesta / sin evidencia", () => {
    const fallan = PARAMETROS.filter(({ p }) => {
      const citas = citasDe(p.fuente);
      const conEstudio = citas.length > 0 && citas.every((c) => resuelve(c, refs));
      const declarado = p.propuesta === true || p.extrapolado === true || p.grado === "muy_baja" || p.grado === "ausente";
      return !conEstudio && !declarado;
    }).map((x) => x.id);
    expect(fallan.sort()).toEqual([...SIN_RESOLVER_HOY].sort());
  });

  it("ninguna cita «Apellido AAAA» apunta a un estudio que no esté en la bibliografía", () => {
    const huerfanas = PARAMETROS.flatMap(({ id, p }) =>
      citasDe(p.fuente)
        .filter((c) => !resuelve(c, refs))
        .map((c) => `${id}: ${c.autor} ${c.anio}`),
    );
    expect(huerfanas).toEqual([]);
  });
});
