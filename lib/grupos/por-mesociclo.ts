/**
 * por-mesociclo.ts — LA SEMANA TIPO Y LA TÉCNICA DE NATACIÓN DEL GRUPO, POR
 * MESOCICLO, lo puro (decisión del entrenador, 18-oct-2026): cambiar un
 * mesociclo no afecta a los anteriores y queda guardado cómo organizó cada uno.
 *
 * El modelo:
 *   · la BASE es lo de la pestaña Grupo («Temporada»): la semana tipo del plan
 *     del grupo (`periodization_day_preferences`) y la técnica del grupo
 *     (`athlete_groups.tecnica_natacion`);
 *   · cada mesociclo del plan del grupo puede tener la SUYA; si no, HEREDA la
 *     base. Se vuelve propia con el PRIMER TOQUE en ese mesociclo: se copia la
 *     base y el cambio se aplica sobre la copia (nunca se tocan la base ni
 *     otros mesociclos). «Usar la de la temporada» la quita y vuelve a heredar.
 *   · una propia puede estar VACÍA (semana tipo sin días, técnica sin nada):
 *     por eso cada mesociclo lleva su marca de «propia», no se deduce de que
 *     haya o no datos.
 *
 *   · `mesocicloDeLaFecha` — el mesociclo en el que cae un día;
 *   · `semanaTipoQueRige` / `tecnicaQueRige` — lo que rige en un mesociclo (o
 *     en la fecha, con `…EnLaFecha`): la suya si es propia, si no la base;
 *   · `primerToqueDeLaSemanaTipo` — el gesto de un chip en un mesociclo: si
 *     aún hereda, sobre una copia de la base (`alternarDia`, el MISMO gesto de
 *     la base) y dice qué copiar antes de aplicar el gesto;
 *   · `etiquetaDelMesociclo` — el texto de su chip («Bloque 2 · 3 nov – 30 nov»).
 *
 * Lo usan `por-mesociclo-queries.ts` (lectura y escritura), el «＋» del grupo
 * (`cargarSemanaTipoDelDia`, lib/periodization/sugeridor-de-huecos-datos.ts),
 * Swim Pro (`leerTecnicaDelTurno`, lib/athletes/tecnica-natacion-queries.ts) y
 * las tarjetas de la pestaña Grupo (`components/grupos/semana-tipo-card.tsx`,
 * `components/grupos/tecnica-del-grupo-card.tsx`).
 */

import type { TecnicaNatacion } from "@/lib/athletes/tecnica-natacion";
import type { DayPreferenceItem, SlotKind } from "@/lib/periodization/day-preferences";
import { formatShortDate } from "@/lib/periodization/utils";
import { alternarDia } from "./semana-tipo-del-grupo";

/** Un mesociclo del plan del grupo, con lo que tenga propio. */
export interface MesocicloDelGrupo {
  id: string;
  /** 0, 1, 2…: su orden en el plan. */
  orden: number;
  /** El nombre u objetivo que le puso el entrenador en el mapa (`coach_block_objective`), si lo hay. */
  nombre: string | null;
  inicio: string;
  fin: string;
  /** `true` = tiene semana tipo propia (aunque esté vacía); `false` = hereda la base. */
  semanaTipoPropia: boolean;
  /** Los días de su semana tipo propia (vacío si hereda). */
  prefs: DayPreferenceItem[];
  /** `null` = hereda la técnica del grupo; si no, la suya (`valor` null = propia vacía). */
  tecnica: { valor: TecnicaNatacion | null } | null;
}

/** De dónde sale lo que rige: de la temporada (la base) o del mesociclo. */
export type Origen = "temporada" | "mesociclo";

/** El mesociclo en el que cae `fecha` (YYYY-MM-DD), o `null`. PURA. */
export function mesocicloDeLaFecha<M extends Pick<MesocicloDelGrupo, "inicio" | "fin">>(
  mesos: readonly M[],
  fecha: string,
): M | null {
  return mesos.find((m) => m.inicio <= fecha && fecha <= m.fin) ?? null;
}

/** La semana tipo que rige en el mesociclo `meso` (sin mesociclo: la base). PURA. */
export function semanaTipoQueRige(
  base: readonly DayPreferenceItem[],
  meso: Pick<MesocicloDelGrupo, "semanaTipoPropia" | "prefs"> | null | undefined,
): { prefs: DayPreferenceItem[]; origen: Origen } {
  if (meso?.semanaTipoPropia) return { prefs: [...meso.prefs], origen: "mesociclo" };
  return { prefs: [...base], origen: "temporada" };
}

/** La semana tipo que rige el día `fecha`. PURA. */
export function semanaTipoQueRigeEnLaFecha(
  base: readonly DayPreferenceItem[],
  mesos: readonly MesocicloDelGrupo[],
  fecha: string,
): { prefs: DayPreferenceItem[]; origen: Origen } {
  return semanaTipoQueRige(base, mesocicloDeLaFecha(mesos, fecha));
}

/** La técnica que rige en el mesociclo `meso` (sin mesociclo, o si hereda: la del grupo). PURA. */
export function tecnicaQueRige(
  base: TecnicaNatacion | null,
  meso: Pick<MesocicloDelGrupo, "tecnica"> | null | undefined,
): { tecnica: TecnicaNatacion | null; origen: Origen } {
  if (meso?.tecnica) return { tecnica: meso.tecnica.valor, origen: "mesociclo" };
  return { tecnica: base, origen: "temporada" };
}

/** La técnica que rige el día `fecha`. PURA. */
export function tecnicaQueRigeEnLaFecha(
  base: TecnicaNatacion | null,
  mesos: readonly MesocicloDelGrupo[],
  fecha: string,
): { tecnica: TecnicaNatacion | null; origen: Origen } {
  return tecnicaQueRige(base, mesocicloDeLaFecha(mesos, fecha));
}

export type PrimerToque =
  | {
      ok: true;
      /** Lo que hay que copiar de la base ANTES del gesto (`null` = ya era propia, no se copia nada). */
      copia: DayPreferenceItem[] | null;
      /** Cómo queda la semana tipo del mesociclo tras el gesto. */
      prefs: DayPreferenceItem[];
      activar: boolean;
    }
  | { ok: false; motivo: "tope" };

/**
 * Tocar el chip (disciplina, tipo, día) en un mesociclo. PURA.
 *  · si ya es propia, el gesto va sobre lo suyo;
 *  · si hereda, sobre una COPIA de la base (lo que pintaba la tarjeta), y esa
 *    copia es lo que hay que guardar primero. La base no se toca.
 */
export function primerToqueDeLaSemanaTipo(
  base: readonly DayPreferenceItem[],
  meso: Pick<MesocicloDelGrupo, "semanaTipoPropia" | "prefs">,
  gesto: { disciplina: string; tipo: SlotKind; dia: number },
): PrimerToque {
  const copia = meso.semanaTipoPropia ? null : base.map((p) => ({ ...p }));
  const r = alternarDia(copia ?? meso.prefs, gesto);
  if (!r.ok) return r;
  return { ok: true, copia, prefs: r.prefs, activar: r.activar };
}

/** «Bloque 2 · 3 nov – 30 nov» (o el nombre que le puso el entrenador). PURA. */
export function etiquetaDelMesociclo(m: Pick<MesocicloDelGrupo, "orden" | "nombre" | "inicio" | "fin">): {
  nombre: string;
  fechas: string;
} {
  const nombre = m.nombre?.trim() || `Bloque ${m.orden + 1}`;
  return { nombre, fechas: `${formatShortDate(m.inicio)} – ${formatShortDate(m.fin)}` };
}
