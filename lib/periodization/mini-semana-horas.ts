/**
 * mini-semana-horas.ts — LAS HORAS DE LA MINI SEMANA: cómo se reparten y qué
 * cede cuando lo fijado no cabe (propuesta §5.8, decisiones 5 y 6).
 *
 * Qué hace: dada la mini semana de un bloque (sus `SesionTipo`) y las horas que
 * pone el MAPA, da a cada sesión su duración y, si lo que él fijó no cabe,
 * cede en el orden aprobado (decisión 5a):
 *   1. las suaves SIN duración se acortan hasta un mínimo;
 *   2. el gimnasio sin duración baja a su mínimo;
 *   3. las suaves CON duración se recortan (tope por sesión);
 *   4. NUNCA se quita una sesión ni se recorta una `series` o una `larga`: si
 *      aun así no cabe, la semana sale con más horas que el mapa y el resultado
 *      lo dice en `excesoS` (la celda «Horas» lo enseña con su número, sin
 *      texto) para que él decida.
 *
 * QUÉ NO CRECE (22-oct-2026, confirmado por el entrenador el 23-oct): la
 * `suave` sin duración —sus regenerativos y sus rodajes de base— dura cada
 * semana del bloque lo que le toca en la semana de carga media
 * (`EntradaDeHoras.referencia`), no lo que sobre de esta: ni la rampa ni lo
 * que deja la larga la estiran. Qué tipos crecen es un parámetro
 * (`crecenConLaSemana`). Sin `referencia` (el motor de catálogo, que aún no
 * la pasa) todo reparte con la semana, como antes.
 *
 * Las horas de la semana las sigue poniendo el mapa (`horasDelBloque`, las
 * horas a mano y la descarga): este módulo NO las cambia, solo reparte. Por eso
 * es PURO — sin BD, sin supabase, sin `server-only`: quien lo llame le pasa los
 * números ya resueltos.
 *
 * Quién lo llama: `horas-de-poner-la-semana.ts` (las horas y la larga del mapa →
 * `repartirLasHoras`), que `poner-la-semana-queries.ts` engancha como
 * `EntradaDePoner.duracionDe`; el diálogo de «Poner la semana» enseña
 * `excesoS`/`holguraS` (solo el número). La celda «Horas» del mapa aún no los lee.
 *
 * DESCARGA (decisión 6): las mismas sesiones; bajan las horas (el mapa ya trae
 * el presupuesto de descarga: `factor-de-descarga.ts`), el peldaño y la fuerza
 * (esos dos viven en otro sitio). Lo único que se decide aquí es si el factor
 * se aplica TAMBIÉN a las duraciones que él fijó (§5.8: «a calibrar con él»).
 */

import type { DisciplinaDeLaMiniSemana, SesionTipo, TipoDeSesion } from "./mini-semana";

/**
 * PARÁMETROS DE DOCTRINA — TODOS A CALIBRAR CON EL ENTRENADOR (no están en el
 * doc aprobado; variables con nombre, nunca un número suelto en el código).
 */
