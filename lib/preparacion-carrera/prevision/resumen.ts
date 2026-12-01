/**
 * QUÉ CAMBIA CON LA PREVISIÓN DE D-2 y qué se le pide al entrenador:
 *   · los CONSEJOS que cambian (lo que la persona hace: hidratos, bebida,
 *     sodio, ritmo, neopreno, tomas y el aviso de calor o de puestos, que
 *     entra o sale), de `cambiosEntreVersiones` y los avisos de las cifras;
 *   · el TIPO (`TipoDePrevision`): solo el tiempo (un toque), cambia algún
 *     consejo (lo ve y lo aprueba) o hay que revisarla entera;
 *   · el RESUMEN que se guarda con la foto (solo claves y números, G-01);
 *   · el TIEMPO PREVISTO que se mueve menos de `R10.d2_ritmo_minimo_s` en los
 *     dos extremos (decisión del dueño, 1-dic: 2 min) se enseña pero NO cuenta
 *     como consejo que cambia: sigue siendo un toque. Solo en la D-2; la D-7
 *     sigue con `cambioMaterial` tal cual;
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
import { diasEntre } from "../reglas";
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

/**
 * ¿El tiempo previsto se mueve MENOS de `minimoS` en los dos extremos? Entonces
 * es menor (no cambia el consejo). Sin los dos rangos enteros, no: cuenta.
 */
export function ritmoMenor(c: Pick<ConsejoQueCambia, "antes" | "ahora">, minimoS: number): boolean {
  const extremos = (["rapido", "lento"] as const).map((k) => [numero(c.antes, k), numero(c.ahora, k)] as const);
  return extremos.every(([a, b]) => a !== null && b !== null && Math.abs(b - a) < minimoS);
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
}

export function resumenDeLaPrevision(p: PedidoDelResumen): ResumenDeLaPrevision {
  const antes = tiempoDeLaVentana(p.antes.clima, p.ventana);
  const ahora = tiempoDeLaVentana(p.ahora.clima, p.ventana);
  const consejos = consejosQueCambian(p.cambios, p.antes.cifras?.avisos ?? [], p.ahora.cifras?.avisos ?? []).map((c) =>
    c.clave === "ritmo_s" && ritmoMenor(c, p.ritmoMinimoS) ? { ...c, menor: true } : c,
  );
  // Lo menor tampoco es material AQUÍ (la D-7 no pasa por este resumen).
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
