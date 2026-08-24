# El AGENTE de calentamientos — leído y modificado en vivo, sobre tus piezas

Modelo **gpt-5.6-terra** · `run_id=cal-agente-57427` · 7 llamadas · **$0.1284**

> *"El calentamiento no puede tener el mismo parser que el resto, sobre todo la natación: tiene que hacerlo un agente tipo swim-pro que entienda todo en su conjunto y después lo modifique."* — tú, 2026-08-16

> **Modo propuesta: CERO escrituras en el catálogo.** Nada de esto está guardado; lo único escrito en BD es el registro de coste en `ai_usage`.

**3 lecturas · 4 modificaciones** · 0 rechazadas por doctrina dura · 0 con la instrucción NO cumplida

## Qué se comprueba, y sobre la SALIDA del modelo

**Al ENTENDER** (nada de esto se le pregunta al modelo: se mide sobre tu texto)

| Comprobación | Qué caza |
|---|---|
| Tramos VERBATIM | que el agente no te «mejore» la prescripción al leerla |
| Cobertura | texto tuyo que la lectura se deja fuera |
| Suma de tramos vs total | que no se contradiga a sí mismo |
| Material y estilos vistos | la fuga por la que dos propuestas distintas se leían iguales |
| Escalera contrastada | lo que dice el agente vs lo que se mide (50→100→200→400) |
| Cabeza sin cuerpo | un `2x400/10"` que se quedó sin su contenido al cortar |
| Metros: agente vs parser vs regex | tres medidas, y se DECLARA cuando no coinciden |

**Al MODIFICAR** (`lib/library/warmup-checks.ts`, el mismo juez que el resto)

| Comprobación | Dura | De dónde sale |
|---|---|---|
| Piso de 400 m | **sí ⇒ rechaza** | `umbral-natacion-z4.md` §5 |
| Activación según la zona del principal (Z1 no lleva) | **sí ⇒ rechaza** | doctrina que dictaste el 2026-08-10 |
| Como mucho 2 series de activación | **sí ⇒ rechaza** | medido sobre tus 82 calentamientos |
| La activación va la última | no, avisa | 22 de 23 — pero tu escalera lo rompe y es legítima |
| Tamaño en banda | no, avisa | tu banda del 2026-08-16: 1300-2100 m, objetivo 1600 |
| ¿Se cumplió la instrucción? | no, avisa | medido con números (menos tiempo ⇒ el total BAJÓ) |

> Una modificación `RECHAZADA` se te enseña igual, con su texto: esconderla sería decidir por ti. Y si la regla dura ya venía rota de tu pieza original, se dice — no es lo mismo que la rompa el agente.

**El eje NIVEL sobre tu banda** (tu corrección del 2026-08-16: adapta TODO el volumen)

| Nivel | Factor | Objetivo |
|---|---|---|
| N1 | 0.80 | 1300 m |
| N3 | 0.87 | 1387 m |
| N5 | 0.93 | 1493 m |
| N8 | 1.03 | 1653 m |
| N10 | 1.10 | 1760 m |

> En esta tanda el nivel va en `null` (factor 1, objetivo 1.600 m): tus piezas se sembraron con `level_id` NULL y ponerles un nivel sería inventarlo.

## SU ESCALERA DE LONGITUD — 50 → 100 → 200 → 400 (2.400 m, 6 usos en dos temporadas)

Pieza `16cf0f50-d48d-40da-b4c4-3329a458b602` · 6 usos · 4 series

> Sesión del 2025-06-30 (y 5 repeticiones más). La zona y el tamaño del principal salen de SU propio texto: `800 LOCOMOTOR Z1-Z3`. No se ha inventado ningún número.
>
> El texto de cada una de las 4 serie(s) es suyo, VERBATIM. La FRONTERA entre series la puso la importación del histórico, no él: si una cabeza de set quedó separada de su contenido, el corte viene de ahí.

### Su texto, tal cual

