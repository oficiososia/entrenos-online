/**
 * EL PLAN DE RITMO (regla RD; docs/specs/preparar-carrera/RITMO-POR-DESNIVEL.md §7,
 * «Ritmo unificado»; decisión del dueño, 1-dic): UN plan cerrado en la meta de R7 (su
 * objetivo, o el centro de su marca, ± `R7.banda_objetivo_s`). El recorrido a pie partido
 * en TRAMOS por desnivel (subida, bajada, llano) y por viento a SU paso (de cara, a favor,
 * de lado), y en cada tramo el ritmo que toca para llegar a la meta gastando lo mismo en
 * todo el recorrido.
 *
 * El modelo, CITADO y sin inventar (el detalle, el grado y lo supuesto, en el doc §7):
 *   · la PENDIENTE: el coste de correr por metro C(i) de Minetti et al. 2002 (J Appl
 *     Physiol 93:1039, doi 10.1152/japplphysiol.01177.2001);
 *   · el AIRE: k·u·|u| por metro, con u = su velocidad media + la componente de cara del
 *     viento a la altura del cuerpo (la de 10 m de la previsión × `factor_altura_viento`).
 *     k, del término v³ de Léger y Mercier 1984 (Sports Med 1:270, doi
 *     10.2165/00007256-198401040-00003). En calma ya cuenta (es el llano de referencia);
 *     con viento a favor ahorra MENOS de lo que cuesta el mismo de cara (la cuadrática) y,
 *     si el aire te empuja (a favor más rápido que tú), solo `factor_a_favor` del empuje
 *     (Davies 1980). Sin término de viento de lado (no hay medidas);
 *   · a potencia metabólica constante, el tiempo de cada metro es proporcional a su coste
 *     (Kipp, Kram y Hoogkamer 2019: aproximación de primer orden, ±20 % en el tamaño del
 *     ajuste entre tramos; el total no se mueve porque se reparte la meta):
 *     t_k = T · W_k / Σ W, W_k = Σ metros · coste. LA SUMA DE LOS TRAMOS ES LA META (el
 *     último tramo cierra la cuenta al segundo).
 * El viento depende de la HORA a la que pasa, y la hora del ritmo: se itera (`VUELTAS`).
 * Sin previsión por horas (semanas antes) o sin la línea, viento 0: el plan es el del
 * desnivel solo, y lo dice (`viento`), para que el texto avise de que la previsión de D-2
 * lo añadirá. Sin perfil, el recorrido llano: un tramo a ritmo parejo (más el viento).
 *
 * Todos los números son parámetros de doctrina (`PARAMETROS_POR_DEFECTO.RD`, `reglas.ts`).
 * Lo que NO hace: no lee nada de la red ni de la base (el perfil, la línea y las horas
 * entran hechas); no ajusta por calor ni por cansancio (R7 y el plan B); no se aplica a la
 * bici. Puro. Lo llaman `plan.ts` (lo guarda en `cifras.plan.ritmo_por_tramos`; de ahí
 * salen los pasos, las tomas, el día D, la pulsera, el fondo y el .FIT), la guía (con su
 * corredor de referencia, sin tiempos) y la gráfica (`grafica-del-ritmo.tsx`). ESPEJO
 * idéntico en entrenos-atleta. Test al lado.
 */
import type { HoraDelClima } from "./modelo";
import { acumulado, puntoEnElKm, type LatLon } from "./mapa/trazado";
import { traza, type Parametros, type Traza } from "./reglas";

export type TipoDeTramo = "subida" | "bajada" | "llano";
/** Cómo pega el viento en un tramo; `flojo`: ninguna componente llega a `COMPONENTE_MINIMA_KMH`. */
export type VientoDelTramo = "cara" | "favor" | "lado" | "flojo";
export type ClaseDeViento = "cara" | "favor" | "lado";

