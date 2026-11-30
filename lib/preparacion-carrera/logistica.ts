/**
 * LA LOGÍSTICA OFICIAL de una carrera del catálogo (`carreras_catalogo.
 * logistica`, migración 20261128100000): dónde está la salida y la meta, la
 * recogida del dorsal, la feria, la consigna, el cierre de cajones y una nota
 * de transporte. Forma: docs/specs/preparar-carrera/DISENO-chatbot-y-entorno.md §7.2.
 *
 * Puro y sin dependencias (se puede copiar como espejo a Nexo). Lo llaman:
 *   · `catalogo-desde-json.ts`, al leer los ficheros de datos
 *     (`logisticaDesdeJson(v, { conCoordenadas: false })`: las coordenadas de
 *     salida y meta NUNCA vienen del fichero, las pone el geocoding);
 *   · `scripts/importar-catalogo-carreras.ts`, para no pisar las coordenadas
 *     ya puestas (`conservarCoordenadas`) y para ponerlas (`--coordenadas`);
 *   · `scripts/importar-entorno-carreras.ts`, para medir desde la salida
 *     (`puntoDeSalida`);
 *   · quien lea la columna de la base (informe, chat): `logisticaDesdeJson(v)`
 *     valida lo que haya y devuelve solo lo bien formado;
 *   · `plan.ts` (`salidaDelAtleta`), para la oleada de cada uno (`oleadaDelTiempo`).
 *
 * Regla: lo mal formado se DESCARTA (una hora «10h», una fecha imposible, una
 * URL que no es https) y se dice en `descartes`; nunca se arregla ni se adivina.
 */

import { fmtEntre } from "./rango";

/**
 * UN ENLACE DEL CATÁLOGO que se puede guardar y pintar: https con anfitrión,
 * sin espacios y como mucho `tope` caracteres; si no, `null`. La MISMA regla
 * que el CHECK `carreras_catalogo_enlaces_https` (20261128180000) sobre
 * `fuentes`, `cortes.url` y `logistica.*.url`. Un sitio: lo usan esta
 * logística y el importador del catálogo (`catalogo-desde-json.ts`).
 */
export function enlaceSeguro(v: unknown, tope = 500): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return s.length <= tope && /^https:\/\/[A-Za-z0-9]\S*$/.test(s) ? s : null;
}

export interface PuntoDeLaCarrera {
  /** Tal y como lo dice la organización («Avenida de María Luisa»). */
  lugar: string | null;
  /** Las pone `--coordenadas` (Nominatim, a menos de 15 km de la sede). */
  lat: number | null;
  lon: number | null;
}

export interface DiaDeDorsal {
  /** YYYY-MM-DD. */
  fecha: string;
  /** HH:MM, hora local. */
  desde: string | null;
  hasta: string | null;
}

/**
 * El horario de un día de recogida tal como se pinta y se le da al chat:
 * «10:00–20:00», «hasta 09:00» (Santa Pola publica así el 24 de enero),
 * «desde 10:00» o, sin ninguna hora, «sin horario publicado».
 */
export function horarioDelDia(d: Pick<DiaDeDorsal, "desde" | "hasta">): string {
  if (d.desde && d.hasta) return fmtEntre(d.desde, d.hasta);
  if (d.hasta) return `hasta ${d.hasta}`;
  if (d.desde) return `desde ${d.desde}`;
  return "sin horario publicado";
}

/**
 * Un SITIO de la logística que puede ir al mapa (MAPA-RECORRIDO.md §8): el `lugar` tal
 * como lo dice la organización y, aparte, `referencia`, lo que se le pregunta a
 * Nominatim para situarlo («Centro Comercial Aqua»), del mismo texto oficial. Las
 * coordenadas, como las de la salida y la meta: NUNCA del fichero, las pone `--coordenadas`.
 */
export interface SitioDeLaLogistica {
  lugar: string | null;
  referencia?: string | null;
  lat?: number | null;
  lon?: number | null;
}

