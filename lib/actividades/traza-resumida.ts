// ESPEJO de entrenos-atleta/lib/actividades/traza-resumida.ts — idéntico. Un arreglo aquí debe llevarse allí (y al revés).
/**
 * LA TRAZA RESUMIDA de una actividad con GPS — UNA por actividad, la misma
 * forma venga de donde venga (intervals.icu hoy; el .FIT de TrainingPeaks o
 * Garmin mañana). Es el contrato de `docs/specs/tramos-propios/propuesta.md`
 * §2.2 (entrenos-online): los vértices de su recorrido y, EN CADA VÉRTICE, el
 * tiempo, la distancia y unos canales ACUMULADOS. Con ellos, el tiempo, la
 * potencia media, la normalizada, el pulso y la cadencia de CUALQUIER trozo
 * salen de dos restas, sin volver a la serie: un segmento creado mañana se
 * mide sobre todo lo ya guardado.
 *
 * Sirve a dos cosas: DIBUJAR (el mapa de «Mis rutas» de Nexo pinta todas las
 * trazas a la vez leyendo solo `polilinea`) y, en la etapa siguiente, MEDIR
 * («Mis segmentos»). No sustituye a la serie (`streams`), que sigue siendo de
 * donde sale el detalle de una actividad.
 *
 * QUÉ VÉRTICES SE QUEDAN (`TRAZA_RESUMIDA`, valores de la propuesta):
 *   · los que cambian el dibujo (Douglas-Peucker a 3 m);
 *   · los dos lados de cada pausa (un hueco de más de `PAUSA_S` sin grabar);
 *   · y uno al menos cada 10 s, para que interpolar el tiempo en una puerta no
 *     se equivoque más de ~1 s.
 * Si aun así pasan del tope, se aflojan la tolerancia y el paso a la vez.
 *
 * CÓMO SE GUARDA (tabla `actividad_trazas`, migración 20261118110000): la
 * polilínea de siempre (formato de Google, precisión 5) y cada canal como
 * TEXTO con el mismo truco de la polilínea — diferencias entre vértices en
 * base 32 — porque una lista de números en jsonb cuesta ~10 bytes por número
 * y así cuesta de 1 a 5 caracteres. Medido con una salida INVENTADA de 2 h a
 * 1 Hz (el test): 819 vértices y 17 KB con todos los canales (2,8 KB la
 * polilínea), frente a 47 KB como listas en JSON. Unos 8,5 KB por hora; sobre
 * salidas reales lo mide el modo de prueba de `scripts/rellenar-trazas.ts`.
 *
 * Lo llaman quien guarda el detalle de intervals.icu (`detalle.ts` de
 * `lib/intervals/` —`lib/intervals-icu/` en Nexo—, con sesión; en
 * entrenos-online, también la traída sin sesión y `scripts/rellenar-trazas.ts`) y quien las lee (en Nexo,
 * `lib/rutas/trazas-queries.ts`).
 *
 * PURO, con su test al lado. ES EL MISMO FICHERO EN LAS DOS APPS.
 */
import { dtEnMarcha, PAUSA_S, type SerieActividad } from "./serie";
import { codificarPolilinea, decodificarPolilinea, distanciaM, esPosicion, indicesSimplificados, type Punto } from "./traza";

export const TRAZA_RESUMIDA = {
  version: 1,
  /** Douglas-Peucker: lo que un vértice puede apartarse de la recta sin quedarse (m). */
  toleranciaM: 3,
  /** Como mucho, estos segundos entre dos vértices seguidos (fuera de las pausas). */
  verticeCadaS: 10,
  /** Tope de vértices: una salida de 8 h a uno cada 10 s. Por encima se afloja. */
  verticesMaximos: 3_000,
  /** Un GPS que no se aleja esto de su primer punto no es un recorrido (rodillo con el reloj en GPS). */
  gpsQuietoM: 50,
  /** La ventana de la potencia normalizada (s). */
  ventanaNpS: 30,
} as const;

