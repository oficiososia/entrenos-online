/**
 * Sin consumidor en producción a 2026-10-11: se conserva porque es método medido
 * (7 de 7 filas con residuo 0) que espera su enchufe natural, la IMPORTACIÓN de
 * TrainingPeaks — ver el final de esta cabecera —; `measureHardness` ya admite
 * su resultado por `descansoAbiertoS` y lo ejercita `hardness-rampa-y-bajada.test.ts`.
 *
 * EL DESCANSO QUE ÉL NO ESCRIBIÓ CON UN NÚMERO, DESPEJADO DE SUS DATOS.
 *
 * El entrenador escribe recuperaciones que no son una cifra: `r’:bajada`,
 * `r= bajada`, `10’PZ4/bajada`. Son descansos de verdad —se recupera bajando
 * el puerto— y duran lo que dure. El modelo los admite sin medida (ver el caso
 * `rest` de `structure.ts`, DESCANSO ABIERTO) y `measureHardness` los trata
 * como lo que son: cortan la racha.
 *
 * Pero la duración existe y **la puso él**. Su bloque estructurado de
 * TrainingPeaks para `2x(7’ progresivos PZ3 a PZ6)r’:bajada` es:
 *
 *     Repeat 2 times
 *       1. Hard  7 min @ 243-338 W  Zone 3-6
 *       2. Easy  4 min @ 135 W      Zone 1
 *
 * Ese bloque **no sale en el export**: de las 45 columnas del CSV del
 * calendario solo vienen `WorkoutDescription`, `PlannedDuration` y 40 columnas
 * de lo ejecutado (vacías en un entreno planificado). Comprobado.
 *
 * ── EL RESCATE ──────────────────────────────────────────────────────────────
 *
 *     descanso por hueco = (PlannedDuration − trabajo − descanso escrito) / huecos
 *
 * No es una estimación con un parámetro elegido a ojo: es una RESTA sobre dos
 * datos suyos.
 *
 * ── Y SE VALIDA SOLO ────────────────────────────────────────────────────────
 * Donde el descanso SÍ está escrito, la resta tiene que dar cero. Sobre su
 * celda `ciclismo · Z6 · D.MA` (50 entrenos, 23 textos únicos, N1..N5), las
 * SIETE filas con descanso escrito y sin huecos dan residuo **0 exacto**:
 *
 *     4x2’ … r’=2’ PZ2                 planned 16’ = 480 + 480   → residuo 0
 *     5x2’ … r’=2’ PZ2                 planned 20’ = 600 + 600   → residuo 0
 *     6x2’ … r’=2’ PZ2                 planned 24’ = 720 + 720   → residuo 0
 *     2x(2x2’ … r’=2’) r’=5’PZ1        planned 26’ = 480 + 1080  → residuo 0
 *     2x(2x2’ … r’=2’) r’=10’PZ1       planned 36’ = 480 + 1680  → residuo 0
 *     3x(2x2’ … r’=2’) r’=5’PZ1        planned 39’ = 720 + 1620  → residuo 0
 *     2x(3x2’ … r’=2’) r’=10’PZ1       planned 44’ = 720 + 1920  → residuo 0
 *
 * Siete de siete al segundo. El método no se apoya en ningún supuesto: se
 * apoya en que él llenó los dos campos de forma coherente.
 *
 * Y donde pone «bajada», da esto:
 *
 *     familia `NxT progresivo … r= bajada`     120,0 s EXACTOS por bajada, 7 casos
 *     familia `2x(N’ progresivos)r’:bajada`    180,0 s (dos casos)
 *     pirámide `7’PZ4/bajada; 5’…; 3’…; 1’…`   225,0 s, idéntico en N1 y N3
 *
 * ── ES DERIVADO, NO SUYO ────────────────────────────────────────────────────
 * Él escribió «bajada», no «2 minutos». La casa ya tiene marca para esto: `r=`
 * es lo que él escribió, **`r≈` es lo deducido** (`lib/library/anclas-de-celda.ts`,
 * la salida que se deduce del ritmo del nivel). Un descanso derivado se pinta
 * con `≈` o no se pinta. Ver `MARCA_DERIVADO`.
 *
 * ── Y CUANDO NO SE PUEDE, NO SE INVENTA ─────────────────────────────────────
 * `1N.6-Z6.D.MA` (`2x(4’ progresivos PZ3 a PZ6)r’:bajada`) tiene
 * `PlannedDuration` = 38’ y despeja **15 minutos de bajada** para una rampa de
 * 4 — mientras que `2N.6`, con el MISMO texto, tiene 14’ y despeja los 3’ de
 * su familia. Uno de los dos campos está mal puesto y no sabemos cuál. Ese
 * caso sale `no-derivable`, y sale así por una regla escrita, no por criterio
 * (`RATIO_MAXIMO_DERIVADO`).
 *
 * PURO: sin I/O, sin DB, sin "server-only". El consumidor natural es el camino
 * de IMPORTACIÓN (que es quien tiene `PlannedDuration` delante); hoy ninguna
 * columna del catálogo la guarda, así que para los 3.419 entrenos ya
 * persistidos no hay de dónde despejar — ver el informe.
 */

