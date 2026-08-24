# La rejilla de una celda — generada por el motor real

Modelo **gpt-5.6-terra** · 6 peldaños pedidos por escalón · escalones de volumen 1000 / 1200 / 1400 m · `run_id=rejilla-31544-1000` · 2026-08-14T14:34:40.878Z

> [!IMPORTANT]
> **Este documento es la especificación de un test, y por eso NO se toca su cuerpo.**
> `lib/workouts/cell-matrix.ts:16` y `lib/workouts/cell-matrix.test.ts:59` citan sus **cuatro
> fallos aritméticos** —el `28x50Z3`, los dos peldaños idénticos, el peldaño plano y la fila
> incoherente entre columnas— y el test reproduce cada uno. Es un corpus de evidencia
> negativa: vale precisamente porque está mal.
>
> **Lo único caducado es su premisa de ejes**, la línea de abajo: **hoy la fila es
> DENSIDAD, no continuidad**. Lo decidió él (`0be5f74`), sabiendo que la continuidad sola
> reproduce mejor sus escaleras, porque el descanso es parte de la progresión.
> *Anotado el 2026-08-24.*

> Filas = peldaños hacia el esfuerzo **más continuo** (volumen fijo). Columnas = escalones de **volumen**. Las medidas salen de `measureHardness` sobre el parseo real, las mismas funciones que usa el producto.

## Celda PARCIAL — natación/Z3/desarrollo_activar/N5 — existe con 1 peldaño (`10x100Z3 c/2'`, de máquina)

### La matriz

| Peldaño | 1000 m | 1200 m | 1400 m |
|---|---|---|---|
| 1 | `10x100Z3 c/2'` | `12x100Z3 c/2'` | `28x50Z3 r=20"` |
| 2 | `5x200Z3 c/3'45"` | `6x200Z3 r=30"` | `14x100Z3 r=25"` |
| 3 | `4x250Z3 c/4'30"` | `4x300Z3 r=35"` | `7x200Z3 r=30"` |
| 4 | `2x500Z3 c/8'30"` | `3x400Z3 r=40"` | `4x350Z3 r=35"` |
| 5 | `1x1000Z3 continuo` | `2x600Z3 r=45"` | `2x700Z3 r=40"` |
| 6 | `1000Z3 continuo` | `1200mZ3 continuo` | `1400mZ3 continuo` |

### ¿Sube la continuidad por la fila? (eje 1)

| Peldaño | 1000 m: cont · dureza | 1200 m: cont · dureza | 1400 m: cont · dureza |
|---|---|---|---|
| 1 | 0.10 · 0.10 | 0.08 · 0.08 | 0.04 · 0.04 |
| 2 | 0.20 · 0.20 | 0.17 · 0.17 | 0.07 · 0.07 |
| 3 | 0.25 · 0.25 | 0.25 · 0.25 | 0.14 · 0.14 |
| 4 | 0.50 · 0.50 | 0.33 · 0.33 | 0.25 · 0.25 |
| 5 | 1.00 · 1.00 | 0.50 · 0.50 | 0.50 · 0.50 |
| 6 | 1.00 · 1.00 | 1.00 · 1.00 | 1.00 · 1.00 |

### Escalón de volumen 1000 m  (referencia dada: `10x100Z3 c/2'`)

_Todos los peldaños mantienen exactamente 1000 m en Z3 y reducen progresivamente la fragmentación: 10x100, 5x200, 4x250, 2x500 y nado continuo. El peldaño continuo se consolida al final sin introducir descansos por debajo de un mínimo ejecutable._

Ejemplos del catálogo usados: 2 · citas del RAG: 3

| # | Texto | Volumen medido | Continuidad | Densidad | Dureza | Verificación |
|---|---|---|---|---|---|---|
| 1 | `10x100Z3 c/2'` | 1000m | 0.10 | 1.00 | 0.10 | ok |
| 2 | `5x200Z3 c/3'45"` | 1000m | 0.20 | 1.00 | 0.20 | ok |
| 3 | `4x250Z3 c/4'30"` | 1000m | 0.25 | 1.00 | 0.25 | ok |
| 4 | `2x500Z3 c/8'30"` | 1000m | 0.50 | 1.00 | 0.50 | ok |
| 5 | `1x1000Z3 continuo` | 1000m | 1.00 | 1.00 | 1.00 | ok |
| 6 | `1000Z3 continuo` | 1000m | 1.00 | 1.00 | 1.00 | ok |

Continuidad monótona: **sí** (6 peldaños medibles).

### Escalón de volumen 1200 m  (referencia dada: `12x100Z3 c/2'`)

_Todos los peldaños acumulan exactamente 1200 m en Z3. La progresión reduce de forma gradual la fragmentación (12→6→4→3→2→1 repeticiones), aumentando la distancia continua de cada esfuerzo y reduciendo el peso relativo de las recuperaciones._

Ejemplos del catálogo usados: 2 · citas del RAG: 3

| # | Texto | Volumen medido | Continuidad | Densidad | Dureza | Verificación |
|---|---|---|---|---|---|---|
| 1 | `12x100Z3 c/2'` | 1200m | 0.08 | 1.00 | 0.08 | ok |
| 2 | `6x200Z3 r=30"` | 1200m | 0.17 | 1.00 | 0.17 | ok |
| 3 | `4x300Z3 r=35"` | 1200m | 0.25 | 1.00 | 0.25 | ok |
| 4 | `3x400Z3 r=40"` | 1200m | 0.33 | 1.00 | 0.33 | ok |
| 5 | `2x600Z3 r=45"` | 1200m | 0.50 | 1.00 | 0.50 | ok |
| 6 | `1200mZ3 continuo` | 1200m | 1.00 | 1.00 | 1.00 | ok |

