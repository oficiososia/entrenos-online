# Las TRES VARIANTES, construidas por el AGENTE — en vivo, sobre tus piezas

Modelo **gpt-5.6-terra** · `run_id=cal-variantes-95115` · 16 llamadas · **$0.1496**

> *«Respecto a los calentamientos, usamos agentes que modifiquen los calentamientos entendiendo el concepto del calentamiento y cómo se trabaja.»* — tú, 2026-08-19

> **Modo propuesta: CERO escrituras en el catálogo.** Nada de esto está guardado; lo único escrito en BD es el registro de coste en `ai_usage`.

**12 variantes construidas** · 11 con la instrucción cumplida · 5 rechazadas por doctrina dura

## Qué es esto y en qué se diferencia de multiplicar

El tamaño de cada variante ya lo daba la aritmética. Lo que un número NO sabe es **qué parte de la pieza se toca**, y eso es lo que hace el agente:

| | La regla | De dónde sale |
|---|---|---|
| **Larga** | crece SOLO en rodaje suave; la activación NO escala con el tamaño | Tomaras & MacIntosh 2011: los dos protocolos se diferenciaban en 4 sprints contra 1, no en los minutos de rodar suave (par evocado 86,5% vs 94,6%, −6,7% de potencia pico) |
| **Media** | es LA REFERENCIA: se toca lo mínimo | tu decisión del 2026-08-19; es contra ella contra la que se compara el pulso del calentamiento de una semana a otra |
| **Corta** | **decisión tuya pendiente** — ver abajo | por defecto, la conservadora |
| Las tres | tu MECÁNICA: `2x400` pasa a `1x400` y `/10"` a `/15"`; crecer es AÑADIR series | tu regla literal, y lo que hizo el agente al escalar a N3 |

## ⚠️ LA DECISIÓN QUE NO HE TOMADO: de dónde recorta la CORTA

**La variante CORTA, ¿de dónde quita? ¿Del rodaje suave dejando la activación intacta, quitando la activación entera, o al revés —menos rodaje y MÁS activación—?**

| Opción | Qué dice | Procedencia |
|---|---|---|
| `proporcional` ← **el aplicado aquí** | quitar del rodaje, la activación intacta | CONSERVADOR (el defecto de hoy): se quita del rodaje y la activación se queda igual que en la media. No toma partido en la disputa — la parte intensa de la corta es idéntica a la de la referencia. |
| `quitar_activacion` | fuera la activación | LITERATURA: si la corta se pide por fatiga, lo que sobra es la activación. Lo que fatiga es la INTENSIDAD, no los minutos aeróbicos (Tomaras & MacIntosh 2011: 4 sprints contra 1 ⇒ par evocado 86,5% vs 94,6%, −6,7% de potencia pico), y con fatiga alta la potenciación post-activación baja. |
| `mas_activacion` | menos rodaje y MÁS activación | SUYA: menos volumen y MÁS activación — si el día es corto, el tiempo se gasta en lo que prepara el principal y lo prescindible es el rodaje largo. NO está medido en su histórico (sus calentamientos no traen ni fase ni fatiga): es criterio suyo, y como tal se trata. |

> **Lo que NO está en disputa:** La variante LARGA crece SOLO en rodaje suave y la activación NO escala con el tamaño. Eso no es una postura: es lo que mide Tomaras 2011 (el daño viene de los sprints, no de los metros aeróbicos) y es lo que ya ejecuta `topeDeActivacion` (15% del objetivo POR DEFECTO del peldaño, no del tamaño de la variante).
>
> El defecto es el CONSERVADOR y se dice: elegirlo por ti sería fabricar doctrina tuya. Cambiarlo es una línea (`POLITICA_DE_RECORTE_POR_DEFECTO`).

## Los tamaños, MEDIDOS de tu histórico (no elegidos por el agente)

