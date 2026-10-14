/**
 * frases.ts — Las frases con las que la ficha del atleta dice DE DÓNDE le
 * vienen sus carreras (nada oculto). Puras. Las usa
 * `app/(app)/athletes/[id]/page.tsx`.
 */

function n(k: number, uno: string, varios: string): string {
  return `${k} ${k === 1 ? uno : varios}`;
}

/**
 * «En grupo Adarraga: hereda 5 carreras del grupo + la suya» /
 * «En grupo Adarraga: hereda 4 carreras del grupo (no va a 1) + sus 2».
 */
export function fraseDeCarreras(e: { grupo: string; heredadas: number; propias: number; noVa?: number }): string {
  const quien = `En grupo ${e.grupo}`;
  const bajas = e.noVa && e.noVa > 0 ? ` (no va a ${e.noVa})` : "";
  if (e.heredadas === 0 && bajas) return `${quien}: no va a ninguna del grupo${bajas}; cuentan ${e.propias === 1 ? "su carrera" : `sus ${e.propias}`}`;
  if (e.heredadas === 0) return `${quien}: el grupo no tiene carreras; cuentan ${e.propias === 1 ? "su carrera" : `sus ${e.propias}`}`;
  const propias = e.propias === 0 ? "" : ` + ${e.propias === 1 ? "la suya" : `sus ${e.propias}`}`;
  return `${quien}: hereda ${n(e.heredadas, "carrera", "carreras")} del grupo${bajas}${propias}`;
}
