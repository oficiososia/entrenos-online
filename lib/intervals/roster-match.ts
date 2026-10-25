/**
 * Emparejar un atleta NUESTRO con su cuenta de intervals.icu. PURO.
 *
 * De dónde sale la lista: `GET /api/v1/athletes` — "List athletes the caller is
 * following or coaching, including the caller". Es decir, todos los que ya han
 * aceptado al entrenador allí. Ese endpoint NO admite bearer token: exige la
 * clave del entrenador (`lib/intervals/roster.ts`).
 *
 * Por qué importa: el id de intervals.icu había que pedírselo al atleta y
 * pegarlo a mano en su ficha, y un id mal tecleado falla al publicar con un 404
 * que parece otra cosa. El 24-oct el primer atleta real del alta (Alejandro)
 * añadió al entrenador en intervals.icu y aun así hubo que emparejarlo a mano.
 * Ahora la app lo empareja sola (`lib/intervals/emparejado-automatico.ts`): al
 * pulsar él «Ya lo he hecho» en «Añade a tu entrenador», en el cron diario y al
 * abrir su ficha. Y la regla es ESTA, la misma en los tres sitios.
 *
 * LA REGLA — solo se empareja lo INEQUÍVOCO; ante la duda, no se adivina y el
 * entrenador elige de la lista:
 *  1. **Correo igual** (sin mayúsculas ni espacios) con UNA sola cuenta libre.
 *  2. Si no, **nombre completo igual** (sin tildes ni mayúsculas, mismo orden:
 *     `nombreCompletoNormalizado`) con UNA sola cuenta libre, y sin otro atleta
 *     nuestro pendiente con ese mismo nombre. «Miguel B.» no es «Miguel Benito»:
 *     un nombre abreviado o con un apellido de menos NO empareja.
 *  - Una cuenta ya enlazada a otra ficha no está libre: nunca dos fichas para
 *    la misma cuenta.
 *  - Una cuenta cuyo correo es el de OTRO atleta nuestro es de ese otro, aunque
 *    el nombre coincida.
 */

import { nombreCompletoNormalizado } from "@/lib/importacion-tp/nombres";

/** Lo que nos interesa de un atleta de la lista de intervals.icu. */
export interface IcuRosterEntry {
  id: string;
  name: string | null;
  email: string | null;
}

/** Un atleta nuestro, con lo que hace falta para buscarlo. */
export interface AtletaParaEmparejar {
  athleteId: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  /** Su id de intervals.icu si ya lo tiene (entonces no se busca). */
  icuAthleteId?: string | null;
}

export type EmparejadoIcu =
  | { estado: "encontrado"; entry: IcuRosterEntry; por: "email" | "nombre" }
  /** Más de una cuenta (o más de un atleta nuestro) encaja: no se elige por nosotros. */
  | { estado: "ambiguo"; candidatos: IcuRosterEntry[] }
  /** No está: o no ha aceptado al entrenador, o allí usa otro correo y otro nombre. */
  | { estado: "no-encontrado" }
  /** No podemos ni intentarlo: sin correo y sin nombre completo. */
  | { estado: "sin-datos" };

function normalizarEmail(email: string | null | undefined): string | null {
  const e = (email ?? "").trim().toLowerCase();
  return e.length > 0 ? e : null;
}

/** Al menos dos palabras (nombre y apellido); si no, `null`. */
function completo(n: string): string | null {
  return n.split(" ").filter(Boolean).length >= 2 ? n : null;
}

const nombreCompleto = (a: Pick<AtletaParaEmparejar, "firstName" | "lastName">) =>
  completo(nombreCompletoNormalizado(a.firstName ?? "", a.lastName ?? ""));

const nombreDeCuenta = (r: IcuRosterEntry) => completo(nombreCompletoNormalizado(r.name ?? "", ""));

const tieneId = (a: AtletaParaEmparejar) => Boolean(a.icuAthleteId?.trim());

/**
 * Busca a UN atleta en la lista de intervals.icu.
 *
 * `todos` son nuestros atletas (él incluido o no): de ellos salen las cuentas
 * ya cogidas, los correos de otros y los nombres repetidos. Devuelve un estado
 * y no un `IcuRosterEntry | null`: «no está» y «hay dos» piden mensajes
 * distintos.
 */
