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
 * Dos maneras de abrirlo:
 *
 *   · `leerCsvDelZip`: el CSV de resumen, y nada más (la biblioteca y el
 *     importador de atletas).
 *   · `abrirZip`: el índice y cada fichero cuando se pida (`extraer`). Es la
 *     del ZIP de «ficheros de actividad» (los .FIT del reloj, a veces en
 *     `.fit.gz`: `descomprimirGzip`), que en 12 meses pesa cientos de MB: con
 *     un `Blob` (el `File` elegido) se lee POR TROZOS, sin cargarlo entero en
 *     la memoria del iPad. Lo usa `lib/importacion-tp/leer-fichero.ts`.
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

/** ¿Estos bytes son un gzip (un `.fit.gz`, p. ej.)? */
export function esGzip(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
}

/** Un gzip → sus bytes. Lanza `ZipIlegible` si no se puede. */
export async function descomprimirGzip(bytes: Uint8Array): Promise<Uint8Array> {
  return pasarPor(bytes, "gzip");
}

/* -------------------------------------------------------------------------- */
/* El ZIP, entrada a entrada y sin cargarlo entero                             */
/* -------------------------------------------------------------------------- */

/** Un fichero de dentro del ZIP, tal como lo dice su índice. */
export interface EntradaDeZip {
  nombre: string;
  metodo: number;
  tamComprimido: number;
  tamOriginal: number;
  offsetLocal: number;
}

/** Un ZIP abierto: su índice y cómo sacar cada fichero. */
export interface ZipAbierto {
  entradas: EntradaDeZip[];
  /** Los bytes de un fichero de dentro, ya descomprimidos. */
  extraer(entrada: EntradaDeZip): Promise<Uint8Array>;
}

/**
 * De dónde se leen los bytes. Un `Blob` (el `File` que elige el entrenador) se
 * lee POR TROZOS (`slice`): un ZIP de ficheros de entreno de 12 meses son
 * cientos de MB, y cargarlo entero en la memoria del iPad es jugársela. Para
 * eso se abre así: el índice del final, y luego cada fichero cuando toca.
 */
interface Origen {
  tamano: number;
  leer(desde: number, hasta: number): Promise<Uint8Array>;
}

function origenDe(fuente: Blob | ArrayBuffer | Uint8Array): Origen {
  if (ArrayBuffer.isView(fuente)) {
    const b = fuente as Uint8Array;
    return { tamano: b.length, leer: async (d, h) => b.subarray(d, h) };
  }
  if (!("byteLength" in fuente) && typeof (fuente as Blob).slice === "function") {
    const blob = fuente as Blob;
    return { tamano: blob.size, leer: async (d, h) => new Uint8Array(await blob.slice(d, h).arrayBuffer()) };
  }
  const b = new Uint8Array(fuente as ArrayBuffer);
  return { tamano: b.length, leer: async (d, h) => b.subarray(d, h) };
}

/**
 * Abre un ZIP: lee su índice (el directorio central) y deja sacar cada fichero
 * cuando se pida. Lanza `ZipIlegible` con el motivo si no puede.
 */
export async function abrirZip(fuente: Blob | ArrayBuffer | Uint8Array): Promise<ZipAbierto> {
  const origen = origenDe(fuente);
  if (!pareceZip(await origen.leer(0, 4))) throw new ZipIlegible("El fichero no es un ZIP: no empieza por la firma de un ZIP.");
  const entradas = await leerDirectorioCentral(origen);
  return { entradas, extraer: (e) => extraer(origen, e) };
}

/**
 * Cuál es el CSV de resumen de entre los ficheros del ZIP: `workouts.csv` (el
 * que baja «Export Data») o, si no está, el único CSV que haya. `null` si no
 * hay ningún CSV. Con varios y ninguno que se llame así, se para y se dice
 * (`ZipIlegible`): elegir a ciegas entre dos CSV es adivinar.
 */
export function elegirCsv(entradas: readonly EntradaDeZip[]): EntradaDeZip | null {
  const csvs = entradas.filter((e) => e.nombre.toLowerCase().endsWith(".csv"));
  if (csvs.length === 0) return null;
  const elegido =
    csvs.find((e) => e.nombre.toLowerCase().endsWith("workouts.csv")) ?? (csvs.length === 1 ? csvs[0] : null);
  if (!elegido)
    throw new ZipIlegible(
      `El ZIP trae ${csvs.length} CSV y ninguno se llama workouts.csv: ${csvs.map((e) => e.nombre).join(", ")}. Saca a mano el que quieras y pégalo.`,
    );
  return elegido;
}

/** «Dentro del ZIP no hay ningún CSV. Lo que hay es: …» */
export function sinCsv(entradas: readonly EntradaDeZip[]): ZipIlegible {
  return new ZipIlegible(
    `Dentro del ZIP no hay ningún CSV. Lo que hay es: ${entradas
      .slice(0, 6)
      .map((e) => e.nombre)
      .join(", ")}${entradas.length > 6 ? `, y ${entradas.length - 6} más` : ""}.`,
  );
}

/**
 * Saca del ZIP el `workouts.csv` (o, si no está, el único CSV que haya).
 *
 * Devuelve el TEXTO, ya decodado como UTF-8 y sin BOM: es lo que come el
 * lector de pegados. Lanza `ZipIlegible` con el motivo escrito cuando no puede
 * — que se pinta tal cual, porque «no se ha podido leer el fichero» no le
 * sirve a nadie para decidir qué hacer.
 */
