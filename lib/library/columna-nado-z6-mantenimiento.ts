/**
 * Sin consumidor en producción a 2026-10-11: se conserva porque es el registro
 * verificable de los 70 peldaños sembrados el 2026-08-10 en los bloques 135–141
 * (su script de siembra está archivado) y su test les pasa la ley dura en cada
 * `npm test`; si alguien los toca en la base, aquí está contra qué comparar.
 *
 * La columna `natación × Z6 × mantenimiento` — peldaños propuestos para N1–N7.
 *
 * CONTEXTO. La familia "Mantenimiento · Natación Z6" tiene los diez niveles
 * creados, pero solo N8, N9 y N10 tienen escalera (10 peldaños cada uno, mano
 * del entrenador). N1–N7 están vacíos: cero `workouts`, sin `structure` y sin
 * más dato que la dosis de zona declarada en
 * `20260620160000_zone_volume_backfill.sql`. Este módulo es la propuesta de
 * esos 70 peldaños, CALCADA del molde de la propia columna (N8/N9/N10) según
 * la ley del detector — «si existe molde de Borja para esa mecánica, se CALCA,
 * no se extrapola de principios»
 * (docs/specs/autoria-directa-entrenador/doctrina-escalera.md §5.bis).
 *
 * El razonamiento completo, la dosis de cada nivel y las dudas abiertas están
 * en `docs/specs/autoria-directa-entrenador/cierre-columna-nado-z6-mantenimiento.md`.
 * Aquí vive lo que el código puede verificar; la siembra la hace
 * `scripts/seed-columna-nado-z6-mantenimiento.ts` (archivo 2026-10-11-scripts-versionados).
 *
 * POR QUÉ EN `lib/` Y NO SUELTO EN EL SCRIPT: la gramática del molde es una
 * ley comprobable (tope de 100 m continuos en nado Z6, <30 repeticiones,
 * escalón v1–v3 → v4–v10 y meseta, remate sin continuo) y aquí tiene test
 * colocado que la corre sobre los 70 peldaños en cada `npm test`. En el script
 * solo queda hablar con la base de datos.
 */

/** Peldaños de un nivel, en orden de `variation_index` 1..10. */
export interface NadoZ6Level {
  /** N del nivel (`athlete_levels.n`). */
  level: number;
  /** Dosis nominal de Z6 del nivel, en metros. Ver §2 del doc. */
  doseMeters: number;
  /**
   * Segundos de zona declarados por el entrenador para esta celda
   * (`workout_blocks.zone_volume_seconds`), con el SUELO de su columna gemela
   * de carrera aplicado a N1–N2. Documenta de dónde sale `doseMeters`.
   */
  declaredZoneSeconds: number;
  /** true si `declaredZoneSeconds` es el suelo prestado, no el valor de la tabla. */
  flooredFromTwin: boolean;
  /** Los diez peldaños, en orden. */
  rungs: readonly string[];
}

/*
 * `NADO_Z6_MAX_BOUT_M` (§2.1) y `MAX_REPS` (§2.2, hoy `REPETICIONES_MAXIMAS` de la ley dura) vivían TAMBIÉN aquí, con los
 * mismos valores que en `nado-z6-ladder-law.ts` y sin un solo lector: ni este
 * módulo, ni su test, ni `scripts/seed-columna-nado-z6-mantenimiento.ts` (archivo 2026-10-11-scripts-versionados) los
 * importaban nunca (comprobado 2026-08-18 con una búsqueda por nombre en todo
 * el repo). Se han quitado de aquí. La ley vive en `nado-z6-ladder-law.ts`, que
 * es quien de verdad la aplica (`checkLadderLaw`), y una doctrina escrita dos
 * veces diverge en cuanto él recalibre una de las dos.
 */

/**
 * Los siete niveles huérfanos. Comillas de minutos tipográficas (’) y de
 * segundos rectas ("), como en los peldaños del entrenador de N8–N10.
 *
 * Ritmos de salida (`C/…`) calcados POR NIVEL de su columna hermana
 * `natación × Z6 × desarrollo_activar` (bloques 105–111), que sí tiene los
 * diez niveles escritos:
 *   N1–N4  →  100 C/2’15 · 50 C/1’30 · 25 C/45"   (75 C/2’, interpolado)
 *   N5–N6  →  100 C/2’   · 50 C/1’15 · 25 C/40"   (75 C/1’40, interpolado)
 *   N7     →  100 C/1’50 · 50 C/1’   · 25 C/30"   (75 C/1’25, interpolado)
 */