/** Una oleada de la salida: su hora y la marca acreditada que la da («2:50:00»–«2:59:59»; `null` = sin tope). */
export interface Oleada {
  n: number;
  /** HH:MM, hora local. */
  hora: string;
  marca_desde: string | null;
  marca_hasta: string | null;
}

/**
 * UN HECHO de la logística con su fuente (decisión del dueño, 29-nov: hechos con su
 * fuente, nada de prosa copiada): «Metro línea 10 hasta Amado Granell-Montolivet,
 * desde las 06:00». Cada uno lleva su URL https.
 */
export interface HechoDeLogistica {
  tema: TemaDeLogistica;
  /** Corto, con nuestras palabras: ≤ `TOPE_DEL_HECHO` caracteres. */
  texto: string;
  url: string;
}

/** Los temas de los hechos (llegar a la salida · bolsas y cajones · tras la meta). */
export const TEMAS_DE_LOGISTICA = [
  "transporte",
  "cortes",
  "aparcamiento",
  "hora",
  "consigna",
  "cajones",
  "oleadas",
  "medalla",
  "avituallamiento",
  "bolsa",
  "salida",
  "encuentro",
  "duchas",
  "otro",
] as const;
export type TemaDeLogistica = (typeof TEMAS_DE_LOGISTICA)[number];
export const TOPE_DEL_HECHO = 200;

export interface Logistica {
  salida?: PuntoDeLaCarrera;
  meta?: PuntoDeLaCarrera;
  dorsal?: { lugar: string | null; direccion: string | null; dias: DiaDeDorsal[]; url: string | null };
  feria?: { nombre: string | null; lugar: string | null; url: string | null };
  /** `cierre`: hasta cuándo se entrega la bolsa (la que manda en el «día D»); `abre`/`hasta`: el servicio. */
  consigna?: { lugar: string | null; cierre: string | null; url: string | null; abre?: string | null; hasta?: string | null } & Omit<SitioDeLaLogistica, "lugar">;
  /** `cierre`: cuándo cierran los cajones; `abre`, cuándo abren; las oleadas por marca. */
  cajones?: { cierre: string | null; url: string | null; abre?: string | null; lugar?: string | null; oleadas?: Oleada[] } & Omit<SitioDeLaLogistica, "lugar">;
  transporte?: { nota: string | null; url: string | null };
  /** Los puntos de encuentro con la familia tras la meta («A», «B»…). */
  encuentro?: { puntos: Array<SitioDeLaLogistica & { nombre: string }>; url: string | null };
  /** Llegar a la salida: transporte, calles cortadas, aparcamiento, a qué hora. */
  llegada?: { hechos: HechoDeLogistica[] };
  /** Bolsas y cajones: consigna, cajón por marca, oleadas. */
  antes_de_salir?: { hechos: HechoDeLogistica[] };
  /** Tras la meta: medalla, avituallamiento, bolsa, salida del recinto, encuentro. */
  tras_la_meta?: { hechos: HechoDeLogistica[] };
}

export const BLOQUES_DE_LOGISTICA = ["salida", "meta", "dorsal", "feria", "consigna", "cajones", "transporte", "encuentro", "llegada", "antes_de_salir", "tras_la_meta"] as const;
export type BloqueDeLogistica = (typeof BLOQUES_DE_LOGISTICA)[number];

type Crudo = Record<string, unknown>;
const obj = (v: unknown): Crudo | null => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Crudo) : null);

export interface LogisticaLeida {
  /** null = no hay nada bien formado. */
  logistica: Logistica | null;
  /** «logistica.dorsal.dias[1].desde: «10h» no es HH:MM». */
  descartes: string[];
}

