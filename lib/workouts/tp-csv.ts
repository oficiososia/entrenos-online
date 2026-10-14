/**
 * EL LECTOR DE CSV DE TRAININGPEAKS — el ÚNICO. Trocea el texto de un CSV en
 * filas de celdas (RFC 4180: comillas, comas y saltos de línea dentro de
 * comillas, comillas dobladas), tolerando CRLF y un BOM al principio.
 *
 * Lo llaman `lib/workouts/import-trainingpeaks.ts` (el pegado de la
 * biblioteca: lista blanca de seis columnas) y `lib/importacion-tp/filas.ts`
 * (el `workouts.csv` de «Export Data», las 45 columnas). Tener dos lectores
 * era el riesgo: dos sitios donde una comilla mal cerrada se lee distinto.
 *
 * Puro: sin red, sin BD, sin React. Corre en Node y en el navegador.
 *
 * Lo que va entre comillas se conserva TAL CUAL —también un CRLF dentro—:
 * la descripción de un entreno es su texto y no se toca. Fuera de comillas,
 * el `\r` de un final de línea CRLF se descarta.
 *
 * ## El separador
 *
 * Por defecto separa por COMA y por TABULADOR: el pegado de la biblioteca
 * recibe CSV de «Export Data» y también lo que sale de copiar celdas de una
 * hoja (tabulador). El `workouts.csv` real solo usa coma, y ahí un tabulador
 * suelto dentro de un campo sin comillas no es un separador: quien lee ese
 * fichero pasa `{ separadores: "," }`.
 */

export interface OpcionesCsv {
  /** Caracteres que separan celdas fuera de comillas. Por defecto `",\t"`. */
  separadores?: string;
}

/** Parser CSV mínimo con comillas y saltos de línea dentro de campo. */
export function parseCsv(text: string, opciones: OpcionesCsv = {}): string[][] {
  const separadores = opciones.separadores ?? ",\t";
  // Excel y algunos exports empiezan por U+FEFF; si se quedara dentro, la
  // primera cabecera sería «﻿Title» y no casaría con nada.
  const t = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (quoted) {
      if (ch === '"') {
        if (t[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
      continue;
    }
    if (ch === '"') {
      quoted = true;
    } else if (separadores.includes(ch)) {
      row.push(field);
      field = "";
    } else if (ch === "\r") {
      // ignorar: el salto real lo marca \n
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}
