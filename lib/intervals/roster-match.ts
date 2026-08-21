/**
 * Emparejar un atleta NUESTRO con su cuenta de intervals.icu. PURO.
 *
 * De dónde sale la lista: `GET /api/v1/athletes` — "List athletes the caller is
 * following or coaching, including the caller". Es decir, todos los que ya han
 * aceptado al entrenador allí. Su spec avisa de algo importante: **ese endpoint
 * NO admite bearer token, exige la clave del entrenador**. Es, por tanto, lo
 * contrario del OAuth: funciona hoy y no depende de ningún alta.
 *
 * Por qué importa: hasta ahora el id de intervals.icu había que PEDÍRSELO al
 * atleta y pegarlo a mano en su ficha. Un dato copiado a mano es un dato que
 * alguien teclea mal, y cuando se teclea mal la publicación falla con un 404
 * que parece otra cosa. Si su cuenta ya está en la lista del entrenador, la app
 * puede encontrarla sola.
 *
 * El email es la clave de emparejado porque es lo único que existe en los dos
 * lados y no se repite. El nombre NO vale: «Miguel Benito» y «Miguel B.» son la
 * misma persona y `Miguel García` no, y ninguna heurística de nombres acierta
 * siempre. Antes de adivinar mal, esto prefiere no emparejar.
 */

/** Lo que nos interesa de un atleta de la lista de intervals.icu. */
export interface IcuRosterEntry {
  id: string;
  name: string | null;
  email: string | null;
}

export type EmparejadoIcu =
  | { estado: "encontrado"; entry: IcuRosterEntry }
  /** Está en la lista más de una vez con ese email: no se elige por nosotros. */
  | { estado: "ambiguo"; candidatos: IcuRosterEntry[] }
  /** No está: o no ha aceptado al entrenador, o usa otro email allí. */
  | { estado: "no-encontrado" }
  /** No podemos ni intentarlo: nuestro atleta no tiene email. */
  | { estado: "sin-email" };

function normalizar(email: string | null | undefined): string | null {
  const e = (email ?? "").trim().toLowerCase();
  return e.length > 0 ? e : null;
}

/**
 * Busca a un atleta nuestro en la lista de intervals.icu por email.
 *
 * Devuelve un estado y no un `IcuRosterEntry | null` a propósito: «no está en
 * tu lista» y «hay dos con ese email» piden mensajes distintos, y aplanarlos a
 * `null` obligaría a la interfaz a inventarse cuál es.
 */
export function buscarEnRosterIcu(
  emailDelAtleta: string | null | undefined,
  roster: readonly IcuRosterEntry[],
): EmparejadoIcu {
  const email = normalizar(emailDelAtleta);
  if (!email) return { estado: "sin-email" };

  const candidatos = roster.filter((r) => normalizar(r.email) === email);
  if (candidatos.length === 0) return { estado: "no-encontrado" };
  if (candidatos.length > 1) return { estado: "ambiguo", candidatos };
  return { estado: "encontrado", entry: candidatos[0] };
}

/** Mensaje único para cada desenlace, para que la app diga siempre lo mismo. */
export function mensajeDeEmparejado(
  resultado: EmparejadoIcu,
  nombreDelAtleta: string,
): string {
  switch (resultado.estado) {
    case "encontrado":
      return `Encontrado en tu lista de intervals.icu como ${resultado.entry.name ?? resultado.entry.id}. Ya está enlazado.`;
    case "ambiguo":
      return "Hay más de una cuenta de intervals.icu con ese email. Escribe el id a mano en su ficha.";
    case "no-encontrado":
      return `${nombreDelAtleta} no está en tu lista de intervals.icu. O todavía no te ha aceptado como entrenador allí, o su cuenta usa otro email.`;
    case "sin-email":
      return "Este atleta no tiene email en su ficha, y el email es lo que permite encontrarlo en intervals.icu.";
  }
}
