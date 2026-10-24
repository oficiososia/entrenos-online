/**
 * LEER UN FICHERO DEL ENTRENADOR — un ZIP de «Export Data» de TrainingPeaks o
 * un `workouts.csv` suelto, en el navegador, hasta tener sus filas tipadas y,
 * si el ZIP trae los ficheros del reloj (.FIT), lo que se saca de cada uno.
 *
 * Lo llama la pantalla de importación (paso 2), una vez por fichero elegido o
 * soltado. El fichero NO viaja al servidor (un server action admite 1 MB y el
 * ZIP se abre aquí, como ya hace `components/library/import-tp-celda.tsx`):
 * esta función recibe los bytes (o el `File`, que se lee por trozos) y
 * devuelve lo leído. Sin red, sin BD, sin React.
 *
 * ## Se decide por los BYTES, no por la extensión
 *
 * Un ZIP que el navegador ha dejado como `.csv` (o al revés) es un despiste
 * normal: si empieza por la firma de un ZIP se abre como ZIP, y si no, se lee
 * como CSV en UTF-8 (`decodificarUtf8` PARA con un error escrito si no lo es:
 * no se cambia ningún byte en silencio).
 *
 * ## Qué trae el ZIP: el resumen, los ficheros de entreno o los dos
 *
 * «Export Data» deja elegir el CSV de resumen (`workouts.csv`), los ficheros
 * de actividad (los .FIT del reloj, a veces en `.fit.gz`) o los dos.
 *
 *   · `lectura`: el CSV de resumen → sus filas (`filas.ts`); su error si no se
 *     pudo; `null` si el ZIP solo trae ficheros de entreno.
 *   · `entrenos`: cada fichero de entreno → lo que se guarda de él
 *     (`fichero-de-entreno.ts`: día, deporte, duración y su MMP); `null` si no
 *     trae ninguno. Los que no se pueden usar se CUENTAN por motivo.
 *
 * Un ZIP de ficheros de entreno de 12 meses pesa cientos de MB: con un `File`
 * se abre por trozos (`abrirZip`) y se lee fichero a fichero, avisando del
 * avance (`alAvanzar`), sin tenerlo entero en memoria.
 *
 * ## El nombre dice de quién es
 *
 * `nombreDelZip` sale de `leerNombreDelZip(nombre)`: las palabras (para
 * `emparejar`) y el rango de fechas. Un CSV suelto, o un ZIP renombrado, da
 * `null`; si su nombre trae palabras de persona («Ana Muestra.zip»,
 * «workouts-ana-muestra.csv») van en `nombreLibre` y se proponen pidiendo
 * confirmación; si no, el entrenador elige el atleta a mano.
 *
 * ## Errores
 *
 * Nunca «0 sesiones» por un fallo: un ZIP ilegible, un CSV que no es el
 * resumen de entrenos, un texto que no es UTF-8 o un ZIP sin nada que se pueda
 * leer devuelven `lectura: { ok: false, error }` con el motivo en palabras del
 * entrenador, y la pantalla lo pinta.
 */

import {
  abrirZip,
  decodificarUtf8,
  elegirCsv,
  pareceZip,
  sinCsv,
  TextoNoEsUtf8,
  ZipIlegible,
  type EntradaDeZip,
  type ZipAbierto,
} from "@/lib/workouts/tp-zip";
import { esRuido, leerEntreno, TEXTO_DEL_MOTIVO, type EntrenoLeido, type MotivoSinLeer } from "./fichero-de-entreno";
import { leerFilasDeTp, type FilaTp } from "./filas";
import { leerNombreDelZip, palabrasDeUnNombreLibre, type NombreDelZip } from "./nombre-del-fichero";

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

/** Los ficheros de entreno de un ZIP. */
export interface EntrenosLeidos {
  leidos: EntrenoLeido[];
  /** Los que traen potencia (tienen MMP). */
  conPotencia: number;
  /** Los que no se han podido usar, por motivo. */
  sinLeer: Partial<Record<MotivoSinLeer, number>>;
  /** Primer y último día de los leídos; null si no hay ninguno. */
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
  /**
   * Si el nombre NO es el de TP pero trae palabras de persona (un fichero
   * renombrado, `palabrasDeUnNombreLibre`): esas palabras. Señal floja: se
   * propone y se pide confirmar.
   */
  nombreLibre?: string[] | null;
  /** El CSV de resumen; `null` = el ZIP no lo trae (solo ficheros de entreno). */
  lectura: FilasLeidas | { ok: false; error: string } | null;
  /** Los ficheros de entreno (.FIT) del ZIP; `null` = no trae ninguno. */
  entrenos: EntrenosLeidos | null;
}

/**
 * Las palabras con que se empareja un fichero con su atleta: las del nombre de
 * TP si lo tiene; si no, las de un nombre libre (`nombreLibre`); `null` si no
 * hay ninguna señal.
 */
export function palabrasDelFichero(f: Pick<FicheroDeTp, "nombreDelZip" | "nombreLibre">): string[] | null {
  if (f.nombreDelZip && f.nombreDelZip.palabras.length > 0) return f.nombreDelZip.palabras;
  return f.nombreLibre && f.nombreLibre.length > 0 ? f.nombreLibre : null;
}

