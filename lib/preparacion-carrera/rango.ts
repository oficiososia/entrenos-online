/**
 * ORIGINAL; `entrenos-atleta/lib/preparacion-carrera/rango.ts` es su ESPEJO
 * idéntico (`npm run espejo:check` del atleta).
 *
 * UN RANGO TAL COMO SE LEE, en un sitio: «12:30–12:45», «5:11–5:26 /km»,
 * «30–60 g/h». Si los dos extremos salen IGUALES ya escritos (después de
 * redondear: 12:45 y 12:45, «4,0» y «4»), uno solo: «llegada 12:45», nunca
 * «12:45–12:45» (QA 29-nov). Sin el segundo extremo, el primero.
 *
 * Lo usan los formatos del informe (`informe.ts`: `fmtRango`,
 * `fmtRangoDeRitmo`, el tiempo final), las horas del día D (`dia-d.ts`), el
 * horario de la logística (`logistica.ts`), los pasos del ritmo
 * (`estrategia-de-ritmo.ts`, `fmtReloj`) y los pintores del informe en las
 * dos apps. Puro, sin dependencias (para que `dia-d.ts` no tenga que importar
 * `informe.ts`, que ya lo importa a él).
 */

/** «a–b»; «a» si `b` falta o se escribe igual. `unidad`, detrás y separada por un espacio. */
export function fmtEntre(desde: string, hasta: string | null | undefined, unidad?: string): string {
  const a = desde.trim();
  const b = hasta?.trim() ?? "";
  const rango = b === "" || a === b ? a : `${a}–${b}`;
  return unidad ? `${rango} ${unidad}` : rango;
}

/** Una hora de reloj: «1:05:30» o «45:10». */
export function fmtReloj(segundos: number): string {
  const s = Math.round(segundos);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(ss).padStart(2, "0")}` : `${m}:${String(ss).padStart(2, "0")}`;
}
