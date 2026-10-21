/**
 * casillas.ts — De lo que el entrenador escribe en la casilla de un deporte
 * (nada, una fase, una zona de foco, «sin carga», una nota) a lo que el
 * cálculo usa: el estado de la casilla y la fase con la que se calcula.
 *
 * Lo llaman `carga-prevista.ts` (volumen y TSS) y `mapa-temporada.ts` (lo que
 * se devuelve para pintar). Puro. Las reglas de los tres estados están en
 * `TiposDeBloque` (tipos.ts); los valores supuestos, en `parametros.ts`.
 */

import type { ParametrosMapaTemporada } from "./parametros";
import { sesionesDelDeporte, tiposConMiniSemana } from "./mini-semana-del-mapa";
import { zonaDeFoco, zonasDeFoco } from "./zonas-de-foco";
import type {
  BloqueMapa,
  CasillaDeFuerzaEnMapa,
  CasillaDeResistencia,
  CasillaEnMapa,
  DeporteDeResistencia,
} from "./tipos";

function texto(v: string | null | undefined): string | null {
  return typeof v === "string" ? v : null;
}

/**
 * La casilla de resistencia de `deporte` en `bloque`, resuelta:
 * `null` → no entra; ausente o sin fase/zona/carga → en blanco; si no, definida.
 * Sin fase (en blanco o definida a medias) se calcula con `fase_si_en_blanco`.
 */
export function resolverCasilla(
  bloque: BloqueMapa | null | undefined,
  deporte: DeporteDeResistencia,
  params: ParametrosMapaTemporada,
): CasillaEnMapa {
  // En un bloque con mini semana propia, la zona de foco y «sin carga» de los
  // deportes que tienen sesiones en ella son lo DERIVADO (§4.7); la fase, no.
  const tipos = bloque?.tipos && bloque.mini_semana ? tiposConMiniSemana(bloque.tipos, bloque.mini_semana) : bloque?.tipos;
  const crudo: CasillaDeResistencia | null | undefined = tipos?.[deporte];
  const derivadas = bloque?.mini_semana ? sesionesDelDeporte(bloque.mini_semana, deporte) : [];
  if (crudo === null) {
    return { estado: "no_entra", fase: null, fase_supuesta: false, zona_foco: null, carga: null, nota: null };
  }
  const fase = crudo?.fase ?? null;
  const zona_foco = zonaDeFoco(crudo?.zona_foco);
  const carga = crudo?.carga ?? null;
  const definida = fase != null || zona_foco != null || carga != null;
  return {
    estado: definida ? "definida" : "en_blanco",
    fase: fase ?? params.fase_si_en_blanco,
    fase_supuesta: fase == null,
    zona_foco,
    carga,
    nota: texto(crudo?.nota),
    ...(derivadas.length > 0 ? { mini_semana: derivadas } : {}),
  };
}

/** La casilla del gimnasio, resuelta. En blanco no se supone fase: no suma TSS. */
export function resolverCasillaDeFuerza(bloque: BloqueMapa): CasillaDeFuerzaEnMapa {
  const crudo = bloque.tipos?.gimnasio;
  if (crudo === null) return { estado: "no_entra", fase: null, nota: null };
  const fase = crudo?.fase ?? null;
  return { estado: fase != null ? "definida" : "en_blanco", fase, nota: texto(crudo?.nota) };
}

/**
 * La mezcla de zonas (% de tiempo) que impone la propia casilla, o `null` si
 * no impone ninguna y manda la de la metodología:
 *   · `sin_carga` → todo en `zona_rodaje` («solo rodajes»). Gana a la zona de
 *     foco si están las dos: es la orden más restrictiva, y se avisa
 *     (`zona_foco_sin_carga`);
 *   · `zona_foco` → `pct_zona_foco` en la zona y el resto en `zona_rodaje`.
 *     Con VARIAS zonas («Z5 + Z7») ese `pct_zona_foco` se reparte a partes
 *     iguales entre ellas (20 % → 10 % en Z5 y 10 % en Z7): elegir más zonas
 *     no hace el bloque más duro, cambia dónde va la parte de calidad.
 *     `[SUPOSICIÓN]` — si quiere otro reparto, lo dirá.
 * Se convierte en TSS con `computeZoneWeightedTss` e `ifDeLaZona` (lib/zones.ts).
 */
export function mezclaDeCasilla(
  casilla: CasillaEnMapa,
  params: ParametrosMapaTemporada,
): Array<{ zone_code: string; target_pct: number }> | null {
  if (casilla.carga === "sin_carga") return [{ zone_code: params.zona_rodaje, target_pct: 100 }];
  const zonas = zonasDeFoco(casilla.zona_foco);
  if (zonas.length > 0) {
    const p = Math.min(100, Math.max(0, params.pct_zona_foco));
    return [
      { zone_code: params.zona_rodaje, target_pct: 100 - p },
      ...zonas.map((z) => ({ zone_code: z, target_pct: p / zonas.length })),
    ];
  }
  return null;
}
