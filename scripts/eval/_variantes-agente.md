# Las TRES VARIANTES, construidas por el AGENTE — en vivo, sobre tus piezas

Modelo **gpt-5.6-terra** · `run_id=cal-variantes-partes-04` · 16 llamadas · **$0.1541**

> *«Respecto a los calentamientos, usamos agentes que modifiquen los calentamientos entendiendo el concepto del calentamiento y cómo se trabaja.»* — tú, 2026-08-19

> **Modo propuesta: CERO escrituras en el catálogo.** Nada de esto está guardado; lo único escrito en BD es el registro de coste en `ai_usage`.

**12 variantes construidas** · 9 con la instrucción cumplida · 3 rechazadas por doctrina dura · **0 inválidas** · **0 partes de tus piezas perdidas**

## TU CORRECCIÓN, APLICADA

> *«me gusta cómo va, pero el problema es que **inventa entrenos** y **no es proporcional**. Tendría que tener **de todo**, pero **menos estímulo a veces**, y que las cosas se mantengan: **calentamiento, técnica, activación, volumen**.»* — tú, 2026-08-19

| Lo que hacía antes | Lo que hace ahora |
|---|---|
| La corta de tu escalera salía `8x50 + 2x400`: **perdía** la técnica de `4x100` y el volumen de `4x200` | **Ni quita ni añade series.** Las cuatro salen en las tres variantes; lo que cambia es cuánto hay de cada una |
| El agente llegó a añadir un `4x200Z1` que tú no escribiste | **Cero material nuevo.** Cada tramo tiene que proceder de uno tuyo, y se comprueba |
| La corta recortaba SOLO del rodaje y dejaba la activación intacta | **Todo encoge, la activación también** — bajando repeticiones y abriendo la pausa. Lo único prohibido es que desaparezca |
| Se verificaba que la activación quedara igual en metros | Se verifica que **ninguna parte se pierda**, que **no haya material inventado** y que **el reparto entre partes se mantenga** (±10 puntos de cuota) |

Si una variante pierde una parte, sale marcada **INVÁLIDA** y se dice cuál se ha perdido. Y si tu pieza de partida NO trae alguna de las cuatro, se dice — no se inventa.

## Qué es esto y en qué se diferencia de multiplicar

El tamaño de cada variante ya lo daba la aritmética. Lo que un número NO sabe es **qué parte de la pieza se toca**, y eso es lo que hace el agente:

| | La regla | De dónde sale |
|---|---|---|
| **Larga** | crece SOLO en rodaje suave; la activación NO escala con el tamaño (pero sigue estando) | Tomaras & MacIntosh 2011: los dos protocolos se diferenciaban en 4 sprints contra 1, no en los minutos de rodar suave (par evocado 86,5% vs 94,6%, −6,7% de potencia pico) |
| **Media** | es LA REFERENCIA: se toca lo mínimo | tu decisión del 2026-08-19; es contra ella contra la que se compara el pulso del calentamiento de una semana a otra |
| **Corta** | todo encoge, la activación también, y nada desaparece | **tu corrección del 2026-08-19** |
| Las tres | tu MECÁNICA: `2x400/10"` pasa a `1x400/15"`, DENTRO de cada serie | tu regla literal, y lo que hizo el agente al escalar a N3 |

## ⚠️ LA DECISIÓN QUE NO HE TOMADO: cómo encoge la CORTA

**La variante CORTA, ¿cómo encoge? ¿Encogiéndolo TODO en proporción sin quitar nada (lo que él dictó), quitando la activación entera (lo que apunta la literatura), o al revés —menos rodaje y MÁS activación—?**

| Opción | Qué dice | Procedencia |
|---|---|---|
| `proporcional` ← **el aplicado aquí** | todo encoge, nada desaparece | SUYA, y el defecto desde el 2026-08-19: TODO encoge en proporción —la parte intensa TAMBIÉN— y NINGUNA parte desaparece. «Tendría que tener de todo, pero menos estímulo a veces.» La activación se queda con menos repeticiones y más pausa, no borrada. |
| `quitar_activacion` | fuera la activación | LITERATURA: si la corta se pide por fatiga, lo que sobra es la activación. Lo que fatiga es la INTENSIDAD, no los minutos aeróbicos (Tomaras & MacIntosh 2011: 4 sprints contra 1 ⇒ par evocado 86,5% vs 94,6%, −6,7% de potencia pico), y con fatiga alta la potenciación post-activación baja. ⚠️ Contradice de frente al defecto de hoy, y esa contradicción NO la resuelve el código. |
| `mas_activacion` | menos rodaje y MÁS activación | SUYA TAMBIÉN, pero ANTERIOR: menos volumen y MÁS activación — si el día es corto, el tiempo se gasta en lo que prepara el principal y lo prescindible es el rodaje largo. NO está medido en su histórico (sus calentamientos no traen ni fase ni fatiga): es criterio suyo, y como tal se trata. |

### Qué cambió el 2026-08-19, y qué sigue abierto

| | |
|---|---|
| **Era** | `proporcional` = el CONSERVADOR: se quitaba del rodaje y la activación se dejaba INTACTA en metros. La verificación comprobaba justo eso (activación antes === activación después). |
| **Es** | `proporcional` = TODO encoge en proporción, la parte intensa TAMBIÉN, y NINGUNA parte desaparece. La verificación comprueba ahora otras dos cosas: (a) que ninguna de sus series se haya perdido y (b) que el reparto entre ellas se mantenga. |
| **Por qué** | Su corrección tras leer las doce variantes: «tendría que tener de todo, pero menos estímulo a veces, y que las cosas se mantengan: calentamiento, técnica, activación, volumen». Las variantes generadas quitaban BLOQUES ENTEROS (la corta de su escalera perdió la técnica de `4x100` y el volumen de `4x200`) y una llegó a INVENTAR una serie (`4x200Z1`) que él no había escrito. |
| **⚠️ Sigue abierto** | La contradicción con la literatura. Tomaras & MacIntosh 2011 apunta a QUITAR la activación con fatiga alta; él dice encogerlo TODO sin quitar nada. Las dos siguen en `posturas` y ninguna se zanja desde el código: una es evidencia sobre fatiga aguda y la otra es su criterio de entrenador. |

> **Lo que NO está en disputa:** NINGUNA de las tres variantes puede perder una parte de la pieza: si su calentamiento trae rodaje, técnica, activación y volumen, las tres los traen los cuatro, y lo que cambia es CUÁNTO hay de cada uno (su corrección del 2026-08-19). Y nada de lo que salga puede ser material que él no escribiera. Aparte de eso sigue en pie que la LARGA crece solo en rodaje suave y la activación no escala con el tamaño — lo mide Tomaras 2011 y lo ejecuta `topeDeActivacion` (15% del objetivo POR DEFECTO del peldaño, no del tamaño de la variante).
>
> El defecto es **el tuyo** y se dice. `quitar_activacion` sigue entera —permite borrar la activación, que es lo que dice la literatura— justamente para no zanjar por ti una contradicción que es tuya. Cambiar el defecto es una línea (`POLITICA_DE_RECORTE_POR_DEFECTO`).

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

