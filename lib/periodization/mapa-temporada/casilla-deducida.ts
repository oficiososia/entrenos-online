/**
 * casilla-deducida.ts — DEL CALENDARIO AL MAPA: lo que una casilla del mapa
 * (deporte × bloque) dice según lo PUESTO en ese bloque (decisión del
 * entrenador, 18-oct-2026: «conectar los dos sistemas», que nunca escriba lo
 * mismo dos veces). Puro.
 *
 *   · Casilla EN BLANCO (no la rellenó él) con sesiones de calidad puestas de
 *     ese deporte en el bloque → la zona de calidad DOMINANTE de lo puesto,
 *     «deducida» («Z5 · puesto»). Solo se enseña: no se guarda como suya, y
 *     tocarla abre el editor de siempre con esa zona propuesta.
 *   · Casilla SUYA cuyo foco no aparece en ninguna sesión de calidad puesta
 *     del bloque (o «sin carga» con calidad puesta) → «no cuadra»: la celda
 *     lleva un punto, sin texto.
 *
 * LA MEDIDA es la de lo puesto que ya llega al mapa para la carga
 * (`CargaColocada.porZona`, carga-del-plan.ts): los segundos por zona de la
 * cuenta única (`segundosPorZona`, totales-por-disciplina.ts) y, si en ese
 * deporte y bloque nada de calidad trae duración (la natación en metros), su
 * peso en sesiones. Ninguna otra cuenta.
 *
 *   · Calidad = zona ≥ `zonaMinimaDeCalidad` (Z3).
 *   · Dominante = la que más suma; si la segunda suma al menos `mezcla` de la
 *     primera (empate o mezcla), las dos.
 *
 * Lo llaman la tabla del mapa (`components/periodization/mapa-temporada/tabla-del-mapa.tsx`,
 * con lo puesto del dueño: `DatosDelMapa.loPuestoDelPlan`, fuente.ts) y el
 * sugeridor del «＋» (`ZONA_MINIMA_DE_CALIDAD`, sugeridor-de-huecos.ts).
 */

import { VALID_ZONE_CODES, type ZoneCode } from "@/lib/library/types";
import type { LoPuestoPorZona } from "@/lib/periodization/carga-del-plan";
import { shiftIso } from "@/lib/periodization/utils";
import { zoneNumber } from "@/lib/zones";
import {
  DEPORTES_DE_RESISTENCIA_DEL_MAPA,
  estadoDeCasilla,
  finDeBloque,
  inicioDeBloque,
  type BorradorDelMapa,
} from "./borrador";
import type { CasillaDeResistencia, DeporteDeResistencia, TiposDeBloque } from "./tipos";
import { zonasDeFoco } from "./zonas-de-foco";

/** La zona más baja que cuenta como CALIDAD (Z3 o superior). */
export const ZONA_MINIMA_DE_CALIDAD = 3;

export interface ParametrosCasillaDeducida {
  zonaMinimaDeCalidad: number;
  /** La segunda zona entra si suma al menos esta fracción de la primera. */
  mezcla: number;
}

export const PARAMETROS_CASILLA_DEDUCIDA: ParametrosCasillaDeducida = {
  zonaMinimaDeCalidad: ZONA_MINIMA_DE_CALIDAD,
  mezcla: 0.8,
};

/** Lo puesto en una zona de calidad del bloque. */
export interface CalidadPuesta {
  zona: ZoneCode;
  segundos: number;
  sesiones: number;
}

/** Lo que el mapa enseña de una casilla además de lo suyo. */
export type LecturaDeCasilla =
  | { tipo: "deducida"; zonas: ZoneCode[] }
  | { tipo: "no_cuadra" };

function esZona(z: string): z is ZoneCode {
  return (VALID_ZONE_CODES as readonly string[]).includes(z);
}

function esCalidad(z: string, p: ParametrosCasillaDeducida): boolean {
  return (zoneNumber(z) ?? 0) >= p.zonaMinimaDeCalidad;
}