export interface TramoDelPlan {
  desde_km: number;
  hasta_km: number;
  tipo: TipoDeTramo;
  /** Pendiente media del tramo (%), con signo. */
  pendiente_pct: number;
  /** Lo que sube (+) o baja (−) el tramo de punta a punta (m). */
  desnivel_m: number;
  /** null sin previsión por horas. */
  viento: VientoDelTramo | null;
  /** El viento medio y su componente de cara (+ de cara, − a favor), a 10 m como la previsión (km/h). */
  viento_kmh: number | null;
  de_cara_kmh: number | null;
  /** La hora del día a mitad del tramo («11:30»), con su salida; null sin hora. */
  hora: string | null;
  /** Lo que cuesta un metro del tramo frente a uno llano y sin viento (1 = eso). */
  coste_relativo: number;
  /** Lo que el viento cambia el ritmo del tramo frente al plan sin viento (s/km; + más lento). */
  viento_s_km: number;
  /** Desde la salida al empezar el tramo (s), a la meta. */
  desde_s: number;
  /** Lo que se tarda en el tramo (s) y su ritmo (s/km), a la meta. */
  tiempo_s: number;
  s_km: number;
}

export interface PlanDeRitmo extends Traza {
  aplica: boolean;
  motivo: "sin_ritmo" | "sin_distancia" | null;
  /** ¿Había perfil? Sin él, el recorrido se trata como llano. */
  con_perfil: boolean;
  /** Ningún tramo sube ni baja ni tiene viento que marque: un tramo, ritmo constante. */
  llano: boolean;
  /** De dónde sale el viento: la previsión por horas, aún no hay previsión, o falta la línea o su salida. */
  viento: "prevision" | "sin_prevision" | "sin_trazado";
  distancia_km: number | null;
  /** La meta (s) y su banda (± s). La suma de los tramos es la meta. */
  objetivo_s: number | null;
  banda_s: number;
  tramos: TramoDelPlan[];
  /**
   * El perfil que se usó, ya llevado a la distancia oficial y suavizado: `[km, m]` cada
   * `PERFIL_CADA_M` (vacío sin perfil). Lo pinta la gráfica sin volver al catálogo.
   */
  perfil: Array<[number, number]>;
  /** Para el pie de la gráfica: de dónde sale el reparto. */
  modelo: ReadonlyArray<{ cita: string; doi: string }>;
}

export const MODELO_DEL_RITMO = [
  { cita: "Minetti et al. 2002, J Appl Physiol 93:1039–1046", doi: "10.1152/japplphysiol.01177.2001" },
  { cita: "Léger y Mercier 1984, Sports Med 1:270–277", doi: "10.2165/00007256-198401040-00003" },
] as const;

/** Cada cuántos metros se mide la pendiente (el perfil guardado tiene un punto cada ~250 m en un maratón). */
const PASO_M = 50;
/** El rumbo de cada muestra se mide de esto antes a esto después (m): quita el zigzag de la línea. */
const RUMBO_M = 150;
/** El perfil que se guarda con el plan: un punto cada tanto (m); ~170 en un maratón. */
export const PERFIL_CADA_M = 250;
/** Pasadas de hora ↔ ritmo (el viento depende de cuándo pasa; con 3 ya no se mueve ni un segundo). */
const VUELTAS = 3;

/* ── El viento: geometría ───────────────────────────────────────────────── */

/** De cara o a favor si el ángulo con el rumbo es de 45° o menos (o 135° o más); entre medias, de lado. */
export const ANGULO_DE_CARA = 45;
/** Una componente de cara, a favor o de lado de menos de esto (km/h, a 10 m) no marca el tramo. */
export const COMPONENTE_MINIMA_KMH = 6;

const rad = (g: number) => (g * Math.PI) / 180;