_Calentamiento en escalera de 50, 100, 200 y 400, que pasa de Z1 a un cierre progresivo en Z3. Prepara para una serie principal en Z3._

**Mide 2400 m.** Banda del peldaño [1300, 2100] m, objetivo 1600 m (factor de nivel 1.00 sobre TODO el volumen).

Avisos de la LECTURA (deterministas, sobre su texto):

> ⚠ El agente mide 2400 m y la regex de respaldo 2950 m (550 m).

### Los tres destinos, y de dónde salen

| Variante | Papel | Destino | Ha salido | Partes vivas | Tramos literales | ¿Cumple? |
|---|---|---|---|---|---|---|
| Corto | excepción | 1200 m | 1200 m | 4/4 | 0/4 | ✔ |
| Medio | **referencia** | 1600 m | 1600 m | 4/4 | 1/4 | ✖ |
| Largo | excepción | 2400 m | 2400 m | 4/4 | 4/4 | ✔ |

> ⚠ Tu pieza de partida tiene 4 serie(s) y trae: rodaje, activacion. NO trae tecnica, y ninguna de las tres variantes la va a inventar: lo que no está en tu pieza no sale de la nada. Del «volumen» no se dice nada porque la lectura no lo distingue del rodaje (los dos son Z1-Z2): lo que sí se garantiza —y es más fuerte— es que ninguna de tus 4 serie(s) desaparece en ninguna variante.

### CORTO — excepción (se pide con motivo)

```
4x50/15" 1 Z1 - 1 25M25Z1 + 2x100/15". 75Z1-25DESC + 2x200/20" 50Z2-150Z1. saltando estimulo + 1x400/15" 100Z1 - 100 prog Z3
```

**Destino 1200 m → ha salido 1200 m** · tope de la parte intensa 240 m (el MISMO para las tres) · **0 de 4 tramos LITERALES**

_Variante corta a 1200 m: se reducen repeticiones y se abre la pausa en las cuatro series, manteniendo la escalera 50→100→200→400. La activación Z3 se conserva, pero con menos estímulo: 1x400/15"._

_Sin tocar: Se conservan las cuatro series, su orden, la escalera de longitud y todos los contenidos internos de cada tramo. Se mantiene literalmente «saltando estimulo» y no se añade material ni estilos._

**¿Se ha hecho lo que se pidió?** ✔ SÍ — ✔ Las 4 partes de tu pieza siguen ahí. ✔ El reparto se mantiene (nadie se mueve más de 10 pp): 16.7%→16.7% · 16.7%→16.7% · 33.3%→33.3% · 33.3%→33.3%. Tamaño: 2400 m → 1200 m, destino 1200 m (queda a 0 m). Activación: 800 m → 400 m. Ha encogido sin desaparecer, que es lo que él pidió: «menos estímulo a veces». Tope del peldaño: 240 m.

**¿Siguen ahí todas tus partes?** ✔ SÍ — 4 de 4 vivas · nada inventado

**¿Se mantiene el reparto entre ellas?** ✔ SÍ — tolerancia ±10 puntos de cuota

| Parte tuya | Qué es | Antes | Después | Cuota | ¿Sobrevive? |
|---|---|---|---|---|---|
| `8x50/10" 1 Z1 - 1 25M25Z1` | rodaje | 400 | 200 | 16.7% → 16.7% | ✔ (1) |
| `4x100/10". 75Z1-25DESC` | rodaje | 400 | 200 | 16.7% → 16.7% | ✔ (1) |
| `4x200/15" 50Z2-150Z1. saltando estimulo` | no consta | 800 | 400 | 33.3% → 33.3% | ✔ (1) |
| `2x400/10" 100Z1 - 100 prog Z3` | activacion | 800 | 400 | 33.3% → 33.3% | ✔ (1) |

**Diff por tramos** (medido comparando textos, no la etiqueta del modelo)

| | Antes | Después | m |
|---|---|---|---|
| ~ | `8x50/10" 1 Z1 - 1 25M25Z1` | `4x50/15" 1 Z1 - 1 25M25Z1` | 400 → 200 |
| ~ | `4x100/10". 75Z1-25DESC` | `2x100/15". 75Z1-25DESC` | 400 → 200 |
| ~ | `4x200/15" 50Z2-150Z1. saltando estimulo` | `2x200/20" 50Z2-150Z1. saltando estimulo` | 800 → 400 |
| ~ | `2x400/10" 100Z1 - 100 prog Z3` | `1x400/15" 100Z1 - 100 prog Z3` | 800 → 400 |

**La doctrina, ejecutada sobre la salida** (negrita = INNEGOCIABLE)

| | Comprobación | Veredicto |
|---|---|---|
| ✔ | **Activación según la zona del principal** | El principal va en Z3 (Z2+ pide activación) y la pieza trae 1: «1x400/15" 100Z1 - 100 prog Z3». |
| ✔ | **Como mucho 2 series de activación** | 1 de 2. |
| ✔ | La activación va la última | La activación cierra la pieza, como en 22 de sus 23 calentamientos medidos. |
| ✔ | **Piso de 400 m** | 1200 m ≥ 400 m (umbral-natacion-z4.md §5). |
| ✔ | El rodaje se queda en Z1-Z2 | Todo lo que no es activación va en zona de rodaje. |
| ✔ | Tamaño para este peldaño | 1200 m se sale por debajo de tu banda normal [1300, 2100] m, y es A PROPÓSITO: variante corto pedida a propósito: 1200 m frente a la banda [1300, 2100] m. No es un error de tamaño — es su propio tamaño corta medido sobre su histórico. |

> **Por qué este tamaño:** 1200 m (no consta el ritmo, así que no se dan los minutos: no se estiman.) 75% del objetivo del peldaño (1600 m). Menos volumen del habitual, y **TODO encoge —también la parte intensa— pero NINGUNA parte desaparece** (su corrección del 2026-08-19). Se encoge DENTRO de cada serie: bajando repeticiones y abriendo la pausa, que es su mecánica. Su mediana medida es 1600 m.
>
> **Para qué es:** EXCEPCIÓN, se pide con motivo. Cuando haga falta menos volumen del habitual — su ejemplo es la fatiga alta. El umbral exacto (qué fatiga, qué día apretado) NO está medido en su histórico: esa regla es suya. Elegirla se DECLARA, para que en pantalla se vea que ese día se salió de la referencia a propósito.

### MEDIO — **LA REFERENCIA**

```
8x50/10" 1 Z1 - 1 25M25Z1 + 2x100/15". 75Z1-25DESC + 3x200/20" 50Z2-150Z1. saltando estimulo + 1x400/15" 100Z1 - 100 prog Z3
```

**Destino 1600 m → ha salido 1600 m** · tope de la parte intensa 240 m (el MISMO para las tres) · **1 de 4 tramos LITERALES**

_La variante media queda en 1600 m: se quitan 800 m repartiendo la reducción entre las tres series posteriores y abriendo la pausa en cada una. Se mantiene la escalera 50→100→200→400 y la activación en Z3._

