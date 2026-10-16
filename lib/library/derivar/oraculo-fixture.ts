/**
 * FIXTURE DEL ORÁCULO — sus peldaños de nueve celdas, tal como están en la base.
 *
 * Volcado por SELECT el 2026-10-15 (proyecto nlxoxzvtykvjuzbwkubs, SQL directo,
 * sin PostgREST: no hay tope de 1.000 filas). 531 filas de `workouts`
 * de las nueve celdas que mide `docs/specs/rejilla-derivada/propuesta.md` §2.3:
 * las siete del volcado de casillas, ciclismo·Z6·habilidad (la pirámide del §4)
 * y natación·Z3/Z4 (sin nada suyo: entran para el caso «celda sin nada suyo»).
 *
 * Se guardan TODAS las filas, las suyas y las de máquina, con su `source`: el
 * oráculo y las derivadas solo leen las suyas (`esDelEntrenador`), y los tests de
 * máquina necesitan las otras. El texto es BYTE A BYTE el de la base — no se
 * normaliza nada aquí; normalizar es cosa del lector.
 *
 * NO es código de producción: solo lo importan tests. Regenerarlo es repetir el
 * SELECT de la cabecera de `oraculo.test.ts`.
 */

import type { DisciplineCode } from "@/lib/workouts/parser";
import type { CeldaDerivable } from "./celda";

export interface PeldanoFijo {
  id: number;
  vi: number | null;
  src: string;
  t: string;
}

export interface NivelFijo {
  n: number;
  block_id: number;
  zvm: number | null;
  zvs: number | null;
  peldanos: PeldanoFijo[];
}

export interface CeldaFija {
  disciplina: DisciplineCode;
  zona: string;
  objetivo: string;
  niveles: NivelFijo[];
}

