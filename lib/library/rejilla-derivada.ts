/**
 * LA PANTALLA DE UN NIVEL, COMO DATOS — la rejilla derivada lista para pintar.
 *
 * Qué hace: convierte lo que devuelve el motor (`derivarNivel`, P5) en lo que
 * pinta la tabla del nivel (P6, `docs/specs/rejilla-derivada/propuesta.md` §3):
 * filas = sus peldaños en SU orden (`variation_index`), los de máquina con su
 * marca; columnas −vol · −dens · tuyo · +dens · +vol. En cada casilla, la
 * derivada que va en ella (la primera del motor) con su referencia cuando
 * coincide con un peldaño suyo (`N9·#1`, o `#2` si es del mismo nivel) y, si
 * no, la marca «nueva». Una columna sin derivadas queda vacía. Puro: sin BD.
 *
 * Quién lo llama: la acción `leerRejillaDerivada`
 * (`app/(app)/library/rejilla-derivada-actions.ts`), que lee la celda con
 * `leerCeldaDerivable`, y el copiloto (`copilot-grid-actions.ts`), que le
 * describe al modelo la misma tabla que tiene él delante.
 *
 * Nada de esto se guarda: una derivada solo existe en la base si él la escribe
 * por la única puerta (`escribirPeldanoCore`, panel «Escribir un entreno»).
 */

import { leerSesion } from "@/lib/workouts/sesion-leida";
import type { CeldaDerivable } from "@/lib/library/derivar/celda";
import { esDeMaquina } from "@/lib/library/version-lineage";
import { COLUMNAS, derivarNivel, type Columna, type FilaDerivada } from "@/lib/library/derivar-nivel";

/** Las cinco columnas en el orden de la pantalla. */
export type ColumnaDeRejilla = Columna | "tuyo";
export const COLUMNAS_DE_REJILLA: readonly ColumnaDeRejilla[] = ["menos_vol", "menos_dens", "tuyo", "mas_dens", "mas_vol"];

/** Las cabeceras, tal como se leen. */
export const CABECERA_DE_COLUMNA: Readonly<Record<ColumnaDeRejilla, string>> = {
  menos_vol: "−vol",
  menos_dens: "−dens",
  tuyo: "tuyo",
  mas_dens: "+dens",
  mas_vol: "+vol",
};

/** Una derivada como se pinta y como se encadena. */
export interface CasillaDerivada {
  texto: string;
  /** El peldaño suyo con ese mismo texto: `N9·#1`, o `#2` si es del nivel que se mira. `null` = nueva. */
  ref: string | null;
  /** El `workouts.id` de ese peldaño suyo, para encadenarlo en una progresión. */
  workout_id: number | null;
  /** Su nivel. */
  nivel_ref: number | null;
  volumen: number;
  unidad: "m" | "s";
}

/** Una fila: un peldaño del nivel y sus derivadas (todas; la primera va en la casilla). */
export interface FilaDeRejilla {
  workout_id: number;
  variation_index: number;
  texto: string;
  /** No lo escribió él (`esDeMaquina`, la única definición). */
  maquina: boolean;
  /** Volumen de trabajo de su texto, o `null` si el lector no lo mide. */
  volumen: number | null;
  derivadas: Record<Columna, CasillaDerivada[]>;
}

export interface RejillaDerivadaVista {
  nivel: number;
  /** La unidad en que se cuenta el nivel: la de sus peldaños. `null` si ninguno se lee. */
  unidad: "m" | "s" | null;
  /** Peldaños con `variation_index` en el nivel (los diez del tope cuentan aquí). */
  peldanos: number;
  filas: FilaDeRejilla[];
}

/** `N9·#1`, o `#2` cuando el peldaño es del nivel que se está mirando. */
function referenciaDePeldano(donde: { nivel: number; variation_index: number }, nivelALaVista: number): string {
  return donde.nivel === nivelALaVista ? `#${donde.variation_index}` : `N${donde.nivel}·#${donde.variation_index}`;
}

/**
 * La rejilla de un nivel. `filas` se puede pasar ya derivada (la acción y los
 * tests la calculan una vez); si no, se deriva aquí con las opciones por
 * defecto del motor.
 */
export function rejillaDeNivel(
  celda: CeldaDerivable,
  nivel: number,
  filas: FilaDerivada[] = derivarNivel(celda, nivel),
): RejillaDerivadaVista {
  const idPorSitio = new Map(celda.peldanos.map((p) => [`${p.nivel}|${p.variation_index}`, p.workout_id]));
  const porId = new Map(celda.peldanos.map((p) => [p.workout_id, p]));

  const unidades = new Map<"m" | "s", number>();
  const salida: FilaDeRejilla[] = [...filas]
    .sort((a, b) => a.variation_index - b.variation_index)
    .map((f) => {
      const leida = f.texto ? leerSesion(f.texto, celda.disciplina, { zonaDeCelda: celda.zona }) : null;
      if (leida) unidades.set(leida.unidad, (unidades.get(leida.unidad) ?? 0) + 1);
      const derivadas = Object.fromEntries(
        COLUMNAS.map((col) => [
          col,
          f.derivadas[col].map<CasillaDerivada>((d) => ({
            texto: d.texto,
            ref: d.coincide_con ? referenciaDePeldano(d.coincide_con, nivel) : null,
            workout_id: d.coincide_con
              ? (idPorSitio.get(`${d.coincide_con.nivel}|${d.coincide_con.variation_index}`) ?? null)
              : null,
            nivel_ref: d.coincide_con?.nivel ?? null,
            volumen: d.volumen,
            unidad: d.unidad,
          })),
        ]),
      ) as Record<Columna, CasillaDerivada[]>;
      const fuente = porId.get(f.workout_id);
      return {
        workout_id: f.workout_id,
        variation_index: f.variation_index,
        texto: f.texto,
        maquina: esDeMaquina(fuente?.source ?? null),
        volumen: leida && leida.volumen > 0 ? leida.volumen : null,
        derivadas,
      };
    });

  const unidad = [...unidades].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  return { nivel, unidad, peldanos: salida.length, filas: salida };
}
