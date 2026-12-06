/**
 * ORIGINAL; `entrenos-atleta/lib/preparacion-carrera/estrategia-de-ritmo.ts` es su
 * ESPEJO idéntico (`npm run espejo:check` del atleta; lo arrastra `plan.ts`). Un
 * cambio en un lado se lleva al otro en el mismo paso.
 *
 * LA ESTRATEGIA DE RITMO más allá de la frase (juicio de calidad 29-nov: «una banda
 * de 15 s/km no se puede seguir con el reloj en la muñeca»), sobre el rango de R7:
 *   · LOS PASOS (`pasosDelRitmo`): cada `R8.pasos_cada_km` km, la media y la meta,
 *     con el tiempo de carrera en rango (el extremo rápido y el lento, a ritmo
 *     parejo) y la hora del día desde SU salida (la de su oleada, `plan.salida`);
 *   · EL PLAN B (`planBDelRitmo`): si se sale rápido (el paso del km de control),
 *     si hace más calor del previsto (solo con calor en la ventana de carrera,
 *     pc-reglas-1.6), el muro de la maratón y el estómago. Claves fijas; la frase
 *     de cada una la da `textoDelPlanB` (un sitio);
 *   · las otras frases del ritmo que se pintan aparte (`pintar-ritmo.ts`) y que la
 *     redacción dice igual: el reparto (`textoDelReparto`), el frío en la salida
 *     (`TEXTO_DEL_FRIO`) y la línea del ajuste por calor (`lineaDelAjustePorCalor`).
 * Los pasos salen del PLAN DE RITMO (`plan-de-ritmo.ts`: la meta repartida por el desnivel
 * y el viento a su paso, `tiempoEnElKm`); sin él (triatlón o versiones de antes), a ritmo
 * parejo. El rango de cada paso es el de la meta (± `R7.banda_objetivo_s`) en proporción.
 *
 * Puro. Lo llama `plan.ts`; lo pintan el A4, Nexo y la revisión.
 */

import { fmtEntre, fmtReloj, fmtTiempoFinal } from "./rango";
import { tiempoEnElKm, type PlanDeRitmo } from "./plan-de-ritmo";
import { horaMas, traza, type Parametros, type RitmoDeCarrera, type Traza } from "./reglas";

export interface PasoDelRitmo {
  km: number;
  tipo: "km" | "media" | "meta";
  /** Tiempo de carrera al pasar (s), con el plan de ritmo: el extremo rápido y el lento de la meta, en proporción. */
  tiempo_s: { rapido: number; lento: number };
  /** La hora del día al pasar («HH:MM»), desde su salida; null sin hora o pasada la medianoche. */
  hora: { desde: string; hasta: string } | null;
}

export function pasosDelRitmo(ritmo: RitmoDeCarrera, plan: Pick<PlanDeRitmo, "aplica" | "tramos" | "distancia_km" | "objetivo_s"> | null, horaSalida: string | null, P: Parametros): PasoDelRitmo[] {
  const t = ritmo.tiempo_s;
  const conPlan = plan?.aplica && plan.tramos.length > 0 && plan.objetivo_s ? plan : null;
  const km = conPlan?.distancia_km ?? ritmo.tramos.at(-1)?.hasta_km ?? null;
  if (!ritmo.aplica || !t || !km || km <= 0) return [];
  const T = conPlan?.objetivo_s ?? (t.rapido + t.lento) / 2;
  /** La parte de la meta que se lleva al pasar por `k` (0 a 1). */
  const fraccion = (k: number) => (conPlan ? (tiempoEnElKm(conPlan, k) ?? 0) / T : k / km);
  const cada = Math.max(1, P.R8.pasos_cada_km.valor);
  const puntos = new Map<number, PasoDelRitmo["tipo"]>();
  for (let k = cada; k < km - 0.05; k += cada) puntos.set(Math.round(k * 10) / 10, "km");
  const media = Math.round((km / 2) * 10) / 10;
  if (km > 2 * cada - 0.05) puntos.set(media, "media");
  puntos.set(Math.round(km * 10) / 10, "meta");
  return [...puntos.entries()]
    .sort(([a], [b]) => a - b)
    .map(([k, tipo]) => {
      const f = tipo === "meta" ? 1 : fraccion(k);
      const tiempo_s = { rapido: Math.round(t.rapido * f), lento: Math.round(t.lento * f) };
      const desde = horaMas(horaSalida, tiempo_s.rapido);
      const hasta = horaMas(horaSalida, tiempo_s.lento);
      return { km: k, tipo, tiempo_s, hora: desde && hasta ? { desde, hasta } : null };
    });
}

/* ── El plan B ───────────────────────────────────────────────────────────── */

export const CLAVES_DEL_PLAN_B = ["salida_rapida", "calor", "muro", "estomago"] as const;
export type ClaveDelPlanB = (typeof CLAVES_DEL_PLAN_B)[number];

export interface PlanB extends Traza {
  claves: ClaveDelPlanB[];
  /** El km de control y el tiempo por debajo del cual se va demasiado rápido (el extremo rápido). */
  control: { km: number; antes_de_s: number } | null;
  caida_s_km: number;
  muro_desde_km: number | null;
}

