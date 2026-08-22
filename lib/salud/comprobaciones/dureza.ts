/**
 * LA DUREZA POR LA QUE EL PLAN ELIGE — clase `lectura`: cuesta tiempo, no
 * dinero.
 *
 * ── Qué caza ────────────────────────────────────────────────────────────────
 * El plan elige el peldaño de una celda por su dureza guardada
 * (`workouts.hardness`). Si esa cifra miente, el plan elige mal y nada lo dice:
 * el entreno sale, se ve razonable, y va a la semana equivocada.
 *
 * Se comprueba lo único que se puede comprobar sin volver a medir: que la cifra
 * guardada **no se contradiga con la estructura de la que salió**.
 *
 *  1. **Dureza máxima con la estructura repitiendo.** `hardness` en su tope
 *     significa una sola pieza continua sin descanso. Si la estructura tiene un
 *     `repeat` de más de una vuelta, eso no puede ser: son N trozos, no uno.
 *     Muestras reales de hoy: `6x8’ PZ4, subiendo puerto` guardado como el
 *     entreno más duro posible.
 *  2. **Piezas guardadas = 1 con la estructura repitiendo.** La misma
 *     contradicción sin exigir que la dureza esté en el tope: es la causa, y
 *     la dureza máxima es solo su consecuencia más cara.
 *  3. **Peldaños sin dureza medida.** El plan no puede elegirlos por dureza.
 *     No es un fallo por sí solo, pero si sube, sube el trozo del catálogo al
 *     que el motor es ciego.
 *
 * ── Lo que esta comprobación NO hace, a propósito ───────────────────────────
 * NO vuelve a medir la dureza para compararla con la guardada. Volver a
 * medirla exige reproducir exactamente los parámetros con que la persistió su
 * camino (`cellZone`, `swimPaceSecondsPer100`), y equivocarse en uno marcaría
 * el catálogo entero como caducado. Un aviso que se equivoca en masa deja de
 * mirarse. Aquí solo se afirma lo que no puede ser falso: la estructura
 * repite y la cifra dice que no.
 *
 * SOLO LECTURA.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Step, WorkoutStructure } from "@/lib/workouts/structure";

import type { Medida } from "../tipos";
import { traerTodo } from "./catalogo";

/** `hardness` guardado con float: se compara con holgura, no con `=== 1`. */
const TOPE = 0.9995;

interface FilaDeDureza {
  id: number;
  description: string | null;
  structure: unknown;
  hardness: number | null;
  pieces: number | null;
}

/** ¿La estructura repite un bloque más de una vez? */
export function estructuraRepite(bruta: unknown): boolean {
  const st = bruta as WorkoutStructure | null;
  if (!st || !Array.isArray(st.steps)) return false;
  const anda = (steps: readonly Step[]): boolean => {
    for (const s of steps) {
      if (s.type === "repeat" && (s.reps ?? 1) > 1) return true;
      if (s.children && anda(s.children)) return true;
    }
    return false;
  };
  return anda(st.steps);
}

export async function medirDureza(db: SupabaseClient): Promise<Medida[]> {
  const { filas } = await traerTodo<FilaDeDureza>(
    "entrenos con su dureza",
    (desde, hasta) =>
      db
        .from("workouts")
        .select("id, description, structure, hardness, pieces")
        .order("id", { ascending: true })
        .range(desde, hasta) as unknown as PromiseLike<{ data: unknown; error: unknown }>,
    () =>
      db.from("workouts").select("*", { count: "exact", head: true }) as unknown as PromiseLike<{
        count: number | null;
        error: unknown;
      }>,
  );

  if (filas.length === 0) {
    throw new Error("no se ha leído ni un entreno — el barrido está roto, no el catálogo");
  }

  const TODOS = { n: filas.length, que: "entrenos del catálogo" };

  const repiten = filas.filter((f) => estructuraRepite(f.structure));
  const durezaMaxFalsa = repiten.filter((f) => (f.hardness ?? 0) >= TOPE);
  const piezasFalsas = repiten.filter((f) => f.pieces === 1);
  const sinDureza = filas.filter((f) => f.hardness == null);

  const muestra = (fs: readonly FilaDeDureza[]) =>
    fs.slice(0, 12).map((f) => `#${f.id} · dureza ${f.hardness ?? "—"} · piezas ${f.pieces ?? "—"} · ${(f.description ?? "").slice(0, 60)}`);

  return [
    {
      clave: "dureza-maxima-siendo-series",
      titulo: "Entrenos con la dureza al tope siendo series",
      n: durezaMaxFalsa.length,
      poblacion: {
        n: repiten.length,
        que: "entrenos cuya estructura repite un bloque más de una vez",
      },
      unidad: "entrenos",
      mejor: "menos",
      deberia: 0,
      muestras: muestra(durezaMaxFalsa),
    },
    {
      clave: "piezas-guardadas-a-uno",
      titulo: "Guardados como una sola pieza aunque la estructura repite",
      n: piezasFalsas.length,
      poblacion: {
        n: repiten.length,
        que: "entrenos cuya estructura repite un bloque más de una vez",
      },
      unidad: "entrenos",
      mejor: "menos",
      deberia: 0,
      muestras: muestra(piezasFalsas),
    },
    {
      clave: "sin-dureza-medida",
      titulo: "Entrenos por los que el plan no puede elegir",
      n: sinDureza.length,
      poblacion: TODOS,
      unidad: "entrenos",
      mejor: "menos",
      deberia: null,
      muestras: muestra(sinDureza),
    },
  ];
}
