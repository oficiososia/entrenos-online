/**
 * Serialización CSV (RFC 4180) — pura, compartida por los exports.
 *
 * La usan el CSV de TrainingPeaks (`lib/export/trainingpeaks.ts`) y el índice
 * del zip de plan (`lib/export/plan-layout.ts`). Vive aparte para que ninguno
 * de los dos tenga que reimplementar el escapado, que es la parte con riesgo
 * real (descripciones multilínea con comas y comillas dentro).
 */

/**
 * Escapa un campo CSV según RFC 4180: si contiene coma, comilla doble, salto
 * de línea o retorno de carro, se envuelve en comillas dobles y las comillas
 * internas se duplican.
 */
export function escapeCsvField(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Neutraliza una celda que una hoja de cálculo ejecutaría como fórmula
 * (empieza por `=`, `+`, `-`, `@`, tabulador o retorno de carro): le antepone
 * un apóstrofo. Es la defensa de OWASP contra la «CSV injection». Opcional
 * (`contraFormulas`): el CSV de TrainingPeaks lo lee TP, no Excel, y ahí un
 * apóstrofo de más sí cambiaría el dato.
 */
export function sinFormula(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

/**
 * Serializa cabecera + filas a CSV RFC 4180. Usa CRLF entre registros
 * (recomendado por el RFC); los campos multilínea quedan entrecomillados y
 * conservan sus saltos de línea internos.
 */
export function toCsv(
  header: ReadonlyArray<string>,
  rows: ReadonlyArray<ReadonlyArray<string>>,
  opciones: { contraFormulas?: boolean } = {},
): string {
  const celda = opciones.contraFormulas ? (v: string) => escapeCsvField(sinFormula(v)) : escapeCsvField;
  const lines: string[] = [header.join(",")];
  for (const row of rows) {
    lines.push(row.map(celda).join(","));
  }
  return lines.join("\r\n");
}
