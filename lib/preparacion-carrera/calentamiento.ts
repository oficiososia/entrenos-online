/**
 * ORIGINAL; `entrenos-atleta/lib/preparacion-carrera/calentamiento.ts` es su ESPEJO
 * idéntico (`npm run espejo:check` del atleta; lo arrastra `plan.ts`). Un cambio
 * en un lado se lleva al otro en el mismo paso.
 *
 * EL CALENTAMIENTO DE LA CARRERA (regla «CA»; juicio de calidad 29-nov: el informe
 * no traía calentamiento): la fila de docs/metodologias/calentamiento-precarrera.md
 * §7 que toca por DISTANCIA y OBJETIVO, con las condiciones encima, en el orden del
 * brief (§7.3: prueba → calor o frío → espera):
 *   · carrera a pie: CA1 (5K), CA2 (10K), CA3 (media), CA4 (maratón) y CA5 (a
 *     terminar o la primera vez, cualquier distancia);
 *   · triatlón: CT1 (sprint y olímpico a rendimiento) y CT4 (70.3 e Ironman, o a
 *     terminar); CT3 si el agua está fría;
 *   · CX1 con calor (la banda ALTA de bebida: los minutos suaves, por
 *     `CA.calor_factor`); CX3 con frío y espera larga; CX4 con espera larga templada.
 *     «Espera larga» = la salida va por oleadas (el cajón se llena antes de salir).
 * Los números son parámetros de `CA` (reglas.ts), del entrenador. Lo que el brief
 * prohíbe (§7.3): que el calentamiento «previene lesiones», estiramientos
 * estáticos obligatorios o consejo médico; aquí no se dice nada de eso.
 *
 * Puro. Lo llama `plan.ts` (`plan.calentamiento`); `dia-d.ts` pone su fila en el
 * reloj de la salida y `textoDelCalentamiento` es la frase (un sitio) que usan la
 * redacción y los pintores.
 */

import { fmtEntre } from "./rango";
import { distanciaDelMotor, ES_TRIATLON, traza, type CodigoDeCalentamiento, type EntradaDeLasReglas, type Parametro, type Parametros, type Rango, type RitmoDeCarrera, type Traza } from "./reglas";

export const CONDICIONES_DE_CALENTAMIENTO = ["CX1", "CX3", "CX4", "CT3"] as const;
export type CondicionDeCalentamiento = (typeof CONDICIONES_DE_CALENTAMIENTO)[number];

export interface Calentamiento extends Traza {
  codigo: CodigoDeCalentamiento;
  condiciones: CondicionDeCalentamiento[];
  /** Minutos de trote (o nado) suave, ya con el calor encima. */
  suave_min: Rango;
  /** Esfuerzos cortos (min 0 = opcionales; max 0 = ninguno) y su duración. */
  esfuerzos: Rango;
  esfuerzo_s: Rango;
  /** Cuántos minutos antes de la salida acabar. */
  fin_min: Rango;
  /** Con espera larga: reactivar tantos minutos en los 5–10 previos. */
  reactivar_min: Rango | null;
}

export interface CondicionesDelDia {
  /** La banda ALTA de bebida (H1): calor. */
  calor: boolean;
  /** La salida va por oleadas: el cajón se espera. */
  espera_larga: boolean;
}

export function calentamientoDelPlan(e: EntradaDeLasReglas, P: Parametros, o: CondicionesDelDia): Calentamiento | null {
  const C = P.CA;
  const d = distanciaDelMotor(e.distancia);
  const tri = d ? ES_TRIATLON[d] : e.deporte === "triathlon";
  const r = e.respuestas;
  const aTerminar = r.objetivo === "terminar" || r.experiencia === "primera_vez";
  let codigo: CodigoDeCalentamiento | null;
  if (tri) codigo = (d === "sprint" || d === "olympic") && !aTerminar ? "CT1" : "CT4";
  else if (aTerminar) codigo = "CA5";
  else codigo = d === "5k" ? "CA1" : d === "10k" ? "CA2" : d === "half_marathon" ? "CA3" : d === "marathon" ? "CA4" : null;
  if (!codigo) return null;

  const fila = C.filas.valor[codigo];
  const condiciones: CondicionDeCalentamiento[] = [];
  const usados: Array<Parametro<unknown>> = [C.filas];
  let suave = { ...fila.suave_min };
  if (o.calor) {
    condiciones.push("CX1");
    usados.push(C.calor_factor);
    suave = { min: Math.max(1, Math.round(suave.min * C.calor_factor.valor)), max: Math.max(1, Math.round(suave.max * C.calor_factor.valor)) };
  }
  const frio = e.clima?.aire_min_c != null && e.clima.aire_min_c <= C.frio_aire_c.valor;
  if (o.espera_larga) {
    condiciones.push(frio && !o.calor ? "CX3" : "CX4");
    usados.push(C.reactivar_min, ...(frio ? [C.frio_aire_c] : []));
  }
  if (tri && e.clima?.agua_c != null && e.clima.agua_c <= C.agua_fria_c.valor) {
    condiciones.push("CT3");
    usados.push(C.agua_fria_c);
  }
  return {
    codigo,
    condiciones,
    suave_min: suave,
    esfuerzos: fila.esfuerzos,
    esfuerzo_s: fila.esfuerzo_s,
    fin_min: fila.fin_min,
    reactivar_min: o.espera_larga ? C.reactivar_min.valor : null,
    ...traza("CA", ...usados),
  };
}

