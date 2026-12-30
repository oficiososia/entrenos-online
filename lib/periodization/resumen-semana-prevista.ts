/**
 * resumen-semana-prevista.ts — LO QUE UNA SEMANA PREVISTA **SÍ TIENE**.
 *
 * EL RIESGO QUE ESTE MÓDULO EXISTE PARA EVITAR: con el horizonte encendido, una
 * semana `sembrada` no tiene ni un entreno escrito, así que la pestaña
 * Calendario le enseñaría al coach siete casillas vacías — y siete casillas
 * vacías se leen como «el plan está roto», no como «todavía no toca». Pero la
 * semana NO está vacía: tiene volumen por disciplina, reparto de zonas y tipo
 * de microciclo, todo decidido y todo ya pintado en la Foto. Aquí vive la FORMA
 * de ese contenido (`ResumenSemanaPrevista`), que pintan `estado-semana.tsx` y
 * `microcycle-grid.tsx`, y el formato de sus horas. Quien lo sacaba de la Foto
 * se retiró el 30-dic-2026 porque ninguna pantalla lo llamaba.
 */

export interface VolumenPrevistoDeDisciplina {
  code: string;
  /** Nombre de la disciplina tal cual lo tiene el catálogo. */
  label: string;
  /** Segundos planeados esa semana en esa disciplina (> 0 siempre). */
  segundos: number;
  /** Nº de sesiones planeadas, si se sabe. */
  sesiones: number | null;
}

export interface ZonaPrevista {
  code: string;
  /** % del tiempo de la semana en esa zona. */
  pct: number;
}

export interface ResumenSemanaPrevista {
  microcycleId: string;
  weekStart: string;
  tipo: string | null;
  tipoDerivado: boolean;
  /** Suma de `volumen[].segundos`. */
  segundosTotales: number;
  /** Disciplinas con volumen > 0, en el orden del catálogo. */
  volumen: VolumenPrevistoDeDisciplina[];
  /** Zonas con % > 0, de mayor a menor. */
  zonas: ZonaPrevista[];
  /**
   * ¿Hay algo que enseñar? `false` = la semana está de verdad en blanco (ni
   * volumen ni zonas ni tipo), y entonces la UI NO debe prometer contenido que
   * no existe: eso sería la otra mentira, la simétrica de pintar siete casillas
   * vacías.
   */
  tieneContenido: boolean;
}

/** `18000` → `"5:00"`. Horas:minutos, sin ceros a la izquierda en la hora. */
export function formatHoras(segundos: number): string {
  const total = Math.max(0, Math.round(segundos / 60));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${h}:${String(m).padStart(2, "0")}`;
}
