/**
 * EL NOMBRE DE UN ZIP DE TRAININGPEAKS — de quién es y qué rango cubre.
 *
 * El `workouts.csv` de «Export Data» NO dice de quién es, pero el ZIP que lo
 * trae sí: TrainingPeaks lo llama
 * `WorkoutExport-<Apellido>-<Nombre>-<desde>-<hasta>.zip` (fechas ISO), y el
 * de los ficheros de actividad (.FIT) `WorkoutFileExport-…` con el mismo
 * resto; el navegador añade « (1)», « (2)»… si ya había uno igual en
 * Descargas. Los dos se leen igual: el ZIP de ficheros de una persona va al
 * mismo atleta que su resumen (lo que trae dentro lo decide
 * `leer-fichero.ts` por los bytes, no por este prefijo). Ese
 * nombre es la ÚNICA señal de pertenencia que existe, y por eso el emparejado
 * (`emparejar.ts`) se apoya en él y se lo enseña al entrenador en vez de
 * fiarse en silencio.
 *
 * Esta función solo LEE el nombre: no sabe quién es el atleta ni toca la BD.
 *
 * ## Lo que se tolera, y lo que no se sabe
 *
 * Medido el 14-oct sobre los exports reales: cada nombre trae dos palabras
 * (apellido y nombre) separadas por guion. Medido el 20-oct con otro atleta:
 * un apellido compuesto sale con ESPACIO dentro y guion antes del nombre
 * (`WorkoutFileExport-<Apellido1> <Apellido2>-<Nombre>-…`). Lo que NO se ha
 * podido medir es cómo codifica TP las tildes, así que el lector acepta todas
 * las formas razonables: guion,
 * guion bajo, espacio o `+` entre palabras, `%20`/`%C3%B1` en estilo URL, y
 * tildes compuestas o descompuestas (los nombres que salen de macOS/iPadOS
 * vienen descompuestos). Devuelve las PALABRAS, no «apellido» y «nombre»:
 * con apellidos compuestos no hay forma fiable de partirlas, y comparar como
 * conjunto de palabras (sin orden) no lo necesita.
 *
 * Los ficheros que no son un ZIP de TP (`workouts.csv` suelto, un `.fit`, un
 * PDF) devuelven `null`: quien llama los trata como «hay que elegir atleta a
 * mano». Lo mismo si las fechas no son un calendario real o van al revés.
 *
 * Puro: sin red, sin BD, sin React. Corre en el navegador (el ZIP se abre
 * allí) y en Node.
 */

export interface NombreDelZip {
  /**
   * Las palabras del nombre, tal como vienen (con su tilde y sus mayúsculas) y
   * en el orden del fichero. Vacío si el ZIP no lleva nombre
   * (`WorkoutExport-<desde>-<hasta>.zip`).
   */
  palabras: string[];
  /** Primer día del rango, `AAAA-MM-DD`. */
  desde: string;
  /** Último día del rango, `AAAA-MM-DD`. */
  hasta: string;
  /** El nombre llevaba « (N)»: es una copia de otra descarga. */
  copia: boolean;
}

const FECHA = String.raw`\d{4}-\d{2}-\d{2}`;
// Tras «WorkoutExport» (o «WorkoutFileExport») y su separador: [palabras del nombre y separador]
// seguidas de las dos fechas. El nombre es opcional (ZIP sin nombre).
const PATRON = new RegExp(String.raw`^Workout(?:File)?Export[-_\s+]+(?:(.*?)[-_\s+]+)?(${FECHA})-(${FECHA})$`, "i");

/** ¿`AAAA-MM-DD` es un día del calendario? (`2025-02-30` no lo es). */
function esDiaReal(iso: string): boolean {
  const [a, m, d] = iso.split("-").map(Number);
  const f = new Date(Date.UTC(a, m - 1, d));
  return f.getUTCFullYear() === a && f.getUTCMonth() === m - 1 && f.getUTCDate() === d;
}