_Sin tocar: Se conserva literal la primera serie de soltar. Se mantienen los cuatro tramos, su orden, los contenidos Z1-Z2 y el cierre prog Z3._

**¿Se ha hecho lo que se pidió?** ✖ NO — ✔ Las 4 partes de tu pieza siguen ahí. ✔ El reparto se mantiene (nadie se mueve más de 10 pp): 25%→33.3% · 25%→16.7% · 50%→50%. Fuera del juicio de reparto a propósito: la MEDIA es la REFERENCIA del bloque y su activación no se mueve (decisión suya del 2026-08-19, que esta corrección no revisa: es contra ella contra la que se lee la fatiga de una semana a otra). Si el tamaño la obliga a moverse, su cuota cambia sola, así que se juzga el reparto de las demás entre ellas. Sigue obligada a estar. Tamaño: 2400 m → 1600 m, destino 1600 m (queda a 0 m). Activación: 800 m → 400 m. Ha cambiado. ⚠️ Esto NO es necesariamente un fallo del agente: choca tu regla de la MEDIA («la referencia no mueve su parte intensa», para poder leer la fatiga de una semana a otra) con tu corrección del 2026-08-19 («todo encoge, nada desaparece»). Si la pieza está lejos del destino, cumplir las dos a la vez es imposible. Cuál manda es decisión tuya. Tope del peldaño: 240 m.

**¿Siguen ahí todas tus partes?** ✔ SÍ — 4 de 4 vivas · nada inventado

**¿Se mantiene el reparto entre ellas?** ✔ SÍ — tolerancia ±10 puntos de cuota

| Parte tuya | Qué es | Antes | Después | Cuota | ¿Sobrevive? |
|---|---|---|---|---|---|
| `8x50/10" 1 Z1 - 1 25M25Z1` | rodaje | 400 | 400 | 25% → 33.3% | ✔ (1) |
| `4x100/10". 75Z1-25DESC` | rodaje | 400 | 200 | 25% → 16.7% | ✔ (1) |
| `4x200/15" 50Z2-150Z1. saltando estimulo` | no consta | 800 | 600 | 50% → 50% | ✔ (1) |
| `2x400/10" 100Z1 - 100 prog Z3` | activacion | 800 | 400 | fuera del reparto | ✔ (1) |

**Diff por tramos** (medido comparando textos, no la etiqueta del modelo)

| | Antes | Después | m |
|---|---|---|---|
| = | `8x50/10" 1 Z1 - 1 25M25Z1` | `8x50/10" 1 Z1 - 1 25M25Z1` | 400 → 400 |
| ~ | `4x100/10". 75Z1-25DESC` | `2x100/15". 75Z1-25DESC` | 400 → 200 |
| ~ | `4x200/15" 50Z2-150Z1. saltando estimulo` | `3x200/20" 50Z2-150Z1. saltando estimulo` | 800 → 600 |
| ~ | `2x400/10" 100Z1 - 100 prog Z3` | `1x400/15" 100Z1 - 100 prog Z3` | 800 → 400 |

**La doctrina, ejecutada sobre la salida** (negrita = INNEGOCIABLE)

| | Comprobación | Veredicto |
|---|---|---|
| ✔ | **Activación según la zona del principal** | El principal va en Z3 (Z2+ pide activación) y la pieza trae 1: «1x400/15" 100Z1 - 100 prog Z3». |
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

_No cambio ningún tramo: la pieza de partida ya suma 2400 m, que es exactamente el destino de la variante larga. La activación en Z3 se mantiene intacta y el trabajo por encima de Z2 no crece._

_Sin tocar: Conservo literalmente las cuatro series y el orden de escalera 50→100→200→400. También se mantienen el soltar inicial, los descansos, los estilos y el estímulo progresivo final._

**¿Se ha hecho lo que se pidió?** ✔ SÍ — ✔ Las 4 partes de tu pieza siguen ahí. ✔ El reparto se mantiene (nadie se mueve más de 10 pp): 25%→25% · 25%→25% · 50%→50%. Fuera del juicio de reparto a propósito: la activación de la variante LARGA no puede crecer (Tomaras 2011, y es decisión suya que esta corrección no revisa), así que su cuota BAJA por fuerza cuando el resto crece. Queda fuera del reparto, pero sigue obligada a estar: no crecer no es desaparecer. Tamaño: 2400 m → 2400 m, destino 2400 m (queda a 0 m). Activación: 800 m → 800 m. No ha crecido con el tamaño, que es la regla: los metros de más van todos suaves. Tope del peldaño: 240 m.

**¿Siguen ahí todas tus partes?** ✔ SÍ — 4 de 4 vivas · nada inventado

**¿Se mantiene el reparto entre ellas?** ✔ SÍ — tolerancia ±10 puntos de cuota

| Parte tuya | Qué es | Antes | Después | Cuota | ¿Sobrevive? |
|---|---|---|---|---|---|
| `8x50/10" 1 Z1 - 1 25M25Z1` | rodaje | 400 | 400 | 25% → 25% | ✔ (1) |
| `4x100/10". 75Z1-25DESC` | rodaje | 400 | 400 | 25% → 25% | ✔ (1) |
| `4x200/15" 50Z2-150Z1. saltando estimulo` | no consta | 800 | 800 | 50% → 50% | ✔ (1) |
| `2x400/10" 100Z1 - 100 prog Z3` | activacion | 800 | 800 | fuera del reparto | ✔ (1) |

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

> **Por qué este tamaño:** 2400 m (no consta el ritmo, así que no se dan los minutos: no se estiman.) 150% del objetivo del peldaño (1600 m). Más volumen del habitual: se crece REPITIENDO O ALARGANDO lo que él ya escribió —nunca con series nuevas (su corrección del 2026-08-19)—, y los m de más van TODOS SUAVES — el trabajo por encima de Z2 sigue topado en 240 m, igual que en la media: lo que fatiga es la intensidad, no el volumen aeróbico (Tomaras 2011). Su mediana medida es 1600 m.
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

_Calentamiento de 1600 m con bloque técnico con aletas y variedad de estilos, seguido de trabajo de respiración y ciclos de brazada progresivos. Deja preparado el ritmo antes de la serie principal en Z4._

**Mide 1600 m.** Banda del peldaño [1300, 2100] m, objetivo 1600 m (factor de nivel 1.00 sobre TODO el volumen).

Avisos de la LECTURA (deterministas, sobre su texto):

> ⚠ El agente mide 1600 m y la regex de respaldo 1400 m (200 m).

### Los tres destinos, y de dónde salen

| Variante | Papel | Destino | Ha salido | Partes vivas | Tramos literales | ¿Cumple? |
|---|---|---|---|---|---|---|
| Corto | excepción | 1200 m | 1200 m | 2/2 | 0/2 | ✔ |
| Medio | **referencia** | 1600 m | 1600 m | 2/2 | 2/2 | ✔ |
| Largo | excepción | 2400 m | 1600 m | 2/2 | 2/2 | ✖ |

