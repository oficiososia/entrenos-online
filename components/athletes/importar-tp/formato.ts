/**
 * Formatos de texto de la pantalla de importación: fechas y plurales.
 *
 * Las fechas de las filas son `AAAA-MM-DD` (un DÍA, sin hora ni zona): se
 * formatean a mano para que el servidor y el navegador pinten lo mismo (un
 * `toLocaleDateString` con la zona del equipo lo desplazaría un día).
 */

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** `2025-07-02` → `2 jul 2025`. */
export function fechaCorta(iso: string): string {
  const [a, m, d] = iso.split("-").map(Number);
  return `${d} ${MESES[m - 1]} ${a}`;
}

/** `2025-07-02` → `2 jul` (sin año: para listas de semanas cercanas). */
export function diaYMes(iso: string): string {
  const [, m, d] = iso.split("-").map(Number);
  return `${d} ${MESES[m - 1]}`;
}

/** `{ desde, hasta }` → `2 jul 2025 – 1 jul 2026`. */
export function rangoCorto(r: { desde: string; hasta: string }): string {
  return `${fechaCorta(r.desde)} – ${fechaCorta(r.hasta)}`;
}

const INSTANTE = new Intl.DateTimeFormat("es-ES", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Madrid",
});

/** Un instante ISO de la base, a la hora del entrenador (Madrid) en servidor y navegador por igual. */
export function instante(iso: string): string {
  return INSTANTE.format(new Date(iso));
}

export function plural(n: number, uno: string, varios: string): string {
  return `${n.toLocaleString("es-ES")} ${n === 1 ? uno : varios}`;
}

/**
 * Lo que dice el botón de importar, con las cifras honestas: crea atletas, guarda
 * sesiones o las dos cosas. Si de los ficheros solo quedan días planificados por
 * guardar, los nombra a ellos; si solo queda la potencia de los ficheros de
 * entreno, la nombra a ella; si solo quedan sus recorridos (un ZIP vuelto a
 * dar), a ellos. Sin nada que hacer dice «Crear 0 atletas» (el botón está
 * apagado y su motivo lo explica).
 */
export function etiquetaDelBoton(atletas: number, sesiones: number, planificadas = 0, potencias = 0, competiciones = 0, recorridos = 0): string {
  const queImporta =
    sesiones > 0
      ? plural(sesiones, "sesión", "sesiones")
      : planificadas > 0
        ? plural(planificadas, "día planificado", "días planificados")
        : potencias > 0
          ? `la potencia de ${plural(potencias, "sesión", "sesiones")}`
          : recorridos > 0
            ? plural(recorridos, "recorrido (GPS)", "recorridos (GPS)")
            : competiciones > 0
              ? plural(competiciones, "competición", "competiciones")
              : null;
  if (atletas > 0 && queImporta) return `Crear ${plural(atletas, "atleta", "atletas")} e importar ${queImporta}`;
  if (queImporta) return `Importar ${queImporta}`;
  return `Crear ${plural(atletas, "atleta", "atletas")}`;
}

/** «14 días planificados → corpus · 2 temporadas». */
export function planificadasAlCorpus(dias: number, temporadas: number): string {
  return `${plural(dias, "día planificado", "días planificados")} → corpus · ${plural(temporadas, "temporada", "temporadas")}`;
}
