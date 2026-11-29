/**
 * EL RITMO POR DESNIVEL (regla RD; docs/specs/preparar-carrera/RITMO-POR-DESNIVEL.md):
 * el perfil de la carrera partido en TRAMOS de subida, bajada y llano, y en cada tramo
 * el ritmo que toca para llegar al tiempo de R7 (`ritmoDeCarrera`: el objetivo, o la
 * marca, con su rango y el calor previsto) gastando lo mismo en todo el recorrido.
 *
 * El modelo, CITADO y sin inventar: el coste energético de correr por metro según la
 * pendiente, C(i), de Minetti et al. 2002 (J Appl Physiol 93:1039, doi
 * 10.1152/japplphysiol.01177.2001), relativo al llano: f(i) = C(i) / C(0). A potencia
 * metabólica constante, el tiempo de cada metro es proporcional a su coste; así que el
 * tiempo total T se reparte entre los tramos por su coste: t_k = T · W_k / Σ W, con
 * W_k = Σ (metros · f(pendiente)) dentro del tramo. LA SUMA DE LOS TRAMOS ES T (por
 * construcción, y redondeando al segundo el último tramo cierra la cuenta).
 *
 * Todos los números son parámetros de doctrina (`PARAMETROS_POR_DEFECTO.RD`, en
 * `reglas.ts`): los coeficientes, el rango donde vale el polinomio, cuánto se cree la
 * bajada, el umbral de pendiente, el tramo mínimo, el suavizado y el tope de tramos.
 *
 * Carrera llana (ningún tramo pasa del umbral): UN tramo, ritmo constante, y lo dice
 * (`llano: true`): «llano: ritmo constante».
 *
 * Lo que NO hace: no lee el perfil de ningún sitio (entra hecho: `extra.altimetria.
 * <tramo>.puntos`, [km, m]); no ajusta por calor ni por cansancio (eso ya va en R7 y R8);
 * no se aplica a la bici (el coste es de correr). Puro, sin dependencias de red ni de
 * base. ESPEJO idéntico en entrenos-atleta (Nexo lo pintará). Test al lado.
 */
import { traza, type Parametros, type RitmoDeCarrera, type Traza } from "./reglas";

/** Un tiempo con su rango, como `RitmoDeCarrera.tiempo_s` (s; `rapido` ≤ `lento`). */
export interface RangoDeTiempo {
  rapido: number;
  lento: number;
}

export type TipoDeTramo = "subida" | "bajada" | "llano";

export interface TramoDeRitmo {
  desde_km: number;
  hasta_km: number;
  tipo: TipoDeTramo;
  /** Pendiente media del tramo (%), con signo. */
  pendiente_pct: number;
  /** Lo que sube (+) o baja (−) el tramo de punta a punta (m). */
  desnivel_m: number;
  /** Lo que cuesta un metro del tramo frente a uno llano (1 = llano). */
  coste_relativo: number;
  /** Lo que se tarda en el tramo (s): el rango de R7 repartido. */
  tiempo_s: RangoDeTiempo;
  /** El ritmo del tramo (s/km). */
  s_km: RangoDeTiempo;
}

export interface RitmoPorDesnivel extends Traza {
  aplica: boolean;
  motivo: "sin_perfil" | "sin_ritmo" | null;
  /** Ningún tramo pasa del umbral: un solo tramo, ritmo constante. */
  llano: boolean;
  tramos: TramoDeRitmo[];
  /** La suma de los tramos (= el tiempo de R7). */
  tiempo_s: RangoDeTiempo | null;
  /** Para el pie del cuadro: de dónde sale el reparto. */
  modelo: { cita: string; doi: string };
}

export const MODELO_DEL_RITMO = { cita: "Minetti et al. 2002, J Appl Physiol 93:1039–1046", doi: "10.1152/japplphysiol.01177.2001" } as const;

/** Cada cuántos metros se mide la pendiente (el perfil guardado tiene un punto cada ~250 m en un maratón). */
const PASO_M = 50;

