/**
 * escalera-del-bloque.ts — LA ESCALERA que se pide en la semana 1 de un bloque:
 * cuántos peldaños hacen falta, en qué orden se guardan y si la que propone la
 * IA tiene sentido. Puro. Propuesta §4.3.
 *
 * «Duplicar y progresar» (`progresion-por-orden.ts`) avanza +1 en SU orden por
 * cada semana de carga desde la base y, en la descarga, baja uno desde la base
 * original (`pasosRelativosDesdeLaBase`, `duplicate-week.ts`). Así que un
 * bloque de N semanas con su patrón necesita: la base, una por cada semana de
 * carga siguiente y UNA de descarga (todas las descargas del bloque bajan al
 * mismo sitio). 3+1 en 4 semanas = 4; en 8 = 7; tope 10 (los diez del nivel).
 *
 * Se guardan CONTIGUOS y en su orden: descarga, base, +1, +2… — así la
 * descarga queda justo debajo de la base y la carga por delante.
 *
 * Cada paso pasa la verificación de la principal (`verificar.ts`) y además:
 * el volumen en zona no baja al subir y sube como mucho un +15 % por paso
 * (`SUBIDA_MAXIMA_POR_PASO`: la literatura solo da señal a +10 % por sesión;
 * parámetro), alguno sube, y la descarga queda por debajo de la base. Las
 * mesetas valen (él: 37 % de sus pasos). La etiqueta de cada paso
 * (`explicarTransicion`) informa, no rechaza.
 */

import { cicloDelPatron, type PatronDeDescarga } from "@/lib/periodization/mapa-temporada/descargas";
import { explicarTransicion } from "@/lib/library/derivar/oraculo";
import type { DisciplineCode } from "@/lib/workouts/parser";
import { TOPE_ESPINA } from "@/lib/library/tope-espina";
import { medirPrincipal } from "./verificar";

/** ⚠️ PARÁMETRO — subida máxima del volumen en zona entre dos pasos de carga. */
export const SUBIDA_MAXIMA_POR_PASO = 0.15;

export interface SemanaDelBloque {
  semana: number;
  descarga: boolean;
}

/**
 * Las semanas de un bloque con su patrón. Sin patrón (o «sin»), todas de carga.
 * `cicloDelPatron` dice cuántas de carga van antes de cada descarga.
 */
export function semanasDelBloque(semanas: number, patron: PatronDeDescarga | null | undefined): SemanaDelBloque[] {
  const n = Math.max(1, Math.min(52, Math.floor(semanas)));
  const { cicloSemanasDeCarga, sinDescarga } = cicloDelPatron(patron ?? "sin", null);
  return Array.from({ length: n }, (_, i) => {
    const semana = i + 1;
    const descarga = !sinDescarga && cicloSemanasDeCarga != null && semana % (cicloSemanasDeCarga + 1) === 0;
    return { semana, descarga };
  });
}

export interface PeldanosDelBloque {
  /** Semanas de carga (la base incluida). */
  cargas: number;
  descarga: boolean;
  /** Peldaños a escribir (tope `TOPE_ESPINA`). */
  total: number;
  /** Cuántos pasos de carga DESPUÉS de la base. */
  siguientes: number;
}

export function peldanosDelBloque(semanas: readonly SemanaDelBloque[]): PeldanosDelBloque {
  const cargas = semanas.filter((s) => !s.descarga).length;
  const descarga = semanas.some((s) => s.descarga);
  const total = Math.min(TOPE_ESPINA, cargas + (descarga ? 1 : 0));
  const siguientes = Math.max(0, total - 1 - (descarga ? 1 : 0));
  return { cargas, descarga, total, siguientes };
}

export interface PasoDeEscalera {
  papel: "descarga" | "base" | "carga";
  texto: string;
  /** Volumen en zona, en su unidad. */
  volumen: number | null;
  /** «+1 rep», «meseta», «forma nueva»… respecto del paso anterior. */
  etiqueta: string | null;
}

export interface EscaleraPropuesta {
  base: string;
  siguientes: readonly string[];
  descarga: string | null;
}