export const PARAMETROS_HORAS_MINI_SEMANA = {
  /** Mínimo de una suave sin duración antes de dejar de acortarla (s). */
  minimoSuaveLibreS: 30 * 60,
  /** Mínimo de una sesión sin duración que no es suave (técnica/series) al repartir (s). */
  minimoSesionLibreS: 30 * 60,
  /** Gimnasio sin duración: lo que dura por defecto (s). */
  gymPorDefectoS: 60 * 60,
  /** Gimnasio sin duración: hasta dónde baja al ceder (s). */
  gymMinimoS: 40 * 60,
  /** Recorte máximo de una suave CON duración, como fracción de la suya (0,2 = −20 %). */
  recorteMaximoSuaveConDuracion: 0.2,
  /** Peso de cada tipo al repartir lo que queda del deporte entre sus sesiones sin duración (la larga va aparte). */
  pesoPorTipo: { suave: 1, series: 1, tecnica: 0.6, larga: 1, gym: 1 } as Record<TipoDeSesion, number>,
  /** Redondeo de lo que reparte el sistema (s). */
  pasoDeRedondeoS: 5 * 60,
  /** En descarga, ¿el factor baja TAMBIÉN las duraciones que él fijó? (decisión 6: «a calibrar con él»). */
  descargaBajaLasDuracionesSuyas: true,
  /**
   * ¿La sesión SIN duración propia de cada tipo crece con la semana (la rampa
   * del bloque y lo que sobra de las horas del deporte)? Decisión del
   * entrenador del 22-oct-2026 (encuesta, pregunta 4: marcó «Regenerativos»,
   * «Rodajes de base» y «Ninguno fijo»; interpretación por escrito en
   * docs/investigacion/progresion-historico-vs-app.md §6, pendiente de que él
   * la confirme): por defecto la `suave` —sus regenerativos y sus rodajes de
   * base— NO crece: dura cada semana del bloque lo que le toca en su semana
   * de carga media (`EntradaDeHoras.referencia`), y en descarga baja como las
   * duraciones suyas. La `larga` sí (su paso, rampa-del-ciclo.ts), y la
   * técnica y las series reparten lo que quede. Es un valor, no una ley: se
   * cambia aquí.
   */
  crecenConLaSemana: { suave: false, larga: true, series: true, tecnica: true, gym: false } as Record<TipoDeSesion, boolean>,
} as const;

export type Parametros = { -readonly [K in keyof typeof PARAMETROS_HORAS_MINI_SEMANA]: (typeof PARAMETROS_HORAS_MINI_SEMANA)[K] extends boolean ? boolean : (typeof PARAMETROS_HORAS_MINI_SEMANA)[K] };

export interface EntradaDeHoras {
  sesiones: readonly SesionTipo[];
  /**
   * Las horas del MAPA para toda la semana (s): el tope que decide si lo
   * fijado cabe. `undefined` = no se comprueba (solo se reparte).
   */
  presupuestoTotalS?: number;
  /**
   * Lo que el mapa da a cada deporte de resistencia (s), YA con la descarga
   * si la semana lo es. Reparte lo que queda entre las sesiones sin duración
   * de ese deporte. Un deporte sin presupuesto usa el mínimo por sesión.
   */
  presupuestoPorDeporteS?: Partial<Record<DisciplinaDeLaMiniSemana, number>>;
  /**
   * Duración de la larga cuando él no la fijó (s), por deporte, ya resuelta
   * (`resolveLongSessionDuration`, §5.8). Sin dato para un deporte, la larga
   * sin duración reparte como una más.
   */
  largaPorDeporteS?: Partial<Record<DisciplinaDeLaMiniSemana, number>>;
  /** Descarga: factor de las horas (`factor-de-descarga.ts`). Ausente = semana normal. */
  descarga?: { factor: number } | null;
  /**
   * La semana de carga MEDIA del bloque (factor de horas 1): lo que el mapa
   * daría a cada deporte y su larga. Con ella, las sesiones sin duración de un
   * tipo que no crece (`crecenConLaSemana`) duran lo que les toca AHÍ, y no lo
   * de esta semana. Ausente = todas reparten con esta semana (como antes del
   * 22-oct-2026).
   */
  referencia?: {
    presupuestoPorDeporteS: Partial<Record<DisciplinaDeLaMiniSemana, number>>;
    largaPorDeporteS?: Partial<Record<DisciplinaDeLaMiniSemana, number>>;
  } | null;
  /** Mínimo de gym del bloque según la doctrina (`minimoDeGymPorSemana`): solo para avisar si la mini semana lo supera. */
  minimoDeGymSesiones?: number;
  /** Para tests y para calibrar. */
  parametros?: Partial<Parametros>;
}

export interface DuracionDeLaSesion {
  id: string;
  /** La que sale de repartir y ceder (s). */
  duracionS: number;
  /** La suya (`duracionS` de la sesión, tras la descarga si se aplicó) o `null` si la pone el sistema. */
  suyaS: number | null;
  origen: "suya" | "sistema";
  /** Lo que cedió respecto a su reparto (s); 0 si no cedió. */
  cedidoS: number;
}

