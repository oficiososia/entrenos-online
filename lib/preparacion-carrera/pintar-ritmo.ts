/**
 * «TU PLAN DE RITMO» COMO SE LEE (6-dic: el muro de texto de la media de Sevilla pasa a
 * cifras, una tabla y pautas cortas): de `cifras.plan` (R7, los pasos y el plan B de R8, el
 * calentamiento CA y el tiempo en la ventana de carrera, pc-reglas-1.6) a lo que pinta el
 * pintor único (`components/preparacion-carrera/informe-carrera.tsx`, el PDF del entrenador y
 * la web de Nexo):
 *   · `ritmoParaPintar`: las tres cifras grandes (la meta, el ritmo medio y la llegada), los
 *     pasos con el aviso del km de control en su fila, las pautas (reparto, si vas rápido, el
 *     frío, el estómago y el calentamiento) y el plan B que aplica (el calor, solo con calor en
 *     la ventana de carrera; el muro, en maratón);
 *   · `prosaDelRitmoSinLoPintado`: la prosa de la sección SIN las frases que ya se pintan así
 *     (las de las reglas, tal cual: también las de versiones guardadas de antes, y su «Calor
 *     previsto» sin calor). Lo que el entrenador o la IA escribieron con otras palabras se queda.
 * Las frases son las de `estrategia-de-ritmo.ts` y `calentamiento.ts` (un sitio): aquí solo se
 * parten y se ordenan. Una versión de antes de pc-reglas-1.6 no trae `tiempo_en_carrera`: el
 * calor sale de su banda de bebida (H1, la misma escala) y el frío, del clima guardado con el
 * umbral por defecto de CA.
 *
 * NACE AQUÍ; Nexo lo copia como ESPEJO idéntico (`npm run espejo:check`).
 * Puro: sin red, sin base, sin reloj, sin React.
 */

import { textoDelCalentamiento } from "./calentamiento";
import { CLAVES_DEL_PLAN_B, etiquetaDelPaso, fmtHoraDelPaso, fmtTiempoDelPaso, TEXTO_DEL_FRIO, textoDelPlanB, textoDelReparto } from "./estrategia-de-ritmo";
import type { ClimaDelInforme } from "./modelo";
import type { PlanDelInforme } from "./plan";
import { fmtReloj, fmtTiempoFinal } from "./rango";
import { hayCalorEnCarrera, horaMas, PARAMETROS_POR_DEFECTO } from "./reglas";

type PlanDelRitmo = Pick<PlanDelInforme, "ritmo" | "bebida" | "calentamiento" | "plan_b" | "pasos" | "salida" | "ritmo_por_tramos" | "tiempo_en_carrera">;

export interface CifraDelRitmo {
  clave: "meta" | "ritmo" | "llegada";
  dato: string;
  valor: string;
  unidad: string | null;
  /** El margen: «entre 2:59 y 3:01». */
  pie: string | null;
}

export interface FilaDelPaso {
  km: number;
  tipo: "km" | "media" | "meta";
  etiqueta: string;
  tiempo: string;
  hora: string | null;
  /** En la fila del km de control: «Si pasas antes de 1:24:51, vas rápido». */
  control: string | null;
}

export type ClaveDePauta = "reparto" | "rapido" | "frio" | "estomago" | "calentamiento";

export interface PautaDelRitmo {
  clave: ClaveDePauta;
  titulo: string;
  texto: string;
}

export interface RitmoParaPintar {
  cifras: CifraDelRitmo[];
  pasos: FilaDelPaso[];
  conHora: boolean;
  pautas: PautaDelRitmo[];
  /** El plan B que aplica (calor, muro), con sus frases de siempre. */
  contingencias: string[];
}

/** El calor y el frío en la ventana de carrera; las versiones de antes de pc-reglas-1.6, con lo que traen. */
export function calorYFrio(plan: Pick<PlanDelRitmo, "tiempo_en_carrera" | "bebida">, clima: Pick<ClimaDelInforme, "aire_min_c"> | null): { calor: boolean; frio: boolean } {
  if (plan.tiempo_en_carrera) return { calor: hayCalorEnCarrera(plan.tiempo_en_carrera), frio: plan.tiempo_en_carrera.frio };
  const frio = clima?.aire_min_c != null && clima.aire_min_c <= PARAMETROS_POR_DEFECTO.CA.frio_aire_c.valor;
  return { calor: plan.bebida.banda === "moderada" || plan.bebida.banda === "alta", frio };
}

