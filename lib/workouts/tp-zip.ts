/**
 * ABRIR EL ZIP DE "EXPORT DATA" DE TRAININGPEAKS.
 *
 * El botón oficial de TrainingPeaks no baja un CSV: baja un
 * `WorkoutExport-<Apellido>-<Nombre>-<desde>-<hasta>.zip` (con un « (1)» más
 * si ya había otro igual en Descargas) con un `workouts.csv` dentro (y, si el
 * rango traía actividades, los ficheros originales al lado). Pedirle que lo
 * descomprima a mano antes de traerlo es fricción que no hace falta. El
 * NOMBRE del fichero es lo que dice de quién es: lo lee
 * `lib/importacion-tp/nombre-del-fichero.ts`; el CSV de dentro no lo dice.
 *
 * ## Por qué a mano y sin librería
 *
 * Un ZIP con un solo fichero de texto es un formato pequeño y estable desde
 * 1989: cabecera local, datos, directorio central al final. Lo único que
 * cuesta es el desinflado, y eso ya lo trae la plataforma —`DecompressionStream`
 * está en el navegador y en Node desde hace años—. Meter una dependencia de
 * terceros en el camino por el que entra su biblioteca entera es más riesgo
 * que estas cien líneas.
 *
 * ## Las dos trampas de este formato, y cómo se esquivan
 *
 * 1. **Los tamaños de la cabecera local mienten.** Si el ZIP se escribió en
 *    streaming (bit 3 del flag), la cabecera local lleva ceros y los tamaños
 *    de verdad van detrás de los datos. Por eso aquí se leen SIEMPRE del
 *    directorio central, que es el índice fiable.
 * 2. **El nombre del fichero puede no ser UTF-8.** Se decoda como UTF-8 igual
 *    —el nombre solo se usa para elegir el CSV—, y el contenido se decoda por
 *    separado.
 *
 * Puro: no toca red, ni BD, ni React. Se prueba en Node y corre en el
 * navegador sin cambios.
 */

/** Firmas del formato, en little-endian. */
const FIRMA_EOCD = 0x06054b50; // fin del directorio central
const FIRMA_CENTRAL = 0x02014b50; // entrada del directorio central
const FIRMA_LOCAL = 0x04034b50; // cabecera local de un fichero

/** Lo que un ZIP ilegible cuenta de sí mismo. Nunca «no hay datos». */
export class ZipIlegible extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ZipIlegible";
  }
}

/** Un fichero que no está en UTF-8. Se para y se dice; no se adivina. */
export class TextoNoEsUtf8 extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TextoNoEsUtf8";
  }
}

/**
 * Bytes → texto, y **si no son UTF-8 se PARA**.
 *
 * ⚠ No lo cambies por `new TextDecoder("utf-8")` a secas. Sin `fatal: true`,
 * el decodificador no falla nunca: cambia cada byte que no entiende por un
 * `U+FFFD` y devuelve la cadena tan contenta. Un export en Windows-1252 —lo
 * que sale si el CSV pasa por Excel— entraría con el apóstrofo tipográfico
 * convertido en «�» y se guardaría **como si fuera su texto byte a byte**,
 * sin un solo error por ningún lado. La regla de oro se cumpliría sobre un
 * texto que ya no es el suyo.
 *
 * Medido: los 7 exports suyos que hemos visto son UTF-8 válido, así que esto
 * no cambia nada de lo que funciona hoy. Está para el día que no lo sean.
 */
export function decodificarUtf8(bytes: Uint8Array, deQuien: string): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^﻿/, "");
  } catch {
    throw new TextoNoEsUtf8(
      `«${deQuien}» no está en UTF-8, así que su texto no se puede leer sin cambiarlo: los apóstrofos y las eñes entrarían rotos y se guardarían así. Vuelve a exportarlo de TrainingPeaks sin abrirlo por el camino — y si lo has guardado desde Excel, elige «CSV UTF-8».`,
    );
  }
}

/** ¿Estos bytes empiezan por la firma de un ZIP? */
export function pareceZip(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07);
}

/**
 * Saca del ZIP el `workouts.csv` (o, si no está, el único CSV que haya).
 *
 * Devuelve el TEXTO, ya decodado como UTF-8 y sin BOM: es lo que come el
 * lector de pegados. Lanza `ZipIlegible` con el motivo escrito cuando no puede
 * — que se pinta tal cual, porque «no se ha podido leer el fichero» no le
 * sirve a nadie para decidir qué hacer.
 */