```
8x50/10" 1 Z1 - 1 25M25Z1 · 4x100/10". 75Z1-25DESC · 4x200/15" 50Z2-150Z1. saltando estimulo · 2x400/10"
```

Lo que viene detrás en su sesión (contexto que se le da al agente para la frontera):

```
100Z1 - 100 prog Z3 800 LOCOMOTOR Z1-Z3 200Z1
```

### Lo que el agente lee

_Calentamiento en escalera de 50, 100, 200 y 400, con entrada en Z1 y una aproximación con bloques de Z2. El último 2x400 queda declarado pero sin desarrollo en el bloque recibido._

**Total leído:** 2400 m · **activaciones:** 0 · **escalera de longitud:** SÍ · **foco dominante:** —

| # | Papel | Tramo (VERBATIM) | m | Zona | Material | Estilos | Foco |
|---|---|---|---|---|---|---|---|
| 1 | entrada | `8x50/10" 1 Z1 - 1 25M25Z1` | 400 | Z1 | — | M | — |
| 2 | entrada | `4x100/10". 75Z1-25DESC` | 400 | Z1 | — | — | — |
| 3 | aproximacion | `4x200/15" 50Z2-150Z1. saltando estimulo` | 800 | Z2-Z1 | — | — | — |
| 4 | sin_declarar | `2x400/10"` | 800 | — | — | — | — |

> **La frontera:** El calentamiento termina con la cabeza huérfana "2x400/10\"", sin contenido de las repeticiones. El texto posterior "100Z1 - 100 prog Z3" podría estar relacionado con ese corte, pero solo suma 200 m y no permite reconstruir con certeza el contenido de cada 400.

### Comprobaciones de la LECTURA (deterministas, sobre su texto)

| | Comprobación | Veredicto |
|---|---|---|
| ✔ | Los tramos son SU texto, sin reescribir | Los 4 tramos aparecen literalmente en el texto del entrenador. |
| ✔ | No se ha perdido nada de lo que escribió | Los tramos cubren el 91% del texto (el resto son separadores). |
| ✔ | El total cuadra con la suma de los tramos | 2400 m sumando tramos = 2400 m declarados. |
| ✔ | El material y los estilos no se pierden | Todas las siglas de material/estilo del texto están recogidas en la lectura. |
| ✔ | Escalera de longitud: lo que dice vs lo que se mide | Coinciden: ES escalera (distancias unitarias 50 → 100 → 200 → 400). |
| ⚠ | Ninguna cabeza de serie se ha quedado sin su cuerpo | 1 tramo(s) son repeticiones peladas: «2x400/10"». Puede que el corte le haya quitado su contenido — el agente también lo ha notado. |
| ✔ | Lee como mucho 2 activaciones | 0 de 2. (Es una LECTURA de lo que él escribió, no un juicio: si él escribió tres, el aviso es sobre la pieza suya.) |

### Metros: el agente contra el parser (ninguno es oráculo)

| Medida | Valor |
|---|---|
| Sumando los tramos del agente | 2400 m |
| Total que declara el agente | 2400 m |
| `parseWorkoutDescription` + `summarizeWorkload` | 2400 m |
| Regex de respaldo (`metrosDelTexto`) | 2750 m |

> ⚠ El agente mide 2400 m y la regex de respaldo 2750 m (350 m).

### «Menos tiempo» — ⚠ ACEPTADA CON REPAROS

```
8x50/10" 1 Z1 - 1 25M25Z1 + 3x100/10". 75Z1-25DESC + 3x200/15" 50Z2-150Z1. saltando estimulo + 1x400/10" 25Z3-75Z1-25Z3-75Z1-25Z3-75Z1-25Z3-75Z1
```

**2400 m → 1700 m** · banda 1300-2100 m, objetivo 1600 m

_Recorto repeticiones en los escalones de 100, 200 y 400 para dejar el calentamiento en 1700 m, manteniendo la escalera de longitud. Desarrollo el último escalón como activación con estímulos Z3, necesaria antes de la serie principal en Z3._

