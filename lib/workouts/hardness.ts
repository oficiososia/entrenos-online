/**
 * DUREZA de un entreno a volumen-en-zona constante.
 *
 * El problema, en palabras del coach: sus 10 peldaños de una celda entregan
 * "el mismo volumen en zona pero en formas diferentes" — y no cuestan lo
 * mismo. Hace falta pesar esa diferencia para (a) elegir qué peldaño toca
 * cada semana y (b) situar un entreno de referencia en la escala ("¿este es
 * de base, intermedio o el último?").
 *
 * Sus dos mecánicas, ambas literales en su Excel y ambas a volumen en zona
 * constante, dan las DOS dimensiones que medimos:
 *
 *   DENSIDAD       8x3'Z4 r=2' → r=1'50" → … → r=30"
 *                  el trabajo se congela y el descanso se estrangula.
 *                  Medida: fracción del tiempo TOTAL que se pasa en zona.
 *                  0,60 → 0,86 en el ejemplo.
 *
 *   CONTINUIDAD    9x2' → 7x2'30 → 6x3' → 3x6' → 2x9' → 18' seguidos
 *                  el trabajo se junta en trozos cada vez más grandes.
 *                  Medida: fracción del trabajo que va en el trozo más largo.
 *                  0,11 → 1,00 en el ejemplo.
 *
 * Las dos suben con la dificultad y las dos viven en [0,1], así que se
 * combinan sin escalas arbitrarias. NO se ponderan a ojo: los pesos se
 * contrastan contra el ORDEN QUE EL PROPIO COACH dio a sus 255 escaleras
 * completas (script scripts/eval/hardness-validate.ts) — su orden es la
 * verdad, esto solo intenta reproducirlo.
 *
 * Trabaja sobre `workouts.structure`, no sobre el texto: la estructura ya
 * tiene duraciones, zonas y anidamiento resueltos.
 *
 * LA ZONA DE LA CELDA (decisión del coach, 2026-08-05). El coach escribe la
 * zona UNA vez — en la coordenada de la celda — y muchas veces no la repite
 * en el texto (`18x50 c/1'` en nado Z7, `2x(3'+2'+1' r=1'30)` en carrera Z4).
 * Hasta hoy ese trabajo mudo contaba como recuperación EN SILENCIO: nado Z7
 * estaba ciega al 80 % (P0-5, revision-catalogo-2026-08-05.md). Decisión:
 * cuando una pieza de TRABAJO no lleva etiqueta de zona, la zona de la CELDA
 * alimenta la medida (`opts.cellZone`, ver `canInheritZone` para las reglas).
 * La herencia es de MEDIDA, no de espina: la `structure` del coach no se
 * reescribe — por eso vive AQUÍ y no en el parser ni en una normalización
 * previa (que fabricarían etiquetas que el coach nunca escribió), ni en
 * computeWorkoutHardnessPatch (que es una capa de traducción sin criterio
 * propio sobre qué es trabajo).
 */

import type { Step, WorkoutStructure } from "@/lib/workouts/structure";

/** Un tramo plano de trabajo en la zona objetivo, ya con repeticiones aplicadas. */
interface FlatSegment {
  /** true si cuenta como trabajo EN la zona objetivo. */
  inZone: boolean;
  /** Dosis del tramo, en la unidad dominante del entreno (s o m). */
  amount: number;
  /**
   * true si el tramo tenía su dosis en la OTRA unidad (un descanso en tiempo
   * dentro de una sesión en metros). No suma, pero corta la racha.
   */
  crossUnit?: boolean;
  /**
   * true si el tramo es TRABAJO en otra zona dura (ver
   * `ZONA_AJENA_MINIMA_DE_TRABAJO`). No es zona y no es recuperación: corta la
   * racha como un descanso, pero no ensucia el denominador de la densidad.
   */
  offZone?: boolean;
  /**
   * true si el tramo es un DESCANSO SIN MEDIDA en el texto (`r’:bajada`). Su
   * `amount` es 0 (no se pudo derivar) o la duración DERIVADA de
   * `PlannedDuration` — nunca un número que él escribiera. Ver
   * `measureHardness.descansoAbiertoS`.
   */
  abierto?: boolean;
  /**
   * true si el tramo es el DESCANSO que esconde la salida `c/…` de una pieza
   * de zona ajena. Va en el cubo de la zona ajena (es el mismo objeto que la
   * pieza) pero no es trabajo: no abre pieza en `piezasDeTrabajo`.
   */
  descansoDeAjena?: boolean;
}

export interface HardnessMetrics {
  /**
   * Unidad en la que está medido este entreno. La natación y buena parte de
   * carrera van en METROS y no se convierten a tiempo (haría falta el ritmo
   * del atleta, que el catálogo no fija a propósito) — pero densidad y
   * continuidad se calculan igual de bien en metros, así que se miden en su
   * propia unidad en vez de descartarlos.
   */
  unit: "s" | "m" | null;
  /**
   * false cuando el entreno mezcla unidades (trabajo en metros con descansos
   * en tiempo, la notación normal del coach): la recuperación queda
   * infravalorada y `density` sale inflada. En ese caso `hardness` se apoya
   * SOLO en `continuity`, que sigue siendo exacta.
   */
  densityReliable: boolean;
  /** Trabajo en la zona objetivo, en `unit`. */
  zoneSeconds: number;
  /**
   * RECUPERACIÓN de verdad, en `unit`: descansos y tramos de rodaje. Desde el
   * 2026-08-22 **NO incluye el trabajo en otra zona dura** — ése va en
   * `offZoneSeconds`. Ver `ZONA_AJENA_MINIMA_DE_TRABAJO`.
   */
  recoverySeconds: number;
  /**
   * TRABAJO EN OTRA ZONA DURA, en `unit`: el `6x50Z5` de una celda Z6, los
   * `8'PZ4` de una rampa de puerto Z6, el `60"Z6` de un `4x(60"Z6 + 40"Z7)`.
   * Ni suma a `zoneSeconds` (la zona objetivo es la que progresa, ver
   * `DEFAULT_WORK_TOLERANCE`) ni a `recoverySeconds` (nadie descansa a Z5).
   * Ver `ZONA_AJENA_MINIMA_DE_TRABAJO`.
   */
  offZoneSeconds: number;
  /** Tramo continuo más largo en zona, en `unit`. */
  longestBoutSeconds: number;
  /** Nº de trozos separados en zona. */
  pieces: number;
  /**
   * Nº de trozos separados de TRABAJO, esté en la zona de la celda o en otra
   * zona dura: la pieza es la unidad de esfuerzo, no la unidad de zona.
   *
   * ── POR QUÉ HACÍA FALTA UN SEGUNDO NÚMERO ───────────────────────────────
   * Su pirámide `7’PZ4/bajada; 5’ prog PZ4-PZ5/bajada; 3’PZ5/bajada;
   * 1’PZ6/bajada;` medía **1 pieza y continuidad 1,000** en una celda Z6 — el
   * mismo par de números que un esfuerzo de una sola tirada. Y es cierto que
   * solo hay UN trozo de Z6 (el minuto final): `pieces` no mentía, respondía a
   * otra pregunta. Lo que faltaba era la pregunta que se estaba haciendo, que
   * es cuántos ESFUERZOS distintos tiene la sesión. Aquí son cuatro.
   *
   * Se añade en vez de cambiar `pieces` porque `pieces` está PERSISTIDA en las
   * 3.419 filas del catálogo y la leen la rejilla, la escalera y el plan:
   * redefinirla movería números en todo el catálogo para arreglar 31 entrenos.
   * Con trozos todos en la zona objetivo —2.246 de los 3.419— los dos números
   * coinciden exactamente.
   */
  piezasDeTrabajo: number;
  /**
   * Nº de DESCANSOS SIN MEDIDA (`r’:bajada`) que se encontraron. > 0 es la
   * razón por la que `densityReliable` puede ser false: hay descanso real que
   * el texto no cuantifica. Ver `descansoAbiertoS` para de dónde sale la
   * duración cuando se puede derivar.
   */
  descansosAbiertos: number;
  /**
   * Dosis, en `unit`, que ha entrado en `recoverySeconds` procedente de
   * descansos sin medida — es decir, DERIVADA de `PlannedDuration`, no escrita
   * por él. 0 cuando no se derivó nada. Un consumidor que pinte
   * `recoverySeconds` y quiera ser honesto tiene que marcar esta parte con
   * `≈`, la marca de la casa para lo deducido (ver `lib/library/anclas-de-celda.ts`).
   */
  recoveryDerivedSeconds: number;
  /**
   * DENSIDAD ∈ [0,1]: zona / (zona + recuperación). 1 = sin descanso.
   * Capta la mecánica de "estrangular el descanso".
   */
  density: number;
  /**
   * CONTINUIDAD ∈ [0,1]: trozo más largo / trabajo total en zona.
   * 1 = una sola pieza continua. Capta la mecánica de "juntar los trozos".
   *
   * Es un MÁXIMO: solo mira el trozo mayor y no ve cómo está repartido el
   * resto. Para la DUREZA eso es lo que se quiere (ver `effectivePieces` para
   * la discusión y para la medida que sí ve el reparto).
   */
  continuity: number;
  /**
   * PIEZAS EFECTIVAS ∈ [1, pieces]: cuántos trozos IGUALES repartirían este
   * volumen con la misma concentración que el reparto real. Ver
   * `effectivePieces`. Con trozos iguales coincide exactamente con `pieces`.
   */
  effectivePieces: number;
  /**
   * CONTINUIDAD DE LA FORMA ∈ (0,1] = 1 / `effectivePieces`. Es la COORDENADA
   * DE FILA de la matriz de una celda (`lib/workouts/cell-matrix.ts`), y con n
   * trozos iguales vale 1/n — igual que `continuity`. Ver `effectivePieces`
   * para por qué son dos números y no uno.
   */
  shapeContinuity: number;
  /**
   * DUREZA ∈ [0,1]: media de las dos. Ponderación 50/50 por defecto — la
   * valida (o la corrige) el contraste contra el orden real del coach.
   */
  hardness: number;
  /** false si la estructura no permite medir (sin duraciones, ver notas). */
  measurable: boolean;
}