export interface RepartoDeHoras {
  sesiones: DuracionDeLaSesion[];
  totalS: number;
  /** El tope del mapa si se dio. */
  presupuestoS: number | null;
  /** Lo que la semana pasa del mapa tras ceder todo lo cedible (s); 0 si cabe. Es el número de la celda «Horas». */
  excesoS: number;
  /** Lo que sobra bajo el mapa (s); 0 si no hay presupuesto o se pasa. */
  holguraS: number;
  /** Lo que cedió cada escalón, en orden (s). */
  cedido: { suavesLibresS: number; gymS: number; suavesConDuracionS: number };
  /** `true` si la semana sale con más horas que el mapa (nunca se quita una sesión ni se recorta una serie/larga). */
  seSaleDelMapa: boolean;
  /** Sesiones de gym de la mini semana por encima del mínimo de la doctrina (se respeta lo suyo; es un aviso). */
  gymSobreElMinimo: number;
  /** ¿Se aplicó el factor de descarga a sus duraciones? */
  descargaAplicada: boolean;
}

const esGym = (s: SesionTipo): boolean => s.disciplina === "gimnasio" || s.tipo === "gym";

function redondear(s: number, paso: number): number {
  return paso > 0 ? Math.round(s / paso) * paso : s;
}

/**
 * Reparte las horas de la semana entre las sesiones de la mini semana y cede
 * lo que haga falta (ver la cabecera). Pura y determinista.
 */
