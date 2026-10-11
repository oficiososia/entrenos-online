/**
 * codigos.ts — Guardas de los dos códigos de dominio que viajan como `string`
 * desde la base: la disciplina (`natacion` · `ciclismo` · `carrera`) y la zona
 * (`Z1`…`Z8`).
 *
 * Fuente única: antes había ~19 copias de `isDisciplineCode`, ~19 de
 * `isZoneCode`, 9 de `esDisciplina` y 6 de `asZoneCode`, con cuerpos
 * distintos (`===` encadenados, `Set.has`, `includes`, regex) pero la misma
 * semántica. Puro y sin dependencias: lo importan servidor y cliente.
 *
 * `gimnasio` NO es disciplina aquí a propósito: estas guardas deciden si hay
 * badge, zona y ritmo de las tres disciplinas de resistencia.
 */

const DISCIPLINE_CODES = ["natacion", "ciclismo", "carrera"] as const;
export type DisciplineCode = (typeof DISCIPLINE_CODES)[number];

const ZONE_CODES = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"] as const;
export type ZoneCode = (typeof ZONE_CODES)[number];

const DISCIPLINAS: ReadonlySet<string> = new Set(DISCIPLINE_CODES);
const ZONAS: ReadonlySet<string> = new Set(ZONE_CODES);

/** ¿Es una de las tres disciplinas de resistencia? */
export function isDisciplineCode(code: string | null | undefined): code is DisciplineCode {
  return code != null && DISCIPLINAS.has(code);
}

/** La disciplina si lo es; `null` si no (vacío, nulo, `gimnasio`, basura). */
export function asDisciplineCode(code: string | null | undefined): DisciplineCode | null {
  return isDisciplineCode(code) ? code : null;
}

/** ¿Es una zona `Z1`…`Z8`? */
export function isZoneCode(code: string | null | undefined): code is ZoneCode {
  return code != null && ZONAS.has(code);
}

/** La zona si lo es; `null` si no. */
export function asZoneCode(code: string | null | undefined): ZoneCode | null {
  return isZoneCode(code) ? code : null;
}
