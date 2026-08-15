# A/B de modelo `workout_variation` — CATÁLOGO (columna + escalera) · para el entrenador-juez
> Modelos: gpt-5-mini, gpt-5-nano. Misma ancla/coach como referencia. NADA sembrado.
> Cada peldaño lleva su dureza MEDIDA `[dureza · d(ensidad) · c(ontinuidad)]` (misma medida que hardness-validate.ts).

## COLUMNA · carrera Z4 desarrollo_habilidad
N10 (ancla dada): 16x1000Z4 r=1’30" [dureza 0.06 · d 1.00 · c 0.06]

### REAL coach (N1..N9)
N1: 8x500Z4 r=1’ [dureza 0.13 · d 1.00 · c 0.13]
N2: 8x500Z4 r=1’ [dureza 0.13 · d 1.00 · c 0.13]
N3: 10x500Z4 r=1’ [dureza 0.10 · d 1.00 · c 0.10]
N4: 10x500Z4 r=1’ [dureza 0.10 · d 1.00 · c 0.10]
N5: 7x1000Z4 r=1’30 [dureza 0.14 · d 1.00 · c 0.14]
N6: 9x1000Z4 r=1’30 [dureza 0.11 · d 1.00 · c 0.11]
N7: 11x1000Z4 r=1’30" [dureza 0.09 · d 1.00 · c 0.09]
N8: 13x1000Z4 r=1’30" [dureza 0.08 · d 1.00 · c 0.08]
N9: 15x1000Z4 r=1’30" [dureza 0.07 · d 1.00 · c 0.07]

### gpt-5-mini (53s)
N1: 6x500Z4 r=1’30" [dureza 0.17 · d 1.00 · c 0.17]
N2: 8x500Z4 r=1’30" [dureza 0.13 · d 1.00 · c 0.13]
N3: 10x500Z4 r=1’30" [dureza 0.10 · d 1.00 · c 0.10]
N4: 5x1000Z4 r=1’30" [dureza 0.20 · d 1.00 · c 0.20]
N5: 6x1000Z4 r=1’30" [dureza 0.17 · d 1.00 · c 0.17]
N6: 8x1000Z4 r=1’30" [dureza 0.13 · d 1.00 · c 0.13]
N7: 8x1000Z4 r=1’30" [dureza 0.13 · d 1.00 · c 0.13]
N8: 12x1000Z4 r=1’30" [dureza 0.08 · d 1.00 · c 0.08]
N9: 12x1000Z4 r=1’30" [dureza 0.08 · d 1.00 · c 0.08]
_rationale:_ Escalado por peldaños usando únicamente las dos mecánicas permitidas: quitar repeticiones enteras (mecánica a) o reducir la distancia por serie (1000→500, mecánica b). Se mantiene Z4 y el recupero r=1’30"; además hay niveles idénticos consecutivos (N6=N7, N8=N9) siguiendo la doctrina del entrenador.

### gpt-5-nano (84s)
N1: 9x700Z4 r=1’30" [dureza 0.11 · d 1.00 · c 0.11]
N2: 10x700Z4 r=1’30" [dureza 0.10 · d 1.00 · c 0.10]
N3: 11x700Z4 r=1’30" [dureza 0.09 · d 1.00 · c 0.09]
N4: 12x700Z4 r=1’30" [dureza 0.08 · d 1.00 · c 0.08]
N5: 13x700Z4 r=1’30" [dureza 0.08 · d 1.00 · c 0.08]
N6: 14x700Z4 r=1’30" [dureza 0.07 · d 1.00 · c 0.07]
N7: 15x700Z4 r=1’30" [dureza 0.07 · d 1.00 · c 0.07]
N8: 15x700Z4 r=1’30" [dureza 0.07 · d 1.00 · c 0.07]
N9: 15x1000Z4 r=1’30" [dureza 0.07 · d 1.00 · c 0.07]
_rationale:_ Escalado con Z4 fijo. N9 reduce una repetición (mecánica (a)) respecto a N10 y N8/N7 aplican reducción de metros manteniendo repeticiones (mecánica (b)), logrando un descenso progresivo del volumen sin cambiar la zona objetivo.