/** Pesos de la combinación. Expuestos para poder recalibrarlos con datos. */
export interface HardnessWeights {
  density: number;
  continuity: number;
}

/**
 * ENTRENOS MIXTOS — hipótesis probada y DESCARTADA con datos.
 *
 * Muchas sesiones combinan dos zonas duras: `4x(60"Z6 r'=60"Z1 + 40"Z7) R'=3'`
 * es Z6 Y Z7. Contando solo la zona más alta (Z7) como trabajo, ese minuto a
 * Z6 cuenta como recuperación — que parecía un error obvio, porque un minuto
 * a Z6 no es descansar. La hipótesis era que contar la zona adyacente como
 * trabajo arreglaría esas escaleras (eran las que peor reproducían el orden
 * del coach, ρ≈0,48).
 *
 * Se midió. Es FALSA, y de forma rotunda (163 escaleras, de ellas 25 mixtas;
 * scripts/eval/hardness-validate.ts):
 *
 *   tolerancia 0 (solo la zona exacta) → todas 0,673 · MIXTAS 0,669
 *   tolerancia 1 (la adyacente cuenta) → todas 0,636 · MIXTAS 0,426
 *   tolerancia 2                       → todas 0,637 · MIXTAS 0,426
 *
 * La lectura de método: en un entreno mixto el coach PROGRESA LA ZONA ALTA;
 * el tramo de la zona inferior es sostén/andamio, no la dosis que mueve. Al
 * meterlo en el saco del trabajo, todos los peldaños se parecen y la medida
 * pierde la capacidad de distinguirlos — que es justo lo contrario de lo que
 * se buscaba.
 *
 * El parámetro se conserva (ya está medido y podría servir para otra
 * disciplina o para un análisis puntual), pero el DEFECTO es 0: solo la zona
 * objetivo es trabajo.
 *
 * ── LO QUE ESE NÚMERO **NO** DEMUESTRA (corregido el 2026-08-22) ────────────
 * Que meter la zona ajena en el saco del TRABAJO destroza la ordenación (sí lo
 * demuestra: 0,669 → 0,426) **no demuestra que la zona ajena sea
 * RECUPERACIÓN**. Son dos afirmaciones distintas y este módulo las fundía en
 * una sola, porque solo tenía dos cubos. Ver `ZONA_AJENA_MINIMA_DE_TRABAJO`:
 * el tercer cubo respeta este número Y deja de llamar descanso a un `6x50Z5`.
 */
export const DEFAULT_WORK_TOLERANCE = 0;

/**
 * EL TERCER CUBO: la zona ajena DURA no es trabajo de la celda, pero tampoco
 * es recuperación.
 *
 * ── El defecto, medido al metro (2026-08-22) ────────────────────────────────
 * Hasta hoy este módulo tenía dos cubos —`zoneSeconds` y `recoverySeconds`— y
 * todo lo que no era la zona objetivo caía en el segundo. Su peldaño #1 de
 * natación·Z6·mantenimiento·N10:
 *
 *     6x50Z6 C/1’ R=150Z1 + 12x25Z6 C/30" R=100Z1 + 6x50Z5 C/1’
 *
 * El `6x50Z5` metía **300 m de trabajo + 341,7 m del descanso de su propia
 * salida = 641,7 m contados como RECUPERACIÓN**, y el descanso relativo de esa
 * fila salía **2,208** en vez de **1,139**. Nadie descansa nadando 6x50 a Z5.
 *
 * Y no es un caso suelto: **118 de los 3.409 entrenos medibles (3,5%)** llevan
 * trabajo etiquetado en otra zona (`scripts/eval/_fuera-de-zona-censo.ts` (archivo 2026-10-11-scripts-versionados)). El
 * peor es `Puerto 4km sensacion PZ4/Z5 últimos 300m PZ6`, donde 3.700 m de
 * puerto a PZ4/PZ5 se contaban como descanso de los 300 m de Z6.
 *
 * ── DÓNDE SE PONE LA RAYA, y por qué en Z3 ──────────────────────────────────
 * No todas las zonas ajenas son trabajo. Barrido de las suyas (mismo script),
 * mirando en qué PAPEL aparece cada una:
 *
 *   RODAJE (sigue siendo recuperación)
 *     Z1  32 entrenos  `+ 400 remadas/técnica/nado Z1`, `r’:60"Z1`, `4x(6’Z3+4’Z1)`
 *     Z2   5 entrenos  `…+200Z2)r=3’` al final del bloque; `15' Z2 · 6×(3' Z4) · 10' Z2`
 *   ── hueco: Z3 no aparece NUNCA como zona ajena ──
 *   TRABAJO (el tercer cubo)
 *     Z4  10 entrenos  `8’PZ4/bajada; 4’ prog PZ4-PZ5/bajada; …`
 *     Z5  21 entrenos  el `6x50Z5` del caso, `Puerto 4km sensacion PZ4/Z5`
 *     Z6  60 entrenos  `4x(60"Z6 r’:60"Z1 + 40"Z7) R’:3’Z1`
 *
 * Las dos familias están separadas por un hueco vacío, igual que en
 * `MUTE_RECOVERY_SCALE_RATIO`, y la raya cae sola en Z3. Coincide con su
 * doctrina escrita: **Z1 y Z2 son rodajes, «se definen por función y la dosis
 * la pone la semana»** (`components/periodization/escalera-de-celda.tsx`), y la
 * barra de reparto ya pinta la Z1 sin nombrarla por ser sostén
 * (`components/domain/zone-split-bar.tsx`). De Z3 arriba, todas titulan celdas
 * suyas y ninguna aparece jamás en papel de descanso.
 *
 * ── QUÉ SE MUEVE Y QUÉ NO ───────────────────────────────────────────────────
 * El tramo ajeno **sigue cortando la racha** —interrumpe el trabajo en la zona
 * titular igual que un descanso—, así que `pieces`, `continuity`,
 * `longestBoutSeconds`, `effectivePieces` y `shapeContinuity` **no cambian ni
 * un número en todo el catálogo**. Lo único que se mueve es `recoverySeconds`
 * (baja), `density` (sube) y `hardness` (sube por la densidad).
 *
 * Medido sobre las 3.409 filas medibles (`scripts/eval/_fuera-de-zona-delta.ts` (archivo 2026-10-11-scripts-versionados)):
 *
 *   filas con la recuperación cambiada        81  (2,38%)  ·  29 coordenadas
 *   filas con la FORMA cambiada                0            ← tiene que ser 0
 *   filas con la dureza cambiada              63  (las otras 18 tenían la
 *                                             densidad no fiable, así que la
 *                                             dureza ya se apoyaba solo en la
 *                                             continuidad)
 *   Δdureza: todas SUBEN · mediana +0,0152 · máximo +0,2775
 *
 * ── Y REPRODUCE MEJOR SU ORDEN, con la vara de la casa ──────────────────────
 * Spearman contra el orden que él dio a sus 326 escaleras de ≥8 peldaños
 * (`scripts/eval/_fuera-de-zona-orden.ts` (archivo 2026-10-11-scripts-versionados), mismo método que hardness-validate):
 *
 *                            vara vieja   vara nueva
 *   todas las escaleras         0,6281       0,6316
 *   solo las 29 tocadas         0,3759       0,4153
 *   escalera a escalera:  mejora 10 · empeora 1 · igual 315
 *   escaleras perfectas (ρ=1):  38 → 38   (no se rompe ninguna)
 *
 * AGUAS ABAJO, en el plan (hasta el 23-oct-2026; hoy el motor sube por
 * volumen en zona y usa la dureza solo en las escaleras de densidad,
 * siguiente-peldano.ts): `select-rung-by-hardness.ts` elegía ordenando los
 * peldaños POR DUREZA dentro de la celda. Cambian **11 celdas de 411** — las
 * diez de ciclismo·Z7·desarrollo_generico (donde `hardness_span` pasa de
 * 0,0147 a 0,0224 y sus dos familias de peldaños dejan de intercalarse) y el
 * bloque 83, que se explica abajo.
 *
 * ── LA ÚNICA QUE EMPEORA, y por qué NO es este cambio ⚠️ ────────────────────
 * Bloque 83, ciclismo·Z5·desarrollo_habilidad·N10, sus tres
 * `Puerto 4km sensacion PZ4/Z5 últimos 300m/600m/1000m PZ6`. Pasan de estar
 * repartidos (0,722 · 0,745 · 0,775) a EMPATAR en 1,000, que es lo más duro de
 * la celda — y `select-rung-by-hardness` reservaba lo más duro para el pico.
 *
 * La causa no es el tercer cubo: es que esos tres se miden contra **Z6** cuando
 * la celda es **Z5**, porque `inferTargetZone` coge la más ALTA y ahí los 300 m
 * finales de PZ6 le ganan a los 3.700 m de puerto a PZ4/PZ5. La vara vieja los
 * ordenaba bien POR CASUALIDAD: metía los 3.700 m de puerto en la recuperación
 * y, como el trozo de Z6 crece de peldaño a peldaño, esa recuperación falsa
 * encogía y la densidad subía. Correlaba con su orden midiendo otra cosa.
 *
 * Y es justo la regla que **él derogó el 2026-08-13**: la zona titular es la
 * dominante POR DOSIS PONDERADA, no la más alta («no es lo mismo 5 minutos de
 * Z4 que de Z6»). Sigue sin implementar, bloqueada a que él fije la tabla de
 * pesos (`ECO_ZONE_VALUE`, `lib/planning/zone-distribution.ts`).
 *
 * > [!IMPORTANT]
 * > **DÓNDE EXACTAMENTE CAE LA RAYA ES DOCTRINA SUYA, no de este código.** Lo
 * > innegociable es que un `6x50Z5` no es descanso; el número 3 sale del hueco
 * > de SUS datos, no de un criterio fisiológico. Subirlo a 4 devolvería los 10
 * > entrenos de Z4 a recuperación; bajarlo a 2 sacaría de ella los 5 de Z2.
 * > `Infinity` restaura el comportamiento de dos cubos anterior a esta fecha.
 *
 * ── LO PERSISTIDO SIGUE CON LA VARA VIEJA ───────────────────────────────────
 * `workouts.recovery_amount`/`density`/`hardness` y
 * `workout_blocks.hardness_span`/`progression_mechanic` están calculadas con
 * los dos cubos. El recálculo está escrito y **SIN APLICAR** en
 * `supabase/migrations/PROPUESTA_NO_APLICADA_dureza_trabajo_fuera_de_zona.sql`
 * (81 filas + 11 escaleras, idempotente y con su vuelta atrás). Hasta que se
 * aplique, lo que se mide en vivo (la rejilla) y lo que está en columna (el
 * plan) usan varas distintas — y `scripts/verify-hardness-metrics.ts` lo
 * reportará como desincronía, que es lo correcto: lo está.
 */