/**
 * EL RITMO DEL TROTE SUAVE del calentamiento («mi hotel»: el trayecto a la salida
 * trotando cuenta como calentamiento). Sale de su ritmo de carrera (R7) llevado a
 * su MARATÓN equivalente con Riegel (`R7.k_riegel`: un 5K y un maratón del mismo
 * corredor dan el mismo trote) y `CA.trote_pct` más lento. Redondeado a 5 s.
 * `null` sin ritmo (sin marca ni objetivo, o triatlón).
 */
export function troteDelCalentamiento(ritmo: Pick<RitmoDeCarrera, "aplica" | "tiempo_s" | "tramos">, P: Parametros): ({ s_km: { rapido: number; lento: number } } & Traza) | null {
  const km = ritmo.tramos.length > 0 ? ritmo.tramos[ritmo.tramos.length - 1]!.hasta_km : null;
  if (!ritmo.aplica || !ritmo.tiempo_s || !km || km <= 0) return null;
  const aMaraton = Math.pow(42.195 / km, P.R7.k_riegel.valor - 1);
  const pct = P.CA.trote_pct.valor;
  const cinco = (x: number) => Math.round(x / 5) * 5;
  const rapido = cinco((ritmo.tiempo_s.rapido / km) * aMaraton * (1 + pct.min / 100));
  const lento = Math.max(rapido, cinco((ritmo.tiempo_s.lento / km) * aMaraton * (1 + pct.max / 100)));
  return { s_km: { rapido, lento }, ...traza("CA", P.CA.trote_pct, P.R7.k_riegel) };
}

const r = (x: Rango, u: string) => fmtEntre(String(x.min), String(x.max), u);

/** La frase del calentamiento (un sitio; tuteando, sin explicar de más). */
export function textoDelCalentamiento(c: Calentamiento): string {
  const partes: string[] = [];
  const tri = c.codigo === "CT1" || c.codigo === "CT4";
  if (tri) {
    partes.push(`${r(c.suave_min, "min")} de nado suave si dejan entrar al agua; si no, 5 min en seco (brazos y trote suave)`);
    if (c.esfuerzos.max > 0) partes.push(`con ${r(c.esfuerzos, "tramos rápidos")} de ${r(c.esfuerzo_s, "s")}`);
    else partes.push("sin esfuerzos rápidos");
  } else {
    const muySuave = c.codigo === "CA3" || c.codigo === "CA4" || c.codigo === "CA5";
    partes.push(`movilidad y ${r(c.suave_min, "min")} ${muySuave ? "caminando o trotando muy suave" : "de trote suave"}`);
    if (c.esfuerzos.max > 0) {
      const n = c.esfuerzos.min === 0 ? `si quieres, ${fmtEntre("1", String(c.esfuerzos.max))}` : fmtEntre(String(c.esfuerzos.min), String(c.esfuerzos.max));
      const a = c.codigo === "CA1" ? "a tu ritmo de carrera o algo más rápido" : "a tu ritmo de carrera";
      partes.push(`${n} ${c.codigo === "CA1" || c.codigo === "CA2" ? "esfuerzos" : "aceleraciones"} de ${r(c.esfuerzo_s, "s")} ${a}`);
    } else partes.push("sin esfuerzos");
  }
  const frases = [`Calentamiento: ${partes.join("; ")}. Termina ${r(c.fin_min, "min")} antes de tu salida.`];
  if (c.codigo === "CA4") frases.push("Los primeros 2–3 km, en el extremo lento de tu ritmo, hacen el resto.");
  if (c.condiciones.includes("CX1")) frases.push("Con calor, menos y a la sombra.");
  if (c.condiciones.includes("CX3") && c.reactivar_min) frases.push(`Con frío y espera larga, ropa de abrigo que puedas tirar hasta la salida, y reactiva ${r(c.reactivar_min, "min")} en los 5–10 previos.`);
  if (c.condiciones.includes("CX4") && c.reactivar_min) frases.push(`Si la espera en el cajón es larga, reactiva ${r(c.reactivar_min, "min")} en los 5–10 previos.`);
  if (c.condiciones.includes("CT3")) frases.push("Agua fría: si te dejan, entra 2–5 min antes y nada suave; no calientes mucho en el agua para luego esperar mojado.");
  return frases.join(" ");
}
