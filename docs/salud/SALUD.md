# Salud de la app — última pasada

> **Generado. No lo edites a mano.** Lo escribe `npm run salud`.
>
> Pasada del **2026-10-11 11:13 UTC**, lanzada desde **local**, sobre el commit `7fbf249`.

La señal no es el número: es que **empeore**. Cada fila se compara con la pasada anterior, no con un objetivo. Y cada número lleva su población, porque una cifra sin denominador no es una medida.

**2 empeoran · 0 no se pudieron medir · 4 mejoran · 6 se mueven (no se juzgan) · 1 siguen igual · 0 nuevas.**

| | qué se mide | ahora | antes | sobre qué población |
|---|---|---|---|---|
| ▲ EMPEORA | Celdas de nado que escriben la salida como tú (C/…) | **1746** de 2810 (62.1%) | 1785 de 2842 | celdas de natación pintadas |
| ▲ EMPEORA | Celdas que se pintan idénticas a otra de su columna | **70** de 12337 (0.6%) | 36 de 12460 | celdas pintadas en las rejillas |
| ~ se mueve | Celdas que la rejilla ha tenido que retirar por repetidas | **626** de 12963 (4.8%) | 368 de 12828 | celdas que la rejilla llegó a plantear |
| ~ se mueve | Celdas de nado con el descanso escrito en metros | **197** de 2810 (7.0%) | 197 de 2842 | celdas de natación pintadas |
| ~ se mueve | Reglas que te enseña y que ningún cálculo aplica | **1** de 160 (0.6%) | 1 de 149 | reglas de doctrina escritas en el código (37 salen citadas en algún aviso) |
| ~ se mueve | Doctrina tuya escrita y sin enchufar | **4** de 1419 (0.3%) | 4 de 1438 | piezas de código de la biblioteca |
| ~ se mueve | Guardados como una sola pieza aunque la estructura repite | **20** de 3066 (0.7%) | 20 de 3056 | entrenos cuya estructura repite un bloque más de una vez |
| ~ se mueve | Entrenos con la dureza al tope siendo series | **18** de 3066 (0.6%) | 18 de 3056 | entrenos cuya estructura repite un bloque más de una vez |
| ▼ mejora | El censo de la biblioteca, desfasado | **0** de 1 (0.0%) | 1 de 1 | censo (docs/biblioteca/INVENTARIO.md) |
| ▼ mejora | Misma forma en la columna, distinto descanso | **3737** de 12337 (30.3%) | 4161 de 12460 | celdas pintadas en las rejillas |
| ▼ mejora | Código que no ejecuta nadie y que nadie ha mirado | **2** de 1419 (0.1%) | 14 de 1438 | piezas de código de la biblioteca |
| ▼ mejora | Entrenos por los que el plan no puede elegir | **0** de 3416 (0.0%) | 10 de 3416 | entrenos del catálogo |
| = igual | Rejillas que la pantalla no puede enseñar | **3** de 475 (0.6%) | 3 de 475 | rejillas del catálogo (una por nivel de cada bloque) |

## Lo que hay que mirar

### Celdas de nado que escriben la salida como tú (C/…)

EMPEORA: de 62.8% a 62.1% (-0.7 puntos) — 1746 de 2810 celdas de natación pintadas · ojo: el suelo se ha movido, antes eran 2842 y ahora 2810

- `en tiempo sin salida: 832 · sin descanso que escribir: 35`

### Celdas que se pintan idénticas a otra de su columna

EMPEORA: de 0.3% a 0.6% (+0.3 puntos) — 70 de 12337 celdas pintadas en las rejillas · ojo: el suelo se ha movido, antes eran 12460 y ahora 12337