/** La traza en memoria: una lista por canal, todas a la par de los vértices. */
export interface TrazaResumida {
  version: 1;
  /** Latitud y longitud de cada vértice (polilínea, precisión 1e-5 ≈ 1 m). */
  polilinea: string;
  /** Segundos desde el inicio (reloj de pared, con las pausas). */
  t_s: number[];
  /** Distancia acumulada (m). */
  d_m: number[];
  /** Altitud (m), la del reloj. */
  alt_m?: number[];
  /** Segundos GRABANDO acumulados (sin las pausas): el divisor de las medias. */
  mov_s: number[];
  /** Σ vatios·s → potencia media = Δtrabajo / Δmov. */
  trabajo_j?: number[];
  /** Σ (media móvil de 30 s / 10)⁴·s → NP = 10·(Δnp4 / Δmov)^¼. */
  np4?: number[];
  /** Σ pulso·s / 60 → pulso medio = 60·Δlatidos / Δmov. */
  latidos?: number[];
  /** Σ cadencia·s / 60 → cadencia media = 60·Δciclos / Δmov. */
  ciclos?: number[];
  /** `[minLat, minLon, maxLat, maxLon]`. */
  caja: [number, number, number, number];
}

type Canal = "t_s" | "d_m" | "alt_m" | "mov_s" | "trabajo_j" | "np4" | "latidos" | "ciclos";

/** Por cuánto se multiplica cada canal antes de redondear al entero que se guarda. */
const ESCALA: Record<Canal, number> = { t_s: 1, d_m: 10, alt_m: 10, mov_s: 1, trabajo_j: 1, np4: 1, latidos: 10, ciclos: 10 };
const CANALES = Object.keys(ESCALA) as Canal[];
const OBLIGATORIOS: readonly Canal[] = ["t_s", "d_m", "mov_s"];

/** ¿Esta actividad tiene un recorrido de verdad? Rodillo, cinta y mundos virtuales (coordenadas de Zwift), no. */
export function esAlAireLibre(a: { tipo: string | null | undefined; rodillo: boolean | null | undefined }): boolean {
  return a.rodillo !== true && !/^Virtual/.test(a.tipo ?? "");
}

const algun = (v: Array<number | null> | null): v is Array<number | null> => !!v && v.some((x) => x != null);

