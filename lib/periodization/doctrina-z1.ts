/**
 * doctrina-z1.ts — LOS PARÁMETROS DE DOCTRINA DE LA ZONA 1, en un solo sitio.
 *
 * La Z1 es la zona que el entrenador más prescribe y la que la app menos
 * conocía. El diseño que la midió está en `docs/diseno/Z1-rodajes-faciles.md`;
 * este fichero es lo que quedó CABLEADO de las decisiones que él tomó sobre
 * aquella medición (encuesta 2026-08-29). Cada número lleva su población al
 * lado, y ninguno se recalibra sin él.
 *
 * ── LA IDEA QUE ORDENA TODO ────────────────────────────────────────────────
 * «Un regenerativo y una salida larga no son el mismo entreno aunque los dos
 * digan Z1.» La FUNCIÓN es lo que los separa — y va como PARÁMETRO DEL ENCARGO,
 * nunca como columna de la matriz. La columna de la matriz es el OBJETIVO, y
 * los cinco objetivos son cabeceras literales de su Excel
 * (`docs/specs/autoria-directa-entrenador/diff-excel-vs-bd.md`): meter
 * `rodaje_facil` ahí sería mezclar su vocabulario con el nuestro.
 *
 * Las cuatro funciones ya existían en el código (`BaseFunction`,
 * session-objective.ts) y se perdían al bajar al catálogo porque no están en
 * `objectives`. No había que inventarlas: había que dejar de tirarlas.
 *
 * ── QUÉ CONSUME LAS FUNCIONES (para que no vuelvan a ser decorado) ─────────
 *   1. El TOPE DE CONTINUIDAD (`topeContinuidadZ1`) — su tirón sin partir
 *      depende de la función: «un rodaje suave admite más continuo que una
 *      sesión con intención».
 *   2. La ZONA DE LA SESIÓN LARGA (`ZONA_PREFERIDA_SESION_LARGA`).
 *
 * ── CORPUS DE REFERENCIA ───────────────────────────────────────────────────
 * Dos temporadas suyas (`historico-tp/{y2425,y2526}/workouts.csv`), 896
 * prescripciones tras quitar las 63 filas `GRUPO` —sesiones del club escritas
 * por el ATLETA, en otra notación— y los 140 autotítulos del reloj sin texto.
 * Reproducible: `scripts/eval/_z1-continuidad-por-funcion.ts` y
 * `scripts/eval/_z1-tension-z1-z2.ts` (archivo 2026-10-11-scripts-temporales).
 */

import type { BaseFunction } from "./session-objective";

/* ========================================================================== */
/* 1 · Tope de continuidad POR FUNCIÓN                                        */
/* ========================================================================== */

/**
 * PARÁMETRO DE DOCTRINA · el tirón más largo SIN PARTIR que admite una sesión
 * de Z1, por disciplina y por función. `null` = sin tope: el continuo largo es
 * la forma normal de esa disciplina.
 *
 * ── POR QUÉ HAY TOPE EN NATACIÓN Y NO EN BICI NI CARRERA ───────────────────
 * No es una asimetría elegida: está medida, y es de él.
 *   · BICI — 83 de sus 87 sesiones de Z1 son un número de minutos y nada más.
 *     La continuidad ES la sesión. Un tope de continuidad aquí sería el tope de
 *     volumen con otro nombre.
 *   · CARRERA — igual: 51/51 de sus rodajes fáciles medibles van sin partir.
 *   · NATACIÓN — aquí sí se parte. Su tirón más largo en dos temporadas es de
 *     **1.200 m** (`3x1200`, 2024-08-21); el segundo, 1.000 m. El catálogo
 *     escribía 4.800 m de un tirón en el N10: **4× su máximo**, y esa cifra no
 *     la escribió ningún generador sino una migración de siembra
 *     (`20260625180000_families_z1_z2_aerobic_base.sql`).
 *
 * ── LA POBLACIÓN, CELDA A CELDA (y dónde NO se rellena) ────────────────────
 * Con los nombres del enum del código, no con vocabulario nuevo:
 * ```
 * NATACIÓN   base_aerobica  n=46 sesiones (7 con continuidad medible)  máx 1.200 m
 *            salida_larga   n=0                                        SIN POBLACIÓN
 *            recuperacion   n=0                                        SIN POBLACIÓN
 *            [activacion]   n=18 sesiones (3 medibles)                 máx   400 m  ← n=3
 * BICI       base_aerobica  n=83 (máx 210 min)  ·  recuperacion n=4  ·  salida_larga n=0
 * CARRERA    base_aerobica  n=51 (máx 70 min)   ·  salida_larga n=5 (máx 75 min)
 *            recuperacion   n=18 (máx 60 min)   ·  [activacion] n=5
 * ```
 *
 * **Solo se cablea la celda que tiene población: natación · base_aerobica.** El
 * 400 m de la activación sale de TRES sesiones medibles — es la dirección que
 * él describe (menos continuo cuando hay intención), pero tres casos no son una
 * ley, así que se deja documentado y NO se aplica. Las celdas sin población se
 * dejan vacías a propósito: heredan el tope general de la disciplina, que es lo
 * honesto cuando no hay nada medido debajo.
 *
 * > **`activacion` va entre corchetes porque NO es una `BaseFunction`.** Su
 * > corpus la tiene (18 sesiones de nado y 5 de carrera, más 10 como cabeza de
 * > una sesión dura) y el enum del código no: en su lugar hay `tecnica`, que
 * > nunca se devuelve. Las cuatro del código y las cuatro de su corpus no son
 * > las mismas cuatro. Eso es una decisión suya, no un hueco que rellenar aquí.
 *
 * Censo de trozos con objetivo Z1 explícito en TODO su corpus de nado (no solo
 * las sesiones tituladas Z1): 40 trozos en 15 sesiones — p50 100 m, p90 600 m,
 * máximo real 1.200 m. El 17,5 % pasa de 400 m.
 */
