/**
 * lib/temporada/ultimos-cambios.ts — «ÚLTIMOS CAMBIOS» POR TEMPORADA
 * (decisión 18, fase 10), la pieza pequeña que encaja con el registro
 * GENÉRICO por ámbito que construye la biblioteca (`lib/ultimos-cambios/` +
 * tabla `ultimos_cambios`, migración 20261220120000 de su rama): aquí solo
 * se dice cómo apunta la periodización SU cambio y cómo se reconoce lo que
 * hay que deshacer. La temporada entera de antes va en `temporada_instantaneas`
 * (migración 20261220140000, NO aplicada); la fila de la lista solo la apunta.
 *
 * Cuando el registro genérico esté en `main`, esto se enchufa como el ámbito
 * `periodizacion` sin cambiar de forma. Puro; lo prueba `ultimos-cambios.test.ts`.
 */

/** Los cambios de una temporada que se pueden deshacer (sustituyen a los tres deshacer de hoy). */
export const TIPOS_DE_CAMBIO_DE_TEMPORADA = ["a_mano", "rellenar", "grupo", "duplicar", "bloques", "mover_bloques"] as const;
export type TipoDeCambioDeTemporada = (typeof TIPOS_DE_CAMBIO_DE_TEMPORADA)[number];

const QUE: Record<TipoDeCambioDeTemporada, string> = {
  a_mano: "Cambio a mano",
  rellenar: "Rellenar la semana",
  grupo: "Cambio del grupo",
  duplicar: "Duplicar semana",
  bloques: "Bloques",
  mover_bloques: "Mover los bloques",
};

/** Lo que se guarda para deshacer: la instantánea y su temporada. */
export interface DeshacerDeTemporada {
  instantanea_id: string;
  periodization_id: string;
}

/** Una fila de `ultimos_cambios` (sus columnas, sin id ni fechas). */
export interface ApunteDeUltimoCambio {
  ambito: "periodizacion";
  tipo: TipoDeCambioDeTemporada;
  que: string;
  donde: string | null;
  deshacer: DeshacerDeTemporada;
}

/** El apunte de un cambio de temporada. PURA. */
export function apunteDeCambio(args: {
  tipo: TipoDeCambioDeTemporada;
  /** «Ana · Temporada 2027 · Semana 4». */
  donde: string | null;
  detalle?: string | null;
  deshacer: DeshacerDeTemporada;
}): ApunteDeUltimoCambio {
  const que = [QUE[args.tipo], args.detalle?.trim()].filter(Boolean).join(" · ").slice(0, 300);
  return { ambito: "periodizacion", tipo: args.tipo, que, donde: args.donde?.slice(0, 300) ?? null, deshacer: args.deshacer };
}

const UUID = /^[0-9a-f-]{36}$/i;

/** ¿Es `x` un deshacer de temporada válido? (lo que viene de la BD se valida antes de usar). PURA. */
export function esDeshacerDeTemporada(x: unknown): x is DeshacerDeTemporada {
  if (!x || typeof x !== "object") return false;
  const o = x as Record<string, unknown>;
  return typeof o.instantanea_id === "string" && UUID.test(o.instantanea_id) && typeof o.periodization_id === "string" && UUID.test(o.periodization_id);
}