/** La traza resumida de la serie; `null` si no tiene GPS o no se mueve del sitio. */
export function trazaResumidaDeLaSerie(serie: SerieActividad | null): TrazaResumida | null {
  if (!serie?.lat || !serie.lng) return null;
  const { t } = serie;
  const n = t.length;

  // Las muestras con posición, en orden.
  const con: number[] = [];
  for (let i = 0; i < n; i++) if (esPosicion(serie.lat[i], serie.lng[i])) con.push(i);
  if (con.length < 2) return null;
  const puntos: Punto[] = con.map((i) => [serie.lat![i] as number, serie.lng![i] as number]);
  let lejos = 0;
  for (const p of puntos) lejos = Math.max(lejos, distanciaM(puntos[0], p));
  if (lejos < TRAZA_RESUMIDA.gpsQuietoM) return null;

  // Los acumulados, sobre TODA la serie (también donde no hubo señal).
  const vatios = algun(serie.vatios) ? serie.vatios : null;
  const fc = algun(serie.fc) ? serie.fc : null;
  const cadencia = algun(serie.cadencia) ? serie.cadencia : null;
  const mov = new Float64Array(n);
  const trabajo = new Float64Array(n);
  const np4 = new Float64Array(n);
  const latidos = new Float64Array(n);
  const ciclos = new Float64Array(n);
  // La media móvil de la potencia: una cola de (segundos, vatios) que suma como mucho la ventana.
  const cola: Array<[number, number]> = [];
  let cabeza = 0;
  let enCola = 0;
  let energia = 0;
  for (let i = 1; i < n; i++) {
    const dt = dtEnMarcha(t, i);
    mov[i] = mov[i - 1] + dt;
    latidos[i] = latidos[i - 1] + ((fc?.[i] ?? 0) * dt) / 60;
    ciclos[i] = ciclos[i - 1] + ((cadencia?.[i] ?? 0) * dt) / 60;
    const w = vatios?.[i] ?? 0;
    trabajo[i] = trabajo[i - 1] + w * dt;
    if (dt > 0) {
      cola.push([dt, w]);
      enCola += dt;
      energia += w * dt;
      while (enCola > TRAZA_RESUMIDA.ventanaNpS && cabeza < cola.length) {
        const sobra = enCola - TRAZA_RESUMIDA.ventanaNpS;
        const [d0, w0] = cola[cabeza];
        if (d0 <= sobra) {
          enCola -= d0;
          energia -= w0 * d0;
          cabeza++;
        } else {
          cola[cabeza] = [d0 - sobra, w0];
          enCola -= sobra;
          energia -= w0 * sobra;
        }
      }
    }
    const p30 = enCola > 0 ? energia / enCola : 0;
    np4[i] = np4[i - 1] + (p30 / 10) ** 4 * dt;
  }

  // La distancia: la de la serie; si no la trae, la del propio GPS.
  let distancia: ArrayLike<number> | null = serie.distancia;
  if (!distancia) {
    const d = new Float64Array(n);
    let acum = 0;
    let k = 0;
    for (let i = 0; i < n; i++) {
      if (k + 1 < con.length && con[k + 1] === i) {
        acum += distanciaM(puntos[k], puntos[k + 1]);
        k++;
      }
      d[i] = acum;
    }
    distancia = d;
  }

  // La altitud, sin huecos: lo último que se supo (y, al principio, lo primero).
  let altitud: Float64Array | null = null;
  if (algun(serie.altitud)) {
    altitud = new Float64Array(n);
    let ultima = serie.altitud.find((x) => x != null) as number;
    for (let i = 0; i < n; i++) {
      const a = serie.altitud[i];
      if (a != null) ultima = a;
      altitud[i] = ultima;
    }
  }

  // Qué vértices se quedan.
  let tolerancia: number = TRAZA_RESUMIDA.toleranciaM;
  let cada: number = TRAZA_RESUMIDA.verticeCadaS;
  let elegidos: number[] = [];
  for (let intento = 0; intento < 20; intento++) {
    const guardar = new Uint8Array(con.length);
    for (const k of indicesSimplificados(puntos, tolerancia)) guardar[k] = 1;
    for (let k = 1; k < con.length; k++) {
      if (t[con[k]] - t[con[k - 1]] > PAUSA_S) {
        guardar[k - 1] = 1;
        guardar[k] = 1;
      }
    }
    let ultimo = t[con[0]];
    for (let k = 1; k < con.length - 1; k++) {
      if (guardar[k] === 0 && t[con[k + 1]] - ultimo > cada) guardar[k] = 1;
      if (guardar[k] === 1) ultimo = t[con[k]];
    }
    elegidos = [];
    for (let k = 0; k < con.length; k++) if (guardar[k] === 1) elegidos.push(k);
    if (elegidos.length <= TRAZA_RESUMIDA.verticesMaximos) break;
    tolerancia *= 1.5;
    cada *= 1.5;
  }

  const vertices = elegidos.map((k) => puntos[k]);
  const en = (serieAcumulada: ArrayLike<number>) => elegidos.map((k) => serieAcumulada[con[k]]);
  let minLat = Infinity;
  let minLon = Infinity;
  let maxLat = -Infinity;
  let maxLon = -Infinity;
  for (const [la, lo] of vertices) {
    minLat = Math.min(minLat, la);
    maxLat = Math.max(maxLat, la);
    minLon = Math.min(minLon, lo);
    maxLon = Math.max(maxLon, lo);
  }
  const r5 = (x: number) => Math.round(x * 1e5) / 1e5;
  return redondeada({
    version: 1,
    polilinea: codificarPolilinea(vertices),
    t_s: en(t),
    d_m: en(distancia),
    ...(altitud ? { alt_m: en(altitud) } : {}),
    mov_s: en(mov),
    ...(vatios ? { trabajo_j: en(trabajo), np4: en(np4) } : {}),
    ...(fc ? { latidos: en(latidos) } : {}),
    ...(cadencia ? { ciclos: en(ciclos) } : {}),
    caja: [r5(minLat), r5(minLon), r5(maxLat), r5(maxLon)],
  });
}

/** Cada canal, con la precisión con la que se guarda (así lo que se calcula y lo que se lee son lo mismo). */
function redondeada(traza: TrazaResumida): TrazaResumida {
  const out = { ...traza };
  for (const c of CANALES) {
    const v = traza[c];
    if (v) out[c] = v.map((x) => Math.round(x * ESCALA[c]) / ESCALA[c]);
  }
  return out;
}

/* ------------------------------------------------------------ Cómo se guarda */

/**
 * Una lista de números → texto: cada uno por su escala y redondeado, la
 * DIFERENCIA con el anterior en zigzag y en trozos de 5 bits (+63), como la
 * polilínea de Google. Con aritmética y no con bits: los acumulados pasan de
 * 2³¹.
 */
export function codificarCanal(valores: readonly number[], escala: number): string {
  let out = "";
  let previo = 0;
  for (const v of valores) {
    const entero = Math.round(v * escala);
    const d = entero - previo;
    previo = entero;
    let z = d < 0 ? -2 * d - 1 : 2 * d;
    while (z >= 32) {
      out += String.fromCharCode(32 + (z % 32) + 63);
      z = Math.floor(z / 32);
    }
    out += String.fromCharCode(z + 63);
  }
  return out;
}

