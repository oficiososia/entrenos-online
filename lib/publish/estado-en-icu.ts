/**
 * EL ESTADO DE CADA SESIÓN EN INTERVALS.ICU — publicada, cambiada, pendiente
 * o con error. PURO (sin red, sin BD).
 *
 * No se guarda en nuestra base: se LEE de intervals.icu (sus eventos de la
 * semana, `GET /api/v1/athlete/{id}/events.json`) y se compara con lo que
 * publicaríamos AHORA. Así el estado no puede mentir por desfase: si él cambió
 * la sesión después de publicarla, sale «cambiada» aunque nadie lo apuntara; y
 * si el reloj la rechazó, su campo `push_errors` lo dice («error»).
 *
 *  · `publicada` — está, con el mismo título y la misma descripción.
 *  · `cambiada`  — está, pero lo nuestro ya no es lo que hay allí: republicar.
 *  · `pendiente` — no está.
 *  · `error`     — intervals.icu no la pudo mandar a un reloj (`push_errors`),
 *    o no se pudo componer aquí (lo pone quien llama).
 */

import { asignacionDeExternalId, type IcuEvent } from "@/lib/publish/icu-payload";

export type EstadoEnIcu =
  | { estado: "publicada" }
  | { estado: "cambiada" }
  | { estado: "pendiente" }
  | { estado: "error"; motivo: string };

/** Lo que leemos de un evento suyo (`Event` de su OpenAPI): solo lo que se compara. */
export interface EventoDeIcu {
  /** Su id de evento (para quitar los nuestros que sobran, `sobrantes-en-icu.ts`). */
  id?: number | string | null;
  start_date_local?: string | null;
  external_id?: string | null;
  name?: string | null;
  description?: string | null;
  push_errors?: ReadonlyArray<{ service?: string | null; message?: string | null }> | null;
}

/** Su servicio en palabras del entrenador. */
function servicio(s: string | null | undefined): string {
  const t = (s ?? "").toLowerCase();
  if (t.includes("garmin")) return "Garmin";
  if (t.includes("wahoo")) return "Wahoo";
  if (t.includes("coros")) return "COROS";
  if (t.includes("suunto")) return "Suunto";
  if (t.includes("zwift")) return "Zwift";
  return s?.trim() || "el reloj";
}

/** Espacios de los extremos y finales de línea normalizados: su API puede devolver `\r\n`. */
function normal(t: string | null | undefined): string {
  return (t ?? "").replace(/\r\n/g, "\n").trim();
}

/** El estado de UNA sesión nuestra frente a lo que hay en su calendario. */
export function estadoDeUnaSesion(nuestro: IcuEvent, suyo: EventoDeIcu | undefined): EstadoEnIcu {
  if (!suyo) return { estado: "pendiente" };
  const fallo = (suyo.push_errors ?? []).find((e) => e && (e.message || e.service));
  if (fallo) {
    return { estado: "error", motivo: `${servicio(fallo.service)}: ${fallo.message?.trim() || "no la aceptó"}` };
  }
  const igual = normal(suyo.name) === normal(nuestro.name) && normal(suyo.description) === normal(nuestro.description);
  return igual ? { estado: "publicada" } : { estado: "cambiada" };
}

/**
 * El estado de cada sesión de la semana, por `external_id`. Las sesiones sin
 * nada que publicar no salen (no hay evento nuestro con que comparar).
 */
export function estadosDeLaSemana(
  nuestros: ReadonlyArray<IcuEvent>,
  suyos: ReadonlyArray<EventoDeIcu>,
): Map<string, EstadoEnIcu> {
  const porId = new Map<string, EventoDeIcu>();
  for (const e of suyos) if (e.external_id) porId.set(e.external_id, e);
  return new Map(nuestros.map((n) => [n.external_id, estadoDeUnaSesion(n, porId.get(n.external_id))]));
}

/** Cuál pesa más al juntar los tramos de un brick: el peor manda. */
const PESO: Record<EstadoEnIcu["estado"], number> = { publicada: 0, cambiada: 1, pendiente: 2, error: 3 };

/**
 * Los estados por `external_id` → por id de asignación. Un brick viaja en
 * varios eventos (`eo-<id>-t1`, `-t2`…, P2-6): su sesión queda con el PEOR de
 * sus tramos (un tramo con error es la sesión con error). Los ids que no son
 * nuestros se dejan fuera.
 */
export function estadosPorAsignacion(estados: Iterable<[string, EstadoEnIcu]>): Record<string, EstadoEnIcu> {
  const out: Record<string, EstadoEnIcu> = {};
  for (const [externo, e] of estados) {
    const a = asignacionDeExternalId(externo);
    if (!a) continue;
    const previo = out[a.assignmentId];
    if (!previo || PESO[e.estado] > PESO[previo.estado]) out[a.assignmentId] = e;
  }
  return out;
}

/** «5 publicadas · 1 cambiada · 1 pendiente · 1 con error», sin los ceros. */
export function resumenDeEstados(estados: Iterable<EstadoEnIcu>): string {
  const cuenta = { publicada: 0, cambiada: 0, pendiente: 0, error: 0 };
  for (const e of estados) cuenta[e.estado]++;
  const partes: string[] = [];
  if (cuenta.publicada) partes.push(`${cuenta.publicada} ${cuenta.publicada === 1 ? "publicada" : "publicadas"}`);
  if (cuenta.cambiada) partes.push(`${cuenta.cambiada} ${cuenta.cambiada === 1 ? "cambiada" : "cambiadas"}`);
  if (cuenta.pendiente) partes.push(`${cuenta.pendiente} ${cuenta.pendiente === 1 ? "pendiente" : "pendientes"}`);
  if (cuenta.error) partes.push(`${cuenta.error} con error`);
  return partes.join(" · ");
}
