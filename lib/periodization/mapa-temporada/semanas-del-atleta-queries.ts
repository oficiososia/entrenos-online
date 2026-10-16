/**
 * semanas-del-atleta-queries.ts — Lee lo que la SEMANA ABIERTA debajo del mapa
 * de temporada de un atleta necesita: ESA semana con sus asignaciones
 * (`fetchAsignacionesDeSemanas` con `soloSemanas`, la misma lectura que el
 * detalle del plan) y las demás en esqueleto (de la estructura que el mapa ya
 * leyó: ni se vuelven a leer las semanas ni viajan sus entrenos), el contexto
 * del entrenador y del atleta para esa semana (`cargarContextoDeSemana`, el
 * mismo que carga la vista de semanas de `/periodization/[id]`) y qué semanas
 * puede completar la máquina. Abrir otra semana es otra lectura (la página
 * con `?semana=<lunes>`).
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
import { bloquesConSemanas, nivelesCompletos, semanasEnEsqueleto, type SemanasDelAtleta } from "./semanas-del-atleta";

export async function leerSemanasDelAtleta(
  plan: Pick<PlanDelAtletaEnElMapa, "id" | "guardado">,
  atleta: { id: string; niveles: Partial<Record<string, number>> },
  /** El lunes de la semana que se abre: la ÚNICA que se lee entera. */
  lunesAbierto: string,
): Promise<SemanasDelAtleta> {
  try {
    // Las semanas del plan ya están leídas (la estructura del mapa): aquí solo
    // se lee ENTERA la que se abre, con su contexto. El resto viaja en esqueleto.
    const abierta = plan.guardado.semanas.find((s) => s.lunes === lunesAbierto) ?? null;
    const { semanas: leidas, dataIssues } = abierta
      ? await fetchAsignacionesDeSemanas(plan.id, [], { soloSemanas: [abierta.id] })
      : { semanas: [], dataIssues: [] };
    const semanas = semanasEnEsqueleto(plan.guardado.semanas, leidas);
    const [contexto, semanasQueSePuedenCompletar] = await Promise.all([
      cargarContextoDeSemana(plan.id, atleta.id, leidas),
      fetchSemanasQueSePuedenCompletar(semanas.map((s) => s.id)),
    ]);
    return {
      estado: "ok",
      planId: plan.id,
      abierta: abierta ? lunesAbierto : null,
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