_Sin tocar: La primera serie se conserva literal como entrada. Se mantienen el orden ascendente 50→100→200→400 y los contenidos Z1-Z2 de los tramos no destinados a activación._

**¿Se ha hecho lo que se pidió?** (medido, no confiado)

| | Antes | Después | Veredicto |
|---|---|---|---|
| ✔ | 2400 m | 1700 m | El total ha bajado de 2400 m a 1700 m (−700 m, −29%). |

**La doctrina, ejecutada sobre la salida** (negrita = INNEGOCIABLE)

| | Comprobación | Veredicto |
|---|---|---|
| ✔ | **Activación según la zona del principal** | El principal va en Z3 (Z2+ pide activación) y la pieza trae 1: «1x400/10" 25Z3-75Z1-25Z3-75Z1-25Z3-75Z1-25Z3-75Z1». |
| ✔ | **Como mucho 2 series de activación** | 1 de 2. |
| ✔ | La activación va la última | La activación cierra la pieza, como en 22 de sus 23 calentamientos medidos. |
| ✔ | **Piso de 400 m** | 1700 m ≥ 400 m (umbral-natacion-z4.md §5). |
| ✔ | El rodaje se queda en Z1-Z2 | Todo lo que no es activación va en zona de rodaje. |
| ✔ | Tamaño para este peldaño | 1700 m dentro de la banda [1300, 2100] m (objetivo 1600 m). |

**Diff por tramos**

| | Antes | Después | m |
|---|---|---|---|
| = | `8x50/10" 1 Z1 - 1 25M25Z1` | `8x50/10" 1 Z1 - 1 25M25Z1` | 400 → 400 |
| ~ | `4x100/10". 75Z1-25DESC` | `3x100/10". 75Z1-25DESC` | 400 → 300 |
| ~ | `4x200/15" 50Z2-150Z1. saltando estimulo` | `3x200/15" 50Z2-150Z1. saltando estimulo` | 800 → 600 |
| ~ | `2x400/10"` | `1x400/10" 25Z3-75Z1-25Z3-75Z1-25Z3-75Z1-25Z3-75Z1` | 800 → 400 |

> ⚠ La modificación SUBE la zona pico de Z2 a Z3, y la instrucción («Menos tiempo») no pedía más intensidad. Puede ser un acierto (si el principal pedía activación y tu pieza no la traía) o carga que nadie encargó: decides tú.

### «Más continuo» — ⚠ ACEPTADA CON REPAROS

```
4x100/10" 50Z1-25M25Z1-25M25Z1 + 2x200/10". 75Z1-25DESC-75Z1-25DESC + 2x400/15" 50Z2-150Z1-50Z2-150Z1. saltando estimulo + 1x800/10" 750Z1-50Z3
```

**2400 m → 2400 m** · banda 1300-2100 m, objetivo 1600 m

_He unido cada escalón en repeticiones más largas, manteniendo los 2400 m y la progresión 100→200→400→800. El último bloque, que venía sin desarrollo, queda como una única activación con 50Z3 para preparar la serie principal en Z3._

_Sin tocar: Se conserva el contenido de Z1, 25M25Z1, 25DESC y los bloques 50Z2-150Z1, además de la escalera de longitud. No he añadido material ni estilos nuevos._

**¿Se ha hecho lo que se pidió?** (medido, no confiado)

| | Antes | Después | Veredicto |
|---|---|---|---|
| ✔ | 18 rep · 133 m/rep | 9 rep · 267 m/rep | Menos paradas: de 18 repeticiones (133 m cada una de media) a 9 (267 m). Los nados son más largos. |

**La doctrina, ejecutada sobre la salida** (negrita = INNEGOCIABLE)

