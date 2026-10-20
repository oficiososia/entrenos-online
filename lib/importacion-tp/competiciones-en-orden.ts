/**
 * GUARDAR LAS COMPETICIONES EN ORDEN — atleta por atleta, una llamada por
 * atleta a `guardarCompeticionesAction` (inyectada: aquí no se importa ningún
 * módulo de servidor), DESPUÉS de sus sesiones y su potencia. Si una falla,
 * PARA y dice con quién; «Reintentar» vuelve a mandar todas (no duplica: el
 * servidor casa por fecha con las carreras que el atleta ya tiene, también
 * las que guardó la primera vez).
 *
 * Lo llama la pantalla de importación (`importar-tp.tsx`). Puro salvo por la
 * función que se le pasa.
 */

import type { CompeticionAGuardar, ResultadoGuardarCompeticiones } from "./competiciones-core";

export interface TrabajoDeCompeticiones {
  atletaId: string;
  nombre: string;
  competiciones: CompeticionAGuardar[];
}

export interface CompeticionesDeAtletaGuardadas {
  atletaId: string;
  nombre: string;
  guardadas: number;
  yaEstaban: number;
}

export interface ParadaDeCompeticiones {
  nombre: string;
  error: string;
  /** «Se paró con Ana Muestra: …» */
  mensaje: string;
}

export type GuardarCompeticiones = (
  importacionId: string,
  atletaId: string,
  competiciones: CompeticionAGuardar[],
) => Promise<ResultadoGuardarCompeticiones>;

export async function guardarCompeticionesEnOrden(
  importacionId: string,
  trabajos: readonly TrabajoDeCompeticiones[],
  guardar: GuardarCompeticiones,
): Promise<{ porAtleta: CompeticionesDeAtletaGuardadas[]; parada: ParadaDeCompeticiones | null }> {
  const porAtleta: CompeticionesDeAtletaGuardadas[] = [];
  for (const t of trabajos) {
    if (t.competiciones.length === 0) continue;
    let r: ResultadoGuardarCompeticiones;
    try {
      r = await guardar(importacionId, t.atletaId, t.competiciones);
    } catch (err) {
      r = {
        ok: false,
        error: `No he podido contactar con el servidor (${err instanceof Error ? err.message : String(err)}). Al reintentar, las que ya estén guardadas cuentan como «ya estaba».`,
        guardadas: 0,
        yaEstaban: 0,
      };
    }
    porAtleta.push({ atletaId: t.atletaId, nombre: t.nombre, guardadas: r.guardadas, yaEstaban: r.yaEstaban });
    if (!r.ok) {
      return { porAtleta, parada: { nombre: t.nombre, error: r.error, mensaje: `Se paró con ${t.nombre}: ${r.error}` } };
    }
  }
  return { porAtleta, parada: null };
}