export async function leerCsvDelZip(fuente: Blob | ArrayBuffer | Uint8Array): Promise<{ nombre: string; texto: string }> {
  const zip = await abrirZip(fuente);
  if (zip.entradas.length === 0) throw new ZipIlegible("El ZIP no lleva ningún fichero dentro.");
  const elegido = elegirCsv(zip.entradas);
  if (!elegido) throw sinCsv(zip.entradas);
  const crudos = await zip.extraer(elegido);
  const texto = decodificarUtf8(crudos, elegido.nombre);
  return { nombre: elegido.nombre, texto };
}

/* -------------------------------------------------------------------------- */
/* Las tripas                                                                  */
/* -------------------------------------------------------------------------- */

async function leerDirectorioCentral(origen: Origen): Promise<EntradaDeZip[]> {
  // El EOCD está al final, pero puede llevar un comentario detrás (máx 64 KB),
  // así que se busca hacia atrás en vez de asumir que está pegado al borde.
  const desdeCola = Math.max(0, origen.tamano - 66_022);
  const cola = await origen.leer(desdeCola, origen.tamano);
  const dvCola = new DataView(cola.buffer, cola.byteOffset, cola.byteLength);
  let eocd = -1;
  for (let i = cola.length - 22; i >= 0; i--) {
    if (dvCola.getUint32(i, true) === FIRMA_EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new ZipIlegible("El ZIP está incompleto: le falta el índice del final. Vuelve a descargarlo.");

  const nEntradas = dvCola.getUint16(eocd + 10, true);
  const tamIndice = dvCola.getUint32(eocd + 12, true);
  const inicioIndice = dvCola.getUint32(eocd + 16, true);
  if (inicioIndice === 0xffffffff || tamIndice === 0xffffffff || nEntradas === 0xffff)
    throw new ZipIlegible("El ZIP usa el formato ZIP64, que este lector no abre. Descomprímelo y pega el CSV.");
  if (inicioIndice + tamIndice > desdeCola + eocd)
    throw new ZipIlegible("El índice del ZIP no cuadra: el fichero está dañado.");

  const indice = await origen.leer(inicioIndice, inicioIndice + tamIndice);
  const dv = new DataView(indice.buffer, indice.byteOffset, indice.byteLength);
  const out: EntradaDeZip[] = [];
  let off = 0;
  for (let i = 0; i < nEntradas; i++) {
    if (off + 46 > indice.length || dv.getUint32(off, true) !== FIRMA_CENTRAL)
      throw new ZipIlegible("El índice del ZIP no cuadra: el fichero está dañado.");
    const metodo = dv.getUint16(off + 10, true);
    const tamComprimido = dv.getUint32(off + 20, true);
    const tamOriginal = dv.getUint32(off + 24, true);
    const nLen = dv.getUint16(off + 28, true);
    const eLen = dv.getUint16(off + 30, true);
    const cLen = dv.getUint16(off + 32, true);
    const offsetLocal = dv.getUint32(off + 42, true);
    const nombre = new TextDecoder("utf-8").decode(indice.subarray(off + 46, off + 46 + nLen));
    out.push({ nombre, metodo, tamComprimido, tamOriginal, offsetLocal });
    off += 46 + nLen + eLen + cLen;
  }
  return out;
}

async function extraer(origen: Origen, e: EntradaDeZip): Promise<Uint8Array> {
  const off = e.offsetLocal;
  const cabecera = off + 30 <= origen.tamano ? await origen.leer(off, off + 30) : new Uint8Array(0);
  const dv = new DataView(cabecera.buffer, cabecera.byteOffset, cabecera.byteLength);
  if (cabecera.length < 30 || dv.getUint32(0, true) !== FIRMA_LOCAL)
    throw new ZipIlegible(`Dentro del ZIP, «${e.nombre}» no está donde el índice dice que está.`);
  const nLen = dv.getUint16(26, true);
  const eLen = dv.getUint16(28, true);
  const inicio = off + 30 + nLen + eLen;
  // Los tamaños se toman del DIRECTORIO CENTRAL, nunca de aquí: ver la trampa
  // nº 1 de la cabecera del fichero.
  const datos = await origen.leer(inicio, inicio + e.tamComprimido);

  if (e.metodo === 0) return datos; // guardado sin comprimir
  if (e.metodo !== 8)
    throw new ZipIlegible(
      `«${e.nombre}» va comprimido con un método que este lector no abre (${e.metodo}). Descomprímelo y pega el CSV.`,
    );
  return pasarPor(datos, "deflate-raw");
}

/** Pasa unos bytes por `DecompressionStream` (desinflar un ZIP, abrir un gzip). */
async function pasarPor(datos: Uint8Array, formato: "deflate-raw" | "gzip"): Promise<Uint8Array> {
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
    .pipeThrough(new DecompressionStream(formato) as unknown as ReadableWritablePair<Uint8Array, Uint8Array>)
    .getReader();
  const trozos: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await lector.read();
      if (done) break;
      trozos.push(value);
      total += value.length;
    }
  } catch (err) {
    throw new ZipIlegible(`No he podido descomprimir: los datos están dañados (${err instanceof Error ? err.message : String(err)}).`);
  }
  const out = new Uint8Array(total);
  let i = 0;
  for (const t of trozos) {
    out.set(t, i);
    i += t.length;
  }
  return out;
}
