# Salud de la app — última pasada

> **Generado. No lo edites a mano.** Lo escribe `npm run salud`.
>
> Pasada del **2026-08-24 18:53 UTC**, lanzada desde **local**, sobre el commit `08cd5b1`.

La señal no es el número: es que **empeore**. Cada fila se compara con la pasada anterior, no con un objetivo. Y cada número lleva su población, porque una cifra sin denominador no es una medida.

**1 empeoran · 0 no se pudieron medir · 5 mejoran · 1 se mueven (contexto) · 6 siguen igual · 0 nuevas.**

| | qué se mide | ahora | antes | sobre qué población |
|---|---|---|---|---|
| ▲ EMPEORA | Celdas que se pintan idénticas a otra de su columna | **77** de 12432 (0.6%) | 77 de 12513 | celdas pintadas en las rejillas |
| ~ se mueve | Celdas que la rejilla ha tenido que retirar por repetidas | **468** de 12900 (3.6%) | 489 de 13002 | celdas que la rejilla llegó a plantear |
| ▼ mejora | Código que no ejecuta nadie y que nadie ha mirado | **1** de 1243 (0.1%) | 6 de 1206 | piezas de código de la biblioteca |
| ▼ mejora | Reglas que te enseña y que ningún cálculo aplica | **4** de 148 (2.7%) | 4 de 146 | reglas de doctrina escritas en el código (35 salen citadas en algún aviso) |
| ▼ mejora | Celdas de nado que escriben la salida como tú (C/…) | **1640** de 2746 (59.7%) | 1638 de 2744 | celdas de natación pintadas |
| ▼ mejora | Doctrina tuya escrita y sin enchufar | **4** de 1243 (0.3%) | 4 de 1206 | piezas de código de la biblioteca |
| ▼ mejora | Celdas de nado con el descanso escrito en metros | **69** de 2746 (2.5%) | 69 de 2744 | celdas de natación pintadas |
| = igual | Misma forma en la columna, distinto descanso | **5094** de 12432 (41.0%) | 5269 de 12513 | celdas pintadas en las rejillas |
| = igual | El censo de la biblioteca, desfasado | **1** de 1 (100.0%) | 1 de 1 | censo (docs/biblioteca/INVENTARIO.md) |
| = igual | Rejillas que la pantalla no puede enseñar | **3** de 475 (0.6%) | 3 de 475 | rejillas del catálogo (una por nivel de cada bloque) |
| = igual | Entrenos con la dureza al tope siendo series | **18** de 3058 (0.6%) | 18 de 3058 | entrenos cuya estructura repite un bloque más de una vez |
| = igual | Guardados como una sola pieza aunque la estructura repite | **20** de 3058 (0.7%) | 20 de 3058 | entrenos cuya estructura repite un bloque más de una vez |
| = igual | Entrenos por los que el plan no puede elegir | **45** de 3419 (1.3%) | 45 de 3419 | entrenos del catálogo |

## Lo que hay que mirar

### Celdas que se pintan idénticas a otra de su columna

EMPEORA: de 0.6% a 0.6% (+0.0 puntos) — 77 de 12432 celdas pintadas en las rejillas · ojo: el suelo se ha movido, antes eran 12513 y ahora 12432

- `natacion|Z6|desarrollo_activar|1|105 · 1x100Z6 + 10x50Z6 C/2'15" + C/1'30"`
- `natacion|Z6|desarrollo_activar|1|105 · 3x100Z6 + 6x50Z6 C/2'15" + C/1'30"`
- `natacion|Z6|desarrollo_activar|2|106 · 1x100Z6 + 10x50Z6 C/2'15" + C/1'30"`
- `natacion|Z6|desarrollo_activar|2|106 · 3x100Z6 + 6x50Z6 C/2'15" + C/1'30"`
- `natacion|Z6|desarrollo_activar|3|107 · 1x100Z6 + 10x50Z6 C/2'15" + C/1'30"`
- `natacion|Z6|desarrollo_activar|3|107 · 3x100Z6 + 6x50Z6 C/2'15" + C/1'30"`
- `natacion|Z6|desarrollo_activar|4|108 · 1x100Z6 + 10x50Z6 C/2'15" + C/1'30"`
- `natacion|Z6|desarrollo_activar|4|108 · 3x100Z6 + 6x50Z6 C/2'15" + C/1'30"`
- `natacion|Z6|desarrollo_activar|5|109 · 4x100Z6 + 20x25Z6 C/2' + C/40"`
- `natacion|Z6|desarrollo_activar|5|109 · 6x100Z6 + 6x50Z6 C/2' + C/1'15"`

## Qué corre, de qué clase y qué cuesta

| comprobación | clase | tardó | estado |
|---|---|---|---|
| El censo de la biblioteca y la doctrina sin enchufar | `codigo` | 12.8 s | ✓ 3 medidas |
| Reglas que te enseña y que no aplica | `codigo` | 2.0 s | ✓ 1 medida |
| Lo que pinta la rejilla | `lectura` | 132.3 s | ✓ 6 medidas |
| La dureza por la que el plan elige | `lectura` | 0.8 s | ✓ 3 medidas |
| El listón del generador | `modelo` | — | ⏸ **no se ha lanzado** — cuesta dinero (~$0.045). Se lanza a mano: `npm run salud -- --solo liston-generador --gastar` |

Las tres clases **no se pueden tratar igual**: `codigo` es gratis y corre cuando quieras; `lectura` cuesta tiempo y por eso corre periódicamente y se guarda con su fecha; `modelo` cuesta **dinero** y solo corre si se le pide a ella sola, diciendo antes lo que va a costar.
