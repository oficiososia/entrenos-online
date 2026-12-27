// ESPEJO de entrenos-atleta/lib/actividades/largos.ts — idéntico. Un arreglo aquí debe llevarse allí (y al revés).
/**
 * LOS LARGOS de una sesión de natación en piscina, con su ritmo a los 100 m,
 * sus brazadas y su SWOLF (segundos del largo + brazadas del largo).
 *
 *   · `largosDeFit`: los `lengths` del .FIT, uno por largo de verdad (el reloj
 *     los detecta). Los parados (`idle`) son los DESCANSOS: van como fila
 *     propia, sin número.
 *   · `largosDeVueltas`: cuando solo hay vueltas (intervals.icu), cada vuelta
 *     se reparte en sus largos a partes iguales (una vuelta de 100 m en
 *     piscina de 25 son 4 largos con el mismo tiempo).
 *
 * Puro. ES EL MISMO FICHERO EN LAS DOS APPS.
 */

export interface Largo {
  /** 1, 2, 3… los nadados; `null` en un descanso. */
  n: number | null;
  descanso: boolean;
  tiempo_s: number;
  /** Largo de la piscina (m); `null` en un descanso. */
  distancia_m: number | null;
  brazadas: number | null;
  /** «Libre», «Espalda»…; `null` si el reloj no lo sabe. */
  estilo: string | null;
  ritmo_100m_s: number | null;
  swolf: number | null;
}

const ESTILOS: Readonly<Record<string, string>> = {
  freestyle: "Libre",
  backstroke: "Espalda",
  breaststroke: "Braza",
  butterfly: "Mariposa",
  drill: "Técnica",
  mixed: "Mixto",
  im: "Estilos",
};

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

function fila(n: number, tiempo: number, piscina: number, brazadas: number | null, estilo: string | null): Largo {
  return {
    n,
    descanso: false,
    tiempo_s: Math.round(tiempo * 10) / 10,
    distancia_m: piscina,
    brazadas: brazadas != null ? Math.round(brazadas) : null,
    estilo,
    ritmo_100m_s: Math.round(((tiempo * 100) / piscina) * 10) / 10,
    swolf: brazadas != null ? Math.round(tiempo + brazadas) : null,
  };
}

/** Los largos de los `lengths` de un .FIT. `[]` sin piscina o sin largos. */
export function largosDeFit(lengths: ReadonlyArray<Record<string, unknown>> | null | undefined, piscina_m: number | null | undefined): Largo[] {
  if (!lengths || lengths.length === 0 || !piscina_m || piscina_m <= 0) return [];
  const out: Largo[] = [];
  let n = 0;
  for (const l of lengths) {
    const tiempo = num(l.total_timer_time) ?? num(l.total_elapsed_time);
    if (tiempo == null || tiempo <= 0) continue;
    if (l.length_type === "idle") {
      const prev = out[out.length - 1];
      // Dos descansos seguidos son uno.
      if (prev?.descanso) prev.tiempo_s = Math.round((prev.tiempo_s + tiempo) * 10) / 10;
      else out.push({ n: null, descanso: true, tiempo_s: Math.round(tiempo * 10) / 10, distancia_m: null, brazadas: null, estilo: null, ritmo_100m_s: null, swolf: null });
      continue;
    }
    const estilo = typeof l.swim_stroke === "string" ? (ESTILOS[l.swim_stroke] ?? null) : null;
    out.push(fila(++n, tiempo, piscina_m, num(l.total_strokes), estilo));
  }
  return n > 0 ? out : [];
}

/** Los largos de unas vueltas (`distance`, `moving_time`, `total_strokes`), repartidas a partes iguales. */
export function largosDeVueltas(
  vueltas: ReadonlyArray<Record<string, unknown>> | null | undefined,
  piscina_m: number | null | undefined,
): Largo[] {
  if (!vueltas || vueltas.length === 0 || !piscina_m || piscina_m <= 0) return [];
  const out: Largo[] = [];
  let n = 0;
  for (const v of vueltas) {
    const distancia = num(v.distance);
    const tiempo = num(v.moving_time);
    if (distancia == null || distancia <= 0 || tiempo == null || tiempo <= 0) continue;
    const cuantos = Math.max(1, Math.round(distancia / piscina_m));
    const brazadas = num(v.total_strokes);
    for (let i = 0; i < cuantos; i++) out.push(fila(++n, tiempo / cuantos, piscina_m, brazadas != null ? brazadas / cuantos : null, null));
  }
  return out;
}

/**
 * Los largos de lo guardado en `laps`: los de verdad, si las vueltas vienen de
 * un .FIT subido a mano y los traen dentro (`lengths`, 27-dic-2026,
 * `lib/actividades/fit/vueltas-del-fit.ts`); si no, los de `largosDeVueltas`.
 */
export function largosDeLasVueltas(
  vueltas: ReadonlyArray<Record<string, unknown>> | null | undefined,
  piscina_m: number | null | undefined,
): Largo[] {
  const deVerdad = (vueltas ?? []).flatMap((v) => (Array.isArray(v.lengths) ? (v.lengths as Array<Record<string, unknown>>) : []));
  const largos = largosDeFit(deVerdad, piscina_m);
  return largos.length > 0 ? largos : largosDeVueltas(vueltas, piscina_m);
}

/** El SWOLF medio de los largos nadados que lo tienen. */
export function swolfMedio(largos: readonly Largo[]): number | null {
  const v = largos.filter((l) => !l.descanso && l.swolf != null).map((l) => l.swolf as number);
  return v.length > 0 ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
}

/** Los largos de una sesión por su distancia y la piscina. */
export function largosTotales(distancia: number | null | undefined, piscina_m: number | null | undefined): number | null {
  if (!distancia || !piscina_m || piscina_m <= 0) return null;
  return Math.round(distancia / piscina_m);
}
