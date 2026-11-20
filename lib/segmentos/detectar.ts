/**
 * EL DETECTOR DE PASOS: ¿esta actividad recorrió este segmento, cuántas veces
 * y en cuánto? Entra un segmento (`segmento.ts`) y la traza resumida de una
 * actividad (`lib/actividades/traza-resumida.ts`); salen sus pasos, medidos.
 *
 * Es el algoritmo de `docs/specs/tramos-propios/propuesta.md` §4
 * (entrenos-online) con los cambios de `docs/specs/mis-rutas/MIS-SEGMENTOS.md`
 * §4.1. Todo en metros, sobre un plano local centrado en el segmento:
 *
 *   0. PREFILTRO (lo hace quien llama, antes de bajar la traza): la caja de la
 *      actividad contiene la del segmento (`cajaContiene`) y el deporte casa
 *      (`deporteDeLaActividad`).
 *   1. PUERTAS: una en el primer punto del segmento y otra en el último,
 *      perpendiculares a él y de ancho 2 × tolerancia. Su rumbo sale de los
 *      primeros y últimos `rumboM` metros, no de un par de puntos sueltos.
 *   2. CRUCE DE INICIO: un lado de la traza corta la puerta y la traza SALE de
 *      ella a menos de `anguloMaxGrados` del rumbo del segmento (y a la de fin
 *      LLEGA así). Su rumbo se mira en `rumboM` metros de traza, como el de la
 *      puerta, no en el lado suelto que la corta. Bajarlo no cuenta.
 *   3. EL INSTANTE EN LA PUERTA se interpola en ese lado: el tiempo no depende
 *      de cuándo grabó el reloj.
 *   4. CRUCE DE FIN: el primero, con el mismo sentido, después de recorrer
 *      entre `largoMin` y `largoMax` veces el largo (+ 2 × tolerancia). Lo
 *      recorrido se mide sobre la LÍNEA de la traza, no con la distancia del
 *      reloj: el largo del segmento también es el de una línea de GPS, y así
 *      se comparan dos medidas de la misma clase (la distancia del reloj y la
 *      de su GPS difieren, y medido, hasta más de la holgura). Exigir
 *      el mínimo ANTES de aceptar el fin es lo que deja medir un circuito, que
 *      tiene las dos puertas en el mismo sitio. Si hay varios cruces de inicio
 *      que valen con ese fin (arrancó, dio la vuelta y volvió a empezar),
 *      manda el ÚLTIMO desde el que aún se recorre el mínimo. Un cruce de
 *      inicio NO anula al anterior por sí solo: en un circuito más corto que
 *      el segmento (una pista de 400 m y un segmento de 950) la traza vuelve a
 *      pasar por la puerta de inicio DENTRO del segmento, y anularlo dejaba
 *      sin ningún paso a la propia salida de la que se cortó (medido con
 *      salidas reales el 19-nov-2026). Quien no fue por el segmento ya lo
 *      descarta el paso 5. Cada cruce de fin cierra UN paso candidato. En ese
 *      circuito más corto que el segmento, cada vuelta abre el suyo y los
 *      candidatos se pisan (cada uno es el segmento entero): el 8 elige.
 *   5. QUE DE VERDAD FUE POR AHÍ:
 *      a. corredor — los vértices de la traza entre las puertas, a ≤ tolerancia
 *         de la línea del segmento; hasta `fueraMax` del recorrido puede salirse
 *         (saltos del GPS) pero ninguno a más de `lejosMax` tolerancias;
 *      b. cobertura — el segmento, remuestreado cada `coberturaCadaM`, tiene un
 *         LADO de la traza a ≤ tolerancia en al menos `coberturaMin` de sus
 *         puntos (mata el atajo y la paralela que toca las dos puertas).
 *      Las dos comparan cada punto solo con el trozo del otro que le toca por
 *      distancia recorrida (`ventana`): cuesta lo que mide la traza, no su
 *      producto, y en un circuito o una ida y vuelta no se da por bueno un
 *      punto por estar cerca de OTRA parte de la línea.
 *   6. MEDIDAS (`medidas.ts`): de los acumulados interpolados en las dos puertas.
 *      La VAM, con el desnivel DEL SEGMENTO (no el del GPS de ese día: así dos
 *      pasos se comparan) y solo si es una subida.
 *   7. CALIDAD: `gps_dudoso` si la holgura de 5a o 5b se usó DE VERDAD — más
 *      de `dudosoFuera` del recorrido fuera de la tolerancia, o algún vértice a
 *      más de `dudosoDesvio` tolerancias, o menos de `dudosoCobertura` del
 *      segmento cubierto—; `con_pausa` si estuvo parado más de `PAUSA_S`. Se
 *      guardan igual; el mejor tiempo solo cuenta los `ok`. Un vértice suelto
 *      que roza el borde NO marca el paso (decisión del dueño, 19-nov-2026:
 *      con salidas reales, 1 vértice de 59 a 27,7 m —el 1,1 % del recorrido,
 *      cobertura del 100 %— marcaba como dudoso un paso que no lo era).
 *   8. UNO POR VUELTA (decisión del dueño, 20-nov-2026: «Sí, uno por vuelta»):
 *      los pasos de UNA salida por un segmento no se pisan. De los candidatos,
 *      en orden de tiempo, se queda cada uno que empieza donde acabó el
 *      anterior o después (con la tolerancia del segmento de holgura: en un
 *      circuito, el fin de una vuelta y el inicio de la siguiente son el mismo
 *      cruce). Diez vueltas a una pista con un segmento de tres: 3 pasos
 *      (1-3, 4-6, 7-9), no los 8 que se pisaban. Es determinista y es el que
 *      más pasos deja. SI SE SABE DE DÓNDE SE CORTÓ (`anclaM`: el metro de la
 *      salida de origen en el que empieza el trozo, solo cuando la salida que
 *      se mide ES esa), el candidato que empieza ahí se queda siempre —la
 *      salida de origen da el paso que enseñaba la pantalla de crear— y los
 *      demás se eligen igual alrededor de él (antes, los que acaban antes de
 *      que empiece). Con el ancla pueden salir menos pasos que sin ella (en esa
 *      pista, cortado de la 3.ª vuelta: 3-5 y 6-8). Los que se quedan fuera, en
 *      `explicarPasos`, llevan `se_pisa`.
 *
 * Además: quien ARRANCA de la puerta de inicio o LLEGA a la de fin sin cruzarla
 * (la salida empieza o acaba ahí, o se dio la vuelta a menos de
 * `margenDePuertaM`) cuenta, medido desde ahí o hasta ahí. Sin esto, unas
 * series en cuesta con el segmento marcado donde se da la vuelta no casarían.
 *
 * `PARAMETROS_DE_DETECCION` son parámetros con nombre, CONFIGURABLES y NO
 * VERIFICADOS (lo mide con salidas reales `scripts/medir-segmentos.ts` de
 * entrenos-online): quien llama puede pasar otros.
 *
 * `explicarPasos` cuenta lo que el detector miró (cada cruce, cada intento y
 * por qué valió o no): lo usa el modo `--diagnostico` de ese script.
 *
 * Lo llaman la búsqueda en las salidas ya guardadas (`historico.ts`) y la
 * detección al llegar una actividad (`al-llegar.ts`). Ninguna pantalla lo llama.
 *
 * PURO, con su test al lado. ES EL MISMO FICHERO EN LAS DOS APPS.
 */