/**
 * La escalera de los tres niveles de 250 m — N1, N2 y N3 la comparten LITERAL.
 *
 * Decisión del entrenador (2026-08-10). Las tres celdas declaran la misma dosis
 * y usan los mismos ritmos de salida (el tramo N1–N4 de su columna hermana
 * `desarrollo_activar`), así que no hay NADA que distinga un nivel de otro:
 * tres escaleras distintas serían una diferenciación fingida. Sus dos columnas
 * hermanas de nado Z6 hacen exactamente esto (activar repite serie en N1–N4,
 * progresión en N1–N3), y el vocabulario de la semántica tiene flag para
 * declararlo sin mentir: `serie_identica_niveles`.
 *
 * Cada peldaño es el que mejor calcaba su posición del molde entre las tres
 * escaleras que hubo antes de unificar:
 *   v1 · tres tramos 50 → 25 → cola Z5, como el molde   v2 · bloques 2x(50s + 25s)
 *   v3 · bloques con los 50 mandando                     v4 · 100 → 50 → 25 en tres tramos
 *   v5 · el sándwich invertido del v4                    v6 · Nx(100 + 25s)
 *   v7 · el combo completo 100/50/25                     v8 · solo 100 y 50, sin 25
 *   v9 · 2x100 + cola corta, ya con el descanso subido    v10 · 2x100 + cola de 50
 * El macro-descanso se mantiene en 100 hasta el v8 y sube a 150 en v9–v10: la
 * misma forma que el molde (constante en el medio, un escalón al final).
 */
const ESCALERA_250: readonly string[] = [
  '2x50Z6 C/1’30 R=100Z1 + 4x25Z6 C/45" R=100Z1 + 1x50Z5 C/1’30',
  '2x(1x50Z6 C/1’30 + 3x25Z6 C/45")R=100Z1',
  '2x(2x50Z6 C/1’30 + 1x25Z6 C/45")R=100Z1',
  '1x100Z6 C/2’15 R=100Z1 + 2x50Z6 C/1’30 R=100Z1 + 2x25Z6 C/45"',
  '2x50Z6 C/1’30 R=100Z1 + 1x100Z6 C/2’15 R=100Z1 + 2x25Z6 C/45"',
  '2x(1x100Z6 C/2’15 + 1x25Z6 C/45")R=100Z1',
  '1x100Z6 C/2’15 + 1x50Z6 C/1’30 + 2x25Z6 C/45" R=100Z1 + 1x50Z6 C/1’30',
  "1x100Z6 C/2’15 + 1x50Z6 C/1’30 R=100Z1 + 2x50Z6 C/1’30",
  '2x100Z6 C/2’15 R=150Z1 + 2x25Z6 C/45"',
  "2x100Z6 C/2’15 R=150Z1 + 1x50Z6 C/1’30",
];

