/**
 * envio-continuo.ts — EL ENVÍO CONTINUO AL RELOJ, orquestado (fase 9,
 * decisión 20). Sin Supabase ni red propios: todo entra por PUERTOS, así se
 * prueba con dobles y nunca se llama a intervals.icu de verdad en un test.
 *
 * Dos caminos, porque componer necesita sesión y el cron no la tiene
 * (`supabase/migrations/20261220170000_reloj_envio_continuo.sql` explica por qué):
 *
 *  · `relojDelPlan` — CON sesión (al abrir la Temporada del atleta,
 *    `app/(app)/temporada/reloj-actions.ts`). Compone las semanas del
 *    horizonte y un poco más, las deja PREPARADAS en la cola para el cron,
 *    lee lo que hay en intervals.icu, dice el estado de la cabecera y, si se
 *    le pide («Enviar ahora»), manda lo que falta.
 *  · `pasadaDelReloj` — SIN sesión (el cron `app/api/cron/reloj/route.ts`).
 *    Manda lo preparado que ya cae en el horizonte de cada plan, con límite
 *    por pasada, y lo apunta como mandado. Lo que se cambió en el plan desde
 *    que se preparó ya no está en la cola: lo borra un trigger de la base
 *    (B9), así que el cron nunca pisa en el reloj algo más nuevo con lo viejo.
 *
 * Publicar es idempotente (`external_id` estable, `upsert=true` en
 * `publishWeekToIcu`): mandar dos veces actualiza, no duplica. Nunca sale nada
 * de antes de hoy: lo filtra la ventana aquí y la RPC allí.
 */

import type { EventoDeIcu } from "@/lib/publish/estado-en-icu";
import { sesionesDeLosEventos, type IcuEvent } from "@/lib/publish/icu-payload";
import {
  SEMANAS_MAX,
  diaDelEvento,
  estadoDelReloj,
  eventosEnLaVentana,
  fraseDelReloj,
  porEnviar,
  semanasPorDelante,
  ventanaDelReloj,
  type EstadoDelReloj,
  type VentanaDelReloj,
} from "@/lib/temporada/reloj";

/** Semanas de más que se dejan preparadas para el cron (por si nadie abre la Temporada en un tiempo). */
export const SEMANAS_DE_MARGEN = 2;
/** Lo más que manda «Enviar ahora» de una vez. */
export const LIMITE_POR_PLAN = 60;
/** Lo más que manda una pasada del cron (eventos) y a cuántos planes. */
export const LIMITE_EVENTOS_POR_PASADA = 300;
export const LIMITE_PLANES_POR_PASADA = 40;

export type Resultado<T> = ({ ok: true } & T) | { ok: false; message: string };

/** Lo que el camino con sesión necesita del mundo. */
export interface PuertosDelPlan {
  /**
   * Los eventos compuestos de las semanas pedidas (las que entran en `semanas` por delante).
   * `fallidas` = cuántas no se pudieron componer; `diasFallidos` = sus días (`YYYY-MM-DD`),
   * para que la cabecera no diga «en el reloj hasta…» por encima de una que no salió.
   */
  componer(semanas: number): Promise<Resultado<{ events: IcuEvent[]; fallidas: number; diasFallidos?: string[] }>>;
  /** Sus eventos de esos días en intervals.icu. */
  leer(v: VentanaDelReloj): Promise<Resultado<{ eventos: EventoDeIcu[] }>>;
  /** Manda (upsert). */
  publicar(events: IcuEvent[]): Promise<Resultado<{ eventos?: EventoDeIcu[] }>>;
  /**
   * Deja lo compuesto en la cola del cron; `enIcu` = los que ya están allí
   * tal cual. Nunca lanza (sin la tabla, no hace nada).
   */
  preparar(events: IcuEvent[], v: VentanaDelReloj, enIcu: ReadonlySet<string>): Promise<void>;
}

export interface RelojDelPlan {
  estado: EstadoDelReloj;
  frase: string;
  /** Sesiones del horizonte que faltan o cambiaron (tras mandar, si se mandó). */
  porEnviar: number;
  enviadas: number;
  /** Sesiones que no se pudieron componer (no salen). */
  fallidas: number;
  ventana: VentanaDelReloj;
}

/**
 * El reloj de UN plan, con sesión. `enviar` = manda lo que falta (hasta
 * `LIMITE_POR_PLAN`). Sin `enviar` solo LEE de intervals.icu (y escribe la
 * cola, que es nuestra).
 */
