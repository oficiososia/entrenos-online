/**
 * DE DÓNDE SALE EL TEXTO CRUDO de un calentamiento del catálogo.
 *
 * Una pieza suya vive partida en `session_segments` (una fila por SERIE). El
 * agente necesita lo contrario: la pieza ENTERA, en una sola tira de texto y en
 * orden, porque su instrucción fue *"que entienda todo en su conjunto"*.
 *
 * ── EL SEPARADOR NO ES INOCENTE ──────────────────────────────────────────────
 * Unir con " " pega el final de una serie con la cabeza de la siguiente y crea
 * justo la ambigüedad que hay que evitar (`…-25DESC 4x200/15"` se lee como si
 * el 4x200 fuera parte del tramo anterior). Se une con " · ", que es el
 * separador que ya usa el resto del código para concatenar las series de una
 * pieza (`coachPiecesStyleBrief`), y se DECLARA que el corte lo hizo la
 * importación y no él: el texto de una serie es suyo, la frontera entre series
 * es de un script.
 *
 * SOLO LECTURA. Cero escrituras.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { mensajeYRegistro } from "@/lib/errores-registro";

type Db = SupabaseClient<Database>;

/** Cómo se pegan las series de una pieza para dárselas enteras al agente. */
export const SEPARADOR_DE_SERIES = " · ";

export interface PiezaDeCalentamiento {
  id: string;
  nombre: string | null;
  pieceKind: string | null;
  /** Cuántas veces la repitió en su histórico. */
  usosHistoricos: number | null;
  /** Las series, en orden y VERBATIM. */
  series: string[];
  /** La pieza entera, para dársela al agente de una pieza. */
  textoCrudo: string;
  /**
   * La salvedad que hay que enseñar SIEMPRE con este texto: las fronteras entre
   * series no las escribió él.
   */
  notaDeProcedencia: string;
}

/**
 * Lee una pieza de calentamiento del catálogo y la devuelve entera.
 *
 * Un error de consulta NO se devuelve como "no hay datos" (el patrón que este
 * proyecto persigue: 12 instancias catalogadas): se distingue `error` de
 * `pieza: null` con motivo.
 */
export async function cargarPiezaDeCalentamiento(
  supabase: Db,
  pieceId: string,
): Promise<{ pieza: PiezaDeCalentamiento | null; error: string | null }> {
  const { data, error } = await supabase
    .from("workout_sessions")
    .select(
      "id, name, piece_kind, historical_uses, session_segments(position, custom_description)",
    )
    .eq("id", pieceId)
    .maybeSingle();

  if (error) {
    // Este fichero ya distinguía «la consulta falló» de «no hay datos», que es
    // media batalla; la otra media es que el motivo se lea. Iba con el texto de
    // PostgREST en inglés pegado detrás y ese `error` sube tal cual al panel del
    // agente de calentamientos (`warmup-agent-actions.ts` → `{ ok:false, error }`).
    // El fichero sigue siendo de servidor: lo único que lo mira desde el cliente
    // es `import type`, que se borra al compilar.
    return {
      pieza: null,
      error: mensajeYRegistro("calentamientos.cargar_pieza", error, {
        queIntentaba: `La consulta de la pieza ${pieceId} falló`,
        contexto: { piece_id: pieceId },
      }),
    };
  }
  if (!data) {
    return { pieza: null, error: `No existe la pieza ${pieceId}.` };
  }

  const rel = data as unknown as {
    id: string;
    name: string | null;
    piece_kind: string | null;
    historical_uses: number | null;
    session_segments: Array<{ position: number; custom_description: string | null }> | null;
  };

  const series = (rel.session_segments ?? [])
    .slice()
    .sort((a, b) => a.position - b.position)
    .map((s) => s.custom_description?.trim())
    .filter((t): t is string => !!t);

  if (series.length === 0) {
    return {
      pieza: null,
      error: `La pieza ${pieceId} no tiene ninguna serie con texto: no hay nada que entender.`,
    };
  }

  return {
    pieza: {
      id: rel.id,
      nombre: rel.name,
      pieceKind: rel.piece_kind,
      usosHistoricos: rel.historical_uses,
      series,
      textoCrudo: series.join(SEPARADOR_DE_SERIES),
      notaDeProcedencia:
        `El texto de cada una de las ${series.length} serie(s) es suyo, VERBATIM. La FRONTERA entre series la puso la ` +
        `importación del histórico, no él: si una cabeza de set quedó separada de su contenido, el corte viene de ahí.`,
    },
    error: null,
  };
}