| | Comprobación | Veredicto |
|---|---|---|
| ✔ | **Activación según la zona del principal** | El principal va en Z3 (Z2+ pide activación) y la pieza trae 1: «1x800/10" 750Z1-50Z3». |
| ✔ | **Como mucho 2 series de activación** | 1 de 2. |
| ✔ | La activación va la última | La activación cierra la pieza, como en 22 de sus 23 calentamientos medidos. |
| ✔ | **Piso de 400 m** | 2400 m ≥ 400 m (umbral-natacion-z4.md §5). |
| ✔ | El rodaje se queda en Z1-Z2 | Todo lo que no es activación va en zona de rodaje. |
| ⚠ | Tamaño para este peldaño | 2400 m fuera de la banda [1300, 2100] m. Banda elegida por el entrenador (2026-08-16): 1300-2100 m con objetivo 1600 — su práctica medida sobre 82 calentamientos, dentro del rango de élite (1.300-2.100, McGowan 2016) y por encima del óptimo experimental (600-1.200); al entrenar, el calentamiento es volumen útil. Objetivo ajustado a N? (factor 1.00 sobre TODO el volumen, su corrección del 2026-08-16). |

**Diff por tramos**

| | Antes | Después | m |
|---|---|---|---|
| ~ | `8x50/10" 1 Z1 - 1 25M25Z1` | `4x100/10" 50Z1-25M25Z1-25M25Z1` | 400 → 400 |
| ~ | `4x100/10". 75Z1-25DESC` | `2x200/10". 75Z1-25DESC-75Z1-25DESC` | 400 → 400 |
| ~ | `4x200/15" 50Z2-150Z1. saltando estimulo` | `2x400/15" 50Z2-150Z1-50Z2-150Z1. saltando estimulo` | 800 → 800 |
| ~ | `2x400/10"` | `1x800/10" 750Z1-50Z3` | 800 → 800 |

> ⚠ La modificación SUBE la zona pico de Z2 a Z3, y la instrucción («Más continuo») no pedía más intensidad. Puede ser un acierto (si el principal pedía activación y tu pieza no la traía) o carga que nadie encargó: decides tú.
> ⚠ Tamaño para este peldaño: 2400 m fuera de la banda [1300, 2100] m. Banda elegida por el entrenador (2026-08-16): 1300-2100 m con objetivo 1600 — su práctica medida sobre 82 calentamientos, dentro del rango de élite (1.300-2.100, McGowan 2016) y por encima del óptimo experimental (600-1.200); al entrenar, el calentamiento es volumen útil. Objetivo ajustado a N? (factor 1.00 sobre TODO el volumen, su corrección del 2026-08-16).

## CON MATERIAL Y ESTILOS PEGADOS — AL M/ESP/BR … CR (1.200 m, 3 usos)

Pieza `f51e191c-9f29-4039-9196-580a1f4a05dc` · 3 usos · 2 series

> Sesiones del 2024-08-02 / 08-09 / 08-16, tituladas «Z4» por él. El principal es `2x 10x50/10" Z4` = 1.000 m.
>
> El texto de cada una de las 2 serie(s) es suyo, VERBATIM. La FRONTERA entre series la puso la importación del histórico, no él: si una cabeza de set quedó separada de su contenido, el corte viene de ahí.

### Su texto, tal cual

```
8x100/10" AL M/ESP/BR pies ondulatorios/CR · 2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1
```

Lo que viene detrás en su sesión (contexto que se le da al agente para la frontera):

```
2x 10x50/10" Z4 200 AL ESP/Z1 4x50 PN 100 Z1
```

### Lo que el agente lee

_Calentamiento de 1200 m con un primer bloque técnico con AL y variedad de estilos, centrado en pies ondulatorios. Después combina respiración C3-C5 con ciclos PROG para llegar preparado a la serie principal en Z4._

**Total leído:** 1200 m · **activaciones:** 1 · **escalera de longitud:** no · **foco dominante:** —

| # | Papel | Tramo (VERBATIM) | m | Zona | Material | Estilos | Foco |
|---|---|---|---|---|---|---|---|
| 1 | tecnica | `8x100/10" AL M/ESP/BR pies ondulatorios/CR` | 800 | — | AL | M ESP BR CR | pies ondulatorios |
| 2 | activacion | `2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1` | 400 | Z1 | — | — | resp C3-C5; 10 CL PROG -10 CL |