/** El texto de `codificarCanal` → la lista. Un texto roto devuelve lo que se pudo leer. */
export function decodificarCanal(texto: string, escala: number): number[] {
  const out: number[] = [];
  let previo = 0;
  let z = 0;
  let peso = 1;
  for (let i = 0; i < texto.length; i++) {
    const b = texto.charCodeAt(i) - 63;
    if (b < 0 || b > 63) break;
    z += (b % 32) * peso;
    peso *= 32;
    if (b < 32) {
      previo += z % 2 === 1 ? -(z + 1) / 2 : z / 2;
      out.push(previo / escala);
      z = 0;
      peso = 1;
    }
  }
  return out;
}

/** La fila de `actividad_trazas` (sin las fechas, que pone la base). */
export interface FilaDeTraza {
  /** `i…` (intervals.icu) o `tp-<uuid>` (TrainingPeaks): el id de la fuente (`lib/actividades/fusion.ts`). */
  actividad_id: string;
  athlete_id: string;
  version: number;
  polilinea: string;
  /** Cada canal, codificado (`codificarCanal`). */
  canales: Record<string, string>;
  min_lat: number;
  min_lon: number;
  max_lat: number;
  max_lon: number;
}

/** La traza → su fila. */
export function filaDeLaTraza(traza: TrazaResumida, actividadId: string, athleteId: string): FilaDeTraza {
  const canales: Record<string, string> = {};
  for (const c of CANALES) {
    const v = traza[c];
    if (v) canales[c] = codificarCanal(v, ESCALA[c]);
  }
  return {
    actividad_id: actividadId,
    athlete_id: athleteId,
    version: traza.version,
    polilinea: traza.polilinea,
    canales,
    min_lat: traza.caja[0],
    min_lon: traza.caja[1],
    max_lat: traza.caja[2],
    max_lon: traza.caja[3],
  };
}

/** La fila → la traza; `null` si no es de una versión que se entienda o sus listas no casan con los vértices. */
export function trazaDeLaFila(fila: Pick<FilaDeTraza, "version" | "polilinea" | "canales" | "min_lat" | "min_lon" | "max_lat" | "max_lon">): TrazaResumida | null {
  if (fila.version !== TRAZA_RESUMIDA.version || typeof fila.polilinea !== "string") return null;
  const vertices = decodificarPolilinea(fila.polilinea).length;
  if (vertices < 2) return null;
  const canales = (fila.canales ?? {}) as Record<string, unknown>;
  const leer = (c: Canal): number[] | null => {
    const texto = canales[c];
    if (typeof texto !== "string") return null;
    const v = decodificarCanal(texto, ESCALA[c]);
    return v.length === vertices ? v : null;
  };
  const leidos = Object.fromEntries(CANALES.map((c) => [c, leer(c)])) as Record<Canal, number[] | null>;
  if (OBLIGATORIOS.some((c) => !leidos[c])) return null;
  return {
    version: 1,
    polilinea: fila.polilinea,
    t_s: leidos.t_s!,
    d_m: leidos.d_m!,
    ...(leidos.alt_m ? { alt_m: leidos.alt_m } : {}),
    mov_s: leidos.mov_s!,
    ...(leidos.trabajo_j && leidos.np4 ? { trabajo_j: leidos.trabajo_j, np4: leidos.np4 } : {}),
    ...(leidos.latidos ? { latidos: leidos.latidos } : {}),
    ...(leidos.ciclos ? { ciclos: leidos.ciclos } : {}),
    caja: [fila.min_lat, fila.min_lon, fila.max_lat, fila.max_lon],
  };
}

/**
 * Lo que se guarda de una actividad recién traída: su fila, o `null` si no
 * tiene recorrido (interior, sin GPS, GPS quieto). El ÚNICO sitio que lo
 * decide: lo usan las tres escrituras (con sesión, sin sesión y el relleno).
 */
export function trazaParaGuardar(a: {
  actividadId: string;
  athleteId: string;
  tipo: string | null | undefined;
  rodillo: boolean | null | undefined;
  serie: SerieActividad | null;
}): FilaDeTraza | null {
  if (!esAlAireLibre(a)) return null;
  const traza = trazaResumidaDeLaSerie(a.serie);
  return traza ? filaDeLaTraza(traza, a.actividadId, a.athleteId) : null;
}
