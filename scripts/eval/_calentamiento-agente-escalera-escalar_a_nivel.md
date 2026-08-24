# El AGENTE de calentamientos — leído y modificado en vivo, sobre tus piezas

Modelo **gpt-5.6-terra** · `run_id=cal-agente-69806` · 2 llamadas · **$0.0324**

> [!NOTE]
> **Copia guardada a mano de una tirada del 2026-08-16.** Repasada el 2026-08-24: se
> conserva por **una sola cosa**, la mecánica con la que él encoge una serie —`2x400/10"`
> pasa a `1x400/15"`: menos repeticiones y la pausa más abierta, sin partirla ni borrarla—.
> Esa mecánica subió de rango: `4620b91` la convirtió en la regla de las tres variantes.
>
> Lo demás está superado. «Escalar a nivel» ya no es una instrucción suelta: la absorbieron
> las tres variantes que construye el agente (`98c90fc`, `4620b91`), y el tope absoluto de
> activación de `7ff9fd0` no existe en esta tirada. Su cuadro de reglas duras está copiado
> de `_calentamiento-agente.md`, que es **generado** — si difieren, manda aquel.

> *"El calentamiento no puede tener el mismo parser que el resto, sobre todo la natación: tiene que hacerlo un agente tipo swim-pro que entienda todo en su conjunto y después lo modifique."* — tú, 2026-08-16

> **Modo propuesta: CERO escrituras en el catálogo.** Nada de esto está guardado; lo único escrito en BD es el registro de coste en `ai_usage`.

**1 lecturas · 1 modificaciones** · 0 rechazadas por doctrina dura · 0 con la instrucción NO cumplida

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

> El nivel solo entra cuando la instrucción lo trae («escalar a nivel», que declara su N): tus piezas se sembraron con `level_id` NULL y ponerles un nivel de oficio sería inventarlo. En el resto de instrucciones, factor 1.

## SU ESCALERA DE LONGITUD — 50 → 100 → 200 → 400 (2.400 m, 6 usos en dos temporadas)

Pieza `16cf0f50-d48d-40da-b4c4-3329a458b602` · 6 usos · 4 series

> Sesión del 2025-06-30 (y 5 repeticiones más). La zona y el tamaño del principal salen de SU propio texto: `800 LOCOMOTOR Z1-Z3`. No se ha inventado ningún número.
>
> El texto de cada una de las 4 serie(s) es suyo, VERBATIM. La FRONTERA entre series la puso la importación del histórico, no él: si una cabeza de set quedó separada de su contenido, el corte viene de ahí.

### Su texto, tal cual

```
8x50/10" 1 Z1 - 1 25M25Z1 · 4x100/10". 75Z1-25DESC · 4x200/15" 50Z2-150Z1. saltando estimulo · 2x400/10" 100Z1 - 100 prog Z3
```

Lo que viene detrás en su sesión (contexto que se le da al agente para la frontera):

```
100Z1 - 100 prog Z3 800 LOCOMOTOR Z1-Z3 200Z1
```

### Lo que el agente lee

_Calentamiento en escalera de 50 a 400, con entrada en Z1, un paso de aproximación con estímulo en Z2 y progresivos hasta Z3. Prepara para una serie principal en Z3._

**Total leído:** 2400 m · **activaciones:** 1 · **escalera de longitud:** SÍ · **foco dominante:** —

| # | Papel | Tramo (VERBATIM) | m | Zona | Material | Estilos | Foco |
|---|---|---|---|---|---|---|---|
| 1 | entrada | `8x50/10" 1 Z1 - 1 25M25Z1` | 400 | Z1 | — | M | — |
| 2 | entrada | `4x100/10". 75Z1-25DESC` | 400 | Z1 | — | — | — |
| 3 | aproximacion | `4x200/15" 50Z2-150Z1. saltando estimulo` | 800 | Z1-Z2 | — | — | saltando estimulo |
| 4 | activacion | `2x400/10" 100Z1 - 100 prog Z3` | 800 | Z1-Z3 | — | — | prog Z3 |

> **La frontera:** El último tramo, «2x400/10" 100Z1 - 100 prog Z3», queda con solo 200 m de contenido por repetición frente a sus 400 m declarados. El bloque posterior empieza con «100Z1 - 100 prog Z3», que parece completar ese contenido, por lo que el corte probablemente se ha llevado esa segunda mitad.

