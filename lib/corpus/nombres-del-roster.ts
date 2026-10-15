/**
 * LOS NOMBRES DEL ROSTER, TAPADOS — la ÚNICA anonimización de nombres del
 * corpus (§3.6.1 de docs/specs/importador-tp-atletas/propuesta.md): las
 * palabras de los nombres y apellidos de los atletas del entrenador, y el
 * cambio de cada una por «[atleta]» en un texto.
 *
 * La usan las dos salidas del corpus, con la MISMA lista y la MISMA regla:
 *   · `lib/ai/resumen-temporada-historica.ts` (títulos y descripciones ANTES de
 *     enviar al modelo; la lectura la hace `lib/corpus/resumen-core.ts` y el A/B
 *     `scripts/eval/resumen-temporada-ab.ts`);
 *   · `lib/corpus/leer.ts` (el resumen y la distancia objetivo de OTRO atleta
 *     antes de salir como precedente).
 * Antes de la integración de F4 había dos (una en cada rama, con partículas y
 * cortes de palabra distintos): un nombre podía taparse al enviar y no al
 * salir como precedente.
 *
 * La normalización es la del emparejado del importador
 * (`lib/importacion-tp/nombres.ts`): sin tildes, sin mayúsculas, sin
 * partículas. Privacidad antes que estilo: una palabra de nombre que también
 * sea palabra de entrenamiento («Mar», «Max», «San») se tapa igual; prefiere
 * un «[atleta]» de más a un nombre que salga.
 *
 * Límite conocido: el nombre de alguien que NO está en el roster (un atleta
 * que se fue, un compañero citado en una descripción) no se conoce y no se tapa.
 *
 * `palabrasDelRoster` y `taparNombres` son puras; `leerPalabrasDelRoster`
 * recibe el cliente (RLS: los atletas del entrenador) y pagina (PostgREST corta
 * en 1.000 sin avisar).
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { leerTodas } from "@/lib/actividades/leer";
import type { Database } from "@/lib/database.types";
import { palabrasDe, palabrasSignificativas } from "@/lib/importacion-tp/nombres";

/** Lo que queda donde había un nombre. */
export const MARCA_ATLETA = "[atleta]";

/** Una palabra de nombre más corta que esto no se busca: «al», «de»… romperían el texto. */
const LETRAS_MINIMAS_DE_NOMBRE = 3;

/**
 * Las palabras que identifican a los atletas del roster (nombres y apellidos,
 * sin tildes ni mayúsculas, sin partículas, de 3 letras o más). Pura.
 */
export function palabrasDelRoster(
  roster: ReadonlyArray<{ nombre: string | null; apellidos: string | null }>,
): Set<string> {
  const out = new Set<string>();
  for (const a of roster) {
    for (const p of palabrasSignificativas(`${a.nombre ?? ""} ${a.apellidos ?? ""}`)) {
      if (p.length >= LETRAS_MINIMAS_DE_NOMBRE) out.add(p);
    }
  }
  return out;
}

/** Cambia cada palabra ENTERA del roster por «[atleta]» (y una racha de ellas por UNO). Pura. */
export function taparNombres(texto: string, palabras: ReadonlySet<string>): string {
  if (!texto || palabras.size === 0) return texto;
  const cambiado = texto.replace(/[\p{L}\p{M}\p{N}]+/gu, (palabra) =>
    palabras.has(palabrasDe(palabra).join("")) ? MARCA_ATLETA : palabra,
  );
  // «Ana María Pérez» → «[atleta] [atleta] [atleta]» → «[atleta]».
  return cambiado.replace(/\[atleta\](?:[\s\-.,]+\[atleta\])+/g, MARCA_ATLETA);
}

/** Las palabras del roster del entrenador `coachId`, leídas de `athletes`. */
export async function leerPalabrasDelRoster(
  supabase: SupabaseClient<Database>,
  coachId: string,
): Promise<{ ok: true; palabras: Set<string> } | { ok: false; error: { message: string; code?: string } }> {
  const r = await leerTodas<{ first_name: string | null; last_name: string | null }>((desde, hasta) =>
    supabase
      .from("athletes")
      .select("first_name, last_name")
      .eq("coach_id", coachId)
      .order("id", { ascending: true })
      .range(desde, hasta),
  );
  if (r.error) return { ok: false, error: r.error };
  return { ok: true, palabras: palabrasDelRoster(r.filas.map((a) => ({ nombre: a.first_name, apellidos: a.last_name }))) };
}