export const NADO_Z6_MANTENIMIENTO_LEVELS: readonly NadoZ6Level[] = [
  {
    level: 1,
    doseMeters: 250,
    declaredZoneSeconds: 180,
    flooredFromTwin: true,
    rungs: ESCALERA_250,
  },
  {
    level: 2,
    doseMeters: 250,
    declaredZoneSeconds: 180,
    flooredFromTwin: true,
    rungs: ESCALERA_250,
  },
  {
    level: 3,
    doseMeters: 250,
    declaredZoneSeconds: 180,
    flooredFromTwin: false,
    rungs: ESCALERA_250,
  },
  {
    level: 4,
    doseMeters: 350,
    declaredZoneSeconds: 240,
    flooredFromTwin: false,
    rungs: [
      '2x50Z6 C/1’30 R=100Z1 + 6x25Z6 C/45" R=100Z1 + 2x50Z5 C/1’30',
      '2x(2x50Z6 C/1’30 + 3x25Z6 C/45")R=150Z1',
      '2x(3x50Z6 C/1’30 + 1x25Z6 C/45")R=150Z1',
      '2x100Z6 C/2’15 R=150Z1 + 1x50Z6 C/1’30 R=100Z1 + 4x25Z6 C/45"',
      '2x50Z6 C/1’30 R=150Z1 + 2x100Z6 C/2’15 R=150Z1 + 2x25Z6 C/45"',
      '2x(1x100Z6 C/2’15 + 3x25Z6 C/45")R=150Z1',
      '2x(1x100Z6 C/2’15 + 1x50Z6 C/1’30 + 1x25Z6 C/45")R=150Z1',
      '3x(1x100Z6 C/2’15)R=150Z1 + 2x25Z6 C/45"',
      '2x(1x100Z6 C/2’15 + 1x50Z6 C/1’30)R=200Z1 + 2x25Z6 C/45"',
      "2x(1x100Z6 C/2’15 + 1x75Z6 C/2’)R=200Z1",
    ],
  },
  {
    level: 5,
    doseMeters: 400,
    declaredZoneSeconds: 300,
    flooredFromTwin: false,
    rungs: [
      '2x50Z6 C/1’15 R=100Z1 + 8x25Z6 C/40" R=100Z1 + 2x50Z5 C/1’15',
      '2x(2x50Z6 C/1’15 + 4x25Z6 C/40")R=150Z1',
      "2x(4x50Z6 C/1’15)R=150Z1",
      '2x100Z6 C/2’ R=150Z1 + 2x50Z6 C/1’15 R=100Z1 + 4x25Z6 C/40"',
      "2x50Z6 C/1’15 R=150Z1 + 2x100Z6 C/2’ R=150Z1 + 2x50Z6 C/1’15",
      '2x(1x100Z6 C/2’ + 4x25Z6 C/40")R=150Z1',
      '2x(1x100Z6 C/2’ + 1x50Z6 C/1’15 + 2x25Z6 C/40")R=150Z1',
      "2x(1x100Z6 C/2’ + 2x50Z6 C/1’15)R=150Z1",
      '2x(1x100Z6 C/2’ + 1x75Z6 C/1’40 + 1x25Z6 C/40")R=200Z1',
      "2x(2x100Z6 C/2’)R=200Z1",
    ],
  },
  {
    level: 6,
    doseMeters: 500,
    declaredZoneSeconds: 360,
    flooredFromTwin: false,
    rungs: [
      '2x50Z6 C/1’15 R=150Z1 + 12x25Z6 C/40" R=100Z1 + 2x50Z5 C/1’15',
      '2x(2x50Z6 C/1’15 + 6x25Z6 C/40")R=200Z1',
      '3x(3x50Z6 C/1’15 + 1x25Z6 C/40")R=200Z1',
      '3x100Z6 C/2’ R=200Z1 + 2x50Z6 C/1’15 R=150Z1 + 4x25Z6 C/40"',
      "2x50Z6 C/1’15 R=200Z1 + 3x100Z6 C/2’ R=200Z1 + 2x50Z6 C/1’15",
      '3x(1x100Z6 C/2’ + 3x25Z6 C/40")R=200Z1',
      '3x(1x100Z6 C/2’ + 1x50Z6 C/1’15 + 1x25Z6 C/40")R=200Z1',
      "3x(1x100Z6 C/2’ + 1x50Z6 C/1’15)R=200Z1",
      '2x(2x100Z6 C/2’ + 2x25Z6 C/40")R=250Z1',
      "2x(2x100Z6 C/2’ + 1x50Z6 C/1’15)R=250Z1",
    ],
  },
  {
    level: 7,
    doseMeters: 600,
    declaredZoneSeconds: 420,
    flooredFromTwin: false,
    rungs: [
      '3x50Z6 C/1’ R=150Z1 + 12x25Z6 C/30" R=100Z1 + 3x50Z5 C/1’',
      '2x(3x50Z6 C/1’ + 6x25Z6 C/30")R=200Z1',
      "3x(4x50Z6 C/1’)R=200Z1",
      '3x100Z6 C/1’50 R=200Z1 + 3x50Z6 C/1’ R=150Z1 + 6x25Z6 C/30"',
      "3x50Z6 C/1’ R=200Z1 + 3x100Z6 C/1’50 R=200Z1 + 3x50Z6 C/1’",
      '3x(1x100Z6 C/1’50 + 4x25Z6 C/30")R=200Z1',
      '3x(1x100Z6 C/1’50 + 1x50Z6 C/1’ + 2x25Z6 C/30")R=200Z1',
      "3x(1x100Z6 C/1’50 + 2x50Z6 C/1’)R=200Z1",
      "2x(2x100Z6 C/1’50 + 2x50Z6 C/1’)R=300Z1",
      "2x(3x100Z6 C/1’50)R=300Z1",
    ],
  },
];
