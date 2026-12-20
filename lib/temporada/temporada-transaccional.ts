/**
 * lib/temporada/temporada-transaccional.ts — «Mover los bloques» y su
 * deshacer EN UNA TRANSACCIÓN: las llamadas a las funciones de la migración
 * 20261221110000_mover_bloques_transaccional.sql (NO aplicada) y la
 * traducción de sus errores a lo que se le dice al entrenador.
 *
 * Doble camino: si la función no está (`PGRST202` en PostgREST, `42883` en
 * Postgres) devuelve `sin_funcion` y quien llama sigue por el camino de hoy,
 * paso a paso (`moverLosBloques` en ancla-mover.ts, `restaurarInstantanea` en
 * instantanea-queries.ts). Con la función, o se escribe todo o nada: un error
 * aquí es siempre «no se ha cambiado nada».
 *
 * Lo prueba `temporada-transaccional.test.ts` (las dos rutas, PGlite) y la
 * migración, `migracion-mover-bloques.test.ts`.
 */

import type { ContenidoDeInstantanea } from "./instantanea";
import type { PlanDeMover } from "./ancla";
import { MENSAJE_PLAN_DEL_GRUPO } from "./ancla-queries";

export interface ClienteConRpc {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rpc?: (fn: string, args: Record<string, unknown>) => any;
}

type ErrorBD = { code?: string | null; message?: string | null } | null | undefined;

/** ¿La función aún no existe en la base? (migración sin aplicar). */
export function faltaLaFuncion(e: ErrorBD): boolean {
  return e?.code === "PGRST202" || e?.code === "42883";
}

/** El motivo de un `raise exception '<ambito>:<motivo>'`, o null. */
function motivo(e: ErrorBD, ambito: "mover" | "restaurar"): string | null {
  const m = new RegExp(`${ambito}:([a-z_]+)`).exec(e?.message ?? "");
  return m ? m[1]! : null;
}

export type Transaccion<T> = { estado: "hecho"; data: T } | { estado: "error"; error: string } | { estado: "sin_funcion" };

/* -------------------------------------------------------------------------- */
/* Mover                                                                        */
/* -------------------------------------------------------------------------- */

export interface MovidoEnLaBase {
  semanas: number;
  movidas: number;
  quitadas: number;
  nuevas: number;
  sesiones: number;
  instantaneaId: string | null;
  cambioId: string | null;
}

const RECARGA = "recarga y revisa la vista previa.";

/** Lo que se le dice por cada motivo de `mover_bloques`. */
export const MENSAJES_DE_MOVER: Record<string, string> = {
  sin_sesion: "Temporada no encontrada.",
  no_encontrada: "Temporada no encontrada.",
  plan_del_grupo: MENSAJE_PLAN_DEL_GRUPO,
  ya_movido: `Los bloques ya se movieron o la carrera A ha vuelto a cambiar de fecha: ${RECARGA}`,
  semanas_esperadas: `La carrera A ha vuelto a cambiar de fecha: ${RECARGA}`,
  semana_cambio: `La temporada ha cambiado mientras tanto: ${RECARGA}`,
  instantanea_vieja: `La temporada ha cambiado mientras tanto: ${RECARGA}`,
  nada_que_mover: "No hay semanas que mover.",
  protegida: `Una semana que iba a moverse tiene sesiones hechas: ${RECARGA}`,
  sesion_hecha: `Una semana que iba a moverse tiene sesiones hechas: ${RECARGA}`,
  al_pasado: "Alguna sesión quedaría en un día ya pasado: muévelas a mano.",
  quitada_con_sesiones: `Una semana que se iba a quitar ya tiene sesiones: ${RECARGA}`,
  pisa: `Una semana caería en el lunes de otra: ${RECARGA}`,
};

/**
 * «Mover» en una llamada. `anclaAntes` es la fecha del ancla que se leyó (la
 * base la vuelve a comprobar: un reintento se niega) y `anclaNueva` la de la
 * carrera ahora. `instantanea` y `apunte` van si el historial está activado:
 * se guardan en la MISMA transacción.
 */