- `natacion|Z6|desarrollo_activar|1|105 · 1x100Z6 + 10x50Z6 C/2'15" + C/1'30"`
- `natacion|Z6|desarrollo_activar|1|105 · 2x(2x100Z6 + 2x50Z6) C/2'15" + C/1'30" R=100Z1`
- `natacion|Z6|desarrollo_activar|2|106 · 1x100Z6 + 10x50Z6 C/2'15" + C/1'30"`
- `natacion|Z6|desarrollo_activar|2|106 · 2x(2x100Z6 + 2x50Z6) C/2'15" + C/1'30" R=100Z1`
- `natacion|Z6|desarrollo_activar|3|107 · 1x100Z6 + 10x50Z6 C/2'15" + C/1'30"`
- `natacion|Z6|desarrollo_activar|3|107 · 2x(2x100Z6 + 2x50Z6) C/2'15" + C/1'30" R=100Z1`
- `natacion|Z6|desarrollo_activar|4|108 · 1x100Z6 + 10x50Z6 C/2'15" + C/1'30"`
- `natacion|Z6|desarrollo_activar|4|108 · 2x(2x100Z6 + 2x50Z6) C/2'15" + C/1'30" R=100Z1`
- `natacion|Z8|desarrollo_generico|5|255 · 6x50Z8 C/2'`
- `natacion|Z8|desarrollo_generico|6|256 · 6x50Z8 C/2'`

## Sigue señalado, aunque no sea una regresión

Se mueve el porcentaje y **no** la cuenta de lo que está mal — o las dos lecturas se contradicen. Se enseña para que no se olvide; no hace fallar nada.

### Celdas que la rejilla ha tenido que retirar por repetidas

se mueve: de 2.9% a 4.8% (+2.0 puntos) — 626 de 12963 celdas que la rejilla llegó a plantear · ojo: el suelo se ha movido, antes eran 12828 y ahora 12963

- `filas que quedan enteras en blanco al retirar: 29`

### Celdas de nado con el descanso escrito en metros

se mueve el SUELO, no la cuenta: siguen siendo 197 — el porcentaje va de 6.9% a 7.0% (+0.1 puntos) porque cambió el denominador, no porque haya más. 197 de 2810 celdas de natación pintadas · ojo: el suelo se ha movido, antes eran 2842 y ahora 2810

- `natacion|Z6|desarrollo_habilidad|1|115 · 12x50Z6 r≈50Z1`
- `natacion|Z6|desarrollo_habilidad|1|115 · 2x(3x100Z6) r=100Z1 R=200Z1`
- `natacion|Z6|desarrollo_habilidad|1|115 · 8x75Z6 r≈50Z1`
- `natacion|Z6|desarrollo_habilidad|1|115 · 6x100Z6 r≈50Z1`
- `natacion|Z6|desarrollo_habilidad|1|115 · 4x150Z6 r≈100Z1`
- `natacion|Z6|desarrollo_habilidad|1|115 · 3x(1x150Z6 + 2x25Z6) R=300Z1`
- `natacion|Z6|desarrollo_habilidad|1|115 · 2x200Z6 + 2x100Z6 r=50Z1`
- `natacion|Z6|desarrollo_habilidad|1|115 · 3x200Z6 r=100Z1`
- `natacion|Z6|desarrollo_habilidad|1|115 · 13x50Z6 r≈50Z1`
- `natacion|Z6|desarrollo_habilidad|1|115 · 2x(13x25Z6) r=50Z1 R=100Z1`

### Reglas que te enseña y que ningún cálculo aplica

se mueve el SUELO, no la cuenta: siguen siendo 1 — el porcentaje va de 0.7% a 0.6% (-0.0 puntos) porque cambió el denominador, no porque haya más. 1 de 160 reglas de doctrina escritas en el código (37 salen citadas en algún aviso) · ojo: el suelo se ha movido, antes eran 149 y ahora 160

- `lib/athletes/injuries.ts:446 · ALIAS_LONG_BOUT_CAP_MIN = 8 — sale escrita en 2 texto(s) y ningún cálculo la lee (lib/athletes/injuries.ts)`

### Doctrina tuya escrita y sin enchufar

se mueve el SUELO, no la cuenta: siguen siendo 4 — el porcentaje va de 0.3% a 0.3% (+0.0 puntos) porque cambió el denominador, no porque haya más. 4 de 1419 piezas de código de la biblioteca · ojo: el suelo se ha movido, antes eran 1438 y ahora 1419

- `lib/library/hueco-sin-rellenar.ts#ETIQUETA_HUECO`
- `lib/library/hueco-sin-rellenar.ts#EXPLICACION_HUECO`
- `lib/library/warmup-doctrine.ts#FRECUENCIA_ACTIVACION_POR_ZONA`
- `lib/library/warmup-doctrine.ts#ACTIVACION_REPS_POR_NIVEL`

