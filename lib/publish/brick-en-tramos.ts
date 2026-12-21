/**
 * UN BRICK AL RELOJ: un entreno por tramo (revisión de intervals.icu, P2-6, 21-dic). PURO.
 *
 * intervals.icu no tiene entreno multideporte para el reloj: un evento `Other`
 * sin pasos no llega, y uno `Ride` con la carrera dentro le pone a la carrera
 * los pasos y el tipo de la bici. Así que una sesión-transición (la que guarda
 * la pestaña «Transición», tramos con `session_segments.brick_grupo`) se manda
 * como VARIOS eventos el mismo día, uno por tramo seguido de la misma
 * disciplina, con `tramosParaExportar` (`lib/library/transiciones/
 * multitransicion.ts`, el mismo reparto que enseña la ventana de la biblioteca:
 * vueltas desplegadas y el descanso entre vueltas delante del tramo que sigue).
 *
 * Aquí solo se reconstruye la `Transicion` desde los segmentos ya leídos y sus
 * columnas de brick; el evento de cada tramo lo monta `icu-payload.ts`
 * (`eventosDelBrick`), con el mismo traductor que el resto.
 *
 * Qué es un brick para esta puerta: una sesión con ≥2 disciplinas efectivas
 * (la del segmento o, si no la declara, la de la sesión) Y algún segmento con
 * `brick_grupo`. Una sesión de una disciplina, o sin columnas de brick leídas,
 * NO se parte: sale exactamente como hasta hoy.
 *
 * Ids: el tramo N viaja con `external_id = eo-<asignación>-tN`
 * (`externalIdDelTramo`, `icu-payload.ts`); `asignacionDeExternalId` devuelve
 * la asignación de cualquiera de los dos.
 *
 * Lo llama `icu-payload.ts`; las columnas de brick las lee
 * `bricks-de-las-sesiones-queries.ts` desde `eventos-de-la-semana.ts`.
 */

import { tramosParaExportar, type BrickDeTransicion, type EntrenoExportado, type Transicion } from "@/lib/library/transiciones/multitransicion";
import type { DisciplineCode } from "@/lib/workouts/parser";
import type { SessionSummary } from "@/lib/periodization/queries";

/** Las columnas de brick de un segmento (migración 20261220140000). */
export interface BrickDeSegmento {
  grupo: number | null;
  vueltas: number | null;
  descansoS: number | null;
}

/** Columnas de brick por id de segmento (`session_segments.id`). */
export type BricksPorSegmento = ReadonlyMap<string, BrickDeSegmento>;

const DISCIPLINAS: readonly DisciplineCode[] = ["natacion", "ciclismo", "carrera"];

function disciplinaDe(codigo: string | null | undefined): DisciplineCode | null {
  return DISCIPLINAS.includes(codigo as DisciplineCode) ? (codigo as DisciplineCode) : null;
}

/** ¿Tiene ≥2 disciplinas efectivas? Lo único que se mira antes de leer las columnas de brick. */
export function esSesionMultideporte(session: Pick<SessionSummary, "discipline" | "segments"> | null | undefined): boolean {
  if (!session) return false;
  const ds = new Set(session.segments.map((s) => s.discipline_code ?? session.discipline.code).filter(Boolean));
  return ds.size >= 2;
}

/**
 * Los segmentos → `Transicion`. `null` = no es un brick (o no se puede partir
 * sin inventar): una sola disciplina, ningún segmento con `brick_grupo`, un
 * segmento sin texto o de una disciplina que no va al reloj por tramos.
 *
 * Cada segmento fuera de un brick (calentamiento, vuelta a la calma o uno suelto
 * en medio) entra como un brick de UNA vuelta y un tramo: `tramosParaExportar`
 * los despliega en el mismo orden y junta los seguidos de la misma disciplina,
 * así que el resultado es el mismo que con `calentamiento`/`vuelta`.
 */
export function transicionDeLaSesion(
  session: Pick<SessionSummary, "discipline" | "segments"> | null | undefined,
  bricks: BricksPorSegmento | undefined,
): Transicion | null {
  if (!session || !bricks || !esSesionMultideporte(session)) return null;
  const segmentos = [...session.segments].sort((a, b) => a.position - b.position);
  if (!segmentos.some((s) => bricks.get(s.id)?.grupo != null)) return null;

  const out: BrickDeTransicion[] = [];
  let grupoAbierto: number | null = null;
  for (const s of segmentos) {
    const disciplina = disciplinaDe(s.discipline_code ?? session.discipline.code);
    const texto = (s.custom_description ?? s.workout?.description ?? "").trim();
    if (!disciplina || !texto) return null;
    const b = bricks.get(s.id);
    const grupo = b?.grupo ?? null;
    if (grupo != null && grupo === grupoAbierto) {
      out[out.length - 1]!.tramos.push({ disciplina, texto });
      continue;
    }
    out.push({
      vueltas: grupo != null ? Math.max(1, b?.vueltas ?? 1) : 1,
      descansoS: grupo != null ? Math.max(0, b?.descansoS ?? 0) : 0,
      tramos: [{ disciplina, texto }],
    });
    grupoAbierto = grupo;
  }
  return { calentamiento: null, bricks: out, vuelta: null };
}

/** Los tramos que viajan al reloj, o `null` si la sesión no se parte. */
export function tramosDelBrick(
  session: Pick<SessionSummary, "discipline" | "segments"> | null | undefined,
  bricks: BricksPorSegmento | undefined,
): EntrenoExportado[] | null {
  const tr = transicionDeLaSesion(session, bricks);
  if (!tr) return null;
  const tramos = tramosParaExportar(tr);
  // Un solo tramo (todo de la misma disciplina) no es un brick al reloj.
  return tramos.length >= 2 ? tramos : null;
}