import { familiaDeporte } from "@/lib/actividades/fusion";
import { PAUSA_S } from "@/lib/actividades/serie";
import { decodificarPolilinea } from "@/lib/actividades/traza";
import { esAlAireLibre, type TrazaResumida } from "@/lib/actividades/traza-resumida";

import { instanteEnLaTraza, medidasDelTrozo, vamDe, type MedidasDelTrozo } from "./medidas";
import { LIMITES_DE_SEGMENTO, type CalidadDelPaso, type Caja, type DeporteDeSegmento, type SegmentoParaDetectar } from "./segmento";

/** CONFIGURABLES · NO VERIFICADOS (valores de `tramos-propios` §4 y de MIS-SEGMENTOS §4.1; los marcados, nuestros). */
export const PARAMETROS_DE_DETECCION = {
  /** Metros del principio y del final del segmento de los que sale el rumbo de cada puerta. */
  rumboM: 30,
  /** El lado que cruza una puerta va a menos de estos grados del rumbo del segmento. */
  anguloMaxGrados: 60,
  /** Lo recorrido entre puertas, en veces el largo del segmento: mínimo y máximo. */
  largoMin: 0.9,
  largoMax: 1.15,
  /** Fracción del recorrido que puede ir fuera del corredor… */
  fueraMax: 0.05,
  /** …sin que ningún vértice se aparte más de estas tolerancias. */
  lejosMax: 3,
  /** El segmento se remuestrea cada estos metros para la cobertura… */
  coberturaCadaM: 25,
  /** …y esta fracción de sus puntos tiene que tener la traza a ≤ tolerancia. */
  coberturaMin: 0.95,
  /**
   * Nuestros (19-nov-2026): cuándo un paso que VALE se marca `gps_dudoso`. Por debajo de los tres, es `ok`.
   * Más de esta fracción del recorrido fuera de la tolerancia (menos que `fueraMax`, que ya lo descarta)…
   */
  dudosoFuera: 0.03,
  /** …o algún vértice a más de estas tolerancias de la línea (menos que `lejosMax`, que ya lo descarta)… */
  dudosoDesvio: 1.5,
  /** …o menos de esta fracción del segmento cubierta (más que `coberturaMin`, que ya lo descarta). */
  dudosoCobertura: 0.98,
  /**
   * Nuestro: quien arranca o se da la vuelta a estos metros de una puerta (sin llegar a cruzarla) cuenta, y su paso
   * se mide desde ahí o hasta ahí. Es lo que deja medir unas series en cuesta con el segmento marcado justo donde
   * se da la vuelta, y la salida que empieza en el primer metro del segmento.
   */
  margenDePuertaM: 15,
  /** Nuestro: metros de más (además de 2 × tolerancia) a cada lado del trozo que le toca a un punto por distancia. */
  ventanaM: 100,
} as const;