/** Lee y valida `logistica` (del fichero o de la base). */
export function logisticaDesdeJson(v: unknown, { conCoordenadas = true }: { conCoordenadas?: boolean } = {}): LogisticaLeida {
  const descartes: string[] = [];
  if (v === null || v === undefined) return { logistica: null, descartes };
  const raiz = obj(v);
  if (!raiz) return { logistica: null, descartes: ["logistica: no es un objeto"] };

  const ruta = (b: string, c: string) => `logistica.${b}.${c}`;
  const texto = (o: Crudo, b: string, c: string, max: number): string | null => {
    const x = o[c];
    if (x === null || x === undefined) return null;
    if (typeof x === "string" && x.trim() !== "" && x.trim().length <= max) return x.replace(/\s+/g, " ").trim();
    descartes.push(`${ruta(b, c)}: no es un texto de 1 a ${max} caracteres`);
    return null;
  };
  const hora = (o: Crudo, b: string, c: string): string | null => {
    const x = o[c];
    if (x === null || x === undefined) return null;
    if (typeof x === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(x.trim())) return x.trim();
    descartes.push(`${ruta(b, c)}: «${String(x)}» no es HH:MM`);
    return null;
  };
  const enlace = (o: Crudo, b: string): string | null => {
    const x = o.url;
    if (x === null || x === undefined) return null;
    const url = enlaceSeguro(x);
    if (url) return url;
    descartes.push(`${ruta(b, "url")}: «${String(x)}» no es una URL https`);
    return null;
  };
  const coordenada = (o: Crudo, b: string, c: "lat" | "lon"): number | null => {
    const x = o[c];
    if (x === null || x === undefined) return null;
    if (!conCoordenadas) {
      descartes.push(`${ruta(b, c)}: las coordenadas no vienen del fichero (las pone --coordenadas)`);
      return null;
    }
    const tope = c === "lat" ? 90 : 180;
    if (typeof x === "number" && Number.isFinite(x) && Math.abs(x) <= tope) return x;
    descartes.push(`${ruta(b, c)}: «${String(x)}» no es una coordenada`);
    return null;
  };

  const l: Logistica = {};
  const bloque = (b: BloqueDeLogistica): Crudo | null => {
    const x = raiz[b];
    if (x === null || x === undefined) return null;
    const o = obj(x);
    if (!o) descartes.push(`logistica.${b}: no es un objeto`);
    return o;
  };
  const algo = (o: object) => Object.values(o).some((x) => x !== null && !(Array.isArray(x) && x.length === 0));

  for (const b of ["salida", "meta"] as const) {
    const o = bloque(b);
    if (!o) continue;
    const p: PuntoDeLaCarrera = { lugar: texto(o, b, "lugar", 200), lat: coordenada(o, b, "lat"), lon: coordenada(o, b, "lon") };
    if (p.lat === null || p.lon === null) {
      p.lat = null;
      p.lon = null;
    }
    if (algo(p)) l[b] = p;
  }

  const d = bloque("dorsal");
  if (d) {
    const dias: DiaDeDorsal[] = [];
    if (Array.isArray(d.dias)) {
      d.dias.forEach((x, i) => {
        const o = obj(x);
        const f = o?.fecha;
        if (!o || !esFecha(f)) {
          descartes.push(`logistica.dorsal.dias[${i}]: sin fecha YYYY-MM-DD válida`);
          return;
        }
        dias.push({ fecha: f, desde: hora(o, `dorsal.dias[${i}]`, "desde"), hasta: hora(o, `dorsal.dias[${i}]`, "hasta") });
      });
    } else if (d.dias !== null && d.dias !== undefined) descartes.push("logistica.dorsal.dias: no es una lista");
    const dorsal = { lugar: texto(d, "dorsal", "lugar", 200), direccion: texto(d, "dorsal", "direccion", 300), dias, url: enlace(d, "dorsal") };
    if (algo(dorsal)) l.dorsal = dorsal;
  }

  const f = bloque("feria");
  if (f) {
    const feria = { nombre: texto(f, "feria", "nombre", 200), lugar: texto(f, "feria", "lugar", 200), url: enlace(f, "feria") };
    if (algo(feria)) l.feria = feria;
  }
  /** Lo añadido el 29-nov (sitio en el mapa, horas del servicio): solo si viene, para no cambiar la forma de lo de siempre. */
  const opcionales = (o: Crudo, b: string, campos: ReadonlyArray<readonly [string, "hora" | "texto"]>): Record<string, string | number> => {
    const fuera: Record<string, string | number> = {};
    for (const [campo, tipo] of campos) {
      const v = tipo === "hora" ? hora(o, b, campo) : texto(o, b, campo, 200);
      if (v !== null) fuera[campo] = v;
    }
    const lat = coordenada(o, b, "lat");
    const lon = coordenada(o, b, "lon");
    if (lat !== null && lon !== null) Object.assign(fuera, { lat, lon });
    return fuera;
  };
  const c = bloque("consigna");
  if (c) {
    const consigna = {
      lugar: texto(c, "consigna", "lugar", 200),
      cierre: hora(c, "consigna", "cierre"),
      url: enlace(c, "consigna"),
      ...opcionales(c, "consigna", [
        ["abre", "hora"],
        ["hasta", "hora"],
        ["referencia", "texto"],
      ]),
    };
    if (algo(consigna)) l.consigna = consigna;
  }
  const k = bloque("cajones");
  if (k) {
    const oleadas = oleadasDe(k.oleadas, descartes);
    const cajones = {
      cierre: hora(k, "cajones", "cierre"),
      url: enlace(k, "cajones"),
      ...opcionales(k, "cajones", [
        ["abre", "hora"],
        ["lugar", "texto"],
        ["referencia", "texto"],
      ]),
      ...(oleadas.length > 0 ? { oleadas } : {}),
    };
    if (algo(cajones)) l.cajones = cajones;
  }
  const t = bloque("transporte");
  if (t) {
    const transporte = { nota: texto(t, "transporte", "nota", 300), url: enlace(t, "transporte") };
    if (algo(transporte)) l.transporte = transporte;
  }

  const e = bloque("encuentro");
  if (e) {
    const puntos: Array<SitioDeLaLogistica & { nombre: string }> = [];
    if (Array.isArray(e.puntos)) {
      e.puntos.forEach((x, i) => {
        const o = obj(x);
        const b = `encuentro.puntos[${i}]`;
        const nombre = o ? texto(o, b, "nombre", 40) : null;
        const lugar = o ? texto(o, b, "lugar", 200) : null;
        if (!o || !nombre || !lugar) {
          descartes.push(`logistica.${b}: sin nombre o sin lugar`);
          return;
        }
        puntos.push({ nombre, lugar, ...opcionales(o, b, [["referencia", "texto"]]) });
      });
    } else if (e.puntos !== null && e.puntos !== undefined) descartes.push("logistica.encuentro.puntos: no es una lista");
    if (puntos.length > 0) l.encuentro = { puntos, url: enlace(e, "encuentro") };
  }
  for (const b of ["llegada", "antes_de_salir", "tras_la_meta"] as const) {
    const o = bloque(b);
    if (!o) continue;
    const hechos = hechosDe(o.hechos, b, descartes);
    if (hechos.length > 0) l[b] = { hechos };
  }

  for (const clave of Object.keys(raiz)) {
    if (!(BLOQUES_DE_LOGISTICA as readonly string[]).includes(clave)) descartes.push(`logistica.${clave}: bloque desconocido`);
  }
  return { logistica: Object.keys(l).length > 0 ? l : null, descartes };
}