> **La frontera:** el agente no ve ningún corte que parta una serie.

### Comprobaciones de la LECTURA (deterministas, sobre su texto)

| | Comprobación | Veredicto |
|---|---|---|
| ✔ | Los tramos son SU texto, sin reescribir | Los 2 tramos aparecen literalmente en el texto del entrenador. |
| ✔ | No se ha perdido nada de lo que escribió | Los tramos cubren el 97% del texto (el resto son separadores). |
| ✔ | El total cuadra con la suma de los tramos | 1200 m sumando tramos = 1200 m declarados. |
| ✔ | El material y los estilos no se pierden | Todas las siglas de material/estilo del texto están recogidas en la lectura. |
| ✔ | Escalera de longitud: lo que dice vs lo que se mide | Coinciden: NO es escalera (distancias unitarias 100 → 200). |
| ✔ | Ninguna cabeza de serie se ha quedado sin su cuerpo | Todos los tramos con repeticiones traen contenido (zona, estilo, material o descripción). |
| ✔ | Lee como mucho 2 activaciones | 1 de 2. (Es una LECTURA de lo que él escribió, no un juicio: si él escribió tres, el aviso es sobre la pieza suya.) |

### Metros: el agente contra el parser (ninguno es oráculo)

| Medida | Valor |
|---|---|
| Sumando los tramos del agente | 1200 m |
| Total que declara el agente | 1200 m |
| `parseWorkoutDescription` + `summarizeWorkload` | 1600 m |
| Regex de respaldo (`metrosDelTexto`) | 1400 m |

> ⚠ El agente mide 1200 m y el parser 1600 m (400 m de diferencia). Ninguno de los dos es oráculo: mira el texto.
> ⚠ El agente mide 1200 m y la regex de respaldo 1400 m (200 m).

### «Cambiar el foco técnico: rolido de cadera y respiración bilateral» — ⚠ ACEPTADA CON REPAROS

```
8x100/10" AL M/ESP/BR rolido de cadera y resp bilateral/CR + 2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1
```

**1200 m → 1200 m** · banda 1300-2100 m, objetivo 1600 m

_Cambio el foco del bloque técnico de pies ondulatorios a rolido de cadera y resp bilateral. Se mantiene el volumen total de 1200 m y la activación para preparar la serie principal en Z4._

_Sin tocar: Conservo literalmente el segundo bloque, incluidos resp C3-C5, los CL y la Z1. Mantengo las AL y la variedad M/ESP/BR/CR del bloque técnico._

**¿Se ha hecho lo que se pidió?** (medido, no confiado)

| | Antes | Después | Veredicto |
|---|---|---|---|
| ✔ | (ninguna) | rolido, cadera, bilateral | El foco nuevo aparece en la pieza: «rolido», «cadera», «bilateral» no estaban antes y ahora sí. |

**La doctrina, ejecutada sobre la salida** (negrita = INNEGOCIABLE)

| | Comprobación | Veredicto |
|---|---|---|
| ✔ | **Activación según la zona del principal** | El principal va en Z4 (Z2+ pide activación) y la pieza trae 1: «2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1». |
| ✔ | **Como mucho 2 series de activación** | 1 de 2. |
| ✔ | La activación va la última | La activación cierra la pieza, como en 22 de sus 23 calentamientos medidos. |
| ✔ | **Piso de 400 m** | 1200 m ≥ 400 m (umbral-natacion-z4.md §5). |
| ✔ | El rodaje se queda en Z1-Z2 | Todo lo que no es activación va en zona de rodaje. |
| ⚠ | Tamaño para este peldaño | 1200 m fuera de la banda [1300, 2100] m. Banda elegida por el entrenador (2026-08-16): 1300-2100 m con objetivo 1600 — su práctica medida sobre 82 calentamientos, dentro del rango de élite (1.300-2.100, McGowan 2016) y por encima del óptimo experimental (600-1.200); al entrenar, el calentamiento es volumen útil. Objetivo ajustado a N? (factor 1.00 sobre TODO el volumen, su corrección del 2026-08-16). |

