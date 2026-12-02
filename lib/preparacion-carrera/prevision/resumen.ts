/**
 * QUÉ CAMBIA CON LA PREVISIÓN DE D-2 y qué se le pide al entrenador:
 *   · los CONSEJOS que cambian (lo que la persona hace: hidratos, bebida,
 *     sodio, ritmo, neopreno, tomas y el aviso de calor o de puestos, que
 *     entra o sale), de `cambiosEntreVersiones` y los avisos de las cifras;
 *   · el TIPO (`TipoDePrevision`): solo el tiempo (un toque), cambia algún
 *     consejo (lo ve y lo aprueba) o hay que revisarla entera;
 *   · el RESUMEN que se guarda con la foto (solo claves y números, G-01);
 *   · el RITMO que se mueve poco (la meta menos de `R10.d2_ritmo_minimo_s` en los
 *     dos extremos, decisión del dueño, 1-dic: 2 min; y, con el plan de ritmo, ningún
 *     km más de `R10.d2_ritmo_tramo_minimo_s_km`: el viento nuevo mueve el ritmo de
 *     los tramos aunque la meta sea su objetivo) se enseña pero NO cuenta como
 *     consejo que cambia: sigue siendo un toque. La MISMA tolerancia en la D-7
 *     (decisión del dueño, 2-dic): `sinElRitmoMenor`, que aplica
 *     `frenteALoEntregadoDe` (regenerar-d7.ts) para las dos y `resumenDeCambios`
 *     (motor/servidor.ts) en la revisión: con el ritmo menor, la D-7 sale sola;
 *     si no, «Aprobar y enviar»;
 *   · CUÁNDO toca mirar un expediente (`tocaMirar`: a 0–2 días, una vez al día;
 *     también con «Sin D-7»: el entrenador aprueba igual, decisión del dueño 1-dic) y si la
 *     foto nueva merece guardarse (`debeGuardarse`: la primera, siempre; tras
 *     una enviada o descartada, solo si cambia algún consejo).
 *
 * Lo material es el de la D-7 (`cambioMaterial`, motor/ciclo.ts): aquí no se
 * redefine, solo se separa lo que pide revisar entero.
 *
 * Puro. Lo usan el cron (`pasada.ts`) y sus pruebas.
 */
import type { ClimaDelInforme, CifrasDelInforme } from "../modelo";
import { AVISOS_MATERIALES, type CambioMaterial, type CambiosEntreVersiones } from "../motor/ciclo";
import { diasEntre, PARAMETROS_POR_DEFECTO, parametrosCon, type ParametrosDelEntrenador } from "../reglas";
import type { VentanaDeLaPersona } from "../ventana-del-tiempo";

import type { ConsejoQueCambia, ResumenDeLaPrevision, TipoDePrevision, UltimaPrevision } from "./modelo";
import { filasDelTiempo, tiempoDeLaVentana } from "./tiempo";

/** Hasta cuántos días antes de la carrera se mira (D-2, D-1 y el mismo día). */
export const DIAS_DE_LA_PREVISION = 2;

/** Lo material que NO es del tiempo: nadie lo ha visto, se revisa la versión entera. */
export const MOTIVOS_PARA_REVISAR: readonly CambioMaterial[] = ["prosa_nueva", "conflictos", "rechazos", "carrera_cambio"];

const CONSEJOS_DE_LAS_CIFRAS = ["hidratos_g_h", "hidratacion", "sodio", "ritmo_s", "neopreno", "tomas"] as const;

/** Los consejos que cambian de lo entregado a la previsión, en el orden de la tabla. */
export function consejosQueCambian(cambios: CambiosEntreVersiones, avisosAntes: readonly string[], avisosAhora: readonly string[]): ConsejoQueCambia[] {
  const fuera: ConsejoQueCambia[] = [];
  for (const k of CONSEJOS_DE_LAS_CIFRAS) {
    const c = cambios[k];
    if (c) fuera.push({ clave: k, antes: c.antes, ahora: c.ahora });
  }
  const materiales = AVISOS_MATERIALES as readonly string[];
  for (const a of avisosAhora) if (materiales.includes(a) && !avisosAntes.includes(a)) fuera.push({ clave: "aviso_nuevo", aviso: a });
  for (const a of avisosAntes) if (materiales.includes(a) && !avisosAhora.includes(a)) fuera.push({ clave: "aviso_fuera", aviso: a });
  return fuera;
}