export const ZONA_AJENA_MINIMA_DE_TRABAJO = 3;

/**
 * CALIBRADOS contra el orden real del coach (163 escaleras completas de su
 * catálogo, scripts/eval/hardness-validate.ts): barriendo el peso, el que
 * mejor reproduce su criterio es ~0,3 densidad / 0,7 continuidad. Es decir:
 * en su cabeza pesa MÁS juntar los trozos que estrangular el descanso.
 *
 * Se probó una tercera dimensión (el volumen en zona, la R3 del histórico) y
 * NO mejora: el mejor peso para ella sale 0. Coherente con su regla — dentro
 * de una celda el volumen en zona es constante por diseño y lo que progresa
 * es la forma.
 */
export const DEFAULT_HARDNESS_WEIGHTS: HardnessWeights = {
  density: 0.3,
  continuity: 0.7,
};

/**
 * EL PASO MUDO GRANDE ES RECUPERACIÓN — refinamiento de la herencia de zona
 * (2026-08-06, regresión de la decisión del 2026-08-05).
 *
 * La herencia de la zona de la celda daba por TRABAJO todo paso mudo de un
 * entreno unánime. En nado Z8 eso sobre-contaba: `3x(2x50 c/2 Z8 + 400)`
 * (#233) medía 1.500 m de Z8 y CERO recuperación, cuando el coach quiso decir
 * 300 m de Z8 (los 6x50) y 1.200 m de nado suave — el `400` es el rodaje entre
 * series, no una pieza de trabajo de 400 m a Z8 (que sería absurda: a Z8 no se
 * nadan 400 m seguidos).
 *
 * El criterio, en la misma línea conservadora que `canInheritZone`: dentro de
 * un grupo, un paso mudo cuya ESCALA es mucho mayor que la de las piezas
 * ETIQUETADAS de ese mismo grupo no es la misma cosa que ellas. En una celda
 * el trabajo es homogéneo por diseño (lo que progresa es la forma, no el
 * tamaño de la pieza); un trozo `RATIO` veces más largo que la mayor pieza
 * etiquetada es de otra naturaleza, y la única otra naturaleza posible en una
 * serie es la recuperación.
 *
 * POR QUÉ LA ESCALA Y NO "EL ÚLTIMO DEL GRUPO SIN SALIDA PROPIA" (la otra
 * candidata, que también separa #233): la posición se rompe en cuanto el coach
 * escribe el rodaje delante (`3x(400 + 2x50 c/2 Z8)`) y castigaría un
 * `4x(50 Z8 c/1' + 50)` mudo del mismo tamaño que su hermano etiquetado, que
 * NO es recuperación. La escala no depende del orden en que se escribe ni de
 * si el coach anotó salida, y es la que expresa el argumento real.
 *
 * VALOR = 5, elegido CON LOS DATOS, no a ojo (barrido sobre los 3.326 workouts
 * del catálogo — ver la sección «Refinamiento» de
 * docs/specs/autoria-directa-entrenador/zona-de-celda-en-la-medida.md). Los
 * ratios que existen de verdad forman dos familias separadas por un hueco
 * vacío, y ninguna de las dos es ruido:
 *
 *   TRABAJO (no tocar)  1,5 · 2,0 · 2,5 · 3,0   b155-164 v3 de bici Z6
 *                       (`4x(3'+1' cuesta PZ6)`) y b255-260 v3 de nado Z8
 *                       (`3x(50 c/45"+25 Z8)`). El paso mudo es la pieza
 *                       LARGA de un `A+B`: trabajo, y la propia celda lo
 *                       demuestra (su volumen en zona solo cuadra contándolo).
 *   ── hueco (3, 8) sin un solo caso ──
 *   RECUPERACIÓN        8 · 10 · 12 · 16 · 20 · 24   los `400`/`500`/`600`
 *                       contra `50` de b255-260 v5-v8 (nado Z8).
 *
 * 5 es el punto medio GEOMÉTRICO del hueco (√24 ≈ 4,9): queda a 1,67x del
 * mayor caso legítimo y a 1,6x del menor caso de recuperación — la máxima
 * distancia posible a ambas familias, que es lo que lo hace robusto ante datos
 * futuros. Cualquier valor de 4 a 8 da HOY el mismo resultado exacto (24
 * workouts, 6 blocks); 3 destrozaría los 2 peldaños de bici Z6 que empatan
 * justo en 3,0. Sube el umbral para heredar más, bájalo para heredar menos;
 * `Infinity` restaura la herencia sin refinar del 2026-08-05.
 */
export const MUTE_RECOVERY_SCALE_RATIO = 5;

/**
 * LA RAMPA SE REPARTE ENTRE LAS ZONAS QUE ATRAVIESA — decisión suya, 2026-08-24.
 *
 * Sus palabras, sobre `8’ puerto progresivos PZ3 a PZ6` en una celda Z6:
 * ***«solo el tramo final que llega a Z6»***. Ocho minutos de rampa NO son ocho
 * minutos de Z6: la rampa pasa por Z3, por Z4, por Z5 y termina en Z6, y a la
 * celda solo le pertenece el último tramo.
 *
 * ── LO QUE PASABA ANTES ─────────────────────────────────────────────────────
 * Una `ramp` no lleva `target.zone` (lleva `ramp_from`/`ramp_to`), así que para
 * este módulo era un paso MUDO. Con la herencia de la zona de la celda activa
 * —y se activa siempre en estos entrenos, porque `canInheritZone` mira
 * `target.zone` y una rampa no tiene— la rampa ENTERA contaba como zona
 * objetivo. Sus cinco casos de `ciclismo · Z6 · D.MA` medían 480 s de Z6 donde
 * hay 120, y los `2x(4’ …)` y `8’ …` medían exactamente igual siendo cosas
 * distintas. Sin herencia era peor todavía: la rampa entera caía en
 * `recoverySeconds` (los 300 s del `5’ prog PZ4-PZ5` de su pirámide).
 *
 * ── EL SUPUESTO, dicho en voz alta ──────────────────────────────────────────
 * **Reparto UNIFORME entre las zonas cruzadas, extremos incluidos.** Una rampa
 * de dosis `D` que va de `Zа` a `Zb` cruza `|b−a|+1` zonas y cada una se lleva
 * `D/(|b−a|+1)`, en el orden en que la rampa las recorre. `8’ de PZ3 a PZ6` =
 * 2’ de Z3 + 2’ de Z4 + 2’ de Z5 + **2’ de Z6**.
 *
 * Es lo que su frase implica —el tramo final es UNO de los tramos, no la
 * rampa entera— y es el supuesto más simple: **lineal en el tiempo, con las
 * zonas cruzadas tratadas como escalones iguales**. NO se afirma que las zonas
 * tengan el mismo ancho fisiológico: pesar cada zona por su anchura real
 * exigiría la tabla de umbrales del atleta, que el catálogo no fija a
 * propósito (mismo motivo por el que aquí nunca se convierten metros a tiempo).
 * Si algún día él quiere ponderar por anchura, el punto de cambio es esta
 * función y nada más.
 *
 * ── POR QUÉ NO EL 50/50 QUE YA EXISTE EN LA CASA ────────────────────────────
 * `lib/workouts/session-zone-split.ts` reparte la rampa **mitad al extremo de
 * salida y mitad al de llegada** (`RAMP_SPLIT_FRACTION`), y lo argumenta: para
 * el TID (banda baja / media / alta) los dos extremos ya mueven la dosis a las
 * dos bandas correctas, y no quería «inventar tiempo en zonas intermedias que
 * el coach no nombró». Ese argumento vale para agregar bandas y NO vale aquí,
 * por dos razones medidas:
 *
 *  1. Con 50/50 su `8’ de PZ3 a PZ6` daría **4’ de Z6** — la mitad de la
 *     rampa. Eso no es «solo el tramo final»: es la mitad del entreno.
 *  2. Las 21 rampas del catálogo que cruzan CUATRO zonas son todas suyas y
 *     todas `PZ3 a PZ6`. Con 50/50, Z4 y Z5 valen cero en un entreno donde el
 *     atleta pasa por las dos.
 *
 * Los dos módulos miden cosas distintas (allí, en qué banda cae la dosis;
 * aquí, cuánto de la rampa pertenece a la zona de la celda) y ahora lo dicen
 * en voz alta cada uno en su sitio. `RAMPA_REPARTO_UNIFORME = false` restaura
 * aquí la convención 50/50 si él decide unificarlas.
 *
 * > [!IMPORTANT]
 * > **CÓMO se reparte es un parámetro suyo.** Lo innegociable —y lo único que
 * > él dictó— es que la rampa NO es toda de la zona de llegada. El reparto
 * > uniforme es el supuesto declarado, no una medida.
 */
export const RAMPA_REPARTO_UNIFORME = true;