import type { Step, WorkoutStructure } from "@/lib/workouts/structure";

/**
 * La marca de la casa para un valor DEDUCIDO, no escrito por él. `r=` es suyo;
 * `r≈` es nuestro. Vive aquí para que quien pinte un descanso derivado no
 * tenga que acordarse del convenio.
 */
export const MARCA_DERIVADO = "≈";

/**
 * TOPE DE LO CREÍBLE: cuántas veces el TRABAJO puede pesar el descanso total
 * despejado antes de que la resta deje de ser información y pase a ser un
 * campo mal puesto.
 *
 * Elegido CON SUS DATOS, no a ojo, con el método de la casa (el mismo que
 * `MUTE_RECOVERY_SCALE_RATIO`: buscar el hueco vacío entre las dos familias y
 * plantarse en su punto medio geométrico). Sobre sus 23 textos únicos, el
 * cociente `residuo / trabajo`:
 *
 *   CREÍBLE (no tocar)   0,60  ·  0,73  ·  0,89  ·  0,94  ·  1,00
 *                        el `2x(5’ prog)`, el `3x2’45"`, la pirámide, los
 *                        `NxT prog r= bajada` y el `4x(2’+1’ r’=3’/2’)`
 *   ── hueco (1,00 · 3,75) sin un solo caso ──
 *   ABSURDO              3,75   el `1N.6` de los 38 minutos
 *
 * √3,75 ≈ 1,94 → **2**: queda al doble del mayor caso legítimo y a la mitad
 * larga del único absurdo, la máxima distancia posible a las dos familias.
 * Cualquier valor entre 1,1 y 3,7 da HOY exactamente el mismo resultado.
 *
 * > [!IMPORTANT]
 * > **Dónde cae exactamente la raya es suyo.** Lo que no es opinable es que un
 * > `2x(4’)` con 15 minutos de bajada por repetición no se sirve como dato.
 */
export const RATIO_MAXIMO_DERIVADO = 2;

/** Por qué no se pudo despejar. Se cuenta tal cual, no se disimula. */
export type MotivoNoDerivable =
  | "sin-huecos"
  | "sin-duracion-planificada"
  | "entreno-por-distancia"
  | "residuo-no-positivo"
  | "residuo-absurdo";

export type DescansoAbiertoDerivado =
  | {
      estado: "derivado";
      /** Segundos por hueco. DERIVADO: se pinta con `MARCA_DERIVADO`. */
      segundosPorHueco: number;
      /** Nº de descansos sin medida entre los que se ha repartido el residuo. */
      huecos: number;
      /** El residuo entero, en segundos. */
      residuoS: number;
      /** Trabajo escrito, en segundos. */
      trabajoS: number;
      /** Descanso escrito por él con un número, en segundos. */
      descansoEscritoS: number;
    }
  | {
      estado: "no-derivable";
      motivo: MotivoNoDerivable;
      huecos: number;
      /** Presente cuando se pudo calcular aunque no se acepte (para poder informarlo). */
      residuoS?: number;
      trabajoS: number;
      descansoEscritoS: number;
    };

interface Cuenta {
  trabajoS: number;
  descansoEscritoS: number;
  huecos: number;
  /** Hay dosis en METROS: el despeje contra una duración no significa nada. */
  hayMetros: boolean;
}