/** Revisar si hay algo que no es del tiempo; si no, cambia un consejo o solo el tiempo. Lo `menor` no cuenta. */
export function tipoDeLaPrevision(motivos: readonly CambioMaterial[], consejos: readonly ConsejoQueCambia[]): TipoDePrevision {
  if (motivos.some((m) => MOTIVOS_PARA_REVISAR.includes(m))) return "revisar";
  if (consejos.some((c) => !c.menor) || motivos.length > 0) return "cambia_consejo";
  return "solo_tiempo";
}

const numero = (v: unknown, k: string): number | null => {
  const x = v && typeof v === "object" ? (v as Record<string, unknown>)[k] : null;
  return typeof x === "number" && Number.isFinite(x) ? x : null;
};

const porKm = (v: unknown): number[] | null => {
  const x = v && typeof v === "object" ? (v as Record<string, unknown>).s_km_por_km : null;
  return Array.isArray(x) && x.every((n) => typeof n === "number" && Number.isFinite(n)) ? (x as number[]) : null;
};

/**
 * ¿El ritmo se mueve POCO? La meta, menos de `minimoS` en los dos extremos y, si las dos
 * versiones traen el plan de ritmo, ningún km `minimoSKm` s/km o más. Entonces es menor
 * (no cambia el consejo). Sin los dos rangos enteros, o con un plan de ritmo que aparece
 * o desaparece, no: cuenta.
 */
export function ritmoMenor(c: Pick<ConsejoQueCambia, "antes" | "ahora">, minimoS: number, minimoSKm: number = Infinity): boolean {
  const extremos = (["rapido", "lento"] as const).map((k) => [numero(c.antes, k), numero(c.ahora, k)] as const);
  if (!extremos.every(([a, b]) => a !== null && b !== null && Math.abs(b - a) < minimoS)) return false;
  const [a, b] = [porKm(c.antes), porKm(c.ahora)];
  if (!a && !b) return true;
  if (!a || !b || a.length !== b.length) return false;
  return a.every((x, i) => Math.abs(b[i]! - x) < minimoSKm);
}

/** La tolerancia del ritmo (`R10.d2_ritmo_minimo_s` y `R10.d2_ritmo_tramo_minimo_s_km`) con los parámetros del entrenador. */
export function toleranciaDelRitmo(parametros: ParametrosDelEntrenador | null | undefined): { minimoS: number; minimoSKm: number } {
  const R = parametrosCon(parametros).R10;
  return { minimoS: R.d2_ritmo_minimo_s.valor, minimoSKm: R.d2_ritmo_tramo_minimo_s_km.valor };
}

/**
 * Lo material SIN el ritmo que se mueve poco (`ritmoMenor`): si el cambio de `ritmo_s` es
 * menor, sale de los motivos (se sigue enseñando en los cambios). UN sitio para la D-2 y
 * la D-7 (`frenteALoEntregadoDe`) y la revisión de una versión (`resumenDeCambios`).
 */
export function sinElRitmoMenor(
  cambios: Pick<CambiosEntreVersiones, "ritmo_s"> | null | undefined,
  motivos: readonly CambioMaterial[],
  t: { minimoS: number; minimoSKm: number },
): { material: boolean; motivos: CambioMaterial[]; ritmo_menor: boolean } {
  const menor = !!cambios?.ritmo_s && motivos.includes("ritmo_s") && ritmoMenor(cambios.ritmo_s, t.minimoS, t.minimoSKm);
  const fuera = menor ? motivos.filter((m) => m !== "ritmo_s") : [...motivos];
  return { material: fuera.length > 0, motivos: fuera, ritmo_menor: menor };
}