/**
 * Los tramos de una rampa, uno por zona cruzada, en el orden en que la
 * recorre. Ver `RAMPA_REPARTO_UNIFORME` para el supuesto y su procedencia.
 *
 * - `de`/`a` iguales → un solo tramo con toda la dosis (el reparto colapsa).
 * - `uniforme = false` → convención 50/50 de `session-zone-split.ts`.
 *
 * @param dosis dosis de la rampa en la unidad del entreno (s o m).
 * @param de rango de zona de salida (el número de `Z…`).
 * @param a rango de zona de llegada.
 */
export function tramosDeRampa(
  dosis: number,
  de: number,
  a: number,
  uniforme: boolean = RAMPA_REPARTO_UNIFORME,
): { rango: number; dosis: number }[] {
  if (!(dosis > 0)) return [];
  if (de === a) return [{ rango: de, dosis }];
  if (!uniforme) {
    return [
      { rango: de, dosis: dosis * 0.5 },
      { rango: a, dosis: dosis * 0.5 },
    ];
  }
  const paso = a > de ? 1 : -1;
  const n = Math.abs(a - de) + 1;
  const trozo = dosis / n;
  const out: { rango: number; dosis: number }[] = [];
  for (let z = de; ; z += paso) {
    out.push({ rango: z, dosis: trozo });
    if (z === a) break;
  }
  return out;
}

/**
 * PIEZAS EFECTIVAS — cuántos trozos IGUALES repartirían este volumen con la
 * misma concentración que el reparto real.
 *
 *     n_ef = (Σx)² / Σx²        con x = el tamaño de cada trozo en zona
 *
 * Con n trozos iguales da exactamente n. Con un solo trozo continuo da 1. Con
 * `3x100 + 12x25` (600 m) da 9,6: quince trozos, pero pesan como nueve y pico
 * porque doce de ellos son minucia.
 *
 * ── POR QUÉ HACE FALTA, medido ──────────────────────────────────────────────
 * La coordenada de FILA de la matriz de una celda era `continuity` — el trozo
 * más largo partido por el volumen. Sobre la escalera REAL de nado Z6 del
 * entrenador (bloques 105 y 106, diez peldaños suyos, `zone_amount` 600 m en
 * nueve de ellos) esa coordenada toma DOS valores en diez peldaños:
 *
 *   peldaño 1  15x50               0,0667
 *   peldaños 2-10                  0,1667   ← los nueve, el mismo número
 *
 * Sus peldaños 2 y 10 —`3x100 + 12x25` frente a `6x100`, que son literalmente
 * el extremo fraccionado y el extremo continuo de su propia escalera— caen en
 * la MISMA fila. La matriz no podía representar la escalera para la que se
 * construyó. La causa es que `continuity` es un MÁXIMO: los dos tienen un
 * trozo de 100 m, así que los dos puntúan 100/600, y que la mitad del volumen
 * del peldaño 2 vaya en piezas de 25 m no lo ve nadie.
 *
 * Con `1/n_ef` los mismos diez peldaños dan SEIS valores distintos, y la
 * correlación con el orden que él les dio sube de ρ=0,522 a ρ=0,673.
 *
 * No es un caso aislado. Sobre las 328 celdas del catálogo con ≥5 peldaños
 * (9,89 peldaños de media), medido el 2026-08-15 con
 * `scripts/tmp-medir-coordenada-fila.ts`:
 *
 *                                        continuity    1/n_ef
 *   coordenadas distintas por celda         5,54        6,87
 *   celdas con ≤3 coordenadas            74 (22,6%)  43 (13,1%)
 *   celdas con UNA SOLA coordenada           11          11
 *
 * Las once que siguen colapsadas se miraron una a una, y diez de ellas NO son
 * un fallo de la medida sino lo contrario: son sus escaleras de DENSIDAD
 * (bloques 23-32, `10x2'Z4 r=2'` → `r=1'50"` → `r=1'40"` …), donde la forma es
 * idéntica en los diez peldaños y lo que progresa es el descanso. Ahí la
 * coordenada de fila DEBE ser la misma: es una sola fila de la matriz
 * recorriendo otro eje. La undécima (bloque 21, `6x8' / 4x12' / 3x17'` en
 * puerto) sí son formas distintas, pero su notación no anota descanso entre
 * repeticiones, así que el aplanado las funde en un único tramo continuo y las
 * mide todas a 1,000. Eso no lo arregla ninguna coordenada: lo arregla el
 * texto o el parser.
 *
 * Las cifras del contraste contra su orden están en `shapeContinuity`.
 *
 * ── POR QUÉ ESTA Y NO OTRA ──────────────────────────────────────────────────
 * `1/n_ef` y `continuity` son la MISMA FAMILIA de medidas sobre la misma lista
 * de trozos, con distinto exponente. Llamando `s` a la fracción del volumen
 * que aporta cada trozo (Σs = 1):
 *
 *     continuity   = máx(s)      ← solo el trozo mayor           (grado ∞)
 *     1 / n_ef     = Σ s²        ← todos, pesados por su tamaño  (grado 2)
 *     1 / pieces   = 1/N         ← todos, todos igual            (grado 1)
 *
 * Las tres valen 1/n con n trozos iguales y 1 con un trozo continuo. La del
 * grado 2 es la única que ve el REPARTO sin dar a una pieza de 25 m el mismo
 * voto que a una de 400. Y no es una elección libre entre las tres: se cumple
 * siempre `1/N ≤ Σs² ≤ máx(s)`, así que la nueva coordenada queda encajada
 * entre las dos que ya se habían considerado (número de piezas y pieza más
 * larga), coincidiendo con ambas justo donde ambas funcionaban — el caso de
 * piezas iguales, que son **2.246 de los 3.406 entrenos medibles (65,9%)**.
 * Es decir: en dos tercios del catálogo esto no cambia ni un número, y en el
 * tercio restante —las composiciones, la categoría más grande de su
 * histórico— es donde la medida vieja no distinguía.
 *
 * LO QUE NO VE, dicho para que nadie lo descubra tarde: es una medida de
 * REPARTO, no de ORDEN. `3x100 + 12x25` y `3x(100 + 4x25)` tienen los mismos
 * trozos en distinto orden y la misma n_ef — son los peldaños 2 y 6 de su
 * escalera, y esta coordenada los pone en la misma fila. Separarlos exige un
 * tercer eje (el intercalado), que él no ha dictado y que aquí no se inventa.
 *
 * @param amounts tamaños de los trozos en zona, en la unidad del entreno.
 */
export function effectivePieces(amounts: readonly number[]): number {
  let suma = 0;
  let sumaCuadrados = 0;
  for (const x of amounts) {
    if (!(x > 0)) continue;
    suma += x;
    sumaCuadrados += x * x;
  }
  if (sumaCuadrados <= 0) return 0;
  return (suma * suma) / sumaCuadrados;
}

/**
 * LA COORDENADA DE FILA de la matriz de una celda = 1 / `effectivePieces`.
 *
 * Está aquí, y no en `cell-matrix.ts`, por una razón concreta: la continuidad
 * ya la calculaba este módulo y la consumía media docena de sitios. Tener dos
 * funciones llamadas "continuidad" en dos ficheros, con dos fórmulas, es el
 * fallo más caro de este código y ya había CUATRO copias de `pieza más larga /
 * volumen` repartidas (`hardness.ts`, `composition.ts`, `cell-matrix.ts` y
 * `cell-matrix-generator.ts`). Una sola fórmula, en el módulo que mide.
 *
 * ── POR QUÉ `continuity` NO CAMBIA, con los números ──────────────────────────
 * La tentación era sustituir `continuity` por esto y quedarse con un número.
 * Se midió antes de decidir, con el método de la casa (`hardness-validate.ts`:
 * correlación de Spearman entre la medida y el ORDEN QUE ÉL dio a sus
 * escaleras, que es la verdad). Sobre sus **316 escaleras de ≥8 peldaños**,
 * 2026-08-15, `scripts/tmp-medir-coordenada-fila.ts`:
 *
 *                                          continuity   1/n_ef
 *   ρ media, solo la continuidad              0,603      0,635
 *   ρ media, dureza (0,3 dens + 0,7 cont)     0,634      0,654
 *   escaleras perfectas (ρ = 1)                 18         23
 *   escalera a escalera: mejora 157 · empeora 54 · igual 105
 *
 * Es MEJOR, pero por poco y no en todas partes: empeora 54 escaleras suyas. Y
 * el precio de cambiarla sería alto y silencioso: `workouts.continuity` está
 * PERSISTIDA en los 3.406 entrenos medibles del catálogo, la leen doce módulos
 * y ordena escaleras en producción. Cambiar la fórmula sin reescribir la
 * columna deja media biblioteca medida con una vara y media con otra — que es
 * exactamente el aviso que ya lleva escrito `swimPaceSecondsPer100`. Y esos 54
 * empeoramientos son suyos: recalibrar la dureza es una decisión de doctrina,
 * con estos números delante, no un efecto colateral de arreglar la matriz.
 *
 * Si algún día decide cambiarla, el cambio es de UNA línea (`continuity` pasa a
 * ser `shapeContinuity`) más un backfill de la columna: no hay dos fórmulas que
 * reconciliar, porque las dos salen de la misma lista de trozos.
 *
 * Así que conviven dos números y NO son dos definiciones de lo mismo:
 *   · `continuity`      responde «¿cuánto va de una tirada?» — es la DUREZA,
 *                       la mecánica de "juntar los trozos" que él describe.
 *   · `shapeContinuity` responde «¿en cuántos trozos está repartido?» — es la
 *                       COORDENADA de la fila, que tiene que separar formas.
 * Un `1x300 + 12x25` y un `1x300 + 3x100` tienen la misma tirada máxima (la
 * misma dureza por continuidad) y NO son la misma casilla de la matriz.
 */
export function shapeContinuity(amounts: readonly number[]): number {
  const n = effectivePieces(amounts);
  return n > 0 ? 1 / n : 0;
}