export interface EscaleraVerificada {
  ok: boolean;
  violaciones: string[];
  /** En el orden en que se guardan: descarga, base, +1, +2… */
  orden: PasoDeEscalera[];
}

const ETIQUETA_OPERADOR: Record<string, string> = {
  ponerRep: "+1 rep",
  quitarRep: "−1 rep",
  ponerVuelta: "+1 vuelta",
  quitarVuelta: "−1 vuelta",
  subirDosis: "pieza más larga",
  bajarDosis: "pieza más corta",
  subirTodas: "piezas más largas",
  bajarTodas: "piezas más cortas",
  menosRecup: "menos recuperación",
  masRecup: "más recuperación",
  trocear: "troceado",
  concentrar: "concentrado",
  cerrarSalida: "salida más corta",
  abrirSalida: "salida más larga",
  quitarUltimaSerie: "−1 serie",
};

function etiquetaDe(desde: string, hacia: string, disciplina: DisciplineCode, zona: string): string {
  const e = explicarTransicion(desde, hacia, disciplina, zona);
  if (e.tipo === "igual") return "meseta";
  if (e.tipo === "operador") return ETIQUETA_OPERADOR[e.operador] ?? e.operador;
  if (e.tipo === "varios") return "varios cambios";
  if (e.tipo === "forma") return "forma nueva";
  return "—";
}

/**
 * Verifica la escalera (la forma, no cada principal: eso lo hace
 * `verificarPrincipal` paso a paso) y la pone en su orden de guardado.
 * `pide` es lo que necesita el bloque (`peldanosDelBloque`).
 */
export function verificarEscalera(
  e: EscaleraPropuesta,
  pide: PeldanosDelBloque,
  disciplina: DisciplineCode,
  zona: string,
): EscaleraVerificada {
  const violaciones: string[] = [];
  const vol = (t: string) => medirPrincipal(t, disciplina, zona).volumen;

  const cargas = [e.base, ...e.siguientes].map((t) => t.trim()).filter(Boolean);
  if (cargas.length !== pide.siguientes + 1) {
    violaciones.push(`la escalera trae ${cargas.length} pasos de carga y el bloque pide ${pide.siguientes + 1}`);
  }
  if (pide.descarga && !e.descarga?.trim()) violaciones.push("falta la descarga");

  const volumenes = cargas.map(vol);
  for (let i = 1; i < cargas.length; i++) {
    const a = volumenes[i - 1];
    const b = volumenes[i];
    if (a == null || b == null) continue;
    if (b < a) violaciones.push(`el paso ${i + 1} baja el volumen en zona (${a} → ${b})`);
    else if (a > 0 && (b - a) / a > SUBIDA_MAXIMA_POR_PASO + 1e-9) {
      violaciones.push(`el paso ${i + 1} sube un ${Math.round(((b - a) / a) * 100)} % (tope ${Math.round(SUBIDA_MAXIMA_POR_PASO * 100)} %)`);
    }
  }
  const conVolumen = volumenes.filter((v): v is number => v != null);
  if (cargas.length > 1 && conVolumen.length === cargas.length && Math.max(...conVolumen) <= conVolumen[0]!) {
    violaciones.push("ningún paso sube: es una meseta entera");
  }
  const vd = e.descarga ? vol(e.descarga) : null;
  if (pide.descarga && vd != null && volumenes[0] != null && !(vd < volumenes[0]!)) {
    violaciones.push(`la descarga no queda por debajo de la base (${vd} ≥ ${volumenes[0]})`);
  }

  const orden: PasoDeEscalera[] = [];
  if (pide.descarga && e.descarga?.trim()) {
    orden.push({ papel: "descarga", texto: e.descarga.trim(), volumen: vd, etiqueta: null });
  }
  cargas.forEach((t, i) => {
    orden.push({
      papel: i === 0 ? "base" : "carga",
      texto: t,
      volumen: volumenes[i] ?? null,
      etiqueta: i === 0 ? null : etiquetaDe(cargas[i - 1]!, t, disciplina, zona),
    });
  });
  return { ok: violaciones.length === 0, violaciones, orden };
}