/** «2:59–3:01» → «entre 2:59 y 3:01»; uno solo, tal cual. */
const entre = (rango: string): string => {
  const [a, b] = rango.split("–");
  return b ? `entre ${a} y ${b}` : rango;
};

/** El tiempo en meta, sin rango: «3:00» (h, al minuto) o «47» (min); «24:35» en una prueba de minutos que no cae en el minuto. */
function tiempoEnMeta(s: number): { valor: string; unidad: string | null } {
  if (s >= 3600) {
    const min = Math.round(s / 60);
    return { valor: `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`, unidad: "h" };
  }
  return Math.round(s) % 60 === 0 ? { valor: String(Math.round(s / 60)), unidad: "min" } : { valor: fmtReloj(s), unidad: null };
}

export const TEXTOS_DEL_RITMO = {
  objetivo: "Tu objetivo",
  marca: "Por tu marca",
  ritmo: "Ritmo medio",
  llegada: "Llegada",
  reparto: "Reparto",
  rapido: "Si vas rápido",
  frio: "Frío",
  estomago: "Estómago",
  calentamiento: "Calentamiento",
  /** Lo que se dice tras el aviso del km de control (la otra mitad de la frase de siempre, `textoDelPlanB`). */
  afloja: "Afloja hasta tu rango y no intentes guardar tiempo para el final.",
} as const;

/** Lo que pinta «Tu plan de ritmo» sobre su gráfica; null sin ritmo (triatlón, sin marca ni objetivo). */
export function ritmoParaPintar(plan: PlanDelRitmo, clima: Pick<ClimaDelInforme, "aire_min_c"> | null): RitmoParaPintar | null {
  const r = plan.ritmo;
  if (!r.aplica || !r.tiempo_s) return null;
  const { calor, frio } = calorYFrio(plan, clima);
  const km = r.tramos.at(-1)?.hasta_km ?? null;
  const objetivo = r.objetivo_s ?? plan.ritmo_por_tramos?.objetivo_s ?? Math.round((r.tiempo_s.rapido + r.tiempo_s.lento) / 2);

  const cifras: CifraDelRitmo[] = [];
  const meta = tiempoEnMeta(objetivo);
  const rango = fmtTiempoFinal(r.tiempo_s);
  cifras.push({ clave: "meta", dato: r.origen === "marca" ? TEXTOS_DEL_RITMO.marca : TEXTOS_DEL_RITMO.objetivo, ...meta, pie: r.tiempo_s.rapido === r.tiempo_s.lento ? null : entre(rango.replace(/ min$/, "")) });
  if (km && km > 0) {
    const s_km = r.tramos[0]?.s_km;
    const ritmoDe = (s: number) => fmtReloj(s);
    cifras.push({ clave: "ritmo", dato: TEXTOS_DEL_RITMO.ritmo, valor: ritmoDe(objetivo / km), unidad: "/km", pie: s_km && s_km.rapido !== s_km.lento ? entre(`${ritmoDe(s_km.rapido)}–${ritmoDe(s_km.lento)}`) : null });
  }
  const pasos = plan.pasos ?? [];
  const metaPaso = pasos.find((p) => p.tipo === "meta");
  const llegada = horaMas(plan.salida?.hora ?? null, objetivo);
  if (llegada) {
    const h = metaPaso ? fmtHoraDelPaso(metaPaso) : null;
    cifras.push({ clave: "llegada", dato: TEXTOS_DEL_RITMO.llegada, valor: llegada, unidad: null, pie: h && h !== llegada ? entre(h) : null });
  }

  const b = plan.plan_b ?? null;
  const control = b?.control ?? null;
  const filas: FilaDelPaso[] = pasos.map((p) => ({
    km: p.km,
    tipo: p.tipo,
    etiqueta: etiquetaDelPaso(p),
    tiempo: fmtTiempoDelPaso(p),
    hora: fmtHoraDelPaso(p),
    control: control && b?.claves.includes("salida_rapida") && Math.abs(control.km - p.km) < 0.05 ? `Si pasas antes de ${fmtReloj(control.antes_de_s)}, vas rápido` : null,
  }));
  const enFila = filas.some((f) => f.control);

  const pautas: PautaDelRitmo[] = [];
  pautas.push({ clave: "reparto", titulo: TEXTOS_DEL_RITMO.reparto, texto: textoDelReparto(!!plan.ritmo_por_tramos?.aplica && !plan.ritmo_por_tramos.llano) });
  if (b?.claves.includes("salida_rapida"))
    pautas.push({ clave: "rapido", titulo: TEXTOS_DEL_RITMO.rapido, texto: enFila ? TEXTOS_DEL_RITMO.afloja : textoDelPlanB("salida_rapida", b) });
  if (frio && !plan.calentamiento?.condiciones.includes("CX3")) pautas.push({ clave: "frio", titulo: TEXTOS_DEL_RITMO.frio, texto: sinPrefijo(TEXTO_DEL_FRIO) });
  if (b?.claves.includes("estomago")) pautas.push({ clave: "estomago", titulo: TEXTOS_DEL_RITMO.estomago, texto: textoDelPlanB("estomago", b) });
  if (plan.calentamiento) pautas.push({ clave: "calentamiento", titulo: TEXTOS_DEL_RITMO.calentamiento, texto: sinPrefijo(textoDelCalentamiento(plan.calentamiento)) });

  const contingencias = b ? b.claves.filter((k) => (k === "calor" && calor) || k === "muro").map((k) => textoDelPlanB(k, b)) : [];
  return { cifras, pasos: filas, conHora: filas.some((f) => f.hora), pautas, contingencias };
}