/** Suma trabajo, descanso escrito y huecos, expandiendo las repeticiones. */
function contar(steps: readonly Step[], mult: number, acc: Cuenta): void {
  for (const s of steps) {
    if (s.type === "repeat" && s.children) {
      contar(s.children, mult * Math.max(1, s.reps ?? 1), acc);
      continue;
    }
    if (s.children && s.children.length > 0) {
      contar(s.children, mult, acc);
      continue;
    }
    const segundos = s.duration_s ?? 0;
    const metros = s.distance_m ?? 0;
    if (metros > 0) acc.hayMetros = true;
    if (s.type === "rest") {
      if (segundos > 0) acc.descansoEscritoS += segundos * mult;
      else if (metros <= 0) acc.huecos += mult;
      continue;
    }
    // `interval` y `ramp`: los dos son trabajo y los dos ocupan tiempo.
    if (segundos > 0) acc.trabajoS += segundos * mult;
  }
}

/**
 * Despeja la duración de los descansos SIN MEDIDA de un entreno a partir de la
 * duración planificada que él puso en TrainingPeaks.
 *
 * @param structure la estructura leída del texto (el texto manda; esto es una
 *   lectura y no la reescribe).
 * @param duracionPlanificadaS `PlannedDuration` en SEGUNDOS (el CSV la trae en
 *   horas decimales: multiplica por 3600 antes de llamar).
 * @param opts.ratioMaximo ver `RATIO_MAXIMO_DERIVADO`. Parámetro de doctrina.
 */
export function derivarDescansoAbierto(
  structure: WorkoutStructure | null | undefined,
  duracionPlanificadaS: number | null | undefined,
  opts?: { ratioMaximo?: number },
): DescansoAbiertoDerivado {
  const acc: Cuenta = { trabajoS: 0, descansoEscritoS: 0, huecos: 0, hayMetros: false };
  if (structure && Array.isArray(structure.steps)) contar(structure.steps, 1, acc);
  const base = {
    huecos: acc.huecos,
    trabajoS: acc.trabajoS,
    descansoEscritoS: acc.descansoEscritoS,
  };

  if (acc.huecos <= 0) return { estado: "no-derivable", motivo: "sin-huecos", ...base };
  // Un entreno por distancia no se despeja contra una duración: haría falta el
  // ritmo del atleta, que el catálogo no fija a propósito (misma razón por la
  // que `hardness.ts` nunca convierte metros a tiempo).
  if (acc.hayMetros) {
    return { estado: "no-derivable", motivo: "entreno-por-distancia", ...base };
  }
  if (duracionPlanificadaS == null || !(duracionPlanificadaS > 0)) {
    return { estado: "no-derivable", motivo: "sin-duracion-planificada", ...base };
  }

  const residuoS = duracionPlanificadaS - acc.trabajoS - acc.descansoEscritoS;
  // Residuo ≤ 0: la duración planificada no cubre ni lo que está escrito. O el
  // campo está mal, o el texto describe más de lo que se hace. No se inventa.
  if (!(residuoS > 0)) {
    return { estado: "no-derivable", motivo: "residuo-no-positivo", residuoS, ...base };
  }
  const ratioMaximo = opts?.ratioMaximo ?? RATIO_MAXIMO_DERIVADO;
  if (acc.trabajoS > 0 && residuoS > acc.trabajoS * ratioMaximo) {
    return { estado: "no-derivable", motivo: "residuo-absurdo", residuoS, ...base };
  }

  return {
    estado: "derivado",
    segundosPorHueco: residuoS / acc.huecos,
    huecos: acc.huecos,
    residuoS,
    trabajoS: acc.trabajoS,
    descansoEscritoS: acc.descansoEscritoS,
  };
}

/**
 * El texto con que se le enseña a alguien un descanso derivado. Nunca «2’» a
 * secas: siempre con la marca. `120` → `"r≈2’"`.
 */
export function textoDescansoDerivado(segundos: number): string {
  const s = Math.round(segundos);
  const min = Math.floor(s / 60);
  const seg = s % 60;
  const cuerpo = seg === 0 ? `${min}’` : min === 0 ? `${seg}"` : `${min}’${String(seg).padStart(2, "0")}`;
  return `r${MARCA_DERIVADO}${cuerpo}`;
}
