/**
 * LEER UN FICHERO DEL ENTRENADOR — un ZIP de «Export Data» de TrainingPeaks o
 * un `workouts.csv` suelto, en el navegador, hasta tener sus filas tipadas.
 *
 * Lo llama la pantalla de importación (paso 2), una vez por fichero elegido o
 * soltado. El fichero NO viaja al servidor (un server action admite 1 MB y el
 * ZIP se abre aquí, como ya hace `components/library/import-tp-celda.tsx`):
 * esta función recibe los bytes y devuelve lo leído. Sin red, sin BD, sin React.
 *
 * ## Se decide por los BYTES, no por la extensión
 *
 * Un ZIP que el navegador ha dejado como `.csv` (o al revés) es un despiste
 * normal: si empieza por la firma de un ZIP se abre como ZIP, y si no, se lee
 * como CSV en UTF-8 (`decodificarUtf8` PARA con un error escrito si no lo es:
 * no se cambia ningún byte en silencio).
 *
 * ## El nombre dice de quién es
 *
 * `nombreDelZip` sale de `leerNombreDelZip(nombre)`: las palabras (para
 * `emparejar`) y el rango de fechas. Un CSV suelto, o un ZIP renombrado, da
 * `null`: no hay señal y el entrenador elige el atleta a mano.
 *
 * ## Errores
 *
 * Nunca «0 sesiones» por un fallo: un ZIP ilegible, un CSV que no es el
 * resumen de entrenos o un texto que no es UTF-8 devuelven `{ ok: false, error }`
 * con el motivo en palabras del entrenador, y la pantalla lo pinta.
 */

import { decodificarUtf8, leerCsvDelZip, pareceZip, TextoNoEsUtf8, ZipIlegible } from "@/lib/workouts/tp-zip";
import { leerFilasDeTp, type FilaTp } from "./filas";
import { leerNombreDelZip, type NombreDelZip } from "./nombre-del-fichero";

export interface FilasLeidas {
  ok: true;
  filas: FilaTp[];
  dayOff: number;
  sinDia: number;
  vacias: number;
  /** Columnas que el fichero trae y no se leen (se enseñan, no se guardan). */
  ignoradas: string[];
  /** Filas con ejecución. */
  hechas: number;
  /** Filas con algo planificado. */
  planificadas: number;
  /** Primer y último día de las filas; null si no hay ninguna. */
  rango: { desde: string; hasta: string } | null;
}

export interface FicheroDeTp {
  /** Nombre tal como lo trae el navegador. */
  nombre: string;
  /** Bytes del fichero tal como se eligió. */
  tamano: number;
  /** Se abrió como ZIP. */
  eraZip: boolean;
  /** De quién es y qué rango cubre, si el nombre es el de un ZIP de TrainingPeaks. */
  nombreDelZip: NombreDelZip | null;
  lectura: FilasLeidas | { ok: false; error: string };
}

/** Un fichero ya leído: su texto, sus filas y lo que dice su nombre. */
export async function leerFicheroDeTp(nombre: string, buffer: ArrayBuffer): Promise<FicheroDeTp> {
  const bytes = new Uint8Array(buffer);
  const eraZip = pareceZip(bytes);
  const nombreDelZip = leerNombreDelZip(nombre);
  const base = { nombre, tamano: bytes.length, eraZip, nombreDelZip };

  let texto: string;
  try {
    texto = eraZip ? (await leerCsvDelZip(buffer)).texto : decodificarUtf8(bytes, nombre);
  } catch (err) {
    if (err instanceof ZipIlegible || err instanceof TextoNoEsUtf8) {
      return { ...base, lectura: { ok: false, error: err.message } };
    }
    return {
      ...base,
      lectura: { ok: false, error: `No he podido abrir «${nombre}»: ${err instanceof Error ? err.message : String(err)}` },
    };
  }

  const leido = leerFilasDeTp(texto);
  if (!leido.ok) return { ...base, lectura: { ok: false, error: leido.error } };

  let desde: string | null = null;
  let hasta: string | null = null;
  let hechas = 0;
  let planificadas = 0;
  for (const f of leido.filas) {
    if (desde === null || f.dia < desde) desde = f.dia;
    if (hasta === null || f.dia > hasta) hasta = f.dia;
    if (f.hecho) hechas++;
    if (f.planificado) planificadas++;
  }
  return {
    ...base,
    lectura: {
      ok: true,
      filas: leido.filas,
      dayOff: leido.dayOff,
      sinDia: leido.sinDia,
      vacias: leido.vacias,
      ignoradas: leido.ignoradas,
      hechas,
      planificadas,
      rango: desde !== null && hasta !== null ? { desde, hasta } : null,
    },
  };
}
