/**
 * La columna `natación × Z6 × mantenimiento` — peldaños propuestos para N1–N7.
 *
 * CONTEXTO. La familia "Mantenimiento · Natación Z6" tiene los diez niveles
 * creados, pero solo N8, N9 y N10 tienen escalera (10 peldaños cada uno, mano
 * del entrenador). N1–N7 están vacíos: cero `workouts`, sin `structure` y sin
 * más dato que la dosis de zona declarada en
 * `20260620160000_zone_volume_backfill.sql`. Este módulo es la propuesta de
 * esos peldaños, CALCADA de molde y no extrapolada de principios, según la ley
 * del detector — «si existe molde de Borja para esa mecánica, se CALCA»
 * (docs/specs/autoria-directa-entrenador/doctrina-escalera.md §5.bis).
 *
 * Son DOS moldes, no uno, porque los niveles no caben todos en la misma
 * gramática (§2 y §10 del doc):
 *   · N3–N7 (250–600 m) calcan N8/N9/N10, la propia columna: diez peldaños.
 *   · N1–N2 (75 y 150 m) calcan `natación × Z8 × mantenimiento` (261–266), que
 *     es el molde del entrenador para «zona dura, mantenimiento, dosis
 *     diminuta»: tres y cinco peldaños, ordenados por longitud de pieza.
 * En total 58 peldaños, no 70: a 75 m de Z6 no hay diez formas distintas y
 * fabricarlas sería exactamente la «fila degenerada» que la doctrina prohíbe.
 *
 * El razonamiento completo, la dosis de cada nivel y las dudas abiertas están
 * en `docs/specs/autoria-directa-entrenador/cierre-columna-nado-z6-mantenimiento.md`.
 * Aquí vive lo que el código puede verificar; la siembra la hace
 * `scripts/seed-columna-nado-z6-mantenimiento.ts`.
 *
 * POR QUÉ EN `lib/` Y NO SUELTO EN EL SCRIPT: la gramática del molde es una
 * ley comprobable (tope de 100 m continuos en nado Z6, <30 repeticiones,
 * escalón v1–v3 → v4–v10 y meseta, remate sin continuo) y aquí tiene test
 * colocado que la corre sobre los 70 peldaños en cada `npm test`. En el script
 * solo queda hablar con la base de datos.
 */

import type { LadderShape } from "@/lib/library/nado-z6-ladder-law";

/** Peldaños de un nivel, en orden de `variation_index` 1..N. */
export interface NadoZ6Level {
  /** N del nivel (`athlete_levels.n`). */
  level: number;
  /** Dosis nominal de Z6 del nivel, en metros. Ver §2 del doc. */
  doseMeters: number;
  /**
   * Segundos de zona declarados por el entrenador para esta celda
   * (`workout_blocks.zone_volume_seconds`), TAL CUAL los declara su tabla:
   * 60·N, sin suelos prestados. Documenta de dónde sale `doseMeters`.
   */
  declaredZoneSeconds: number;
  /** Qué ley se le aplica. Ver `LadderShape` en `nado-z6-ladder-law`. */
  shape: LadderShape;
  /** Los peldaños, en orden. Diez en el molde; los que quepan en la rampa corta. */
  rungs: readonly string[];
}

/**
 * Tope de tramo continuo en nado Z6: 100 m, jamás más (doctrina §2.1, medido
 * sobre el catálogo real). Es la restricción que da forma al remate de los
 * niveles bajos: sin continuo final, porque el continuo no cabe.
 */
export const NADO_Z6_MAX_BOUT_M = 100;

/** Tope de repeticiones de la ley dura (doctrina §2.2). El máximo real en nado es 24. */
export const MAX_REPS = 30;

/**
 * Los siete niveles huérfanos. Comillas de minutos tipográficas (’) y de
 * segundos rectas ("), como en los peldaños del entrenador de N8–N10.
 *
 * Ritmos de salida (`C/…`) calcados POR NIVEL de su columna hermana
 * `natación × Z6 × desarrollo_activar` (bloques 105–111), que sí tiene los
 * diez niveles escritos. El 75 no está en esa tabla (el entrenador casi no lo
 * usa en esta familia) y va interpolado hacia ARRIBA —más descanso del que
 * tocaría por proporción, porque quedarse corto en Z6 convierte la serie en Z4
 * de mala calidad—; validado por el entrenador el 2026-08-11:
 *   N1–N4  →  100 C/2’15 · 50 C/1’30 · 25 C/45"   (75 C/2’    · interp. 1’52)
 *   N5–N6  →  100 C/2’   · 50 C/1’15 · 25 C/40"   (75 C/1’40  · interp. 1’37)
 *   N7     →  100 C/1’50 · 50 C/1’   · 25 C/30"   (75 C/1’25)
 */