/** Lo puesto de calidad de `deporte` entre `desde` y `hasta` (incluidos), de más a menos segundos. */
export function calidadPuesta(
  porZona: LoPuestoPorZona | null | undefined,
  deporte: DeporteDeResistencia,
  desde: string,
  hasta: string,
  p: ParametrosCasillaDeducida = PARAMETROS_CASILLA_DEDUCIDA,
): CalidadPuesta[] {
  if (!porZona || !(desde <= hasta)) return [];
  const suma = new Map<ZoneCode, CalidadPuesta>();
  for (let dia = desde; dia <= hasta; dia = shiftIso(dia, 1)) {
    const zonas = porZona[dia]?.[deporte];
    if (!zonas) continue;
    for (const [zona, v] of Object.entries(zonas)) {
      if (!esZona(zona) || !esCalidad(zona, p) || !(v.sesiones > 0)) continue;
      const x = suma.get(zona) ?? { zona, segundos: 0, sesiones: 0 };
      x.segundos += v.segundos;
      x.sesiones += v.sesiones;
      suma.set(zona, x);
    }
  }
  return [...suma.values()].sort((a, b) => b.segundos - a.segundos || b.sesiones - a.sesiones || a.zona.localeCompare(b.zona));
}

/**
 * La zona (o las dos) de calidad dominante: por segundos si alguna los trae;
 * si no, por sesiones. Ordenadas de Z1 a Z8. Vacío sin calidad.
 */
export function zonasDominantes(
  calidad: readonly CalidadPuesta[],
  p: ParametrosCasillaDeducida = PARAMETROS_CASILLA_DEDUCIDA,
): ZoneCode[] {
  if (calidad.length === 0) return [];
  const porTiempo = calidad.some((c) => c.segundos > 0);
  const medida = (c: CalidadPuesta) => (porTiempo ? c.segundos : c.sesiones);
  const orden = [...calidad].sort((a, b) => medida(b) - medida(a) || a.zona.localeCompare(b.zona));
  const primera = orden[0]!;
  const segunda = orden[1];
  const zonas = [primera.zona];
  if (segunda && medida(segunda) > 0 && medida(segunda) >= medida(primera) * p.mezcla) zonas.push(segunda.zona);
  return VALID_ZONE_CODES.filter((z) => zonas.includes(z));
}

/**
 * Lo que dice la casilla de un deporte según lo puesto en su bloque. `null` =
 * nada que enseñar (no entra, sin calidad puesta, o lo suyo cuadra).
 */
export function leerCasillaConLoPuesto(
  tipos: TiposDeBloque,
  deporte: DeporteDeResistencia,
  calidad: readonly CalidadPuesta[],
  p: ParametrosCasillaDeducida = PARAMETROS_CASILLA_DEDUCIDA,
): LecturaDeCasilla | null {
  const estado = estadoDeCasilla(tipos, deporte);
  if (estado === "no_entra" || calidad.length === 0) return null;
  if (estado === "en_blanco") {
    const zonas = zonasDominantes(calidad, p);
    return zonas.length > 0 ? { tipo: "deducida", zonas } : null;
  }
  const c = tipos[deporte] as CasillaDeResistencia;
  if (c.carga === "sin_carga") return { tipo: "no_cuadra" };
  const foco = zonasDeFoco(c.zona_foco).filter((z) => esCalidad(z, p));
  if (foco.length === 0) return null;
  return calidad.some((q) => foco.includes(q.zona)) ? null : { tipo: "no_cuadra" };
}

/** Clave de una lectura: bloque (índice en el borrador) y deporte. */
export function claveDeLectura(bloque: number, deporte: string): string {
  return `${bloque}|${deporte}`;
}

/** Las lecturas de todas las casillas de resistencia del borrador (solo las que dicen algo). */
export function lecturasDelBorrador(
  borrador: BorradorDelMapa,
  porZona: LoPuestoPorZona | null | undefined,
  p: ParametrosCasillaDeducida = PARAMETROS_CASILLA_DEDUCIDA,
): Map<string, LecturaDeCasilla> {
  const out = new Map<string, LecturaDeCasilla>();
  if (!porZona) return out;
  borrador.bloques.forEach((b, i) => {
    const desde = inicioDeBloque(borrador, i);
    const hasta = finDeBloque(borrador, i);
    for (const d of DEPORTES_DE_RESISTENCIA_DEL_MAPA) {
      const l = leerCasillaConLoPuesto(b.tipos, d, calidadPuesta(porZona, d, desde, hasta, p), p);
      if (l) out.set(claveDeLectura(i, d), l);
    }
  });
  return out;
}

/** «Z5 · puesto» / «Z4 + Z5 · puesto»: el texto de una casilla deducida. */
export function textoDeCasillaDeducida(zonas: readonly ZoneCode[]): string {
  return `${zonas.join(" + ")} · puesto`;
}
