/**
 * semanas-del-atleta-queries.ts — Lee lo que el MES ABIERTO debajo del mapa de
 * temporada de un atleta necesita: las semanas del plan que salen en ese mes
 * con sus asignaciones —TODAS en UNA lectura (`fetchAsignacionesDeSemanas` con
 * `soloSemanas`, la misma del detalle del plan), no una por semana— y las
 * demás en esqueleto (de la estructura que el mapa ya leyó: ni se vuelven a
 * leer las semanas ni viajan sus entrenos), el contexto del entrenador y del
 * atleta para esas semanas (`cargarContextoDeSemana`, también una vez) y qué
 * semanas puede completar la máquina, y lo HECHO de cada semana del mes
 * (`leerLoHechoDeLasSemanas`, el resumen de la semana frente a lo
 * planificado). Abrir otro mes es otra lectura (la
 * página con `?mes=YYYY-MM`).
 *
 * No hay lectura propia de nada: solo se COMPONEN las que ya existen. Un fallo
 * de lectura no tumba el mapa: vuelve como `estado: "error"` y el mes
 * abierto lo dice (el mapa se pinta igual).
 *
 * Lo llama `app/(app)/athletes/[id]/temporada/page.tsx`. Lo puro (la forma de
 * lo que devuelve y el armado de bloques) está en `semanas-del-atleta.ts`.
 */
import "server-only";

import { fetchAsignacionesDeSemanas } from "@/lib/periodization/asignaciones-de-semanas-queries";
import { cargarContextoDeSemana, fetchSemanasQueSePuedenCompletar } from "@/lib/periodization/contexto-de-semana-queries";
import { todayIso } from "@/lib/periodization/utils";
import { leerLoHechoDeLasSemanas } from "@/lib/strava/volumenes-queries";
import { createClient } from "@/lib/supabase/server";
import type { PlanDelAtletaEnElMapa } from "./fuente-del-atleta";
import {
  bloquesConSemanas,
  nivelesCompletos,
  semanasDelPlanEnElMes,
  semanasEnEsqueleto,
  type SemanasDelAtleta,
} from "./semanas-del-atleta";
import { lunesDelMes } from "./temporada";

export async function leerSemanasDelAtleta(
  plan: Pick<PlanDelAtletaEnElMapa, "id" | "guardado">,
  atleta: { id: string; niveles: Partial<Record<string, number>> },
  /** El mes (`YYYY-MM`) que se abre: sus semanas del plan son las ÚNICAS que se leen enteras. */
  mes: string,
): Promise<SemanasDelAtleta> {
  try {
    // Las semanas del plan ya están leídas (la estructura del mapa): aquí solo
    // se leen ENTERAS las del mes, juntas, con su contexto. El resto viaja en esqueleto.
    const delMes = semanasDelPlanEnElMes(plan.guardado.semanas, mes);
    const { semanas: leidas, dataIssues } =
      delMes.length > 0
        ? await fetchAsignacionesDeSemanas(plan.id, [], { soloSemanas: delMes.map((s) => s.id) })
        : { semanas: [], dataIssues: [] };
    const semanas = semanasEnEsqueleto(plan.guardado.semanas, leidas);
    const hoy = todayIso();
    const [contexto, semanasQueSePuedenCompletar, hecho] = await Promise.all([
      cargarContextoDeSemana(plan.id, atleta.id, leidas),
      fetchSemanasQueSePuedenCompletar(semanas.map((s) => s.id)),
      // Lo hecho de TODAS las semanas del mes (también las que el plan no tiene), nunca lanza.
      createClient().then((supabase) => leerLoHechoDeLasSemanas(supabase, atleta.id, lunesDelMes(mes), hoy)),
    ]);
    return {
      estado: "ok",
      planId: plan.id,
      mes,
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
      hecho,
      hoy,
    };
  } catch (err) {
    console.error("[leerSemanasDelAtleta]", err);
    return { estado: "error", mensaje: err instanceof Error ? err.message : "error desconocido" };
  }
}
