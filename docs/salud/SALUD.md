# Salud de la app — última pasada

> **Generado. No lo edites a mano.** Lo escribe `npm run salud`.
>
> Pasada del **2026-08-22 16:39 UTC**, lanzada desde **local**, sobre el commit `8c6eccf`.

La señal no es el número: es que **empeore**. Cada fila se compara con la pasada anterior, no con un objetivo. Y cada número lleva su población, porque una cifra sin denominador no es una medida.

**0 empeoran · 0 no se pudieron medir · 2 mejoran · 0 se mueven (contexto) · 11 siguen igual · 0 nuevas.**

| | qué se mide | ahora | antes | sobre qué población |
|---|---|---|---|---|
| ▼ mejora | Código que no ejecuta nadie y que nadie ha mirado | **6** de 1206 (0.5%) | 6 de 1203 | piezas de código de la biblioteca |
| ▼ mejora | Doctrina tuya escrita y sin enchufar | **4** de 1206 (0.3%) | 4 de 1203 | piezas de código de la biblioteca |
| = igual | El censo de la biblioteca, desfasado | **1** de 1 (100.0%) | 1 de 1 | censo (docs/biblioteca/INVENTARIO.md) |
| = igual | Reglas que te enseña y que ningún cálculo aplica | **4** de 146 (2.7%) | 4 de 146 | reglas de doctrina escritas en el código (35 salen citadas en algún aviso) |
| = igual | Celdas de nado con el descanso escrito en metros | **69** de 2744 (2.5%) | 69 de 2744 | celdas de natación pintadas |
| = igual | Celdas de nado que escriben la salida como tú (C/…) | **1638** de 2744 (59.7%) | 1638 de 2744 | celdas de natación pintadas |
| = igual | Celdas que se pintan idénticas a otra de su columna | **77** de 12513 (0.6%) | 77 de 12513 | celdas pintadas en las rejillas |
| = igual | Celdas que la rejilla ha tenido que retirar por repetidas | **489** de 13002 (3.8%) | 489 de 13002 | celdas que la rejilla llegó a plantear |
| = igual | Misma forma en la columna, distinto descanso | **5269** de 12513 (42.1%) | 5269 de 12513 | celdas pintadas en las rejillas |
| = igual | Rejillas que la pantalla no puede enseñar | **3** de 475 (0.6%) | 3 de 475 | rejillas del catálogo (una por nivel de cada bloque) |
| = igual | Entrenos con la dureza al tope siendo series | **18** de 3058 (0.6%) | 18 de 3058 | entrenos cuya estructura repite un bloque más de una vez |
| = igual | Guardados como una sola pieza aunque la estructura repite | **20** de 3058 (0.7%) | 20 de 3058 | entrenos cuya estructura repite un bloque más de una vez |
| = igual | Entrenos por los que el plan no puede elegir | **45** de 3419 (1.3%) | 45 de 3419 | entrenos del catálogo |

## Qué corre, de qué clase y qué cuesta

| comprobación | clase | tardó | estado |
|---|---|---|---|
| El censo de la biblioteca y la doctrina sin enchufar | `codigo` | 10.3 s | ✓ 3 medidas |
| Reglas que te enseña y que no aplica | `codigo` | 1.4 s | ✓ 1 medida |
| Lo que pinta la rejilla | `lectura` | 128.2 s | ✓ 6 medidas |
| La dureza por la que el plan elige | `lectura` | 0.7 s | ✓ 3 medidas |
| El listón del generador | `modelo` | — | ⏸ **no se ha lanzado** — cuesta dinero (~$0.045). Se lanza a mano: `npm run salud -- --solo liston-generador --gastar` |

Las tres clases **no se pueden tratar igual**: `codigo` es gratis y corre cuando quieras; `lectura` cuesta tiempo y por eso corre periódicamente y se guarda con su fecha; `modelo` cuesta **dinero** y solo corre si se le pide a ella sola, diciendo antes lo que va a costar.
