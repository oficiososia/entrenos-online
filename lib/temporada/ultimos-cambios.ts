/**
 * lib/temporada/ultimos-cambios.ts — «ÚLTIMOS CAMBIOS» POR TEMPORADA
 * (decisión 18, fase 10), la pieza pequeña que encaja con el registro
 * GENÉRICO por ámbito que construye la biblioteca (`lib/ultimos-cambios/` +
 * tabla `ultimos_cambios`, migración 20261220120000 de su rama): aquí solo
 * se dice cómo apunta la periodización SU cambio y cómo se reconoce lo que
 * hay que deshacer. La temporada entera de antes va en `temporada_instantaneas`
 * (migración 20261220150000, NO aplicada); la fila de la lista solo la apunta.
 *
 * Cuando el registro genérico esté en `main`, esto se enchufa como el ámbito
 * `periodizacion` sin cambiar de forma. Puro; lo prueba `ultimos-cambios.test.ts`.
 * Las lecturas y escrituras: `ultimos-cambios-queries.ts`; la lista:
 * `components/temporada/ultimos-cambios.tsx`.
 *
 * ── DESHACER UNO ANTIGUO DESHACE LOS DE ENCIMA ──────────────────────────────
 * Cada instantánea es la temporada ENTERA de antes de su cambio: volver a la
 * de un cambio antiguo deja la temporada como estaba antes de él, y con ello
 * deshace por fuerza todos los que vinieron después. Por eso se marcan
 * deshechos también (`aMarcarAlDeshacer`) y la lista lo avisa antes
 * (`cambiosDeLaTemporada`, `aviso`). Negarse obligaría a deshacerlos de uno en
 * uno para llegar al mismo sitio.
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

/** Días que enseña la lista (los de más de 30 se purgan al leer). */
export const DIAS_A_LA_VISTA = 7;
export const DIAS_QUE_SE_GUARDAN = 30;

/** Una fila de `ultimos_cambios` tal como se lee. */
export interface FilaDeUltimoCambio {
  id: string;
  ambito: string;
  created_at: string;
  que: string;
  donde: string | null;
  deshacer: unknown;
  deshecho_at: string | null;
}

/** Un cambio de la temporada en la lista. */
export interface CambioDeTemporada {
  id: string;
  fecha: string;
  que: string;
  donde: string | null;
  deshecho: boolean;
  /** Cambios posteriores sin deshacer que se desharían con este. */
  posteriores: number;
  aviso: string | null;
}

const deLaTemporada = (f: FilaDeUltimoCambio, planId: string) =>
  f.ambito === "periodizacion" && esDeshacerDeTemporada(f.deshacer) && f.deshacer.periodization_id === planId;

const ms = (iso: string) => new Date(iso).getTime();

/** El primer instante que se enseña (hace `DIAS_A_LA_VISTA` días). PURA. */
export function desdeCuando(ahora: Date, dias = DIAS_A_LA_VISTA): string {
  return new Date(ahora.getTime() - dias * 86_400_000).toISOString();
}

/** Los cambios de UNA temporada de los últimos 7 días, lo más nuevo arriba. PURA. */
export function cambiosDeLaTemporada(filas: readonly FilaDeUltimoCambio[], planId: string, ahora: Date): CambioDeTemporada[] {
  const desde = ms(desdeCuando(ahora));
  const suyas = filas.filter((f) => deLaTemporada(f, planId)).sort((a, b) => ms(b.created_at) - ms(a.created_at));
  return suyas
    .filter((f) => ms(f.created_at) >= desde)
    .map((f) => {
      const posteriores = f.deshecho_at ? 0 : suyas.filter((o) => !o.deshecho_at && ms(o.created_at) > ms(f.created_at)).length;
      return {
        id: f.id,
        fecha: f.created_at,
        que: f.que,
        donde: f.donde,
        deshecho: f.deshecho_at != null,
        posteriores,
        aviso:
          posteriores > 0
            ? `La temporada vuelve a como estaba antes de este cambio: se deshacen también ${posteriores === 1 ? "el cambio posterior" : `los ${posteriores} cambios posteriores`}.`
            : null,
      };
    });
}

/** Lo que se marca deshecho al deshacer `cambio`: él y los posteriores sin deshacer de su temporada. PURA. */
export function aMarcarAlDeshacer(filas: readonly FilaDeUltimoCambio[], cambio: FilaDeUltimoCambio): string[] {
  if (!esDeshacerDeTemporada(cambio.deshacer)) return [];
  const plan = cambio.deshacer.periodization_id;
  const desde = ms(cambio.created_at);
  const posteriores = filas.filter((f) => f.id !== cambio.id && !f.deshecho_at && deLaTemporada(f, plan) && ms(f.created_at) > desde).map((f) => f.id);
  return [cambio.id, ...posteriores];
}

/**
 * Los orígenes de «Rellenar la semana» que escriben en el calendario, con su
 * tipo de cambio y el texto del botón que ESCRIBE (el que confirma, no el que
 * abre): `ApuntarAlPulsar` (components/temporada/ultimos-cambios.tsx) apunta
 * el cambio al pulsarlo, antes de que su componente escriba. La IA no está: deja propuestas, no toca la temporada.
 * La Foto tampoco: su origen se quitó el 21-dic porque ninguna pantalla lo usaba.
 */
export const ORIGENES_QUE_ESCRIBEN = {
  semana_tipo: { tipo: "rellenar", detalle: "Semana tipo", boton: /^Poner(\s+\d+)?$/ },
  copiar: { tipo: "duplicar", detalle: "Copiar otra semana", boton: /^Duplicar(\s+en\s+\d+\s+semanas)?$/ },
  /** El «Duplicar semana» de la cabecera de la semana (mismo diálogo). */
  duplicar: { tipo: "duplicar", detalle: "", boton: /^Duplicar(\s+en\s+\d+\s+semanas)?$/ },
} as const satisfies Record<string, { tipo: TipoDeCambioDeTemporada; detalle: string; boton: RegExp }>;

export type OrigenQueEscribe = keyof typeof ORIGENES_QUE_ESCRIBEN;

/** ¿El botón con este texto es el que escribe en ese origen? PURA. */
export function escribeElBoton(origen: OrigenQueEscribe, texto: string | null | undefined): boolean {
  return ORIGENES_QUE_ESCRIBEN[origen].boton.test((texto ?? "").replace(/\s+/g, " ").trim());
}
