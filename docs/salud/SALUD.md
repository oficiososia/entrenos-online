# Salud de la app — última pasada

> **Generado. No lo edites a mano.** Lo escribe `npm run salud`.
>
> Pasada del **2026-08-29 08:37 UTC**, lanzada desde **local**, sobre el commit `11d1517`.

La señal no es el número: es que **empeore**. Cada fila se compara con la pasada anterior, no con un objetivo. Y cada número lleva su población, porque una cifra sin denominador no es una medida.

**2 empeoran · 0 no se pudieron medir · 1 mejoran · 1 se mueven (contexto) · 9 siguen igual · 0 nuevas.**

| | qué se mide | ahora | antes | sobre qué población |
|---|---|---|---|---|
| ▲ EMPEORA | Código que no ejecuta nadie y que nadie ha mirado | **14** de 1438 (1.0%) | 1 de 1355 | piezas de código de la biblioteca |
| ▲ EMPEORA | Celdas que se pintan idénticas a otra de su columna | **36** de 12460 (0.3%) | 30 de 12559 | celdas pintadas en las rejillas |
| ~ se mueve | Celdas que la rejilla ha tenido que retirar por repetidas | **368** de 12828 (2.9%) | 269 de 12828 | celdas que la rejilla llegó a plantear |
| ▼ mejora | Doctrina tuya escrita y sin enchufar | **4** de 1438 (0.3%) | 4 de 1355 | piezas de código de la biblioteca |
| = igual | Misma forma en la columna, distinto descanso | **4161** de 12460 (33.4%) | 4293 de 12559 | celdas pintadas en las rejillas |
| = igual | El censo de la biblioteca, desfasado | **1** de 1 (100.0%) | 1 de 1 | censo (docs/biblioteca/INVENTARIO.md) |
| = igual | Reglas que te enseña y que ningún cálculo aplica | **1** de 149 (0.7%) | 1 de 149 | reglas de doctrina escritas en el código (36 salen citadas en algún aviso) |
| = igual | Celdas de nado con el descanso escrito en metros | **197** de 2842 (6.9%) | 197 de 2842 | celdas de natación pintadas |
| = igual | Celdas de nado que escriben la salida como tú (C/…) | **1785** de 2842 (62.8%) | 1785 de 2842 | celdas de natación pintadas |
| = igual | Rejillas que la pantalla no puede enseñar | **3** de 475 (0.6%) | 3 de 475 | rejillas del catálogo (una por nivel de cada bloque) |
| = igual | Entrenos con la dureza al tope siendo series | **18** de 3056 (0.6%) | 18 de 3056 | entrenos cuya estructura repite un bloque más de una vez |
| = igual | Guardados como una sola pieza aunque la estructura repite | **20** de 3056 (0.7%) | 20 de 3056 | entrenos cuya estructura repite un bloque más de una vez |
| = igual | Entrenos por los que el plan no puede elegir | **10** de 3416 (0.3%) | 10 de 3416 | entrenos del catálogo |

## Lo que hay que mirar

### Código que no ejecuta nadie y que nadie ha mirado

EMPEORA: de 0.1% a 1.0% (+0.9 puntos) — 14 de 1438 piezas de código de la biblioteca · ojo: el suelo se ha movido, antes eran 1355 y ahora 1438

- `lib/workouts/_tmp-cell-matrix-before.ts#esCompuesta`
- `lib/workouts/_tmp-cell-matrix-before.ts#repartoDeTramos`
- `lib/workouts/_tmp-cell-matrix-before.ts#descansoRelativoDeMedida`
- `lib/workouts/_tmp-cell-matrix-before.ts#firmaVisibleDeCasilla`
- `lib/workouts/_tmp-cell-matrix-before.ts#continuityTargetsFromAnchors`
- `lib/workouts/_tmp-cell-matrix-before.ts#filasDesdeAnclas`
- `lib/workouts/_tmp-cell-matrix-before.ts#esTopeDeHueco`
- `lib/workouts/_tmp-cell-matrix-before.ts#motivoDeHueco`
- `lib/workouts/_tmp-cell-matrix-before.ts#textoDeHueco`
- `lib/workouts/_tmp-cell-matrix-before.ts#STEP_RATIO_BY_LEVEL_CALENDARIO_COACH`

### Celdas que se pintan idénticas a otra de su columna

EMPEORA: de 0.2% a 0.3% (+0.1 puntos) — 36 de 12460 celdas pintadas en las rejillas · ojo: el suelo se ha movido, antes eran 12559 y ahora 12460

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

## Qué corre, de qué clase y qué cuesta

| comprobación | clase | tardó | estado |
|---|---|---|---|
| El censo de la biblioteca y la doctrina sin enchufar | `codigo` | 35.3 s | ✓ 3 medidas |
| Reglas que te enseña y que no aplica | `codigo` | 3.7 s | ✓ 1 medida |
| Lo que pinta la rejilla | `lectura` | 135.0 s | ✓ 6 medidas |
| La dureza por la que el plan elige | `lectura` | 0.7 s | ✓ 3 medidas |
| El listón del generador | `modelo` | — | ⏸ **no se ha lanzado** — cuesta dinero (~$0.045). Se lanza a mano: `npm run salud -- --solo liston-generador --gastar` |

Las tres clases **no se pueden tratar igual**: `codigo` es gratis y corre cuando quieras; `lectura` cuesta tiempo y por eso corre periódicamente y se guarda con su fecha; `modelo` cuesta **dinero** y solo corre si se le pide a ella sola, diciendo antes lo que va a costar.