**Diff por tramos**

| | Antes | Después | m |
|---|---|---|---|
| ~ | `8x100/10" AL M/ESP/BR pies ondulatorios/CR` | `8x100/10" AL M/ESP/BR rolido de cadera y resp bilateral/CR` | 800 → 800 |
| = | `2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1` | `2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1` | 400 → 400 |

> ⚠ Tamaño para este peldaño: 1200 m fuera de la banda [1300, 2100] m. Banda elegida por el entrenador (2026-08-16): 1300-2100 m con objetivo 1600 — su práctica medida sobre 82 calentamientos, dentro del rango de élite (1.300-2.100, McGowan 2016) y por encima del óptimo experimental (600-1.200); al entrenar, el calentamiento es volumen útil. Objetivo ajustado a N? (factor 1.00 sobre TODO el volumen, su corrección del 2026-08-16).

## CON SALIDAS DE POYETE — `2x100 salida y viraje tope` (1.600 m)

Pieza `0aa757ee-1b2d-4685-a4fa-56d76e25df4a` · 1 usos · 3 series

> Sesión del 2024-12-10, titulada «GRUPO». SU texto NO declara zona del principal (`3x200 pull+palas 3x TOPE …`), así que se pasa `null` y la regla de activación NO juzga — inventarle una zona sería fabricar una decisión suya. Los 1.500 m del principal los ha sumado este script de su notación (600 + 900).
>
> El texto de cada una de las 3 serie(s) es suyo, VERBATIM. La FRONTERA entre series la puso la importación del histórico, no él: si una cabeza de set quedó separada de su contenido, el corte viene de ahí.

### Su texto, tal cual

```
2x500 vr · 8x50 ps 500 20tec 100 prog 200 tec · 2x100 salida y viraje tope
```

Lo que viene detrás en su sesión (contexto que se le da al agente para la frontera):

```
3x200 pull+palas 3x TOPE 4x25 nado c/40" 4x25 aletas c/35" 4x25 aletas palas c/30" 100 sv 300 sv
```

### Lo que el agente lee

_Calentamiento con entrada variada, bloque de PS y TEC con progresivo, y remate de salidas y virajes a tope._

**Total leído:** 2420 m · **activaciones:** 1 · **escalera de longitud:** no · **foco dominante:** PS y TEC

| # | Papel | Tramo (VERBATIM) | m | Zona | Material | Estilos | Foco |
|---|---|---|---|---|---|---|---|
| 1 | entrada | `2x500 vr` | 1000 | — | — | — | — |
| 2 | tecnica | `8x50 ps 500 20tec 100 prog 200 tec` | 1220 | — | PS | — | PS y TEC |
| 3 | activacion | `2x100 salida y viraje tope` | 200 | — | — | — | salida y viraje |

> **La frontera:** el agente no ve ningún corte que parta una serie.

### Comprobaciones de la LECTURA (deterministas, sobre su texto)

| | Comprobación | Veredicto |
|---|---|---|
| ✔ | Los tramos son SU texto, sin reescribir | Los 3 tramos aparecen literalmente en el texto del entrenador. |
| ✔ | No se ha perdido nada de lo que escribió | Los tramos cubren el 92% del texto (el resto son separadores). |
| ✔ | El total cuadra con la suma de los tramos | 2420 m sumando tramos = 2420 m declarados. |
| ✔ | El material y los estilos no se pierden | Todas las siglas de material/estilo del texto están recogidas en la lectura. |
| ✔ | Escalera de longitud: lo que dice vs lo que se mide | Coinciden: NO es escalera (distancias unitarias 500 → 50 → 100). |
| ✔ | Ninguna cabeza de serie se ha quedado sin su cuerpo | Todos los tramos con repeticiones traen contenido (zona, estilo, material o descripción). |
| ✔ | Lee como mucho 2 activaciones | 1 de 2. (Es una LECTURA de lo que él escribió, no un juicio: si él escribió tres, el aviso es sobre la pieza suya.) |