/**
 * La escalera de N3 — 250 m, la dosis más pequeña en la que todavía cabe el
 * molde entero (dos bloques, un 100 con cola detrás, sitio para diez formas).
 *
 * Nació como escalera COMPARTIDA por N1, N2 y N3, cuando los tres estaban a
 * 250 m por el suelo prestado de la columna gemela de carrera. El entrenador
 * cerró la duda 1 el 2026-08-11 —«N1 hace 3×25»— y con la dosis declarada de
 * verdad (60 s y 120 s) N1 y N2 se fueron a 75 y 150 m, donde el molde ya no
 * cabe y mandan sus propias rampas cortas. Aquí se queda, en el único nivel
 * cuya dosis siempre fue la suya.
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
const ESCALERA_N3: readonly string[] = [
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

/**
 * N1 y N2: las dos rampas cortas, calcadas del OTRO molde del entrenador.
 *
 * A 75 y 150 m de Z6 la gramática de N8–N10 no cabe —en N1 el 100 ni siquiera
 * entra, y en N2 se lleva el 67 % de la celda de una sentada— así que aquí no se
 * encoge el molde grande: se calca el pequeño. El entrenador tiene escrito
 * exactamente este caso en `natación × Z8 × mantenimiento` (bloques 261–266):
 * zona dura, objetivo mantenimiento, dosis diminuta, y lo resuelve con TRES
 * peldaños ordenados por longitud de pieza a volumen fijo y sin descansos
 * entre medias —`6x25 c/1’` · `3x50 c/2` · `3x75 c/3`—. Sus dos primeros
 * peldaños miden 0,167 y 0,333 de dureza; los dos primeros de N2, aquí abajo,
 * miden lo mismo. Es calco, no parecido.
 *
 * Dos cosas que se apartan de ese molde, y por qué:
 *   · **El 100.** El molde de Z8 remata en 75 porque en velocidad pura no se
 *     nadan piezas más largas. En Z6 el tope de la doctrina es 100 y esta
 *     columna lo usa en todos los niveles, así que donde cabe (N2) la rampa
 *     llega hasta él. En N1 no cabe: 100 > 75.
 *   · **El volumen.** El tercer peldaño del entrenador (`3x75` = 225 sobre una
 *     celda de 150) se pasa un 50 %; el suyo es material sin
 *     `progression_semantics`, y esta columna declara `volumen_zona:
 *     'constante'` en los tres bloques del entrenador. Manda lo declarado:
 *     aquí todos los peldaños miden la dosis EXACTA.
 *
 * El eje es el de `direccion: 'hacia_continuo'` del contrato de la semántica —
 * «se funden las piezas… remata en el seguido»—. N1 lo remata de verdad (su
 * dosis entera cabe en una pieza); N2 se queda a un paso porque 150 > 100.
 */
const RAMPA_N1: readonly string[] = [
  '3x25Z6 C/45"',
  '1x50Z6 C/1’30 + 1x25Z6 C/45"',
  "1x75Z6 C/2’",
];

const RAMPA_N2: readonly string[] = [
  '6x25Z6 C/45"',
  "3x50Z6 C/1’30",
  "2x75Z6 C/2’",
  '1x100Z6 C/2’15 + 2x25Z6 C/45"',
  "1x100Z6 C/2’15 + 1x50Z6 C/1’30",
];

export const NADO_Z6_MANTENIMIENTO_LEVELS: readonly NadoZ6Level[] = [
  {
    level: 1,
    doseMeters: 75,
    declaredZoneSeconds: 60,
    shape: "rampa_corta",
    rungs: RAMPA_N1,
  },
  {
    level: 2,
    doseMeters: 150,
    declaredZoneSeconds: 120,
    shape: "rampa_corta",
    rungs: RAMPA_N2,
  },
  {
    level: 3,
    doseMeters: 250,
    declaredZoneSeconds: 180,
    shape: "molde",
    rungs: ESCALERA_N3,
  },
  {
    level: 4,
    doseMeters: 350,
    declaredZoneSeconds: 240,
    shape: "molde",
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
    shape: "molde",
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
    shape: "molde",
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
    shape: "molde",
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
