/**
 * De una fila de `decisiones_del_entrenador` a un CASO DEL BANCO, y de una
 * respuesta nueva a sus medidas (retroalimentación fase 1, diseño
 * docs/ia/retroalimentacion-fase1.md §5 y §6; decisión D4 del dueño: atletas
 * reales con seudónimo, sin salud y fuera de git).
 *
 * Lo llama `scripts/eval/banco-del-entrenador.ts` (exportar y medir). Puro: sin
 * BD ni reloj; la sal del seudónimo entra por parámetro (vive en un fichero
 * local no versionado).
 *
 *   · Entran `aceptada`, `editada` y `descartada`; nunca `mostrada` (ignorar no
 *     es rechazar) ni `deshecha`, ni lo marcado `al_banco = 'excluido'`.
 *   · La salud NUNCA sale (`entradaSinSalud`), haya consentimiento o no.
 *   · Todo identificador (athlete_id, grupo_id y cualquier UUID de la entrada)
 *     pasa a un seudónimo estable `a-xxxxxxxx` (HMAC-SHA256 con la sal).
 *   · Las medidas usan la MISMA comparación que la app (`compararGuardado`).
 */
import { createHmac } from "node:crypto";

import type { Diferencia } from "@/lib/ai/retroalimentacion/diferencia";
import { entradaSinSalud } from "@/lib/ai/retroalimentacion/entrada";
import { compararGuardado } from "@/lib/ai/retroalimentacion/registro-queries";
import type { Desenlace, Punto } from "@/lib/ai/retroalimentacion/tipos";

/** Lo que el exportador lee de cada fila. */
export interface FilaParaElBanco {
  id: string;
  punto: Punto;
  tarea: string | null;
  modelo: string | null;
  version_prompt: string | null;
  athlete_id: string | null;
  grupo_id: string | null;
  disciplina: string | null;
  entrada: Record<string, unknown> | null;
  propuesto: unknown;
  guardado: unknown;
  desenlace: Desenlace;
  diferencia: unknown;
  motivo_codigo: string | null;
  motivo: string | null;
  al_banco: string;
  creado_en: string;
}

export interface CasoDelBanco {
  id: string;
  punto: Punto;
  tarea: string | null;
  capturado_con: { modelo: string | null; version_prompt: string | null };
  capturado_en: string;
  atleta: string | null;
  grupo: string | null;
  disciplina: string | null;
  entrada: Record<string, unknown> | null;
  propuesto: unknown;
  /** Lo que guardó él; `null` si lo descartó (cuenta como «lo que no hay que repetir»). */
  referencia: unknown;
  desenlace: Extract<Desenlace, "aceptada" | "editada" | "descartada">;
  diferencia: unknown;
  motivo: { codigo: string; texto: string | null } | null;
}

/** Los desenlaces que entran en el banco. */
export const DESENLACES_DEL_BANCO = ["aceptada", "editada", "descartada"] as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** El seudónimo estable de un identificador. Sin sal no se seudonimiza: se lanza. */
export function seudonimo(id: string, sal: string): string {
  if (!sal || sal.length < 16) throw new Error("La sal del seudónimo falta o es demasiado corta (16+ caracteres).");
  return `a-${createHmac("sha256", sal).update(id.toLowerCase()).digest("hex").slice(0, 8)}`;
}

/** Cambia cada UUID (en valores, a cualquier profundidad) por su seudónimo. */
export function seudonimizar<T>(valor: T, sal: string): T {
  const ir = (v: unknown): unknown => {
    if (typeof v === "string") return UUID.test(v) ? seudonimo(v, sal) : v;
    if (Array.isArray(v)) return v.map(ir);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, ir(x)]));
    return v;
  };
  return ir(valor) as T;
}

/** La fila como caso, o `null` si no entra en el banco. */
export function casoDelBanco(fila: FilaParaElBanco, sal: string): CasoDelBanco | null {
  if (fila.al_banco === "excluido") return null;
  if (!(DESENLACES_DEL_BANCO as readonly string[]).includes(fila.desenlace)) return null;
  const desenlace = fila.desenlace as CasoDelBanco["desenlace"];
  const referencia = desenlace === "descartada" ? null : (fila.guardado ?? fila.propuesto);
  return {
    id: seudonimo(fila.id, sal).replace(/^a-/, "d-"),
    punto: fila.punto,
    tarea: fila.tarea,
    capturado_con: { modelo: fila.modelo, version_prompt: fila.version_prompt },
    capturado_en: fila.creado_en,
    atleta: fila.athlete_id ? seudonimo(fila.athlete_id, sal) : null,
    grupo: fila.grupo_id ? seudonimo(fila.grupo_id, sal) : null,
    disciplina: fila.disciplina,
    entrada: seudonimizar(entradaSinSalud(fila.entrada), sal),
    propuesto: seudonimizar(fila.propuesto, sal),
    referencia: seudonimizar(referencia, sal),
    desenlace,
    diferencia: fila.diferencia ?? null,
    motivo: fila.motivo_codigo ? { codigo: fila.motivo_codigo, texto: fila.motivo } : null,
  };
}