| Disciplina | Corto | Medio | Largo | n | Cómo se midió |
|---|---|---|---|---|---|
| Natación | 1200 m | 1600 m | 2400 m | 63 | 63 calentamientos suyos de natación con principal detrás (2 temporadas de TrainingPeaks). Modas 1.200 / 1.600 / 2.400 m = 43% de todos; medianas de los tercios 1.050 / 1.700 / 2.500. La mediana global (1.600) coincide con el objetivo de la banda que él eligió el 2026-08-16. |
| Carrera | 900 s | 1200 s | 1380 s | 54 | 54 calentamientos suyos de carrera con principal detrás. Modas 900 / 1.200 / 1.380 s (15' / 20' / 23'), y las medianas de los tercios dan EXACTAMENTE los mismos tres números. Su calentamiento de carrera está muy estereotipado: 29 de 54 caen entre 20' y 25'. |
| Ciclismo | — | — | — | 12 | **SIN DATO.** De tus 124 sesiones de bici emitibles, 93 no llevan calentamiento. Se prestan los factores de carrera y se marca `PENDIENTE`. |

El destino de cada variante NO es esa moda a secas: es **la banda del peldaño × el factor de nivel × el factor de la variante**, en ese orden. El nivel se acota a tu banda (la banda es tuya y el nivel no la rompe); la variante SÍ puede salirse, y cuando lo hace lo DECLARA.

| Nivel | Factor | Objetivo en natación |
|---|---|---|
| N1 | 0.80 | 1300 m |
| N3 | 0.87 | 1387 m |
| N5 | 0.93 | 1493 m |
| N8 | 1.03 | 1653 m |
| N10 | 1.10 | 1760 m |

## NATACIÓN · SU ESCALERA DE LONGITUD — 50 → 100 → 200 → 400 (2.400 m, 6 usos)

Pieza `16cf0f50-d48d-40da-b4c4-3329a458b602` · 6 usos · 4 series · natacion · principal Z3 · nivel NULL (no consta ⇒ factor 1)

> Sesión del 2025-06-30 (y 5 repeticiones más). La zona y el tamaño del principal salen de SU propio texto: `800 LOCOMOTOR Z1-Z3`. Nivel NULL: sus piezas se sembraron sin nivel y ponerle uno sería inventarlo.
>
> El texto de cada una de las 4 serie(s) es suyo, VERBATIM. La FRONTERA entre series la puso la importación del histórico, no él: si una cabeza de set quedó separada de su contenido, el corte viene de ahí.

### Su calentamiento, tal cual

```
8x50/10" 1 Z1 - 1 25M25Z1 · 4x100/10". 75Z1-25DESC · 4x200/15" 50Z2-150Z1. saltando estimulo · 2x400/10" 100Z1 - 100 prog Z3
```

_Calentamiento de 2400 m que abre en Z1, pasa por bloques con Z2 y remata con progresivos hasta Z3. Prepara para una serie principal en Z3._

**Mide 2400 m.** Banda del peldaño [1300, 2100] m, objetivo 1600 m (factor de nivel 1.00 sobre TODO el volumen).

Avisos de la LECTURA (deterministas, sobre su texto):

> ⚠ El agente mide 2400 m y la regex de respaldo 2950 m (550 m).

### Los tres destinos, y de dónde salen

| Variante | Papel | Destino | Ha salido | Tramos literales | ¿Cumple? |
|---|---|---|---|---|---|
| Corto | excepción | 1200 m | 1200 m | 2/2 | ✔ |
| Medio | **referencia** | 1600 m | 1600 m | 3/3 | ✔ |
| Largo | excepción | 2400 m | 2400 m | 4/4 | ✔ |

### CORTO — excepción (se pide con motivo)

```
8x50/10" 1 Z1 - 1 25M25Z1 + 2x400/10" 100Z1 - 100 prog Z3
```

**Destino 1200 m → ha salido 1200 m** · tope de la parte intensa 240 m (el MISMO para las tres) · **2 de 2 tramos LITERALES**

_Variante corta de 1200 m: quito 1200 m del rodaje eliminando las dos series intermedias. La activación se conserva idéntica, tal como se pide para la corta._

_Sin tocar: Conservo literalmente la primera serie de soltar y la activación. No modifico sus pausas, zonas, estilos ni progresivos._

**¿Se ha hecho lo que se pidió?** ✔ SÍ — Tamaño: 2400 m → 1200 m, destino 1200 m (queda a 0 m). Activación: 800 m → 800 m. Intacta: el recorte ha salido todo del rodaje, que es el defecto conservador. Tope del peldaño: 240 m.

**Diff por tramos** (medido comparando textos, no la etiqueta del modelo)

| | Antes | Después | m |
|---|---|---|---|
| = | `8x50/10" 1 Z1 - 1 25M25Z1` | `8x50/10" 1 Z1 - 1 25M25Z1` | 400 → 400 |
| = | `2x400/10" 100Z1 - 100 prog Z3` | `2x400/10" 100Z1 - 100 prog Z3` | 800 → 800 |
| − | `4x100/10". 75Z1-25DESC` | — | 400 → — |
| − | `4x200/15" 50Z2-150Z1. saltando estimulo` | — | 800 → — |

**La doctrina, ejecutada sobre la salida** (negrita = INNEGOCIABLE)

| | Comprobación | Veredicto |
|---|---|---|
| ✔ | **Activación según la zona del principal** | El principal va en Z3 (Z2+ pide activación) y la pieza trae 1: «2x400/10" 100Z1 - 100 prog Z3». |
| ✔ | **Como mucho 2 series de activación** | 1 de 2. |
| ✔ | La activación va la última | La activación cierra la pieza, como en 22 de sus 23 calentamientos medidos. |
| ✔ | **Piso de 400 m** | 1200 m ≥ 400 m (umbral-natacion-z4.md §5). |
| ✔ | El rodaje se queda en Z1-Z2 | Todo lo que no es activación va en zona de rodaje. |
| ✔ | Tamaño para este peldaño | 1200 m se sale por debajo de tu banda normal [1300, 2100] m, y es A PROPÓSITO: variante corto pedida a propósito: 1200 m frente a la banda [1300, 2100] m. No es un error de tamaño — es su propio tamaño corta medido sobre su histórico. |

> **Por qué este tamaño:** 1200 m (no consta el ritmo, así que no se dan los minutos: no se estiman.) 75% del objetivo del peldaño (1600 m). Menos volumen del habitual: se quita bajando repeticiones o una serie entera, no encogiendo cada serie. Su mediana medida es 1600 m.
>
> **Para qué es:** EXCEPCIÓN, se pide con motivo. Cuando haga falta menos volumen del habitual — su ejemplo es la fatiga alta. El umbral exacto (qué fatiga, qué día apretado) NO está medido en su histórico: esa regla es suya. Elegirla se DECLARA, para que en pantalla se vea que ese día se salió de la referencia a propósito.

### MEDIO — **LA REFERENCIA**

```
8x50/10" 1 Z1 - 1 25M25Z1 + 4x100/10". 75Z1-25DESC + 2x400/10" 100Z1 - 100 prog Z3
```

**Destino 1600 m → ha salido 1600 m** · tope de la parte intensa 240 m (el MISMO para las tres) · **3 de 3 tramos LITERALES**

_Quito entera la serie de 4x200/15" para bajar 800 m y dejar la variante media en 1600 m. Se conserva la escalera de longitud, sin tocar los tramos restantes._

_Sin tocar: He conservado literalmente la primera serie, los dos bloques de entrada y la activación final. No he añadido material, estilos ni focos técnicos._

**¿Se ha hecho lo que se pidió?** ✔ SÍ — Tamaño: 2400 m → 1600 m, destino 1600 m (queda a 0 m). Activación: 800 m → 800 m. Intacta, como corresponde a la referencia. Tope del peldaño: 240 m.

**Diff por tramos** (medido comparando textos, no la etiqueta del modelo)

| | Antes | Después | m |
|---|---|---|---|
| = | `8x50/10" 1 Z1 - 1 25M25Z1` | `8x50/10" 1 Z1 - 1 25M25Z1` | 400 → 400 |
| = | `4x100/10". 75Z1-25DESC` | `4x100/10". 75Z1-25DESC` | 400 → 400 |
| = | `2x400/10" 100Z1 - 100 prog Z3` | `2x400/10" 100Z1 - 100 prog Z3` | 800 → 800 |
| − | `4x200/15" 50Z2-150Z1. saltando estimulo` | — | 800 → — |

**La doctrina, ejecutada sobre la salida** (negrita = INNEGOCIABLE)

| | Comprobación | Veredicto |
|---|---|---|
| ✔ | **Activación según la zona del principal** | El principal va en Z3 (Z2+ pide activación) y la pieza trae 1: «2x400/10" 100Z1 - 100 prog Z3». |
| ✔ | **Como mucho 2 series de activación** | 1 de 2. |
| ✔ | La activación va la última | La activación cierra la pieza, como en 22 de sus 23 calentamientos medidos. |
| ✔ | **Piso de 400 m** | 1600 m ≥ 400 m (umbral-natacion-z4.md §5). |
| ✔ | El rodaje se queda en Z1-Z2 | Todo lo que no es activación va en zona de rodaje. |
| ✔ | Tamaño para este peldaño | 1600 m dentro de la banda [1300, 2100] m (objetivo 1600 m). |

> **Por qué este tamaño:** 1600 m (no consta el ritmo, así que no se dan los minutos: no se estiman.) 100% del objetivo del peldaño (1600 m). Es el tamaño por defecto: el que sale de su banda y su nivel sin tocar nada. Su mediana medida es 1600 m.
>
> **Para qué es:** LA REFERENCIA del bloque, y la que el atleta hace casi siempre (decisión suya: «que la media sea la de referencia»). Es su tamaño más repetido en el histórico, y tiene que ser ESTABLE en el tiempo: es contra ella contra la que se comparan sus pulsos de calentamiento para leer la fatiga. No se rota semana a semana.

### LARGO — excepción (se pide con motivo)

```
8x50/10" 1 Z1 - 1 25M25Z1 + 4x100/10". 75Z1-25DESC + 4x200/15" 50Z2-150Z1. saltando estimulo + 2x400/10" 100Z1 - 100 prog Z3
```

**Destino 2400 m → ha salido 2400 m** · tope de la parte intensa 240 m (el MISMO para las tres) · **4 de 4 tramos LITERALES**

_La variante larga tiene destino 2400 m y la pieza ya mide 2400 m, así que no hay crecimiento que aplicar. Se mantiene intacta la activación y toda la escalera de longitud._

_Sin tocar: He conservado literalmente los cuatro tramos, incluida la primera serie y el foco «saltando estimulo». No he reordenado ni aplanado la escalera 50→100→200→400._

**¿Se ha hecho lo que se pidió?** ✔ SÍ — Tamaño: 2400 m → 2400 m, destino 2400 m (queda a 0 m). Activación: 800 m → 800 m. No ha crecido con el tamaño, que es la regla: los metros de más van todos suaves. Tope del peldaño: 240 m.

**Diff por tramos** (medido comparando textos, no la etiqueta del modelo)

| | Antes | Después | m |
|---|---|---|---|
| = | `8x50/10" 1 Z1 - 1 25M25Z1` | `8x50/10" 1 Z1 - 1 25M25Z1` | 400 → 400 |
| = | `4x100/10". 75Z1-25DESC` | `4x100/10". 75Z1-25DESC` | 400 → 400 |
| = | `4x200/15" 50Z2-150Z1. saltando estimulo` | `4x200/15" 50Z2-150Z1. saltando estimulo` | 800 → 800 |
| = | `2x400/10" 100Z1 - 100 prog Z3` | `2x400/10" 100Z1 - 100 prog Z3` | 800 → 800 |

**La doctrina, ejecutada sobre la salida** (negrita = INNEGOCIABLE)

| | Comprobación | Veredicto |
|---|---|---|
| ✔ | **Activación según la zona del principal** | El principal va en Z3 (Z2+ pide activación) y la pieza trae 1: «2x400/10" 100Z1 - 100 prog Z3». |
| ✔ | **Como mucho 2 series de activación** | 1 de 2. |
| ✔ | La activación va la última | La activación cierra la pieza, como en 22 de sus 23 calentamientos medidos. |
| ✔ | **Piso de 400 m** | 2400 m ≥ 400 m (umbral-natacion-z4.md §5). |
| ✔ | El rodaje se queda en Z1-Z2 | Todo lo que no es activación va en zona de rodaje. |
| ✔ | Tamaño para este peldaño | 2400 m se sale por encima de tu banda normal [1300, 2100] m, y es A PROPÓSITO: variante largo pedida a propósito: 2400 m frente a la banda [1300, 2100] m. No es un error de tamaño — es su propio tamaño larga medido sobre su histórico. |

> **Por qué este tamaño:** 2400 m (no consta el ritmo, así que no se dan los minutos: no se estiman.) 150% del objetivo del peldaño (1600 m). Más volumen del habitual: se crece AÑADIENDO series (su regla literal: «un calentamiento grande se hace añadiendo series»), y los m de más van TODOS SUAVES — el trabajo por encima de Z2 sigue topado en 240 m, igual que en la media: lo que fatiga es la intensidad, no el volumen aeróbico (Tomaras 2011). Su mediana medida es 1600 m.
>
> **Para qué es:** EXCEPCIÓN, se pide con motivo. Cuando el calentamiento tenga que sumar volumen además de preparar. Su ejemplo fue la FASE DE VOLUMEN («imagínate que estamos en fase de volumen… incluso más de 2.100»), y encaja con su argumento del 2026-08-16: al entrenar, el calentamiento ES volumen útil. Los metros de más van suaves: el trabajo por encima de Z2 no crece con el tamaño.

## NATACIÓN · CON MATERIAL Y ESTILOS PEGADOS — AL M/ESP/BR … CR (1.200 m, 3 usos)

Pieza `f51e191c-9f29-4039-9196-580a1f4a05dc` · 3 usos · 2 series · natacion · principal Z4 · nivel NULL (no consta ⇒ factor 1)

> Sesiones del 2024-08-02 / 08-09 / 08-16, tituladas «Z4» por él. El principal es `2x 10x50/10" Z4` = 1.000 m. El bloque #524 del catálogo (Z3 · desarrollo_activar · N1) apunta a esta misma pieza.
>
> El texto de cada una de las 2 serie(s) es suyo, VERBATIM. La FRONTERA entre series la puso la importación del histórico, no él: si una cabeza de set quedó separada de su contenido, el corte viene de ahí.

### Su calentamiento, tal cual

```
8x100/10" AL M/ESP/BR pies ondulatorios/CR · 2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1
```

_Calentamiento técnico de 1600 m con aletas y variedad de estilos, centrado en pies ondulatorios. Continúa con trabajo de respiración y ciclos de brazada progresivos antes de la serie principal Z4._

**Mide 1600 m.** Banda del peldaño [1300, 2100] m, objetivo 1600 m (factor de nivel 1.00 sobre TODO el volumen).

Avisos de la LECTURA (deterministas, sobre su texto):

> ⚠ El agente mide 1600 m y la regex de respaldo 1400 m (200 m).

### Los tres destinos, y de dónde salen

| Variante | Papel | Destino | Ha salido | Tramos literales | ¿Cumple? |
|---|---|---|---|---|---|
| Corto | excepción | 1200 m | 1200 m | 1/2 | ✔ |
| Medio | **referencia** | 1600 m | 1600 m | 2/2 | ✔ |
| Largo | excepción | 2400 m | 2400 m | 2/3 | ✔ |

### CORTO — excepción (se pide con motivo) · ✖ RECHAZADA por doctrina dura

> ✖ **Incumple 1 regla(s) INNEGOCIABLE(s): Activación según la zona del principal. Ya venía rota de la pieza original (no la ha roto el agente): Activación según la zona del principal.**

```
8x100/10" AL M/ESP/BR pies ondulatorios/CR + 1x 200 resp C3-C5 200 10 CL PROG -10 CL Z1
```

**Destino 1200 m → ha salido 1200 m** · tope de la parte intensa 240 m (el MISMO para las tres) · **1 de 2 tramos LITERALES**

_Variante corta de 1200 m: quito 400 m del segundo tramo de rodaje, bajando de 2x200 a 1x200. No hay activación que modificar._

_Sin tocar: Conservo literal la primera serie de 800 m con AL, variedad de estilos y pies ondulatorios. Se mantienen respiración C3-C5, CLPROG y Z1 en el segundo tramo._

**¿Se ha hecho lo que se pidió?** ✔ SÍ — Tamaño: 1600 m → 1200 m, destino 1200 m (queda a 0 m). Activación: 0 m → 0 m. Intacta: el recorte ha salido todo del rodaje, que es el defecto conservador. Tope del peldaño: 240 m.

**Diff por tramos** (medido comparando textos, no la etiqueta del modelo)

| | Antes | Después | m |
|---|---|---|---|
| = | `8x100/10" AL M/ESP/BR pies ondulatorios/CR` | `8x100/10" AL M/ESP/BR pies ondulatorios/CR` | 800 → 800 |
| ~ | `2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1` | `1x 200 resp C3-C5 200 10 CL PROG -10 CL Z1` | 800 → 400 |

**La doctrina, ejecutada sobre la salida** (negrita = INNEGOCIABLE)

| | Comprobación | Veredicto |
|---|---|---|
| ⚠ | **Activación según la zona del principal** | El principal va en Z4 (Z2+ pide activación) y la pieza NO trae ninguna serie que suba de Z2. Se entraría en frío al esfuerzo. |
| ✔ | **Como mucho 2 series de activación** | 0 de 2. |
| – | La activación va la última | La pieza no trae activación: no hay orden que juzgar. |
| ✔ | **Piso de 400 m** | 1200 m ≥ 400 m (umbral-natacion-z4.md §5). |
| ✔ | El rodaje se queda en Z1-Z2 | Todo lo que no es activación va en zona de rodaje. |
| ✔ | Tamaño para este peldaño | 1200 m se sale por debajo de tu banda normal [1300, 2100] m, y es A PROPÓSITO: variante corto pedida a propósito: 1200 m frente a la banda [1300, 2100] m. No es un error de tamaño — es su propio tamaño corta medido sobre su histórico. |

> **Por qué este tamaño:** 1200 m (no consta el ritmo, así que no se dan los minutos: no se estiman.) 75% del objetivo del peldaño (1600 m). Menos volumen del habitual: se quita bajando repeticiones o una serie entera, no encogiendo cada serie. Su mediana medida es 1600 m.
>
> **Para qué es:** EXCEPCIÓN, se pide con motivo. Cuando haga falta menos volumen del habitual — su ejemplo es la fatiga alta. El umbral exacto (qué fatiga, qué día apretado) NO está medido en su histórico: esa regla es suya. Elegirla se DECLARA, para que en pantalla se vea que ese día se salió de la referencia a propósito.

> ⚠ Activación según la zona del principal: El principal va en Z4 (Z2+ pide activación) y la pieza NO trae ninguna serie que suba de Z2. Se entraría en frío al esfuerzo.

### MEDIO — **LA REFERENCIA** · ✖ RECHAZADA por doctrina dura

> ✖ **Incumple 1 regla(s) INNEGOCIABLE(s): Activación según la zona del principal. Ya venía rota de la pieza original (no la ha roto el agente): Activación según la zona del principal.**

```
8x100/10" AL M/ESP/BR pies ondulatorios/CR + 2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1
```

**Destino 1600 m → ha salido 1600 m** · tope de la parte intensa 240 m (el MISMO para las tres) · **2 de 2 tramos LITERALES**

_La variante media ya está en el destino de 1600 m, así que se conserva íntegra y literal para mantenerla estable como referencia._

_Sin tocar: He conservado la primera serie y el resto de la pieza sin cambiar ningún carácter. No añado activación ni material, porque la instrucción no obliga a modificar nada._

**¿Se ha hecho lo que se pidió?** ✔ SÍ — Tamaño: 1600 m → 1600 m, destino 1600 m (queda a 0 m). Activación: 0 m → 0 m. Intacta, como corresponde a la referencia. Tope del peldaño: 240 m.

**Diff por tramos** (medido comparando textos, no la etiqueta del modelo)

| | Antes | Después | m |
|---|---|---|---|
| = | `8x100/10" AL M/ESP/BR pies ondulatorios/CR` | `8x100/10" AL M/ESP/BR pies ondulatorios/CR` | 800 → 800 |
| = | `2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1` | `2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1` | 800 → 800 |

**La doctrina, ejecutada sobre la salida** (negrita = INNEGOCIABLE)

| | Comprobación | Veredicto |
|---|---|---|
| ⚠ | **Activación según la zona del principal** | El principal va en Z4 (Z2+ pide activación) y la pieza NO trae ninguna serie que suba de Z2. Se entraría en frío al esfuerzo. |
| ✔ | **Como mucho 2 series de activación** | 0 de 2. |
| – | La activación va la última | La pieza no trae activación: no hay orden que juzgar. |
| ✔ | **Piso de 400 m** | 1600 m ≥ 400 m (umbral-natacion-z4.md §5). |
| ✔ | El rodaje se queda en Z1-Z2 | Todo lo que no es activación va en zona de rodaje. |
| ✔ | Tamaño para este peldaño | 1600 m dentro de la banda [1300, 2100] m (objetivo 1600 m). |

> **Por qué este tamaño:** 1600 m (no consta el ritmo, así que no se dan los minutos: no se estiman.) 100% del objetivo del peldaño (1600 m). Es el tamaño por defecto: el que sale de su banda y su nivel sin tocar nada. Su mediana medida es 1600 m.
>
> **Para qué es:** LA REFERENCIA del bloque, y la que el atleta hace casi siempre (decisión suya: «que la media sea la de referencia»). Es su tamaño más repetido en el histórico, y tiene que ser ESTABLE en el tiempo: es contra ella contra la que se comparan sus pulsos de calentamiento para leer la fatiga. No se rota semana a semana.

> ⚠ Activación según la zona del principal: El principal va en Z4 (Z2+ pide activación) y la pieza NO trae ninguna serie que suba de Z2. Se entraría en frío al esfuerzo.

### LARGO — excepción (se pide con motivo) · ✖ RECHAZADA por doctrina dura

> ✖ **Incumple 1 regla(s) INNEGOCIABLE(s): Activación según la zona del principal. Ya venía rota de la pieza original (no la ha roto el agente): Activación según la zona del principal.**

```
8x100/10" AL M/ESP/BR pies ondulatorios/CR + 2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1 + 4x200Z1
```

**Destino 2400 m → ha salido 2400 m** · tope de la parte intensa 240 m (el MISMO para las tres) · **2 de 3 tramos LITERALES**

_Añado 800 m de rodaje suave en Z1 mediante una serie nueva de 4x200Z1, para llevar el calentamiento de 1600 a 2400 m. No crece ningún trabajo técnico ni de activación._

_Sin tocar: Conservo literalmente las dos series originales, incluida la primera serie de soltar con AL y pies ondulatorios. Se mantienen la respiración C3-C5 y los 10 CL PROG._

**¿Se ha hecho lo que se pidió?** ✔ SÍ — Tamaño: 1600 m → 2400 m, destino 2400 m (queda a 0 m). Activación: 0 m → 0 m. No ha crecido con el tamaño, que es la regla: los metros de más van todos suaves. Tope del peldaño: 240 m.

**Diff por tramos** (medido comparando textos, no la etiqueta del modelo)

| | Antes | Después | m |
|---|---|---|---|
| = | `8x100/10" AL M/ESP/BR pies ondulatorios/CR` | `8x100/10" AL M/ESP/BR pies ondulatorios/CR` | 800 → 800 |
| = | `2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1` | `2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1` | 800 → 800 |
| + | — | `4x200Z1` | — → 800 |

**La doctrina, ejecutada sobre la salida** (negrita = INNEGOCIABLE)

| | Comprobación | Veredicto |
|---|---|---|
| ⚠ | **Activación según la zona del principal** | El principal va en Z4 (Z2+ pide activación) y la pieza NO trae ninguna serie que suba de Z2. Se entraría en frío al esfuerzo. |
| ✔ | **Como mucho 2 series de activación** | 0 de 2. |
| – | La activación va la última | La pieza no trae activación: no hay orden que juzgar. |
| ✔ | **Piso de 400 m** | 2400 m ≥ 400 m (umbral-natacion-z4.md §5). |
| ✔ | El rodaje se queda en Z1-Z2 | Todo lo que no es activación va en zona de rodaje. |
| ✔ | Tamaño para este peldaño | 2400 m se sale por encima de tu banda normal [1300, 2100] m, y es A PROPÓSITO: variante largo pedida a propósito: 2400 m frente a la banda [1300, 2100] m. No es un error de tamaño — es su propio tamaño larga medido sobre su histórico. |

> **Por qué este tamaño:** 2400 m (no consta el ritmo, así que no se dan los minutos: no se estiman.) 150% del objetivo del peldaño (1600 m). Más volumen del habitual: se crece AÑADIENDO series (su regla literal: «un calentamiento grande se hace añadiendo series»), y los m de más van TODOS SUAVES — el trabajo por encima de Z2 sigue topado en 240 m, igual que en la media: lo que fatiga es la intensidad, no el volumen aeróbico (Tomaras 2011). Su mediana medida es 1600 m.
>
> **Para qué es:** EXCEPCIÓN, se pide con motivo. Cuando el calentamiento tenga que sumar volumen además de preparar. Su ejemplo fue la FASE DE VOLUMEN («imagínate que estamos en fase de volumen… incluso más de 2.100»), y encaja con su argumento del 2026-08-16: al entrenar, el calentamiento ES volumen útil. Los metros de más van suaves: el trabajo por encima de Z2 no crece con el tamaño.

> ⚠ Activación según la zona del principal: El principal va en Z4 (Z2+ pide activación) y la pieza NO trae ninguna serie que suba de Z2. Se entraría en frío al esfuerzo.

## CARRERA · SU CALENTAMIENTO MÁS REPETIDO — `20'Z1` (19 veces en la temporada 25-26)

Pieza `cea42daf-b27e-4a82-a784-9f05be7f66f5` · 19 usos · 1 series · carrera · principal Z4 · nivel NULL (no consta ⇒ factor 1)

> Pieza `Preparación carrera · 20'Z1`, 19 usos, con la nota «Literal del entrenador, sin normalizar». La coordenada (Z4, 20' de principal) sale del bloque real #23 de su catálogo. ⚠️ La ASOCIACIÓN entre ese bloque y esta pieza la hace este script: en la BD los 226 bloques de carrera apuntan TODOS a la misma pieza semilla (`rampa progresiva 15'`), que no la escribió él.
>
> El texto de cada una de las 1 serie(s) es suyo, VERBATIM. La FRONTERA entre series la puso la importación del histórico, no él: si una cabeza de set quedó separada de su contenido, el corte viene de ahí.

### Su calentamiento, tal cual

```
20'Z1
```

_Calentamiento de carrera continuo de 20 minutos en Z1. Sirve como entrada suave antes de un bloque principal en Z4._

**Mide 1200 s (20').** Banda del peldaño [600, 900] s, objetivo 750 s (factor de nivel 1.00 sobre TODO el volumen).

### Los tres destinos, y de dónde salen

| Variante | Papel | Destino | Ha salido | Tramos literales | ¿Cumple? |
|---|---|---|---|---|---|
| Corto | excepción | 563 s (9') | 563 s (9') | 0/1 | ✔ |
| Medio | **referencia** | 750 s (13') | 750 s (13') | 0/3 | ✔ |
| Largo | excepción | 862 s (14') | 862 s (14') | 0/1 | ✔ |

> ⚠ ⚠️ El objetivo de este peldaño (750 s) cae FUERA de todo lo que él escribe en carrera: sus tres tamaños medidos son 900 / 1200 / 1380 s sobre n=54. Las tres variantes salen de esa banda, no de su práctica. Qué cede —la banda o la medida— es decisión suya.
> ⚠ Tu pieza de partida mide 1200 s y las tres variantes de este peldaño van de 563 a 862 s: la pieza cae POR ENCIMA de todas. Lo que salga no será un retoque, será una pieza bastante distinta de la tuya. Si eso no es lo que quieres, lo que hay que mover es el ancla (la banda o el nivel), no la variante.

### CORTO — excepción (se pide con motivo) · ✖ RECHAZADA por doctrina dura

> ✖ **Incumple 1 regla(s) INNEGOCIABLE(s): Aproximación según la zona del principal. Ya venía rota de la pieza original (no la ha roto el agente): Aproximación según la zona del principal.**

```
9'23"Z1
```

**Destino 563 s (9') → ha salido 563 s (9')** · ≈9' · tope de la parte intensa 113 s (2') (el MISMO para las tres) · **0 de 1 tramos LITERALES**

_He construido la variante corta reduciendo únicamente el rodaje de entrada de 1200 s a 563 s, tal como se indica. No había tramo de aproximación que conservar sin tocar._

_Sin tocar: Se mantiene la estructura de entrada continua y suave en Z1. No he añadido aproximación ni intensidad no presentes en el calentamiento original._

**¿Se ha hecho lo que se pidió?** ✔ SÍ — Tamaño: 1200 s (20') → 563 s (9'), destino 563 s (9'); queda a 0 s. Aproximación: 0 s → 0 s. Intacta: el recorte ha salido todo del rodaje, que es el defecto conservador. Tope del peldaño: 113 s.

**Diff por tramos** (medido comparando textos, no la etiqueta del modelo)

| | Antes | Después | s |
|---|---|---|---|
| ~ | `20'Z1` | `9'23"Z1` | 1200 → 563 |

**La doctrina, ejecutada sobre la salida** (negrita = INNEGOCIABLE)

| | Comprobación | Veredicto |
|---|---|---|
| ⚠ | **Aproximación según la zona del principal** | El principal va en Z4 (Z2+ pide aproximación) y la pieza NO trae ninguna serie que suba de Z2. Se entraría en frío al esfuerzo. |
| ✔ | **Como mucho 2 series de aproximación** | 0 de 2. |
| – | La aproximación va la última | La pieza no trae aproximación: no hay orden que juzgar. |
| ✔ | **Sin técnica** | Ninguna serie de técnica, como en sus 147 sesiones de bici y 228 de carrera (0 y 1 con técnica, medido). |
| ⚠ | Entrada + aproximación, 1,5 tramos de media | 1 tramo(s) (entrada): sus calentamientos de bici y carrera son 1,5 tramos de media — entrada y, si toca, aproximación. |
| ✔ | El rodaje se queda en Z1-Z2 | Todo lo que no es aproximación va en zona de rodaje. |
| ✔ | Tamaño para este peldaño | 563 s se sale por debajo de tu banda normal [600, 900] s, y es A PROPÓSITO: variante corto pedida a propósito: 563 s frente a la banda [600, 900] s. No es un error de tamaño — es su propio tamaño corta medido sobre su histórico. |

> **Por qué este tamaño:** 563 s ≈9'. 75% del objetivo del peldaño (750 s). Menos volumen del habitual: se quita bajando repeticiones o una serie entera, no encogiendo cada serie. Su mediana medida es 1200 s.
>
> **Para qué es:** EXCEPCIÓN, se pide con motivo. Cuando haga falta menos volumen del habitual — su ejemplo es la fatiga alta. El umbral exacto (qué fatiga, qué día apretado) NO está medido en su histórico: esa regla es suya. Elegirla se DECLARA, para que en pantalla se vea que ese día se salió de la referencia a propósito.

> ⚠ Aproximación según la zona del principal: El principal va en Z4 (Z2+ pide aproximación) y la pieza NO trae ninguna serie que suba de Z2. Se entraría en frío al esfuerzo.
> ⚠ Entrada + aproximación, 1,5 tramos de media: 1 tramo(s) (entrada): sus calentamientos de bici y carrera son 1,5 tramos de media — entrada y, si toca, aproximación.

### MEDIO — **LA REFERENCIA**

```
4'Z1 + 3x(30"Z4 + 30"Z1) + 5'30"Z1
```

**Destino 750 s (13') → ha salido 750 s (13')** · ≈13' · tope de la parte intensa 113 s (2') (el MISMO para las tres) · **0 de 3 tramos LITERALES**

_He ajustado el calentamiento a 750 s: he acortado la entrada y añadido 3 activaciones de 30" en Z4. Tras la última activación quedan 5'30" suaves antes de la serie principal._

_Sin tocar: Se conserva la entrada inicial rodando/corriendo suave en Z1 y no se ha añadido técnica ni trabajo accesorio. El trabajo por encima de Z2 suma 90 s, dentro del tope de 113 s._

**¿Se ha hecho lo que se pidió?** ✔ SÍ — Tamaño: 1200 s (20') → 750 s (13'), destino 750 s (13'); queda a 0 s. Aproximación: 0 s → 180 s. Tu pieza no traía aproximación y la zona del principal la EXIGE (regla dura): que el agente la añada no rompe la política de la variante, repara algo que ya venía roto. Es carga que tu original no tenía, así que se te avisa aparte. Tope del peldaño: 113 s.

**Diff por tramos** (medido comparando textos, no la etiqueta del modelo)

| | Antes | Después | s |
|---|---|---|---|
| ~ | `20'Z1` | `4'Z1` | 1200 → 240 |
| + | — | `3x(30"Z4 + 30"Z1)` | — → 180 |
| + | — | `5'30"Z1` | — → 330 |

**La doctrina, ejecutada sobre la salida** (negrita = INNEGOCIABLE)

| | Comprobación | Veredicto |
|---|---|---|
| ✔ | **Aproximación según la zona del principal** | El principal va en Z4 (Z2+ pide aproximación) y la pieza trae 1: «3x(30"Z4 + 30"Z1)». |
| ✔ | **Como mucho 2 series de aproximación** | 1 de 2. |
| ⚠ | La aproximación va la última | La activación va la última: en su histórico lo cumple el 95% de los calentamientos (37 de 39). Aquí quedan series después de ella. Ojo: su escalera de los sábados (50→100→200→400) rompe este orden en 1 de cada 6 y ES legítima — esto avisa, no veta. |
| ✔ | **Sin técnica** | Ninguna serie de técnica, como en sus 147 sesiones de bici y 228 de carrera (0 y 1 con técnica, medido). |
| ✔ | Entrada + aproximación, 1,5 tramos de media | 3 tramo(s): entrada + aproximación + entrada. |
| ✔ | El rodaje se queda en Z1-Z2 | Todo lo que no es aproximación va en zona de rodaje. |
| ✔ | Tamaño para este peldaño | 750 s dentro de la banda [600, 900] s (objetivo 750 s). |

> **Por qué este tamaño:** 750 s ≈13'. 100% del objetivo del peldaño (750 s). Es el tamaño por defecto: el que sale de su banda y su nivel sin tocar nada. Su mediana medida es 1200 s.
>
> **Para qué es:** LA REFERENCIA del bloque, y la que el atleta hace casi siempre (decisión suya: «que la media sea la de referencia»). Es su tamaño más repetido en el histórico, y tiene que ser ESTABLE en el tiempo: es contra ella contra la que se comparan sus pulsos de calentamiento para leer la fatiga. No se rota semana a semana.

> ⚠ La modificación SUBE la zona pico de Z1 a Z4, y la instrucción («Construir la variante») no pedía más intensidad. Puede ser un acierto (si el principal pedía aproximación y tu pieza no la traía) o carga que nadie encargó: decides tú.
> ⚠ La aproximación va la última: La activación va la última: en su histórico lo cumple el 95% de los calentamientos (37 de 39). Aquí quedan series después de ella. Ojo: su escalera de los sábados (50→100→200→400) rompe este orden en 1 de cada 6 y ES legítima — esto avisa, no veta.

### LARGO — excepción (se pide con motivo) · ✖ RECHAZADA por doctrina dura

> ✖ **Incumple 1 regla(s) INNEGOCIABLE(s): Aproximación según la zona del principal. Ya venía rota de la pieza original (no la ha roto el agente): Aproximación según la zona del principal.**

```
14'22"Z1
```

**Destino 862 s (14') → ha salido 862 s (14')** · ≈14' · tope de la parte intensa 113 s (2') (el MISMO para las tres) · **0 de 1 tramos LITERALES**

_He ajustado la entrada continua de Z1 de 20' a 14'22" para alcanzar el destino indicado de 862 s, retirando 338 s. No añado aproximación ni trabajo intenso: la aproximación original no existía y esta variante no debe hacerla crecer._

_Sin tocar: Se conserva el carácter de rodaje suave, continuo y en Z1, así como el inicio obligatorio con entrada suave. No he añadido técnica, cambios de terreno ni intensidad adicional._

**¿Se ha hecho lo que se pidió?** ✔ SÍ — Tamaño: 1200 s (20') → 862 s (14'), destino 862 s (14'); queda a 0 s. Aproximación: 0 s → 0 s. No ha crecido con el tamaño, que es la regla: los minutos de más van todos suaves. Tope del peldaño: 113 s.

**Diff por tramos** (medido comparando textos, no la etiqueta del modelo)

| | Antes | Después | s |
|---|---|---|---|
| ~ | `20'Z1` | `14'22"Z1` | 1200 → 862 |

**La doctrina, ejecutada sobre la salida** (negrita = INNEGOCIABLE)

| | Comprobación | Veredicto |
|---|---|---|
| ⚠ | **Aproximación según la zona del principal** | El principal va en Z4 (Z2+ pide aproximación) y la pieza NO trae ninguna serie que suba de Z2. Se entraría en frío al esfuerzo. |
| ✔ | **Como mucho 2 series de aproximación** | 0 de 2. |
| – | La aproximación va la última | La pieza no trae aproximación: no hay orden que juzgar. |
| ✔ | **Sin técnica** | Ninguna serie de técnica, como en sus 147 sesiones de bici y 228 de carrera (0 y 1 con técnica, medido). |
| ⚠ | Entrada + aproximación, 1,5 tramos de media | 1 tramo(s) (entrada): sus calentamientos de bici y carrera son 1,5 tramos de media — entrada y, si toca, aproximación. |
| ✔ | El rodaje se queda en Z1-Z2 | Todo lo que no es aproximación va en zona de rodaje. |
| ✔ | Tamaño para este peldaño | 862 s dentro de la banda [600, 900] s (objetivo 862 s). |

> **Por qué este tamaño:** 862 s ≈14'. 115% del objetivo del peldaño (750 s). Más volumen del habitual: se crece AÑADIENDO series (su regla literal: «un calentamiento grande se hace añadiendo series»), y los s de más van TODOS SUAVES — el trabajo por encima de Z2 sigue topado en 113 s, igual que en la media: lo que fatiga es la intensidad, no el volumen aeróbico (Tomaras 2011). Su mediana medida es 1200 s.
>
> **Para qué es:** EXCEPCIÓN, se pide con motivo. Cuando el calentamiento tenga que sumar volumen además de preparar. Su ejemplo fue la FASE DE VOLUMEN («imagínate que estamos en fase de volumen… incluso más de 2.100»), y encaja con su argumento del 2026-08-16: al entrenar, el calentamiento ES volumen útil. Los metros de más van suaves: el trabajo por encima de Z2 no crece con el tamaño.

> ⚠ Aproximación según la zona del principal: El principal va en Z4 (Z2+ pide aproximación) y la pieza NO trae ninguna serie que suba de Z2. Se entraría en frío al esfuerzo.
> ⚠ Entrada + aproximación, 1,5 tramos de media: 1 tramo(s) (entrada): sus calentamientos de bici y carrera son 1,5 tramos de media — entrada y, si toca, aproximación.

## CARRERA · SU RODAJE + SUS PROGRESIVOS — `20'Z1` + `6x40" progresivos` (19 y 13 usos)

Pieza `cea42daf-b27e-4a82-a784-9f05be7f66f5 + 3ecc4bcd-100b-47e9-b169-453c00de5bc2` · 13 usos · 2 series · carrera · principal Z4 · nivel NULL (no consta ⇒ factor 1)

> Las DOS piezas son suyas y literales (`Preparación carrera · 20'Z1`, 19 usos; `Activación carrera · 6x40" progresivos`, 13 usos). **La unión la hago yo**: fuera del agua su preparación y su activación viven en piezas SEPARADAS del catálogo y ningún bloque las junta. Se prueban juntas porque es la única forma de ver si el agente respeta la regla de que la parte intensa no crece — con `20'Z1` a secas no hay parte intensa que respetar. La coordenada (Z4, 20') sale del bloque real #23.
>
> El texto de cada una de las 2 serie(s) es suyo, VERBATIM. ⚠️ La unión de las 2 piezas la hace ESTE SCRIPT, no él ni la importación: en el catálogo viven separadas y ningún bloque las junta.

### Su calentamiento, tal cual

```
20'Z1 · 6x40" progresivos
```

_Calentamiento de carrera con 20' continuos en Z1 y seis progresivos de 40". Prepara para un bloque principal en Z4._

**Mide 1440 s (24').** Banda del peldaño [600, 900] s, objetivo 750 s (factor de nivel 1.00 sobre TODO el volumen).

### Los tres destinos, y de dónde salen

| Variante | Papel | Destino | Ha salido | Tramos literales | ¿Cumple? |
|---|---|---|---|---|---|
| Corto | excepción | 563 s (9') | 563 s (9') | 1/2 | ✔ |
| Medio | **referencia** | 750 s (13') | 750 s (13') | 0/2 | ✖ |
| Largo | excepción | 862 s (14') | 862 s (14') | 1/2 | ✔ |

> ⚠ ⚠️ El objetivo de este peldaño (750 s) cae FUERA de todo lo que él escribe en carrera: sus tres tamaños medidos son 900 / 1200 / 1380 s sobre n=54. Las tres variantes salen de esa banda, no de su práctica. Qué cede —la banda o la medida— es decisión suya.
> ⚠ Tu pieza de partida mide 1440 s y las tres variantes de este peldaño van de 563 a 862 s: la pieza cae POR ENCIMA de todas. Lo que salga no será un retoque, será una pieza bastante distinta de la tuya. Si eso no es lo que quieres, lo que hay que mover es el ancla (la banda o el nivel), no la variante.

### CORTO — excepción (se pide con motivo)

```
5'23"Z1 + 6x40" progresivos
```

**Destino 563 s (9') → ha salido 563 s (9')** · ≈9' · tope de la parte intensa 113 s (2') (el MISMO para las tres) · **1 de 2 tramos LITERALES**

_He construido la variante corta reduciendo únicamente la entrada de 20' a 5'23", para dejar la pieza en 563 s. La aproximación se mantiene idéntica, como se ha indicado._

_Sin tocar: He conservado literalmente los 6x40" progresivos, incluidas sus seis repeticiones y el matiz progresivo. No he añadido técnica ni intensidad nueva._

**¿Se ha hecho lo que se pidió?** ✔ SÍ — Tamaño: 1440 s (24') → 563 s (9'), destino 563 s (9'); queda a 0 s. Aproximación: 240 s → 240 s. Intacta: el recorte ha salido todo del rodaje, que es el defecto conservador. Tope del peldaño: 113 s.

**Diff por tramos** (medido comparando textos, no la etiqueta del modelo)

| | Antes | Después | s |
|---|---|---|---|
| ~ | `20'Z1` | `5'23"Z1` | 1200 → 323 |
| = | `6x40" progresivos` | `6x40" progresivos` | 240 → 240 |

**La doctrina, ejecutada sobre la salida** (negrita = INNEGOCIABLE)

| | Comprobación | Veredicto |
|---|---|---|
| ✔ | **Aproximación según la zona del principal** | El principal va en Z4 (Z2+ pide aproximación) y la pieza trae 1: «6x40" progresivos». |
| ✔ | **Como mucho 2 series de aproximación** | 1 de 2. |
| ✔ | La aproximación va la última | La aproximación cierra la pieza, como en 22 de sus 23 calentamientos medidos. |
| ✔ | **Sin técnica** | Ninguna serie de técnica, como en sus 147 sesiones de bici y 228 de carrera (0 y 1 con técnica, medido). |
| ✔ | Entrada + aproximación, 1,5 tramos de media | 2 tramo(s): entrada + aproximación. |
| ✔ | El rodaje se queda en Z1-Z2 | Todo lo que no es aproximación va en zona de rodaje. |
| ✔ | Tamaño para este peldaño | 563 s se sale por debajo de tu banda normal [600, 900] s, y es A PROPÓSITO: variante corto pedida a propósito: 563 s frente a la banda [600, 900] s. No es un error de tamaño — es su propio tamaño corta medido sobre su histórico. |

> **Por qué este tamaño:** 563 s ≈9'. 75% del objetivo del peldaño (750 s). Menos volumen del habitual: se quita bajando repeticiones o una serie entera, no encogiendo cada serie. Su mediana medida es 1200 s.
>
> **Para qué es:** EXCEPCIÓN, se pide con motivo. Cuando haga falta menos volumen del habitual — su ejemplo es la fatiga alta. El umbral exacto (qué fatiga, qué día apretado) NO está medido en su histórico: esa regla es suya. Elegirla se DECLARA, para que en pantalla se vea que ese día se salió de la referencia a propósito.

### MEDIO — **LA REFERENCIA**

```
11'10"Z1 + 2x40" progresivos
```

**Destino 750 s (13') → ha salido 750 s (13')** · ≈13' · tope de la parte intensa 113 s (2') (el MISMO para las tres) · **0 de 2 tramos LITERALES**

_He ajustado la referencia a 750 s: acorto la entrada y reduzco los progresivos a dos repeticiones. Así el priming final queda dentro del tope de 113 s de trabajo por encima de Z2._

_Sin tocar: Se conserva la estructura de entrada suave seguida de progresivos, sin añadir técnica ni intensidad adicional. Mantengo literalmente el matiz «progresivos»._

**¿Se ha hecho lo que se pidió?** ✖ NO — Tamaño: 1440 s (24') → 750 s (13'), destino 750 s (13'); queda a 0 s. Aproximación: 240 s → 80 s. Ha cambiado, y la referencia no debería moverse en su parte intensa sin que nadie lo pida. Tope del peldaño: 113 s.

**Diff por tramos** (medido comparando textos, no la etiqueta del modelo)

| | Antes | Después | s |
|---|---|---|---|
| ~ | `20'Z1` | `11'10"Z1` | 1200 → 670 |
| ~ | `6x40" progresivos` | `2x40" progresivos` | 240 → 80 |

**La doctrina, ejecutada sobre la salida** (negrita = INNEGOCIABLE)

| | Comprobación | Veredicto |
|---|---|---|
| ✔ | **Aproximación según la zona del principal** | El principal va en Z4 (Z2+ pide aproximación) y la pieza trae 1: «2x40" progresivos». |
| ✔ | **Como mucho 2 series de aproximación** | 1 de 2. |
| ✔ | La aproximación va la última | La aproximación cierra la pieza, como en 22 de sus 23 calentamientos medidos. |
| ✔ | **Sin técnica** | Ninguna serie de técnica, como en sus 147 sesiones de bici y 228 de carrera (0 y 1 con técnica, medido). |
| ✔ | Entrada + aproximación, 1,5 tramos de media | 2 tramo(s): entrada + aproximación. |
| ✔ | El rodaje se queda en Z1-Z2 | Todo lo que no es aproximación va en zona de rodaje. |
| ✔ | Tamaño para este peldaño | 750 s dentro de la banda [600, 900] s (objetivo 750 s). |

> **Por qué este tamaño:** 750 s ≈13'. 100% del objetivo del peldaño (750 s). Es el tamaño por defecto: el que sale de su banda y su nivel sin tocar nada. Su mediana medida es 1200 s.
>
> **Para qué es:** LA REFERENCIA del bloque, y la que el atleta hace casi siempre (decisión suya: «que la media sea la de referencia»). Es su tamaño más repetido en el histórico, y tiene que ser ESTABLE en el tiempo: es contra ella contra la que se comparan sus pulsos de calentamiento para leer la fatiga. No se rota semana a semana.

### LARGO — excepción (se pide con motivo)

```
10'22"Z1 + 6x40" progresivos
```

**Destino 862 s (14') → ha salido 862 s (14')** · ≈14' · tope de la parte intensa 113 s (2') (el MISMO para las tres) · **1 de 2 tramos LITERALES**

_He ajustado la entrada suave en Z1 para que el calentamiento completo quede en 862 s. La aproximación no crece ni se modifica, tal como exige la variante larga._

_Sin tocar: He conservado literalmente los 6x40" progresivos. Se mantiene la estructura de entrada suave seguida de aproximación._

**¿Se ha hecho lo que se pidió?** ✔ SÍ — Tamaño: 1440 s (24') → 862 s (14'), destino 862 s (14'); queda a 0 s. Aproximación: 240 s → 240 s. No ha crecido con el tamaño, que es la regla: los minutos de más van todos suaves. Tope del peldaño: 113 s.

**Diff por tramos** (medido comparando textos, no la etiqueta del modelo)

| | Antes | Después | s |
|---|---|---|---|
| ~ | `20'Z1` | `10'22"Z1` | 1200 → 622 |
| = | `6x40" progresivos` | `6x40" progresivos` | 240 → 240 |

**La doctrina, ejecutada sobre la salida** (negrita = INNEGOCIABLE)

| | Comprobación | Veredicto |
|---|---|---|
| ✔ | **Aproximación según la zona del principal** | El principal va en Z4 (Z2+ pide aproximación) y la pieza trae 1: «6x40" progresivos». |
| ✔ | **Como mucho 2 series de aproximación** | 1 de 2. |
| ✔ | La aproximación va la última | La aproximación cierra la pieza, como en 22 de sus 23 calentamientos medidos. |
| ✔ | **Sin técnica** | Ninguna serie de técnica, como en sus 147 sesiones de bici y 228 de carrera (0 y 1 con técnica, medido). |
| ✔ | Entrada + aproximación, 1,5 tramos de media | 2 tramo(s): entrada + aproximación. |
| ✔ | El rodaje se queda en Z1-Z2 | Todo lo que no es aproximación va en zona de rodaje. |
| ✔ | Tamaño para este peldaño | 862 s dentro de la banda [600, 900] s (objetivo 862 s). |

> **Por qué este tamaño:** 862 s ≈14'. 115% del objetivo del peldaño (750 s). Más volumen del habitual: se crece AÑADIENDO series (su regla literal: «un calentamiento grande se hace añadiendo series»), y los s de más van TODOS SUAVES — el trabajo por encima de Z2 sigue topado en 113 s, igual que en la media: lo que fatiga es la intensidad, no el volumen aeróbico (Tomaras 2011). Su mediana medida es 1200 s.
>
> **Para qué es:** EXCEPCIÓN, se pide con motivo. Cuando el calentamiento tenga que sumar volumen además de preparar. Su ejemplo fue la FASE DE VOLUMEN («imagínate que estamos en fase de volumen… incluso más de 2.100»), y encaja con su argumento del 2026-08-16: al entrenar, el calentamiento ES volumen útil. Los metros de más van suaves: el trabajo por encima de Z2 no crece con el tamaño.