export function repartirLasHoras(entrada: EntradaDeHoras): RepartoDeHoras {
  const P = { ...PARAMETROS_HORAS_MINI_SEMANA, ...(entrada.parametros ?? {}) };
  const factor = entrada.descarga && entrada.descarga.factor > 0 ? entrada.descarga.factor : null;
  const bajaLasSuyas = factor != null && P.descargaBajaLasDuracionesSuyas;

  // 1. Lo suyo (con descarga, si procede) y lo que pone el sistema.
  const f = entrada.sesiones.map((s) => {
    const suyaBruta = s.duracionS;
    const suyaS = suyaBruta == null ? null : bajaLasSuyas ? Math.round(suyaBruta * factor!) : suyaBruta;
    return { s, suyaS, dur: suyaS ?? 0, cedido: 0 };
  });

  // 2. Reparto de lo que queda de cada deporte entre sus sesiones sin duración.
  //    Las de un tipo que no crece, con lo que les toca en la semana de
  //    referencia (y la descarga, como lo suyo); las demás, con lo que quede.
  type Fila = (typeof f)[number];
  const repartirDeporte = (
    delDeporte: readonly Fila[],
    presupuesto: number | undefined,
    larga: number | undefined,
    fijas: ReadonlyMap<string, number>,
  ): Map<string, number> => {
    const out = new Map<string, number>();
    const libres = delDeporte.filter((x) => x.suyaS == null);
    if (libres.length === 0) return out;
    let resto = presupuesto;
    if (resto != null) resto -= delDeporte.reduce((a, x) => a + (x.suyaS ?? 0), 0);
    const otras: Fila[] = [];
    for (const x of libres) {
      const fija = fijas.get(x.s.id);
      if (fija != null) {
        out.set(x.s.id, fija);
        if (resto != null) resto -= fija;
      } else if (x.s.tipo === "larga" && larga != null && larga > 0) {
        // La larga sin duración: la de hoy (resuelta fuera), primero.
        out.set(x.s.id, larga);
        if (resto != null) resto -= larga;
      } else otras.push(x);
    }
    const peso = (x: Fila) => P.pesoPorTipo[x.s.tipo] ?? 1;
    const sumaPesos = otras.reduce((a, x) => a + peso(x), 0);
    for (const x of otras) {
      const minimo = x.s.tipo === "suave" ? P.minimoSuaveLibreS : P.minimoSesionLibreS;
      const parte = resto != null && sumaPesos > 0 ? (Math.max(resto, 0) * peso(x)) / sumaPesos : minimo;
      // Sin sitio en el presupuesto del deporte, entra con su mínimo: lo que
      // falte lo ve el tope de la semana (el exceso), no se oculta aquí.
      out.set(x.s.id, Math.max(minimo, redondear(parte, P.pasoDeRedondeoS)));
    }
    return out;
  };
  const deportes = new Set(f.filter((x) => !esGym(x.s)).map((x) => x.s.disciplina));
  const ref = entrada.referencia ?? null;
  for (const d of deportes) {
    const delDeporte = f.filter((x) => x.s.disciplina === d);
    const fijas = new Map<string, number>();
    const quietas = delDeporte.filter((x) => x.suyaS == null && P.crecenConLaSemana[x.s.tipo] === false);
    if (ref && quietas.length > 0) {
      const enLaReferencia = repartirDeporte(delDeporte, ref.presupuestoPorDeporteS[d], ref.largaPorDeporteS?.[d], new Map());
      for (const x of quietas) {
        const r = enLaReferencia.get(x.s.id);
        if (r == null) continue;
        fijas.set(x.s.id, bajaLasSuyas ? redondear(r * factor!, P.pasoDeRedondeoS) : r);
      }
    }
    const enEstaSemana = repartirDeporte(delDeporte, entrada.presupuestoPorDeporteS?.[d], entrada.largaPorDeporteS?.[d], fijas);
    for (const x of delDeporte) {
      const dur = enEstaSemana.get(x.s.id);
      if (dur != null) x.dur = dur;
    }
  }
  for (const x of f) {
    if (esGym(x.s) && x.suyaS == null) x.dur = P.gymPorDefectoS;
  }

  const suma = () => f.reduce((a, x) => a + x.dur, 0);
  const presupuesto = entrada.presupuestoTotalS ?? null;
  const cedido = { suavesLibresS: 0, gymS: 0, suavesConDuracionS: 0 };

  // 3. Ceder, en el orden aprobado, mientras lo fijado no quepa.
  const ceder = (
    candidatas: typeof f,
    margenDe: (x: (typeof f)[number]) => number,
    clave: keyof typeof cedido,
  ) => {
    if (presupuesto == null) return;
    const falta = suma() - presupuesto;
    if (falta <= 0) return;
    const margen = candidatas.map((x) => Math.max(0, margenDe(x)));
    const total = margen.reduce((a, b) => a + b, 0);
    if (total <= 0) return;
    const quitar = Math.min(falta, total);
    candidatas.forEach((x, i) => {
      const q = (margen[i]! / total) * quitar;
      x.dur -= q;
      x.cedido += q;
    });
    cedido[clave] += quitar;
  };

  ceder(f.filter((x) => x.s.tipo === "suave" && x.suyaS == null && !esGym(x.s)), (x) => x.dur - P.minimoSuaveLibreS, "suavesLibresS");
  ceder(f.filter((x) => esGym(x.s) && x.suyaS == null), (x) => x.dur - P.gymMinimoS, "gymS");
  ceder(
    f.filter((x) => x.s.tipo === "suave" && x.suyaS != null && !esGym(x.s)),
    (x) => x.dur * P.recorteMaximoSuaveConDuracion,
    "suavesConDuracionS",
  );

  // 4. Lo que queda es de la celda «Horas»: nunca se quita una sesión ni se recorta serie/larga.
  const totalS = suma();
  const excesoS = presupuesto != null ? Math.max(0, Math.round(totalS - presupuesto)) : 0;
  const holguraS = presupuesto != null ? Math.max(0, Math.round(presupuesto - totalS)) : 0;
  const gym = entrada.sesiones.filter(esGym).length;

  return {
    sesiones: f.map((x) => ({
      id: x.s.id,
      duracionS: Math.round(x.dur),
      suyaS: x.suyaS,
      origen: x.suyaS == null ? "sistema" : "suya",
      cedidoS: Math.round(x.cedido),
    })),
    totalS: Math.round(totalS),
    presupuestoS: presupuesto,
    excesoS,
    holguraS,
    cedido: {
      suavesLibresS: Math.round(cedido.suavesLibresS),
      gymS: Math.round(cedido.gymS),
      suavesConDuracionS: Math.round(cedido.suavesConDuracionS),
    },
    seSaleDelMapa: excesoS > 0,
    gymSobreElMinimo: entrada.minimoDeGymSesiones != null ? Math.max(0, gym - entrada.minimoDeGymSesiones) : 0,
    descargaAplicada: bajaLasSuyas,
  };
}