/** «Frío en la salida: ropa…» → «Ropa…»; «Calentamiento: movilidad…» → «Movilidad…» (el título ya lo dice). */
function sinPrefijo(t: string): string {
  const i = t.indexOf(": ");
  if (i < 0 || i > 24) return t;
  const resto = t.slice(i + 2);
  return resto.charAt(0).toUpperCase() + resto.slice(1);
}

/** Las frases de las reglas que el bloque ya pinta (también las de versiones de antes). */
function frasesPintadas(plan: PlanDelRitmo, calor: boolean): Array<string | RegExp> {
  const f: Array<string | RegExp> = [
    // «Por tu objetivo: 2:59–3:01 (8:29–8:35 /km).»: las cifras grandes.
    /Por tu (?:objetivo|marca reciente): [^()]+\([^()]*\/km\)\./,
    textoDelReparto(true),
    textoDelReparto(false),
    "Primera mitad no más rápida que el rango; reparte parejo.",
    /Lleva tus pasos[^.]*\./,
    TEXTO_DEL_FRIO,
  ];
  // El calor sin calor (las versiones de antes lo decían siempre que el WBGT pasaba de 15 °C).
  if (!calor) f.push(/Calor previsto: [^.]*\.(?: Si aprieta, el plan B\.)?/);
  const b = plan.plan_b;
  if (b) for (const k of CLAVES_DEL_PLAN_B) f.push(textoDelPlanB(k, b));
  if (plan.calentamiento) f.push(textoDelCalentamiento(plan.calentamiento));
  return f;
}

/**
 * La prosa de «Tu plan de ritmo» sin lo que ya pinta el bloque. Lo que el bloque no pinta
 * (`lineaDelAjustePorCalor`, la maratón, la marca, la tirada larga, la bici) se queda.
 */
export function prosaDelRitmoSinLoPintado(prosa: string, plan: PlanDelRitmo, clima: Pick<ClimaDelInforme, "aire_min_c"> | null): string {
  if (!plan.ritmo.aplica || !prosa.trim()) return prosa;
  const { calor } = calorYFrio(plan, clima);
  let t = prosa;
  for (const f of frasesPintadas(plan, calor)) t = typeof f === "string" ? t.split(f).join("") : t.replace(new RegExp(f.source, "g"), "");
  return t
    .split(/\n\s*\n/)
    .map((p) => p.replace(/[ \t]{2,}/g, " ").trim())
    .filter(Boolean)
    .join("\n\n");
}