/**
 * Zona objetivo de un entreno: la de MAYOR intensidad que aparece. Es la que
 * da nombre a la celda (una sesión "Z4" tiene tramos Z1 de recuperación, pero
 * es una sesión de Z4). Devuelve null si ningún tramo declara zona.
 *
 * LAS RAMPAS TAMBIÉN DECLARAN ZONA (corregido el 2026-08-24). Una `ramp` la
 * declara en `ramp_from`/`ramp_to`, no en `target`, y este recorrido solo
 * miraba `target`: **49 de los 59 entrenos con rampa del catálogo devolvían
 * `null`** (`scripts/tmp-infertargetzone-ciego-rampas.ts`), o sea "este
 * entreno no declara ninguna zona" de un `8’ puerto progresivos PZ3 a PZ6`
 * que declara dos. Se salvaban solo porque los caminos de persistencia pasan
 * `cellZone`; una llamada a secas los daba por no medibles.
 *
 * Se cuenta la MÁS ALTA de las dos puntas, coherente con el resto de la
 * función. En los 59 casos reales eso no mueve ninguna zona ya inferida: o
 * había `null` (49) o la zona etiquetada ya era ≥ la de la rampa (10).
 */
export function inferTargetZone(structure: WorkoutStructure): string | null {
  let best: number | null = null;
  const considerar = (z: string | undefined) => {
    if (typeof z !== "string") return;
    const n = zoneRank(z);
    if (n !== null && (best === null || n > best)) best = n;
  };
  const visit = (steps: readonly Step[]) => {
    for (const s of steps) {
      if (s.children) visit(s.children);
      /* UN DESCANSO NO ES TRABAJO, diga la zona que diga (2026-08-29).
         Este recorrido miraba TODOS los pasos. En sus series de velocidad el
         trabajo no lleva zona —va por salida (`c/2'`) o por esfuerzo
         (`al 100%`)— y la ÚNICA zona escrita es la de la recuperación:

             2x(3x50 c/2') R':3' o 200Z1        casilla Z7 → devolvía Z1
             3x(2x20" al 100% R'=3') R'=5'Z1    casilla Z8 → devolvía Z1
             2x(3'+2'+1' r=1'30) r=3'z1         casilla Z4 → devolvía Z1

         O sea: declaraba SUAVE una sesión de velocidad. Y decidía de verdad,
         porque abajo la cadena es
         `opts.targetZone ?? inferTargetZone(structure) ?? opts.cellZone`:
         al devolver `Z1` en vez de `null`, la inferencia ganaba y la zona de
         la casilla NO llegaba a consultarse. Saltando los descansos devuelve
         `null` y manda la celda, que es lo que el P0-5 quería.

         Medido sobre sus 2.999 peldaños (`source='coach_imported'`):
         **219 (7,3%)** tenían su única zona en un descanso — 70 de
         natación·Z7·genérico, 62 de ciclismo·Z8·genérico, 30 de
         ciclismo·Z8·mantenimiento, 26 de natación·Z7·mantenimiento, 31 más.

         NO es la discusión de «la más alta vs. la dominante por dosis», que él
         derogó el 2026-08-13 y sigue bloqueada esperando su tabla de pesos.
         Ésa se decide sobre pasos de TRABAJO; ésta es anterior. */
      if (s.type === "rest") continue;
      considerar(s.target?.zone);
      if (s.type === "ramp") {
        considerar(s.ramp_from?.zone);
        considerar(s.ramp_to?.zone);
      }
    }
  };
  visit(structure.steps ?? []);
  return best === null ? null : `Z${best}`;
}