export type ParametrosDeDeteccion = { readonly [K in keyof typeof PARAMETROS_DE_DETECCION]: number };

/** Un paso recién detectado: lo que se guarda en `segmento_pasos`, menos lo que pone quien guarda. */
export interface PasoDetectado extends MedidasDelTrozo {
  /** 1.º, 2.º… dentro de la actividad. */
  indice: number;
  /** Reloj de pared dentro de la actividad al cruzar la puerta de inicio (s). */
  t_inicio_s: number;
  /** Solo en una subida: desnivel del SEGMENTO entre la duración (m/h). */
  vam_mh: number | null;
  calidad: CalidadDelPaso;
}

const RADIO_TIERRA_M = 6_371_000;
const rad = (g: number) => (g * Math.PI) / 180;

/** Metros de latitud y de longitud por grado, a esa latitud. */
function metrosPorGrado(lat: number): { lat: number; lon: number } {
  const g = rad(1) * RADIO_TIERRA_M;
  return { lat: g, lon: g * Math.cos(rad(lat)) };
}

/**
 * ¿La caja de la actividad, ensanchada en la tolerancia, CONTIENE la del
 * segmento? Si no, la actividad no pudo recorrerlo entero. Es el prefiltro
 * barato: se hace sin bajar la traza.
 */
export function cajaContiene(deLaActividad: Caja, delSegmento: Caja, toleranciaM: number): boolean {
  const m = metrosPorGrado((delSegmento[0] + delSegmento[2]) / 2);
  const dLat = toleranciaM / m.lat;
  const dLon = toleranciaM / Math.max(m.lon, 1);
  return (
    deLaActividad[0] - dLat <= delSegmento[0] &&
    deLaActividad[1] - dLon <= delSegmento[1] &&
    deLaActividad[2] + dLat >= delSegmento[2] &&
    deLaActividad[3] + dLon >= delSegmento[3]
  );
}

/**
 * El deporte de un segmento que le toca a una actividad: `bici` (carretera,
 * grava, montaña) o `carrera` (asfalto, trail); `null` si no se mide (rodillo,
 * mundo virtual, natación, senderismo, bici eléctrica). Sale de lo que ya
 * clasifica el resto de la app (`esAlAireLibre`, `familiaDeporte`).
 */
export function deporteDeLaActividad(a: { tipo: string | null | undefined; rodillo: boolean | null | undefined }): DeporteDeSegmento | null {
  if (!esAlAireLibre(a)) return null;
  const tipo = (a.tipo ?? "").toLowerCase();
  if (tipo.includes("walk") || tipo.includes("hike") || tipo.includes("ebike") || tipo.includes("e-bike")) return null;
  const familia = familiaDeporte(a.tipo);
  return familia === "ride" ? "bici" : familia === "run" ? "carrera" : null;
}

/** Una línea en metros sobre el plano local, con su distancia acumulada. */
interface Plano {
  x: Float64Array;
  y: Float64Array;
  acum: Float64Array;
}

function aPlano(puntos: ReadonlyArray<readonly [number, number]>, lat0: number, lon0: number): Plano {
  const m = metrosPorGrado(lat0);
  const n = puntos.length;
  const p: Plano = { x: new Float64Array(n), y: new Float64Array(n), acum: new Float64Array(n) };
  for (let i = 0; i < n; i++) {
    p.x[i] = (puntos[i][1] - lon0) * m.lon;
    p.y[i] = (puntos[i][0] - lat0) * m.lat;
    if (i > 0) p.acum[i] = p.acum[i - 1] + Math.hypot(p.x[i] - p.x[i - 1], p.y[i] - p.y[i - 1]);
  }
  return p;
}

/** El punto de la línea a `s` metros de su principio. */
function puntoA(l: Plano, s: number): [number, number] {
  const n = l.x.length;
  if (s <= 0) return [l.x[0], l.y[0]];
  if (s >= l.acum[n - 1]) return [l.x[n - 1], l.y[n - 1]];
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (l.acum[mid] <= s) lo = mid;
    else hi = mid;
  }
  const tramo = l.acum[hi] - l.acum[lo];
  const f = tramo > 0 ? (s - l.acum[lo]) / tramo : 0;
  return [l.x[lo] + (l.x[hi] - l.x[lo]) * f, l.y[lo] + (l.y[hi] - l.y[lo]) * f];
}

/** Distancia de un punto al lado `a`–`b`. */
function alLado(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const u = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  return Math.hypot(px - (ax + u * dx), py - (ay + u * dy));
}

