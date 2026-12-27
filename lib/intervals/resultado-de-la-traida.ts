/**
 * QUÉ PASÓ al importar las actividades de un atleta de intervals.icu, en seis
 * palabras. Es lo que dice el cron (`app/api/cron/intervals/route.ts`), lo que
 * se apunta en la base (`apuntar-resultado.ts`; el CHECK de la migración
 * 20261228100000 tiene las mismas) y de donde sale el aviso al entrenador
 * (`estado-de-la-traida.ts`). Puro.
 */

import type { IcuErrorReason } from "@/lib/intervals/http";

export type ResultadoConExito =
  /** Han entrado actividades que no estaban. */
  | "importadas"
  /** Se ha preguntado y no hay nada que no tuviéramos. */
  | "nada_nuevo";

export type ResultadoSinExito =
  /** El atleta no ha conectado su cuenta: no se le puede pedir nada. */
  | "sin_permiso"
  /** intervals.icu contesta 401 o 403: el permiso ya no vale. */
  | "permiso_rechazado"
  /** intervals.icu no contesta, limita o devuelve otro error. */
  | "error_proveedor"
  /** Ha fallado lo nuestro (la base). */
  | "error_nexo";

export type ResultadoDeTraida = ResultadoConExito | ResultadoSinExito;

export const RESULTADOS_DE_TRAIDA: readonly ResultadoDeTraida[] = [
  "importadas",
  "nada_nuevo",
  "sin_permiso",
  "permiso_rechazado",
  "error_proveedor",
  "error_nexo",
];

export function esResultadoDeTraida(v: unknown): v is ResultadoDeTraida {
  return typeof v === "string" && (RESULTADOS_DE_TRAIDA as readonly string[]).includes(v);
}

export function resultadoDelFalloDeIcu(razon: IcuErrorReason): ResultadoSinExito {
  return razon === "unauthorized" || razon === "forbidden" ? "permiso_rechazado" : "error_proveedor";
}

export interface ResumenDeLaPasada {
  /** `fallida`: había a quién traer y no se ha podido con nadie. */
  estado: "bien" | "con_problemas" | "fallida";
  atletas: number;
  /** Actividades que no estaban, en total. */
  nuevas: number;
  porResultado: Partial<Record<ResultadoDeTraida, number>>;
}

export function resumenDeLaPasada(
  atletas: ReadonlyArray<{ ok: boolean; resultado: ResultadoDeTraida; nuevas?: number }>,
): ResumenDeLaPasada {
  const porResultado: Partial<Record<ResultadoDeTraida, number>> = {};
  for (const a of atletas) porResultado[a.resultado] = (porResultado[a.resultado] ?? 0) + 1;
  const bien = atletas.filter((a) => a.ok).length;
  return {
    estado: bien === atletas.length ? "bien" : bien === 0 ? "fallida" : "con_problemas",
    atletas: atletas.length,
    nuevas: atletas.reduce((n, a) => n + (a.nuevas ?? 0), 0),
    porResultado,
  };
}

/** La línea del registro: solo cuentas, sin nombres ni datos. */
export function lineaDelResumen(r: ResumenDeLaPasada): string {
  const partes = RESULTADOS_DE_TRAIDA.filter((k) => r.porResultado[k]).map((k) => `${k}: ${r.porResultado[k]}`);
  return `${r.estado} · ${r.atletas} atletas · ${r.nuevas} actividades nuevas${partes.length > 0 ? ` · ${partes.join(", ")}` : ""}`;
}
