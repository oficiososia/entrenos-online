/**
 * por-mesociclo.ts — LA TÉCNICA DE NATACIÓN DEL GRUPO, POR MESOCICLO, lo puro
 * (decisión del entrenador, 18-oct-2026): cambiar un mesociclo no afecta a los
 * anteriores y queda guardado cómo organizó cada uno.
 *
 * El modelo:
 *   · la BASE es lo de la pestaña Grupo («Temporada»): la técnica del grupo
 *     (`athlete_groups.tecnica_natacion`);
 *   · cada mesociclo del plan del grupo puede tener la SUYA; si no, HEREDA la
 *     base. «Usar la de la temporada» la quita y vuelve a heredar.
 *   · una propia puede estar VACÍA (técnica sin nada): por eso se distingue
 *     `null` (hereda) de `{ valor: null }` (propia vacía).
 *
 * La SEMANA TIPO por mesociclo que vivía aquí (días de larga y calidad) se
 * sustituyó el 19-oct-2026 por la MINI SEMANA del bloque, para grupo y atleta:
 * lib/periodization/mini-semana.ts (y su `-queries.ts`).
 *
 *   · `mesocicloDeLaFecha` — el mesociclo en el que cae un día;
 *   · `tecnicaQueRige` — lo que rige en un mesociclo (o en la fecha, con
 *     `…EnLaFecha`): la suya si es propia, si no la base;
 *   · `etiquetaDelMesociclo` — el texto de su chip («Bloque 2 · 3 nov – 30 nov»).
 *
 * Lo usan `por-mesociclo-queries.ts` (lectura y escritura), Swim Pro
 * (`leerTecnicaDelTurno`, lib/athletes/tecnica-natacion-queries.ts) y la
 * tarjeta de la pestaña Grupo (`components/grupos/tecnica-del-grupo-card.tsx`,
 * con `components/grupos/selector-de-mesociclo.tsx`).
 */

import type { TecnicaNatacion } from "@/lib/athletes/tecnica-natacion";
import { formatShortDate } from "@/lib/periodization/utils";

/** Un mesociclo del plan del grupo, con lo que tenga propio. */
export interface MesocicloDelGrupo {
  id: string;
  /** 0, 1, 2…: su orden en el plan. */
  orden: number;
  /** El nombre u objetivo que le puso el entrenador en el mapa (`coach_block_objective`), si lo hay. */
  nombre: string | null;
  inicio: string;
  fin: string;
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

/** «Bloque 2 · 3 nov – 30 nov» (o el nombre que le puso el entrenador). PURA. */
export function etiquetaDelMesociclo(m: Pick<MesocicloDelGrupo, "orden" | "nombre" | "inicio" | "fin">): {
  nombre: string;
  fechas: string;
} {
  const nombre = m.nombre?.trim() || `Bloque ${m.orden + 1}`;
  return { nombre, fechas: `${formatShortDate(m.inicio)} – ${formatShortDate(m.fin)}` };
}
