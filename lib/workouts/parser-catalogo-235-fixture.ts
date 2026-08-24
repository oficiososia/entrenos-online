/**
 * Fixture REAL: las 235 descripciones que viven hoy en `workouts` con
 * `structure_status='partial'` (catálogo en vivo, Supabase nlxoxzvtykvjuzbwkubs,
 * capturadas 2026-08-10 durante la ampliación de gramática del parser). NO son
 * casos sintéticos — son el texto exacto del entrenador, con el `zone_amount`
 * que ya tiene guardado como referencia (medido en `measure_unit`, escopado a
 * la zona de SU celda del catálogo — no al total de la sesión: una sesión de
 * natación con varios tramos mide solo lo que cae dentro de `zone`).
 *
 * Usado por parser-catalogo-235.test.ts para el guard de cobertura y para
 * localizar casos reales por id sin volver a tocar la base de datos.
 *
 * NO EDITAR A MANO: si el catálogo cambia y hace falta refrescar esto, es un
 * fetch de SOLO LECTURA sobre `workouts` filtrando `structure_status='partial'`,
 * quedándose con `id`, `description`, disciplina, zona de la celda y
 * `zone_amount`/`measure_unit`. (El script que lo generó, `tmp-clasificar-235-v2.ts`,
 * era temporal y ya no está en el repo: no lo busques, se rehace con esa consulta.)
 */

export interface Catalogo235Case {
  id: number
  description: string
  discipline: "natacion" | "ciclismo" | "carrera"
  /** Zona de LA CELDA del catálogo a la que pertenece esta fila (workout_blocks.zone). */
  zone: string
  referenceUnit: "m" | "s" | null
  /** `zone_amount` guardado en BD: la medida de referencia, escopada a `zone`. */
  reference: number | null
}