### Metros: el agente contra el parser (ninguno es oráculo)

| Medida | Valor |
|---|---|
| Sumando los tramos del agente | 2420 m |
| Total que declara el agente | 2420 m |
| `parseWorkoutDescription` + `summarizeWorkload` | 1200 m |
| Regex de respaldo (`metrosDelTexto`) | 2400 m |

> ⚠ El agente mide 2420 m y el parser 1200 m (1220 m de diferencia). Ninguno de los dos es oráculo: mira el texto.

### «Sin poyete» — ⚠ ACEPTADA CON REPAROS

```
2x500 vr + 8x50 ps 500 20tec 100 prog 200 tec + 2x100 salida de pared y viraje tope
```

**2420 m → 2420 m** · banda 1300-2100 m, objetivo 1600 m

_Sustituyo las salidas de poyete por salida de pared, manteniendo el trabajo de viraje a tope y el mismo volumen._

_Sin tocar: Conservo literalmente la entrada VR y el bloque de PS y TEC. Se mantiene una única serie de activación._

**¿Se ha hecho lo que se pidió?** (medido, no confiado)

| | Antes | Después | Veredicto |
|---|---|---|---|
| ✔ | 1 tramo(s) con poyete | 0 tramo(s) con poyete | Ya no queda ninguna salida de poyete; las de pared y los virajes se han respetado (no son poyete). |

**La doctrina, ejecutada sobre la salida** (negrita = INNEGOCIABLE)

| | Comprobación | Veredicto |
|---|---|---|
| – | **Activación según la zona del principal** | El principal no declara zona: no se juzga la activación. Sin saber qué viene detrás no se puede decidir, y suponer Z1 le quitaría al calentamiento algo que nadie ha dicho que sobre. |
| ✔ | **Como mucho 2 series de activación** | 1 de 2. |
| ✔ | La activación va la última | La activación cierra la pieza, como en 22 de sus 23 calentamientos medidos. |
| ✔ | **Piso de 400 m** | 2420 m ≥ 400 m (umbral-natacion-z4.md §5). |
| ✔ | El rodaje se queda en Z1-Z2 | Todo lo que no es activación va en zona de rodaje. |
| ⚠ | Tamaño para este peldaño | 2420 m fuera de la banda [1300, 2100] m. Banda elegida por el entrenador (2026-08-16): 1300-2100 m con objetivo 1600 — su práctica medida sobre 82 calentamientos, dentro del rango de élite (1.300-2.100, McGowan 2016) y por encima del óptimo experimental (600-1.200); al entrenar, el calentamiento es volumen útil. Objetivo ajustado a N? (factor 1.00 sobre TODO el volumen, su corrección del 2026-08-16). |

**Diff por tramos**

| | Antes | Después | m |
|---|---|---|---|
| = | `2x500 vr` | `2x500 vr` | 1000 → 1000 |
| = | `8x50 ps 500 20tec 100 prog 200 tec` | `8x50 ps 500 20tec 100 prog 200 tec` | 1220 → 1220 |
| ~ | `2x100 salida y viraje tope` | `2x100 salida de pared y viraje tope` | 200 → 200 |

> ⚠ Tamaño para este peldaño: 2420 m fuera de la banda [1300, 2100] m. Banda elegida por el entrenador (2026-08-16): 1300-2100 m con objetivo 1600 — su práctica medida sobre 82 calentamientos, dentro del rango de élite (1.300-2.100, McGowan 2016) y por encima del óptimo experimental (600-1.200); al entrenar, el calentamiento es volumen útil. Objetivo ajustado a N? (factor 1.00 sobre TODO el volumen, su corrección del 2026-08-16).

