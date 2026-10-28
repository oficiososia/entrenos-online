import "server-only";

/**
 * TRAER DE intervals.icu LO QUE EL ATLETA HA ENTRENADO, desde la app del
 * ENTRENADOR: `GET /api/v1/athlete/{id}/activities` con la mejor credencial
 * que haya (`resolveIcuCredential`: el token del atleta si lo dio; si no, la
 * clave del entrenador, que vale hoy para todo atleta que le haya aceptado
 * como coach ALLÍ — el OAuth sigue sin alta).
 *
 * Lo traído se guarda en `intervals_activities` (`store.ts`) y, a partir de
 * ahí, lo cuenta
 * TODO lo que lee actividades — PMC/CTL, la tabla de volúmenes «Carga», el
 * resumen de la semana del calendario —, porque todos leen por
 * `leerActividades` (lib/actividades/leer.ts), que funde intervals.icu con lo
 * importado de TrainingPeaks. Esta traída NO suma nada en ningún lector: solo
 * llena la tabla.
 *
 * Dos reglas de aquí:
 *  · **Lo que a intervals.icu le llegó de Strava no se guarda** (`source:
 *    "STRAVA"`, `esDeStrava`): su API no los da enteros (devuelve un
 *    esqueleto) y son datos de Strava por otra puerta: Strava se retiró del
 *    producto el 24-oct-2026 por su licencia.
 *  · **La carga**: al terminar —después del detalle, para que entren los
 *    streams recién traídos— se recalcula la carga NUESTRA de la ventana (TSS,
 *    ECO y, si no hay TSS, su motivo) sobre las actividades YA fundidas
 *    (`backfillTssForAthlete`). Nunca la carga de intervals.icu
 *    (`icu_training_load`, 28-oct-2026). Ninguna regla nueva de carga aquí.
 *
 *  · **El detalle**: de las más recientes que aún no lo tienen, sus streams y
 *    vueltas (`detalle.ts`, dos llamadas por actividad, `DETALLE_POR_TRAIDA`
 *    como mucho): de ahí salen la curva de potencia y los picos.
 *
 * La llama `traerActividadesIcu` (`app/(app)/athletes/[id]/conexiones-actions.ts`),
 * el botón «Traer actividades» de la tarjeta de intervals.icu de la ficha, CON
 * la sesión del entrenador. El cron y el webhook, que no tienen sesión, van por
 * `traida-automatica.ts`.
 */

import { fetchIcuActivities, type IcuActividadTraida } from "@/lib/intervals/activities";
import type { IcuCredential } from "@/lib/intervals/auth";
import { traerDetalleIcu } from "@/lib/intervals/detalle";
import type { IcuErrorReason } from "@/lib/intervals/http";
import { guardarActividadesIcu, idsSinStreams } from "@/lib/intervals/store";
import type { ClienteActividades } from "@/lib/actividades/leer";
import { backfillTssForAthlete } from "@/lib/actividades/metrics-backfill";

/** Cuántas actividades recientes, como mucho, piden además su detalle en una traída. */
export const DETALLE_POR_TRAIDA = 20;

/** Días hacia atrás por defecto: un mesociclo largo y su comparación con el anterior. */
export const DIAS_POR_DEFECTO = 90;
/** Tope de la ventana: su API devuelve la lista entera de golpe, sin paginar. */
export const DIAS_MAXIMOS = 400;

/** Los `source` de intervals.icu cuyo dato ES de Strava (su enumerado: `STRAVA`). */
export const ORIGENES_STRAVA: readonly string[] = ["STRAVA"];

/**
 * ¿Le llegó a intervals.icu desde Strava? Es la ÚNICA puerta que lo decide:
 * lo que llega así no se guarda (ni por el botón, ni por el cron, ni por el webhook), y
 * por eso la lectura (`lib/actividades/`) no tiene que filtrarlo.
 */
export function esDeStrava(t: { fila: { source: string | null } }): boolean {
  return ORIGENES_STRAVA.includes((t.fila.source ?? "").trim().toUpperCase());
}

/** La ventana `[oldest, newest]` en días de calendario (UTC), ambos incluidos. */
export function ventanaDeDias(hoy: Date, dias: number = DIAS_POR_DEFECTO): { oldest: string; newest: string } {
  const n = Math.min(Math.max(Math.round(Number.isFinite(dias) ? dias : DIAS_POR_DEFECTO), 1), DIAS_MAXIMOS);
  const desde = new Date(hoy.getTime() - n * 86_400_000);
  return { oldest: desde.toISOString().slice(0, 10), newest: hoy.toISOString().slice(0, 10) };
}

