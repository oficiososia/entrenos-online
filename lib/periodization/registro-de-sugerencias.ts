/**
 * registro-de-sugerencias.ts — qué sugerencias del «＋» vio el entrenador y
 * qué hizo con cada una. Desde el 18-dic (decisión D1 del dueño) se guarda en
 * `decisiones_del_entrenador` (punto `sugeridor_hueco`, origen `regla`), la
 * MISMA tabla que las propuestas de la IA: este módulo solo traduce el hueco
 * a esa fila y vuelve a leerla para la regla (d). La tabla vieja
 * `sugerencias_decisiones` se retira en la misma migración
 * (PROPUESTA_NO_APLICADA_retroalimentacion_fase1.sql).
 *
 * Quién escribe:
 *  · `registrarMostradas` — el panel del hueco, al enseñar las sugerencias
 *    (app/(app)/periodization/[id]/planificador-actions.ts).
 *  · `marcarPuesta` · `marcarDescartada` · `marcarDeshecha` — «Poner»,
 *    «Descartar» y el «Deshacer» de un «Poner».
 *  · `marcarPorSesion` — después: editar la sesión puesta (edit-assignment-actions.ts)
 *    la deja `editada`; quitarla, `deshecha` con `quitada`. Solo en los 7 días
 *    siguientes (`DIAS_PARA_CORREGIR`): después ya es otra decisión.
 * Quién lee: `cargarHistorial` → la regla (d) del sugeridor
 * (`sugeridor-de-huecos.ts`), con `agregarHistorial` (PURA).
 *
 * ── LO QUE APRENDIMOS DE LAS 174 «mostrada» (docs/ia/retroalimentacion-fase1.md)
 * El cambio de estado nunca falló: en producción el panel se abrió 24 veces y
 * no se decidió nada desde él. Abrir el panel registra cada vez lo enseñado
 * (ignorar NO es rechazar: no cuenta en la regla (d) y se purga a los 30
 * días). «Poner» desde el selector, «Pide un entreno» o el buscador del mismo
 * panel NO marca la sugerencia (no fue ella lo que eligió).
 *
 * ── SIN LA TABLA ────────────────────────────────────────────────────────────
 * Todo es best-effort y NUNCA lanza (`lib/ai/retroalimentacion/registro-queries.ts`):
 * sin la tabla no se registra nada, el historial sale vacío y el sugeridor
 * sugiere igual. Un fallo del registro jamás impide poner, quitar o descartar.
 */

import {
  decidir,
  descartar,
  deshacer,
  leerDecididas,
  marcarPorFuente,
  registrarPropuestas,
  type Motivo,
  type SupabaseLike,
} from "@/lib/ai/retroalimentacion/registro-queries";

import { claveDeHistorial, type HistorialDeFamilia } from "./sugeridor-de-huecos";

export type { SupabaseLike };

/** Una sugerencia enseñada, con su contexto mínimo. */
export interface FilaDeDecision {
  periodization_id: string;
  athlete_id: string;
  microcycle_id: string;
  fecha: string;
  dia_semana: number;
  disciplina: string;
  fase: string;
  regla: string;
  workout_id: number | null;
  familia: string | null;
  copiar_de: string | null;
  porque: string;
}

const PUNTO = "sugeridor_hueco" as const;
const SESIONES = "workout_assignments";

/**
 * La regla tal como se guarda: la del mapa (`mapa_del_bloque`) es «lo que
 * pide la semana» dicho por el mapa y se guarda como `fase_y_semana` (su
 * porqué dice de dónde salió); igual la mini semana. Así la regla (d) agrupa
 * igual que con la tabla vieja. PURA.
 */
export function reglaDelRegistro(regla: string): string {
  return regla === "mapa_del_bloque" || regla === "mini_semana" ? "fase_y_semana" : regla;
}

/**
 * Guarda las sugerencias enseñadas como `mostrada` y devuelve sus ids EN EL
 * MISMO ORDEN. `null` si no hay registro: la pantalla no registra desenlaces.
 */
