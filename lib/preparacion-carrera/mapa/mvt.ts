/**
 * LEER UNA TESELA VECTORIAL (Mapbox Vector Tile 2.1, protobuf) sin dependencias: lo
 * justo para dibujar la base del mapa de la guía (MAPA-RECORRIDO.md §2) con las teselas
 * de OpenFreeMap (esquema OpenMapTiles). Capas, propiedades y geometría en coordenadas
 * de la tesela (0..`extent`, y hacia abajo). Instalar `@mapbox/vector-tile` + `pbf`
 * tocaría `package-lock.json` desde Windows (memoria «CI: el lockfile de Windows rompe
 * Linux»); el formato son cuatro mensajes y cabe aquí.
 *
 * Lo usa `dibujar-base.ts` (del script del catálogo). Puro: entra un `Uint8Array` ya
 * descomprimido (el gzip lo quita el script).
 */

export type ValorMvt = string | number | boolean;

export interface ElementoMvt {
  /** 1 punto · 2 línea · 3 polígono. */
  tipo: 1 | 2 | 3;
  propiedades: Record<string, ValorMvt>;
  /** Partes (anillos o líneas) de [x, y] en coordenadas de la tesela. */
  geometria: Array<Array<[number, number]>>;
}

export interface CapaMvt {
  extent: number;
  elementos: ElementoMvt[];
}

class Lector {
  pos = 0;
  constructor(
    readonly b: Uint8Array,
    readonly fin = b.length,
  ) {}
  varint(): number {
    let res = 0;
    let mul = 1;
    for (let i = 0; i < 10; i++) {
      if (this.pos >= this.fin) throw new Error("tesela cortada");
      const byte = this.b[this.pos++]!;
      res += (byte & 0x7f) * mul;
      if (byte < 0x80) return res;
      mul *= 128;
    }
    throw new Error("varint demasiado largo");
  }
  /** Un trozo con prefijo de longitud: [desde, hasta). */
  trozo(): [number, number] {
    const n = this.varint();
    const desde = this.pos;
    this.pos += n;
    if (this.pos > this.fin) throw new Error("tesela cortada");
    return [desde, this.pos];
  }
  saltar(tipo: number): void {
    if (tipo === 0) this.varint();
    else if (tipo === 1) this.pos += 8;
    else if (tipo === 2) this.trozo();
    else if (tipo === 5) this.pos += 4;
    else throw new Error(`tipo de campo desconocido: ${tipo}`);
  }
}

const zigzag = (n: number) => (n % 2 === 1 ? -(n + 1) / 2 : n / 2);
const texto = (b: Uint8Array, [d, h]: [number, number]) => new TextDecoder().decode(b.subarray(d, h));

function valor(b: Uint8Array, [d, h]: [number, number]): ValorMvt | null {
  const l = new Lector(b, h);
  l.pos = d;
  let v: ValorMvt | null = null;
  while (l.pos < h) {
    const clave = l.varint();
    const campo = Math.floor(clave / 8);
    const tipo = clave & 7;
    if (campo === 1 && tipo === 2) v = texto(b, l.trozo());
    else if (campo === 2 && tipo === 5) {
      v = new DataView(b.buffer, b.byteOffset + l.pos, 4).getFloat32(0, true);
      l.pos += 4;
    } else if (campo === 3 && tipo === 1) {
      v = new DataView(b.buffer, b.byteOffset + l.pos, 8).getFloat64(0, true);
      l.pos += 8;
    } else if ((campo === 4 || campo === 5) && tipo === 0) v = l.varint();
    else if (campo === 6 && tipo === 0) v = zigzag(l.varint());
    else if (campo === 7 && tipo === 0) v = l.varint() !== 0;
    else l.saltar(tipo);
  }
  return v;
}

function empaquetados(b: Uint8Array, [d, h]: [number, number]): number[] {
  const l = new Lector(b, h);
  l.pos = d;
  const fuera: number[] = [];
  while (l.pos < h) fuera.push(l.varint());
  return fuera;
}