export const CELDAS_ORACULO: readonly CeldaFija[] = [
  {
    disciplina: "carrera",
    zona: "Z3",
    objetivo: "desarrollo_activar",
    niveles: [
      { n: 1, block_id: 1, zvm: 7000, zvs: 1800, peldanos: [
        { id: 3404, vi: 1, src: "machine_generated", t: "23x300Z3 r=10\"Z1" },
        { id: 3405, vi: 2, src: "machine_generated", t: "17x400Z3 r=15\"Z1 +200Z3" },
        { id: 3406, vi: 3, src: "machine_generated", t: "14x500Z3 r=15\"Z1" },
        { id: 3407, vi: 4, src: "machine_generated", t: "10x700Z3 r=20\"Z1" },
        { id: 3408, vi: 5, src: "machine_generated", t: "7x1000Z3 r=30\"Z1" },
        { id: 3409, vi: 6, src: "machine_generated", t: "5x1200Z3 r=30\"Z1 +1000Z3" },
        { id: 3410, vi: 7, src: "machine_generated", t: "4x1500Z3 r=35\"Z1 +1000Z3" },
        { id: 3411, vi: 8, src: "machine_generated", t: "4000+3000Z3 r=1’30\"Z1" },
        { id: 3412, vi: 9, src: "machine_generated", t: "4500+2500Z3 r=1’Z1" },
        { id: 1441, vi: 10, src: "coach_imported", t: "7000Z3" },
      ] },
      { n: 2, block_id: 2, zvm: 8000, zvs: 2040, peldanos: [
        { id: 3413, vi: 1, src: "machine_generated", t: "27x300Z3 r=10\"Z1" },
        { id: 3414, vi: 2, src: "machine_generated", t: "20x400Z3 r=15\"Z1" },
        { id: 3415, vi: 3, src: "machine_generated", t: "13x600Z3 r=20\"Z1 +200Z3" },
        { id: 3416, vi: 4, src: "machine_generated", t: "10x800Z3 r=25\"Z1" },
        { id: 3417, vi: 5, src: "machine_generated", t: "8x1000Z3 r=30\"Z1" },
        { id: 3418, vi: 6, src: "machine_generated", t: "6x1200Z3 r=30\"Z1 +800Z3" },
        { id: 3419, vi: 7, src: "machine_generated", t: "5x1600Z3 r=35\"Z1" },
        { id: 3420, vi: 8, src: "machine_generated", t: "4500+3500Z3 r=1’30\"Z1" },
        { id: 3421, vi: 9, src: "machine_generated", t: "5000+3000Z3 r=1’Z1" },
        { id: 1533, vi: 10, src: "coach_imported", t: "8000Z3" },
      ] },
      { n: 3, block_id: 3, zvm: 9000, zvs: 2280, peldanos: [
        { id: 3422, vi: 1, src: "machine_generated", t: "22x400Z3 r=15\"Z1 +200Z3" },
        { id: 3423, vi: 2, src: "machine_generated", t: "18x500Z3 r=15\"Z1" },
        { id: 3424, vi: 3, src: "machine_generated", t: "12x750Z3 r=25\"Z1" },
        { id: 3425, vi: 4, src: "machine_generated", t: "10x900Z3 r=30\"Z1" },
        { id: 3426, vi: 5, src: "machine_generated", t: "7x1200Z3 r=30\"Z1 +600Z3" },
        { id: 3427, vi: 6, src: "machine_generated", t: "6x1500Z3 r=35\"Z1" },
        { id: 3428, vi: 7, src: "machine_generated", t: "4x2000Z3 r=40\"Z1 +1000Z3" },
        { id: 3429, vi: 8, src: "machine_generated", t: "5000+4000Z3 r=1’30\"Z1" },
        { id: 3430, vi: 9, src: "machine_generated", t: "5500+3500Z3 r=1’Z1" },
        { id: 1634, vi: 10, src: "coach_imported", t: "9000Z3" },
      ] },
      { n: 4, block_id: 4, zvm: 11000, zvs: 2640, peldanos: [
        { id: 3431, vi: 1, src: "machine_generated", t: "22x500Z3 r=15\"Z1" },
        { id: 3432, vi: 2, src: "machine_generated", t: "18x600Z3 r=20\"Z1 +200Z3" },
        { id: 3433, vi: 3, src: "machine_generated", t: "13x800Z3 r=25\"Z1 +600Z3" },
        { id: 3434, vi: 4, src: "machine_generated", t: "10x1100Z3 r=30\"Z1" },
        { id: 3435, vi: 5, src: "machine_generated", t: "7x1500Z3 r=35\"Z1 +500Z3" },
        { id: 3436, vi: 6, src: "machine_generated", t: "5x2000Z3 r=40\"Z1 +1000Z3" },
        { id: 3437, vi: 7, src: "machine_generated", t: "4x2500Z3 r=45\"Z1 +1000Z3" },
        { id: 3438, vi: 8, src: "machine_generated", t: "6000+5000Z3 r=1’30\"Z1" },
        { id: 3439, vi: 9, src: "machine_generated", t: "7000+4000Z3 r=1’Z1" },
        { id: 1737, vi: 10, src: "coach_imported", t: "11000Z3" },
      ] },
      { n: 5, block_id: 5, zvm: 13000, zvs: 3000, peldanos: [
        { id: 3440, vi: 1, src: "machine_generated", t: "26x500Z3 r=15\"Z1" },
        { id: 3441, vi: 2, src: "machine_generated", t: "18x700Z3 r=20\"Z1 +400Z3" },
        { id: 3442, vi: 3, src: "machine_generated", t: "13x1000Z3 r=30\"Z1" },
        { id: 3443, vi: 4, src: "machine_generated", t: "10x1300Z3 r=35\"Z1" },
        { id: 3444, vi: 5, src: "machine_generated", t: "8x1500Z3 r=35\"Z1 +1000Z3" },
        { id: 3445, vi: 6, src: "machine_generated", t: "6x2000Z3 r=40\"Z1 +1000Z3" },
        { id: 3446, vi: 7, src: "machine_generated", t: "4x3000Z3 r=50\"Z1 +1000Z3" },
        { id: 3447, vi: 8, src: "machine_generated", t: "7000+6000Z3 r=1’30\"Z1" },
        { id: 3448, vi: 9, src: "machine_generated", t: "8000+5000Z3 r=1’Z1" },
        { id: 1840, vi: 10, src: "coach_imported", t: "13000Z3" },
      ] },
      { n: 6, block_id: 6, zvm: 15000, zvs: 3360, peldanos: [
        { id: 3449, vi: 1, src: "machine_generated", t: "25x600Z3 r=20\"Z1" },
        { id: 3450, vi: 2, src: "machine_generated", t: "18x800Z3 r=25\"Z1 +600Z3" },
        { id: 3451, vi: 3, src: "machine_generated", t: "12x1200Z3 r=30\"Z1 +600Z3" },
        { id: 3452, vi: 4, src: "machine_generated", t: "10x1500Z3 r=35\"Z1" },
        { id: 3453, vi: 5, src: "machine_generated", t: "7x2000Z3 r=40\"Z1 +1000Z3" },
        { id: 3454, vi: 6, src: "machine_generated", t: "6x2500Z3 r=45\"Z1" },
        { id: 3455, vi: 7, src: "machine_generated", t: "5x3000Z3 r=50\"Z1" },
        { id: 3456, vi: 8, src: "machine_generated", t: "8000+7000Z3 r=1’30\"Z1" },
        { id: 3457, vi: 9, src: "machine_generated", t: "9500+5500Z3 r=1’Z1" },
        { id: 1943, vi: 10, src: "coach_imported", t: "15000Z3" },
      ] },
      { n: 7, block_id: 7, zvm: 17000, zvs: 3720, peldanos: [
        { id: 3458, vi: 1, src: "machine_generated", t: "24x700Z3 r=20\"Z1" },
        { id: 3459, vi: 2, src: "machine_generated", t: "19x900Z3 r=30\"Z1" },
        { id: 3460, vi: 3, src: "machine_generated", t: "13x1300Z3 r=35\"Z1" },
        { id: 3461, vi: 4, src: "machine_generated", t: "9x1800Z3 r=40\"Z1 +800Z3" },
        { id: 3462, vi: 5, src: "machine_generated", t: "7x2200Z3 r=40\"Z1 +1600Z3" },
        { id: 3463, vi: 6, src: "machine_generated", t: "6x2700Z3 r=45\"Z1 +800Z3" },
        { id: 3464, vi: 7, src: "machine_generated", t: "4x3500Z3 r=55\"Z1 +3000Z3" },
        { id: 3465, vi: 8, src: "machine_generated", t: "9000+8000Z3 r=1’30\"Z1" },
        { id: 3466, vi: 9, src: "machine_generated", t: "11000+6000Z3 r=1’Z1" },
        { id: 2044, vi: 10, src: "coach_imported", t: "17000Z3" },
      ] },
      { n: 8, block_id: 8, zvm: 19000, zvs: 4080, peldanos: [
        { id: 2723, vi: 1, src: "machine_generated", t: "24x800Z3 r=25\"Z1" },
        { id: 2724, vi: 2, src: "machine_generated", t: "19x1000Z3 r=30\"Z1" },
        { id: 2725, vi: 3, src: "machine_generated", t: "12x1500Z3 r=35\"Z1 +1000Z3" },
        { id: 2726, vi: 4, src: "machine_generated", t: "9x2000Z3 r=40\"Z1 +1000Z3" },
        { id: 2727, vi: 5, src: "machine_generated", t: "7x2500Z3 r=45\"Z1 +1500Z3" },
        { id: 2728, vi: 6, src: "machine_generated", t: "6x3000Z3 r=50\"Z1 +1000Z3" },
        { id: 2729, vi: 7, src: "machine_generated", t: "4x4000Z3 r=1'Z1 +3000Z3" },
        { id: 2730, vi: 8, src: "machine_generated", t: "10000+9000Z3 r=1’30\"Z1" },
        { id: 2731, vi: 9, src: "machine_generated", t: "12000+7000Z3 r=1’Z1" },
        { id: 2147, vi: 10, src: "coach_imported", t: "19000Z3" },
      ] },
      { n: 9, block_id: 9, zvm: 21000, zvs: 4440, peldanos: [
        { id: 3467, vi: 1, src: "machine_generated", t: "23x900Z3 r=30\"Z1" },
        { id: 3468, vi: 2, src: "machine_generated", t: "19x1100Z3 r=30\"Z1" },
        { id: 3469, vi: 3, src: "machine_generated", t: "13x1600Z3 r=35\"Z1" },
        { id: 3470, vi: 4, src: "machine_generated", t: "9x2200Z3 r=40\"Z1 +1200Z3" },
        { id: 3471, vi: 5, src: "machine_generated", t: "7x2800Z3 r=50\"Z1 +1400Z3" },
        { id: 3472, vi: 6, src: "machine_generated", t: "6x3500Z3 r=55\"Z1" },
        { id: 3473, vi: 7, src: "machine_generated", t: "4x4500Z3 r=1’Z1 +3000Z3" },
        { id: 3474, vi: 8, src: "machine_generated", t: "11000+10000Z3 r=1’30\"Z1" },
        { id: 3475, vi: 9, src: "machine_generated", t: "13000+8000Z3 r=1’Z1" },
        { id: 2250, vi: 10, src: "coach_imported", t: "21000Z3" },
      ] },
      { n: 10, block_id: 10, zvm: null, zvs: 4800, peldanos: [
        { id: 2710, vi: 1, src: "machine_generated", t: "20x(1’Z3+3’Z1)" },
        { id: 2711, vi: 2, src: "machine_generated", t: "16x(2’Z3+3’Z1)" },
        { id: 2712, vi: 3, src: "machine_generated", t: "10x(4’Z3+4’Z1)" },
        { id: 2713, vi: 4, src: "machine_generated", t: "10x(5’Z3+3’Z1)" },
        { id: 2303, vi: 5, src: "coach_imported", t: "2x(10+8+6+4+2’Z3 r=3’Z1)r=2’Z1" },
        { id: 2315, vi: 6, src: "coach_imported", t: "10+9+8+7+6+5+4+3+2+1’ r=3’Z1" },
        { id: 2327, vi: 7, src: "coach_imported", t: "8x(6’Z3+4’Z1)" },
        { id: 2339, vi: 8, src: "coach_imported", t: "8x(7’Z3+3’Z1)" },
        { id: 2351, vi: 9, src: "coach_imported", t: "8x(8’Z3+2’Z1)" },
        { id: 2359, vi: 10, src: "coach_imported", t: "80’Z3" },
      ] },
    ],
  },
  {
    disciplina: "carrera",
    zona: "Z4",
    objetivo: "desarrollo_progresion",
    niveles: [
      { n: 1, block_id: 533, zvm: null, zvs: 1200, peldanos: [
        { id: 2804, vi: 1, src: "coach_imported", t: "3x3’Z4 r=2’Z1" },
        { id: 2805, vi: 2, src: "coach_imported", t: "3x3’30Z4 r=2’Z1" },
        { id: 2806, vi: 3, src: "coach_imported", t: "3x4’Z4 r=2’Z1" },
        { id: 2807, vi: 4, src: "coach_imported", t: "2x6’ Z4 r=5’ Z1" },
        { id: 2808, vi: 5, src: "coach_imported", t: "2x7’ Z4 r=5’ Z1" },
        { id: 2809, vi: 6, src: "coach_imported", t: "2x8’ Z4 r=5’ Z1" },
        { id: 2810, vi: 7, src: "coach_imported", t: "2x9’ Z4 r=5’ Z1" },
        { id: 2811, vi: 8, src: "coach_imported", t: "2x10’ Z4 r=5’ Z1" },
        { id: 2812, vi: 9, src: "coach_imported", t: "15’ Z4" },
        { id: 2813, vi: 10, src: "coach_imported", t: "20’Z4" },
      ] },
      { n: 2, block_id: 539, zvm: null, zvs: 1200, peldanos: [
        { id: 2864, vi: 1, src: "coach_imported", t: "3x3’Z4 r=2’Z1" },
        { id: 2865, vi: 2, src: "coach_imported", t: "3x3’30Z4 r=2’Z1" },
        { id: 2866, vi: 3, src: "coach_imported", t: "3x4’Z4 r=2’Z1" },
        { id: 2867, vi: 4, src: "coach_imported", t: "2x6’ Z4 r=5’ Z1" },
        { id: 2868, vi: 5, src: "coach_imported", t: "2x7’ Z4 r=5’ Z1" },
        { id: 2869, vi: 6, src: "coach_imported", t: "2x8’ Z4 r=5’ Z1" },
        { id: 2870, vi: 7, src: "coach_imported", t: "2x9’ Z4 r=5’ Z1" },
        { id: 2871, vi: 8, src: "coach_imported", t: "2x10’ Z4 r=5’ Z1" },
        { id: 2872, vi: 9, src: "coach_imported", t: "15’ Z4" },
        { id: 2873, vi: 10, src: "coach_imported", t: "20’Z4" },
      ] },
      { n: 3, block_id: 545, zvm: null, zvs: 1500, peldanos: [
        { id: 2924, vi: 1, src: "coach_imported", t: "3x3’Z4 r=2’Z1" },
        { id: 2925, vi: 2, src: "coach_imported", t: "3x4’Z4 r=2’Z1" },
        { id: 2926, vi: 3, src: "coach_imported", t: "3x5’Z4 r=2’Z1" },
        { id: 2927, vi: 4, src: "coach_imported", t: "2x8’ Z4 r=5’ Z1" },
        { id: 2928, vi: 5, src: "coach_imported", t: "2x9’ Z4 r=5’ Z1" },
        { id: 2929, vi: 6, src: "coach_imported", t: "2x10’ Z4 r=5’ Z1" },
        { id: 2930, vi: 7, src: "coach_imported", t: "2x11’ Z4 r=5’ Z1" },
        { id: 2931, vi: 8, src: "coach_imported", t: "2x12’ Z4 r=5’ Z1" },
        { id: 2932, vi: 9, src: "coach_imported", t: "20’ Z4" },
        { id: 2933, vi: 10, src: "coach_imported", t: "25’Z4" },
      ] },
      { n: 4, block_id: 551, zvm: null, zvs: 1500, peldanos: [
        { id: 2984, vi: 1, src: "coach_imported", t: "3x3’Z4 r=2’Z1" },
        { id: 2985, vi: 2, src: "coach_imported", t: "3x4’Z4 r=2’Z1" },
        { id: 2986, vi: 3, src: "coach_imported", t: "3x5’Z4 r=2’Z1" },
        { id: 2987, vi: 4, src: "coach_imported", t: "2x8’ Z4 r=5’ Z1" },
        { id: 2988, vi: 5, src: "coach_imported", t: "2x9’ Z4 r=5’ Z1" },
        { id: 2989, vi: 6, src: "coach_imported", t: "2x10’ Z4 r=5’ Z1" },
        { id: 2990, vi: 7, src: "coach_imported", t: "2x11’ Z4 r=5’ Z1" },
        { id: 2991, vi: 8, src: "coach_imported", t: "2x12’ Z4 r=5’ Z1" },
        { id: 2992, vi: 9, src: "coach_imported", t: "20’ Z4" },
        { id: 2993, vi: 10, src: "coach_imported", t: "25’Z4" },
      ] },
      { n: 5, block_id: 557, zvm: null, zvs: 1800, peldanos: [
        { id: 3044, vi: 1, src: "coach_imported", t: "3x3’Z4 r=2’Z1" },
        { id: 3045, vi: 2, src: "coach_imported", t: "3x4’Z4 r=2’Z1" },
        { id: 3046, vi: 3, src: "coach_imported", t: "3x5’Z4 r=2’Z1" },
        { id: 3047, vi: 4, src: "coach_imported", t: "3x6’Z4 r=3’Z1" },
        { id: 3048, vi: 5, src: "coach_imported", t: "3x7’Z4 r=3’Z1" },
        { id: 3049, vi: 6, src: "coach_imported", t: "3x8’Z4 r=3’Z1" },
        { id: 3050, vi: 7, src: "coach_imported", t: "3x9’Z4 r=3’Z1" },
        { id: 3051, vi: 8, src: "coach_imported", t: "2x14’ Z4 r=5’ Z1" },
        { id: 3052, vi: 9, src: "coach_imported", t: "25’ Z4" },
        { id: 3053, vi: 10, src: "coach_imported", t: "30’Z4" },
      ] },
      { n: 6, block_id: 563, zvm: null, zvs: 2100, peldanos: [
        { id: 3104, vi: 1, src: "coach_imported", t: "3x4’Z4 r=2’Z1" },
        { id: 3105, vi: 2, src: "coach_imported", t: "3x5’Z4 r=2’Z1" },
        { id: 3106, vi: 3, src: "coach_imported", t: "3x6’Z4 r=2’Z1" },
        { id: 3107, vi: 4, src: "coach_imported", t: "3x7’Z4 r=3’Z1" },
        { id: 3108, vi: 5, src: "coach_imported", t: "3x8’Z4 r=3’Z1" },
        { id: 3109, vi: 6, src: "coach_imported", t: "3x9’Z4 r=3’Z1" },
        { id: 3110, vi: 7, src: "coach_imported", t: "3x10’Z4 r=3’Z1" },
        { id: 3111, vi: 8, src: "coach_imported", t: "2x16’ Z4 r=5’ Z1" },
        { id: 3112, vi: 9, src: "coach_imported", t: "25’ Z4" },
        { id: 3113, vi: 10, src: "coach_imported", t: "35’Z4" },
      ] },
      { n: 7, block_id: 569, zvm: null, zvs: 2400, peldanos: [
        { id: 3164, vi: 1, src: "coach_imported", t: "6x3’30Z4 r=2’Z1" },
        { id: 3165, vi: 2, src: "coach_imported", t: "5x4’Z4 r=2’Z1" },
        { id: 3166, vi: 3, src: "coach_imported", t: "4x6’Z4 r=2’Z1" },
        { id: 3167, vi: 4, src: "coach_imported", t: "3x9’Z4 r=3’Z1" },
        { id: 3168, vi: 5, src: "coach_imported", t: "3x10’Z4 r=3’Z1" },
        { id: 3169, vi: 6, src: "coach_imported", t: "3x11’Z4 r=3’Z1" },
        { id: 3170, vi: 7, src: "coach_imported", t: "3x12’Z4 r=3’Z1" },
        { id: 3171, vi: 8, src: "coach_imported", t: "2x20’ Z4 r=5’ Z1" },
        { id: 3172, vi: 9, src: "coach_imported", t: "30’ Z4" },
        { id: 3173, vi: 10, src: "coach_imported", t: "40’Z4" },
      ] },
      { n: 8, block_id: 575, zvm: null, zvs: 2700, peldanos: [
        { id: 3224, vi: 1, src: "coach_imported", t: "6x3’30Z4 r=2’Z1" },
        { id: 3225, vi: 2, src: "coach_imported", t: "5x4’Z4 r=2’Z1" },
        { id: 3226, vi: 3, src: "coach_imported", t: "4x6’Z4 r=2’Z1" },
        { id: 3227, vi: 4, src: "coach_imported", t: "3x9’Z4 r=3’Z1" },
        { id: 3228, vi: 5, src: "coach_imported", t: "3x10’Z4 r=3’Z1" },
        { id: 3229, vi: 6, src: "coach_imported", t: "3x11’Z4 r=3’Z1" },
        { id: 3230, vi: 7, src: "coach_imported", t: "3x12’Z4 r=3’Z1" },
        { id: 3231, vi: 8, src: "coach_imported", t: "2x20’ Z4 r=5’ Z1" },
        { id: 3232, vi: 9, src: "coach_imported", t: "35’ Z4" },
        { id: 3233, vi: 10, src: "coach_imported", t: "45’Z4" },
      ] },
      { n: 9, block_id: 581, zvm: null, zvs: 3000, peldanos: [
        { id: 3284, vi: 1, src: "coach_imported", t: "6x4’Z4 r=2’Z1" },
        { id: 3285, vi: 2, src: "coach_imported", t: "5x5’Z4 r=2’Z1" },
        { id: 3286, vi: 3, src: "coach_imported", t: "4x7’Z4 r=2’Z1" },
        { id: 3287, vi: 4, src: "coach_imported", t: "3x10’Z4 r=3’Z1" },
        { id: 3288, vi: 5, src: "coach_imported", t: "3x12’Z4 r=3’Z1" },
        { id: 3289, vi: 6, src: "coach_imported", t: "3x14’Z4 r=3’Z1" },
        { id: 3290, vi: 7, src: "coach_imported", t: "3x16’Z4 r=3’Z1" },
        { id: 3291, vi: 8, src: "coach_imported", t: "2x23’ Z4 r=5’ Z1" },
        { id: 3292, vi: 9, src: "coach_imported", t: "40’ Z4" },
        { id: 3293, vi: 10, src: "coach_imported", t: "50’Z4" },
      ] },
      { n: 10, block_id: 587, zvm: null, zvs: 3300, peldanos: [
        { id: 3344, vi: 1, src: "coach_imported", t: "6x4’Z4 r=2’Z1" },
        { id: 3345, vi: 2, src: "coach_imported", t: "5x5’Z4 r=2’Z1" },
        { id: 3346, vi: 3, src: "coach_imported", t: "4x7’Z4 r=2’Z1" },
        { id: 3347, vi: 4, src: "coach_imported", t: "3x10’Z4 r=3’Z1" },
        { id: 3348, vi: 5, src: "coach_imported", t: "3x12’Z4 r=3’Z1" },
        { id: 3349, vi: 6, src: "coach_imported", t: "3x14’Z4 r=3’Z1" },
        { id: 3350, vi: 7, src: "coach_imported", t: "3x16’Z4 r=3’Z1" },
        { id: 3351, vi: 8, src: "coach_imported", t: "2x25’ Z4 r=5’ Z1" },
        { id: 3352, vi: 9, src: "coach_imported", t: "40’ Z4" },
        { id: 3353, vi: 10, src: "coach_imported", t: "55’Z4" },
      ] },
    ],
  },
  {
    disciplina: "ciclismo",
    zona: "Z3",
    objetivo: "desarrollo_progresion",
    niveles: [
      { n: 1, block_id: 624, zvm: null, zvs: 600, peldanos: [
        { id: 3583, vi: 1, src: "machine_generated", t: "2x5' Z3 r=3'Z1" },
      ] },
      { n: 2, block_id: 625, zvm: null, zvs: 840, peldanos: [
        { id: 3584, vi: 1, src: "machine_generated", t: "2x7' Z3 r=3'Z1" },
      ] },
      { n: 3, block_id: 626, zvm: null, zvs: 1080, peldanos: [
        { id: 3585, vi: 1, src: "coach_imported", t: "6x3' Z3 r=3'Z1" },
      ] },
      { n: 4, block_id: 627, zvm: null, zvs: 1260, peldanos: [
        { id: 3586, vi: 1, src: "machine_generated", t: "3x7' Z3 r=3'Z1" },
      ] },
      { n: 5, block_id: 628, zvm: null, zvs: 1440, peldanos: [
        { id: 3587, vi: 1, src: "coach_imported", t: "2x12' Z3 r=4'Z1" },
      ] },
      { n: 6, block_id: 629, zvm: null, zvs: 1680, peldanos: [
        { id: 3588, vi: 1, src: "coach_imported", t: "2x14' Z3 r=4'Z1" },
      ] },
      { n: 7, block_id: 630, zvm: null, zvs: 1800, peldanos: [
        { id: 3589, vi: 1, src: "coach_imported", t: "2x15' Z3 r=5'Z1" },
      ] },
      { n: 8, block_id: 631, zvm: null, zvs: 2160, peldanos: [
        { id: 3590, vi: 1, src: "coach_imported", t: "2x9' Z3 r=3'Z1 + 3x6' Z3 r=3'Z1" },
      ] },
      { n: 9, block_id: 632, zvm: null, zvs: 2520, peldanos: [
        { id: 3591, vi: 1, src: "machine_generated", t: "3x14' Z3 r=4'Z1" },
      ] },
      { n: 10, block_id: 633, zvm: null, zvs: 3000, peldanos: [
        { id: 3592, vi: 1, src: "machine_generated", t: "2x25' Z3 r=6'Z1" },
      ] },
    ],
  },
  {
    disciplina: "ciclismo",
    zona: "Z6",
    objetivo: "desarrollo_habilidad",
    niveles: [
      { n: 1, block_id: 155, zvm: null, zvs: 480, peldanos: [
        { id: 651, vi: 1, src: "coach_imported", t: "2x(2x2’ cuesta 5-7% PZ6 r’= 2’ PZ2) r’=5’PZ1" },
        { id: 656, vi: 2, src: "coach_imported", t: "2x(2x2’ cuesta 5-7% PZ6 r’= 2’ PZ2) r’=10’PZ1" },
        { id: 663, vi: 3, src: "coach_imported", t: "4x(2’ +1’ cuesta 5-7% PZ6 r’=3’/2’)r’=5’ PZ1" },
        { id: 670, vi: 4, src: "coach_imported", t: "4x2’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada" },
        { id: 677, vi: 5, src: "coach_imported", t: "7’PZ4/bajada; 5’ prog PZ4-PZ5/bajada; 3’PZ5/bajada; 1’PZ6/bajada;" },
        { id: 684, vi: 6, src: "coach_imported", t: "2x(4’ progresivos PZ3 a PZ6)r’:bajada" },
        { id: 691, vi: 7, src: "coach_imported", t: "8’ puerto progresivos PZ3 a PZ6" },
        { id: 698, vi: 8, src: "coach_imported", t: "4x2’ cuesta 5-7% PZ6 r’=2’ PZ2" },
        { id: 705, vi: 9, src: "coach_imported", t: "3x2’45\" progresivo PZ5 a PZ6 cuesta 5-7% r= bajada" },
        { id: 712, vi: 10, src: "coach_imported", t: "3x3’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada" },
      ] },
      { n: 2, block_id: 156, zvm: null, zvs: 480, peldanos: [
        { id: 719, vi: 1, src: "coach_imported", t: "2x(2x2’ cuesta 5-7% PZ6 r’= 2’ PZ2) r’=5’PZ1" },
        { id: 724, vi: 2, src: "coach_imported", t: "2x(2x2’ cuesta 5-7% PZ6 r’= 2’ PZ2) r’=10’PZ1" },
        { id: 731, vi: 3, src: "coach_imported", t: "4x(2’ +1’ cuesta 5-7% PZ6 r’=3’/2’)r’=5’ PZ1" },
        { id: 738, vi: 4, src: "coach_imported", t: "4x2’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada" },
        { id: 745, vi: 5, src: "coach_imported", t: "7’PZ4/bajada; 5’ prog PZ4-PZ5/bajada; 3’PZ5/bajada; 1’PZ6/bajada;" },
        { id: 752, vi: 6, src: "coach_imported", t: "2x(4’ progresivos PZ3 a PZ6)r’:bajada" },
        { id: 759, vi: 7, src: "coach_imported", t: "8’ puerto progresivos PZ3 a PZ6" },
        { id: 766, vi: 8, src: "coach_imported", t: "4x2’ cuesta 5-7% PZ6 r’=2’ PZ2" },
        { id: 773, vi: 9, src: "coach_imported", t: "3x2’45\" progresivo PZ5 a PZ6 cuesta 5-7% r= bajada" },
        { id: 780, vi: 10, src: "coach_imported", t: "3x3’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada" },
      ] },
      { n: 3, block_id: 157, zvm: null, zvs: 600, peldanos: [
        { id: 787, vi: 1, src: "coach_imported", t: "3x(2x2’ cuesta 5-7% PZ6 r’= 2’ PZ2) r’=5’PZ1" },
        { id: 792, vi: 2, src: "coach_imported", t: "2x(3x2’ cuesta 5-7% PZ6 r’= 2’ PZ2) r’=10’PZ1" },
        { id: 799, vi: 3, src: "coach_imported", t: "4x(2’ +1’ cuesta 5-7% PZ6 r’=3’/2’)r’=5’ PZ1" },
        { id: 806, vi: 4, src: "coach_imported", t: "5x2’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada" },
        { id: 813, vi: 5, src: "coach_imported", t: "8’PZ4/bajada; 4’ prog PZ4-PZ5/bajada; 3’PZ5/bajada; 2’PZ6/bajada;" },
        { id: 820, vi: 6, src: "coach_imported", t: "2x(5’ progresivos PZ3 a PZ6)r’:bajada" },
        { id: 827, vi: 7, src: "coach_imported", t: "10’ puerto progresivos PZ3 a PZ6" },
        { id: 834, vi: 8, src: "coach_imported", t: "5x2’ cuesta 5-7% PZ6 r’=2’ PZ2" },
        { id: 841, vi: 9, src: "coach_imported", t: "4x2’15 progresivo PZ5 a PZ6 cuesta 5-7% r= bajada" },
        { id: 848, vi: 10, src: "coach_imported", t: "4x2’30 progresivo PZ5 a PZ6 cuesta 5-7% r= bajada" },
      ] },
      { n: 4, block_id: 158, zvm: null, zvs: 600, peldanos: [
        { id: 855, vi: 1, src: "coach_imported", t: "3x(2x2’ cuesta 5-7% PZ6 r’= 2’ PZ2) r’=5’PZ1" },
        { id: 860, vi: 2, src: "coach_imported", t: "2x(3x2’ cuesta 5-7% PZ6 r’= 2’ PZ2) r’=10’PZ1" },
        { id: 867, vi: 3, src: "coach_imported", t: "4x(2’ +1’ cuesta 5-7% PZ6 r’=3’/2’)r’=5’ PZ1" },
        { id: 874, vi: 4, src: "coach_imported", t: "5x2’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada" },
        { id: 881, vi: 5, src: "coach_imported", t: "8’PZ4/bajada; 4’ prog PZ4-PZ5/bajada; 3’PZ5/bajada; 2’PZ6/bajada;" },
        { id: 888, vi: 6, src: "coach_imported", t: "2x(5’ progresivos PZ3 a PZ6)r’:bajada" },
        { id: 895, vi: 7, src: "coach_imported", t: "10’ puerto progresivos PZ3 a PZ6" },
        { id: 902, vi: 8, src: "coach_imported", t: "5x2’ cuesta 5-7% PZ6 r’=2’ PZ2" },
        { id: 909, vi: 9, src: "coach_imported", t: "4x2’15 progresivo PZ5 a PZ6 cuesta 5-7% r= bajada" },
        { id: 916, vi: 10, src: "coach_imported", t: "4x2’30 progresivo PZ5 a PZ6 cuesta 5-7% r= bajada" },
      ] },
      { n: 5, block_id: 159, zvm: null, zvs: 720, peldanos: [
        { id: 923, vi: 1, src: "coach_imported", t: "3x(2x2’ cuesta 5-7% PZ6 r’= 2’ PZ2) r’=5’PZ1" },
        { id: 928, vi: 2, src: "coach_imported", t: "2x(3x2’ cuesta 5-7% PZ6 r’= 2’ PZ2) r’=10’PZ1" },
        { id: 935, vi: 3, src: "coach_imported", t: "4x(2’ +1’ cuesta 5-7% PZ6 r’=3’/2’)r’=5’ PZ1" },
        { id: 942, vi: 4, src: "coach_imported", t: "6x2’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada" },
        { id: 949, vi: 5, src: "coach_imported", t: "8’PZ4/bajada; 4’ prog PZ4-PZ5/bajada; 3’PZ5/bajada; 2’PZ6/bajada;" },
        { id: 956, vi: 6, src: "coach_imported", t: "2x(6’ progresivos PZ3 a PZ6)r’:bajada" },
        { id: 963, vi: 7, src: "coach_imported", t: "12’ puerto progresivos PZ3 a PZ6" },
        { id: 970, vi: 8, src: "coach_imported", t: "6x2’ cuesta 5-7% PZ6 r’=2’ PZ2" },
        { id: 977, vi: 9, src: "coach_imported", t: "4x2’30 progresivo PZ5 a PZ6 cuesta 5-7% r= bajada" },
        { id: 984, vi: 10, src: "coach_imported", t: "4x3’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada" },
      ] },
      { n: 6, block_id: 160, zvm: null, zvs: 840, peldanos: [
        { id: 991, vi: 1, src: "coach_imported", t: "3x(2x2’ cuesta 5-7% PZ6 r’= 2’ PZ2) r’=5’PZ1" },
        { id: 996, vi: 2, src: "coach_imported", t: "2x(3x2’ cuesta 5-7% PZ6 r’= 2’ PZ2) r’=10’PZ1" },
        { id: 1003, vi: 3, src: "coach_imported", t: "4x(2’30 +1’ cuesta 5-7% PZ6 r’=3’/2’)r’=5’ PZ1" },
        { id: 1010, vi: 4, src: "coach_imported", t: "7x2’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada" },
        { id: 1017, vi: 5, src: "coach_imported", t: "10’PZ4/bajada; 5’ prog PZ4-PZ5/bajada; 4’PZ5/bajada; 3’PZ6/bajada;" },
        { id: 1024, vi: 6, src: "coach_imported", t: "2x(7’ progresivos PZ3 a PZ6)r’:bajada" },
        { id: 1031, vi: 7, src: "coach_imported", t: "14’ puerto progresivos PZ3 a PZ6" },
        { id: 1038, vi: 8, src: "coach_imported", t: "7x2’ cuesta 5-7% PZ6 r’=2’ PZ2" },
        { id: 1045, vi: 9, src: "coach_imported", t: "4x3’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada" },
        { id: 1052, vi: 10, src: "coach_imported", t: "5x3’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada" },
      ] },
      { n: 7, block_id: 161, zvm: null, zvs: 960, peldanos: [
        { id: 1059, vi: 1, src: "coach_imported", t: "4x(2x2’ cuesta 5-7% PZ6 r’= 2’ PZ2) r’=5’PZ1" },
        { id: 1064, vi: 2, src: "coach_imported", t: "2x(4x2’ cuesta 5-7% PZ6 r’= 2’ PZ2) r’=10’PZ1" },
        { id: 1071, vi: 3, src: "coach_imported", t: "4x(3’+1’ cuesta 5-7% PZ6 r’=3’/2’)r’=5’ PZ1" },
        { id: 1078, vi: 4, src: "coach_imported", t: "8x2’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada" },
        { id: 1085, vi: 5, src: "coach_imported", t: "10’PZ4/bajada; 7’ prog PZ4-PZ5/bajada; 5’PZ5/bajada; 3’PZ6/bajada; 1’all out" },
        { id: 1092, vi: 6, src: "coach_imported", t: "2x(8’ progresivos PZ3 a PZ6)r’:bajada" },
        { id: 1099, vi: 7, src: "coach_imported", t: "16’ puerto progresivos PZ3 a PZ6" },
        { id: 1106, vi: 8, src: "coach_imported", t: "8x2’ cuesta 5-7% PZ6 r’=2’ PZ2" },
        { id: 1113, vi: 9, src: "coach_imported", t: "6x3’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada" },
        { id: 1120, vi: 10, src: "coach_imported", t: "4x4’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada" },
      ] },
      { n: 8, block_id: 162, zvm: null, zvs: 960, peldanos: [
        { id: 1127, vi: 1, src: "coach_imported", t: "4x(2x2’ cuesta 5-7% PZ6 r’= 2’ PZ2) r’=5’PZ1" },
        { id: 1132, vi: 2, src: "coach_imported", t: "2x(4x2’ cuesta 5-7% PZ6 r’= 2’ PZ2) r’=10’PZ1" },
        { id: 1139, vi: 3, src: "coach_imported", t: "4x(3’+1’ cuesta 5-7% PZ6 r’=3’/2’)r’=5’ PZ1" },
        { id: 1146, vi: 4, src: "coach_imported", t: "8x2’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada" },
        { id: 1153, vi: 5, src: "coach_imported", t: "10’PZ4/bajada; 7’ prog PZ4-PZ5/bajada; 5’PZ5/bajada; 3’PZ6/bajada; 1’all out" },
        { id: 1160, vi: 6, src: "coach_imported", t: "2x(8’ progresivos PZ3 a PZ6)r’:bajada" },
        { id: 1167, vi: 7, src: "coach_imported", t: "16’ puerto progresivos PZ3 a PZ6" },
        { id: 1174, vi: 8, src: "coach_imported", t: "8x2’ cuesta 5-7% PZ6 r’=2’ PZ2" },
        { id: 1181, vi: 9, src: "coach_imported", t: "6x3’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada" },
        { id: 1188, vi: 10, src: "coach_imported", t: "4x4’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada" },
      ] },
      { n: 9, block_id: 163, zvm: null, zvs: 1080, peldanos: [
        { id: 1195, vi: 1, src: "coach_imported", t: "2x1’ PZ6 r’=2’ + 4x(2x2’ cuesta 5-7% PZ6 r’= 2’ PZ2) r’=5’PZ1" },
        { id: 1200, vi: 2, src: "coach_imported", t: "2x1’PZ6 r’=2’ + 2x(4x2’ cuesta 5-7% PZ6 r’= 2’ PZ2) r’=10’PZ1" },
        { id: 1207, vi: 3, src: "coach_imported", t: "4x(3’+1’30 cuesta 5-7% PZ6 r’=3’/2’)r’=5’ PZ1" },
        { id: 1214, vi: 4, src: "coach_imported", t: "9x2’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada" },
        { id: 1221, vi: 5, src: "coach_imported", t: "10’PZ4/bajada; 8’ prog PZ4-PZ5/bajada; 4’PZ5/bajada; 4’PZ6/bajada; 2’all out" },
        { id: 1228, vi: 6, src: "coach_imported", t: "2x(9’ progresivos PZ3 a PZ6)r’:bajada" },
        { id: 1235, vi: 7, src: "coach_imported", t: "18’ puerto progresivos PZ3 a PZ6" },
        { id: 1242, vi: 8, src: "coach_imported", t: "9x2’ cuesta 5-7% PZ6 r’=2’ PZ2" },
        { id: 1249, vi: 9, src: "coach_imported", t: "6x3’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada" },
        { id: 1256, vi: 10, src: "coach_imported", t: "5x4’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada" },
      ] },
      { n: 10, block_id: 164, zvm: null, zvs: 1200, peldanos: [
        { id: 1266, vi: 1, src: "coach_imported", t: "5x(2x2’ cuesta 5-7% PZ6 r’= 2’ PZ2) r’=5’PZ1" },
        { id: 1274, vi: 2, src: "coach_imported", t: "2x(5x2’ cuesta 5-7% PZ6 r’= 2’ PZ2) r’=10’PZ1" },
        { id: 1284, vi: 3, src: "coach_imported", t: "4x(3’+2’ cuesta 5-7% PZ6 r’=3’/2’)r’=5’ PZ1" },
        { id: 1294, vi: 4, src: "coach_imported", t: "10x2’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada" },
        { id: 1304, vi: 5, src: "coach_imported", t: "10’PZ4/bajada; 8’ prog PZ4-PZ5/bajada; 6’PZ5/bajada; 4’PZ6/bajada; 2’all out" },
        { id: 1314, vi: 6, src: "coach_imported", t: "2x(10’ progresivos PZ3 a PZ6)r’:bajada" },
        { id: 1324, vi: 7, src: "coach_imported", t: "20’ puerto progresivos PZ3 a PZ6" },
        { id: 1334, vi: 8, src: "coach_imported", t: "10x2’ cuesta 5-7% PZ6 r’=2’ PZ2" },
        { id: 1344, vi: 9, src: "coach_imported", t: "7x3’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada" },
        { id: 1354, vi: 10, src: "coach_imported", t: "5x4’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada" },
      ] },
    ],
  },
  {
    disciplina: "natacion",
    zona: "Z2",
    objetivo: "desarrollo_generico",
    niveles: [
      { n: 1, block_id: 398, zvm: 1200, zvs: null, peldanos: [
        { id: 2481, vi: 1, src: "coach_imported", t: "3x 2x200Z2/10\"" },
      ] },
      { n: 2, block_id: 432, zvm: 1400, zvs: null, peldanos: [
        { id: 2521, vi: 1, src: "coach_imported", t: "7x200/20\" BR PA Z2" },
      ] },
      { n: 3, block_id: 441, zvm: 1600, zvs: null, peldanos: [
        { id: 2530, vi: 1, src: "coach_imported", t: "8x200/10\" BR PA Z2" },
      ] },
      { n: 4, block_id: 450, zvm: 1800, zvs: null, peldanos: [
        { id: 2539, vi: 1, src: "coach_imported", t: "6x300/20\" BR PA Z2" },
      ] },
      { n: 5, block_id: 399, zvm: 2000, zvs: null, peldanos: [
        { id: 2482, vi: 1, src: "coach_imported", t: "5x400/20\" Z2 BR PA" },
      ] },
      { n: 6, block_id: 468, zvm: 2100, zvs: null, peldanos: [
        { id: 2557, vi: 1, src: "coach_imported", t: "7x300/15\" Z2 BR PA" },
      ] },
      { n: 7, block_id: 477, zvm: 2200, zvs: null, peldanos: [
        { id: 2566, vi: 1, src: "coach_imported", t: "11x200/10\"Z2 BR PA" },
      ] },
      { n: 8, block_id: 400, zvm: 2400, zvs: null, peldanos: [
        { id: 2483, vi: 1, src: "coach_imported", t: "12x200/10\"Z2 BR PA" },
      ] },
      { n: 9, block_id: 495, zvm: 2700, zvs: null, peldanos: [
        { id: 2584, vi: 1, src: "coach_imported", t: "3x 3x300/20\" Z2 BR PA" },
      ] },
      { n: 10, block_id: 504, zvm: 2800, zvs: null, peldanos: [
        { id: 2593, vi: 1, src: "coach_imported", t: "7x200/20\" BR PA Z2 7x200/20\" Z2" },
        { id: 3683, vi: 2, src: "coach_authored", t: "15x200Z2" },
        { id: 3684, vi: 3, src: "coach_authored", t: "17x200Z2" },
      ] },
    ],
  },
  {
    disciplina: "natacion",
    zona: "Z3",
    objetivo: "desarrollo_activar",
    niveles: [
      { n: 1, block_id: 524, zvm: 600, zvs: null, peldanos: [
        { id: 2688, vi: 1, src: "machine_generated", t: "6x100Z3 c/2'30\"" },
      ] },
      { n: 2, block_id: 525, zvm: 700, zvs: null, peldanos: [
        { id: 2690, vi: 1, src: "machine_generated", t: "7x100Z3 c/2'20\"" },
      ] },
      { n: 3, block_id: 512, zvm: 800, zvs: null, peldanos: [
        { id: 2595, vi: 1, src: "machine_generated", t: "8x100Z3 c/2'15\"" },
      ] },
      { n: 4, block_id: 526, zvm: 900, zvs: null, peldanos: [
        { id: 2692, vi: 1, src: "machine_generated", t: "9x100Z3 c/2'5\"" },
      ] },
      { n: 5, block_id: 527, zvm: 1000, zvs: null, peldanos: [
        { id: 2694, vi: 1, src: "machine_generated", t: "10x100Z3 c/2'" },
      ] },
      { n: 6, block_id: 528, zvm: 1000, zvs: null, peldanos: [
        { id: 2696, vi: 1, src: "machine_generated", t: "10x100Z3 c/1'55\"" },
      ] },
      { n: 7, block_id: 529, zvm: 1100, zvs: null, peldanos: [
        { id: 2698, vi: 1, src: "machine_generated", t: "11x100Z3 c/1'45\"" },
      ] },
      { n: 8, block_id: 530, zvm: 1200, zvs: null, peldanos: [
        { id: 2700, vi: 1, src: "machine_generated", t: "12x100Z3 c/1'40\"" },
      ] },
      { n: 9, block_id: 531, zvm: 1300, zvs: null, peldanos: [
        { id: 2702, vi: 1, src: "machine_generated", t: "13x100Z3 c/1'35\"" },
      ] },
      { n: 10, block_id: 532, zvm: 1400, zvs: null, peldanos: [
        { id: 2704, vi: 1, src: "machine_generated", t: "14x100Z3 c/1'30\"" },
      ] },
    ],
  },
  {
    disciplina: "natacion",
    zona: "Z4",
    objetivo: "desarrollo_progresion",
    niveles: [
      { n: 1, block_id: 604, zvm: 475, zvs: null, peldanos: [
        { id: 3560, vi: 1, src: "unknown", t: "475m continuo Z4" },
      ] },
      { n: 2, block_id: 605, zvm: 600, zvs: null, peldanos: [
        { id: 3561, vi: 1, src: "unknown", t: "600m continuo Z4" },
      ] },
      { n: 3, block_id: 606, zvm: 800, zvs: null, peldanos: [
        { id: 3562, vi: 1, src: "unknown", t: "2x100Z4 r=15\" · R=100Z1 · 2x200Z4 r=20\" · R=100Z1 · 300Z4" },
      ] },
      { n: 4, block_id: 607, zvm: 975, zvs: null, peldanos: [
        { id: 3563, vi: 1, src: "unknown", t: "975m continuo Z4" },
      ] },
      { n: 5, block_id: 608, zvm: 1150, zvs: null, peldanos: [
        { id: 3564, vi: 1, src: "unknown", t: "6x100Z4 r=10\" · R=100Z1 · 3x200Z4 r=20\" · R=100Z1 · 3x50Z4 r=10\"" },
        { id: 3565, vi: 2, src: "unknown", t: "4x100Z4 r=10\" R=100Z1 + 3x200Z4 r=15\" R=100Z1 + 300Z4 r=20\" + 50Z4 r=10\"" },
      ] },
      { n: 6, block_id: 609, zvm: 1350, zvs: null, peldanos: [
        { id: 3566, vi: 1, src: "unknown", t: "1350m continuo Z4" },
      ] },
      { n: 7, block_id: 610, zvm: 1550, zvs: null, peldanos: [
        { id: 3567, vi: 1, src: "unknown", t: "2x200Z4 r=15\" · R=100Z1 · 2x300Z4 r=20\" · R=100Z1 · 2x400Z4 r=25\"" },
      ] },
      { n: 8, block_id: 611, zvm: 1650, zvs: null, peldanos: [
        { id: 3568, vi: 1, src: "unknown", t: "1650m continuo Z4" },
      ] },
      { n: 9, block_id: 612, zvm: 1750, zvs: null, peldanos: [
        { id: 3569, vi: 1, src: "unknown", t: "1750m continuo Z4" },
      ] },
      { n: 10, block_id: 613, zvm: 1900, zvs: null, peldanos: [
        { id: 3570, vi: 1, src: "unknown", t: "1900m continuo Z4" },
      ] },
    ],
  },
  {
    disciplina: "natacion",
    zona: "Z6",
    objetivo: "desarrollo_habilidad",
    niveles: [
      { n: 1, block_id: 115, zvm: null, zvs: 420, peldanos: [
        { id: 2, vi: 1, src: "coach_imported", t: "3x(100Z6 r=100Z1 + 6x25 Z6 C/45\" )R=200Z1" },
        { id: 7, vi: 2, src: "coach_imported", t: "3x(100Z6 r=100Z1 + 3x50 Z6 C/1’30)R=200Z1" },
        { id: 12, vi: 3, src: "coach_imported", t: "2x (3x100 Z6 r=100Z1)R=200Z1" },
        { id: 17, vi: 4, src: "coach_imported", t: "2x(2x100Z6 r=100Z1 + 4x50 C/1’30)200Z1" },
        { id: 22, vi: 5, src: "coach_imported", t: "4x50 Z6 c/1’30 + 3x150 Z6 r=200 Z1" },
        { id: 27, vi: 6, src: "coach_imported", t: "3x(150Z6 r=100Z1 + 2x50 Z6 C/1’30) R=200Z1" },
        { id: 32, vi: 7, src: "coach_imported", t: "3x(150Z6 r=100Z1 + 100Z6 r=100Z1 )R=200Z1" },
        { id: 37, vi: 8, src: "coach_imported", t: "2x(2x150 Z6 r=100Z1 + 2x50 Z6C/1’30) R=200 Z1" },
        { id: 42, vi: 9, src: "coach_imported", t: "200 Z6 r=100Z1 + 2x150 Z6 r=100Z1 + 1x100" },
        { id: 47, vi: 10, src: "coach_imported", t: "3x200 Z6  r’=2’30 o 100 Z1" },
      ] },
      { n: 2, block_id: 116, zvm: null, zvs: 480, peldanos: [
        { id: 52, vi: 1, src: "coach_imported", t: "3x(100Z6 r=100Z1 + 6x25 Z6 C/45\" )R=200Z1" },
        { id: 57, vi: 2, src: "coach_imported", t: "3x(100Z6 r=100Z1 + 3x50 Z6 C/1’30)R=200Z1" },
        { id: 62, vi: 3, src: "coach_imported", t: "2x (3x100 Z6 r=100Z1)R=200Z1" },
        { id: 67, vi: 4, src: "coach_imported", t: "2x(2x100Z6 r=100Z1 + 4x50 C/1’30)200Z1" },
        { id: 72, vi: 5, src: "coach_imported", t: "4x50 Z6 c/1’30 + 3x150 Z6 r=200 Z1" },
        { id: 77, vi: 6, src: "coach_imported", t: "3x(150Z6 r=100Z1 + 2x50 Z6 C/1’30) R=200Z1" },
        { id: 82, vi: 7, src: "coach_imported", t: "3x(150Z6 r=100Z1 + 100Z6 r=100Z1 )R=200Z1" },
        { id: 87, vi: 8, src: "coach_imported", t: "2x(2x150 Z6 r=100Z1 + 2x50 Z6C/1’30) R=200 Z1" },
        { id: 92, vi: 9, src: "coach_imported", t: "200 Z6 r=100Z1 + 2x150 Z6 r=100Z1 + 1x100" },
        { id: 97, vi: 10, src: "coach_imported", t: "3x200 Z6  r’=2’30 o 100 Z1" },
      ] },
      { n: 3, block_id: 117, zvm: null, zvs: 540, peldanos: [
        { id: 102, vi: 1, src: "coach_imported", t: "3x(100Z6 r=100Z1 + 6x25 Z6 C/45\" )R=200Z1" },
        { id: 107, vi: 2, src: "coach_imported", t: "3x(100Z6 r=100Z1 + 3x50 Z6 C/1’30)R=200Z1" },
        { id: 112, vi: 3, src: "coach_imported", t: "2x (3x100 Z6 r=100Z1)R=200Z1" },
        { id: 117, vi: 4, src: "coach_imported", t: "2x(2x100Z6 r=100Z1 + 4x50 C/1’30)200Z1" },
        { id: 122, vi: 5, src: "coach_imported", t: "4x50 Z6 c/1’30 + 3x150 Z6 r=200 Z1" },
        { id: 127, vi: 6, src: "coach_imported", t: "3x(150Z6 r=100Z1 + 2x50 Z6 C/1’30) R=200Z1" },
        { id: 132, vi: 7, src: "coach_imported", t: "3x(150Z6 r=100Z1 + 100Z6 r=100Z1 )R=200Z1" },
        { id: 137, vi: 8, src: "coach_imported", t: "2x(2x150 Z6 r=100Z1 + 2x50 Z6C/1’30) R=200 Z1" },
        { id: 142, vi: 9, src: "coach_imported", t: "200 Z6 r=100Z1 + 2x150 Z6 r=100Z1 + 1x100" },
        { id: 147, vi: 10, src: "coach_imported", t: "3x200 Z6  r’=2’30 o 100 Z1" },
      ] },
      { n: 4, block_id: 118, zvm: null, zvs: 600, peldanos: [
        { id: 152, vi: 1, src: "coach_imported", t: "3x(150Z6 r=100Z1 + 6x25 Z6 C/45\" )R=200Z1" },
        { id: 157, vi: 2, src: "coach_imported", t: "3x(150Z6 r=100Z1 + 3x50 Z6 C/1’15)R=200Z1" },
        { id: 162, vi: 3, src: "coach_imported", t: "2x (3x150 Z6 r=100Z1)R=200Z1" },
        { id: 167, vi: 4, src: "coach_imported", t: "2x(2x150Z6 r=100Z1 + 4x50 C/1’15)200Z1" },
        { id: 172, vi: 5, src: "coach_imported", t: "6x50 Z6 c/1’15 + 3x150 Z6 r=200 Z1" },
        { id: 177, vi: 6, src: "coach_imported", t: "3x(150Z6 r=100Z1 + 2x50 Z6 C/1’15) R=200Z1" },
        { id: 182, vi: 7, src: "coach_imported", t: "3x(200Z6 r=100Z1 + 100Z6 r=100Z1 )R=200Z1" },
        { id: 187, vi: 8, src: "coach_imported", t: "2x(2x200 Z6 r=100Z1 + 4x50 Z6C/1’15) R=200 Z1" },
        { id: 192, vi: 9, src: "coach_imported", t: "200 Z6 r=100Z1 + 2x150 Z6 r=100Z1 + 2x100 C/2’15" },
        { id: 197, vi: 10, src: "coach_imported", t: "4x200 Z6  r’=2’30 o 100 Z1" },
      ] },
      { n: 5, block_id: 119, zvm: null, zvs: 660, peldanos: [
        { id: 202, vi: 1, src: "coach_imported", t: "3x(150Z6 r=100Z1 + 6x25 Z6 C/30\" )R=200Z1" },
        { id: 209, vi: 2, src: "coach_imported", t: "3x(150Z6 r=100Z1 + 3x50 Z6 C/1’15)R=200Z1" },
        { id: 216, vi: 3, src: "coach_imported", t: "2x (3x150 Z6 r=100Z1)R=200Z1" },
        { id: 223, vi: 4, src: "coach_imported", t: "2x(2x200Z6 r=100Z1 + 2x50 C/1’15)200Z1" },
        { id: 229, vi: 5, src: "coach_imported", t: "6x50 Z6 c/1’15 + 4x200 Z6 r=200 Z1" },
        { id: 235, vi: 6, src: "coach_imported", t: "3x(200Z6 r=100Z1 + 4x50 Z6 C/1’15) R=200Z1" },
        { id: 241, vi: 7, src: "coach_imported", t: "3x(200Z6 r=100Z1 + 100Z6 r=100Z1 )R=200Z1" },
        { id: 247, vi: 8, src: "coach_imported", t: "2x(2x200 Z6 r=100Z1 + 4x50 Z6C/1’) R=200 Z1" },
        { id: 253, vi: 9, src: "coach_imported", t: "250 Z6 r=100Z1 + 2x200 Z6 r=100Z1 + 2x100 C/2’" },
        { id: 259, vi: 10, src: "coach_imported", t: "4x250 Z6  r’=2’30 o 100 Z1" },
      ] },
      { n: 6, block_id: 120, zvm: null, zvs: 720, peldanos: [
        { id: 265, vi: 1, src: "coach_imported", t: "3x(150Z6 r=100Z1 + 6x25 Z6 C/30\" )R=200Z1" },
        { id: 272, vi: 2, src: "coach_imported", t: "3x(150Z6 r=100Z1 + 3x50 Z6 C/1’15)R=200Z1" },
        { id: 279, vi: 3, src: "coach_imported", t: "2x (3x150 Z6 r=100Z1)R=200Z1" },
        { id: 286, vi: 4, src: "coach_imported", t: "2x(2x200Z6 r=100Z1 + 2x50 C/1’15)200Z1" },
        { id: 292, vi: 5, src: "coach_imported", t: "6x50 Z6 c/1’15 + 4x200 Z6 r=200 Z1" },
        { id: 298, vi: 6, src: "coach_imported", t: "3x(200Z6 r=100Z1 + 4x50 Z6 C/1’) R=200Z1" },
        { id: 304, vi: 7, src: "coach_imported", t: "3x(200Z6 r=100Z1 + 100Z6 r=100Z1 )R=200Z1" },
        { id: 310, vi: 8, src: "coach_imported", t: "2x(2x200 Z6 r=100Z1 + 4x50 Z6C/1’) R=200 Z1" },
        { id: 316, vi: 9, src: "coach_imported", t: "250 Z6 r=100Z1 + 2x200 Z6 r=100Z1 + 2x100 C/2’" },
        { id: 322, vi: 10, src: "coach_imported", t: "4x250 Z6  r’=2’30 o 100 Z1" },
      ] },
      { n: 7, block_id: 121, zvm: null, zvs: 780, peldanos: [
        { id: 329, vi: 1, src: "coach_imported", t: "3x(150Z6 r=100Z1 + 6x50 Z6 C/1’ )R=200Z1" },
        { id: 337, vi: 2, src: "coach_imported", t: "3x(150Z6 r=100Z1 + 3x75Z6 C/1’30)R=200Z1" },
        { id: 345, vi: 3, src: "coach_imported", t: "2x (4x150 Z6 r=100Z1)R=200Z1" },
        { id: 353, vi: 4, src: "coach_imported", t: "2x(2x200Z6 r=100Z1 + 2x75 C/1’30)200Z1" },
        { id: 360, vi: 5, src: "coach_imported", t: "6x50 Z6 c/1’+ 5x200 Z6 r=200 Z1" },
        { id: 367, vi: 6, src: "coach_imported", t: "3x(250Z6 r=100Z1 + 4x50 Z6 C/1’) R=200Z1" },
        { id: 374, vi: 7, src: "coach_imported", t: "3x(250Z6 r=100Z1 + 100Z6 r=100Z1 )R=200Z1" },
        { id: 381, vi: 8, src: "coach_imported", t: "2x(2x250 Z6 r=100Z1 + 4x50 Z6C/1’) R=200 Z1" },
        { id: 388, vi: 9, src: "coach_imported", t: "2x250 Z6 r=100Z1 + 2x200 Z6 r=100Z1 + 2x100 C/2’" },
        { id: 395, vi: 10, src: "coach_imported", t: "5x250 Z6  r’=2’30 o 100 Z1" },
      ] },
      { n: 8, block_id: 122, zvm: null, zvs: 840, peldanos: [
        { id: 403, vi: 1, src: "coach_imported", t: "3x(200Z6 r=100Z1 + 6x50 Z6 C/1’ )R=200Z1" },
        { id: 412, vi: 2, src: "coach_imported", t: "3x(200Z6 r=100Z1 + 3x75Z6 C/1’30)R=200Z1" },
        { id: 421, vi: 3, src: "coach_imported", t: "2x (5x150 Z6 r=100Z1)R=200Z1" },
        { id: 430, vi: 4, src: "coach_imported", t: "2x(3x200Z6 r=100Z1 + 2x75 C/1’30)200Z1" },
        { id: 438, vi: 5, src: "coach_imported", t: "6x50 Z6 c/1’+ 6x200 Z6 r=200 Z1" },
        { id: 446, vi: 6, src: "coach_imported", t: "3x(250Z6 r=100Z1 + 5x50 Z6 C/1’) R=200Z1" },
        { id: 454, vi: 7, src: "coach_imported", t: "3x(250Z6 r=100Z1 + 150Z6 r=100Z1 )R=200Z1" },
        { id: 462, vi: 8, src: "coach_imported", t: "2x(2x250 Z6 r=100Z1 + 4x50 Z6C/1’) R=200 Z1" },
        { id: 470, vi: 9, src: "coach_imported", t: "2x250 Z6 r=100Z1 + 3x200 Z6 r=100Z1 + 4x100 C/1’45" },
        { id: 478, vi: 10, src: "coach_imported", t: "6x250 Z6  r’=2’30 o 100 Z1" },
      ] },
      { n: 9, block_id: 123, zvm: null, zvs: 900, peldanos: [
        { id: 486, vi: 1, src: "coach_imported", t: "3x(200Z6 r=100Z1 + 7x50 Z6 C/1’ )R=200Z1" },
        { id: 495, vi: 2, src: "coach_imported", t: "3x(200Z6 r=100Z1 + 4x75Z6 C/1’30)R=200Z1" },
        { id: 504, vi: 3, src: "coach_imported", t: "(6x150 Z6 r=100Z1)R=200Z1 + (5x150 Z6 r=100Z1)" },
        { id: 513, vi: 4, src: "coach_imported", t: "2x(3x200Z6 r=100Z1 + 3x75 C/1’30)200Z1" },
        { id: 521, vi: 5, src: "coach_imported", t: "6x50 Z6 c/1’+ 7x200 Z6 r=200 Z1" },
        { id: 529, vi: 6, src: "coach_imported", t: "3x(300Z6 r=100Z1 + 5x50 Z6 C/1’) R=200Z1" },
        { id: 537, vi: 7, src: "coach_imported", t: "3x(300Z6 r=100Z1 + 200Z6 r=100Z1 + 50Z6)R=200Z1" },
        { id: 545, vi: 8, src: "coach_imported", t: "2x(2x300 Z6 r=100Z1 + 5x50 Z6C/1’) R=200 Z1" },
        { id: 553, vi: 9, src: "coach_imported", t: "2x300 Z6 r=100Z1 + 3x200 Z6 r=100Z1 + 5x100 C/1’45" },
        { id: 561, vi: 10, src: "coach_imported", t: "6x300 Z6  r’=2’30 o 100 Z1" },
      ] },
      { n: 10, block_id: 124, zvm: 1800, zvs: 960, peldanos: [
        { id: 569, vi: 1, src: "coach_imported", t: "3x(200Z6 r=100Z1 + 8x50 Z6 C/1’ )R=200Z1" },
        { id: 578, vi: 2, src: "coach_imported", t: "3x(200Z6 r=100Z1 + 4x100Z6 C/1’45)R=200Z1" },
        { id: 587, vi: 3, src: "coach_imported", t: "2x(6x150 Z6 r=100Z1)R=200Z1" },
        { id: 596, vi: 4, src: "coach_imported", t: "2x(3x200Z6 r=100Z1 + 3x100 C/1’45)200Z1" },
        { id: 604, vi: 5, src: "coach_imported", t: "8x50 Z6 c/1’+ 7x200 Z6 r=200 Z1" },
        { id: 612, vi: 6, src: "coach_imported", t: "3x(300Z6 r=100Z1 + 6x50 Z6 C/1’) R=200Z1" },
        { id: 620, vi: 7, src: "coach_imported", t: "3x(300Z6 r=100Z1 + 200Z6 r=100Z1 + 100Z6)R=200Z1" },
        { id: 628, vi: 8, src: "coach_imported", t: "2x(2x300 Z6 r=100Z1 + 6x50 Z6C/1’) R=200 Z1" },
        { id: 636, vi: 9, src: "coach_imported", t: "2x300 Z6 r=100Z1 + 3x200 Z6 r=100Z1 + 6x100 C/1’45" },
        { id: 644, vi: 10, src: "coach_imported", t: "6x300 Z6  r’=2’30 o 100 Z1" },
      ] },
    ],
  },
  {
    disciplina: "natacion",
    zona: "Z6",
    objetivo: "mantenimiento",
    niveles: [
      { n: 1, block_id: 135, zvm: null, zvs: 60, peldanos: [
        { id: 3666, vi: 1, src: "machine_generated", t: "3x25Z6 C/45\"" },
        { id: 3667, vi: 2, src: "machine_generated", t: "1x50Z6 C/1’30 + 1x25Z6 C/45\"" },
        { id: 3668, vi: 3, src: "machine_generated", t: "1x75Z6 C/2’" },
      ] },
      { n: 2, block_id: 136, zvm: null, zvs: 120, peldanos: [
        { id: 3669, vi: 1, src: "machine_generated", t: "6x25Z6 C/45\"" },
        { id: 3670, vi: 2, src: "machine_generated", t: "3x50Z6 C/1’30" },
        { id: 3671, vi: 3, src: "machine_generated", t: "2x75Z6 C/2’" },
        { id: 3672, vi: 4, src: "machine_generated", t: "1x100Z6 C/2’15 + 2x25Z6 C/45\"" },
        { id: 3673, vi: 5, src: "machine_generated", t: "1x100Z6 C/2’15 + 1x50Z6 C/1’30" },
      ] },
      { n: 3, block_id: 137, zvm: null, zvs: 180, peldanos: [
        { id: 3613, vi: 1, src: "machine_generated", t: "2x50Z6 C/1’30 R=100Z1 + 4x25Z6 C/45\" R=100Z1 + 1x50Z5 C/1’30" },
        { id: 3614, vi: 2, src: "machine_generated", t: "2x(1x50Z6 C/1’30 + 3x25Z6 C/45\")R=100Z1" },
        { id: 3615, vi: 3, src: "machine_generated", t: "2x(2x50Z6 C/1’30 + 1x25Z6 C/45\")R=100Z1" },
        { id: 3616, vi: 4, src: "machine_generated", t: "1x100Z6 C/2’15 R=100Z1 + 2x50Z6 C/1’30 R=100Z1 + 2x25Z6 C/45\"" },
        { id: 3617, vi: 5, src: "machine_generated", t: "2x50Z6 C/1’30 R=100Z1 + 1x100Z6 C/2’15 R=100Z1 + 2x25Z6 C/45\"" },
        { id: 3618, vi: 6, src: "machine_generated", t: "2x(1x100Z6 C/2’15 + 1x25Z6 C/45\")R=100Z1" },
        { id: 3619, vi: 7, src: "machine_generated", t: "1x100Z6 C/2’15 + 1x50Z6 C/1’30 + 2x25Z6 C/45\" R=100Z1 + 1x50Z6 C/1’30" },
        { id: 3620, vi: 8, src: "machine_generated", t: "1x100Z6 C/2’15 + 1x50Z6 C/1’30 R=100Z1 + 2x50Z6 C/1’30" },
        { id: 3621, vi: 9, src: "machine_generated", t: "2x100Z6 C/2’15 R=150Z1 + 2x25Z6 C/45\"" },
        { id: 3622, vi: 10, src: "machine_generated", t: "2x100Z6 C/2’15 R=150Z1 + 1x50Z6 C/1’30" },
      ] },
      { n: 4, block_id: 138, zvm: null, zvs: 240, peldanos: [
        { id: 3623, vi: 1, src: "machine_generated", t: "2x50Z6 C/1’30 R=100Z1 + 6x25Z6 C/45\" R=100Z1 + 2x50Z5 C/1’30" },
        { id: 3624, vi: 2, src: "machine_generated", t: "2x(2x50Z6 C/1’30 + 3x25Z6 C/45\")R=150Z1" },
        { id: 3625, vi: 3, src: "machine_generated", t: "2x(3x50Z6 C/1’30 + 1x25Z6 C/45\")R=150Z1" },
        { id: 3626, vi: 4, src: "machine_generated", t: "2x100Z6 C/2’15 R=150Z1 + 1x50Z6 C/1’30 R=100Z1 + 4x25Z6 C/45\"" },
        { id: 3627, vi: 5, src: "machine_generated", t: "2x50Z6 C/1’30 R=150Z1 + 2x100Z6 C/2’15 R=150Z1 + 2x25Z6 C/45\"" },
        { id: 3628, vi: 6, src: "machine_generated", t: "2x(1x100Z6 C/2’15 + 3x25Z6 C/45\")R=150Z1" },
        { id: 3629, vi: 7, src: "machine_generated", t: "2x(1x100Z6 C/2’15 + 1x50Z6 C/1’30 + 1x25Z6 C/45\")R=150Z1" },
        { id: 3630, vi: 8, src: "machine_generated", t: "3x(1x100Z6 C/2’15)R=150Z1 + 2x25Z6 C/45\"" },
        { id: 3631, vi: 9, src: "machine_generated", t: "2x(1x100Z6 C/2’15 + 1x50Z6 C/1’30)R=200Z1 + 2x25Z6 C/45\"" },
        { id: 3632, vi: 10, src: "machine_generated", t: "2x(1x100Z6 C/2’15 + 1x75Z6 C/2’)R=200Z1" },
      ] },
      { n: 5, block_id: 139, zvm: null, zvs: 300, peldanos: [
        { id: 3633, vi: 1, src: "machine_generated", t: "2x50Z6 C/1’15 R=100Z1 + 8x25Z6 C/40\" R=100Z1 + 2x50Z5 C/1’15" },
        { id: 3634, vi: 2, src: "machine_generated", t: "2x(2x50Z6 C/1’15 + 4x25Z6 C/40\")R=150Z1" },
        { id: 3635, vi: 3, src: "machine_generated", t: "2x(4x50Z6 C/1’15)R=150Z1" },
        { id: 3636, vi: 4, src: "machine_generated", t: "2x100Z6 C/2’ R=150Z1 + 2x50Z6 C/1’15 R=100Z1 + 4x25Z6 C/40\"" },
        { id: 3637, vi: 5, src: "machine_generated", t: "2x50Z6 C/1’15 R=150Z1 + 2x100Z6 C/2’ R=150Z1 + 2x50Z6 C/1’15" },
        { id: 3638, vi: 6, src: "machine_generated", t: "2x(1x100Z6 C/2’ + 4x25Z6 C/40\")R=150Z1" },
        { id: 3639, vi: 7, src: "machine_generated", t: "2x(1x100Z6 C/2’ + 1x50Z6 C/1’15 + 2x25Z6 C/40\")R=150Z1" },
        { id: 3640, vi: 8, src: "machine_generated", t: "2x(1x100Z6 C/2’ + 2x50Z6 C/1’15)R=150Z1" },
        { id: 3641, vi: 9, src: "machine_generated", t: "2x(1x100Z6 C/2’ + 1x75Z6 C/1’40 + 1x25Z6 C/40\")R=200Z1" },
        { id: 3642, vi: 10, src: "machine_generated", t: "2x(2x100Z6 C/2’)R=200Z1" },
      ] },
      { n: 6, block_id: 140, zvm: null, zvs: 360, peldanos: [
        { id: 3643, vi: 1, src: "machine_generated", t: "2x50Z6 C/1’15 R=150Z1 + 12x25Z6 C/40\" R=100Z1 + 2x50Z5 C/1’15" },
        { id: 3644, vi: 2, src: "machine_generated", t: "2x(2x50Z6 C/1’15 + 6x25Z6 C/40\")R=200Z1" },
        { id: 3645, vi: 3, src: "machine_generated", t: "3x(3x50Z6 C/1’15 + 1x25Z6 C/40\")R=200Z1" },
        { id: 3646, vi: 4, src: "machine_generated", t: "3x100Z6 C/2’ R=200Z1 + 2x50Z6 C/1’15 R=150Z1 + 4x25Z6 C/40\"" },
        { id: 3647, vi: 5, src: "machine_generated", t: "2x50Z6 C/1’15 R=200Z1 + 3x100Z6 C/2’ R=200Z1 + 2x50Z6 C/1’15" },
        { id: 3648, vi: 6, src: "machine_generated", t: "3x(1x100Z6 C/2’ + 3x25Z6 C/40\")R=200Z1" },
        { id: 3649, vi: 7, src: "machine_generated", t: "3x(1x100Z6 C/2’ + 1x50Z6 C/1’15 + 1x25Z6 C/40\")R=200Z1" },
        { id: 3650, vi: 8, src: "machine_generated", t: "3x(1x100Z6 C/2’ + 1x50Z6 C/1’15)R=200Z1" },
        { id: 3651, vi: 9, src: "machine_generated", t: "2x(2x100Z6 C/2’ + 2x25Z6 C/40\")R=250Z1" },
        { id: 3652, vi: 10, src: "machine_generated", t: "2x(2x100Z6 C/2’ + 1x50Z6 C/1’15)R=250Z1" },
      ] },
      { n: 7, block_id: 141, zvm: null, zvs: 420, peldanos: [
        { id: 3653, vi: 1, src: "machine_generated", t: "3x50Z6 C/1’ R=150Z1 + 12x25Z6 C/30\" R=100Z1 + 3x50Z5 C/1’" },
        { id: 3654, vi: 2, src: "machine_generated", t: "2x(3x50Z6 C/1’ + 6x25Z6 C/30\")R=200Z1" },
        { id: 3655, vi: 3, src: "machine_generated", t: "3x(4x50Z6 C/1’)R=200Z1" },
        { id: 3656, vi: 4, src: "machine_generated", t: "3x100Z6 C/1’50 R=200Z1 + 3x50Z6 C/1’ R=150Z1 + 6x25Z6 C/30\"" },
        { id: 3657, vi: 5, src: "machine_generated", t: "3x50Z6 C/1’ R=200Z1 + 3x100Z6 C/1’50 R=200Z1 + 3x50Z6 C/1’" },
        { id: 3658, vi: 6, src: "machine_generated", t: "3x(1x100Z6 C/1’50 + 4x25Z6 C/30\")R=200Z1" },
        { id: 3659, vi: 7, src: "machine_generated", t: "3x(1x100Z6 C/1’50 + 1x50Z6 C/1’ + 2x25Z6 C/30\")R=200Z1" },
        { id: 3660, vi: 8, src: "machine_generated", t: "3x(1x100Z6 C/1’50 + 2x50Z6 C/1’)R=200Z1" },
        { id: 3661, vi: 9, src: "machine_generated", t: "2x(2x100Z6 C/1’50 + 2x50Z6 C/1’)R=300Z1" },
        { id: 3662, vi: 10, src: "machine_generated", t: "2x(3x100Z6 C/1’50)R=300Z1" },
      ] },
      { n: 8, block_id: 142, zvm: null, zvs: 480, peldanos: [
        { id: 401, vi: 1, src: "coach_imported", t: "4x50Z6 C/1’ R=150Z1 + 12x25Z6 C/30\" R=100Z1 + 4x50Z5 C/1’" },
        { id: 410, vi: 2, src: "coach_imported", t: "2x(4x50Z6 C/1’ + 4x25Z6 C/30\")R=200Z1" },
        { id: 419, vi: 3, src: "coach_imported", t: "3x(3x50Z6 C/1’+3x25 C/30\") R=200Z1" },
        { id: 428, vi: 4, src: "coach_imported", t: "3x100z6 C/1’50 R=200Z1 + 4x50Z6 C/1’ R=150Z1 + 8X25Z6 C/30\"" },
        { id: 436, vi: 5, src: "coach_imported", t: "4x50Z6 C/1’R=200Z1 + 3x100Z6 C/1’50 R=200Z1 + 4x50Z6 C/1’" },
        { id: 444, vi: 6, src: "coach_imported", t: "3x(100Z6 C/1’50 + 5x25Z6 C/30\")R=200Z1" },
        { id: 452, vi: 7, src: "coach_imported", t: "3x(100Z6 C/1’50 + 2x50Z6 C/1’ + 2x25Z6 C/30\")R=200Z1" },
        { id: 460, vi: 8, src: "coach_imported", t: "3x(100Z6 C/1’50 + 2x50Z6 C/1’)R=200Z1" },
        { id: 468, vi: 9, src: "coach_imported", t: "3x(2x100Z6 C/1’50 + 2x25Z6 C/35’)R=300Z1" },
        { id: 476, vi: 10, src: "coach_imported", t: "3x(2x100Z6 C/1’50 +1x50Z6)R=300Z1" },
      ] },
      { n: 9, block_id: 143, zvm: null, zvs: 540, peldanos: [
        { id: 484, vi: 1, src: "coach_imported", t: "5x50Z6 C/1’ R=150Z1 + 12x25Z6 C/30\" R=100Z1 + 5x50Z5 C/1’" },
        { id: 493, vi: 2, src: "coach_imported", t: "2x(5x50Z6 C/1’ + 6x25Z6 C/30\")R=200Z1" },
        { id: 502, vi: 3, src: "coach_imported", t: "3x(4x50Z6 C/1’+2x25 C/30\") R=200Z1" },
        { id: 511, vi: 4, src: "coach_imported", t: "3x100z6 C/1’45 R=200Z1 + 5x50Z6 C/1’ R=150Z1 + 10X25Z6 C/30\"" },
        { id: 519, vi: 5, src: "coach_imported", t: "5x50Z6 C/1’R=200Z1 + 3x100Z6 C/1’45 R=200Z1 + 5x50Z6 C/1’" },
        { id: 527, vi: 6, src: "coach_imported", t: "3x(100Z6 C/1’45 + 6x25Z6 C/30\")R=200Z1" },
        { id: 535, vi: 7, src: "coach_imported", t: "3x(100Z6 C/1’45 + 2x50Z6 C/1’ + 3x25Z6 C/30\")R=200Z1" },
        { id: 543, vi: 8, src: "coach_imported", t: "3x(100Z6 C/1’45 + 3x50Z6 C/1’)R=200Z1" },
        { id: 551, vi: 9, src: "coach_imported", t: "3x(2x100Z6 C/1’45 + 1x50Z6 C/1’)R=300Z1" },
        { id: 559, vi: 10, src: "coach_imported", t: "3x(2x100Z6 C/1’45 +1x75Z6)R=300Z1" },
      ] },
      { n: 10, block_id: 144, zvm: null, zvs: 600, peldanos: [
        { id: 567, vi: 1, src: "coach_imported", t: "6x50Z6 C/1’ R=150Z1 + 12x25Z6 C/30\" R=100Z1 + 6x50Z5 C/1’" },
        { id: 576, vi: 2, src: "coach_imported", t: "2x(6x50Z6 C/1’ + 6x25Z6 C/30\")R=200Z1" },
        { id: 585, vi: 3, src: "coach_imported", t: "3x(6x50Z6 C/1’) R=200Z1" },
        { id: 594, vi: 4, src: "coach_imported", t: "3x100z6 C/1’45 R=200Z1 + 6x50Z6 C/1’ R=150Z1 + 12X25Z6 C/30\"" },
        { id: 602, vi: 5, src: "coach_imported", t: "6x50Z6 C/1’R=200Z1 + 3x100Z6 C/1’45 R=200Z1 + 6x50Z6 C/1’" },
        { id: 610, vi: 6, src: "coach_imported", t: "3x(100Z6 C/1’45 + 8x25Z6 C/30\")R=200Z1" },
        { id: 618, vi: 7, src: "coach_imported", t: "3x(100Z6 C/1’45 + 2x50Z6 C/1’ + 4x25Z6 C/30\")R=200Z1" },
        { id: 626, vi: 8, src: "coach_imported", t: "3x(100Z6 C/1’45 + 4x50Z6 C/1’)R=200Z1" },
        { id: 634, vi: 9, src: "coach_imported", t: "3x(2x100Z6 C/1’45 + 2x50Z6 C/1’)R=300Z1" },
        { id: 642, vi: 10, src: "coach_imported", t: "3x(3x100Z6 C/1’45)R=300Z1" },
      ] },
    ],
  },
];

/** La celda del fixture en la forma que leen el oráculo y la derivación. */
export function celdaDeFixture(c: CeldaFija): CeldaDerivable {
  return {
    disciplina: c.disciplina,
    zona: c.zona,
    objetivo: c.objetivo,
    niveles: c.niveles.map((n) => ({ nivel: n.n, block_id: n.block_id, zona_m: n.zvm, zona_s: n.zvs })),
    peldanos: c.niveles.flatMap((n) =>
      n.peldanos
        .filter((p) => p.vi !== null)
        .map((p) => ({ workout_id: p.id, nivel: n.n, variation_index: p.vi!, texto: p.t, source: p.src })),
    ),
  };
}

/** Una celda del fixture por su coordenada. */
export function celdaFija(disciplina: DisciplineCode, zona: string, objetivo: string): CeldaDerivable {
  const c = CELDAS_ORACULO.find((x) => x.disciplina === disciplina && x.zona === zona && x.objetivo === objetivo);
  if (!c) throw new Error(`no está en el fixture: ${disciplina}·${zona}·${objetivo}`);
  return celdaDeFixture(c);
}