/** El rumbo (0° = norte, 90° = este) de `a` a `b`. */
export function rumbo(a: LatLon, b: LatLon): number {
  const [f1, f2] = [rad(a[0]), rad(b[0])];
  const dl = rad(b[1] - a[1]);
  const y = Math.sin(dl) * Math.cos(f2);
  const x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** El ángulo (0–180°) entre el rumbo del corredor y el ORIGEN del viento (convención meteorológica): 0 = de cara, 180 = a favor. */
export function anguloConElViento(rumboDelCorredor: number, vientoDir: number): number {
  const d = Math.abs(((vientoDir - rumboDelCorredor) % 360) + 360) % 360;
  return d > 180 ? 360 - d : d;
}

export function claseDelViento(angulo: number): ClaseDeViento {
  return angulo <= ANGULO_DE_CARA ? "cara" : angulo >= 180 - ANGULO_DE_CARA ? "favor" : "lado";
}

const aMin = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const deMin = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(Math.round(m % 60)).padStart(2, "0")}`;
const ES_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

/** La hora de la previsión que vale para un minuto del día: la de su hora en punto (la más cercana por debajo). */
export function horaDeLaPrevision(horas: readonly HoraDelClima[], min: number): HoraDelClima | null {
  let mejor: HoraDelClima | null = null;
  for (const h of horas) if (aMin(h.hora) <= min + 1e-9 && (!mejor || aMin(h.hora) > aMin(mejor.hora))) mejor = h;
  return mejor ?? horas[0] ?? null;
}

/* ── El coste ──────────────────────────────────────────────────────────────── */

/** El coste de correr con pendiente `i` (tanto por uno) relativo al llano (Minetti 2002), con `factor_en_bajada`. */
export function costeRelativo(i: number, R: Parametros["RD"]): number {
  const [a, b, c, d, e, f] = R.coeficientes_coste.valor;
  const tope = R.pendiente_tope.valor;
  const x = Math.max(-tope, Math.min(tope, i));
  const C = ((((a * x + b) * x + c) * x + d) * x + e) * x + f;
  const rel = C / f;
  // En bajada, cuánto de lo que ahorra el modelo se cree (1 = todo).
  return x < 0 && rel < 1 ? 1 - (1 - rel) * R.factor_en_bajada.valor : rel;
}

/**
 * El coste del AIRE por metro (J·kg⁻¹·m⁻¹) a velocidad `v` (m/s) con una componente de cara
 * `deCara` (m/s, a la altura del cuerpo; negativa a favor): k·u·|u|, u = v + deCara; si el
 * aire empuja (u < 0), solo `factor_a_favor` del empuje.
 */
export function costeDelAire(v: number, deCara: number, R: Parametros["RD"]): number {
  const u = v + deCara;
  const e = R.k_aire.valor * u * Math.abs(u);
  return u < 0 ? e * R.factor_a_favor.valor : e;
}

/* ── El perfil y los cortes ────────────────────────────────────────────────── */

interface Muestra {
  m: number;
  alt: number;
}

/** El perfil cada `PASO_M` metros, llevado a la distancia oficial y suavizado (sin perfil, llano). */
function muestrear(puntos: ReadonlyArray<readonly [number, number]>, distanciaM: number, suavizadoM: number): Muestra[] {
  const n = Math.max(2, Math.round(distanciaM / PASO_M) + 1);
  if (puntos.length < 2) return Array.from({ length: n }, (_, k) => ({ m: (k / (n - 1)) * distanciaM, alt: 0 }));
  const largo = puntos[puntos.length - 1]![0] * 1000;
  const escala = largo > 0 ? distanciaM / largo : 1;
  const crudas: number[] = [];
  let j = 1;
  for (let k = 0; k < n; k++) {
    const m = (k / (n - 1)) * distanciaM;
    const km = m / escala / 1000;
    while (j < puntos.length - 1 && puntos[j]![0] < km) j++;
    const [k0, a0] = puntos[j - 1]!;
    const [k1, a1] = puntos[j]!;
    const t = k1 > k0 ? Math.max(0, Math.min(1, (km - k0) / (k1 - k0))) : 0;
    crudas.push(a0 + (a1 - a0) * t);
  }
  const radio = Math.max(0, Math.round(suavizadoM / PASO_M / 2));
  return crudas.map((_, k) => {
    let s = 0;
    let c = 0;
    for (let q = Math.max(0, k - radio); q <= Math.min(crudas.length - 1, k + radio); q++) {
      s += crudas[q]!;
      c++;
    }
    return { m: (k / (n - 1)) * distanciaM, alt: s / c };
  });
}

/** El viento de cada paso entre muestras: componente de cara y de lado a 10 m (km/h) y la hora usada. */
interface VientoDelPaso {
  cara: number;
  lado: number;
  kmh: number;
}

interface Corte {
  /** Índices de muestra [desde, hasta]. */
  a: number;
  b: number;
}

const tipoDe = (i: number, umbral: number): TipoDeTramo => (i >= umbral ? "subida" : i <= -umbral ? "bajada" : "llano");

function vientoDe(cara: number, lado: number): VientoDelTramo {
  if (cara >= COMPONENTE_MINIMA_KMH) return "cara";
  if (cara <= -COMPONENTE_MINIMA_KMH) return "favor";
  return Math.abs(lado) >= COMPONENTE_MINIMA_KMH ? "lado" : "flojo";
}

/**
 * Los cortes del recorrido: por tipo de pendiente y de viento, juntando los cortos (y los que
 * sobran de `tramos_max`) con el vecino de COSTE más parecido.
 */
function cortar(mu: readonly Muestra[], pasos: ReadonlyArray<VientoDelPaso | null>, coste: readonly number[], R: Parametros["RD"]): Corte[] {
  const umbral = R.umbral_pendiente_pct.valor / 100;
  const minimo = R.tramo_minimo_m.valor;
  const conViento = pasos.some((x) => x !== null);
  const largo = (c: Corte) => mu[c.b]!.m - mu[c.a]!.m;
  const pendiente = (c: Corte) => (mu[c.b]!.alt - mu[c.a]!.alt) / Math.max(1, largo(c));
  const media = (c: Corte, f: (k: number) => number) => {
    let s = 0;
    for (let k = c.a + 1; k <= c.b; k++) s += f(k) * (mu[k]!.m - mu[k - 1]!.m);
    return s / Math.max(1, largo(c));
  };
  const clave = (c: Corte) => {
    const v = conViento ? vientoDe(media(c, (k) => pasos[k]?.cara ?? 0), media(c, (k) => pasos[k]?.lado ?? 0)) : "";
    return `${tipoDe(pendiente(c), umbral)}·${v}`;
  };
  const costeDe = (c: Corte) => media(c, (k) => coste[k]!);
  let cortes: Corte[] = [];
  for (let k = 1; k < mu.length; k++) cortes.push({ a: k - 1, b: k });
  const juntarIguales = () => {
    const fuera: Corte[] = [];
    for (const c of cortes) {
      const u = fuera[fuera.length - 1];
      if (u && clave(u) === clave(c)) u.b = c.b;
      else fuera.push({ ...c });
    }
    cortes = fuera;
  };
  for (;;) {
    juntarIguales();
    if (cortes.length <= 1) break;
    let k = -1;
    for (let q = 0; q < cortes.length; q++) if (k === -1 || largo(cortes[q]!) < largo(cortes[k]!)) k = q;
    if (largo(cortes[k]!) >= minimo && cortes.length <= R.tramos_max.valor) break;
    const w = costeDe(cortes[k]!);
    const izq = k > 0 ? cortes[k - 1]! : null;
    const der = k < cortes.length - 1 ? cortes[k + 1]! : null;
    const conIzq = !der || (izq !== null && Math.abs(costeDe(izq) - w) <= Math.abs(costeDe(der) - w));
    if (conIzq) izq!.b = cortes[k]!.b;
    else der!.a = cortes[k]!.a;
    cortes.splice(k, 1);
  }
  return cortes;
}

const r1 = (x: number) => Math.round(x * 10) / 10;
const r3 = (x: number) => Math.round(x * 1000) / 1000;

/** Reparte `t` segundos por los pesos `w`: enteros, y el último cierra la cuenta. */
function repartir(t: number, w: readonly number[]): number[] {
  const total = w.reduce((s, x) => s + x, 0);
  const fuera = w.map((x) => Math.round((t * x) / total));
  fuera[fuera.length - 1] = Math.round(t) - fuera.slice(0, -1).reduce((s, x) => s + x, 0);
  return fuera;
}

export interface EntradaDelPlanDeRitmo {
  /** Los puntos `[km, m]` del perfil guardado de la carrera a pie (vacío o null: llano). */
  perfil: ReadonlyArray<readonly [number, number]> | null | undefined;
  /** La distancia OFICIAL (km): el perfil y la línea se llevan a ella. */
  distancia_km: number | null;
  /** La meta (s) y su banda (± s), de R7 (`ritmo.objetivo_s`, `R7.banda_objetivo_s`). */
  objetivo_s: number | null;
  banda_s: number;
  /** La línea de UNA vuelta (`extra.altimetria.carrera.trazado`, ya decodificada) y las vueltas. */
  trazado?: readonly LatLon[] | null;
  vueltas?: number;
  /** SU salida («HH:MM»: la de su oleada) y la previsión HORA A HORA (`clima.horas`). */
  salida?: string | null;
  horas?: readonly HoraDelClima[] | null;
}

export function planDeRitmo(o: EntradaDelPlanDeRitmo, P: Parametros): PlanDeRitmo {
  const R = P.RD;
  const usados = [R.coeficientes_coste, R.pendiente_tope, R.factor_en_bajada, R.umbral_pendiente_pct, R.tramo_minimo_m, R.suavizado_m, R.tramos_max, R.k_aire];
  const perfil = (o.perfil ?? []).filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
  const conPerfil = perfil.length >= 2 && perfil[perfil.length - 1]![0] > 0;
  const D = (o.distancia_km && o.distancia_km > 0 ? o.distancia_km : conPerfil ? perfil[perfil.length - 1]![0] : 0) * 1000;
  const T = o.objetivo_s && o.objetivo_s > 0 ? Math.round(o.objetivo_s) : null;
  const trazado = o.trazado && o.trazado.length >= 2 ? o.trazado : null;
  const horas = o.horas ?? [];
  const salida = o.salida && ES_HORA.test(o.salida) ? o.salida : null;
  const viento: PlanDeRitmo["viento"] = horas.length === 0 ? "sin_prevision" : !trazado || !salida ? "sin_trazado" : "prevision";
  const base = { con_perfil: conPerfil, viento, banda_s: Math.max(0, Math.round(o.banda_s)), modelo: MODELO_DEL_RITMO, perfil: [] as Array<[number, number]> };
  if (!T) return { aplica: false, motivo: "sin_ritmo", llano: false, distancia_km: D > 0 ? D / 1000 : null, objetivo_s: null, tramos: [], ...base, ...traza("RD", ...usados) };
  if (!(D > 0)) return { aplica: false, motivo: "sin_distancia", llano: false, distancia_km: null, objetivo_s: T, tramos: [], ...base, ...traza("RD", ...usados) };
  if (viento === "prevision") usados.push(R.factor_altura_viento, R.factor_a_favor);

  const mu = muestrear(perfil, D, R.suavizado_m.valor);
  const n = mu.length;
  const v = D / T;
  const C0 = R.coeficientes_coste.valor[5];
  const llanoYCalma = C0 + costeDelAire(v, 0, R);
  // La pendiente de cada paso entre muestras (k = 1…n-1), en coste por metro.
  const dm = mu.map((x, k) => (k === 0 ? 0 : x.m - mu[k - 1]!.m));
  const costeDePendiente = mu.map((x, k) => (k === 0 ? 0 : C0 * costeRelativo((x.alt - mu[k - 1]!.alt) / Math.max(1e-9, dm[k]!), R)));

  // El rumbo de cada paso (con la línea y su vuelta).
  const rumbos: Array<number | null> = new Array(n).fill(null);
  if (viento === "prevision" && trazado) {
    const vueltas = Math.max(1, Math.round(o.vueltas ?? 1));
    const vueltaM = D / vueltas;
    const acum = acumulado(trazado);
    const enLaVuelta = (m: number) => Math.min(vueltaM, Math.max(0, m - Math.floor(m / vueltaM - 1e-9) * vueltaM));
    for (let k = 1; k < n; k++) {
      const medio = (mu[k]!.m + mu[k - 1]!.m) / 2;
      const enV = enLaVuelta(medio);
      const a = puntoEnElKm(trazado, Math.max(0, enV - RUMBO_M) / 1000, vueltaM / 1000, acum);
      const b = puntoEnElKm(trazado, Math.min(vueltaM, enV + RUMBO_M) / 1000, vueltaM / 1000, acum);
      if (a && b && (a.punto[0] !== b.punto[0] || a.punto[1] !== b.punto[1])) rumbos[k] = rumbo(a.punto, b.punto);
    }
  }

  // Hora ↔ ritmo: el viento de cada paso según cuándo pasa, y el ritmo según el viento.
  const altura = R.factor_altura_viento.valor;
  let tiempos = dm.map((x) => (T * x) / D);
  let vientos: Array<VientoDelPaso | null> = new Array(n).fill(null);
  let coste = costeDePendiente.map((c) => c + costeDelAire(v, 0, R));
  const inicio = salida ? aMin(salida) : null;
  if (viento === "prevision" && inicio !== null) {
    for (let vuelta = 0; vuelta < VUELTAS; vuelta++) {
      let t = 0;
      vientos = mu.map((_, k) => {
        if (k === 0) return null;
        const hora = horaDeLaPrevision(horas, inicio + (t + tiempos[k]! / 2) / 60);
        t += tiempos[k]!;
        const r = rumbos[k];
        if (!hora || r === null || r === undefined) return null;
        const ang = rad(anguloConElViento(r, hora.viento_dir));
        return { cara: hora.viento_kmh * Math.cos(ang), lado: hora.viento_kmh * Math.sin(ang), kmh: hora.viento_kmh };
      });
      coste = costeDePendiente.map((c, k) => c + costeDelAire(v, ((vientos[k]?.cara ?? 0) / 3.6) * altura, R));
      const total = coste.reduce((s, c, k) => s + c * dm[k]!, 0);
      tiempos = coste.map((c, k) => (T * c * dm[k]!) / total);
    }
  }
  // Sin viento, el mismo reparto (para saber lo que pone el viento en cada tramo).
  const sinViento = costeDePendiente.map((c) => c + costeDelAire(v, 0, R));

  const cortes = cortar(mu, vientos, coste, R);
  const umbral = R.umbral_pendiente_pct.valor / 100;
  const W = cortes.map((c) => {
    let w = 0;
    for (let k = c.a + 1; k <= c.b; k++) w += coste[k]! * dm[k]!;
    return w;
  });
  const W0 = cortes.map((c) => {
    let w = 0;
    for (let k = c.a + 1; k <= c.b; k++) w += sinViento[k]! * dm[k]!;
    return w;
  });
  const T0 = W0.map((w) => (T * w) / W0.reduce((s, x) => s + x, 0));
  const t = repartir(T, W);
  let acumulados = 0;
  const tramos: TramoDelPlan[] = cortes.map((c, k) => {
    const largoM = mu[c.b]!.m - mu[c.a]!.m;
    const i = (mu[c.b]!.alt - mu[c.a]!.alt) / Math.max(1, largoM);
    let cara = 0;
    let lado = 0;
    let kmh = 0;
    let conV = 0;
    for (let q = c.a + 1; q <= c.b; q++) {
      const x = vientos[q];
      if (!x) continue;
      cara += x.cara * dm[q]!;
      lado += x.lado * dm[q]!;
      kmh += x.kmh * dm[q]!;
      conV += dm[q]!;
    }
    const conViento = conV > 0;
    const desde_s = acumulados;
    acumulados += t[k]!;
    const s_km = t[k]! / (largoM / 1000);
    return {
      desde_km: r3(mu[c.a]!.m / 1000),
      hasta_km: r3(mu[c.b]!.m / 1000),
      tipo: cortes.length === 1 && Math.abs(i) < umbral ? "llano" : tipoDe(i, umbral),
      pendiente_pct: r1(i * 100) || 0,
      desnivel_m: Math.round(mu[c.b]!.alt - mu[c.a]!.alt) || 0,
      viento: conViento ? vientoDe(cara / conV, lado / conV) : null,
      viento_kmh: conViento ? Math.round(kmh / conV) : null,
      de_cara_kmh: conViento ? Math.round(cara / conV) || 0 : null,
      hora: inicio !== null ? deMin(Math.round((inicio + (desde_s + t[k]! / 2) / 60) / 5) * 5) : null,
      coste_relativo: Math.round((W[k]! / largoM / llanoYCalma) * 1000) / 1000,
      viento_s_km: Math.round(s_km - T0[k]! / (largoM / 1000)) || 0,
      desde_s,
      tiempo_s: t[k]!,
      s_km: Math.round(s_km),
    };
  });
  const cada = Math.max(1, Math.round(PERFIL_CADA_M / PASO_M));
  const perfilGuardado: Array<[number, number]> = conPerfil
    ? mu.filter((_, k) => k % cada === 0 || k === n - 1).map((x) => [Math.round(x.m / 10) / 100, Math.round(x.alt)])
    : [];
  return {
    aplica: true,
    motivo: null,
    llano: tramos.every((x) => x.tipo === "llano" && (x.viento === null || x.viento === "flojo")) && tramos.length === 1,
    distancia_km: r3(D / 1000),
    objetivo_s: T,
    tramos,
    ...base,
    perfil: perfilGuardado,
    ...traza("RD", ...usados),
  };
}

/** El tiempo de carrera (s) al pasar por el km `km`, a la meta: dentro de un tramo, a su ritmo. */
export function tiempoEnElKm(plan: Pick<PlanDeRitmo, "tramos">, km: number): number | null {
  const tramos = plan.tramos;
  if (tramos.length === 0) return null;
  if (km <= 0) return 0;
  for (const x of tramos) {
    if (km <= x.hasta_km + 1e-9) {
      const f = x.hasta_km > x.desde_km ? Math.max(0, Math.min(1, (km - x.desde_km) / (x.hasta_km - x.desde_km))) : 1;
      return x.desde_s + x.tiempo_s * f;
    }
  }
  const u = tramos[tramos.length - 1]!;
  return u.desde_s + u.tiempo_s;
}

/** El km por el que pasa a los `s` segundos de carrera (lo contrario de `tiempoEnElKm`). */
export function kmEnElTiempo(plan: Pick<PlanDeRitmo, "tramos">, s: number): number | null {
  const tramos = plan.tramos;
  if (tramos.length === 0) return null;
  if (s <= 0) return 0;
  for (const x of tramos) {
    if (s <= x.desde_s + x.tiempo_s + 1e-9) return x.desde_km + ((x.hasta_km - x.desde_km) * (s - x.desde_s)) / Math.max(1, x.tiempo_s);
  }
  return tramos[tramos.length - 1]!.hasta_km;
}

/**
 * El ritmo (s/km) de cada km entero del plan (el del tramo en el que cae su mitad): lo que
 * compara la previsión de D-2 (`ritmoMenor`, prevision/resumen.ts) aunque el viento nuevo
 * corte los tramos en otro sitio.
 */
export function ritmoPorKm(plan: Pick<PlanDeRitmo, "tramos" | "distancia_km">): number[] {
  const total = plan.distancia_km ?? plan.tramos.at(-1)?.hasta_km ?? 0;
  const fuera: number[] = [];
  for (let k = 0; k < total - 1e-9; k++) {
    const mitad = Math.min(total, k + 0.5);
    const t = plan.tramos.find((x) => mitad <= x.hasta_km + 1e-9) ?? plan.tramos.at(-1);
    if (t) fuera.push(t.s_km);
  }
  return fuera;
}