export const TOPE_CONTINUIDAD_Z1: Readonly<
  Record<string, Partial<Record<BaseFunction, { readonly cap: number; readonly unidad: "m" | "s"; readonly n: number; readonly fuente: string }>>>
> = {
  natacion: {
    base_aerobica: {
      cap: 1200,
      unidad: "m",
      n: 46,
      fuente: "su tirón más largo en dos temporadas (3x1200, 2024-08-21); n=46 sesiones, 7 medibles",
    },
  },
  // Bici y carrera: sin entrada. El continuo largo es su forma normal (83/87 y
  // 51/51 sin partir) y un tope aquí no describiría nada suyo.
  ciclismo: {},
  carrera: {},
};

/**
 * Tope de continuidad para una coordenada de Z1. `null` = sin tope doctrinal.
 *
 * La función es un PARÁMETRO: sin ella se aplica el tope de `base_aerobica`,
 * que es la función mayoritaria (46 de las 64 sesiones de Z1 de nado). Así una
 * llamada que todavía no sepa la función no se queda sin ley — se queda con la
 * ley del caso más común, que es el comportamiento seguro.
 */
export function topeContinuidadZ1(
  disciplina: string,
  unidad: "m" | "s",
  funcion?: BaseFunction | null,
): { cap: number; fuente: string } | null {
  const porFuncion = TOPE_CONTINUIDAD_Z1[disciplina];
  if (!porFuncion) return null;
  const entrada = (funcion && porFuncion[funcion]) ?? porFuncion.base_aerobica;
  if (!entrada || entrada.unidad !== unidad) return null;
  return { cap: entrada.cap, fuente: entrada.fuente };
}

/* ========================================================================== */
/* 2 · La zona de la sesión LARGA de la semana                                */
/* ========================================================================== */

/**
 * PARÁMETRO DE DOCTRINA · qué zona aeróbica prefiere la sesión LARGA de la
 * semana. **Decisión del entrenador (2026-08-29): «la larga es Z1».**
 *
 * ── LO QUE HABÍA, Y POR QUÉ ERA AL REVÉS ───────────────────────────────────
 * `buildWeekSchedule` marcaba la larga con `aerobic.find(Z2) ?? aerobic[0]`:
 * prefería Z2 y solo caía a Z1 si no había ninguna Z2 en la semana.
 *
 * ── LA MEDICIÓN ────────────────────────────────────────────────────────────
 * Sesión MÁS LARGA de cada semana con 2+ sesiones, por la zona de su título:
 * ```
 * BICI     64 semanas   Z1: 15   ·   Z2 pura: 0   ·   sin zona en el título: 29
 * CARRERA  65 semanas   Z1:  9   ·   Z2 pura: 0   ·   sin zona en el título: 25
 * ```
 * En **129 semanas la más larga NUNCA es una Z2 pura**. Entre las que sí llevan
 * zona escrita, la Z1 es la primera en bici (15 de 35 = 43 %) y la primera
 * también en carrera (9 de 40 = 23 %). El motor prefería exactamente la zona
 * que no gana nunca.
 *
 * ── HONESTIDAD SOBRE EL DATO ───────────────────────────────────────────────
 * El 45 % de las semanas de bici y el 38 % de las de carrera tienen su sesión
 * más larga SIN zona en el título — no se puede saber qué eran. La conclusión
 * se sostiene igualmente: la preferencia por Z2 no tiene ni un caso a favor.
 */
export const ZONA_PREFERIDA_SESION_LARGA = "Z1" as const;

/**
 * Orden de preferencia de zona aeróbica para la sesión larga. La segunda es el
 * respaldo cuando la semana no trae ninguna sesión de la primera.
 */
export const ORDEN_ZONA_SESION_LARGA: readonly string[] = [ZONA_PREFERIDA_SESION_LARGA, "Z2"];

/* ========================================================================== */
/* 3 · Duración típica de la sesión aeróbica (Z1 vs Z2)                       */
/* ========================================================================== */

