/**
 * SALIDAS INVENTADAS para los tests de `lib/segmentos/`: una actividad a 1 s
 * que recorre un camino dado en METROS sobre un plano (cerca de Cercedilla),
 * con el ruido de un GPS, paradas y saltos. De ella sale la serie
 * (`SerieActividad`) como la que llega de intervals.icu, y de la serie, la
 * traza resumida de verdad (`trazaResumidaDeLaSerie`): los tests del detector
 * trabajan con trazas de la forma real, no con listas escritas a mano.
 *
 * SOLO LO USAN LOS TESTS (`detectar.test.ts`, `cortar.test.ts`…). Ningún dato
 * de aquí es de nadie.
 */
import type { SerieActividad } from "@/lib/actividades/serie";
import type { Punto } from "@/lib/actividades/traza";

/** Un punto del plano, en metros: `[este, norte]`. */
export type Metro = readonly [x: number, y: number];

const LAT0 = 40.74;
const LON0 = -4.05;
const M_POR_GRADO = 111_194.9;
const M_POR_GRADO_LON = M_POR_GRADO * Math.cos((LAT0 * Math.PI) / 180);

/** Del plano a latitud y longitud. */
export const aGrados = ([x, y]: Metro): Punto => [LAT0 + y / M_POR_GRADO, LON0 + x / M_POR_GRADO_LON];

/** Un camino por sus puntos del plano, con uno cada `cada` metros como mucho. */
export function camino(puntos: readonly Metro[], cada = 5): Metro[] {
  const out: Metro[] = [puntos[0]];
  for (let i = 1; i < puntos.length; i++) {
    const [ax, ay] = puntos[i - 1];
    const [bx, by] = puntos[i];
    const pasos = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / cada));
    for (let k = 1; k <= pasos; k++) out.push([ax + ((bx - ax) * k) / pasos, ay + ((by - ay) * k) / pasos]);
  }
  return out;
}

/** Una curva `y = f(x)` entre dos `x`. */
export function curva(desdeX: number, hastaX: number, y: (x: number) => number, cada = 5): Metro[] {
  const n = Math.max(1, Math.ceil(Math.abs(hastaX - desdeX) / cada));
  return Array.from({ length: n + 1 }, (_, i) => {
    const x = desdeX + ((hastaX - desdeX) * i) / n;
    return [x, y(x)] as const;
  });
}

/** Un arco de circunferencia de `vueltas` vueltas (en sentido contrario a las agujas), empezando en el ángulo 0. */
export function circulo(cx: number, cy: number, radio: number, vueltas: number, cada = 5): Metro[] {
  const n = Math.max(8, Math.ceil((2 * Math.PI * radio * vueltas) / cada));
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = (2 * Math.PI * vueltas * i) / n;
    return [cx + radio * Math.cos(a), cy + radio * Math.sin(a)] as const;
  });
}

export const alReves = (c: readonly Metro[]): Metro[] => [...c].reverse();

/** El largo del camino (m). */
export function largoDe(c: readonly Metro[]): number {
  let l = 0;
  for (let i = 1; i < c.length; i++) l += Math.hypot(c[i][0] - c[i - 1][0], c[i][1] - c[i - 1][1]);
  return l;
}

export interface OpcionesDeSalida {
  /** Velocidad (m/s) en el segundo `t`. Por defecto, 8 m/s. */
  velocidad?: (t: number) => number;
  /** Ruido del GPS (m, a cada lado). Por defecto, 2. */
  ruidoM?: number;
  /** Paradas: al llevar `enM` metros, `segundos` sin grabar. */
  paradas?: ReadonlyArray<{ enM: number; segundos: number }>;
  /** Saltos del GPS: entre `desdeM` y `hastaM`, la posición se va `ladoM` metros al norte. */
  saltos?: ReadonlyArray<{ desdeM: number; hastaM: number; ladoM: number }>;
  /** Altitud (m) al llevar `m` metros. Por defecto, llano a 900. */
  altitud?: (m: number) => number;
  vatios?: (t: number) => number;
  fc?: number;
  semilla?: number;
}

/** La serie a 1 s de recorrer el camino. */
export function salidaPor(c: readonly Metro[], o: OpcionesDeSalida = {}): SerieActividad {
  const velocidad = o.velocidad ?? (() => 8);
  const ruido = o.ruidoM ?? 2;
  const acum = [0];
  for (let i = 1; i < c.length; i++) acum.push(acum[i - 1] + Math.hypot(c[i][0] - c[i - 1][0], c[i][1] - c[i - 1][1]));
  const total = acum[acum.length - 1];
  // Un generador fijo: el mismo ruido en cada ejecución.
  let estado = o.semilla ?? 12345;
  const azar = () => {
    estado = (estado * 1103515245 + 12345) % 2147483648;
    return estado / 2147483648 - 0.5;
  };
  const serie = { t: [] as number[], lat: [] as number[], lng: [] as number[], distancia: [] as number[], altitud: [] as number[], fc: [] as number[], vatios: [] as number[], cadencia: [] as number[] };
  const pendientes = [...(o.paradas ?? [])].sort((a, b) => a.enM - b.enM);
  let k = 0;
  let d = 0;
  let reloj = 0;
  for (let paso = 0; d <= total; paso++) {
    while (k < acum.length - 2 && acum[k + 1] < d) k++;
    const tramo = acum[k + 1] - acum[k];
    const f = tramo > 0 ? (d - acum[k]) / tramo : 0;
    const x = c[k][0] + (c[k + 1][0] - c[k][0]) * f + azar() * 2 * ruido;
    const salto = (o.saltos ?? []).reduce((s, v) => (d >= v.desdeM && d <= v.hastaM ? s + v.ladoM : s), 0);
    const y = c[k][1] + (c[k + 1][1] - c[k][1]) * f + azar() * 2 * ruido + salto;
    const [lat, lng] = aGrados([x, y]);
    serie.t.push(reloj);
    serie.lat.push(lat);
    serie.lng.push(lng);
    serie.distancia.push(Math.round(d * 10) / 10);
    serie.altitud.push(o.altitud ? o.altitud(d) : 900);
    serie.fc.push(o.fc ?? 150);
    serie.vatios.push(o.vatios ? o.vatios(paso) : 220);
    serie.cadencia.push(85);
    if (d >= total) break;
    if (pendientes.length > 0 && d >= pendientes[0].enM) reloj += pendientes.shift()!.segundos;
    reloj += 1;
    d = Math.min(total, d + velocidad(paso));
  }
  return serie;
}