### Comprobaciones de la LECTURA (deterministas, sobre su texto)

| | Comprobación | Veredicto |
|---|---|---|
| ✔ | Los tramos son SU texto, sin reescribir | Los 4 tramos aparecen literalmente en el texto del entrenador. |
| ✔ | No se ha perdido nada de lo que escribió | Los tramos cubren el 93% del texto (el resto son separadores). |
| ✔ | El total cuadra con la suma de los tramos | 2400 m sumando tramos = 2400 m declarados. |
| ✔ | El material y los estilos no se pierden | Todas las siglas de material/estilo del texto están recogidas en la lectura. |
| ✔ | Escalera de longitud: lo que dice vs lo que se mide | Coinciden: ES escalera (distancias unitarias 50 → 100 → 200 → 400). |
| ✔ | Ninguna cabeza de serie se ha quedado sin su cuerpo | Todos los tramos con repeticiones traen contenido (zona, estilo, material o descripción). |
| ✔ | Lee como mucho 2 activaciones | 1 de 2. (Es una LECTURA de lo que él escribió, no un juicio: si él escribió tres, el aviso es sobre la pieza suya.) |

### Metros: el agente contra el parser (ninguno es oráculo)

| Medida | Valor |
|---|---|
| Sumando los tramos del agente | 2400 m |
| Total que declara el agente | 2400 m |
| `parseWorkoutDescription` + `summarizeWorkload` | 2400 m |
| Regex de respaldo (`metrosDelTexto`) | 2950 m |

> ⚠ El agente mide 2400 m y la regex de respaldo 2950 m (550 m).

### «Escalar a nivel: N3» — ✔ ACEPTADA

```
8x50/10" 1 Z1 - 1 25M25Z1 + 4x100/10". 75Z1-25DESC + 4x200/15" 50Z2-150Z1. saltando estimulo + 1x400/15" 100Z1 - 100 prog Z3
```

**2400 m → 2000 m** · banda 1300-2100 m, objetivo 1387 m

_Bajo la activación a 1x400 y amplío la pausa a /15" para N3. El volumen queda en 2000 m y se mantiene la escalera 50→100→200→400._

_Sin tocar: Conservo literalmente la entrada y la aproximación, incluidos estilos, DESC y «saltando estimulo». Mantengo una sola serie de activación para preparar el principal en Z3._

**¿Se ha hecho lo que se pidió?** (medido, no confiado)

| | Antes | Después | Veredicto |
|---|---|---|---|
| ✔ | 2400 m (Δ1013) | 2000 m (Δ613) | Se ha acercado al objetivo del nivel (1387 m): de 2400 m (a 1013 m) a 2000 m (a 613 m). |

**La doctrina, ejecutada sobre la salida** (negrita = INNEGOCIABLE)

| | Comprobación | Veredicto |
|---|---|---|
| ✔ | **Activación según la zona del principal** | El principal va en Z3 (Z2+ pide activación) y la pieza trae 1: «1x400/15" 100Z1 - 100 prog Z3». |
| ✔ | **Como mucho 2 series de activación** | 1 de 2. |
| ✔ | La activación va la última | La activación cierra la pieza, como en 22 de sus 23 calentamientos medidos. |
| ✔ | **Piso de 400 m** | 2000 m ≥ 400 m (umbral-natacion-z4.md §5). |
| ✔ | El rodaje se queda en Z1-Z2 | Todo lo que no es activación va en zona de rodaje. |
| ✔ | Tamaño para este peldaño | 2000 m dentro de la banda [1300, 2100] m (objetivo 1387 m). |

**Diff por tramos**

| | Antes | Después | m |
|---|---|---|---|
| = | `8x50/10" 1 Z1 - 1 25M25Z1` | `8x50/10" 1 Z1 - 1 25M25Z1` | 400 → 400 |
| = | `4x100/10". 75Z1-25DESC` | `4x100/10". 75Z1-25DESC` | 400 → 400 |
| = | `4x200/15" 50Z2-150Z1. saltando estimulo` | `4x200/15" 50Z2-150Z1. saltando estimulo` | 800 → 800 |
| ~ | `2x400/10" 100Z1 - 100 prog Z3` | `1x400/15" 100Z1 - 100 prog Z3` | 800 → 400 |

