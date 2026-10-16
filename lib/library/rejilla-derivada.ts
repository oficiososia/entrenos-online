/**
 * LA PANTALLA DE UN NIVEL, COMO DATOS — la rejilla derivada lista para pintar.
 *
 * Qué hace: convierte lo que devuelve el motor (`derivarNivel`, P5) en lo que
 * pinta la tabla del nivel (P6, `docs/specs/rejilla-derivada/propuesta.md` §3):
 * filas = sus peldaños en SU orden (su número en el nivel: el `variation_index`,
 * y #11… los de un segundo bloque, `segundo-bloque.ts`), los de máquina con su
 * marca; columnas −vol · −dens · tuyo · +dens · +vol. En cada casilla, la
 * derivada que va en ella (la primera del motor) con su referencia cuando
 * coincide con un peldaño guardado (`#2` si está en ESTE nivel, o `N9·#1` si es
 * uno suyo de otro) y, si no, la marca «nueva». Una columna sin derivadas queda
 * vacía. Puro: sin BD.
 *
 * ── LA REFERENCIA SALE DE TODO EL NIVEL (su decisión del 15-oct) ────────────
 * El motor solo busca entre SUS peldaños (`coincide_con`, el conjunto con el
 * que también aprende). Aquí se mira además CADA peldaño guardado del nivel,
 * sea de quien sea, por su firma exacta (`firmaExacta`, la misma con la que
 * la puerta se niega a duplicar), y ése manda: una derivada se guarda
 * en el nivel que se mira, así que lo que importa es si ya está en él. Sin
 * esto, una derivada guardada seguía diciendo «nueva», no se podía encadenar
 * en una progresión y un segundo guardado la duplicaba (la puerta,
 * `escribirPeldanoCore`, ya se niega a duplicar).
 *
 * ── LO QUE NO SE OFRECE (sus decisiones del 15-oct, 2 y 3) ──────────────────
 * Una derivada «nueva» se guarda en ESTE nivel, como variante suya; por eso
 * no se ofrece si su volumen se sale del nivel —más que el peldaño suyo más
 * grande del de arriba, o menos que el más pequeño del de abajo
 * (`fueraDelNivel`, del motor)— ni si él la ha descartado en este nivel
 * (`rejected_cell_shapes`, por su firma EXACTA, `firmaEnLaCelda`). Lo que ya está guardado (lleva
 * referencia) se enseña siempre: es suyo y se encadena. La casilla de una
 * derivada que no se ofrece la ocupa la siguiente de su columna, si la hay;
 * si no, queda vacía y muda.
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
import { firmaExacta } from "@/lib/library/firma-exacta";
import { peldanosDelNivel, type CeldaDerivable, type PeldanoDeCelda } from "@/lib/library/derivar/celda";
import { esDeMaquina } from "@/lib/library/version-lineage";
import {
  COLUMNAS,
  contextoDeCelda,
  derivarNivel,
  fueraDelNivel,
  type Columna,
  type ContextoDeCelda,
} from "@/lib/library/derivar-nivel";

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
  /** El peldaño guardado con ese mismo texto: `#2` si es del nivel que se mira (de quien sea), o `N9·#1` (suyo de otro nivel). `null` = nueva. */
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

/** Lo que se guarda en el nivel que se mira, por su firma exacta (el primero en su orden). */
function guardadosDelNivel(celda: CeldaDerivable, nivel: number): Map<string, PeldanoDeCelda> {
  const out = new Map<string, PeldanoDeCelda>();
  for (const p of peldanosDelNivel(celda, nivel)) {
    const firma = firmaEnLaCelda(celda, p.texto);
    if (firma && !out.has(firma)) out.set(firma, p);
  }
  return out;
}

/**
 * LA FIRMA EXACTA de un texto en esta celda: la clave de «Descartar». Es su
 * notación CANÓNICA (`stringifyStructure` de lo que lee el lector), así que dos
 * maneras de escribir la misma sesión (espacios, comillas, `2'` o `2’`) firman
 * igual, y cualquier cambio de descanso o de salida firma distinto.
 *
 * NO es la firma de forma de agosto (que ignoraba el tamaño del descanso y la
 * salida): su doctrina del 25-ago es que dos salidas distintas para la misma
 * pieza son A PROPÓSITO, sesiones distintas. Descartar la −dens que solo mueve
 * el descanso no puede llevarse por delante la variante con otra salida.
 * Es `firmaExacta` (`lib/library/firma-exacta.ts`): la MISMA con la que todas
 * las puertas se niegan a duplicar un peldaño en un nivel.
 */