Continuidad monótona: **sí** (6 peldaños medibles).

### Escalón de volumen 1400 m  (referencia dada: `14x100Z3 c/2'`)

_Todos los peldaños mantienen exactamente 1.400 m en Z3 y progresan de 50 m a un bloque continuo de 1.400 m. Aumenta la distancia por repetición y disminuye el número de repeticiones, con recuperaciones ejecutables y proporcionalmente menores conforme crece la continuidad._

Ejemplos del catálogo usados: 2 · citas del RAG: 3

| # | Texto | Volumen medido | Continuidad | Densidad | Dureza | Verificación |
|---|---|---|---|---|---|---|
| 1 | `28x50Z3 r=20"` | 1400m | 0.04 | 1.00 | 0.04 | ok |
| 2 | `14x100Z3 r=25"` | 1400m | 0.07 | 1.00 | 0.07 | ok |
| 3 | `7x200Z3 r=30"` | 1400m | 0.14 | 1.00 | 0.14 | ok |
| 4 | `4x350Z3 r=35"` | 1400m | 0.25 | 1.00 | 0.25 | ok |
| 5 | `2x700Z3 r=40"` | 1400m | 0.50 | 1.00 | 0.50 | ok |
| 6 | `1400mZ3 continuo` | 1400m | 1.00 | 1.00 | 1.00 | ok |

Continuidad monótona: **sí** (6 peldaños medibles).

## Celda VACIA — natación/Z3/desarrollo_generico/N5 — la coordenada NO existe en el catálogo

### La matriz

| Peldaño | 1000 m | 1200 m | 1400 m |
|---|---|---|---|
| 1 | — | `12x100Z3 r=25"` | `14x100Z3 r=25"` |
| 2 | — | `6x200Z3 r=30"` | `14x100Z3 r=15"` |
| 3 | — | `4x300Z3 r=35"` | `7x200Z3 r=30"` |
| 4 | — | `3x400Z3 r=35"` | `4x350Z3 r=35"` |
| 5 | — | `2x600Z3 r=40"` | `2x700Z3 r=40"` |
| 6 | — | `1200Z3 continuo` | `1400mZ3 continuo` |

### ¿Sube la continuidad por la fila? (eje 1)

| Peldaño | 1000 m: cont · dureza | 1200 m: cont · dureza | 1400 m: cont · dureza |
|---|---|---|---|
| 1 | — | 0.08 · 0.08 | 0.07 · 0.07 |
| 2 | — | 0.17 · 0.17 | 0.07 · 0.07 |
| 3 | — | 0.25 · 0.25 | 0.14 · 0.14 |
| 4 | — | 0.33 · 0.33 | 0.25 · 0.25 |
| 5 | — | 0.50 · 0.50 | 0.50 · 0.50 |
| 6 | — | 1.00 · 1.00 | 1.00 · 1.00 |

### Escalón de volumen 1000 m  (referencia dada: `1x1000Z3`)

**FALLÓ:** No object generated: response did not match schema.

### Escalón de volumen 1200 m  (referencia dada: `1x1200Z3`)

_Todos los peldaños mantienen exactamente 1200 m en Z3. La progresión reduce gradualmente la fragmentación, pasando de 12 repeticiones de 100 m a un bloque continuo, con recuperaciones ejecutables para tempo-resistencia._

Ejemplos del catálogo usados: 2 · citas del RAG: 3

| # | Texto | Volumen medido | Continuidad | Densidad | Dureza | Verificación |
|---|---|---|---|---|---|---|
| 1 | `12x100Z3 r=25"` | 1200m | 0.08 | 1.00 | 0.08 | ok |
| 2 | `6x200Z3 r=30"` | 1200m | 0.17 | 1.00 | 0.17 | ok |
| 3 | `4x300Z3 r=35"` | 1200m | 0.25 | 1.00 | 0.25 | ok |
| 4 | `3x400Z3 r=35"` | 1200m | 0.33 | 1.00 | 0.33 | ok |
| 5 | `2x600Z3 r=40"` | 1200m | 0.50 | 1.00 | 0.50 | ok |
| 6 | `1200Z3 continuo` | 1200m | 1.00 | 1.00 | 1.00 | ok |

Continuidad monótona: **sí** (6 peldaños medibles).

### Escalón de volumen 1400 m  (referencia dada: `1x1400Z3`)

_Todos los peldaños acumulan exactamente 1.400 m en Z3. La progresión reduce primero el recupero manteniendo 14x100 y después disminuye gradualmente la fragmentación hasta el nado continuo._

Ejemplos del catálogo usados: 2 · citas del RAG: 3

| # | Texto | Volumen medido | Continuidad | Densidad | Dureza | Verificación |
|---|---|---|---|---|---|---|
| 1 | `14x100Z3 r=25"` | 1400m | 0.07 | 1.00 | 0.07 | ok |
| 2 | `14x100Z3 r=15"` | 1400m | 0.07 | 1.00 | 0.07 | ok |
| 3 | `7x200Z3 r=30"` | 1400m | 0.14 | 1.00 | 0.14 | ok |
| 4 | `4x350Z3 r=35"` | 1400m | 0.25 | 1.00 | 0.25 | ok |
| 5 | `2x700Z3 r=40"` | 1400m | 0.50 | 1.00 | 0.50 | ok |
| 6 | `1400mZ3 continuo` | 1400m | 1.00 | 1.00 | 1.00 | ok |

Continuidad monótona: **sí** (6 peldaños medibles).