export interface PedidoDelResumen {
  dias: number;
  ventana: VentanaDeLaPersona | null;
  /** Lo entregado (lo que la persona tiene delante). */
  antes: { clima: ClimaDelInforme | null | undefined; cifras: Pick<CifrasDelInforme, "avisos"> | null };
  ahora: { clima: ClimaDelInforme | null | undefined; cifras: Pick<CifrasDelInforme, "avisos"> | null };
  cambios: CambiosEntreVersiones;
  motivos: readonly CambioMaterial[];
  /** `R10.d2_ritmo_minimo_s` (los parámetros de lo entregado, o el de por defecto). */
  ritmoMinimoS: number;
  /** `R10.d2_ritmo_tramo_minimo_s_km` (ídem): el cambio de ritmo de un km que cuenta. */
  ritmoMinimoSKm?: number;
}

export function resumenDeLaPrevision(p: PedidoDelResumen): ResumenDeLaPrevision {
  const antes = tiempoDeLaVentana(p.antes.clima, p.ventana);
  const ahora = tiempoDeLaVentana(p.ahora.clima, p.ventana);
  const consejos = consejosQueCambian(p.cambios, p.antes.cifras?.avisos ?? [], p.ahora.cifras?.avisos ?? []).map((c) =>
    c.clave === "ritmo_s" && ritmoMenor(c, p.ritmoMinimoS, p.ritmoMinimoSKm ?? PARAMETROS_POR_DEFECTO.R10.d2_ritmo_tramo_minimo_s_km.valor) ? { ...c, menor: true } : c,
  );
  // Lo menor tampoco es material (`frenteALoEntregadoDe` ya lo quitó con `sinElRitmoMenor`; aquí, por si llega sin quitar).
  const motivos = consejos.some((c) => c.clave === "ritmo_s" && c.menor) ? p.motivos.filter((m) => m !== "ritmo_s") : [...p.motivos];
  return {
    dias_antes: p.dias,
    ventana: p.ventana ? { salida: p.ventana.salida, llegada: p.ventana.llegada, oleada: p.ventana.oleada } : null,
    origen_antes: p.antes.clima?.origen ?? null,
    consultado_antes: p.antes.clima?.consultado_at ?? null,
    antes,
    ahora,
    filas: filasDelTiempo(antes, ahora),
    consejos,
    motivos,
    tipo: tipoDeLaPrevision(motivos, consejos),
  };
}

/** Lo que mira `tocaMirar` de cada expediente (`informes_carrera_para_prevision`). */
export interface FilaQueMirar {
  fecha_carrera: string | null;
  ultima: UltimaPrevision | null;
}

export type NoToca = "fuera_de_plazo" | "ya_hoy";

/**
 * ¿Se pide la previsión de este expediente hoy? A 0–2 días de la carrera,
 * también con «Sin D-7» (decisión del dueño, 1-dic: nada sale sin que el
 * entrenador la envíe); una vez al día (si hoy ya hay una foto, no otra).
 */
export function tocaMirar(f: FilaQueMirar, hoy: string): { toca: true; dias: number } | { toca: false; motivo: NoToca } {
  if (!f.fecha_carrera) return { toca: false, motivo: "fuera_de_plazo" };
  const dias = diasEntre(hoy, f.fecha_carrera);
  if (dias < 0 || dias > DIAS_DE_LA_PREVISION) return { toca: false, motivo: "fuera_de_plazo" };
  if (f.ultima && f.ultima.creada_at.slice(0, 10) === hoy) return { toca: false, motivo: "ya_hoy" };
  return { toca: true, dias };
}

/**
 * ¿Se guarda la foto nueva? La primera, siempre (aunque solo cambie el tiempo:
 * es el «enviar previsión» de un toque). Si la última está pendiente, se
 * sustituye por la de hoy (más fresca). Si ya se envió, se revisa o se
 * descartó, solo si cambia algún consejo frente a lo entregado: no se le pide
 * otra vez lo mismo al entrenador.
 */
export function debeGuardarse(ultima: UltimaPrevision | null, tipo: TipoDePrevision): boolean {
  if (!ultima || ultima.estado === "pendiente" || ultima.estado === "caducada" || ultima.estado === "sustituida") return true;
  return tipo !== "solo_tiempo";
}
