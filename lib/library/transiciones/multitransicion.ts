/**
 * UNA TRANSICIÓN CON VARIOS BRICKS (fase 9 del rediseño, 20-dic). Lo puro.
 *
 * Una transición es UN entreno con tramos por disciplina: un calentamiento
 * (pieza), uno o varios bricks que se repiten («3 × (20' bici T 3 km carrera)»)
 * con su descanso propio entre vueltas, y una vuelta a la calma. Aquí:
 *   · `volumenDeLaTransicion` — lo que suma cada disciplina y el total, contado
 *     UNA vez (las vueltas multiplican; nada se cuenta dos veces);
 *   · `filasDeLaTransicion`  — los tramos como filas de `session_segments`
 *     (con `brick_grupo`/`brick_vueltas`/`brick_descanso_s`, migración
 *     20261220140000);
 *   · `tramosParaExportar`   — la transición partida en un entreno por tramo
 *     seguido de la misma disciplina, para los destinos sin multideporte.
 *   · `queFaltaParaGuardar`  — lo que impide guardarla, en su idioma.
 *
 * Lo llaman `app/(app)/library/transiciones-actions.ts` y la pestaña
 * «Transición» de la ventana (`components/library/ventana-entreno/`).
 */

import { measureLevelVolume } from "@/lib/workouts/level-volume";
import { notacionDeVolumen } from "@/lib/workouts/grano";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";

export interface TramoDeTransicion {
  disciplina: DisciplineCode;
  texto: string;
}

export interface BrickDeTransicion {
  /** Cuántas veces se repite (1 = una). */
  vueltas: number;
  /** Descanso propio entre vuelta y vuelta, en segundos. */
  descansoS: number;
  /** Sus tramos en orden: bici, T, carrera… */
  tramos: TramoDeTransicion[];
}

export interface Transicion {
  calentamiento: TramoDeTransicion | null;
  bricks: BrickDeTransicion[];
  vuelta: TramoDeTransicion | null;
}

/** Lo que dice `guardarTransicion` si la base aún no tiene las columnas de brick. */
export const FALTA_MIGRACION_TRANSICIONES =
  "Para repetir bricks falta aplicar la migración de transiciones (20261220140000). No se ha guardado nada.";

export const NOMBRE_DISCIPLINA: Record<DisciplineCode, string> = {
  natacion: "Natación",
  ciclismo: "Bici",
  carrera: "Carrera",
};

/** Lo que mide un tramo: trabajo + suave, en su unidad. `null` si no se lee. */
export function medirTramo(t: TramoDeTransicion): { cantidad: number; unidad: "m" | "s" } | null {
  try {
    const p = parseWorkoutDescription(t.texto, t.disciplina);
    if (!p.structure) return null;
    const m = measureLevelVolume(p.structure, {});
    if (!m.measurable || !m.unit) return null;
    const cantidad = Math.round(m.workAmount + (m.sameUnitRecoveryAmount ?? 0));
    return cantidad > 0 ? { cantidad, unidad: m.unit as "m" | "s" } : null;
  } catch {
    return null;
  }
}

export interface VolumenPorDisciplina {
  disciplina: DisciplineCode;
  segundos: number;
  metros: number;
}

export interface VolumenDeLaTransicion {
  porDisciplina: VolumenPorDisciplina[];
  /** El descanso entre vueltas, sumado una vez. */
  descansoS: number;
  /** Tramos que no se han podido medir (no se inventa su volumen). */
  sinMedir: TramoDeTransicion[];
}

/** Todos los tramos en el orden en que se hacen, con las vueltas desplegadas. */
function tramosEnOrden(tr: Transicion): Array<TramoDeTransicion & { descansoAntesS?: number }> {
  const out: Array<TramoDeTransicion & { descansoAntesS?: number }> = [];
  if (tr.calentamiento) out.push(tr.calentamiento);
  for (const b of tr.bricks) {
    for (let v = 0; v < Math.max(1, b.vueltas); v++) {
      b.tramos.forEach((t, i) => out.push(i === 0 && v > 0 && b.descansoS > 0 ? { ...t, descansoAntesS: b.descansoS } : t));
    }
  }
  if (tr.vuelta) out.push(tr.vuelta);
  return out;
}