/** El coste relativo al llano de correr con pendiente `i` (tanto por uno), con los parámetros de RD. */
export function costeRelativo(i: number, R: Parametros["RD"]): number {
  const [a, b, c, d, e, f] = R.coeficientes_coste.valor;
  const tope = R.pendiente_tope.valor;
  const x = Math.max(-tope, Math.min(tope, i));
  const C = ((((a * x + b) * x + c) * x + d) * x + e) * x + f;
  const rel = C / f;
  // En bajada, cuánto de lo que ahorra el modelo se cree (1 = todo).
  return x < 0 && rel < 1 ? 1 - (1 - rel) * R.factor_en_bajada.valor : rel;
}

interface Muestra {
  m: number;
  alt: number;
}

/** El perfil cada `PASO_M` metros, llevado a la distancia oficial y suavizado. */
function muestrear(puntos: ReadonlyArray<readonly [number, number]>, distanciaM: number, suavizadoM: number): Muestra[] {
  const largo = puntos[puntos.length - 1]![0] * 1000;
  const escala = largo > 0 ? distanciaM / largo : 1;
  const n = Math.max(2, Math.round(distanciaM / PASO_M) + 1);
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

interface Corte {
  /** Índices de muestra [desde, hasta]. */
  a: number;
  b: number;
}

const pendienteDe = (mu: readonly Muestra[], c: Corte) => (mu[c.b]!.alt - mu[c.a]!.alt) / Math.max(1, mu[c.b]!.m - mu[c.a]!.m);
const tipoDe = (i: number, umbral: number): TipoDeTramo => (i >= umbral ? "subida" : i <= -umbral ? "bajada" : "llano");

/** Los cortes del perfil: por tipo, juntando los cortos y los iguales seguidos, hasta `tramos_max`. */
function cortar(mu: readonly Muestra[], R: Parametros["RD"]): Corte[] {
  const umbral = R.umbral_pendiente_pct.valor / 100;
  const minimo = R.tramo_minimo_m.valor;
  // 1. Un corte por muestra, con su tipo; los seguidos del mismo tipo, juntos.
  let cortes: Corte[] = [];
  for (let k = 1; k < mu.length; k++) {
    const c = { a: k - 1, b: k };
    const u = cortes[cortes.length - 1];
    if (u && tipoDe(pendienteDe(mu, u), umbral) === tipoDe(pendienteDe(mu, c), umbral)) u.b = k;
    else cortes.push(c);
  }
  const largo = (c: Corte) => mu[c.b]!.m - mu[c.a]!.m;
  const juntarIguales = () => {
    const fuera: Corte[] = [];
    for (const c of cortes) {
      const u = fuera[fuera.length - 1];
      if (u && tipoDe(pendienteDe(mu, u), umbral) === tipoDe(pendienteDe(mu, c), umbral)) u.b = c.b;
      else fuera.push({ ...c });
    }
    cortes = fuera;
  };
  // 2. El más corto por debajo del mínimo (o sobrando tramos) se junta con el vecino de pendiente más parecida.
  for (;;) {
    juntarIguales();
    if (cortes.length <= 1) break;
    let k = -1;
    for (let q = 0; q < cortes.length; q++) if (k === -1 || largo(cortes[q]!) < largo(cortes[k]!)) k = q;
    if (largo(cortes[k]!) >= minimo && cortes.length <= R.tramos_max.valor) break;
    const i = pendienteDe(mu, cortes[k]!);
    const izq = k > 0 ? cortes[k - 1]! : null;
    const der = k < cortes.length - 1 ? cortes[k + 1]! : null;
    const conIzq = !der || (izq !== null && Math.abs(pendienteDe(mu, izq) - i) <= Math.abs(pendienteDe(mu, der) - i));
    if (conIzq) {
      izq!.b = cortes[k]!.b;
      cortes.splice(k, 1);
    } else {
      der!.a = cortes[k]!.a;
      cortes.splice(k, 1);
    }
  }
  return cortes;
}

const r1 = (x: number) => Math.round(x * 10) / 10;
const r3 = (x: number) => Math.round(x * 1000) / 1000;

/**
 * Los tramos y su ritmo. `perfil`: los puntos `[km, m]` del perfil guardado (los del
 * tramo a pie); `distancia_km`: la oficial (el perfil se lleva a ella, como en el mapa);
 * `ritmo`: lo que dio R7 (`tiempo_s` con su rango).
 */
export function ritmoPorDesnivel(o: { perfil: ReadonlyArray<readonly [number, number]> | null | undefined; distancia_km: number | null; ritmo: Pick<RitmoDeCarrera, "aplica" | "tiempo_s"> }, P: Parametros): RitmoPorDesnivel {
  const R = P.RD;
  const usados = [R.coeficientes_coste, R.pendiente_tope, R.factor_en_bajada, R.umbral_pendiente_pct, R.tramo_minimo_m, R.suavizado_m, R.tramos_max];
  const base = { modelo: { ...MODELO_DEL_RITMO }, ...traza("RD", ...usados) };
  const perfil = (o.perfil ?? []).filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
  const T = o.ritmo.aplica ? o.ritmo.tiempo_s : null;
  if (!T) return { aplica: false, motivo: "sin_ritmo", llano: false, tramos: [], tiempo_s: null, ...base };
  if (perfil.length < 2 || !(perfil[perfil.length - 1]![0] > 0)) return { aplica: false, motivo: "sin_perfil", llano: false, tramos: [], tiempo_s: null, ...base };
  const distanciaM = (o.distancia_km && o.distancia_km > 0 ? o.distancia_km : perfil[perfil.length - 1]![0]) * 1000;

  const mu = muestrear(perfil, distanciaM, R.suavizado_m.valor);
  const cortes = cortar(mu, R);
  const umbral = R.umbral_pendiente_pct.valor / 100;

  // El coste de cada tramo: metro a metro, con la pendiente de cada paso.
  const costes = cortes.map((c) => {
    let w = 0;
    for (let k = c.a + 1; k <= c.b; k++) {
      const dm = mu[k]!.m - mu[k - 1]!.m;
      w += dm * costeRelativo((mu[k]!.alt - mu[k - 1]!.alt) / Math.max(1e-9, dm), R);
    }
    return w;
  });
  const total = costes.reduce((s, w) => s + w, 0);

  // Repartir cada extremo del rango; el último tramo cierra la cuenta al segundo.
  const repartir = (t: number): number[] => {
    const fuera = costes.map((w) => Math.round((t * w) / total));
    fuera[fuera.length - 1] = Math.round(t) - fuera.slice(0, -1).reduce((s, x) => s + x, 0);
    return fuera;
  };
  const rapido = repartir(T.rapido);
  const lento = repartir(T.lento);

  const tramos: TramoDeRitmo[] = cortes.map((c, k) => {
    const largoM = mu[c.b]!.m - mu[c.a]!.m;
    const i = pendienteDe(mu, c);
    const llanoEntero = cortes.length === 1 && Math.abs(i) < umbral;
    return {
      desde_km: r3(mu[c.a]!.m / 1000),
      hasta_km: r3(mu[c.b]!.m / 1000),
      tipo: llanoEntero ? "llano" : tipoDe(i, umbral),
      pendiente_pct: r1(i * 100) || 0,
      desnivel_m: Math.round(mu[c.b]!.alt - mu[c.a]!.alt),
      coste_relativo: Math.round((costes[k]! / largoM) * 1000) / 1000,
      tiempo_s: { rapido: rapido[k]!, lento: lento[k]! },
      s_km: { rapido: Math.round(rapido[k]! / (largoM / 1000)), lento: Math.round(lento[k]! / (largoM / 1000)) },
    };
  });
  return {
    aplica: true,
    motivo: null,
    llano: tramos.every((t) => t.tipo === "llano"),
    tramos,
    tiempo_s: { rapido: rapido.reduce((s, x) => s + x, 0), lento: lento.reduce((s, x) => s + x, 0) },
    ...base,
  };
}