function decodificar(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s; // un «%» suelto no es una codificación: se deja como está
  }
}

/**
 * Lee el nombre de un fichero que el entrenador ha elegido. `null` si no es un
 * ZIP de «Export Data» de TrainingPeaks (resumen o ficheros de actividad).
 */
export function leerNombreDelZip(nombre: string): NombreDelZip | null {
  // Solo el nombre, sin la ruta que algunos navegadores dejan delante.
  let base = decodificar(nombre.split(/[\\/]/).pop() ?? "").normalize("NFC").trim();

  // La extensión: `.zip` se quita; cualquier otra (`.csv`, `.fit`) no es un ZIP.
  const ext = /\.([A-Za-z0-9]{1,5})$/.exec(base);
  if (ext) {
    if (ext[1].toLowerCase() !== "zip") return null;
    base = base.slice(0, ext.index);
  }

  // « (1)», « (2)»… que añade el navegador a las descargas repetidas.
  let copia = false;
  base = base.replace(/\s*\(\d+\)\s*$/, () => {
    copia = true;
    return "";
  });

  const m = PATRON.exec(base.trim());
  if (!m) return null;
  const [, crudas, desde, hasta] = m;
  if (!esDiaReal(desde) || !esDiaReal(hasta) || desde > hasta) return null;

  const palabras = (crudas ?? "").split(/[-_\s+]+/).filter((p) => p !== "");
  return { palabras, desde, hasta, copia };
}

/**
 * Palabras que salen en los nombres de fichero y no son de ninguna persona:
 * lo que pone TP (`workouts`, `WorkoutExport`), la extensión, y lo que el
 * entrenador suele añadir al renombrar («tp», «export», «hecho»…).
 */
const PALABRAS_MINIMAS_DE_PERSONA = 2;

const PALABRAS_DE_FICHERO = new Set([
  "workouts",
  "workout",
  "workoutexport",
  "workoutfileexport",
  "export",
  "exports",
  "trainingpeaks",
  "tp",
  "csv",
  "zip",
  "fit",
  "gz",
  "metrics",
  "datos",
  "data",
  "hecho",
  "entrenos",
  "copia",
  "copy",
]);

/**
 * Las palabras de persona de un fichero que NO tiene el nombre de TP: un ZIP o
 * un CSV que el entrenador (o el atleta al mandárselo) ha renombrado —«Ana
 * Muestra.zip», «workouts-ana-muestra.csv», «tp_muestra_ana (1).zip»—. Quita la
 * ruta, la extensión, la marca « (N)», las fechas y cifras y las palabras de
 * fichero (`PALABRAS_DE_FICHERO`). `null` si quedan menos de dos palabras o si el
 * nombre ES el de TP (para ese manda `leerNombreDelZip`).
 *
 * Es una señal más floja que el nombre de TP: quien la usa la propone pero
 * pide confirmarla (`asignar-ficheros.ts`, `porQueDelEmparejado`).
 */
export function palabrasDeUnNombreLibre(nombre: string): string[] | null {
  if (leerNombreDelZip(nombre)) return null;
  let base = decodificar(nombre.split(/[\/]/).pop() ?? "").normalize("NFC").trim();
  base = base.replace(/(\.[A-Za-z0-9]{1,5})+$/, "");
  base = base.replace(/\s*\(\d+\)\s*$/, "");
  const palabras = base
    .replace(/\d{4}-\d{2}-\d{2}/g, " ")
    .split(/[-_\s+.,]+/)
    .filter((p) => p !== "" && !/\d/.test(p) && !PALABRAS_DE_FICHERO.has(p.normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase()));
  // Una persona son al menos dos palabras (nombre y apellido): una sola es ruido («workouts-suelto.csv»).
  return palabras.length >= PALABRAS_MINIMAS_DE_PERSONA ? palabras : null;
}