export type ResultadoTraida =
  | {
      ok: true;
      ventana: { oldest: string; newest: string };
      /** Las que devolvió su API. */
      recibidas: number;
      /** De esas, las que le llegaron de Strava y no se guardan. */
      deStrava: number;
      /** Guardadas (nuevas o actualizadas). */
      guardadas: number;
      /** Actividades a las que se les trajo el detalle (streams y vueltas). */
      conDetalle: number;
      /** Actividades a las que se les recalculó el TSS. */
      tssRecalculado: number;
    }
  | { ok: false; reason: IcuErrorReason | "bd"; message: string };

/** La frase para el entrenador. Pura. */
export function fraseDeLaTraida(r: ResultadoTraida): string {
  if (!r.ok) return r.message;
  if (r.recibidas === 0) return "intervals.icu no tiene actividades suyas en los últimos días.";
  const partes = [`${r.guardadas} ${r.guardadas === 1 ? "actividad traída" : "actividades traídas"}`];
  if (r.deStrava > 0) partes.push(`${r.deStrava} le llegaron de Strava y no se guardan`);
  const cola = r.guardadas > 0 ? " Ya cuentan en su carga." : "";
  return `${partes.join(" · ")}.${cola}`;
}

export interface DepsTraida {
  supabase: ClienteActividades;
  fetchImpl?: typeof fetch;
  /** El recálculo del TSS de la ventana; por defecto `backfillTssForAthlete`. */
  recalcularTss?: (desde: string) => Promise<{ updated: number }>;
  hoy?: Date;
}

/**
 * Trae, enlaza, guarda y recalcula la carga de un atleta. Nunca lanza: todo
 * fallo sale como resultado con su frase.
 */
export async function traerActividadesDelAtleta(
  deps: DepsTraida,
  input: { athleteId: string; icuAthleteId: string; credential: IcuCredential; dias?: number },
): Promise<ResultadoTraida> {
  const { supabase } = deps;
  const ventana = ventanaDeDias(deps.hoy ?? new Date(), input.dias);

  const traida = await fetchIcuActivities({
    icuAthleteId: input.icuAthleteId,
    athleteId: input.athleteId,
    credential: input.credential,
    oldest: ventana.oldest,
    newest: ventana.newest,
    fetchImpl: deps.fetchImpl,
  });
  if (!traida.ok) return { ok: false, reason: traida.reason, message: traida.message };

  const propias = traida.data.filter((t) => !esDeStrava(t));
  const deStrava = traida.data.length - propias.length;

  const guardado = await guardarActividadesIcu(supabase, propias);
  if (!guardado.ok) {
    return { ok: false, reason: "bd", message: `No se han podido guardar: ${guardado.message ?? "fallo de la base"}.` };
  }

  // El detalle (streams y vueltas) de las más recientes que aún no lo tienen.
  let conDetalle = 0;
  if (!guardado.sinMigracion && propias.length > 0) {
    const recientes = [...propias]
      .sort((a, b) => b.fila.start_date_local.localeCompare(a.fila.start_date_local))
      .map((t) => t.fila.id);
    const pendientes = (await idsSinStreams(supabase, recientes)).slice(0, DETALLE_POR_TRAIDA);
    for (let i = 0; i < pendientes.length; i += 4) {
      const tanda = await Promise.all(
        pendientes
          .slice(i, i + 4)
          .map((id) => traerDetalleIcu({ supabase, icuActivityId: id, credential: input.credential, fetchImpl: deps.fetchImpl })),
      );
      conDetalle += tanda.filter((r) => r.ok && r.streams).length;
    }
  }

  let tssRecalculado = 0;
  if (propias.length > 0) {
    const recalcular =
      deps.recalcularTss ??
      ((desde: string) => backfillTssForAthlete(supabase, input.athleteId, { forceAll: true, desde }));
    try {
      tssRecalculado = (await recalcular(ventana.oldest)).updated;
    } catch (e) {
      // Lo traído ya está guardado, pero sin carga nuestra hasta recalcular:
      // el recálculo se puede repetir con «Recalcular TSS».
      console.error("[icu.traer] recálculo del TSS", e);
    }
  }

  return {
    ok: true,
    ventana,
    recibidas: traida.data.length,
    deStrava,
    guardadas: propias.length,
    conDetalle,
    tssRecalculado,
  };
}