export async function registrarMostradas(supabase: SupabaseLike, filas: readonly FilaDeDecision[]): Promise<string[] | null> {
  return registrarPropuestas(
    supabase,
    filas.map((f) => ({
      punto: PUNTO,
      origen: "regla" as const,
      athlete_id: f.athlete_id,
      disciplina: f.disciplina,
      entrada: {
        periodization_id: f.periodization_id,
        microcycle_id: f.microcycle_id,
        fecha: f.fecha,
        dia_semana: f.dia_semana,
        fase: f.fase,
        regla: f.regla,
      },
      propuesto: { workout_id: f.workout_id, familia: f.familia, copiar_de: f.copiar_de, porque: f.porque },
    })),
  );
}

/** «Poner»: la sesión creada queda enlazada (para «editada» o «quitada» después). */
export async function marcarPuesta(supabase: SupabaseLike, decisionId: string, assignmentId: string | null): Promise<void> {
  await decidir(supabase, decisionId, { fuente: assignmentId ? { tabla: SESIONES, id: assignmentId } : null });
}

/** «Descartar» (el motivo es opcional). */
export async function marcarDescartada(supabase: SupabaseLike, decisionId: string, motivo?: Motivo | null): Promise<void> {
  await descartar(supabase, decisionId, motivo);
}

/** El «Deshacer» de un «Poner»: no cuenta en la regla (d), como antes. */
export async function marcarDeshecha(supabase: SupabaseLike, decisionId: string): Promise<void> {
  await deshacer(supabase, decisionId);
}

/** Lo que pasó DESPUÉS con una sesión que salió de una sugerencia (7 días). No lanza. */
export async function marcarPorSesion(supabase: SupabaseLike, assignmentId: string, desenlace: "editada" | "quitada"): Promise<void> {
  await marcarPorFuente(supabase, { tabla: SESIONES, id: assignmentId }, desenlace === "quitada" ? { quitada: true } : { guardado: { editada: true } });
}

/** Una fila decidida, como la lee la regla (d). */
export interface FilaDelHistorial {
  disciplina: string | null;
  desenlace: string;
  entrada: { fase?: string } | null;
  propuesto: { familia?: string | null } | null;
  diferencia: { quitada?: boolean } | null;
}

/**
 * Lo que cuenta del registro para la regla (d). PURA.
 * `aceptada` y `editada` cuentan como puesta (la quiso; la ajustó);
 * `descartada`, y quitar la sesión después, como descarte; el «Deshacer» de
 * un «Poner» no cuenta (se arrepintió del clic, no de la sugerencia) y lo
 * `mostrada` tampoco: ignorar no es rechazar.
 */
export function agregarHistorial(filas: readonly FilaDelHistorial[]): Map<string, HistorialDeFamilia> {
  const out = new Map<string, HistorialDeFamilia>();
  for (const f of filas) {
    const familia = f.propuesto?.familia;
    const fase = f.entrada?.fase;
    if (!familia || !fase || !f.disciplina) continue;
    const puesta = f.desenlace === "aceptada" || f.desenlace === "editada";
    const descartada = f.desenlace === "descartada" || (f.desenlace === "deshecha" && f.diferencia?.quitada === true);
    if (!puesta && !descartada) continue;
    const k = claveDeHistorial(fase, f.disciplina, familia);
    const h = out.get(k) ?? { puestas: 0, descartadas: 0 };
    if (puesta) h.puestas += 1;
    else h.descartadas += 1;
    out.set(k, h);
  }
  return out;
}

/** El historial del entrenador (RLS lo acota), paginado. Vacío sin tabla o ante un fallo. */
export async function cargarHistorial(supabase: SupabaseLike, opts: { maxFilas?: number } = {}): Promise<Map<string, HistorialDeFamilia>> {
  const filas = await leerDecididas<FilaDelHistorial>(supabase, PUNTO, "disciplina, desenlace, entrada, propuesto, diferencia", opts);
  return agregarHistorial(filas);
}
