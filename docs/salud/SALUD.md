# Salud de la app — última pasada

> **Generado. No lo edites a mano.** Lo escribe `npm run salud`.
>
> Pasada del **2026-08-28 17:14 UTC**, lanzada desde **local**, sobre el commit `695c6d8`.

La señal no es el número: es que **empeore**. Cada fila se compara con la pasada anterior, no con un objetivo. Y cada número lleva su población, porque una cifra sin denominador no es una medida.

**3 empeoran · 0 no se pudieron medir · 7 mejoran · 1 se mueven (contexto) · 2 siguen igual · 0 nuevas.**

| | qué se mide | ahora | antes | sobre qué población |
|---|---|---|---|---|
| ▲ EMPEORA | Celdas de nado con el descanso escrito en metros | **197** de 2842 (6.9%) | 69 de 2746 | celdas de natación pintadas |
| ▲ EMPEORA | Entrenos con la dureza al tope siendo series | **18** de 3056 (0.6%) | 18 de 3058 | entrenos cuya estructura repite un bloque más de una vez |
| ▲ EMPEORA | Guardados como una sola pieza aunque la estructura repite | **20** de 3056 (0.7%) | 20 de 3058 | entrenos cuya estructura repite un bloque más de una vez |
| ~ se mueve | Celdas que la rejilla ha tenido que retirar por repetidas | **269** de 12828 (2.1%) | 468 de 12900 | celdas que la rejilla llegó a plantear |
| ▼ mejora | Misma forma en la columna, distinto descanso | **4293** de 12559 (34.2%) | 5094 de 12432 | celdas pintadas en las rejillas |
| ▼ mejora | Celdas de nado que escriben la salida como tú (C/…) | **1785** de 2842 (62.8%) | 1640 de 2746 | celdas de natación pintadas |
| ▼ mejora | Reglas que te enseña y que ningún cálculo aplica | **1** de 149 (0.7%) | 4 de 148 | reglas de doctrina escritas en el código (36 salen citadas en algún aviso) |
| ▼ mejora | Entrenos por los que el plan no puede elegir | **10** de 3416 (0.3%) | 45 de 3419 | entrenos del catálogo |
| ▼ mejora | Celdas que se pintan idénticas a otra de su columna | **30** de 12559 (0.2%) | 77 de 12432 | celdas pintadas en las rejillas |
| ▼ mejora | Doctrina tuya escrita y sin enchufar | **4** de 1355 (0.3%) | 4 de 1243 | piezas de código de la biblioteca |
| ▼ mejora | Código que no ejecuta nadie y que nadie ha mirado | **1** de 1355 (0.1%) | 1 de 1243 | piezas de código de la biblioteca |
| = igual | El censo de la biblioteca, desfasado | **1** de 1 (100.0%) | 1 de 1 | censo (docs/biblioteca/INVENTARIO.md) |
| = igual | Rejillas que la pantalla no puede enseñar | **3** de 475 (0.6%) | 3 de 475 | rejillas del catálogo (una por nivel de cada bloque) |

## Lo que hay que mirar

### Celdas de nado con el descanso escrito en metros

EMPEORA: de 2.5% a 6.9% (+4.4 puntos) — 197 de 2842 celdas de natación pintadas · ojo: el suelo se ha movido, antes eran 2746 y ahora 2842

- `natacion|Z6|desarrollo_habilidad|1|115 · 12x50Z6 r≈25 m`
- `natacion|Z6|desarrollo_habilidad|1|115 · 2x(3x100Z6) r=100 m R=200 m`
- `natacion|Z6|desarrollo_habilidad|1|115 · 8x75Z6 r≈38 m`
- `natacion|Z6|desarrollo_habilidad|1|115 · 6x100Z6 r≈50 m`
- `natacion|Z6|desarrollo_habilidad|1|115 · 4x150Z6 r≈75 m`
- `natacion|Z6|desarrollo_habilidad|1|115 · 3x(1x150Z6 + 2x25Z6) R=365 m`
- `natacion|Z6|desarrollo_habilidad|1|115 · 2x200Z6 + 2x100Z6 r=56 m`
- `natacion|Z6|desarrollo_habilidad|1|115 · 3x200Z6 r=100 m`
- `natacion|Z6|desarrollo_habilidad|1|115 · 13x50Z6 r≈25 m`
- `natacion|Z6|desarrollo_habilidad|1|115 · 2x(13x25Z6) r=25 m R=50 m`

### Entrenos con la dureza al tope siendo series

EMPEORA: de 0.6% a 0.6% (+0.0 puntos) — 18 de 3056 entrenos cuya estructura repite un bloque más de una vez · ojo: el suelo se ha movido, antes eran 3058 y ahora 3056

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

### Guardados como una sola pieza aunque la estructura repite

EMPEORA: de 0.7% a 0.7% (+0.0 puntos) — 20 de 3056 entrenos cuya estructura repite un bloque más de una vez · ojo: el suelo se ha movido, antes eran 3058 y ahora 3056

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

## Qué corre, de qué clase y qué cuesta

| comprobación | clase | tardó | estado |
|---|---|---|---|
| El censo de la biblioteca y la doctrina sin enchufar | `codigo` | 11.7 s | ✓ 3 medidas |
| Reglas que te enseña y que no aplica | `codigo` | 1.1 s | ✓ 1 medida |
| Lo que pinta la rejilla | `lectura` | 112.0 s | ✓ 6 medidas |
| La dureza por la que el plan elige | `lectura` | 0.6 s | ✓ 3 medidas |
| El listón del generador | `modelo` | — | ⏸ **no se ha lanzado** — cuesta dinero (~$0.045). Se lanza a mano: `npm run salud -- --solo liston-generador --gastar` |

Las tres clases **no se pueden tratar igual**: `codigo` es gratis y corre cuando quieras; `lectura` cuesta tiempo y por eso corre periódicamente y se guarda con su fecha; `modelo` cuesta **dinero** y solo corre si se le pide a ella sola, diciendo antes lo que va a costar.