> ⚠ Tu pieza de partida tiene 2 serie(s) y trae: tecnica, activacion. NO trae rodaje, y ninguna de las tres variantes la va a inventar: lo que no está en tu pieza no sale de la nada. Del «volumen» no se dice nada porque la lectura no lo distingue del rodaje (los dos son Z1-Z2): lo que sí se garantiza —y es más fuerte— es que ninguna de tus 2 serie(s) desaparece en ninguna variante.
> ⚠ ⚠️ De las 3 variantes construidas solo hay 2 TEXTO(s) distinto(s): el agente ha devuelto la misma pieza para más de un tamaño.

### CORTO — excepción (se pide con motivo)

```
6x100/15" AL M/ESP/BR pies ondulatorios/CR + 1x300/15" resp C3-C5 300 10CLPROG -10CLZ1
```

**Destino 1200 m → ha salido 1200 m** · tope de la parte intensa 240 m (el MISMO para las tres) · **0 de 2 tramos LITERALES**

_Variante corta de 1200 m: reduzco ambos tramos de 800 a 600 m y abro la pausa a /15" en los dos. Se mantiene la activación porque el principal es Z4, pero con menos volumen y un progresivo más contenido._

_Sin tocar: Se conservan el orden, los dos papeles y la presencia de técnica y activación. Mantengo AL, la variedad M/ESP/BR/CR, pies ondulatorios, resp C3-C5 y el trabajo de CL._

**¿Se ha hecho lo que se pidió?** ✔ SÍ — ✔ Las 2 partes de tu pieza siguen ahí. ✔ El reparto se mantiene (nadie se mueve más de 10 pp): 50%→50% · 50%→50%. Tamaño: 1600 m → 1200 m, destino 1200 m (queda a 0 m). Activación: 800 m → 600 m. Ha encogido sin desaparecer, que es lo que él pidió: «menos estímulo a veces». Tope del peldaño: 240 m.

**¿Siguen ahí todas tus partes?** ✔ SÍ — 2 de 2 vivas · nada inventado

**¿Se mantiene el reparto entre ellas?** ✔ SÍ — tolerancia ±10 puntos de cuota

| Parte tuya | Qué es | Antes | Después | Cuota | ¿Sobrevive? |
|---|---|---|---|---|---|
| `8x100/10" AL M/ESP/BR pies ondulatorios/CR` | tecnica | 800 | 600 | 50% → 50% | ✔ (1) |
| `2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1` | activacion | 800 | 600 | 50% → 50% | ✔ (1) |

**Diff por tramos** (medido comparando textos, no la etiqueta del modelo)

| | Antes | Después | m |
|---|---|---|---|
| ~ | `8x100/10" AL M/ESP/BR pies ondulatorios/CR` | `6x100/15" AL M/ESP/BR pies ondulatorios/CR` | 800 → 600 |
| ~ | `2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1` | `1x300/15" resp C3-C5 300 10CLPROG -10CLZ1` | 800 → 600 |

**La doctrina, ejecutada sobre la salida** (negrita = INNEGOCIABLE)

| | Comprobación | Veredicto |
|---|---|---|
| ✔ | **Activación según la zona del principal** | El principal va en Z4 (Z2+ pide activación) y la pieza trae 1: «1x300/15" resp C3-C5 300 10CLPROG -10CLZ1». |
| ✔ | **Como mucho 2 series de activación** | 1 de 2. |
| ✔ | La activación va la última | La activación cierra la pieza, como en 22 de sus 23 calentamientos medidos. |
| ✔ | **Piso de 400 m** | 1200 m ≥ 400 m (umbral-natacion-z4.md §5). |
| ✔ | El rodaje se queda en Z1-Z2 | Todo lo que no es activación va en zona de rodaje. |
| ✔ | Tamaño para este peldaño | 1200 m se sale por debajo de tu banda normal [1300, 2100] m, y es A PROPÓSITO: variante corto pedida a propósito: 1200 m frente a la banda [1300, 2100] m. No es un error de tamaño — es su propio tamaño corta medido sobre su histórico. |

> **Por qué este tamaño:** 1200 m (no consta el ritmo, así que no se dan los minutos: no se estiman.) 75% del objetivo del peldaño (1600 m). Menos volumen del habitual, y **TODO encoge —también la parte intensa— pero NINGUNA parte desaparece** (su corrección del 2026-08-19). Se encoge DENTRO de cada serie: bajando repeticiones y abriendo la pausa, que es su mecánica. Su mediana medida es 1600 m.
>
> **Para qué es:** EXCEPCIÓN, se pide con motivo. Cuando haga falta menos volumen del habitual — su ejemplo es la fatiga alta. El umbral exacto (qué fatiga, qué día apretado) NO está medido en su histórico: esa regla es suya. Elegirla se DECLARA, para que en pantalla se vea que ese día se salió de la referencia a propósito.

### MEDIO — **LA REFERENCIA**

```
8x100/10" AL M/ESP/BR pies ondulatorios/CR + 2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1
```

**Destino 1600 m → ha salido 1600 m** · tope de la parte intensa 240 m (el MISMO para las tres) · **2 de 2 tramos LITERALES**

_La variante media ya coincide con el destino de 1600 m, así que se mantiene íntegra y estable como referencia. Al preparar una serie principal en Z4, conserva su activación original._

_Sin tocar: He conservado literalmente los dos tramos, su orden, el material AL, la variedad de estilos y los focos de pies ondulatorios, respiración y ciclos._

**¿Se ha hecho lo que se pidió?** ✔ SÍ — ✔ Las 2 partes de tu pieza siguen ahí. ✔ El reparto se mantiene (nadie se mueve más de 10 pp): 100%→100%. Fuera del juicio de reparto a propósito: la MEDIA es la REFERENCIA del bloque y su activación no se mueve (decisión suya del 2026-08-19, que esta corrección no revisa: es contra ella contra la que se lee la fatiga de una semana a otra). Si el tamaño la obliga a moverse, su cuota cambia sola, así que se juzga el reparto de las demás entre ellas. Sigue obligada a estar. Tamaño: 1600 m → 1600 m, destino 1600 m (queda a 0 m). Activación: 800 m → 800 m. Intacta, como corresponde a la referencia. Tope del peldaño: 240 m.

**¿Siguen ahí todas tus partes?** ✔ SÍ — 2 de 2 vivas · nada inventado

**¿Se mantiene el reparto entre ellas?** ✔ SÍ — tolerancia ±10 puntos de cuota

| Parte tuya | Qué es | Antes | Después | Cuota | ¿Sobrevive? |
|---|---|---|---|---|---|
| `8x100/10" AL M/ESP/BR pies ondulatorios/CR` | tecnica | 800 | 800 | 100% → 100% | ✔ (1) |
| `2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1` | activacion | 800 | 800 | fuera del reparto | ✔ (1) |

**Diff por tramos** (medido comparando textos, no la etiqueta del modelo)

| | Antes | Después | m |
|---|---|---|---|
| = | `8x100/10" AL M/ESP/BR pies ondulatorios/CR` | `8x100/10" AL M/ESP/BR pies ondulatorios/CR` | 800 → 800 |
| = | `2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1` | `2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1` | 800 → 800 |

**La doctrina, ejecutada sobre la salida** (negrita = INNEGOCIABLE)