export async function leerCsvDelZip(buffer: ArrayBuffer): Promise<{ nombre: string; texto: string }> {
  const bytes = new Uint8Array(buffer);
  if (!pareceZip(bytes)) throw new ZipIlegible("El fichero no es un ZIP: no empieza por la firma de un ZIP.");

  const entradas = leerDirectorioCentral(bytes);
  if (entradas.length === 0) throw new ZipIlegible("El ZIP no lleva ningún fichero dentro.");

  const csvs = entradas.filter((e) => e.nombre.toLowerCase().endsWith(".csv"));
  if (csvs.length === 0)
    throw new ZipIlegible(
      `Dentro del ZIP no hay ningún CSV. Lo que hay es: ${entradas
        .slice(0, 6)
        .map((e) => e.nombre)
        .join(", ")}${entradas.length > 6 ? `, y ${entradas.length - 6} más` : ""}.`,
    );

  // `workouts.csv` es el que baja "Export Data"; si el ZIP trae otro nombre
  // pero solo un CSV, ese es. Con varios y ninguno que se llame así, se para y
  // se dice: elegir a ciegas entre dos CSV es adivinar.
  const elegido =
    csvs.find((e) => e.nombre.toLowerCase().endsWith("workouts.csv")) ??
    (csvs.length === 1 ? csvs[0] : null);
  if (!elegido)
    throw new ZipIlegible(
      `El ZIP trae ${csvs.length} CSV y ninguno se llama workouts.csv: ${csvs.map((e) => e.nombre).join(", ")}. Saca a mano el que quieras y pégalo.`,
    );

  const crudos = await descomprimir(bytes, elegido);
  const texto = decodificarUtf8(crudos, elegido.nombre);
  return { nombre: elegido.nombre, texto };
}

/* -------------------------------------------------------------------------- */
/* Las tripas                                                                  */
/* -------------------------------------------------------------------------- */

interface EntradaCentral {
  nombre: string;
  metodo: number;
  tamComprimido: number;
  tamOriginal: number;
  offsetLocal: number;
}

function leerDirectorioCentral(bytes: Uint8Array): EntradaCentral[] {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // El EOCD está al final, pero puede llevar un comentario detrás (máx 64 KB),
  // así que se busca hacia atrás en vez de asumir que está pegado al borde.
  let eocd = -1;
  const desde = Math.max(0, bytes.length - 66_000);
  for (let i = bytes.length - 22; i >= desde; i--) {
    if (dv.getUint32(i, true) === FIRMA_EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new ZipIlegible("El ZIP está incompleto: le falta el índice del final. Vuelve a descargarlo.");

  const nEntradas = dv.getUint16(eocd + 10, true);
  let off = dv.getUint32(eocd + 16, true);
  if (off === 0xffffffff || nEntradas === 0xffff)
    throw new ZipIlegible("El ZIP usa el formato ZIP64, que este lector no abre. Descomprímelo y pega el CSV.");

  const out: EntradaCentral[] = [];
  for (let i = 0; i < nEntradas; i++) {
    if (off + 46 > bytes.length || dv.getUint32(off, true) !== FIRMA_CENTRAL)
      throw new ZipIlegible("El índice del ZIP no cuadra: el fichero está dañado.");
    const metodo = dv.getUint16(off + 10, true);
    const tamComprimido = dv.getUint32(off + 20, true);
    const tamOriginal = dv.getUint32(off + 24, true);
    const nLen = dv.getUint16(off + 28, true);
    const eLen = dv.getUint16(off + 30, true);
    const cLen = dv.getUint16(off + 32, true);
    const offsetLocal = dv.getUint32(off + 42, true);
    const nombre = new TextDecoder("utf-8").decode(bytes.subarray(off + 46, off + 46 + nLen));
    out.push({ nombre, metodo, tamComprimido, tamOriginal, offsetLocal });
    off += 46 + nLen + eLen + cLen;
  }
  return out;
}

async function descomprimir(bytes: Uint8Array, e: EntradaCentral): Promise<Uint8Array> {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const off = e.offsetLocal;
  if (off + 30 > bytes.length || dv.getUint32(off, true) !== FIRMA_LOCAL)
    throw new ZipIlegible(`Dentro del ZIP, «${e.nombre}» no está donde el índice dice que está.`);
  const nLen = dv.getUint16(off + 26, true);
  const eLen = dv.getUint16(off + 28, true);
  const inicio = off + 30 + nLen + eLen;
  // Los tamaños se toman del DIRECTORIO CENTRAL, nunca de aquí: ver la trampa
  // nº 1 de la cabecera del fichero.
  const datos = bytes.subarray(inicio, inicio + e.tamComprimido);

  if (e.metodo === 0) return datos; // guardado sin comprimir
  if (e.metodo !== 8)
    throw new ZipIlegible(
      `«${e.nombre}» va comprimido con un método que este lector no abre (${e.metodo}). Descomprímelo y pega el CSV.`,
    );

  if (typeof DecompressionStream === "undefined")
    throw new ZipIlegible("Este navegador no sabe descomprimir ZIP. Ábrelo tú y pega el CSV.");

  /*
   * A mano y sin `Blob` ni `Response`: los dos existen en el navegador pero no
   * siempre en el entorno donde corren los tests, y una pieza que solo se puede
   * probar arrancando un navegador acaba sin probarse. `ReadableStream` +
   * lector están en los dos.
   */
  const entrada = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(datos);
      c.close();
    },
  });
  const lector = entrada
    // `DecompressionStream` se declara como `WritableStream<BufferSource>`, que
    // TypeScript no acepta donde espera `Uint8Array`. Es el mismo objeto.
    .pipeThrough(new DecompressionStream("deflate-raw") as unknown as ReadableWritablePair<Uint8Array, Uint8Array>)
    .getReader();
  const trozos: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    trozos.push(value);
    total += value.length;
  }
  const out = new Uint8Array(total);
  let i = 0;
  for (const t of trozos) {
    out.set(t, i);
    i += t.length;
  }
  return out;
}