const MARCA = /^\d{1,2}:[0-5]\d:[0-5]\d$/;

/** «3:56:00» → 14 160 s; lo que no es «H:MM:SS», null. */
export function marcaEnSegundos(m: string | null | undefined): number | null {
  if (!m || !MARCA.test(m)) return null;
  const [h, mm, s] = m.split(":").map(Number) as [number, number, number];
  return h * 3600 + mm * 60 + s;
}

/**
 * LA OLEADA DE UN TIEMPO (juicio de calidad 29-nov, bloqueante 1): la de la tabla
 * oficial cuyo tramo de marca contiene `tiempo_s` («3:56:00»–«4:09:59»: los dos
 * extremos dentro, al segundo; `null` = sin tope por ese lado). `null` si no hay
 * tabla o ninguna fila lo contiene: entonces no se adivina la oleada.
 */
export function oleadaDelTiempo(oleadas: readonly Oleada[] | null | undefined, tiempo_s: number | null): Oleada | null {
  if (!oleadas || oleadas.length === 0 || tiempo_s === null || !Number.isFinite(tiempo_s)) return null;
  const t = Math.round(tiempo_s);
  return (
    [...oleadas]
      .sort((a, b) => a.hora.localeCompare(b.hora) || a.n - b.n)
      .find((o) => {
        const desde = marcaEnSegundos(o.marca_desde);
        const hasta = marcaEnSegundos(o.marca_hasta);
        return (desde === null || t >= desde) && (hasta === null || t <= hasta);
      }) ?? null
  );
}

