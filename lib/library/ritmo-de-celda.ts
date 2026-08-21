/**
 * EL RITMO DE LA ZONA PARA EL NIVEL DE UNA CELDA, en segundos por 100 m.
 *
 * ── Por qué vive AQUÍ y no dentro de una acción ────────────────────────────
 * Estuvo dentro de `app/(app)/library/cell-matrix-actions.ts`, que es un
 * fichero `"use server"`: allí no se puede exportar —todo lo que un módulo de
 * acciones exporta se convierte en una acción de servidor, y ésta recibe un
 * cliente de Supabase, que no es serializable—. El efecto es que el segundo
 * camino de la rejilla (el que ESCRIBE, `cell-matrix-write-actions.ts`) se
 * quedaba sin ritmo y pasaba `null`: sus salidas `c/…` viajaban con el piso de
 * descanso SIN comprobar, que no es lo mismo que aprobado.
 *
 * Copiarlo habría dado dos fuentes para el mismo número, y este número decide
 * dos cosas que se ven en pantalla —el piso de descanso y la SALIDA que escribe
 * cada casilla—: medir con una vara al ver y con otra al escribir es
 * exactamente la divergencia silenciosa que este dominio ya ha pagado.
 *
 * Es el ÚNICO sitio donde se deriva. Los dos caminos lo importan de aquí.
 */

import { zonePaceSecondsPer100 } from "@/lib/ai/swim/session-validity";
import type { ValorConProcedencia } from "@/lib/library/matriz-celda";
import type { DisciplineCode } from "@/lib/workouts/parser";
import type { createClient } from "@/lib/supabase/server";

/**
 * El cliente de servidor de la casa, ya resuelto. Se pide el tipo y no una
 * interfaz propia: una estructural más laxa se desincronizaría del cliente de
 * verdad en silencio, que es justo lo que este fichero existe para evitar.
 */
export type ClienteDeLectura = Awaited<ReturnType<typeof createClient>>;

/**
 * Ritmo de la zona (s/100 m) para el nivel de la celda, o `null` con el motivo
 * en el log. Solo natación: el piso de descanso es de natación, y sin piso el
 * ritmo no comprueba nada. Y `z4_pace_seconds` NO está en la misma unidad en
 * las tres disciplinas —en carrera son segundos por KILÓMETRO—, así que colar
 * ese número fuera del agua convertiría los descansos en metros disparatados.
 *
 * Es la pieza que convierte una SALIDA (`c/2'` = tiempo de ciclo) en descanso
 * real comparable con el piso. Se deriva con la misma cadena que ya usó el
 * arreglo de la familia Z3: umbral del nivel (`level_thresholds`) + banda de la
 * zona (`zone_definitions`) → `zonePaceSecondsPer100` (punto medio de la banda).
 * Si cualquiera de las dos consultas falla o falta el dato, se devuelve `null`
 * — y `construirMatrizCelda` avisa de que las salidas quedan SIN comprobar, que
 * no es lo mismo que aprobadas.
 */
export async function ritmoDeZonaParaCelda(
  supabase: ClienteDeLectura,
  bloque: { discipline_id: number; level_id: number },
  disciplina: DisciplineCode,
  zona: string,
  nivel: number,
): Promise<ValorConProcedencia<number> | null> {
  if (disciplina !== "natacion") return null;

  const [umbral, banda] = await Promise.all([
    supabase
      .from("level_thresholds")
      .select("z4_pace_seconds")
      .eq("discipline_id", bloque.discipline_id)
      .eq("level_id", bloque.level_id)
      .maybeSingle(),
    supabase
      .from("zone_definitions")
      .select("pct_low, pct_high")
      .eq("discipline_id", bloque.discipline_id)
      .eq("zone_code", zona)
      .maybeSingle(),
  ]);

  if (umbral.error) {
    console.error("[ritmoDeZonaParaCelda] fallo leyendo level_thresholds:", umbral.error);
    return null;
  }
  if (banda.error) {
    console.error("[ritmoDeZonaParaCelda] fallo leyendo zone_definitions:", banda.error);
    return null;
  }

  const umbralSegundos = umbral.data?.z4_pace_seconds ?? null;
  const pctLow = banda.data?.pct_low ?? null;
  const pctHigh = banda.data?.pct_high ?? null;

  const valor = zonePaceSecondsPer100({
    thresholdPaceSeconds: umbralSegundos,
    pctLow,
    pctHigh,
  });
  if (valor === null) return null;

  return {
    valor,
    procedencia:
      `ritmo medio de ${zona} para N${nivel}: umbral del nivel (level_thresholds.z4_pace_seconds = ` +
      `${umbralSegundos}s/100m) por la banda de la zona (zone_definitions ${pctLow}–` +
      `${pctHigh}), punto medio — la misma cadena que reconstruyó la familia Z3`,
  };
}