/**
 * Distancia de un punto a la línea, mirando solo sus lados (del `primero` al
 * anterior al `ultimo`) entre las distancias acumuladas `desde` y `hasta`.
 */
function aLaLinea(px: number, py: number, l: Plano, desde: number, hasta: number, primero: number, ultimo: number): number {
  const acum = l.acum;
  // El primer lado que acaba en `desde` o después.
  let lo = primero;
  let hi = ultimo;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (acum[mid + 1] >= desde) hi = mid;
    else lo = mid + 1;
  }
  let mejor = Infinity;
  for (let k = lo; k < ultimo && acum[k] <= hasta; k++) {
    const d = alLado(px, py, l.x[k], l.y[k], l.x[k + 1], l.y[k + 1]);
    if (d < mejor) mejor = d;
  }
  return mejor;
}

/** Una puerta: su centro y el rumbo (unitario) con el que se cruza. */
interface Puerta {
  x: number;
  y: number;
  dx: number;
  dy: number;
}

function puerta(l: Plano, enElFinal: boolean, rumboM: number): Puerta | null {
  const largo = l.acum[l.acum.length - 1];
  const tramo = Math.min(rumboM, largo);
  const [ax, ay] = puntoA(l, enElFinal ? largo - tramo : 0);
  const [bx, by] = puntoA(l, enElFinal ? largo : tramo);
  const norma = Math.hypot(bx - ax, by - ay);
  if (!(norma > 0)) return null;
  const [x, y] = enElFinal ? [bx, by] : [ax, ay];
  return { x, y, dx: (bx - ax) / norma, dy: (by - ay) / norma };
}

/** Un cruce de una puerta: en qué lado de la traza, a qué fracción y con cuántos metros de traza por detrás. */
interface Cruce {
  i: number;
  f: number;
  d: number;
}

/**
 * Lo que pasó en una puerta, para `explicarPasos`: cada vez que la traza cortó
 * su plano (o se quedó a su lado), valiera o no. Solo números: ni una coordenada.
 */
export interface CruceExplicado {
  /** Metros de traza recorridos hasta ahí (sobre su línea). */
  en_m: number;
  /** `cruce`: cortó el plano de la puerta; `sin_cruzar`: arrancó o llegó a menos de `margenDePuertaM` sin cortarlo. */
  tipo: "cruce" | "sin_cruzar";
  /** A cuántos metros del centro de la puerta pasó, de lado. */
  lado_m: number;
  /** Grados entre el rumbo de la traza (en `rumboM` metros) y el del segmento en esa puerta; 180 = al revés. */
  angulo: number;
  /** Si no vale, por qué: pasó fuera del ancho de la puerta (`lado`) o en otro sentido (`rumbo`). */
  descartado: null | "lado" | "rumbo";
}