/** Las oleadas bien formadas (número, HH:MM y marcas «H:MM:SS» o null); las demás, a `descartes`. */
function oleadasDe(v: unknown, descartes: string[]): Oleada[] {
  if (v === null || v === undefined) return [];
  if (!Array.isArray(v)) {
    descartes.push("logistica.cajones.oleadas: no es una lista");
    return [];
  }
  const fuera: Oleada[] = [];
  const marca = (m: unknown): string | null | undefined => (m === null || m === undefined ? null : typeof m === "string" && MARCA.test(m) ? m : undefined);
  v.forEach((x, i) => {
    const o = obj(x);
    const desde = marca(o?.marca_desde);
    const hasta = marca(o?.marca_hasta);
    const n = o?.n;
    const h = o?.hora;
    if (!o || typeof n !== "number" || !Number.isInteger(n) || n < 1 || typeof h !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(h) || desde === undefined || hasta === undefined) {
      descartes.push(`logistica.cajones.oleadas[${i}]: sin n, hora HH:MM o marcas H:MM:SS`);
      return;
    }
    fuera.push({ n, hora: h, marca_desde: desde, marca_hasta: hasta });
  });
  return fuera;
}

/** Los hechos bien formados (tema conocido, texto corto, URL https); los demás, a `descartes`. */
function hechosDe(v: unknown, b: string, descartes: string[]): HechoDeLogistica[] {
  if (!Array.isArray(v)) {
    if (v !== null && v !== undefined) descartes.push(`logistica.${b}.hechos: no es una lista`);
    return [];
  }
  const fuera: HechoDeLogistica[] = [];
  v.forEach((x, i) => {
    const o = obj(x);
    const tema = o?.tema;
    const texto = typeof o?.texto === "string" ? o.texto.replace(/\s+/g, " ").trim() : "";
    const url = enlaceSeguro(o?.url);
    if (!o || !(TEMAS_DE_LOGISTICA as readonly unknown[]).includes(tema) || !texto || texto.length > TOPE_DEL_HECHO || !url) {
      descartes.push(`logistica.${b}.hechos[${i}]: sin tema conocido, texto de 1 a ${TOPE_DEL_HECHO} caracteres o URL https`);
      return;
    }
    fuera.push({ tema: tema as TemaDeLogistica, texto, url });
  });
  return fuera;
}