/**
 * PARÁMETRO DE DOCTRINA · duración típica RELATIVA de una sesión de cada zona
 * aeróbica. Lo consume `aerobicSessionWeightFor` (foto-fill.ts) para convertir
 * «% de TIEMPO de la metodología» en «nº de SESIONES de la semana»:
 * `sesiones ∝ tiempo / duración típica`.
 *
 * ── LA PREMISA VIEJA, Y QUE SÍ ESTÁ REFUTADA ───────────────────────────────
 * El valor de siempre (Z1 11,25 · Z2 70) dice que **una sesión de Z2 dura 6,2×
 * lo que una de Z1**. Medido en su corpus, mediana contra mediana:
 * ```
 * NATACIÓN  Z1 52 min (n=64)  vs  Z2 56 min (n=12)   →  1,08×
 * CARRERA   Z1 45 min (n=79)  vs  Z2 41 min (n= 2)   →  0,91×
 * BICI      Z1 90 min (n=87)  vs  Z2 60 min (n= 2)   →  0,67×
 * ```
 * En las tres disciplinas sus sesiones de Z1 y de Z2 duran lo mismo, y en bici
 * la de Z1 es MÁS LARGA. El 6,2× no describe nada suyo.
 *
 * ── Y AUN ASÍ EL VALOR NO SE CAMBIA. POR QUÉ ───────────────────────────────
 * Porque sustituirlo por lo medido empeora el motor, y esto se ve con la
 * aritmética del propio módulo. Con el reparto de referencia (Z1 18 % · Z2 70 %
 * del tiempo aeróbico), la razón de SESIONES que sale es `pct / duración`:
 * ```
 * hoy (6,2×)          Z1 : Z2  =  1,60 : 1     ← el motor de hoy
 * con lo medido (1×)  Z1 : Z2  =  0,26 : 1     ← Z2 mayoritaria
 * su corpus           Z1 : Z2  = 14,4  : 1     ← 230 sesiones de Z1 contra 16 de Z2
 * ```
 * El valor de hoy se queda 9× corto; el «corregido» se iría 55× al otro lado y
 * produciría semanas con más Z2 que Z1, que es justo lo contrario de lo que él
 * escribe. **Aplicar la medición aquí haría el motor seis veces menos parecido
 * a su práctica.**
 *
 * ── DÓNDE ESTÁ DE VERDAD LA AVERÍA ─────────────────────────────────────────
 * En el reparto de TIEMPO, no en la duración. Para que 18/70 y 14,4:1 fuesen
 * compatibles, una sesión de Z2 tendría que durar **56×** una de Z1 — absurdo.
 * Lo que no encaja es `REFERENCE_AEROBIC_PCT` (Z1 18 · Z2 70): él pone el
 * tiempo fácil en Z1, no en Z2. Cambiar ESO es una decisión suya sobre la
 * metodología de referencia, no un ajuste de esta tabla, y por eso se queda
 * escrito aquí y sin tocar.
 *
 * Con `n=2` en la Z2 pura de bici y de carrera, además, el 0,67 y el 0,91 no
 * son base para doctrina ninguna. Se dejan medidos, con su población delante.
 *
 * ── 21-OCT-2026: ÉL DECIDIÓ EL REPARTO, ESTA TABLA SIGUE IGUAL ─────────────
 * El rodaje pasa a Z1 (zonas de Cejuela; migración 20261021130000): Cejuela
 * base queda en Z1 70 · Z2 18 del tiempo. Con esta tabla sin tocar, la razón
 * de SESIONES pasa a `(70/11,25) : (18/70)` = **24 : 1** (antes 1,6 : 1; su
 * corpus, 14,4 : 1). Ahora se pasa por el otro lado, pero 1,7× y no 9×. Lo que
 * ya no se sostiene es la LECTURA de la tabla («una de Z2 dura 6,2× una de
 * Z1»): ahora el largo está en Z1. Con duraciones iguales (lo medido) saldría
 * 3,9 : 1; para clavar su 14,4 : 1 haría falta Z2/Z1 ≈ 3,7. Es un parámetro
 * suyo y se queda como está hasta que él lo fije.
 */
export const DURACION_TIPICA_SESION_AEROBICA: Readonly<Record<string, number>> = {
  Z1: 11.25,
  Z2: 70,
};

/**
 * Ratio medido de duración de sesión Z2/Z1 en su corpus, por disciplina, con la
 * población de Z2 pura que lo sostiene. **No se aplica** (ver el porqué en
 * `DURACION_TIPICA_SESION_AEROBICA`): está aquí para que el número esté a la
 * vista cuando él decida, y para que ningún agente lo vuelva a medir de cero.
 */
export const RATIO_MEDIDO_DURACION_Z2_SOBRE_Z1: Readonly<
  Record<string, { readonly ratio: number; readonly nZ1: number; readonly nZ2: number }>
> = {
  natacion: { ratio: 1.08, nZ1: 64, nZ2: 12 },
  carrera: { ratio: 0.91, nZ1: 79, nZ2: 2 },
  ciclismo: { ratio: 0.67, nZ1: 87, nZ2: 2 },
};
