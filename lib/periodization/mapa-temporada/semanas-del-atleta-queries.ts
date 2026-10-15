/**
 * semanas-del-atleta-queries.ts — Lee lo que la SEMANA ABIERTA debajo del mapa
 * de temporada de un atleta necesita: las semanas de su plan con sus
 * asignaciones (`fetchAsignacionesDeSemanas`, la misma lectura que el detalle
 * del plan), el contexto del entrenador y del atleta
 * (`cargarContextoDeSemana`, el mismo que carga la vista de semanas de
 * `/periodization/[id]`) y qué semanas puede completar la máquina.
 *
 * No hay lectura propia de nada: solo se COMPONEN las que ya existen. Un fallo
 * de lectura no tumba el mapa: vuelve como `estado: "error"` y la semana
 * abierta lo dice (el mapa se pinta igual).
 *
 * Lo llama `app/(app)/athletes/[id]/temporada/page.tsx`. Lo puro (la forma de
 * lo que devuelve y el armado de bloques) está en `semanas-del-atleta.ts`.
 */
import "server-only";

import { fetchAsignacionesDeSemanas } from "@/lib/periodization/asignaciones-de-semanas-queries";
import { cargarContextoDeSemana, fetchSemanasQueSePuedenCompletar } from "@/lib/periodization/contexto-de-semana-queries";
import type { PlanDelAtletaEnElMapa } from "./fuente-del-atleta";
import { bloquesConSemanas, nivelesCompletos, type SemanasDelAtleta } from "./semanas-del-atleta";

export async function leerSemanasDelAtleta(
  plan: Pick<PlanDelAtletaEnElMapa, "id" | "guardado">,
  atleta: { id: string; niveles: Partial<Record<string, number>> },
): Promise<SemanasDelAtleta> {
  try {
    const { semanas, dataIssues } = await fetchAsignacionesDeSemanas(
      plan.id,
      plan.guardado.bloques.map((b) => b.id),
    );
    const [contexto, semanasQueSePuedenCompletar] = await Promise.all([
      cargarContextoDeSemana(plan.id, atleta.id, semanas),
      fetchSemanasQueSePuedenCompletar(semanas.map((s) => s.id)),
    ]);
    return {
      estado: "ok",
      planId: plan.id,
      bloques: bloquesConSemanas(plan.guardado.bloques, semanas),
      semanasQueSePuedenCompletar,
      dataIssues,
      athleteLevels: nivelesCompletos(atleta.niveles),
      contexto: {
        userSessions: contexto.userSessions,
        athleteZones: contexto.athleteZones,
        warmupOptions: contexto.warmupOptions,
        cooldownOptions: contexto.cooldownOptions,
        escaleras: contexto.escalerasRes.escaleras,
        hechoPorAsignacion: contexto.hechoPorAsignacion,
        unreadByAssignment: contexto.unreadByAssignment,
        grupoPorAsignacion: contexto.vinculoDelGrupo.estado === "activo" ? contexto.vinculoDelGrupo.marcas : undefined,
      },
    };
  } catch (err) {
    console.error("[leerSemanasDelAtleta]", err);
    return { estado: "error", mensaje: err instanceof Error ? err.message : "error desconocido" };
  }
}