export function firmaEnLaCelda(celda: Pick<CeldaDerivable, "disciplina" | "zona">, texto: string): string {
  return firmaExacta(texto, celda.disciplina, celda.zona);
}

/** Lo que dice el motor de un volumen que se sale del nivel, en su voz. */
function motivoFueraDelNivel(ctx: ContextoDeCelda, nivel: number, volumen: number, unidad: "m" | "s"): string | null {
  const f = fueraDelNivel(ctx, nivel, volumen, unidad);
  if (!f) return null;
  const cifra = unidad === "m" ? `${f.limite} m` : `${Math.round(f.limite / 60)}’`;
  return f.motivo === "arriba"
    ? `No cabe en N${nivel}: pasa de tu peldaño más largo de N${f.nivel} (${cifra}).`
    : `No cabe en N${nivel}: se queda por debajo de tu peldaño más corto de N${f.nivel} (${cifra}).`;
}

/**
 * ¿Cabe este texto en el nivel? La comprobación de guardar una derivada tal
 * cual (`escribirEntreno`), la misma que la rejilla aplica antes de ofrecerla.
 * `null` = cabe (o no se puede leer: entonces no se para nada).
 */
export function fueraDeSuNivel(celda: CeldaDerivable, nivel: number, texto: string): string | null {
  const s = leerSesion(texto, celda.disciplina, { zonaDeCelda: celda.zona });
  if (!s || s.volumen <= 0) return null;
  return motivoFueraDelNivel(contextoDeCelda(celda), nivel, s.volumen, s.unidad);
}

export interface OpcionesDeRejilla {
  /** Las formas descartadas en este nivel (`vetosDelNivel`). */
  vetadas?: ReadonlySet<string>;
}

/** La rejilla de un nivel, con las opciones por defecto del motor. */
export function rejillaDeNivel(
  celda: CeldaDerivable,
  nivel: number,
  opciones: OpcionesDeRejilla = {},
): RejillaDerivadaVista {
  const ctx = contextoDeCelda(celda);
  const vetadas = opciones.vetadas ?? new Set<string>();
  const filas = derivarNivel(celda, nivel, {}, ctx);
  const idPorSitio = new Map(celda.peldanos.map((p) => [`${p.nivel}|${p.variation_index}`, p.workout_id]));
  const porId = new Map(celda.peldanos.map((p) => [p.workout_id, p]));
  const enEsteNivel = guardadosDelNivel(celda, nivel);

  const unidades = new Map<"m" | "s", number>();
  const salida: FilaDeRejilla[] = [...filas]
    .sort((a, b) => a.variation_index - b.variation_index)
    .map((f) => {
      const leida = f.texto ? leerSesion(f.texto, celda.disciplina, { zonaDeCelda: celda.zona }) : null;
      if (leida) unidades.set(leida.unidad, (unidades.get(leida.unidad) ?? 0) + 1);
      const derivadas = Object.fromEntries(
        COLUMNAS.map((col) => [
          col,
          f.derivadas[col].map<CasillaDerivada>((d) => {
            const aqui = enEsteNivel.get(firmaEnLaCelda(celda, d.texto)) ?? null;
            const donde = aqui ? { nivel, variation_index: aqui.variation_index } : d.coincide_con;
            return {
              texto: d.texto,
              ref: donde ? referenciaDePeldano(donde, nivel) : null,
              workout_id: aqui
                ? aqui.workout_id
                : donde
                  ? (idPorSitio.get(`${donde.nivel}|${donde.variation_index}`) ?? null)
                  : null,
              nivel_ref: donde?.nivel ?? null,
              volumen: d.volumen,
              unidad: d.unidad,
            };
          }).filter((c) => {
            if (c.ref) return true; // ya guardado: se enseña siempre
            if (motivoFueraDelNivel(ctx, nivel, c.volumen, c.unidad)) return false;
            if (vetadas.size > 0) {
              if (vetadas.has(firmaEnLaCelda(celda, c.texto))) return false;
            }
            return true;
          }),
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