/* -------------------------------------------------------------------------- */
/* Medir una respuesta nueva (§5.2)                                            */
/* -------------------------------------------------------------------------- */

export interface MedidaDelCaso {
  id: string;
  desenlace: CasoDelBanco["desenlace"];
  /** Distancia de la respuesta nueva a lo que guardó él (`null`: descartada o ilegible). */
  distancia: number | null;
  /** Distancia de lo que se propuso entonces a lo que guardó él. */
  distanciaOriginal: number | null;
  /** La nueva es exactamente la suya. */
  talCual: boolean;
  /** La nueva queda más cerca de la suya que la propuesta original. */
  mejora: boolean;
  /** Descartada, y la nueva es la misma que descartó. */
  repiteLoDescartado: boolean;
}

const distanciaDe = (d: Diferencia | null): number | null => (d ? d.distancia : null);

export function medirCaso(caso: CasoDelBanco, respuesta: unknown): MedidaDelCaso {
  if (caso.desenlace === "descartada") {
    const contraLoDescartado = compararGuardado(respuesta, caso.propuesto);
    return {
      id: caso.id,
      desenlace: caso.desenlace,
      distancia: null,
      distanciaOriginal: null,
      talCual: false,
      mejora: false,
      repiteLoDescartado: contraLoDescartado?.igual === true,
    };
  }
  const nueva = compararGuardado(respuesta, caso.referencia);
  const original = compararGuardado(caso.propuesto, caso.referencia);
  const d = distanciaDe(nueva);
  const d0 = distanciaDe(original);
  return {
    id: caso.id,
    desenlace: caso.desenlace,
    distancia: d,
    distanciaOriginal: d0,
    talCual: nueva?.igual === true,
    mejora: d != null && d0 != null && d < d0,
    repiteLoDescartado: false,
  };
}

export interface ResumenDeMedidas {
  casos: number;
  conReferencia: number;
  talCualPct: number | null;
  mejoraPct: number | null;
  distanciaMedia: number | null;
  descartadas: number;
  repiteLoDescartadoPct: number | null;
}

const pct = (n: number, de: number) => (de > 0 ? Math.round((n / de) * 1000) / 10 : null);

export function resumirMedidas(medidas: readonly MedidaDelCaso[]): ResumenDeMedidas {
  const conRef = medidas.filter((m) => m.desenlace !== "descartada");
  const conDistancia = conRef.filter((m) => m.distancia != null);
  const comparables = conRef.filter((m) => m.distancia != null && m.distanciaOriginal != null);
  const descartadas = medidas.filter((m) => m.desenlace === "descartada");
  return {
    casos: medidas.length,
    conReferencia: conRef.length,
    talCualPct: pct(conRef.filter((m) => m.talCual).length, conRef.length),
    mejoraPct: pct(comparables.filter((m) => m.mejora).length, comparables.length),
    distanciaMedia: conDistancia.length
      ? Math.round((conDistancia.reduce((s, m) => s + (m.distancia ?? 0), 0) / conDistancia.length) * 1000) / 1000
      : null,
    descartadas: descartadas.length,
    repiteLoDescartadoPct: pct(descartadas.filter((m) => m.repiteLoDescartado).length, descartadas.length),
  };
}

/** La tabla en Markdown (densa, sin leyendas). */
export function tablaDeMedidas(punto: string, r: ResumenDeMedidas): string {
  const v = (x: number | null, suf = "") => (x == null ? "—" : `${x}${suf}`);
  return [
    `| punto | casos | con su versión | tal cual | mejora | distancia media | descartadas | repite lo descartado |`,
    `|---|---|---|---|---|---|---|---|`,
    `| ${punto} | ${r.casos} | ${r.conReferencia} | ${v(r.talCualPct, " %")} | ${v(r.mejoraPct, " %")} | ${v(r.distanciaMedia)} | ${r.descartadas} | ${v(r.repiteLoDescartadoPct, " %")} |`,
  ].join("\n");
}