/** Los comandos de geometría (MoveTo 1, LineTo 2, ClosePath 7) a partes de [x, y]. */
export function geometriaDe(cmds: readonly number[]): Array<Array<[number, number]>> {
  const partes: Array<Array<[number, number]>> = [];
  let actual: Array<[number, number]> | null = null;
  let x = 0;
  let y = 0;
  let i = 0;
  while (i < cmds.length) {
    const c = cmds[i++]!;
    const id = c & 7;
    const n = c >> 3;
    if (id === 7) {
      if (actual && actual.length > 0) actual.push([actual[0]![0], actual[0]![1]]);
      continue;
    }
    for (let k = 0; k < n && i + 1 < cmds.length; k++) {
      x += zigzag(cmds[i++]!);
      y += zigzag(cmds[i++]!);
      if (id === 1) {
        actual = [[x, y]];
        partes.push(actual);
      } else if (actual) actual.push([x, y]);
    }
  }
  return partes;
}

/**
 * Las capas de una tesela. `soloCapas`: las que interesan (las demás ni se leen).
 */
export function leerTesela(b: Uint8Array, soloCapas?: ReadonlySet<string>): Record<string, CapaMvt> {
  const fuera: Record<string, CapaMvt> = {};
  const l = new Lector(b);
  while (l.pos < l.fin) {
    const clave = l.varint();
    if (clave >> 3 !== 3 || (clave & 7) !== 2) {
      l.saltar(clave & 7);
      continue;
    }
    const [d, h] = l.trozo();
    const c = new Lector(b, h);
    c.pos = d;
    let nombre = "";
    let extent = 4096;
    const claves: string[] = [];
    const valores: Array<ValorMvt | null> = [];
    const crudos: Array<[number, number]> = [];
    // Primero el nombre (y si interesa, todo lo demás): los elementos citan claves y valores que vienen detrás.
    while (c.pos < h) {
      const k = c.varint();
      const campo = k >> 3;
      const tipo = k & 7;
      if (campo === 1 && tipo === 2) nombre = texto(b, c.trozo());
      else if (campo === 2 && tipo === 2) crudos.push(c.trozo());
      else if (campo === 3 && tipo === 2) claves.push(texto(b, c.trozo()));
      else if (campo === 4 && tipo === 2) valores.push(valor(b, c.trozo()));
      else if (campo === 5 && tipo === 0) extent = c.varint();
      else c.saltar(tipo);
    }
    if (soloCapas && !soloCapas.has(nombre)) continue;
    const elementos: ElementoMvt[] = [];
    for (const [fd, fh] of crudos) {
      const f = new Lector(b, fh);
      f.pos = fd;
      let tipo = 0;
      let etiquetas: number[] = [];
      let cmds: number[] = [];
      while (f.pos < fh) {
        const k = f.varint();
        const campo = k >> 3;
        const t = k & 7;
        if (campo === 2 && t === 2) etiquetas = empaquetados(b, f.trozo());
        else if (campo === 3 && t === 0) tipo = f.varint();
        else if (campo === 4 && t === 2) cmds = empaquetados(b, f.trozo());
        else f.saltar(t);
      }
      if (tipo !== 1 && tipo !== 2 && tipo !== 3) continue;
      const propiedades: Record<string, ValorMvt> = {};
      for (let i = 0; i + 1 < etiquetas.length; i += 2) {
        const kk = claves[etiquetas[i]!];
        const vv = valores[etiquetas[i + 1]!];
        if (kk !== undefined && vv !== undefined && vv !== null) propiedades[kk] = vv;
      }
      elementos.push({ tipo, propiedades, geometria: geometriaDe(cmds) });
    }
    const ya = fuera[nombre];
    if (ya) ya.elementos.push(...elementos);
    else fuera[nombre] = { extent, elementos };
  }
  return fuera;
}