export function volumenDeLaTransicion(tr: Transicion): VolumenDeLaTransicion {
  const por = new Map<DisciplineCode, VolumenPorDisciplina>();
  const sinMedir: TramoDeTransicion[] = [];
  let descansoS = 0;
  for (const t of tramosEnOrden(tr)) {
    descansoS += t.descansoAntesS ?? 0;
    const m = medirTramo(t);
    if (!m) {
      if (!sinMedir.some((x) => x.texto === t.texto && x.disciplina === t.disciplina)) sinMedir.push(t);
      continue;
    }
    const d = por.get(t.disciplina) ?? { disciplina: t.disciplina, segundos: 0, metros: 0 };
    if (m.unidad === "s") d.segundos += m.cantidad;
    else d.metros += m.cantidad;
    por.set(t.disciplina, d);
  }
  return { porDisciplina: [...por.values()], descansoS, sinMedir };
}

/** «Bici 1 h 05 · Carrera 9 km» (el total por disciplina, una vez). */
export function resumenDelVolumen(v: VolumenDeLaTransicion): string {
  return v.porDisciplina
    .map((d) => {
      const partes = [d.segundos > 0 ? notacionDeVolumen(d.segundos, "s") : null, d.metros > 0 ? notacionDeVolumen(d.metros, "m") : null];
      return `${NOMBRE_DISCIPLINA[d.disciplina]} ${partes.filter(Boolean).join(" + ")}`;
    })
    .join(" · ");
}

export interface FilaDeTramo {
  position: number;
  segment_kind: "warmup" | "transition" | "cooldown";
  disciplina: DisciplineCode;
  custom_description: string;
  duration_seconds: number | null;
  volume_meters: number | null;
  brick_grupo: number | null;
  brick_vueltas: number | null;
  brick_descanso_s: number | null;
}

/** Los tramos tal como se guardan: cada brick UNA vez, con cuántas vueltas da. */
export function filasDeLaTransicion(tr: Transicion): FilaDeTramo[] {
  const filas: FilaDeTramo[] = [];
  const fila = (t: TramoDeTransicion, kind: FilaDeTramo["segment_kind"], brick?: { grupo: number; b: BrickDeTransicion }) => {
    const m = medirTramo(t);
    filas.push({
      position: filas.length + 1,
      segment_kind: kind,
      disciplina: t.disciplina,
      custom_description: t.texto.trim(),
      duration_seconds: m?.unidad === "s" ? m.cantidad : null,
      volume_meters: m?.unidad === "m" ? m.cantidad : null,
      brick_grupo: brick ? brick.grupo : null,
      brick_vueltas: brick ? Math.max(1, brick.b.vueltas) : null,
      brick_descanso_s: brick ? Math.max(0, brick.b.descansoS) : null,
    });
  };
  if (tr.calentamiento) fila(tr.calentamiento, "warmup");
  tr.bricks.forEach((b, i) => b.tramos.forEach((t) => fila(t, "transition", { grupo: i + 1, b })));
  if (tr.vuelta) fila(tr.vuelta, "cooldown");
  return filas;
}

export interface EntrenoExportado {
  disciplina: DisciplineCode;
  /** «Tramo 2 · Carrera». */
  nombre: string;
  texto: string;
}

/**
 * Para un destino sin multideporte: un entreno por cada tramo seguido de la
 * misma disciplina, con las vueltas desplegadas y el descanso entre vueltas
 * escrito delante del tramo que lo sigue.
 */
export function tramosParaExportar(tr: Transicion): EntrenoExportado[] {
  const out: EntrenoExportado[] = [];
  for (const t of tramosEnOrden(tr)) {
    const texto = (t.descansoAntesS ? `${notacionDeVolumen(t.descansoAntesS, "s")} descanso + ` : "") + t.texto.trim();
    const ultimo = out[out.length - 1];
    if (ultimo && ultimo.disciplina === t.disciplina) ultimo.texto = `${ultimo.texto} + ${texto}`;
    else out.push({ disciplina: t.disciplina, nombre: "", texto });
  }
  out.forEach((e, i) => (e.nombre = `Tramo ${i + 1} · ${NOMBRE_DISCIPLINA[e.disciplina]}`));
  return out;
}

export function queFaltaParaGuardar(tr: Transicion): string[] {
  const motivos: string[] = [];
  const conTexto = tr.bricks.filter((b) => b.tramos.some((t) => t.texto.trim()));
  if (conTexto.length === 0) motivos.push("Escribe al menos un brick.");
  for (const [i, b] of conTexto.entries()) {
    const tramos = b.tramos.filter((t) => t.texto.trim());
    if (new Set(tramos.map((t) => t.disciplina)).size < 2) motivos.push(`El brick ${i + 1} necesita dos disciplinas.`);
    if (!(b.vueltas >= 1 && b.vueltas <= 30)) motivos.push(`El brick ${i + 1}: entre 1 y 30 vueltas.`);
  }
  return motivos;
}