/** "Z4" → 4. Devuelve null para cualquier otra cosa. */
function zoneRank(zone: string): number | null {
  const m = /^Z(\d+)$/i.exec(zone.trim());
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

/**
 * ¿Pueden los pasos de TRABAJO sin etiqueta de zona heredar la zona declarada
 * por el caller? (la decisión del coach del 2026-08-05: «la zona de la CELDA
 * alimenta la medida»).
 *
 * El criterio exacto — GUARD DE UNANIMIDAD, conservador a propósito:
 *
 *   1. Sin zona declarada (`cellZone`/`targetZone` en opts) NO hay herencia.
 *      La inferencia sola no basta: heredar la zona "inferida" de un texto
 *      mudo sería fabricar medida de la nada, y una llamada a secas debe
 *      medir exactamente igual que siempre.
 *   2. Se hereda SOLO si TODOS los pasos no-rest del entreno que declaran
 *      zona declaran EXACTAMENTE la del caller (vacuamente cierto si ninguno
 *      declara). Un solo paso de trabajo con OTRA zona — `4x300…Z6` en una
 *      celda Z5 (b69), las rotaciones multi-zona de bici Z6 (b155-164) — y no
 *      se hereda NADA: ahí el texto demuestra que etiqueta lo que quiere
 *      etiquetar, y el paso mudo es genuinamente ambiguo (¿técnica? ¿andamio?
 *      ¿la zona de la celda?). Mejor sin medir que mal medido.
 *   3. Una zona irreconocible (`"suave"`, texto libre) en un paso de trabajo
 *      también bloquea: no podemos verificar la unanimidad.
 *   4. Los `rest` no votan ni heredan (regla dura: un descanso es descanso,
 *      diga lo que diga su zona — el arreglo del P0-1 de ayer no se toca).
 *
 * El guard mira el árbol ENTERO, no solo el grupo de hermanos: un `4x25` mudo
 * anidado junto a un `100Z6` en celda Z7 es igual de ambiguo esté al lado o
 * un nivel más arriba, y la regla global es más fácil de razonar y de
 * auditar en SQL. Verificado contra el catálogo (2026-08-05): bloquea 46
 * filas ambiguas (b69-72, b155-164, b255-260) y desbloquea 434 mudas
 * unánimes (nado Z7 entera, bici Z8 entera, `10+9+…+1'` de carrera Z3…).
 */
function canInheritZone(steps: readonly Step[], declaredZone: string | undefined): boolean {
  if (!declaredZone) return false;
  const declaredRank = zoneRank(declaredZone);
  if (declaredRank === null) return false;
  let unanimous = true;
  const visit = (list: readonly Step[]) => {
    for (const s of list) {
      if (!unanimous) return;
      if (s.type !== "rest") {
        const z = s.target?.zone;
        // zoneRank(z) !== declaredRank cubre a la vez "otra zona" y "zona
        // irreconocible" (null !== número).
        if (typeof z === "string" && zoneRank(z) !== declaredRank) {
          unanimous = false;
          return;
        }
      }
      if (s.children) visit(s.children);
    }
  };
  visit(steps);
  return unanimous;
}

const EMPTY_STEP_SET: ReadonlySet<Step> = new Set<Step>();

/** Dosis de un paso HOJA en la unidad dominante (0 si no la tiene en esa unidad). */
function leafAmount(s: Step, unit: "s" | "m"): number {
  return (unit === "s" ? s.duration_s : s.distance_m) ?? 0;
}

/**
 * Los pasos MUDOS que, pese a la herencia, NO son trabajo: los que miden
 * `ratio` veces o más que la mayor pieza ETIQUETADA de su grupo (ver
 * `MUTE_RECOVERY_SCALE_RATIO`). Devuelve el conjunto de pasos a degradar,
 * identificados por referencia — los `Step` del árbol son objetos únicos.
 *
 * La escala de comparación es LOCAL con caída al ancestro: se usa la mayor
 * pieza etiquetada del propio grupo (mirando su subárbol entero, porque el
 * hermano etiquetado suele estar dentro de un `repeat`: en
 * `3x(2x50 c/2 Z8 + 400)` el `400` es hermano del `2x`, no del `50`), y si el
 * grupo no tiene ninguna, la del grupo que lo contiene. Local y no global
 * porque la recuperación se dimensiona contra la serie que recupera: en un
 * entreno con dos series de escalas distintas, el rodaje de la corta no se
 * juzga contra las piezas de la larga.
 *
 * Sin ninguna pieza etiquetada en todo el árbol (`18x50 c/1'` de nado Z7: todo
 * mudo) NO hay escala contra la que comparar y no se degrada nada — que es lo
 * correcto: ahí el texto no da ningún indicio de que unas piezas sean de otra
 * naturaleza que las demás, y la celda es la única información disponible.
 */
function collectMuteRecovery(
  steps: readonly Step[],
  unit: "s" | "m",
  declaredRank: number,
  ratio: number,
): ReadonlySet<Step> {
  const out = new Set<Step>();
  if (!Number.isFinite(ratio) || ratio <= 0) return out;

  /** Mayor pieza de TRABAJO etiquetada con la zona declarada en este subárbol. */
  const maxLabeled = (list: readonly Step[]): number => {
    let max = 0;
    for (const s of list) {
      if (s.children && s.children.length > 0) {
        max = Math.max(max, maxLabeled(s.children));
        continue;
      }
      if (s.type === "rest") continue;
      const z = s.target?.zone;
      if (typeof z !== "string" || zoneRank(z) !== declaredRank) continue;
      max = Math.max(max, leafAmount(s, unit));
    }
    return max;
  };

  const walk = (group: readonly Step[], inheritedScale: number) => {
    const local = maxLabeled(group);
    const scale = local > 0 ? local : inheritedScale;
    for (const s of group) {
      if (s.children && s.children.length > 0) {
        walk(s.children, scale);
        continue;
      }
      // Un `rest` ya es recuperación y un paso etiquetado no hereda: ninguno
      // de los dos es candidato. Solo los mudos de trabajo.
      if (s.type === "rest" || typeof s.target?.zone === "string") continue;
      const amount = leafAmount(s, unit);
      if (scale > 0 && amount >= scale * ratio) out.add(s);
    }
  };
  walk(steps, 0);
  return out;
}

/**
 * Aplana la estructura a tramos, aplicando las repeticiones. Cada repetición
 * de un `repeat` se expande de verdad (no se multiplica el total) porque el
 * TROZO MÁS LARGO depende de si los tramos son consecutivos o no.
 *
 * NOTA sobre distancia: los tramos en metros (natación, series de carrera por
 * distancia) no se convierten a tiempo — haría falta el ritmo del atleta, que
 * es justo lo que el catálogo NO fija (los peldaños son zona-relativos). Para
 * esos, `measurable` sale false y la dureza se deja sin calcular en vez de
 * inventar un ritmo. Medir la mitad del catálogo bien es mejor que medirlo
 * todo mal.
 */
function flatten(
  steps: readonly Step[],
  targetZone: string,
  unit: "s" | "m",
  out: FlatSegment[],
  workTolerance: number,
  inheritZone: boolean,
  muteRecovery: ReadonlySet<Step>,
  /**
   * Ritmo de referencia en segundos por 100 m. Cuando se conoce, los descansos
   * en TIEMPO dentro de un entreno en METROS dejan de ser incontables: se
   * convierten a su equivalente en metros y la densidad vuelve a ser medible.
   * Ver `measureHardness.swimPaceSecondsPer100`.
   */
  paceSecondsPer100?: number,
  /** Rango mínimo para que una zona ajena sea TRABAJO. Ver `ZONA_AJENA_MINIMA_DE_TRABAJO`. */
  zonaAjenaMinima: number = ZONA_AJENA_MINIMA_DE_TRABAJO,
  /**
   * Duración DERIVADA de un descanso sin medida, en la unidad del entreno.
   * Ver `measureHardness.descansoAbiertoS`. `undefined` = no se ha podido
   * derivar: el descanso corta la racha pero no suma (y la densidad no es
   * fiable).
   */
  descansoAbiertoS?: number,
  /** Reparto de la rampa entre zonas cruzadas. Ver `RAMPA_REPARTO_UNIFORME`. */
  rampaUniforme: boolean = RAMPA_REPARTO_UNIFORME,
): void {
  const targetRankGlobal = zoneRank(targetZone);
  /**
   * ¿Un tramo de dosis conocida y zona `rango` es trabajo en zona, trabajo
   * ajeno o recuperación? Misma regla que para una hoja etiquetada — se
   * factoriza porque los tramos de una rampa la necesitan igual.
   */
  const clasificarPorRango = (rango: number): { inZone: boolean; offZone: boolean } => {
    const inZone =
      targetRankGlobal !== null &&
      rango <= targetRankGlobal &&
      targetRankGlobal - rango <= workTolerance;
    const offZone =
      !inZone &&
      targetRankGlobal !== null &&
      rango !== targetRankGlobal &&
      rango >= zonaAjenaMinima;
    return { inZone, offZone };
  };
  /** Metros que se recorrerían en `seconds` al ritmo dado. */
  const secondsToMeters = (seconds: number): number | null =>
    paceSecondsPer100 && paceSecondsPer100 > 0 ? (seconds * 100) / paceSecondsPer100 : null;
  /** Segundos que cuesta nadar `meters` al ritmo dado. */
  const metersToSeconds = (meters: number): number | null =>
    paceSecondsPer100 && paceSecondsPer100 > 0 ? (meters * paceSecondsPer100) / 100 : null;

  /** Distancia de la última pieza emitida, para derivar el descanso de la salida. */
  let lastAmount = 0;

  for (const s of steps) {
    if (s.type === "repeat" && s.children) {
      const reps = Math.max(1, s.reps ?? 1);
      for (let i = 0; i < reps; i++)
        flatten(s.children, targetZone, unit, out, workTolerance, inheritZone, muteRecovery, paceSecondsPer100, zonaAjenaMinima, descansoAbiertoS, rampaUniforme);
      continue;
    }
    if (s.children && s.children.length > 0) {
      flatten(s.children, targetZone, unit, out, workTolerance, inheritZone, muteRecovery, paceSecondsPer100, zonaAjenaMinima, descansoAbiertoS, rampaUniforme);
      continue;
    }
    // Un entreno se mide ENTERO en su unidad dominante: sumar metros con
    // segundos daría un número sin sentido.
    //
    // PERO un tramo en la OTRA unidad no se puede IGNORAR. `11x1000Z4 r=1'30"`
    // es trabajo en metros con descansos en tiempo — la notación normal del
    // coach. Al saltarse esos descansos, las 11 repeticiones se fusionaban en
    // una sola tirada continua sin recuperación: densidad 1,00 y continuidad
    // 1,00 en el 61% de los entrenos por distancia (536 de 881). Salían como
    // "escaleras planas" cuando en realidad estaban mal medidas.
    //
    // Solución: el tramo en la otra unidad NO suma dosis (no se puede) pero SÍ
    // CORTA la racha, que es su efecto real. Y marca la medida: con la
    // recuperación infravalorada, la densidad deja de ser fiable — la
    // continuidad, que solo depende de dónde se corta, sigue siendo exacta.
    const amount = unit === "s" ? (s.duration_s ?? 0) : (s.distance_m ?? 0);
    const otherUnitAmount = unit === "s" ? (s.distance_m ?? 0) : (s.duration_s ?? 0);
    // EL DESCANSO SIN MEDIDA ROMPE LA CONTINUIDAD — decisión suya, 2026-08-24.
    //
    // `r’:bajada`, `r= bajada`, `10’PZ4/bajada`: descansos de verdad que no son
    // un número. El modelo los admite desde que se quitó el relleno
    // `distance_m = 1` (ver `structure.ts`, caso "rest": DESCANSO ABIERTO), y
    // aquí caían por el `continue` de abajo — se DESCARTABAN. Consecuencia
    // medida: sus `2x(4’ progresivos PZ3 a PZ6)r’:bajada` fundían las dos
    // repeticiones en una sola tirada de 8’ (continuidad 1,000, la de un
    // esfuerzo seguido), y sus `NxT progresivo … r= bajada` fundían las N.
    //
    // El corte NO es opinable: entre dos repeticiones el atleta baja el
    // puerto, y eso no es trabajo continuo. La DURACIÓN sí hace falta y no
    // está en el texto — se DERIVA de `PlannedDuration` (ver
    // `lib/workouts/descanso-derivado.ts`) y entra por `descansoAbiertoS`.
    // Sin ella se hace lo mismo que con cualquier descanso no cuantificado de
    // este módulo: corta la racha, no suma, y la densidad deja de ser fiable.
    //
    // OJO al orden: este bloque va ANTES del `if (amount <= 0)` de la dosis
    // cruzada porque un `rest` abierto no tiene dosis en NINGUNA unidad, y el
    // `continue` de aquel lo perdía.
    if (s.type === "rest" && amount <= 0 && otherUnitAmount <= 0) {
      if (descansoAbiertoS != null && descansoAbiertoS > 0) {
        out.push({ inZone: false, amount: descansoAbiertoS, abierto: true });
      } else {
        out.push({ inZone: false, amount: 0, crossUnit: true, abierto: true });
      }
      continue;
    }
    // LA RAMPA SE REPARTE ENTRE LAS ZONAS QUE ATRAVIESA (decisión suya,
    // 2026-08-24 — ver `RAMPA_REPARTO_UNIFORME`). Una `ramp` no lleva
    // `target.zone`, así que hasta hoy era un paso MUDO: con herencia contaba
    // ENTERA como zona objetivo y sin ella caía ENTERA en la recuperación.
    // Sus 59 entrenos con rampa son todos de `ciclismo · Z6` y en todos la
    // rampa termina en la zona de la celda, así que la primera lectura les
    // daba 480 s de Z6 donde hay 120.
    //
    // Cada tramo se emite como una hoja etiquetada con SU zona, en el orden en
    // que la rampa las recorre: los tramos de zonas inferiores duras cortan la
    // racha igual que cualquier trabajo ajeno (`ZONA_AJENA_MINIMA_DE_TRABAJO`)
    // y el tramo final queda contiguo a lo que venga detrás, que es lo que
    // hace que `2x(4’ …)` y `8’ …` dejen de medir lo mismo.
    /**
     * true cuando la rampa ya ha emitido sus tramos: se salta la emisión de
     * hoja normal, pero NO el bloque de la salida `c/…` de más abajo — el
     * parser puede colgar un `send_off_s` de una rampa
     * (`lib/workouts/parser.ts`, «if (sendOff !== undefined) main.send_off_s»),
     * y esa salida corta la racha igual que en cualquier otra pieza.
     */
    let rampaEmitida = false;
    if (s.type === "ramp" && amount > 0) {
      const de = zoneRank(s.ramp_from?.zone ?? "");
      const a = zoneRank(s.ramp_to?.zone ?? "");
      const unica = de !== null && a !== null ? null : (de ?? a);
      if (de !== null && a !== null) {
        for (const t of tramosDeRampa(amount, de, a, rampaUniforme)) {
          const { inZone, offZone } = clasificarPorRango(t.rango);
          out.push(offZone ? { inZone, amount: t.dosis, offZone: true } : { inZone, amount: t.dosis });
        }
        rampaEmitida = true;
      } else if (unica !== null) {
        // Una rampa con una sola punta reconocible se mide por esa punta: es
        // la única zona que declara. Con NINGUNA, cae al camino de siempre
        // (paso mudo: hereda la zona de la celda o es recuperación).
        const { inZone, offZone } = clasificarPorRango(unica);
        out.push(offZone ? { inZone, amount, offZone: true } : { inZone, amount });
        rampaEmitida = true;
      }
      if (rampaEmitida) {
        lastAmount = amount;
        if (typeof s.send_off_s === "number" && s.send_off_s > 0) {
          out.push({ inZone: false, amount: 0, crossUnit: true });
        }
        continue;
      }
    }
    if (amount <= 0) {
      if (otherUnitAmount > 0) {
        // Con el ritmo conocido, un descanso en tiempo dentro de un entreno en
        // metros SÍ se puede contar: se convierte a los metros que se habrían
        // recorrido. El cociente resultante es idéntico al que daría medirlo
        // todo en segundos (trabajo y descanso escalan por el mismo factor),
        // así que la densidad recuperada es la de verdad, no una aproximación.
        const equivalente = unit === "m" ? secondsToMeters(otherUnitAmount) : null;
        if (equivalente != null && equivalente > 0) {
          out.push({ inZone: false, amount: equivalente });
        } else {
          out.push({ inZone: false, amount: 0, crossUnit: true });
        }
      }
      continue; // sin dosis en ninguna unidad: no es un tramo real
    }
    const zone = s.target?.zone;
    // Un `rest` explícito NUNCA es trabajo, diga la zona que diga. Para el
    // resto, cuenta como trabajo si su zona está a `workTolerance` escalones o
    // menos por debajo de la objetivo (ver DEFAULT_WORK_TOLERANCE: los mixtos).
    //
    // Un paso de trabajo SIN etiqueta de zona (target.zone ausente — puede
    // llevar pct/modificador, como el `al 100%` de bici Z8) hereda la zona
    // declarada por el caller si `canInheritZone` dio permiso (la decisión de
    // la zona de la celda, P0-5). Antes caía a `inZone=false` y contaba como
    // recuperación EN SILENCIO. Un paso con etiqueta que no parsea ("suave")
    // sigue fuera de zona, como siempre — la herencia es solo para los mudos.
    //
    // EXCEPCIÓN a la herencia: un paso mudo desproporcionado frente a las
    // piezas etiquetadas de su grupo es el rodaje entre series, no trabajo
    // (`collectMuteRecovery` / `MUTE_RECOVERY_SCALE_RATIO`). Cae a recuperación
    // como caía antes de la herencia: no suma zona y CORTA la racha.
    const targetRank = zoneRank(targetZone);
    const segRank = typeof zone === "string" ? zoneRank(zone) : null;
    const inZone =
      s.type !== "rest" &&
      (typeof zone !== "string"
        ? inheritZone && !muteRecovery.has(s)
        : segRank !== null &&
          targetRank !== null &&
          segRank <= targetRank &&
          targetRank - segRank <= workTolerance);
    // EL TERCER CUBO. Un tramo de TRABAJO con etiqueta de zona propia que no es
    // la objetivo y está de `ZONA_AJENA_MINIMA_DE_TRABAJO` para arriba no es
    // recuperación: nadie descansa a Z5. Corta la racha igual que un descanso
    // —interrumpe el trabajo en la zona titular— pero no entra en el
    // denominador de la densidad. Los mudos NO entran aquí: sin etiqueta no hay
    // otra zona que declarar, y su caso ya lo resuelven `canInheritZone` y
    // `collectMuteRecovery`.
    const offZone =
      !inZone &&
      s.type !== "rest" &&
      segRank !== null &&
      targetRank !== null &&
      segRank !== targetRank &&
      segRank >= zonaAjenaMinima;
    out.push(offZone ? { inZone, amount, offZone: true } : { inZone, amount });
    lastAmount = amount;
    // La SALIDA de natación (`c/…` → `send_off_s`) lleva el descanso DENTRO
    // del ciclo: se nada la pieza y se ESPERA hasta el siguiente arranque. La
    // convención del repo es que el send-off NO emite paso `rest` (el
    // publicador ya cuenta la salida; un rest extra doblaría el descanso —
    // parser.test.ts «c/ (send_off) NO se confunde con /rest»), así que el
    // corte tiene que ocurrir AQUÍ. Sin él las repeticiones quedaban
    // adyacentes y se fundían: `9x100 Z7 c/4'` medido como 900 m SEGUIDOS a
    // Z7, dureza 1,000 — 74 peldaños de nado (P0-1, revisión 2026-08-05).
    // Ese descanso existe pero NO está cuantificado (depende del ritmo real
    // del atleta): mismo tratamiento que la dosis en la otra unidad — no
    // suma, corta la racha y deja la densidad sin fiar.
    if (typeof s.send_off_s === "number" && s.send_off_s > 0) {
      // Con el ritmo conocido, el descanso que esconde la salida SÍ se puede
      // despejar: es la salida menos lo que cuesta nadar la pieza. Es
      // exactamente la cuenta que ya hace `lib/ai/swim/session-validity.ts`
      // para comprobar el piso de descanso de la zona — el dato estaba al lado
      // y la dureza no lo usaba, así que la densidad de TODA la natación se
      // declaraba no fiable teniendo con qué medirla.
      const nadoS = unit === "m" ? metersToSeconds(lastAmount) : null;
      const descansoS = nadoS == null ? null : s.send_off_s - nadoS;
      const equivalente = descansoS != null && descansoS > 0 ? secondsToMeters(descansoS) : null;
      if (equivalente != null && equivalente > 0) {
        // EL DESCANSO DE UNA PIEZA AJENA ES AJENO. No es una interpretación: el
        // ciclo `C/…` se despeja de la pieza que acaba de nadarse (`lastAmount`),
        // así que es el mismo objeto. Su `6x50Z5 C/1’` en celda Z6 metía 300 m de
        // trabajo Y 341,7 m de este descanso en la recuperación de la Z6 — los
        // 641,7 m que hacían que el descanso relativo de esa fila saliera 2,208
        // en vez de 1,139.
        out.push({
          inZone: false,
          amount: equivalente,
          // Es un DESCANSO aunque su dosis se contabilice en el cubo de la zona
          // ajena: no puede contar como pieza de trabajo (ver `piezasDeTrabajo`).
          ...(offZone ? { offZone: true, descansoDeAjena: true } : {}),
        });
      } else {
        // Sin ritmo, o con una salida que no deja descanso (que es un error de
        // prescripción, no una densidad de 1): se mantiene el comportamiento
        // honesto de cortar la racha sin fingir que se ha medido.
        out.push({ inZone: false, amount: 0, crossUnit: true });
      }
    }
  }
}

/**
 * ¿En qué unidad está escrito este entreno? La del TRABAJO. La natación va
 * siempre en metros y la bici siempre en minutos; carrera mezcla según la zona
 * (ver doctrina §2.7), y algún entreno suelto combina ambas.
 *
 * Los DESCANSOS no votan, y esa es la corrección importante. Comparar metros
 * con segundos no significa nada (son escalas distintas), así que un descanso
 * generoso escrito en tiempo podía "ganar" a un trabajo escrito en metros y
 * arrastrar todo el entreno a la unidad equivocada: entonces el trabajo cae en
 * la otra unidad, no suma nada, `zoneSeconds` sale 0 y el entreno se declara NO
 * MEDIBLE. Medido en el catálogo: 34 filas, todas series por distancia con
 * recuperación larga en tiempo (`3x75 Z7 r=1'30"` → 225 m de trabajo contra
 * 270 s de descanso, `2x(3x100Z8 r=2')R=5'Z1` → 600 m contra 1020 s). Con la
 * unidad tomada del trabajo, la recuperación en la otra unidad sigue tratándose
 * como siempre (no suma dosis pero CORTA la racha, ver `flatten`).
 *
 * Si no hay trabajo cuantificado se mira la estructura entera, para no perder
 * el caso degenerado de un entreno que solo tiene descansos.
 *
 * EXPORTADA porque el parser la necesita para la equivalencia `o`
 * (`R':3' o 200Z1` — ver `resolverEquivalencia` en `lib/workouts/parser.ts`):
 * ahí hay que elegir entre las DOS formas que él escribe del mismo descanso, y
 * la regla es «la que está en la unidad del trabajo». Es literalmente la
 * pregunta que responde esta función, y tener una segunda copia de la regla en
 * el parser es justo el fallo que este módulo lleva avisando en tres sitios.
 */
export function dominantUnit(steps: readonly Step[]): "s" | "m" | null {
  const tally = (workOnly: boolean) => {
    let s = 0;
    let m = 0;
    const visit = (list: readonly Step[], mult: number) => {
      for (const st of list) {
        const k = st.type === "repeat" ? Math.max(1, st.reps ?? 1) : 1;
        if (st.children) visit(st.children, mult * k);
        if (workOnly && st.type === "rest") continue;
        s += (st.duration_s ?? 0) * mult;
        m += (st.distance_m ?? 0) * mult;
      }
    };
    visit(steps, 1);
    return { s, m };
  };

  let { s, m } = tally(true);
  if (s === 0 && m === 0) ({ s, m } = tally(false));
  if (s === 0 && m === 0) return null;
  // Sin escala común entre unidades: gana la que tenga presencia. Si el propio
  // TRABAJO mezcla las dos (raro), el desempate por magnitud sigue siendo
  // arbitrario — pero ya no puede decidirlo un descanso.
  return m > 0 && s === 0 ? "m" : s > 0 && m === 0 ? "s" : m > s ? "m" : "s";
}

/**
 * Mide la dureza de una estructura.
 *
 * - `targetZone` opcional: zona objetivo IMPUESTA por el caller — pisa la
 *   inferencia (así miden el generador de peldaños y las alternativas, que
 *   evalúan candidatos CONTRA la zona de su celda).
 * - `cellZone` opcional: la zona de la CELDA del catálogo
 *   (`workout_blocks.zone` → la pasan los caminos de PERSISTENCIA). NO pisa
 *   la inferencia — un entreno mixto se sigue midiendo contra su zona más
 *   alta, la doctrina de DEFAULT_WORK_TOLERANCE — pero (a) sirve de objetivo
 *   cuando el texto no declara ninguna zona, y (b) habilita la herencia de
 *   zona para pasos de trabajo mudos (`canInheritZone`).
 * - Sin ninguna de las dos, se infiere la zona más alta presente y NO hay
 *   herencia: una llamada a secas mide exactamente igual que siempre.
 */
export function measureHardness(
  structure: WorkoutStructure | null | undefined,
  opts?: {
    targetZone?: string;
    cellZone?: string;
    weights?: HardnessWeights;
    workTolerance?: number;
    /**
     * Umbral de escala a partir del cual un paso mudo deja de heredar y cuenta
     * como recuperación (ver `MUTE_RECOVERY_SCALE_RATIO`). Expuesto para poder
     * recalibrarlo con datos; `Infinity` desactiva el refinamiento.
     */
    muteRecoveryScaleRatio?: number;
    /**
     * Rango mínimo (el número de `Z…`) para que un tramo de TRABAJO en una zona
     * distinta de la objetivo deje de contarse como recuperación. Expuesto para
     * poder recalibrarlo con datos — es un PARÁMETRO DE DOCTRINA, ver
     * `ZONA_AJENA_MINIMA_DE_TRABAJO`. `Infinity` restaura el comportamiento de
     * dos cubos anterior al 2026-08-22.
     */
    zonaAjenaMinimaDeTrabajo?: number;
    /**
     * Ritmo de referencia en SEGUNDOS POR 100 m (p.ej.
     * `level_thresholds.z4_pace_seconds` del nivel de la celda, o el umbral del
     * propio atleta). Sin él, la natación se mide como se ha medido siempre: los
     * descansos en tiempo y el que esconde la salida `c/…` no se pueden sumar,
     * `density` sale inflada a 1,00 y `densityReliable` queda en false, así que
     * la dureza se apoya solo en la continuidad.
     *
     * Con él, esos descansos se convierten a metros equivalentes y **la densidad
     * vuelve a ser medible en natación** — el segundo eje de la dureza, que
     * hasta ahora estaba apagado en toda la disciplina. El cociente que sale es
     * idéntico al de medirlo todo en segundos, porque trabajo y descanso escalan
     * por el mismo factor.
     *
     * OJO: cambia el número de dureza de los entrenos de nado. Pasarlo donde
     * antes no se pasaba REORDENA escaleras. Es intencionado, pero no se puede
     * activar a medias: o todo el catálogo se mide con ritmo o ninguno, o se
     * estarán comparando peldaños medidos con dos varas distintas.
     */
    swimPaceSecondsPer100?: number;
    /**
     * Duración de UN descanso sin medida (`r’:bajada`), en la unidad del
     * entreno. **Es un dato DERIVADO, no suyo**: él escribió «bajada», no «2
     * minutos». Se despeja de `PlannedDuration` de TrainingPeaks con
     * `derivarDescansoAbierto` (`lib/workouts/descanso-derivado.ts`), que
     * también dice cuándo NO se puede despejar — y entonces esto va
     * `undefined` y no se inventa nada.
     *
     * Se aplica a TODOS los descansos abiertos del entreno por igual, que es
     * exactamente el supuesto de la división `residual / huecos` de la que
     * sale. Sus datos lo respaldan: en las siete filas de la familia
     * `NxT progresivo … r= bajada` el residuo cae en 120,0 s por hueco EXACTO.
     *
     * Sin este valor el descanso abierto sigue CORTANDO la racha (eso no es
     * opinable) pero no suma dosis, y `densityReliable` queda en false —
     * `descansosAbiertos` dice cuántos había.
     */
    descansoAbiertoS?: number;
    /**
     * Reparto de la rampa entre las zonas que atraviesa. Ver
     * `RAMPA_REPARTO_UNIFORME`: `false` restaura la convención 50/50 de
     * `session-zone-split.ts`. Es un PARÁMETRO DE DOCTRINA.
     */
    rampaRepartoUniforme?: boolean;
  },
): HardnessMetrics {
  const empty: HardnessMetrics = {
    unit: null,
    densityReliable: false,
    zoneSeconds: 0,
    recoverySeconds: 0,
    offZoneSeconds: 0,
    longestBoutSeconds: 0,
    pieces: 0,
    piezasDeTrabajo: 0,
    descansosAbiertos: 0,
    recoveryDerivedSeconds: 0,
    density: 0,
    continuity: 0,
    effectivePieces: 0,
    shapeContinuity: 0,
    hardness: 0,
    measurable: false,
  };
  if (!structure || !Array.isArray(structure.steps) || structure.steps.length === 0) return empty;

  // Prioridad del objetivo: la imposición del caller > lo que el texto declara
  // > la celda como último recurso (un texto totalmente mudo en una celda
  // conocida — el corazón del P0-5). La celda NUNCA pisa la inferencia.
  const targetZone = opts?.targetZone ?? inferTargetZone(structure) ?? opts?.cellZone ?? null;
  if (!targetZone) return empty;

  const unit = dominantUnit(structure.steps);
  if (!unit) return empty;

  // La herencia se evalúa contra la zona DECLARADA por el caller (celda u
  // objetivo impuesto), nunca contra la inferida — ver canInheritZone.
  const declaredZone = opts?.cellZone ?? opts?.targetZone;
  const inheritZone = canInheritZone(structure.steps, declaredZone);
  // Con herencia, `canInheritZone` ya garantizó que la zona declarada parsea.
  const declaredRank = declaredZone ? zoneRank(declaredZone) : null;

  // Los pasos mudos demasiado grandes para ser trabajo. Solo tiene sentido
  // buscarlos cuando HAY herencia: sin ella los mudos ya son recuperación, así
  // que este refinamiento no puede alterar ninguna medida que la decisión de
  // la zona de la celda no hubiera cambiado antes.
  const muteRecovery: ReadonlySet<Step> =
    inheritZone && declaredRank !== null
      ? collectMuteRecovery(
          structure.steps,
          unit,
          declaredRank,
          opts?.muteRecoveryScaleRatio ?? MUTE_RECOVERY_SCALE_RATIO,
        )
      : EMPTY_STEP_SET;

  const flat: FlatSegment[] = [];
  flatten(
    structure.steps,
    targetZone,
    unit,
    flat,
    opts?.workTolerance ?? DEFAULT_WORK_TOLERANCE,
    inheritZone,
    muteRecovery,
    opts?.swimPaceSecondsPer100,
    opts?.zonaAjenaMinimaDeTrabajo ?? ZONA_AJENA_MINIMA_DE_TRABAJO,
    opts?.descansoAbiertoS,
    opts?.rampaRepartoUniforme ?? RAMPA_REPARTO_UNIFORME,
  );
  if (flat.length === 0) return empty;

  let zoneSeconds = 0;
  let recoverySeconds = 0;
  let offZoneSeconds = 0;
  let pieces = 0;
  let longestBout = 0;
  let currentBout = 0;
  let hasCrossUnit = false;
  let descansosAbiertos = 0;
  let recoveryDerivedSeconds = 0;
  // Racha de TRABAJO (en zona o en zona ajena dura), para `piezasDeTrabajo`.
  // Corre en paralelo a la racha en zona y solo la cortan los descansos.
  let piezasDeTrabajo = 0;
  let enTrabajo = false;
  // La lista de trozos, para poder resumirla de las DOS maneras que hacen falta
  // (el máximo → `continuity`; el reparto → `effectivePieces`). Es la misma
  // lista: dos estadísticos de un solo conjunto de objetos, no dos medidas
  // paralelas que puedan divergir.
  const bouts: number[] = [];
  for (const seg of flat) {
    if (seg.abierto) descansosAbiertos += 1;
    if (seg.crossUnit) {
      // Dosis en la otra unidad: no suma, pero corta la racha (es un descanso
      // real). Deja la recuperación infravalorada → la densidad no es fiable.
      hasCrossUnit = true;
      if (currentBout > 0) bouts.push(currentBout);
      currentBout = 0;
      enTrabajo = false;
      continue;
    }
    if (seg.inZone) {
      if (currentBout === 0) pieces += 1;
      if (!enTrabajo) {
        piezasDeTrabajo += 1;
        enTrabajo = true;
      }
      currentBout += seg.amount;
      zoneSeconds += seg.amount;
      if (currentBout > longestBout) longestBout = currentBout;
    } else if (seg.offZone) {
      // Trabajo en otra zona dura: NO es recuperación (ver
      // `ZONA_AJENA_MINIMA_DE_TRABAJO`) y por tanto NO corta la pieza de
      // trabajo — sí corta la racha EN ZONA, que es otra cosa. Un
      // `5’ prog PZ4-PZ5` seguido de nada es UNA pieza de trabajo, no dos.
      offZoneSeconds += seg.amount;
      if (seg.descansoDeAjena) {
        enTrabajo = false;
      } else if (!enTrabajo) {
        piezasDeTrabajo += 1;
        enTrabajo = true;
      }
      if (currentBout > 0) bouts.push(currentBout);
      currentBout = 0;
    } else {
      // RECUPERACIÓN de verdad: corta la racha en zona Y la pieza de trabajo.
      recoverySeconds += seg.amount;
      if (seg.abierto) recoveryDerivedSeconds += seg.amount;
      if (currentBout > 0) bouts.push(currentBout);
      currentBout = 0; // el descanso corta la racha
      enTrabajo = false;
    }
  }
  if (currentBout > 0) bouts.push(currentBout);

  if (zoneSeconds <= 0) return empty;

  const total = zoneSeconds + recoverySeconds;
  const density = total > 0 ? zoneSeconds / total : 0;
  const continuity = longestBout / zoneSeconds;
  const w = opts?.weights ?? DEFAULT_HARDNESS_WEIGHTS;
  // Con descansos en la otra unidad la densidad está inflada (falta la
  // recuperación que no se pudo sumar). En ese caso la dureza se apoya SOLO en
  // la continuidad, que sí es exacta porque solo depende de dónde se corta.
  // Mentir con un número redondo sería peor que apoyarse en lo que sí se sabe.
  const densityReliable = !hasCrossUnit;
  const wSum = densityReliable ? w.density + w.continuity : w.continuity;
  const hardness =
    wSum > 0
      ? ((densityReliable ? density * w.density : 0) + continuity * w.continuity) / wSum
      : 0;

  return {
    unit,
    densityReliable,
    zoneSeconds,
    recoverySeconds,
    offZoneSeconds,
    longestBoutSeconds: longestBout,
    pieces,
    piezasDeTrabajo,
    descansosAbiertos,
    recoveryDerivedSeconds,
    density,
    continuity,
    effectivePieces: effectivePieces(bouts),
    shapeContinuity: shapeContinuity(bouts),
    hardness,
    measurable: true,
  };
}

/**
 * Dureza en la escala 1-10 que usa el coach (el índice del peldaño). Útil
 * para situar un entreno de referencia: "esto es un peldaño ~7".
 */
export function hardnessToRung(hardness: number): number {
  const clamped = Math.min(1, Math.max(0, hardness));
  return Math.min(10, Math.max(1, Math.round(clamped * 9) + 1));
}
