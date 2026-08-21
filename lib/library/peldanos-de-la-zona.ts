/**
 * SUS PELDAÑOS DE UNA ZONA ENTERA — el respaldo cuando una celda no da muestras.
 *
 * ── Para qué ────────────────────────────────────────────────────────────────
 * El generador copia el REPARTO de series enganchadas que él escribe en esa
 * coordenada (orden suya, 2026-08-21: *«las que mete él en esa misma
 * rejilla»*). Pero una celda con dos o tres peldaños no tiene bastante para
 * medir un reparto: su cola de tres series enganchadas es del 14%, y con cuatro
 * peldaños la resolución mínima es del 25%.
 *
 * Cuando eso pasa, la orden es clara: *«dilo y usa el de la zona; no te
 * inventes un número.»* Esto es de dónde sale el de la zona.
 *
 * ── Por qué NO se mezcla con el de la celda ─────────────────────────────────
 * Porque promediar los dos daría un reparto que no escribe nadie. O manda uno o
 * manda el otro, y `RepartoDeSeries.de` dice cuál — para que en pantalla se
 * pueda leer «esto viene de la zona, no de tu celda».
 *
 * ── PostgREST corta en 1.000 filas ─────────────────────────────────────────
 * Y no avisa. `.limit()` NO lo levanta. Se pagina con `.range()`, que es lo que
 * hace `leerPeldanosDeLaZona`; un barrido que se fiara del corte vería una
 * fracción del catálogo y de ahí saldrían cifras que parecerían buenas.
 */

import type { PeldanoSuyo } from "@/lib/library/anclas-de-celda";
import type { ClienteDeLectura } from "@/lib/library/ritmo-de-celda";
import type { DisciplineCode } from "@/lib/workouts/parser";

/** Tamaño de página. El tope de PostgREST es 1.000 y aquí no se roza a propósito. */
const PAGINA = 500;

/**
 * Cuántos peldaños como mucho se traen. No hace falta la zona entera para medir
 * un reparto de tres categorías: con 200 la resolución es del 0,5%, muy por
 * debajo de la cola del 14% que hay que conservar. El tope existe para que una
 * zona muy poblada no convierta una propuesta en un barrido.
 */
export const TOPE_PELDANOS_DE_ZONA = 200;

export interface PeldanosDeLaZona {
  peldanos: PeldanoSuyo[];
  /**
   * Vacío = ha ido bien. Con texto = la consulta FALLÓ, y quien llama tiene que
   * decirlo: «la consulta falló» jamás se sirve como «no hay peldaños».
   */
  error: string | null;
  /** De cuántos bloques distintos salen, para poder decirlo. */
  bloques: number;
}

/**
 * Los peldaños que él escribe en una (disciplina, zona), de cualquier objetivo y
 * cualquier nivel, EXCLUYENDO el bloque de la celda que se está mirando —
 * incluirlo sería contar dos veces lo que ya se ha medido y contarlo como si
 * fuera respaldo independiente.
 */
export async function leerPeldanosDeLaZona(
  supabase: ClienteDeLectura,
  disciplina: DisciplineCode,
  zona: string,
  excluirBloque: number,
): Promise<PeldanosDeLaZona> {
  const peldanos: PeldanoSuyo[] = [];
  const bloques = new Set<number>();

  for (let desde = 0; desde < TOPE_PELDANOS_DE_ZONA; desde += PAGINA) {
    const hasta = Math.min(desde + PAGINA, TOPE_PELDANOS_DE_ZONA) - 1;
    const { data, error } = await supabase
      .from("workouts")
      .select(
        "id, description, variation_index, block_id, workout_blocks!inner(disciplines!inner(code), zones!inner(code))",
      )
      .not("variation_index", "is", null)
      .neq("block_id", excluirBloque)
      .eq("workout_blocks.disciplines.code", disciplina)
      .eq("workout_blocks.zones.code", zona)
      .order("id", { ascending: true })
      .range(desde, hasta);

    if (error) {
      console.error("[leerPeldanosDeLaZona] la consulta ha fallado:", error);
      return {
        peldanos,
        bloques: bloques.size,
        error:
          `no se han podido leer tus peldaños de ${disciplina}·${zona} para sacar el reparto de series ` +
          `enganchadas de la zona`,
      };
    }

    const filas = (data ?? []) as unknown as Array<{
      description: string | null;
      block_id: number;
    }>;
    for (const f of filas) {
      const texto = (f.description ?? "").trim();
      if (texto.length === 0) continue;
      peldanos.push({ texto });
      bloques.add(f.block_id);
    }
    if (filas.length < hasta - desde + 1) break;
  }

  return { peldanos, bloques: bloques.size, error: null };
}