export const CATALOGO_235_PARTIAL: Catalogo235Case[] = [
  {
    id: 257,
    description: "2x(2x(50/1’45 + 25 Z8/1’)) + 400 remadas/técnica/nado Z1",
    discipline: "natacion",
    zone: "Z8",
    referenceUnit: "m",
    reference: 100
  },
  {
    id: 263,
    description: "2x(2x(75/2’ Z8/1’)) + 400 remadas/técnica/nado Z1",
    discipline: "natacion",
    zone: "Z8",
    referenceUnit: "m",
    reference: 300
  },
  {
    id: 320,
    description: "2x(2x(50/1’45 + 25 Z8/1’)) + 400 remadas/técnica/nado Z1",
    discipline: "natacion",
    zone: "Z8",
    referenceUnit: "m",
    reference: 100
  },
  {
    id: 326,
    description: "2x(2x(75/2’ Z8/1’)) + 400 remadas/técnica/nado Z1",
    discipline: "natacion",
    zone: "Z8",
    referenceUnit: "m",
    reference: 300
  },
  {
    id: 327,
    description: "4x50/10\" + 6x200/100Z1 + 12x75/25 Z1 (95%RZ6)",
    discipline: "natacion",
    zone: "Z5",
    referenceUnit: "m",
    reference: 2100
  },
  {
    id: 335,
    description: "4x50/10\" + 8x(200/100Z1 + 75/25Z1) (95%RZ6)",
    discipline: "natacion",
    zone: "Z5",
    referenceUnit: "m",
    reference: 2200
  },
  {
    id: 343,
    description: "4x50/15\" + 11x200  r=100Z1 (95%RZ6)",
    discipline: "natacion",
    zone: "Z5",
    referenceUnit: "m",
    reference: 2200
  },
  {
    id: 351,
    description: "4x50 r=10\" + 4x(250 r=200Z1 + 200 r=200Z1 + 100)R=100Z1 (95%RZ6)",
    discipline: "natacion",
    zone: "Z5",
    referenceUnit: "m",
    reference: 2200
  },
  {
    id: 358,
    description: "4x40 r=10\" + 2x(3x300  r=100Z1 + 3x50 r=50Z1)R=200Z1(95%RZ6)",
    discipline: "natacion",
    zone: "Z5",
    referenceUnit: "m",
    reference: 2100
  },
  {
    id: 365,
    description: "9x300 R=100Z1 (95%RZ6)",
    discipline: "natacion",
    zone: "Z5",
    referenceUnit: "m",
    reference: 2700
  },
  {
    id: 372,
    description: "2x(350 r=100Z1 + 250 r=100Z1 + 200)R=200Z1 (95%RZ6)",
    discipline: "natacion",
    zone: "Z5",
    referenceUnit: "m",
    reference: 1600
  },
  {
    id: 379,
    description: "4x50/15\" + 2x(2x300/100Z1 + 2x100/100Z1)R=200Z1 (95%RZ6)",
    discipline: "natacion",
    zone: "Z5",
    referenceUnit: "m",
    reference: 1600
  },
  {
    id: 386,
    description: "8x50/15\" + 4x300 /100Z1 + 2x200/100Z1 (95%RZ6)",
    discipline: "natacion",
    zone: "Z5",
    referenceUnit: "m",
    reference: 1600
  },
  {
    id: 392,
    description: "2x(2x(75/2’ + 25 Z8/1’)) + 500 remadas/técnica/nado Z1",
    discipline: "natacion",
    zone: "Z8",
    referenceUnit: "m",
    reference: 100
  },
  {
    id: 393,
    description: "8x50  r=15\"; r=1’ + 5x300 95%RZ6 r=100Z1",
    discipline: "natacion",
    zone: "Z5",
    referenceUnit: "m",
    reference: 1500
  },
  {
    id: 399,
    description: "2x(2x(75/2’ + 25 Z8/1’)) + 500 remadas/técnica/nado Z1",
    discipline: "natacion",
    zone: "Z8",
    referenceUnit: "m",
    reference: 100
  },
  {
    id: 400,
    description: "4x50/15\" + 6x200/100Z1 + 12x75/25 Z1 (95%RZ6)",
    discipline: "natacion",
    zone: "Z5",
    referenceUnit: "m",
    reference: 2100
  },
  {
    id: 409,
    description: "4x50/15\" + 8x(200/100Z1 + 75/25Z1) (95%RZ6)",
    discipline: "natacion",
    zone: "Z5",
    referenceUnit: "m",
    reference: 2200
  },
  {
    id: 418,
    description: "4x50/15\" + 11x200/100Z1 (95%RZ6)",
    discipline: "natacion",
    zone: "Z5",
    referenceUnit: "m",
    reference: 2200
  },
  {
    id: 427,
    description: "4x50/15\" + 4x(250/200Z1 + 200/200Z1 + 100)R=100Z1 (95%RZ6)",
    discipline: "natacion",
    zone: "Z5",
    referenceUnit: "m",
    reference: 2200
  },
  {
    id: 435,
    description: "4x50/15\" + 2x(3x300/100Z1 + 3x50/50Z1)R=200Z1(95%RZ6)",
    discipline: "natacion",
    zone: "Z5",
    referenceUnit: "m",
    reference: 2100
  },
  {
    id: 443,
    description: "9x300/100Z1 (95%RZ6)",
    discipline: "natacion",
    zone: "Z5",
    referenceUnit: "m",
    reference: 2700
  },
  {
    id: 451,
    description: "2x(350/100Z1 + 250/100Z1 + 200)R=200Z1 (95%RZ6)",
    discipline: "natacion",
    zone: "Z5",
    referenceUnit: "m",
    reference: 1600
  },
  {
    id: 459,
    description: "4x50/15\" + 2x(2x350/100Z1 + 2x200/100Z1)R=200Z1 (95%RZ6)",
    discipline: "natacion",
    zone: "Z5",
    referenceUnit: "m",
    reference: 2200
  },
  {
    id: 467,
    description: "4x50/15\" + 4x300 Z5/100Z1 + 4x200/100Z1 (95%RZ6)",
    discipline: "natacion",
    zone: "Z5",
    referenceUnit: "m",
    reference: 2000
  },
  {
    id: 474,
    description: "2x(2x(75/2’ + 25 Z8/1’)) + 600 remadas/técnica/nado Z1",
    discipline: "natacion",
    zone: "Z8",
    referenceUnit: "m",
    reference: 100
  },
  {
    id: 475,
    description: "4x50/15\" + 6x300 95%RZ6 r=100Z1",
    discipline: "natacion",
    zone: "Z5",
    referenceUnit: "m",
    reference: 1800
  },
  {
    id: 482,
    description: "2x(2x(75/2’ + 25 Z8/1’)) + 600 remadas/técnica/nado Z1",
    discipline: "natacion",
    zone: "Z8",
    referenceUnit: "m",
    reference: 100
  },
  {
    id: 526,
    description: "9x300/100Z1 (95%RZ6)",
    discipline: "natacion",
    zone: "Z5",
    referenceUnit: "m",
    reference: 2700
  },
  {
    id: 534,
    description: "2x(350/100Z1 + 250/100Z1 + 200)R=200Z1 (95%RZ6)",
    discipline: "natacion",
    zone: "Z5",
    referenceUnit: "m",
    reference: 1600
  },
  {
    id: 542,
    description: "4x50/15\" + 2x(2x350/100Z1 + 2x200/100Z1)R=200Z1. (95%RZ6)",
    discipline: "natacion",
    zone: "Z5",
    referenceUnit: "m",
    reference: 2200
  },
  {
    id: 550,
    description: "4x50/15\" + 4x350/100Z1 + 4x200/100Z1. (95%RZ6)",
    discipline: "natacion",
    zone: "Z5",
    referenceUnit: "m",
    reference: 2200
  },
  {
    id: 557,
    description: "3x(2x(75/2’ + 25 Z8/1’)) + 600 remadas/técnica/nado Z1",
    discipline: "natacion",
    zone: "Z8",
    referenceUnit: "m",
    reference: 150
  },
  {
    id: 558,
    description: "4x50/15\" + 6x350 95%RZ6 r=100Z1",
    discipline: "natacion",
    zone: "Z5",
    referenceUnit: "m",
    reference: 2100
  },
  {
    id: 565,
    description: "3x(3x75 c/2:45 Z8 + 600 remadas/técnica/nado Z1",
    discipline: "natacion",
    zone: "Z8",
    referenceUnit: "m",
    reference: 675
  },
  {
    id: 566,
    description: "4x50/15\" + 6x200/100Z1 + 12x100/50 Z1. (95%RZ6)",
    discipline: "natacion",
    zone: "Z5",
    referenceUnit: "m",
    reference: 2400
  },
  {
    id: 575,
    description: "4x50/15\" + 8x(200Z5/100Z1 + 100Z5/100Z1). (95%RZ6)",
    discipline: "natacion",
    zone: "Z5",
    referenceUnit: "m",
    reference: 2600
  },
  {
    id: 584,
    description: "4x50/15\" + 12x200/100Z1. (95%RZ6)",
    discipline: "natacion",
    zone: "Z5",
    referenceUnit: "m",
    reference: 2400
  },
  {
    id: 593,
    description: "4x50/15\" + 4x(300/100Z1 + 200/100Z1 + 100)R=200Z1. (95%RZ6)",
    discipline: "natacion",
    zone: "Z5",
    referenceUnit: "m",
    reference: 2400
  },
  {
    id: 601,
    description: "4x50/15\" + 2x(3x300/100Z1 + 3x100/50Z1)R=200Z1 (95%RZ6)",
    discipline: "natacion",
    zone: "Z5",
    referenceUnit: "m",
    reference: 2400
  },
  {
    id: 609,
    description: "9x300/100Z1. (95%RZ6)",
    discipline: "natacion",
    zone: "Z5",
    referenceUnit: "m",
    reference: 2700
  },
  {
    id: 617,
    description: "2x(400/100Z1 + 300/100Z1 + 200)R=200Z1 (95%RZ6)",
    discipline: "natacion",
    zone: "Z5",
    referenceUnit: "m",
    reference: 1800
  },
  {
    id: 625,
    description: "4x50/15\" + 2x(2x400/100Z1 + 2x200/50Z1)R=200Z1 (95%RZ6)",
    discipline: "natacion",
    zone: "Z5",
    referenceUnit: "m",
    reference: 2400
  },
  {
    id: 633,
    description: "4x50/15\" + 4x400/100Z1 + 4x200/50Z1 (95%RZ6)",
    discipline: "natacion",
    zone: "Z5",
    referenceUnit: "m",
    reference: 2400
  },
  {
    id: 640,
    description: "3x(2x(75/2’ + 25 Z8/1’)) + 600 remadas/técnica/nado Z1",
    discipline: "natacion",
    zone: "Z8",
    referenceUnit: "m",
    reference: 150
  },
  {
    id: 641,
    description: "4x50/15\" + 6x400 95%RZ6 r=100Z1",
    discipline: "natacion",
    zone: "Z5",
    referenceUnit: "m",
    reference: 2400
  },
  {
    id: 648,
    description: "3x(3x75 c/2:45 Z8 + 600 remadas/técnica/nado Z1",
    discipline: "natacion",
    zone: "Z8",
    referenceUnit: "m",
    reference: 675
  },
  {
    id: 649,
    description: "2x(60\"PZ6/20\"; 40\"PZ6/20\"; 20\"PZ6/20\" r’=5’) en llano",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 240
  },
  {
    id: 654,
    description: "2x(60\"PZ6/20\"; 40\"PZ6/20\"; 20\"PZ6/20\")r’=3’ en llano",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 240
  },
  {
    id: 655,
    description: "4x(60\"PZ6/20\"; 40\"PZ6/20\"; 20\"PZ6/20\")r’=5’ en llano",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 480
  },
  {
    id: 663,
    description: "4x(2’ +1’ cuesta 5-7% PZ6 r’=3’/2’)r’=5’ PZ1",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 720
  },
  {
    id: 670,
    description: "4x2’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 480
  },
  {
    id: 677,
    description: "7’PZ4/bajada; 5’ prog PZ4-PZ5/bajada; 3’PZ5/bajada; 1’PZ6/bajada;",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 60
  },
  {
    id: 679,
    description: "3x(2x 40\"Z7 - 10\" de pie + 30\" sentado r’:2’) R’:4’ Z1",
    discipline: "ciclismo",
    zone: "Z7",
    referenceUnit: "s",
    reference: 360
  },
  {
    id: 684,
    description: "2x(4’ progresivos PZ3 a PZ6)r’:bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 480
  },
  {
    id: 686,
    description: "3x(2x 45\"Z7 - 15\" de pie + 30\" sentado r’:2’) R’:4’ Z1",
    discipline: "ciclismo",
    zone: "Z7",
    referenceUnit: "s",
    reference: 405
  },
  {
    id: 693,
    description: "3x(2x 50\"Z7 - 20\" de pie + 30\" sentado r’:2’) R’:4’ Z1",
    discipline: "ciclismo",
    zone: "Z7",
    referenceUnit: "s",
    reference: 450
  },
  {
    id: 695,
    description: "2x30\" al 100% R’=3’. R:5’Z1  + 3x20\" al 100% R’=2’",
    discipline: "ciclismo",
    zone: "Z8",
    referenceUnit: "s",
    reference: 120
  },
  {
    id: 702,
    description: "2x30\" al 100% R’=3’. R:5’Z1  + 3x20\" al 100% R’=2’",
    discipline: "ciclismo",
    zone: "Z8",
    referenceUnit: "s",
    reference: 120
  },
  {
    id: 705,
    description: "3x2’45\" progresivo PZ5 a PZ6 cuesta 5-7% r= bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 495
  },
  {
    id: 712,
    description: "3x3’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 540
  },
  {
    id: 717,
    description: "2x(60\"PZ6/20\"; 40\"PZ6/20\"; 20\"PZ6/20\" r’=5’) en llano",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 240
  },
  {
    id: 722,
    description: "2x(60\"PZ6/20\"; 40\"PZ6/20\"; 20\"PZ6/20\")r’=3’ en llano",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 240
  },
  {
    id: 723,
    description: "4x(60\"PZ6/20\"; 40\"PZ6/20\"; 20\"PZ6/20\")r’=5’ en llano",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 480
  },
  {
    id: 731,
    description: "4x(2’ +1’ cuesta 5-7% PZ6 r’=3’/2’)r’=5’ PZ1",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 720
  },
  {
    id: 738,
    description: "4x2’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 480
  },
  {
    id: 745,
    description: "7’PZ4/bajada; 5’ prog PZ4-PZ5/bajada; 3’PZ5/bajada; 1’PZ6/bajada;",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 60
  },
  {
    id: 747,
    description: "3x(2x 40\"Z7 - 10\" de pie + 30\" sentado r’:2’) R’:4’ Z1",
    discipline: "ciclismo",
    zone: "Z7",
    referenceUnit: "s",
    reference: 360
  },
  {
    id: 752,
    description: "2x(4’ progresivos PZ3 a PZ6)r’:bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 480
  },
  {
    id: 754,
    description: "3x(2x 45\"Z7 - 15\" de pie + 30\" sentado r’:2’) R’:4’ Z1",
    discipline: "ciclismo",
    zone: "Z7",
    referenceUnit: "s",
    reference: 405
  },
  {
    id: 761,
    description: "3x(2x 50\"Z7 - 20\" de pie + 30\" sentado r’:2’) R’:4’ Z1",
    discipline: "ciclismo",
    zone: "Z7",
    referenceUnit: "s",
    reference: 450
  },
  {
    id: 763,
    description: "2x30\" al 100% R’=3’. R:5’Z1  + 3x20\" al 100% R’=2’",
    discipline: "ciclismo",
    zone: "Z8",
    referenceUnit: "s",
    reference: 120
  },
  {
    id: 770,
    description: "2x30\" al 100% R’=3’. R:5’Z1  + 3x20\" al 100% R’=2’",
    discipline: "ciclismo",
    zone: "Z8",
    referenceUnit: "s",
    reference: 120
  },
  {
    id: 773,
    description: "3x2’45\" progresivo PZ5 a PZ6 cuesta 5-7% r= bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 495
  },
  {
    id: 780,
    description: "3x3’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 540
  },
  {
    id: 785,
    description: "3x(60\"PZ6/20\"; 40\"PZ6/20\"; 20\"PZ6/20\" r’=5’) en llano",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 360
  },
  {
    id: 790,
    description: "3x(60\"PZ6/20\"; 40\"PZ6/20\"; 20\"PZ6/20\")r’=3’ en llano",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 360
  },
  {
    id: 791,
    description: "5x(60\"PZ6/20\"; 40\"PZ6/20\"; 20\"PZ6/20\")r’=5’ en llano",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 600
  },
  {
    id: 799,
    description: "4x(2’ +1’ cuesta 5-7% PZ6 r’=3’/2’)r’=5’ PZ1",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 720
  },
  {
    id: 806,
    description: "5x2’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 600
  },
  {
    id: 813,
    description: "8’PZ4/bajada; 4’ prog PZ4-PZ5/bajada; 3’PZ5/bajada; 2’PZ6/bajada;",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 120
  },
  {
    id: 815,
    description: "3x(3x 40\"Z7 - 10\" de pie + 30\" sentado r’:2’) R’:4’ Z1",
    discipline: "ciclismo",
    zone: "Z7",
    referenceUnit: "s",
    reference: 480
  },
  {
    id: 820,
    description: "2x(5’ progresivos PZ3 a PZ6)r’:bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 600
  },
  {
    id: 822,
    description: "3x(3x 45\"Z7 - 15\" de pie + 30\" sentado r’:2’) R’:4’ Z1",
    discipline: "ciclismo",
    zone: "Z7",
    referenceUnit: "s",
    reference: 540
  },
  {
    id: 829,
    description: "3x(3x 50\"Z7 - 20\" de pie + 30\" sentado r’:2’) R’:4’ Z1",
    discipline: "ciclismo",
    zone: "Z7",
    referenceUnit: "s",
    reference: 600
  },
  {
    id: 831,
    description: "2x30\" al 100% R’=3’. R:5’Z1  + 3x20\" al 100% R’=2’",
    discipline: "ciclismo",
    zone: "Z8",
    referenceUnit: "s",
    reference: 120
  },
  {
    id: 838,
    description: "2x30\" al 100% R’=3’. R:5’Z1  + 3x20\" al 100% R’=2’",
    discipline: "ciclismo",
    zone: "Z8",
    referenceUnit: "s",
    reference: 120
  },
  {
    id: 841,
    description: "4x2’15 progresivo PZ5 a PZ6 cuesta 5-7% r= bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 540
  },
  {
    id: 848,
    description: "4x2’30 progresivo PZ5 a PZ6 cuesta 5-7% r= bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 600
  },
  {
    id: 853,
    description: "3x(60\"PZ6/20\"; 40\"PZ6/20\"; 20\"PZ6/20\" r’=5’) en llano",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 360
  },
  {
    id: 858,
    description: "3x(60\"PZ6/20\"; 40\"PZ6/20\"; 20\"PZ6/20\")r’=3’ en llano",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 360
  },
  {
    id: 859,
    description: "5x(60\"PZ6/20\"; 40\"PZ6/20\"; 20\"PZ6/20\")r’=5’ en llano",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 600
  },
  {
    id: 867,
    description: "4x(2’ +1’ cuesta 5-7% PZ6 r’=3’/2’)r’=5’ PZ1",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 720
  },
  {
    id: 874,
    description: "5x2’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 600
  },
  {
    id: 881,
    description: "8’PZ4/bajada; 4’ prog PZ4-PZ5/bajada; 3’PZ5/bajada; 2’PZ6/bajada;",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 120
  },
  {
    id: 883,
    description: "3x(3x 40\"Z7 - 10\" de pie + 30\" sentado r’:2’) R’:4’ Z1",
    discipline: "ciclismo",
    zone: "Z7",
    referenceUnit: "s",
    reference: 480
  },
  {
    id: 888,
    description: "2x(5’ progresivos PZ3 a PZ6)r’:bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 600
  },
  {
    id: 890,
    description: "3x(3x 45\"Z7 - 15\" de pie + 30\" sentado r’:2’) R’:4’ Z1",
    discipline: "ciclismo",
    zone: "Z7",
    referenceUnit: "s",
    reference: 540
  },
  {
    id: 897,
    description: "3x(3x 50\"Z7 - 20\" de pie + 30\" sentado r’:2’) R’:4’ Z1",
    discipline: "ciclismo",
    zone: "Z7",
    referenceUnit: "s",
    reference: 600
  },
  {
    id: 899,
    description: "2x30\" al 100% R’=3’. R:5’Z1  + 3x20\" al 100% R’=2’",
    discipline: "ciclismo",
    zone: "Z8",
    referenceUnit: "s",
    reference: 120
  },
  {
    id: 906,
    description: "2x30\" al 100% R’=3’. R:5’Z1  + 3x20\" al 100% R’=2’",
    discipline: "ciclismo",
    zone: "Z8",
    referenceUnit: "s",
    reference: 120
  },
  {
    id: 909,
    description: "4x2’15 progresivo PZ5 a PZ6 cuesta 5-7% r= bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 540
  },
  {
    id: 916,
    description: "4x2’30 progresivo PZ5 a PZ6 cuesta 5-7% r= bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 600
  },
  {
    id: 921,
    description: "3x(60\"PZ6/20\"; 40\"PZ6/20\"; 20\"PZ6/20\" r’=5’) en llano",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 360
  },
  {
    id: 926,
    description: "3x(60\"PZ6/20\"; 40\"PZ6/20\"; 20\"PZ6/20\")r’=3’ en llano",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 360
  },
  {
    id: 927,
    description: "6x(60\"PZ6/20\"; 40\"PZ6/20\"; 20\"PZ6/20\")r’=5’ en llano",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 720
  },
  {
    id: 935,
    description: "4x(2’ +1’ cuesta 5-7% PZ6 r’=3’/2’)r’=5’ PZ1",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 720
  },
  {
    id: 942,
    description: "6x2’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 720
  },
  {
    id: 949,
    description: "8’PZ4/bajada; 4’ prog PZ4-PZ5/bajada; 3’PZ5/bajada; 2’PZ6/bajada;",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 120
  },
  {
    id: 951,
    description: "4x(3x 40\"Z7 - 10\" de pie + 30\" sentado r’:2’) R’:4’ Z1",
    discipline: "ciclismo",
    zone: "Z7",
    referenceUnit: "s",
    reference: 640
  },
  {
    id: 953,
    description: "2x30\" al 100% R’=3’. R:5’Z1  + 6x20\" al 100% R’=2’",
    discipline: "ciclismo",
    zone: "Z8",
    referenceUnit: "s",
    reference: 180
  },
  {
    id: 956,
    description: "2x(6’ progresivos PZ3 a PZ6)r’:bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 720
  },
  {
    id: 958,
    description: "4x(3x 45\"Z7 - 15\" de pie + 30\" sentado r’:2’) R’:4’ Z1",
    discipline: "ciclismo",
    zone: "Z7",
    referenceUnit: "s",
    reference: 720
  },
  {
    id: 960,
    description: "2x30\" al 100% R’=3’. R:5’Z1  + 3x20\" al 100% R’=2’ +5x10\" R=1’",
    discipline: "ciclismo",
    zone: "Z8",
    referenceUnit: "s",
    reference: 170
  },
  {
    id: 965,
    description: "4x(3x 50\"Z7 - 20\" de pie + 30\" sentado r’:2’) R’:4’ Z1",
    discipline: "ciclismo",
    zone: "Z7",
    referenceUnit: "s",
    reference: 800
  },
  {
    id: 967,
    description: "3x30\" al 100% R’=3’. R:5’Z1  + 5x20\" al 100% R’=2’",
    discipline: "ciclismo",
    zone: "Z8",
    referenceUnit: "s",
    reference: 190
  },
  {
    id: 974,
    description: "4x30\" al 100% R’=3’. R:5’Z1  + 4x20\" al 100% R’=2’",
    discipline: "ciclismo",
    zone: "Z8",
    referenceUnit: "s",
    reference: 200
  },
  {
    id: 977,
    description: "4x2’30 progresivo PZ5 a PZ6 cuesta 5-7% r= bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 600
  },
  {
    id: 984,
    description: "4x3’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 720
  },
  {
    id: 989,
    description: "4x(60\"PZ6/20\"; 40\"PZ6/20\"; 20\"PZ6/20\" r’=5’) en llano",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 480
  },
  {
    id: 994,
    description: "4x(60\"PZ6/20\"; 40\"PZ6/20\"; 20\"PZ6/20\")r’=3’ en llano",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 480
  },
  {
    id: 995,
    description: "7x(60\"PZ6/20\"; 40\"PZ6/20\"; 20\"PZ6/20\")r’=5’ en llano",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 840
  },
  {
    id: 1003,
    description: "4x(2’30 +1’ cuesta 5-7% PZ6 r’=3’/2’)r’=5’ PZ1",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 840
  },
  {
    id: 1010,
    description: "7x2’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 840
  },
  {
    id: 1017,
    description: "10’PZ4/bajada; 5’ prog PZ4-PZ5/bajada; 4’PZ5/bajada; 3’PZ6/bajada;",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 180
  },
  {
    id: 1019,
    description: "4x(3x 40\"Z7 - 10\" de pie + 30\" sentado r’:2’) R’:4’ Z1",
    discipline: "ciclismo",
    zone: "Z7",
    referenceUnit: "s",
    reference: 640
  },
  {
    id: 1021,
    description: "2x30\" al 100% R’=3’. R:5’Z1  + 6x20\" al 100% R’=2’",
    discipline: "ciclismo",
    zone: "Z8",
    referenceUnit: "s",
    reference: 180
  },
  {
    id: 1024,
    description: "2x(7’ progresivos PZ3 a PZ6)r’:bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 840
  },
  {
    id: 1026,
    description: "4x(3x 45\"Z7 - 15\" de pie + 30\" sentado r’:2’) R’:4’ Z1",
    discipline: "ciclismo",
    zone: "Z7",
    referenceUnit: "s",
    reference: 720
  },
  {
    id: 1028,
    description: "2x30\" al 100% R’=3’. R:5’Z1  + 3x20\" al 100% R’=2’ +5x10\" R=1’",
    discipline: "ciclismo",
    zone: "Z8",
    referenceUnit: "s",
    reference: 170
  },
  {
    id: 1033,
    description: "4x(3x 50\"Z7 - 20\" de pie + 30\" sentado r’:2’) R’:4’ Z1",
    discipline: "ciclismo",
    zone: "Z7",
    referenceUnit: "s",
    reference: 800
  },
  {
    id: 1035,
    description: "3x30\" al 100% R’=3’. R:5’Z1  + 5x20\" al 100% R’=2’",
    discipline: "ciclismo",
    zone: "Z8",
    referenceUnit: "s",
    reference: 190
  },
  {
    id: 1042,
    description: "4x30\" al 100% R’=3’. R:5’Z1  + 4x20\" al 100% R’=2’",
    discipline: "ciclismo",
    zone: "Z8",
    referenceUnit: "s",
    reference: 200
  },
  {
    id: 1045,
    description: "4x3’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 720
  },
  {
    id: 1052,
    description: "5x3’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 900
  },
  {
    id: 1057,
    description: "4x(60\"PZ6/20\"; 40\"PZ6/20\"; 20\"PZ6/20\" r’=5’) en llano",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 480
  },
  {
    id: 1062,
    description: "4x(60\"PZ6/20\"; 40\"PZ6/20\"; 20\"PZ6/20\")r’=3’ en llano",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 480
  },
  {
    id: 1063,
    description: "8x(60\"PZ6/20\"; 40\"PZ6/20\"; 20\"PZ6/20\")r’=5’ en llano",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 960
  },
  {
    id: 1071,
    description: "4x(3’+1’ cuesta 5-7% PZ6 r’=3’/2’)r’=5’ PZ1",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 960
  },
  {
    id: 1078,
    description: "8x2’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 960
  },
  {
    id: 1085,
    description: "10’PZ4/bajada; 7’ prog PZ4-PZ5/bajada; 5’PZ5/bajada; 3’PZ6/bajada; 1’all out",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 180
  },
  {
    id: 1087,
    description: "4x(3x 40\"Z7 - 10\" de pie + 30\" sentado r’:2’) R’:4’ Z1",
    discipline: "ciclismo",
    zone: "Z7",
    referenceUnit: "s",
    reference: 640
  },
  {
    id: 1089,
    description: "4x30\" al 100% R’=3’. R:5’Z1  + 6x20\" al 100% R’=2’",
    discipline: "ciclismo",
    zone: "Z8",
    referenceUnit: "s",
    reference: 240
  },
  {
    id: 1092,
    description: "2x(8’ progresivos PZ3 a PZ6)r’:bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 960
  },
  {
    id: 1094,
    description: "4x(3x 45\"Z7 - 15\" de pie + 30\" sentado r’:2’) R’:4’ Z1",
    discipline: "ciclismo",
    zone: "Z7",
    referenceUnit: "s",
    reference: 720
  },
  {
    id: 1096,
    description: "3x30\" al 100% R’=3’. R:5’Z1  + 5x20\" al 100% R’=2’ +5x10\" R=1’",
    discipline: "ciclismo",
    zone: "Z8",
    referenceUnit: "s",
    reference: 240
  },
  {
    id: 1101,
    description: "4x(3x 50\"Z7 - 20\" de pie + 30\" sentado r’:2’) R’:4’ Z1",
    discipline: "ciclismo",
    zone: "Z7",
    referenceUnit: "s",
    reference: 800
  },
  {
    id: 1103,
    description: "4x30\" al 100% R’=3’. R:5’Z1  + 5x20\" al 100% R’=2’",
    discipline: "ciclismo",
    zone: "Z8",
    referenceUnit: "s",
    reference: 220
  },
  {
    id: 1110,
    description: "5x30\" al 100% R’=3’. R:5’Z1  + 5x20\" al 100% R’=2’",
    discipline: "ciclismo",
    zone: "Z8",
    referenceUnit: "s",
    reference: 250
  },
  {
    id: 1113,
    description: "6x3’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 1080
  },
  {
    id: 1120,
    description: "4x4’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 960
  },
  {
    id: 1125,
    description: "4x(60\"PZ6/20\"; 40\"PZ6/20\"; 20\"PZ6/20\" r’=5’) en llano",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 480
  },
  {
    id: 1130,
    description: "4x(60\"PZ6/20\"; 40\"PZ6/20\"; 20\"PZ6/20\")r’=3’ en llano",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 480
  },
  {
    id: 1131,
    description: "8x(60\"PZ6/20\"; 40\"PZ6/20\"; 20\"PZ6/20\")r’=5’ en llano",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 960
  },
  {
    id: 1139,
    description: "4x(3’+1’ cuesta 5-7% PZ6 r’=3’/2’)r’=5’ PZ1",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 960
  },
  {
    id: 1146,
    description: "8x2’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 960
  },
  {
    id: 1153,
    description: "10’PZ4/bajada; 7’ prog PZ4-PZ5/bajada; 5’PZ5/bajada; 3’PZ6/bajada; 1’all out",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 180
  },
  {
    id: 1155,
    description: "4x(4x 40\"Z7 - 10\" de pie + 30\" sentado r’:2’) R’:4’ Z1",
    discipline: "ciclismo",
    zone: "Z7",
    referenceUnit: "s",
    reference: 800
  },
  {
    id: 1157,
    description: "4x30\" al 100% R’=3’. R:5’Z1  + 6x20\" al 100% R’=2’",
    discipline: "ciclismo",
    zone: "Z8",
    referenceUnit: "s",
    reference: 240
  },
  {
    id: 1160,
    description: "2x(8’ progresivos PZ3 a PZ6)r’:bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 960
  },
  {
    id: 1162,
    description: "4x(4x 45\"Z7 - 15\" de pie + 30\" sentado r’:2’) R’:4’ Z1",
    discipline: "ciclismo",
    zone: "Z7",
    referenceUnit: "s",
    reference: 900
  },
  {
    id: 1164,
    description: "3x30\" al 100% R’=3’. R:5’Z1  + 5x20\" al 100% R’=2’ +5x10\" R=1’",
    discipline: "ciclismo",
    zone: "Z8",
    referenceUnit: "s",
    reference: 240
  },
  {
    id: 1169,
    description: "4x(4x 50\"Z7 - 20\" de pie + 30\" sentado r’:2’) R’:4’ Z1",
    discipline: "ciclismo",
    zone: "Z7",
    referenceUnit: "s",
    reference: 1000
  },
  {
    id: 1171,
    description: "4x30\" al 100% R’=3’. R:5’Z1  + 5x20\" al 100% R’=2’",
    discipline: "ciclismo",
    zone: "Z8",
    referenceUnit: "s",
    reference: 220
  },
  {
    id: 1178,
    description: "5x30\" al 100% R’=3’. R:5’Z1  + 5x20\" al 100% R’=2’",
    discipline: "ciclismo",
    zone: "Z8",
    referenceUnit: "s",
    reference: 250
  },
  {
    id: 1181,
    description: "6x3’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 1080
  },
  {
    id: 1188,
    description: "4x4’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 960
  },
  {
    id: 1193,
    description: "5x(60\"PZ6/20\"; 40\"PZ6/20\"; 20\"PZ6/20\" r’=5’) en llano",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 600
  },
  {
    id: 1198,
    description: "5x(60\"PZ6/20\"; 40\"PZ6/20\"; 20\"PZ6/20\")r’=3’ en llano",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 600
  },
  {
    id: 1199,
    description: "9x(60\"PZ6/20\"; 40\"PZ6/20\"; 20\"PZ6/20\")r’=5’ en llano",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 1080
  },
  {
    id: 1207,
    description: "4x(3’+1’30 cuesta 5-7% PZ6 r’=3’/2’)r’=5’ PZ1",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 1080
  },
  {
    id: 1214,
    description: "9x2’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 1020
  },
  {
    id: 1221,
    description: "10’PZ4/bajada; 8’ prog PZ4-PZ5/bajada; 4’PZ5/bajada; 4’PZ6/bajada; 2’all out",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 240
  },
  {
    id: 1223,
    description: "4x(4x 40\"Z7 - 10\" de pie + 30\" sentado r’:2’) R’:4’ Z1",
    discipline: "ciclismo",
    zone: "Z7",
    referenceUnit: "s",
    reference: 800
  },
  {
    id: 1225,
    description: "4x30\" al 100% R’=3’. R:5’Z1  + 9x20\" al 100% R’=2’",
    discipline: "ciclismo",
    zone: "Z8",
    referenceUnit: "s",
    reference: 300
  },
  {
    id: 1228,
    description: "2x(9’ progresivos PZ3 a PZ6)r’:bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 1080
  },
  {
    id: 1230,
    description: "4x(4x 45\"Z7 - 15\" de pie + 30\" sentado r’:2’) R’:4’ Z1",
    discipline: "ciclismo",
    zone: "Z7",
    referenceUnit: "s",
    reference: 900
  },
  {
    id: 1232,
    description: "4x30\" al 100% R’=3’. R:5’Z1  + 5x20\" al 100% R’=2’ +8x10\" R=1’",
    discipline: "ciclismo",
    zone: "Z8",
    referenceUnit: "s",
    reference: 300
  },
  {
    id: 1237,
    description: "4x(4x 50\"Z7 - 20\" de pie + 30\" sentado r’:2’) R’:4’ Z1",
    discipline: "ciclismo",
    zone: "Z7",
    referenceUnit: "s",
    reference: 1000
  },
  {
    id: 1239,
    description: "5x30\" al 100% R’=3’. R:5’Z1  + 7x20\" al 100% R’=2’",
    discipline: "ciclismo",
    zone: "Z8",
    referenceUnit: "s",
    reference: 290
  },
  {
    id: 1246,
    description: "6x30\" al 100% R’=3’. R:5’Z1  + 6x20\" al 100% R’=2’",
    discipline: "ciclismo",
    zone: "Z8",
    referenceUnit: "s",
    reference: 300
  },
  {
    id: 1249,
    description: "6x3’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 1080
  },
  {
    id: 1256,
    description: "5x4’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 1200
  },
  {
    id: 1262,
    description: "6x8’ PZ4, subiendo puerto",
    discipline: "ciclismo",
    zone: "Z4",
    referenceUnit: "s",
    reference: 2880
  },
  {
    id: 1263,
    description: "Puerto 4km sensacion PZ4/Z5 últimos 300m PZ6",
    discipline: "ciclismo",
    zone: "Z5",
    referenceUnit: "m",
    reference: 300
  },
  {
    id: 1264,
    description: "5x(60\"PZ6/20\"; 40\"PZ6/20\"; 20\"PZ6/20\" r’=5’) en llano",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 600
  },
  {
    id: 1270,
    description: "4x12’ PZ4, subiendo puerto",
    discipline: "ciclismo",
    zone: "Z4",
    referenceUnit: "s",
    reference: 2880
  },
  {
    id: 1271,
    description: "Puerto 4km sensacion PZ4/Z5 últimos 600m PZ6",
    discipline: "ciclismo",
    zone: "Z5",
    referenceUnit: "m",
    reference: 600
  },
  {
    id: 1272,
    description: "5x(60\"PZ6/20\"; 40\"PZ6/20\"; 20\"PZ6/20\")r’=3’ en llano",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 600
  },
  {
    id: 1273,
    description: "10x(60\"PZ6/20\"; 40\"PZ6/20\"; 20\"PZ6/20\")r’=5’ en llano",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 1200
  },
  {
    id: 1280,
    description: "3x17’ PZ4, subiendo puerto",
    discipline: "ciclismo",
    zone: "Z4",
    referenceUnit: "s",
    reference: 3060
  },
  {
    id: 1281,
    description: "Puerto 4km sensacion PZ4/Z5 últimos 1000m PZ6",
    discipline: "ciclismo",
    zone: "Z5",
    referenceUnit: "m",
    reference: 1000
  },
  {
    id: 1284,
    description: "4x(3’+2’ cuesta 5-7% PZ6 r’=3’/2’)r’=5’ PZ1",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 1200
  },
  {
    id: 1290,
    description: "2x25’ PZ4, subiendo puerto",
    discipline: "ciclismo",
    zone: "Z4",
    referenceUnit: "s",
    reference: 3000
  },
  {
    id: 1294,
    description: "10x2’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 2100
  },
  {
    id: 1300,
    description: "50’ PZ4, subiendo puerto",
    discipline: "ciclismo",
    zone: "Z4",
    referenceUnit: "s",
    reference: 3000
  },
  {
    id: 1304,
    description: "10’PZ4/bajada; 8’ prog PZ4-PZ5/bajada; 6’PZ5/bajada; 4’PZ6/bajada; 2’all out",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 240
  },
  {
    id: 1306,
    description: "4x(5x 40\"Z7 - 10\" de pie + 30\" sentado r’:2’) R’:4’ Z1",
    discipline: "ciclismo",
    zone: "Z7",
    referenceUnit: "s",
    reference: 960
  },
  {
    id: 1308,
    description: "4x30\" al 100% R’=3’. R:5’Z1  + 9x20\" al 100% R’=2’",
    discipline: "ciclismo",
    zone: "Z8",
    referenceUnit: "s",
    reference: 300
  },
  {
    id: 1310,
    description: "6x10’ PZ4, subiendo puerto",
    discipline: "ciclismo",
    zone: "Z4",
    referenceUnit: "s",
    reference: 3600
  },
  {
    id: 1311,
    description: "5x4’ PZ5 cuesta 5% alcanzando 95%fcmax en el ultimo minuto. R’:3’ activo",
    discipline: "ciclismo",
    zone: "Z5",
    referenceUnit: "s",
    reference: 1200
  },
  {
    id: 1314,
    description: "2x(10’ progresivos PZ3 a PZ6)r’:bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 1200
  },
  {
    id: 1316,
    description: "4x(5x 45\"Z7 - 15\" de pie + 30\" sentado r’:2’) R’:4’ Z1",
    discipline: "ciclismo",
    zone: "Z7",
    referenceUnit: "s",
    reference: 1080
  },
  {
    id: 1318,
    description: "4x30\" al 100% R’=3’. R:5’Z1  + 5x20\" al 100% R’=2’ +8x10\" R=1’",
    discipline: "ciclismo",
    zone: "Z8",
    referenceUnit: "s",
    reference: 300
  },
  {
    id: 1320,
    description: "4x15’ PZ4, subiendo puerto",
    discipline: "ciclismo",
    zone: "Z4",
    referenceUnit: "s",
    reference: 3600
  },
  {
    id: 1321,
    description: "4x5’ PZ5 cuesta 5% alcanzando 95%fcmax en el ultimo minuto. R’:3’ activo",
    discipline: "ciclismo",
    zone: "Z5",
    referenceUnit: "s",
    reference: 1200
  },
  {
    id: 1326,
    description: "4x(5x 50\"Z7 - 20\" de pie + 30\" sentado r’:2’) R’:4’ Z1",
    discipline: "ciclismo",
    zone: "Z7",
    referenceUnit: "s",
    reference: 1200
  },
  {
    id: 1328,
    description: "5x30\" al 100% R’=3’. R:5’Z1  + 7x20\" al 100% R’=2’",
    discipline: "ciclismo",
    zone: "Z8",
    referenceUnit: "s",
    reference: 290
  },
  {
    id: 1330,
    description: "3x20’ PZ4, subiendo puerto",
    discipline: "ciclismo",
    zone: "Z4",
    referenceUnit: "s",
    reference: 3600
  },
  {
    id: 1331,
    description: "6x5’ PZ5 cuesta 5%, r’:la bajada",
    discipline: "ciclismo",
    zone: "Z5",
    referenceUnit: "s",
    reference: 1800
  },
  {
    id: 1338,
    description: "6x30\" al 100% R’=3’. R:5’Z1  + 6x20\" al 100% R’=2’",
    discipline: "ciclismo",
    zone: "Z8",
    referenceUnit: "s",
    reference: 300
  },
  {
    id: 1340,
    description: "2x30’ PZ4, subiendo puerto",
    discipline: "ciclismo",
    zone: "Z4",
    referenceUnit: "s",
    reference: 3600
  },
  {
    id: 1341,
    description: "3x10’ PZ5 cuesta 5%, r’:la bajada",
    discipline: "ciclismo",
    zone: "Z5",
    referenceUnit: "s",
    reference: 1800
  },
  {
    id: 1344,
    description: "7x3’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 1260
  },
  {
    id: 1350,
    description: "60’ PZ4, subiendo puerto",
    discipline: "ciclismo",
    zone: "Z4",
    referenceUnit: "s",
    reference: 3600
  },
  {
    id: 1351,
    description: "2x15’ PZ5 cuesta 5%, r’:la bajada",
    discipline: "ciclismo",
    zone: "Z5",
    referenceUnit: "s",
    reference: 1800
  },
  {
    id: 1354,
    description: "5x4’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada",
    discipline: "ciclismo",
    zone: "Z6",
    referenceUnit: "s",
    reference: 1200
  },
  {
    id: 1403,
    description: "2x(1’15\"Z7 r=4x + 20\"Z7 r=3’ + 45\"Z7 r=2z)r=3’Z1",
    discipline: "carrera",
    zone: "Z7",
    referenceUnit: "s",
    reference: 280
  },
  {
    id: 1495,
    description: "2x(1’15\"Z7 r=4x + 20\"Z7 r=3’ + 45\"Z7 r=2z)r=3’Z1",
    discipline: "carrera",
    zone: "Z7",
    referenceUnit: "s",
    reference: 280
  },
  {
    id: 1694,
    description: "2x(1’30\"Z7 r=4’ + 30\"Z7 r=3’ + 1’Z7 r=2z)r=3’Z1",
    discipline: "carrera",
    zone: "Z7",
    referenceUnit: "s",
    reference: 360
  },
  {
    id: 1797,
    description: "2x(1’30\"Z7 r=4’ + 30\"Z7 r=3’ + 1’Z7 r=2z)r=3’Z1",
    discipline: "carrera",
    zone: "Z7",
    referenceUnit: "s",
    reference: 360
  },
  {
    id: 1900,
    description: "2x(1’30Z7 r=3’ + 1’15\"Z7 r=2’30\" + 1’Z7 r=2z)r=3’Z1",
    discipline: "carrera",
    zone: "Z7",
    referenceUnit: "s",
    reference: 450
  },
  {
    id: 1938,
    description: "6x400Z6 r=1’Z; R=5’Z1 + 5x400Z6 r=1’Z1",
    discipline: "carrera",
    zone: "Z6",
    referenceUnit: "m",
    reference: 4400
  },
  {
    id: 2001,
    description: "2x(1’45\"Z7 r=4’ + 1’15\"Z7 r=3’ + 1’Z7 r=2z)r=3’Z1",
    discipline: "carrera",
    zone: "Z7",
    referenceUnit: "s",
    reference: 480
  },
  {
    id: 2104,
    description: "2x(2’Z7 r=4’ + 1’30\"Z7 r=3’ + 1’Z7 r=2z)r=3’Z1",
    discipline: "carrera",
    zone: "Z7",
    referenceUnit: "s",
    reference: 540
  },
  {
    id: 3550,
    description: "10' suaves + 4x40\" progresivos + 5' suaves",
    discipline: "carrera",
    zone: "Z1",
    referenceUnit: "s",
    reference: 0
  },
  {
    id: 3551,
    description: "15' suaves + 6x40\" progresivos + 5' suaves",
    discipline: "carrera",
    zone: "Z1",
    referenceUnit: "s",
    reference: 0
  },
  {
    id: 3552,
    description: "20' suaves + 6x40\" progresivos + 5' suaves",
    discipline: "carrera",
    zone: "Z1",
    referenceUnit: "s",
    reference: 0
  },
  {
    id: 3553,
    description: "25' suaves + 6x40\" progresivos + 5' suaves",
    discipline: "carrera",
    zone: "Z1",
    referenceUnit: "s",
    reference: 0
  },
  {
    id: 3554,
    description: "30' suaves + 6x40\" progresivos + 5' suaves",
    discipline: "carrera",
    zone: "Z1",
    referenceUnit: "s",
    reference: 0
  },
  {
    id: 3555,
    description: "30' suaves + 6x40\" progresivos + 10' suaves",
    discipline: "carrera",
    zone: "Z1",
    referenceUnit: "s",
    reference: 0
  },
  {
    id: 3556,
    description: "35' suaves + 6x40\" progresivos + 10' suaves",
    discipline: "carrera",
    zone: "Z1",
    referenceUnit: "s",
    reference: 0
  },
  {
    id: 3557,
    description: "40' suaves + 6x40\" progresivos + 10' suaves",
    discipline: "carrera",
    zone: "Z1",
    referenceUnit: "s",
    reference: 0
  },
  {
    id: 3558,
    description: "45' suaves + 8x40\" progresivos + 10' suaves",
    discipline: "carrera",
    zone: "Z1",
    referenceUnit: "s",
    reference: 0
  },
  {
    id: 3559,
    description: "50' suaves + 8x40\" progresivos + 10' suaves",
    discipline: "carrera",
    zone: "Z1",
    referenceUnit: "s",
    reference: 0
  }
]