| | Comprobación | Veredicto |
|---|---|---|
| ✔ | **Activación según la zona del principal** | El principal va en Z4 (Z2+ pide activación) y la pieza trae 1: «2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1». |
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
8x100/10" AL M/ESP/BR pies ondulatorios/CR + 2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1
```

**Destino 2400 m → ha salido 1600 m** · tope de la parte intensa 240 m (el MISMO para las tres) · **2 de 2 tramos LITERALES**

_No puedo sumar los 800 m sin romper las condiciones: solo hay técnica y activación; la primera serie debe conservarse y la activación no puede crecer. No hay rodaje suave existente del que crecer, ni se permiten series nuevas._

_Sin tocar: Se conservan literalmente las dos series, en su orden, con sus 1600 m originales. Se mantiene la activación para Z4, sin aumentar su estímulo._

**¿Se ha hecho lo que se pidió?** ✖ NO — ✔ Las 2 partes de tu pieza siguen ahí. ✔ El reparto se mantiene (nadie se mueve más de 10 pp): 100%→100%. Fuera del juicio de reparto a propósito: la activación de la variante LARGA no puede crecer (Tomaras 2011, y es decisión suya que esta corrección no revisa), así que su cuota BAJA por fuerza cuando el resto crece. Queda fuera del reparto, pero sigue obligada a estar: no crecer no es desaparecer. Tamaño: NO se ha acercado al destino 2400 m — de 1600 m (a 800 m) a 1600 m (a 800 m). Activación: 800 m → 800 m. No ha crecido con el tamaño, que es la regla: los metros de más van todos suaves. Tope del peldaño: 240 m.

**¿Siguen ahí todas tus partes?** ✔ SÍ — 2 de 2 vivas · nada inventado

**¿Se mantiene el reparto entre ellas?** ✔ SÍ — tolerancia ±10 puntos de cuota

| Parte tuya | Qué es | Antes | Después | Cuota | ¿Sobrevive? |
|---|---|---|---|---|---|
| `8x100/10" AL M/ESP/BR pies ondulatorios/CR` | tecnica | 800 | 800 | 100% → 100% | ✔ (1) |
| `2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1` | activacion | 800 | 800 | fuera del reparto | ✔ (1) |

**Diff por tramos** (medido comparando textos, no la etiqueta del modelo)

| | Antes | Después | m |
|---|---|---|---|
| = | `8x100/10" AL M/ESP/BR pies ondulatorios/CR` | `8x100/10" AL M/ESP/BR pies ondulatorios/CR` | 800 → 800 |
| = | `2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1` | `2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1` | 800 → 800 |

**La doctrina, ejecutada sobre la salida** (negrita = INNEGOCIABLE)

| | Comprobación | Veredicto |
|---|---|---|
| ✔ | **Activación según la zona del principal** | El principal va en Z4 (Z2+ pide activación) y la pieza trae 1: «2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1». |
| ✔ | **Como mucho 2 series de activación** | 1 de 2. |
| ✔ | La activación va la última | La activación cierra la pieza, como en 22 de sus 23 calentamientos medidos. |
| ✔ | **Piso de 400 m** | 1600 m ≥ 400 m (umbral-natacion-z4.md §5). |
| ✔ | El rodaje se queda en Z1-Z2 | Todo lo que no es activación va en zona de rodaje. |
| ✔ | Tamaño para este peldaño | 1600 m dentro de la banda [1300, 2100] m (objetivo 2400 m). |

> **Por qué este tamaño:** 2400 m (no consta el ritmo, así que no se dan los minutos: no se estiman.) 150% del objetivo del peldaño (1600 m). Más volumen del habitual: se crece REPITIENDO O ALARGANDO lo que él ya escribió —nunca con series nuevas (su corrección del 2026-08-19)—, y los m de más van TODOS SUAVES — el trabajo por encima de Z2 sigue topado en 240 m, igual que en la media: lo que fatiga es la intensidad, no el volumen aeróbico (Tomaras 2011). Su mediana medida es 1600 m.
>
> **Para qué es:** EXCEPCIÓN, se pide con motivo. Cuando el calentamiento tenga que sumar volumen además de preparar. Su ejemplo fue la FASE DE VOLUMEN («imagínate que estamos en fase de volumen… incluso más de 2.100»), y encaja con su argumento del 2026-08-16: al entrenar, el calentamiento ES volumen útil. Los metros de más van suaves: el trabajo por encima de Z2 no crece con el tamaño.

## CARRERA · SU CALENTAMIENTO MÁS REPETIDO — `20'Z1` (19 veces en la temporada 25-26)

Pieza `cea42daf-b27e-4a82-a784-9f05be7f66f5` · 19 usos · 1 series · carrera · principal Z4 · nivel NULL (no consta ⇒ factor 1)