export async function relojDelPlan(
  puertos: PuertosDelPlan,
  opciones: { hoy: string; semanas: number | null | undefined; enviar?: boolean },
): Promise<Resultado<RelojDelPlan>> {
  const N = semanasPorDelante(opciones.semanas);
  const v = ventanaDelReloj(opciones.hoy, N);
  const vCola = ventanaDelReloj(opciones.hoy, Math.min(SEMANAS_MAX, N + SEMANAS_DE_MARGEN));

  const compuesta = await puertos.componer(Math.min(SEMANAS_MAX, N + SEMANAS_DE_MARGEN));
  if (!compuesta.ok) return compuesta;
  const enCola = eventosEnLaVentana(compuesta.events, vCola);
  const nuestros = eventosEnLaVentana(compuesta.events, v);

  // Lo de más allá del horizonte no se lee en intervals.icu: va a la cola tal cual.
  const leidos = nuestros.length > 0 ? await puertos.leer(v) : { ok: true as const, eventos: [] };
  if (!leidos.ok) return leidos;

  let faltan = porEnviar(nuestros, leidos.eventos);
  let enviadas = 0;
  if (opciones.enviar && faltan.length > 0) {
    const lote = faltan.slice(0, LIMITE_POR_PLAN);
    const r = await puertos.publicar(lote);
    if (!r.ok) return r;
    enviadas = sesionesDeLosEventos(lote.map((e) => e.external_id));
    const mandadas = new Set(lote.map((e) => e.external_id));
    faltan = faltan.filter((e) => !mandadas.has(e.external_id));
  }

  const faltanIds = new Set(faltan.map((e) => e.external_id));
  const enIcu = new Set(nuestros.filter((e) => !faltanIds.has(e.external_id)).map((e) => e.external_id));
  await puertos.preparar(enCola, vCola, enIcu);

  // Las que no se pudieron componer también faltan en el reloj (no tienen evento: se cuentan por su día).
  const huecos = (compuesta.diasFallidos ?? [])
    .filter((d) => d >= v.desde && d <= v.hasta)
    .map((d, i) => ({ external_id: `\u0000fallida-${i}`, start_date_local: `${d}T00:00:00` }));
  for (const h of huecos) faltanIds.add(h.external_id);
  const estado = estadoDelReloj([...nuestros, ...huecos], faltanIds, v);
  return {
    ok: true,
    estado,
    frase: fraseDelReloj(estado),
    porEnviar: sesionesDeLosEventos(faltan.map((e) => e.external_id)),
    enviadas,
    fallidas: compuesta.fallidas,
    ventana: v,
  };
}

/** Una fila de la cola, como la devuelve `reloj_cron_por_enviar`. */
export interface Preparado {
  periodization_id: string;
  /** Nuestro atleta: con él se pide SU token (revisión 20-dic, `token-sin-sesion.ts`). */
  athlete_id?: string;
  icu_athlete_id: string;
  external_id: string;
  fecha: string;
  evento: IcuEvent;
  preparado_en: string;
}

/** Lo que el cron necesita del mundo. */
export interface PuertosDelCron {
  porEnviar(hoy: string, limite: number): Promise<Resultado<{ filas: Preparado[] }>>;
  publicar(icuAthleteId: string, events: IcuEvent[], athleteId?: string): Promise<Resultado<object>>;
  apuntarEnviados(periodizationId: string, externalIds: string[], preparadoHasta: string): Promise<void>;
}

export interface PasadaDelReloj {
  planes: Array<{ periodizationId: string; enviadas: number; ok: boolean; mensaje?: string }>;
  /** Planes que se quedan para la pasada siguiente por el límite. */
  aplazados: number;
}

/** Una pasada del cron: lo preparado que ya toca, plan a plan. Un plan que falla no tumba a los demás. */
export async function pasadaDelReloj(
  puertos: PuertosDelCron,
  opciones: { hoy: string; limiteEventos?: number; limitePlanes?: number },
): Promise<Resultado<PasadaDelReloj>> {
  const leidas = await puertos.porEnviar(opciones.hoy, opciones.limiteEventos ?? LIMITE_EVENTOS_POR_PASADA);
  if (!leidas.ok) return leidas;

  const porPlan = new Map<string, Preparado[]>();
  for (const f of leidas.filas) {
    // Defensa doble: la RPC ya no da nada de antes de hoy.
    if (f.fecha < opciones.hoy || diaDelEvento(f.evento) < opciones.hoy) continue;
    if (f.evento.external_id !== f.external_id) continue;
    const l = porPlan.get(f.periodization_id) ?? [];
    l.push(f);
    porPlan.set(f.periodization_id, l);
  }

  const limitePlanes = opciones.limitePlanes ?? LIMITE_PLANES_POR_PASADA;
  const todos = [...porPlan.entries()];
  const planes: PasadaDelReloj["planes"] = [];
  for (const [periodizationId, filas] of todos.slice(0, limitePlanes)) {
    const r = await puertos.publicar(
      filas[0]!.icu_athlete_id,
      filas.map((f) => f.evento),
      filas[0]!.athlete_id,
    );
    if (!r.ok) {
      planes.push({ periodizationId, enviadas: 0, ok: false, mensaje: r.message });
      continue;
    }
    const hasta = filas.map((f) => f.preparado_en).sort().at(-1)!;
    await puertos.apuntarEnviados(
      periodizationId,
      filas.map((f) => f.external_id),
      hasta,
    );
    planes.push({ periodizationId, enviadas: sesionesDeLosEventos(filas.map((f) => f.external_id)), ok: true });
  }
  return { ok: true, planes, aplazados: Math.max(0, todos.length - limitePlanes) };
}