### Guardados como una sola pieza aunque la estructura repite

se mueve el SUELO, no la cuenta: siguen siendo 20 — el porcentaje va de 0.7% a 0.7% (-0.0 puntos) porque cambió el denominador, no porque haya más. 20 de 3066 entrenos cuya estructura repite un bloque más de una vez · ojo: el suelo se ha movido, antes eran 3056 y ahora 3066

- `#1262 · dureza 1 · piezas 1 · 6x8’ PZ4, subiendo puerto`
- `#1270 · dureza 1 · piezas 1 · 4x12’ PZ4, subiendo puerto`
- `#1280 · dureza 1 · piezas 1 · 3x17’ PZ4, subiendo puerto`
- `#1290 · dureza 1 · piezas 1 · 2x25’ PZ4, subiendo puerto`
- `#1310 · dureza 1 · piezas 1 · 6x10’ PZ4, subiendo puerto`
- `#1311 · dureza 0.9608695652173913 · piezas 1 · 5x4’ PZ5 cuesta 5% alcanzando 95%fcmax en el ultimo minuto. `
- `#1320 · dureza 1 · piezas 1 · 4x15’ PZ4, subiendo puerto`
- `#1321 · dureza 0.9608695652173913 · piezas 1 · 4x5’ PZ5 cuesta 5% alcanzando 95%fcmax en el ultimo minuto. `
- `#1330 · dureza 1 · piezas 1 · 3x20’ PZ4, subiendo puerto`
- `#1340 · dureza 1 · piezas 1 · 2x30’ PZ4, subiendo puerto`

### Entrenos con la dureza al tope siendo series

se mueve el SUELO, no la cuenta: siguen siendo 18 — el porcentaje va de 0.6% a 0.6% (-0.0 puntos) porque cambió el denominador, no porque haya más. 18 de 3066 entrenos cuya estructura repite un bloque más de una vez · ojo: el suelo se ha movido, antes eran 3056 y ahora 3066

- `#1262 · dureza 1 · piezas 1 · 6x8’ PZ4, subiendo puerto`
- `#1270 · dureza 1 · piezas 1 · 4x12’ PZ4, subiendo puerto`
- `#1280 · dureza 1 · piezas 1 · 3x17’ PZ4, subiendo puerto`
- `#1290 · dureza 1 · piezas 1 · 2x25’ PZ4, subiendo puerto`
- `#1310 · dureza 1 · piezas 1 · 6x10’ PZ4, subiendo puerto`
- `#1320 · dureza 1 · piezas 1 · 4x15’ PZ4, subiendo puerto`
- `#1330 · dureza 1 · piezas 1 · 3x20’ PZ4, subiendo puerto`
- `#1340 · dureza 1 · piezas 1 · 2x30’ PZ4, subiendo puerto`
- `#3550 · dureza 1 · piezas 1 · 10' suaves + 4x40" progresivos + 5' suaves`
- `#3551 · dureza 1 · piezas 1 · 15' suaves + 6x40" progresivos + 5' suaves`

## Qué corre, de qué clase y qué cuesta

| comprobación | clase | tardó | estado |
|---|---|---|---|
| El censo de la biblioteca y la doctrina sin enchufar | `codigo` | 14.3 s | ✓ 3 medidas |
| Reglas que te enseña y que no aplica | `codigo` | 1.8 s | ✓ 1 medida |
| Lo que pinta la rejilla | `lectura` | 96.9 s | ✓ 6 medidas |
| La dureza por la que el plan elige | `lectura` | 0.5 s | ✓ 3 medidas |
| El listón del generador | `modelo` | — | ⏸ **no se ha lanzado** — cuesta dinero (~$0.045). Se lanza a mano: `npm run salud -- --solo liston-generador --gastar` |

Las tres clases **no se pueden tratar igual**: `codigo` es gratis y corre cuando quieras; `lectura` cuesta tiempo y por eso corre periódicamente y se guarda con su fecha; `modelo` cuesta **dinero** y solo corre si se le pide a ella sola, diciendo antes lo que va a costar.