/** Los cruces de la puerta que valen, en orden; si se pide, apunta en `notas` todos (también los descartados). */
function cruces(t: Plano, g: Puerta, toleranciaM: number, p: ParametrosDeDeteccion, deFin: boolean, notas: CruceExplicado[] | null): Cruce[] {
  const n = t.x.length;
  const cosMax = Math.cos(rad(p.anguloMaxGrados));
  const out: Cruce[] = [];
  // Coordenadas de cada vértice respecto a la puerta: `u` a lo largo de su rumbo, `w` de lado.
  const u = (k: number) => (t.x[k] - g.x) * g.dx + (t.y[k] - g.y) * g.dy;
  const w = (k: number) => -(t.x[k] - g.x) * g.dy + (t.y[k] - g.y) * g.dx;
  // El coseno entre el rumbo de la traza y el del segmento. Se mira un trozo de traza tan largo como el del rumbo de
  // la puerta (un lado suelto es a menudo un temblor del GPS de 4 m que apunta a cualquier parte): de la puerta de
  // inicio, cómo SALE; de la de fin, cómo LLEGA.
  const coseno = (c: number): number => {
    const [ax, ay] = puntoA(t, deFin ? c - p.rumboM : c);
    const [bx, by] = puntoA(t, deFin ? c : c + p.rumboM);
    const norma = Math.hypot(bx - ax, by - ay);
    return norma > 0 ? ((bx - ax) * g.dx + (by - ay) * g.dy) / norma : -1;
  };
  /** Mira un candidato: lo apunta y, si vale, lo añade. */
  const candidato = (i: number, f: number, lado: number, tipo: CruceExplicado["tipo"]) => {
    const d = t.acum[i] + (t.acum[i + 1] - t.acum[i]) * f;
    const cos = coseno(d);
    const descartado = Math.abs(lado) > toleranciaM ? "lado" : cos < cosMax ? "rumbo" : null;
    notas?.push({
      en_m: Math.round(d),
      tipo,
      lado_m: Math.round(lado * 10) / 10,
      angulo: Math.round((Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI),
      descartado,
    });
    if (!descartado) out.push({ i, f, d });
  };

  // Cerca del plano de la puerta, por el lado bueno (pasado el de inicio, antes del de fin) y dentro de su ancho.
  const enLaZona = (k: number): boolean => {
    const uk = u(k);
    return (deFin ? uk < 0 && uk >= -p.margenDePuertaM : uk >= 0 && uk <= p.margenDePuertaM) && Math.abs(w(k)) <= toleranciaM;
  };
  let ua = u(0);
  for (let k = 0; k < n - 1; k++) {
    const ub = u(k + 1);
    if (ua < 0 && ub >= 0) {
      // El lado corta el plano de la puerta hacia delante: vale si pasa dentro de su ancho y en su sentido.
      const f = -ua / (ub - ua);
      const lado = w(k) + (w(k + 1) - w(k)) * f;
      // Los cortes lejanos (otra calle, otra vuelta del circuito a cientos de metros) no son de esta puerta: ni se apuntan.
      if (Math.abs(lado) <= toleranciaM * p.lejosMax) candidato(k, f, lado, "cruce");
    } else if (!deFin && enLaZona(k) && (k === 0 || u(k - 1) > ua) && ub > ua) {
      // ARRANCA de la puerta de inicio sin cruzarla: la salida empieza ahí, o dio la vuelta ahí mismo.
      candidato(k, 0, w(k), "sin_cruzar");
    } else if (deFin && enLaZona(k + 1) && ub > ua && (k + 1 === n - 1 || u(k + 2) < ub)) {
      // LLEGA a la puerta de fin sin cruzarla: la salida acaba ahí, o dio la vuelta ahí mismo.
      candidato(k, 1, w(k + 1), "sin_cruzar");
    } else if (notas && ua >= 0 && ub < 0) {
      // Solo para contarlo: cortó el plano AL REVÉS (bajando lo que el segmento sube). Nunca es un candidato.
      const f = ua / (ua - ub);
      const lado = w(k) + (w(k + 1) - w(k)) * f;
      if (Math.abs(lado) <= toleranciaM) {
        const d = t.acum[k] + (t.acum[k + 1] - t.acum[k]) * f;
        const cos = coseno(d);
        notas.push({ en_m: Math.round(d), tipo: "cruce", lado_m: Math.round(lado * 10) / 10, angulo: Math.round((Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI), descartado: "rumbo" });
      }
    }
    ua = ub;
  }
  return out;
}

const antes = (a: Cruce, b: Cruce) => a.i < b.i || (a.i === b.i && a.f < b.f);

/** Qué se decidió de un intento (un cruce de inicio con un cruce de fin). */
export type VeredictoDelIntento =
  /** Es un paso, con esa calidad (`gps_dudoso`: pasó de `dudosoFuera`, `dudosoDesvio` o `dudosoCobertura`). */
  | "ok"
  | "gps_dudoso"
  | "con_pausa"
  /** Ningún cruce de fin entre el mínimo y el máximo de recorrido. */
  | "sin_fin"
  /** Algún vértice se fue a más de `lejosMax` tolerancias de la línea. */
  | "corredor_lejos"
  /** Más de `fueraMax` del recorrido, fuera de la tolerancia. */
  | "corredor_fuera"
  /** Menos de `coberturaMin` del segmento con la traza cerca. */
  | "cobertura"
  /** Valía, pero otro cruce de inicio posterior también vale con el mismo fin: manda ese. */
  | "sustituido"
  /** Valía, pero pisa a otro paso de la misma salida que se queda (uno por vuelta, el 8 de la cabecera). */
  | "se_pisa"
  /** Las dos puertas en el mismo instante, o sin avanzar. */
  | "sin_medida";

/** Un intento, explicado. Las posiciones son metros a lo largo de la traza o del segmento: ninguna coordenada. */
export interface IntentoExplicado {
  /** Dónde cruza el inicio y el fin (metros de traza); sin fin, `null`. */
  inicio_m: number;
  fin_m: number | null;
  /** Lo recorrido entre puertas sobre la línea de la traza, y cuántas veces el largo del segmento es. */
  recorrido_m: number | null;
  veces_el_largo: number | null;
  /** Vértices de la traza entre las puertas, y cuántos quedan a más de la tolerancia. */
  vertices: number;
  vertices_fuera: number;
  /** Lo que el vértice que más se aparta se aparta de la línea (m), y a cuántos metros del inicio del paso está. */
  desvio_max_m: number | null;
  desvio_max_en_m: number | null;
  /** Parte del recorrido (con la distancia del reloj) fuera de la tolerancia, 0-1. */
  fuera: number | null;
  /** Parte del segmento con la traza a ≤ tolerancia, 0-1, y los trozos del segmento sin cubrir (`[desde, hasta]` m). */
  cobertura: number | null;
  sin_cubrir_m: Array<[number, number]>;
  /** Segundos entre puertas y parado, si se llegó a medir. */
  duracion_s: number | null;
  pausa_s: number | null;
  /**
   * Metros hasta el siguiente cruce de inicio, si lo hay antes de `largoMin` veces el largo (la traza vuelve a pasar
   * por la puerta de inicio DENTRO del segmento: un circuito más corto que él, una ida y vuelta). `null` si no.
   */
  otro_inicio_a_m: number | null;
  veredicto: VeredictoDelIntento;
}

/** Todo lo que el detector miró de un segmento y una traza. Lo usa `scripts/medir-segmentos.ts --diagnostico`. */
export interface ExplicacionDePasos {
  segmento: {
    largo_m: number;
    puntos: number;
    tolerancia_m: number;
    /** Rumbo de cada puerta (grados, 0 = norte) y metros entre las dos (≈ 0 en un circuito cerrado). */
    rumbo_de_inicio: number;
    rumbo_de_fin: number;
    entre_puertas_m: number;
    /** Recorrido que se admite entre puertas (m). */
    recorrido_min_m: number;
    recorrido_max_m: number;
  } | null;
  traza: { vertices: number; linea_m: number; reloj_m: number } | null;
  /** Cada vez que la traza pasó por la puerta de inicio y por la de fin. */
  salidas: CruceExplicado[];
  llegadas: CruceExplicado[];
  intentos: IntentoExplicado[];
  pasos: PasoDetectado[];
}

/** Lo que sale de mirar un cruce de inicio con uno de fin. */
interface Evaluacion {
  veredicto: VeredictoDelIntento;
  medidas: MedidasDelTrozo | null;
  t_inicio_s: number;
  /** El metro de la salida (distancia del reloj) en el que empieza: lo que se compara con el ancla. */
  d_inicio_m: number;
  nota: IntentoExplicado;
}

const r1 = (x: number) => Math.round(x * 10) / 10;
const rumboDe = (g: Puerta) => Math.round(((Math.atan2(g.dx, g.dy) * 180) / Math.PI + 360) % 360);

/**
 * El detector, en un solo sitio: `detectarPasos` se queda con los pasos y
 * `explicarPasos` con todo lo que se miró. Si `notas` llega, se rellena.
 */
function analizar(segmento: SegmentoParaDetectar, traza: TrazaResumida, p: ParametrosDeDeteccion, anclaM: number | null, notas: ExplicacionDePasos | null): PasoDetectado[] {
  const vertices = decodificarPolilinea(traza.polilinea);
  const n = vertices.length;
  if (segmento.puntos.length < 2 || n < 2 || traza.t_s.length !== n || traza.d_m.length !== n || traza.mov_s.length !== n) return [];

  const lat0 = (segmento.caja[0] + segmento.caja[2]) / 2;
  const lon0 = (segmento.caja[1] + segmento.caja[3]) / 2;
  const s = aPlano(segmento.puntos, lat0, lon0);
  const largo = s.acum[s.acum.length - 1];
  if (!(largo > 0)) return [];
  const t = aPlano(vertices, lat0, lon0);
  // Lo recorrido se mide sobre la LÍNEA de la traza, como el largo del segmento: las dos son GPS simplificado igual.
  const dm = t.acum;
  const tol = segmento.toleranciaM;

  const inicio = puerta(s, false, p.rumboM);
  const fin = puerta(s, true, p.rumboM);
  if (!inicio || !fin) return [];
  const minimo = p.largoMin * largo;
  const maximo = p.largoMax * largo + 2 * tol;
  if (notas) {
    notas.segmento = {
      largo_m: Math.round(largo),
      puntos: segmento.puntos.length,
      tolerancia_m: tol,
      rumbo_de_inicio: rumboDe(inicio),
      rumbo_de_fin: rumboDe(fin),
      entre_puertas_m: Math.round(Math.hypot(fin.x - inicio.x, fin.y - inicio.y)),
      recorrido_min_m: Math.round(minimo),
      recorrido_max_m: Math.round(maximo),
    };
    notas.traza = { vertices: n, linea_m: Math.round(dm[n - 1]), reloj_m: Math.round(traza.d_m[n - 1] - traza.d_m[0]) };
  }
  const salidas = cruces(t, inicio, tol, p, false, notas?.salidas ?? null);
  const llegadas = cruces(t, fin, tol, p, true, notas?.llegadas ?? null);
  if (salidas.length === 0) return [];

  const holgura = p.ventanaM + 2 * tol;
  const ultimoLadoS = s.x.length - 1;
  const muestras = Math.max(1, Math.ceil(largo / p.coberturaCadaM));

  /** ¿De verdad fue por el segmento entre estos dos cruces? Y si sí, sus medidas. */
  const evaluar = (a: Cruce, b: Cruce, otroInicioA: number | null): Evaluacion => {
    const recorrido = b.d - a.d;
    // 5a. El corredor: cada vértice entre las puertas, contra el trozo del segmento que le toca.
    let fuera = 0;
    let verticesFuera = 0;
    let desvio = 0;
    let desvioEn = 0;
    for (let v = a.i + 1; v <= b.i; v++) {
      const r = dm[v] - a.d;
      const d = aLaLinea(t.x[v], t.y[v], s, r / p.largoMax - holgura, r / p.largoMin + holgura, 0, ultimoLadoS);
      if (d > desvio) {
        desvio = d;
        desvioEn = r;
      }
      if (d > tol) {
        verticesFuera++;
        // Lo que va fuera se cuenta con la distancia DEL RELOJ: un salto del GPS alarga la línea, no lo recorrido.
        fuera += (traza.d_m[Math.min(v + 1, b.i + 1)] - traza.d_m[Math.max(v - 1, a.i)]) / 2;
      }
    }
    const delReloj = Math.max(traza.d_m[b.i + 1] - traza.d_m[a.i], 1);
    const lejos = desvio > tol * p.lejosMax;

    // 5b. La cobertura: cada punto del segmento, contra el trozo de la traza que le toca.
    let cubiertos = 0;
    const sinCubrir: Array<[number, number]> = [];
    for (let m = 0; m <= muestras; m++) {
      const en = Math.min(largo, m * p.coberturaCadaM);
      const [px, py] = puntoA(s, en);
      const d = aLaLinea(px, py, t, a.d + en * p.largoMin - holgura, a.d + en * p.largoMax + holgura, a.i, b.i + 1);
      if (d <= tol) cubiertos++;
      else if (notas) {
        const ultimo = sinCubrir[sinCubrir.length - 1];
        if (ultimo && en - ultimo[1] <= p.coberturaCadaM + 0.5) ultimo[1] = Math.round(en);
        else sinCubrir.push([Math.round(en), Math.round(en)]);
      }
    }
    const cobertura = cubiertos / (muestras + 1);

    // 6. Las medidas, de lo acumulado en las dos puertas.
    const desde = instanteEnLaTraza(traza, a.i, a.f);
    const medidas = medidasDelTrozo(desde, instanteEnLaTraza(traza, b.i, b.f));
    const veredicto: VeredictoDelIntento = lejos
      ? "corredor_lejos"
      : fuera > p.fueraMax * delReloj
        ? "corredor_fuera"
        : cobertura < p.coberturaMin
          ? "cobertura"
          : !medidas
            ? "sin_medida"
            : fuera > p.dudosoFuera * delReloj || desvio > tol * p.dudosoDesvio || cobertura < p.dudosoCobertura
              ? "gps_dudoso"
              : medidas.pausa_s > PAUSA_S
                ? "con_pausa"
                : "ok";
    return {
      veredicto,
      medidas,
      t_inicio_s: r1(desde.t_s),
      d_inicio_m: desde.d_m,
      nota: {
        inicio_m: Math.round(a.d),
        fin_m: Math.round(b.d),
        recorrido_m: Math.round(recorrido),
        veces_el_largo: Math.round((recorrido / largo) * 1000) / 1000,
        vertices: Math.max(0, b.i - a.i),
        vertices_fuera: verticesFuera,
        desvio_max_m: r1(desvio),
        desvio_max_en_m: Math.round(desvioEn),
        fuera: Math.round((fuera / delReloj) * 1000) / 1000,
        cobertura: Math.round(cobertura * 1000) / 1000,
        sin_cubrir_m: sinCubrir,
        duracion_s: medidas?.duracion_s ?? null,
        pausa_s: medidas?.pausa_s ?? null,
        otro_inicio_a_m: otroInicioA,
        veredicto,
      },
    };
  };
  const esPaso = (e: Evaluacion) => e.veredicto === "ok" || e.veredicto === "gps_dudoso" || e.veredicto === "con_pausa";
  /** Si la traza vuelve a pasar por la puerta de inicio antes de poder haber acabado, a cuántos metros. */
  const otroInicio = (k: number): number | null => {
    const otra = salidas[k + 1];
    return otra && otra.d - salidas[k].d < minimo ? Math.round(otra.d - salidas[k].d) : null;
  };
  const sinIntento = (a: Cruce, k: number, veredicto: VeredictoDelIntento): IntentoExplicado => ({
    inicio_m: Math.round(a.d),
    fin_m: null,
    recorrido_m: null,
    veces_el_largo: null,
    vertices: 0,
    vertices_fuera: 0,
    desvio_max_m: null,
    desvio_max_en_m: null,
    fuera: null,
    cobertura: null,
    sin_cubrir_m: [],
    duracion_s: null,
    pausa_s: null,
    otro_inicio_a_m: otroInicio(k),
    veredicto,
  });

  /** Los pasos candidatos, en orden: sus dos cruces, su evaluación y su nota (para marcarla si se queda fuera). */
  const candidatos: Array<{ a: Cruce; b: Cruce; e: Evaluacion; nota: IntentoExplicado }> = [];
  // Cada cruce de fin cierra UN candidato: el siguiente acaba en uno posterior.
  let desdeLlegada = 0;
  for (let k = 0; k < salidas.length; k++) {
    const a = salidas[k];
    // 4. El primer cruce de fin, después de haber recorrido lo suficiente, con el que de verdad fue por el segmento.
    while (desdeLlegada < llegadas.length && llegadas[desdeLlegada].d - a.d < minimo) desdeLlegada++;
    let hallado: { a: Cruce; b: Cruce; e: Evaluacion; j: number } | null = null;
    let fallido: Evaluacion | null = null;
    for (let j = desdeLlegada; j < llegadas.length && llegadas[j].d - a.d <= maximo; j++) {
      const b = llegadas[j];
      if (!antes(a, b)) continue;
      const e = evaluar(a, b, otroInicio(k));
      if (esPaso(e)) {
        hallado = { a, b, e, j };
        break;
      }
      fallido ??= e;
    }
    if (!hallado) {
      notas?.intentos.push(fallido?.nota ?? sinIntento(a, k, "sin_fin"));
      continue;
    }
    // Un cruce de inicio POSTERIOR que también vale con ese fin (arrancó, dio la vuelta y volvió a empezar; o el
    // GPS tembló en la puerta): manda el último. Si desde él ya no se recorre el mínimo (la vuelta siguiente de un
    // circuito más corto que el segmento), no.
    for (let j = k + 1; j < salidas.length && antes(salidas[j], hallado.b) && hallado.b.d - salidas[j].d >= minimo; j++) {
      const e = evaluar(salidas[j], hallado.b, otroInicio(j));
      if (!esPaso(e)) {
        notas?.intentos.push(e.nota);
        continue;
      }
      notas?.intentos.push({ ...hallado.e.nota, veredicto: "sustituido" });
      hallado = { a: salidas[j], b: hallado.b, e, j: hallado.j };
      k = j;
    }
    const nota = { ...hallado.e.nota };
    notas?.intentos.push(nota);
    desdeLlegada = hallado.j + 1;
    candidatos.push({ a: hallado.a, b: hallado.b, e: hallado.e, nota });
  }

  // 8. Uno por vuelta: los que se quedan no se pisan. El del ancla (el trozo del que se cortó), siempre.
  let ancla = -1;
  if (anclaM != null) {
    let mejor = 2 * tol + p.margenDePuertaM;
    candidatos.forEach((c, i) => {
      const lejos = Math.abs(c.e.d_inicio_m - anclaM);
      if (lejos <= mejor) {
        mejor = lejos;
        ancla = i;
      }
    });
  }
  const pasos: PasoDetectado[] = [];
  let finAnterior = Number.NEGATIVE_INFINITY;
  for (const [i, c] of candidatos.entries()) {
    const cabe = c.a.d >= finAnterior - tol && (ancla < 0 || i >= ancla || c.b.d <= candidatos[ancla].a.d + tol);
    if ((i !== ancla && !cabe) || pasos.length >= LIMITES_DE_SEGMENTO.pasosPorActividad) {
      c.nota.veredicto = "se_pisa";
      continue;
    }
    finAnterior = c.b.d;
    const medidas = c.e.medidas!;
    pasos.push({
      ...medidas,
      indice: pasos.length + 1,
      t_inicio_s: c.e.t_inicio_s,
      vam_mh: segmento.tipo === "subida" ? vamDe(segmento.subidaM, medidas.duracion_s) : null,
      calidad: c.e.veredicto as CalidadDelPaso,
    });
  }
  return pasos;
}

/**
 * Los pasos de la actividad por el segmento, en orden y sin pisarse. Sin
 * ninguno, lista vacía. No comprueba el deporte ni la caja: eso es el
 * prefiltro de quien llama. `anclaM`: si esta salida es aquella de la que se
 * cortó el segmento, el metro (distancia del reloj) en el que empieza el trozo:
 * ese paso se queda siempre (el 8 de la cabecera).
 */
export function detectarPasos(
  segmento: SegmentoParaDetectar,
  traza: TrazaResumida,
  p: ParametrosDeDeteccion = PARAMETROS_DE_DETECCION,
  anclaM: number | null = null,
): PasoDetectado[] {
  return analizar(segmento, traza, p, anclaM, null);
}

/**
 * Lo mismo, CONTADO: cada cruce de cada puerta (también los que no valieron y
 * por qué), cada intento con su recorrido, su desvío, su cobertura y el
 * veredicto, y los pasos que salen. Es el MISMO código que `detectarPasos` (no
 * otra cuenta), para saber por qué una salida da los pasos que da. Solo
 * números: ninguna coordenada.
 */
export function explicarPasos(
  segmento: SegmentoParaDetectar,
  traza: TrazaResumida,
  p: ParametrosDeDeteccion = PARAMETROS_DE_DETECCION,
  anclaM: number | null = null,
): ExplicacionDePasos {
  const notas: ExplicacionDePasos = { segmento: null, traza: null, salidas: [], llegadas: [], intentos: [], pasos: [] };
  notas.pasos = analizar(segmento, traza, p, anclaM, notas);
  return notas;
}