> Pieza `Preparación carrera · 20'Z1`, 19 usos, con la nota «Literal del entrenador, sin normalizar». La coordenada (Z4, 20' de principal) sale del bloque real #23 de su catálogo. ⚠️ La ASOCIACIÓN entre ese bloque y esta pieza la hace este script: en la BD los 226 bloques de carrera apuntan TODOS a la misma pieza semilla (`rampa progresiva 15'`), que no la escribió él.
>
> El texto de cada una de las 1 serie(s) es suyo, VERBATIM. La FRONTERA entre series la puso la importación del histórico, no él: si una cabeza de set quedó separada de su contenido, el corte viene de ahí.

### Su calentamiento, tal cual

```
20'Z1
```

_Calentamiento continuo de 20 minutos en Z1 para abrir la carrera antes de una serie principal en Z4._

**Mide 1200 s (20').** Banda del peldaño [600, 900] s, objetivo 750 s (factor de nivel 1.00 sobre TODO el volumen).

### Los tres destinos, y de dónde salen

| Variante | Papel | Destino | Ha salido | Partes vivas | Tramos literales | ¿Cumple? |
|---|---|---|---|---|---|---|
| Corto | excepción | 563 s (9') | 563 s (9') | 1/1 | 0/1 | ✔ |
| Medio | **referencia** | 750 s (13') | 750 s (13') | 1/1 | 0/1 | ✔ |
| Largo | excepción | 862 s (14') | 862 s (14') | 1/1 | 0/1 | ✔ |

> ⚠ ⚠️ El objetivo de este peldaño (750 s) cae FUERA de todo lo que él escribe en carrera: sus tres tamaños medidos son 900 / 1200 / 1380 s sobre n=54. Las tres variantes salen de esa banda, no de su práctica. Qué cede —la banda o la medida— es decisión suya.
> ⚠ Tu pieza de partida tiene 1 serie(s) y trae: rodaje. NO trae activacion, y ninguna de las tres variantes la va a inventar: lo que no está en tu pieza no sale de la nada. Del «volumen» no se dice nada porque la lectura no lo distingue del rodaje (los dos son Z1-Z2): lo que sí se garantiza —y es más fuerte— es que ninguna de tus 1 serie(s) desaparece en ninguna variante.
> ⚠ Tu pieza de partida mide 1200 s y las tres variantes de este peldaño van de 563 a 862 s: la pieza cae POR ENCIMA de todas. Lo que salga no será un retoque, será una pieza bastante distinta de la tuya. Si eso no es lo que quieres, lo que hay que mover es el ancla (la banda o el nivel), no la variante.

### CORTO — excepción (se pide con motivo) · ✖ RECHAZADA por doctrina dura

> ✖ **Incumple 1 regla(s) INNEGOCIABLE(s): Aproximación según la zona del principal. Ya venía rota de la pieza original (no la ha roto el agente): Aproximación según la zona del principal.**

```
9'23"Z1
```

**Destino 563 s (9') → ha salido 563 s (9')** · ≈9' · tope de la parte intensa 113 s (2') (el MISMO para las tres) · **0 de 1 tramos LITERALES**

_He construido la variante corta reduciendo de forma continua la entrada en Z1 de 1200 s a 563 s, sin añadir estímulo ni series nuevas. La pieza queda deliberadamente por debajo de la banda estándar, conforme al destino específico de esta variante._

_Sin tocar: Se conserva la única estructura de la pieza: una entrada continua y suave en Z1. No he añadido aproximación, ya que el calentamiento de partida no la traía._

**¿Se ha hecho lo que se pidió?** ✔ SÍ — ✔ Las 1 partes de tu pieza siguen ahí. ✔ El reparto se mantiene (nadie se mueve más de 10 pp): 100%→100%. Tamaño: 1200 s (20') → 563 s (9'), destino 563 s (9'); queda a 0 s. Aproximación: 0 s → 0 s. La pieza no traía aproximación, y la corta tampoco tiene que inventarla. Tope del peldaño: 113 s.

**¿Siguen ahí todas tus partes?** ✔ SÍ — 1 de 1 vivas · nada inventado

**¿Se mantiene el reparto entre ellas?** ✔ SÍ — tolerancia ±10 puntos de cuota

| Parte tuya | Qué es | Antes | Después | Cuota | ¿Sobrevive? |
|---|---|---|---|---|---|
| `20'Z1` | rodaje | 1200 | 563 | 100% → 100% | ✔ (1) |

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

> **Por qué este tamaño:** 563 s ≈9'. 75% del objetivo del peldaño (750 s). Menos volumen del habitual, y **TODO encoge —también la parte intensa— pero NINGUNA parte desaparece** (su corrección del 2026-08-19). Se encoge DENTRO de cada serie: bajando repeticiones y abriendo la pausa, que es su mecánica. Su mediana medida es 1200 s.
>
> **Para qué es:** EXCEPCIÓN, se pide con motivo. Cuando haga falta menos volumen del habitual — su ejemplo es la fatiga alta. El umbral exacto (qué fatiga, qué día apretado) NO está medido en su histórico: esa regla es suya. Elegirla se DECLARA, para que en pantalla se vea que ese día se salió de la referencia a propósito.

> ⚠ Aproximación según la zona del principal: El principal va en Z4 (Z2+ pide aproximación) y la pieza NO trae ninguna serie que suba de Z2. Se entraría en frío al esfuerzo.
> ⚠ Entrada + aproximación, 1,5 tramos de media: 1 tramo(s) (entrada): sus calentamientos de bici y carrera son 1,5 tramos de media — entrada y, si toca, aproximación.

### MEDIO — **LA REFERENCIA** · ✖ RECHAZADA por doctrina dura

> ✖ **Incumple 1 regla(s) INNEGOCIABLE(s): Aproximación según la zona del principal. Ya venía rota de la pieza original (no la ha roto el agente): Aproximación según la zona del principal.**

```
12'30"Z1
```

**Destino 750 s (13') → ha salido 750 s (13')** · ≈13' · tope de la parte intensa 113 s (2') (el MISMO para las tres) · **0 de 1 tramos LITERALES**

_He construido la variante media reduciendo el calentamiento de 1200 s a los 750 s objetivo. Se acorta únicamente la entrada continua en Z1, ya que es el único tramo existente y no se pueden añadir series ni aproximación nuevas._

_Sin tocar: Se conserva el único tramo como entrada en Z1 y se mantiene la estructura continua original. No se añade aproximación, porque la pieza de partida no la trae._

**¿Se ha hecho lo que se pidió?** ✔ SÍ — ✔ Las 1 partes de tu pieza siguen ahí. ✔ El reparto se mantiene (nadie se mueve más de 10 pp): 100%→100%. Tamaño: 1200 s (20') → 750 s (13'), destino 750 s (13'); queda a 0 s. Aproximación: 0 s → 0 s. Intacta, como corresponde a la referencia. Tope del peldaño: 113 s.

**¿Siguen ahí todas tus partes?** ✔ SÍ — 1 de 1 vivas · nada inventado

**¿Se mantiene el reparto entre ellas?** ✔ SÍ — tolerancia ±10 puntos de cuota

| Parte tuya | Qué es | Antes | Después | Cuota | ¿Sobrevive? |
|---|---|---|---|---|---|
| `20'Z1` | rodaje | 1200 | 750 | 100% → 100% | ✔ (1) |

**Diff por tramos** (medido comparando textos, no la etiqueta del modelo)

| | Antes | Después | s |
|---|---|---|---|
| ~ | `20'Z1` | `12'30"Z1` | 1200 → 750 |

**La doctrina, ejecutada sobre la salida** (negrita = INNEGOCIABLE)

| | Comprobación | Veredicto |
|---|---|---|
| ⚠ | **Aproximación según la zona del principal** | El principal va en Z4 (Z2+ pide aproximación) y la pieza NO trae ninguna serie que suba de Z2. Se entraría en frío al esfuerzo. |
| ✔ | **Como mucho 2 series de aproximación** | 0 de 2. |
| – | La aproximación va la última | La pieza no trae aproximación: no hay orden que juzgar. |
| ✔ | **Sin técnica** | Ninguna serie de técnica, como en sus 147 sesiones de bici y 228 de carrera (0 y 1 con técnica, medido). |
| ⚠ | Entrada + aproximación, 1,5 tramos de media | 1 tramo(s) (entrada): sus calentamientos de bici y carrera son 1,5 tramos de media — entrada y, si toca, aproximación. |
| ✔ | El rodaje se queda en Z1-Z2 | Todo lo que no es aproximación va en zona de rodaje. |
| ✔ | Tamaño para este peldaño | 750 s dentro de la banda [600, 900] s (objetivo 750 s). |

> **Por qué este tamaño:** 750 s ≈13'. 100% del objetivo del peldaño (750 s). Es el tamaño por defecto: el que sale de su banda y su nivel sin tocar nada. Su mediana medida es 1200 s.
>
> **Para qué es:** LA REFERENCIA del bloque, y la que el atleta hace casi siempre (decisión suya: «que la media sea la de referencia»). Es su tamaño más repetido en el histórico, y tiene que ser ESTABLE en el tiempo: es contra ella contra la que se comparan sus pulsos de calentamiento para leer la fatiga. No se rota semana a semana.

> ⚠ Aproximación según la zona del principal: El principal va en Z4 (Z2+ pide aproximación) y la pieza NO trae ninguna serie que suba de Z2. Se entraría en frío al esfuerzo.
> ⚠ Entrada + aproximación, 1,5 tramos de media: 1 tramo(s) (entrada): sus calentamientos de bici y carrera son 1,5 tramos de media — entrada y, si toca, aproximación.

### LARGO — excepción (se pide con motivo) · ✖ RECHAZADA por doctrina dura

> ✖ **Incumple 1 regla(s) INNEGOCIABLE(s): Aproximación según la zona del principal. Ya venía rota de la pieza original (no la ha roto el agente): Aproximación según la zona del principal.**

```
14'22"Z1
```

**Destino 862 s (14') → ha salido 862 s (14')** · ≈14' · tope de la parte intensa 113 s (2') (el MISMO para las tres) · **0 de 1 tramos LITERALES**