export function emparejarConRoster(
  atleta: AtletaParaEmparejar,
  roster: readonly IcuRosterEntry[],
  todos: readonly AtletaParaEmparejar[] = [],
): EmparejadoIcu {
  const otros = todos.filter((o) => o.athleteId !== atleta.athleteId);
  const cogidas = new Set(otros.filter(tieneId).map((o) => o.icuAthleteId!.trim()));
  const libres = roster.filter((r) => !cogidas.has(r.id.trim()));

  const email = normalizarEmail(atleta.email);
  const nombre = nombreCompleto(atleta);
  if (!email && !nombre) return { estado: "sin-datos" };

  if (email) {
    const porEmail = libres.filter((r) => normalizarEmail(r.email) === email);
    if (porEmail.length === 1) return { estado: "encontrado", entry: porEmail[0], por: "email" };
    if (porEmail.length > 1) return { estado: "ambiguo", candidatos: porEmail };
  }

  if (nombre) {
    const correosDeOtros = new Set(
      otros.map((o) => normalizarEmail(o.email)).filter((e): e is string => e !== null),
    );
    const porNombre = libres.filter((r) => {
      if (nombreDeCuenta(r) !== nombre) return false;
      const e = normalizarEmail(r.email);
      return !(e && correosDeOtros.has(e));
    });
    if (porNombre.length === 0) return { estado: "no-encontrado" };
    if (porNombre.length > 1) return { estado: "ambiguo", candidatos: porNombre };
    // Otro atleta nuestro SIN cuenta con el mismo nombre: ¿de cuál de los dos es?
    const tocayo = otros.some((o) => !tieneId(o) && nombreCompleto(o) === nombre);
    if (tocayo) return { estado: "ambiguo", candidatos: porNombre };
    return { estado: "encontrado", entry: porNombre[0], por: "nombre" };
  }

  return { estado: "no-encontrado" };
}

/**
 * Empareja a todos los pendientes de una vez (el cron). Si dos atletas nuestros
 * apuntan a la misma cuenta, ninguno se la queda: los dos pasan a ambiguo.
 */
export function emparejarLote(
  atletas: readonly AtletaParaEmparejar[],
  roster: readonly IcuRosterEntry[],
): Array<{ athleteId: string; resultado: EmparejadoIcu }> {
  const salida = atletas
    .filter((a) => !tieneId(a))
    .map((a) => ({ athleteId: a.athleteId, resultado: emparejarConRoster(a, roster, atletas) }));
  const veces = new Map<string, number>();
  for (const s of salida) {
    if (s.resultado.estado === "encontrado") {
      veces.set(s.resultado.entry.id, (veces.get(s.resultado.entry.id) ?? 0) + 1);
    }
  }
  return salida.map((s) =>
    s.resultado.estado === "encontrado" && (veces.get(s.resultado.entry.id) ?? 0) > 1
      ? { athleteId: s.athleteId, resultado: { estado: "ambiguo" as const, candidatos: [s.resultado.entry] } }
      : s,
  );
}

/** Mensaje único para cada desenlace (al ENTRENADOR), para que la app diga siempre lo mismo. */
export function mensajeDeEmparejado(resultado: EmparejadoIcu, nombreDelAtleta: string): string {
  switch (resultado.estado) {
    case "encontrado":
      return `Encontrado en tu lista de intervals.icu como ${resultado.entry.name ?? resultado.entry.id}. Ya está enlazado.`;
    case "ambiguo":
      return "Hay más de una cuenta de intervals.icu que encaja. Elige la suya de la lista.";
    case "no-encontrado":
      return `${nombreDelAtleta} no está en tu lista de intervals.icu. O todavía no te ha añadido como entrenador allí (o no has aceptado su solicitud), o allí usa otro correo y otro nombre.`;
    case "sin-datos":
      return "Este atleta no tiene correo ni nombre completo en su ficha, que es lo que permite encontrarlo en intervals.icu.";
  }
}