/** YYYY-MM-DD y un día que existe (no el 30 de febrero). */
function esFecha(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** Las URL de cada bloque, para `fuentes` («logistica.dorsal» → URL). */
export function fuentesDeLogistica(l: Logistica | null): Record<string, string> {
  const fuera: Record<string, string> = {};
  if (!l) return fuera;
  for (const b of BLOQUES_DE_LOGISTICA) {
    const x = l[b] as { url?: string | null; hechos?: HechoDeLogistica[] } | undefined;
    const u = x?.url ?? x?.hechos?.[0]?.url;
    if (u) fuera[`logistica.${b}`] = u;
  }
  return fuera;
}

const mismoLugar = (a: string | null, b: string | null) =>
  !!a && !!b && a.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim() === b.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/**
 * La logística del fichero con las coordenadas que YA tiene la base: el
 * fichero nunca trae `lat/lon` de salida y meta, y reimportarlo no puede
 * borrar las que puso `--coordenadas`. Solo se conservan si el `lugar` es el
 * mismo; si cambió, se quedan en null y `--coordenadas` las vuelve a buscar.
 */
export function conservarCoordenadas(delFichero: Logistica | null, deLaBase: unknown): Logistica | null {
  if (!delFichero) return null;
  const base = logisticaDesdeJson(deLaBase).logistica;
  const fuera: Logistica = { ...delFichero };
  for (const b of ["salida", "meta"] as const) {
    const nuevo = delFichero[b];
    const viejo = base?.[b];
    if (nuevo && viejo && viejo.lat !== null && viejo.lon !== null && mismoLugar(nuevo.lugar, viejo.lugar)) {
      fuera[b] = { ...nuevo, lat: viejo.lat, lon: viejo.lon };
    }
  }
  // Los sitios del mapa (consigna, cajones, encuentro): lo mismo, por lo que se busca.
  if (base) {
    for (const s of sitiosDeLaLogistica(fuera)) {
      const viejo = sitiosDeLaLogistica(base).find((v) => v.clave === s.clave && v.lat !== null && v.lon !== null && mismoLugar(v.buscar, s.buscar));
      if (viejo && (s.lat === null || s.lon === null)) Object.assign(fuera, conCoordenadas(fuera, s.clave, viejo.lat!, viejo.lon!));
    }
  }
  return fuera;
}

/** Un sitio de la logística que puede ir al mapa, con lo que se busca para situarlo. */
export interface SitioParaSituar {
  /** «consigna», «cajones» o «encuentro.<i>». */
  clave: string;
  /** Lo que se le pregunta a Nominatim: la `referencia` o, sin ella, el `lugar`. */
  buscar: string;
  lat: number | null;
  lon: number | null;
}

/** La consigna, los cajones y los puntos de encuentro que tienen lugar (la salida y la meta van aparte). */
export function sitiosDeLaLogistica(l: Logistica | null): SitioParaSituar[] {
  if (!l) return [];
  const uno = (clave: string, x: (SitioDeLaLogistica & { lugar?: string | null }) | undefined): SitioParaSituar[] => {
    const buscar = x?.referencia ?? x?.lugar ?? null;
    return buscar ? [{ clave, buscar, lat: typeof x?.lat === "number" ? x.lat : null, lon: typeof x?.lon === "number" ? x.lon : null }] : [];
  };
  return [
    ...uno("consigna", l.consigna as SitioDeLaLogistica | undefined),
    ...uno("cajones", l.cajones ? ({ lugar: l.cajones.lugar ?? null, referencia: l.cajones.referencia, lat: l.cajones.lat, lon: l.cajones.lon } as SitioDeLaLogistica) : undefined),
    ...(l.encuentro?.puntos ?? []).flatMap((p, i) => uno(`encuentro.${i}`, p)),
  ];
}

/** La logística con las coordenadas de un sitio puestas (sin tocar lo demás). */
export function conCoordenadas(l: Logistica, clave: string, lat: number, lon: number): Logistica {
  if (clave === "consigna" && l.consigna) return { ...l, consigna: { ...l.consigna, lat, lon } };
  if (clave === "cajones" && l.cajones) return { ...l, cajones: { ...l.cajones, lat, lon } };
  const i = /^encuentro\.(\d+)$/.exec(clave)?.[1];
  if (i !== undefined && l.encuentro?.puntos[Number(i)]) {
    return { ...l, encuentro: { ...l.encuentro, puntos: l.encuentro.puntos.map((p, j) => (j === Number(i) ? { ...p, lat, lon } : p)) } };
  }
  return l;
}

/** Desde dónde medir el entorno: la salida si tiene coordenadas; si no, null (= la sede). */
export function puntoDeSalida(logistica: unknown): { lat: number; lon: number } | null {
  const s = logisticaDesdeJson(logistica).logistica?.salida;
  return s && s.lat !== null && s.lon !== null ? { lat: s.lat, lon: s.lon } : null;
}