/** Cada cuántos ficheros de entreno se cede el turno al navegador (para que pinte el avance). */
const CEDER_CADA = 10;

/** Un fichero ya leído. `alAvanzar` recibe cuántos ficheros de entreno van leídos de cuántos. */
export async function leerFicheroDeTp(
  nombre: string,
  origen: Blob | ArrayBuffer,
  alAvanzar?: (hechos: number, total: number) => void,
): Promise<FicheroDeTp> {
  const tamano = "byteLength" in origen ? origen.byteLength : origen.size;
  const cabeza = "byteLength" in origen ? new Uint8Array(origen, 0, Math.min(4, origen.byteLength)) : new Uint8Array(await origen.slice(0, 4).arrayBuffer());
  const eraZip = pareceZip(cabeza);
  const nombreDelZip = leerNombreDelZip(nombre);
  const nombreLibre = nombreDelZip ? null : palabrasDeUnNombreLibre(nombre);
  const base = { nombre, tamano, eraZip, nombreDelZip, nombreLibre, entrenos: null };
  const conError = (error: string): FicheroDeTp => ({ ...base, lectura: { ok: false, error } });

  try {
    if (!eraZip) {
      const bytes = "byteLength" in origen ? new Uint8Array(origen) : new Uint8Array(await origen.arrayBuffer());
      return { ...base, lectura: filasDelTexto(decodificarUtf8(bytes, nombre)) };
    }

    const zip = await abrirZip(origen);
    if (zip.entradas.length === 0) return conError("El ZIP no lleva ningún fichero dentro.");
    const csv = elegirCsv(zip.entradas);
    const candidatas = zip.entradas.filter((e) => e !== csv && !esRuido(e.nombre) && !e.nombre.toLowerCase().endsWith(".csv"));
    if (!csv && candidatas.length === 0) return conError(sinCsv(zip.entradas).message);

    const lectura = csv ? filasDelTexto(decodificarUtf8(await zip.extraer(csv), csv.nombre)) : null;
    const entrenos = candidatas.length > 0 ? await leerEntrenos(zip, candidatas, alAvanzar) : null;
    if (!csv && entrenos && entrenos.leidos.length === 0) {
      return conError(
        `Dentro del ZIP no hay ni un CSV de resumen ni un fichero de entreno (.FIT) que se pueda leer: ${describirSinLeer(entrenos.sinLeer)}.`,
      );
    }
    return { ...base, lectura, entrenos };
  } catch (err) {
    if (err instanceof ZipIlegible || err instanceof TextoNoEsUtf8) return conError(err.message);
    return conError(`No he podido abrir «${nombre}»: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/** «3 TCX, PWX o GPX (solo se leen los .FIT) · 1 dañados». */
export function describirSinLeer(sinLeer: EntrenosLeidos["sinLeer"]): string {
  return Object.entries(sinLeer)
    .map(([motivo, n]) => `${n} ${TEXTO_DEL_MOTIVO[motivo as MotivoSinLeer]}`)
    .join(" · ");
}

function filasDelTexto(texto: string): FilasLeidas | { ok: false; error: string } {
  const leido = leerFilasDeTp(texto);
  if (!leido.ok) return { ok: false, error: leido.error };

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
    ok: true,
    filas: leido.filas,
    dayOff: leido.dayOff,
    sinDia: leido.sinDia,
    vacias: leido.vacias,
    ignoradas: leido.ignoradas,
    hechas,
    planificadas,
    rango: desde !== null && hasta !== null ? { desde, hasta } : null,
  };
}

/** Los ficheros de entreno del ZIP, uno a uno (nunca todos en memoria). */
async function leerEntrenos(
  zip: ZipAbierto,
  candidatas: readonly EntradaDeZip[],
  alAvanzar?: (hechos: number, total: number) => void,
): Promise<EntrenosLeidos> {
  const leidos: EntrenoLeido[] = [];
  const sinLeer: Partial<Record<MotivoSinLeer, number>> = {};
  let conPotencia = 0;
  let desde: string | null = null;
  let hasta: string | null = null;

  for (const [i, e] of candidatas.entries()) {
    let r: Awaited<ReturnType<typeof leerEntreno>>;
    try {
      r = await leerEntreno(e.nombre, await zip.extraer(e));
    } catch {
      // No se pudo sacar del ZIP (método raro, datos rotos): ese fichero, no el ZIP entero.
      r = { ok: false, nombre: e.nombre, motivo: "danado" };
    }
    if (r.ok) {
      leidos.push(r.entreno);
      if (r.entreno.mmp) conPotencia++;
      if (desde === null || r.entreno.dia < desde) desde = r.entreno.dia;
      if (hasta === null || r.entreno.dia > hasta) hasta = r.entreno.dia;
    } else {
      sinLeer[r.motivo] = (sinLeer[r.motivo] ?? 0) + 1;
    }
    alAvanzar?.(i + 1, candidatas.length);
    if ((i + 1) % CEDER_CADA === 0) await new Promise((listo) => setTimeout(listo, 0));
  }
  return { leidos, conPotencia, sinLeer, rango: desde !== null && hasta !== null ? { desde, hasta } : null };
}