_He reducido la entrada continua de Z1 de 20' a 14'22" para alcanzar exactamente el destino de 862 s, quitando 338 s sin alterar la intensidad ni añadir estímulo. La pieza original no trae aproximación y no se ha añadido._

_Sin tocar: Se conserva la única estructura de la pieza: una entrada continua en Z1. No se han añadido series, aproximación ni trabajo por encima de Z2._

**¿Se ha hecho lo que se pidió?** ✔ SÍ — ✔ Las 1 partes de tu pieza siguen ahí. ✔ El reparto se mantiene (nadie se mueve más de 10 pp): 100%→100%. Tamaño: 1200 s (20') → 862 s (14'), destino 862 s (14'); queda a 0 s. Aproximación: 0 s → 0 s. No ha crecido con el tamaño, que es la regla: los minutos de más van todos suaves. Tope del peldaño: 113 s.

**¿Siguen ahí todas tus partes?** ✔ SÍ — 1 de 1 vivas · nada inventado

**¿Se mantiene el reparto entre ellas?** ✔ SÍ — tolerancia ±10 puntos de cuota

| Parte tuya | Qué es | Antes | Después | Cuota | ¿Sobrevive? |
|---|---|---|---|---|---|
| `20'Z1` | rodaje | 1200 | 862 | 100% → 100% | ✔ (1) |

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

> **Por qué este tamaño:** 862 s ≈14'. 115% del objetivo del peldaño (750 s). Más volumen del habitual: se crece REPITIENDO O ALARGANDO lo que él ya escribió —nunca con series nuevas (su corrección del 2026-08-19)—, y los s de más van TODOS SUAVES — el trabajo por encima de Z2 sigue topado en 113 s, igual que en la media: lo que fatiga es la intensidad, no el volumen aeróbico (Tomaras 2011). Su mediana medida es 1200 s.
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

_Calentamiento de carrera con 20' continuos en Z1 y 6 repeticiones progresivas de 40". Prepara para una serie principal en Z4._

**Mide 1440 s (24').** Banda del peldaño [600, 900] s, objetivo 750 s (factor de nivel 1.00 sobre TODO el volumen).

### Los tres destinos, y de dónde salen

| Variante | Papel | Destino | Ha salido | Partes vivas | Tramos literales | ¿Cumple? |
|---|---|---|---|---|---|---|
| Corto | excepción | 563 s (9') | 563 s (9') | 2/2 | 0/2 | ✔ |
| Medio | **referencia** | 750 s (13') | 750 s (13') | 2/2 | 0/2 | ✖ |
| Largo | excepción | 862 s (14') | 862 s (14') | 2/2 | 1/2 | ✔ |

> ⚠ ⚠️ El objetivo de este peldaño (750 s) cae FUERA de todo lo que él escribe en carrera: sus tres tamaños medidos son 900 / 1200 / 1380 s sobre n=54. Las tres variantes salen de esa banda, no de su práctica. Qué cede —la banda o la medida— es decisión suya.
> ⚠ Tu pieza de partida tiene 2 serie(s) y trae: rodaje, activacion. Del «volumen» no se dice nada porque la lectura no lo distingue del rodaje (los dos son Z1-Z2): lo que sí se garantiza —y es más fuerte— es que ninguna de tus 2 serie(s) desaparece en ninguna variante.
> ⚠ Tu pieza de partida mide 1440 s y las tres variantes de este peldaño van de 563 a 862 s: la pieza cae POR ENCIMA de todas. Lo que salga no será un retoque, será una pieza bastante distinta de la tuya. Si eso no es lo que quieres, lo que hay que mover es el ancla (la banda o el nivel), no la variante.

### CORTO — excepción (se pide con motivo)

```
7'50"Z1 + 2x40" progresivos r=13"
```

**Destino 563 s (9') → ha salido 563 s (9')** · ≈9' · tope de la parte intensa 113 s (2') (el MISMO para las tres) · **0 de 2 tramos LITERALES**

_He construido la variante corta hasta 563 s, reduciendo proporcionalmente la entrada y la aproximación. La aproximación conserva los progresivos, con menos repeticiones y una pausa explícita entre ellas._

_Sin tocar: Se mantienen los dos tramos originales, en el mismo orden y con sus mismos papeles: entrada suave y aproximación progresiva. No he añadido técnica ni material nuevo._

**¿Se ha hecho lo que se pidió?** ✔ SÍ — ✔ Las 2 partes de tu pieza siguen ahí. ✔ El reparto se mantiene (nadie se mueve más de 10 pp): 83.3%→83.5% · 16.7%→16.5%. Tamaño: 1440 s (24') → 563 s (9'), destino 563 s (9'); queda a 0 s. Aproximación: 240 s → 93 s. Ha encogido sin desaparecer, que es lo que él pidió: «menos estímulo a veces». Tope del peldaño: 113 s.

**¿Siguen ahí todas tus partes?** ✔ SÍ — 2 de 2 vivas · nada inventado

**¿Se mantiene el reparto entre ellas?** ✔ SÍ — tolerancia ±10 puntos de cuota

| Parte tuya | Qué es | Antes | Después | Cuota | ¿Sobrevive? |
|---|---|---|---|---|---|
| `20'Z1` | rodaje | 1200 | 470 | 83.3% → 83.5% | ✔ (1) |
| `6x40" progresivos` | activacion | 240 | 93 | 16.7% → 16.5% | ✔ (1) |

**Diff por tramos** (medido comparando textos, no la etiqueta del modelo)

| | Antes | Después | s |
|---|---|---|---|
| ~ | `20'Z1` | `7'50"Z1` | 1200 → 470 |
| ~ | `6x40" progresivos` | `2x40" progresivos r=13"` | 240 → 93 |

**La doctrina, ejecutada sobre la salida** (negrita = INNEGOCIABLE)

| | Comprobación | Veredicto |
|---|---|---|
| ✔ | **Aproximación según la zona del principal** | El principal va en Z4 (Z2+ pide aproximación) y la pieza trae 1: «2x40" progresivos r=13"». |
| ✔ | **Como mucho 2 series de aproximación** | 1 de 2. |
| ✔ | La aproximación va la última | La aproximación cierra la pieza, como en 22 de sus 23 calentamientos medidos. |
| ✔ | **Sin técnica** | Ninguna serie de técnica, como en sus 147 sesiones de bici y 228 de carrera (0 y 1 con técnica, medido). |
| ✔ | Entrada + aproximación, 1,5 tramos de media | 2 tramo(s): entrada + aproximación. |
| ✔ | El rodaje se queda en Z1-Z2 | Todo lo que no es aproximación va en zona de rodaje. |
| ✔ | Tamaño para este peldaño | 563 s se sale por debajo de tu banda normal [600, 900] s, y es A PROPÓSITO: variante corto pedida a propósito: 563 s frente a la banda [600, 900] s. No es un error de tamaño — es su propio tamaño corta medido sobre su histórico. |

> **Por qué este tamaño:** 563 s ≈9'. 75% del objetivo del peldaño (750 s). Menos volumen del habitual, y **TODO encoge —también la parte intensa— pero NINGUNA parte desaparece** (su corrección del 2026-08-19). Se encoge DENTRO de cada serie: bajando repeticiones y abriendo la pausa, que es su mecánica. Su mediana medida es 1200 s.
>
> **Para qué es:** EXCEPCIÓN, se pide con motivo. Cuando haga falta menos volumen del habitual — su ejemplo es la fatiga alta. El umbral exacto (qué fatiga, qué día apretado) NO está medido en su histórico: esa regla es suya. Elegirla se DECLARA, para que en pantalla se vea que ese día se salió de la referencia a propósito.

### MEDIO — **LA REFERENCIA**

```
11'Z1 + 3x30" progresivos
```

**Destino 750 s (13') → ha salido 750 s (13')** · ≈13' · tope de la parte intensa 113 s (2') (el MISMO para las tres) · **0 de 2 tramos LITERALES**

_He reducido el volumen total de 1440 s a 750 s, repartiendo el recorte entre la entrada y las progresiones. Se mantienen las dos partes originales y las progresiones quedan en 90 s, dentro del tope de trabajo por encima de Z2._

_Sin tocar: He conservado el orden, la entrada suave en Z1 y el carácter progresivo de la aproximación. No he añadido series, técnica ni estímulos nuevos._

**¿Se ha hecho lo que se pidió?** ✖ NO — ✔ Las 2 partes de tu pieza siguen ahí. ✔ El reparto se mantiene (nadie se mueve más de 10 pp): 100%→100%. Fuera del juicio de reparto a propósito: la MEDIA es la REFERENCIA del bloque y su aproximación no se mueve (decisión suya del 2026-08-19, que esta corrección no revisa: es contra ella contra la que se lee la fatiga de una semana a otra). Si el tamaño la obliga a moverse, su cuota cambia sola, así que se juzga el reparto de las demás entre ellas. Sigue obligada a estar. Tamaño: 1440 s (24') → 750 s (13'), destino 750 s (13'); queda a 0 s. Aproximación: 240 s → 90 s. Ha cambiado. ⚠️ Esto NO es necesariamente un fallo del agente: choca tu regla de la MEDIA («la referencia no mueve su parte intensa», para poder leer la fatiga de una semana a otra) con tu corrección del 2026-08-19 («todo encoge, nada desaparece»). Si la pieza está lejos del destino, cumplir las dos a la vez es imposible. Cuál manda es decisión tuya. Tope del peldaño: 113 s.

**¿Siguen ahí todas tus partes?** ✔ SÍ — 2 de 2 vivas · nada inventado

**¿Se mantiene el reparto entre ellas?** ✔ SÍ — tolerancia ±10 puntos de cuota

| Parte tuya | Qué es | Antes | Después | Cuota | ¿Sobrevive? |
|---|---|---|---|---|---|
| `20'Z1` | rodaje | 1200 | 660 | 100% → 100% | ✔ (1) |
| `6x40" progresivos` | activacion | 240 | 90 | fuera del reparto | ✔ (1) |

**Diff por tramos** (medido comparando textos, no la etiqueta del modelo)

| | Antes | Después | s |
|---|---|---|---|
| ~ | `20'Z1` | `11'Z1` | 1200 → 660 |
| ~ | `6x40" progresivos` | `3x30" progresivos` | 240 → 90 |

**La doctrina, ejecutada sobre la salida** (negrita = INNEGOCIABLE)

| | Comprobación | Veredicto |
|---|---|---|
| ✔ | **Aproximación según la zona del principal** | El principal va en Z4 (Z2+ pide aproximación) y la pieza trae 1: «3x30" progresivos». |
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

_He reducido únicamente la entrada suave de 20'Z1 a 10'22"Z1 para llevar la pieza de 1440 s a los 862 s de destino. La aproximación progresiva se mantiene intacta, sin añadir estímulo ni series nuevas._

_Sin tocar: Se conserva literalmente la aproximación «6x40" progresivos», con sus seis repeticiones y su carácter progresivo. Se mantienen los dos tramos originales y su orden._

**¿Se ha hecho lo que se pidió?** ✔ SÍ — ✔ Las 2 partes de tu pieza siguen ahí. ✔ El reparto se mantiene (nadie se mueve más de 10 pp): 100%→100%. Fuera del juicio de reparto a propósito: la aproximación de la variante LARGA no puede crecer (Tomaras 2011, y es decisión suya que esta corrección no revisa), así que su cuota BAJA por fuerza cuando el resto crece. Queda fuera del reparto, pero sigue obligada a estar: no crecer no es desaparecer. Tamaño: 1440 s (24') → 862 s (14'), destino 862 s (14'); queda a 0 s. Aproximación: 240 s → 240 s. No ha crecido con el tamaño, que es la regla: los minutos de más van todos suaves. Tope del peldaño: 113 s.

**¿Siguen ahí todas tus partes?** ✔ SÍ — 2 de 2 vivas · nada inventado

**¿Se mantiene el reparto entre ellas?** ✔ SÍ — tolerancia ±10 puntos de cuota

| Parte tuya | Qué es | Antes | Después | Cuota | ¿Sobrevive? |
|---|---|---|---|---|---|
| `20'Z1` | rodaje | 1200 | 622 | 100% → 100% | ✔ (1) |
| `6x40" progresivos` | activacion | 240 | 240 | fuera del reparto | ✔ (1) |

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

> **Por qué este tamaño:** 862 s ≈14'. 115% del objetivo del peldaño (750 s). Más volumen del habitual: se crece REPITIENDO O ALARGANDO lo que él ya escribió —nunca con series nuevas (su corrección del 2026-08-19)—, y los s de más van TODOS SUAVES — el trabajo por encima de Z2 sigue topado en 113 s, igual que en la media: lo que fatiga es la intensidad, no el volumen aeróbico (Tomaras 2011). Su mediana medida es 1200 s.
>
> **Para qué es:** EXCEPCIÓN, se pide con motivo. Cuando el calentamiento tenga que sumar volumen además de preparar. Su ejemplo fue la FASE DE VOLUMEN («imagínate que estamos en fase de volumen… incluso más de 2.100»), y encaja con su argumento del 2026-08-16: al entrenar, el calentamiento ES volumen útil. Los metros de más van suaves: el trabajo por encima de Z2 no crece con el tamaño.