/** `calor`: hay calor en la ventana de carrera (`hayCalorEnCarrera`, pc-reglas-1.6); sin él, el plan B no habla de calor ni de banderas. */
export function planBDelRitmo(ritmo: RitmoDeCarrera, pasos: readonly PasoDelRitmo[], P: Parametros, o: { maraton: boolean; tomas: boolean; calor: boolean }): PlanB | null {
  if (!ritmo.aplica || pasos.length === 0) return null;
  const R = P.R8;
  const objetivo = R.plan_b_control_km.valor;
  const control = pasos.filter((p) => p.tipo !== "meta").sort((a, b) => Math.abs(a.km - objetivo) - Math.abs(b.km - objetivo))[0] ?? null;
  const claves: ClaveDelPlanB[] = [];
  if (control) claves.push("salida_rapida");
  if (o.calor) claves.push("calor");
  if (o.maraton) claves.push("muro");
  if (o.tomas) claves.push("estomago");
  return {
    claves,
    control: control ? { km: control.km, antes_de_s: control.tiempo_s.rapido } : null,
    caida_s_km: R.plan_b_caida_s_km.valor,
    muro_desde_km: o.maraton ? R.plan_b_muro_desde_km.valor : null,
    ...traza("R8", R.plan_b_control_km, R.plan_b_caida_s_km, ...(o.maraton ? [R.plan_b_muro_desde_km] : [])),
  };
}

const reloj = fmtReloj;
const km = (x: number) => x.toLocaleString("es-ES", { maximumFractionDigits: 1 });

/** La frase de cada clave del plan B (un sitio para estas frases). */
export function textoDelPlanB(clave: ClaveDelPlanB, b: Pick<PlanB, "control" | "caida_s_km" | "muro_desde_km">): string {
  switch (clave) {
    case "salida_rapida":
      return b.control
        ? `Si pasas el km ${km(b.control.km)} antes de ${reloj(b.control.antes_de_s)}, vas más rápido que tu plan: afloja hasta tu rango y no intentes guardar tiempo para el final.`
        : "Si en los primeros kilómetros vas más rápido que tu rango, afloja: no intentes guardar tiempo para el final.";
    case "calor":
      return "Si hace más calor del previsto o hay bandera amarilla o roja, olvida el reloj: corre por sensaciones, más lento que tu rango si hace falta, y refréscate por fuera en los puestos.";
    case "muro":
      return `Si desde el km ${b.muro_desde_km ?? 30} tu ritmo cae más de ${b.caida_s_km} s/km, no lo fuerces para recuperarlo: sostén lo que puedas, sigue con tus tomas y llega.`;
    case "estomago":
      return "Si el estómago protesta, separa más las tomas y tómalas con agua; no añadas nada que no hayas probado.";
  }
}

/* ── Las otras frases del ritmo (un sitio: la redacción y el pintor) ──────── */

/** El reparto: parejo; con el plan por tramos (no llano), el esfuerzo parejo, no el ritmo. */
export function textoDelReparto(porTramos: boolean): string {
  return porTramos
    ? "Reparte el esfuerzo parejo, no el ritmo: tu plan de ritmo va más lento donde sube o el viento pega de cara y más rápido donde baja o empuja."
    : "Primera mitad no más rápida que tu ritmo; reparte parejo.";
}

/** Con frío en la salida (`TiempoEnCarrera.frio`), lo que ya dice CX3 (calentamiento-precarrera.md §7.3), sin la espera. */
export const TEXTO_DEL_FRIO = "Frío en la salida: ropa de abrigo que puedas tirar hasta la salida.";

/**
 * La línea del ajuste por calor de R7 (pc-reglas-1.6): «Calor previsto» SOLO con calor en la
 * ventana de carrera (`hayCalorEnCarrera`). Sin él, con objetivo, nada (el ajuste es de décimas y
 * su meta no se mueve); con la marca, la meta ya va más lenta y se dice, sin hablar de calor.
 */
export function lineaDelAjustePorCalor(r: Pick<RitmoDeCarrera, "ajuste_calor" | "origen">, calor: boolean): string | null {
  if (!r.ajuste_calor) return null;
  const pct = fmtPct(r.ajuste_calor.pct);
  if (calor)
    return r.origen === "objetivo"
      ? `Calor previsto: lo esperable es ir un ${pct} más lento que tu objetivo; en populares puede ser más. Si aprieta, el plan B.`
      : `Calor previsto: tu meta ya va un ${pct} más lenta; en populares puede ser más.`;
  return r.origen === "marca" ? `Tu meta ya cuenta con la previsión del tiempo: va un ${pct} más lenta.` : null;
}

/** «0,5–0,6 %» (como mucho un decimal; iguales, uno: `fmtRango` de informe.ts, sin importarlo). */
const fmtPct = (r: { min: number; max: number }) => {
  const c = (x: number) => x.toLocaleString("es-ES", { minimumFractionDigits: 0, maximumFractionDigits: 1 });
  return fmtEntre(c(r.min), c(r.max), "%");
};

/** «28:10–29:25» → para la tabla: el tiempo de un paso en rango; la meta, como el tiempo final («2:59–3:01», `fmtTiempoFinal`). */
export const fmtTiempoDelPaso = (p: Pick<PasoDelRitmo, "tiempo_s" | "tipo">): string =>
  p.tipo === "meta" ? fmtTiempoFinal(p.tiempo_s) : fmtEntre(reloj(p.tiempo_s.rapido), reloj(p.tiempo_s.lento));

/** «13:22–13:33» o null. */
export const fmtHoraDelPaso = (p: Pick<PasoDelRitmo, "hora">): string | null => (p.hora ? fmtEntre(p.hora.desde, p.hora.hasta) : null);

/** «5 km», «Media (21,1 km)», «Meta (42,2 km)». */
export const etiquetaDelPaso = (p: Pick<PasoDelRitmo, "km" | "tipo">): string => (p.tipo === "km" ? `${km(p.km)} km` : `${p.tipo === "media" ? "Media" : "Meta"} (${km(p.km)} km)`);