export async function moverEnUnaTransaccion(
  supabase: ClienteConRpc,
  args: {
    planId: string;
    hoy: string;
    semanas: number;
    anclaAntes: string;
    anclaNueva: string;
    plan: PlanDeMover;
    instantanea: ContenidoDeInstantanea | null;
    apunte: { tipo: string; que: string; donde: string | null } | null;
  },
): Promise<Transaccion<MovidoEnLaBase>> {
  if (!supabase.rpc) return { estado: "sin_funcion" };
  try {
    const { data, error } = await supabase.rpc("mover_bloques", {
      p_plan: args.planId,
      p_hoy: args.hoy,
      p_semanas: args.semanas,
      p_ancla_antes: args.anclaAntes,
      p_ancla_nueva: args.anclaNueva,
      p_plan_inicio: args.plan.plan.inicio,
      p_plan_fin: args.plan.plan.fin,
      p_mover: args.plan.mover.map((m) => ({ id: m.id, de: m.de, a: m.a })),
      p_quitadas: args.plan.quitadas.map((q) => q.id),
      p_nuevas: args.plan.nuevas.map((n) => ({ bloque_id: n.bloqueId, lunes: n.lunes })),
      p_bloques: args.plan.bloques.map((b) => ({ id: b.id, inicio: b.despues.inicio, fin: b.despues.fin })),
      p_contenido: args.instantanea,
      p_apunte: args.instantanea ? args.apunte : null,
    });
    if (error) {
      if (faltaLaFuncion(error)) return { estado: "sin_funcion" };
      const m = motivo(error, "mover");
      if (!m) console.error("[mover_bloques]", error.message);
      return { estado: "error", error: (m && MENSAJES_DE_MOVER[m]) || "No se pudieron mover los bloques. No se ha cambiado nada." };
    }
    const d = (typeof data === "string" ? JSON.parse(data) : data) as Record<string, unknown> | null;
    return {
      estado: "hecho",
      data: {
        semanas: Number(d?.semanas ?? args.semanas),
        movidas: Number(d?.movidas ?? 0),
        quitadas: Number(d?.quitadas ?? 0),
        nuevas: Number(d?.nuevas ?? 0),
        sesiones: Number(d?.sesiones ?? 0),
        instantaneaId: (d?.instantanea_id as string | null | undefined) ?? null,
        cambioId: (d?.cambio_id as string | null | undefined) ?? null,
      },
    };
  } catch (err) {
    console.error("[mover_bloques]", err);
    return { estado: "error", error: "No se pudieron mover los bloques. No se ha cambiado nada." };
  }
}

/* -------------------------------------------------------------------------- */
/* Restaurar                                                                    */
/* -------------------------------------------------------------------------- */

export interface RestauradoEnLaBase {
  puestas: number;
  borradas: number;
  conservadas: number;
}

/**
 * Deshacer en una llamada: la base lee la instantánea por su id (no se fía
 * del contenido que mande la app). `pisa` lleva el mensaje de siempre.
 */
export async function restaurarEnUnaTransaccion(
  supabase: ClienteConRpc,
  instantaneaId: string,
  mensajes: { pisa: string },
): Promise<Transaccion<RestauradoEnLaBase>> {
  if (!supabase.rpc) return { estado: "sin_funcion" };
  try {
    const { data, error } = await supabase.rpc("restaurar_instantanea", { p_instantanea: instantaneaId });
    if (error) {
      if (faltaLaFuncion(error)) return { estado: "sin_funcion" };
      const m = motivo(error, "restaurar");
      if (m === "pisa") return { estado: "error", error: mensajes.pisa };
      if (m === "no_encontrada" || m === "instantanea_invalida") {
        return { estado: "error", error: "Ya no está guardado cómo era la temporada antes de ese cambio." };
      }
      console.error("[restaurar_instantanea]", error.message);
      return { estado: "error", error: "No he podido devolver la temporada a como estaba. No se ha cambiado nada." };
    }
    const d = (typeof data === "string" ? JSON.parse(data) : data) as Record<string, unknown> | null;
    return {
      estado: "hecho",
      data: { puestas: Number(d?.puestas ?? 0), borradas: Number(d?.borradas ?? 0), conservadas: Number(d?.conservadas ?? 0) },
    };
  } catch (err) {
    console.error("[restaurar_instantanea]", err);
    return { estado: "error", error: "No he podido devolver la temporada a como estaba." };
  }
}
