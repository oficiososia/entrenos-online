# Qué más está mal medido en la biblioteca

> **Barrido del 2026-08-24 sobre los 3.419 entrenos del catálogo**, con el mismo
> método que cazó las rampas: **coger su texto, leer qué dice llanamente, y
> contrastarlo contra lo que dicen las métricas**. Cero escrituras en producción.
>
> Los guiones son `scripts/eval/_malmedido-*.ts` y todos leen de un volcado
> local (`_malmedido-catalogo.json`, 3.419 entrenos y 502 bloques, paginado con
> `.range()` y contrastado con `count: exact` — PostgREST corta en 1.000 filas
> y no avisa).

**Vocabulario**: aquí «entreno» = una fila de `workouts`; «peldaño» es su
palabra y coincide; «coordenada» = disciplina·zona·objetivo·nivel. Se evitan a
propósito «celda» y «casilla», que están cruzadas
(`docs/biblioteca/VOCABULARIO.md`).

---

## El resumen, por cuántos entrenos toca

| # | familia | entrenos | población | ¿arreglado en código? |
|---|---|---:|---|---|
| 1 | La densidad que el código sabe que no es fiable, guardada como un hecho | **1.536** (1.182 con `density=1`) | 3.409 medibles | **NO** |
| 2 | La `R=` de cierre guardada dentro de la repetición | **1.023** | 3.419 | *No es defecto: es coherente. Es una pregunta para él* |
| 3 | Trabajo en zona ajena contado como recuperación | **71** | 3.409 medibles | **SÍ — falta aplicar la migración** |
| 4 | Nunca medidos: las ocho columnas en NULL | **45** | 3.419 | Parcial (32 de 45) |
| 5 | Series soldadas en una sola pieza | **20** | 3.058 que repiten | **NO** |
| 6 | `95%RZ6` leído como zona de trabajo | **34** | 35 de esa coordenada | **NO** |
| 7 | La pirámide: 4 esfuerzos medidos como 1, y al tope | **10** | — | A medias (`piezasDeTrabajo` existe y no se usa) |
| 8 | Dos estructuras fabricadas (texto y número no se parecen en nada) | **2** | — | **NO** |
| 9 | `piezasDeTrabajo ≠ pieces`, y nadie lee el segundo número | **48** | 3.409 medibles | Calculado, no persistido |
| 10 | Textos con los paréntesis descuadrados | **6** | 3.419 | **NO** |

Y por encima de todas, un hallazgo que no es una familia de filas sino **del
eje**: [§11](#11-el-eje-de-niveles-medido-al-revés).

---

## 1. La densidad que el código sabe que no es fiable, y la base guarda como un hecho

**1.536 de los 3.409 entrenos medibles (45,1%)**, de los cuales **1.182 tienen
guardado `density = 1` y `recovery_amount = 0`**.

`3x75 Z7 r’:1’30"` — tres piezas, y la base dice que descansa **cero** y que su
densidad es **1,000**, o sea «no para ni un segundo». Él escribió el minuto y
medio con todas sus letras.

**La causa está localizada y es de una línea.** `measureHardness` detecta el
problema y se protege: cuando el entreno mezcla unidades (trabajo en metros,
descansos en segundos — su notación normal) devuelve `densityReliable: false` y
la dureza se apoya **solo en la continuidad**. Eso está bien hecho. Lo que
falla es el paso siguiente: `computeWorkoutHardnessPatch`
(`lib/workouts/hardness-metrics.ts:105-113`) persiste **ocho** columnas y
`densityReliable` **no es una de ellas**. No existe ninguna columna
`density_reliable` en el esquema. **El aviso muere en la frontera de la base.**

**Lo que NO está roto, y hay que decirlo**: `hardness` no se corrompe. La
protección es interna a la función y funciona.

**Lo que sí**: todo lo que lee la columna en crudo.
`lib/library/ladder-health.ts:225-264` ya se dio cuenta y **reconstruye el
booleano a mano** desde las columnas persistidas, con un comentario que lo
explica. Los demás no:

- `lib/ai/library-context.ts:195` — le pasa `density` **al copiloto**, que lee
  «densidad 1,00» de un entreno con descanso escrito.
- `lib/mcp/catalog.ts:166` y `lib/mcp/workouts.ts:147` — lo exponen por MCP.
- `app/(app)/library/copilot-about-actions.ts:126` — en crudo.

Reparto por disciplina·zona: `natacion·Z6` 365 · `natacion·Z7` 200 ·
`carrera·Z6` 200 · `carrera·Z5` 190 · `carrera·Z3` 162 · `carrera·Z7` 100 ·
`carrera·Z4` 90 · `natacion·Z8` 78 · `ciclismo·Z6` 59 · resto 92.

Guion: `_malmedido-densidad-no-fiable.ts`.

---

## 2. La `R=` de cierre: NO es un defecto, es una pregunta para él

**1.023 entrenos (30% del catálogo)** escriben un descanso **detrás** del
paréntesis y lo tienen guardado **dentro** de la repetición:

    3x(100Z6 r=100Z1 + 6x25 Z6 C/45")R=200Z1     →  la R=200 se hace 3 veces

Él la escribe una vez; la estructura la ejecuta tres. La recuperación guardada
sube: **mediana +30,3%, máximo +66,7%** sobre 732 filas con recuperación > 0.

**Y aun así no lo cuento como defecto.** Hice la única prueba que no depende de
su doctrina: **¿la misma forma de texto se guarda siempre igual?** Sobre 1.041
entrenos y **197 formas de texto distintas: cero incoherencias**. Ninguna forma
se guarda unas veces dentro y otras fuera. Eso es una convención aplicada con
uniformidad, no una avería.

Guiones: `_malmedido-erre-de-cierre.ts`, `_malmedido-erre-coherencia.ts`.

---

## 3. Trabajo en zona ajena: arreglado en código, **71 filas siguen mal en la base**

Recalculé **las 3.419 filas en seco** con la función viva
(`computeWorkoutHardnessPatch`, la misma que usa producción, con la zona de la
coordenada igual que hace `scripts/backfill-hardness-metrics.ts`) y comparé con
lo persistido. **106 filas difieren.** De ellas, **71 son esta familia**:

- **63** en `ciclismo·Z7·desarrollo_generico` y `ciclismo·Z5·desarrollo_habilidad`
  — `recovery_amount` de más, `density` de menos, `hardness` de menos.
  Ej. #658 `4x(60"Z6 r’:60"Z1 + 40"Z7) R’:3’Z1`: rec 1200 → 960.
- **8** en `natacion·Z6·mantenimiento` — el `4x50Z5` de cola en una coordenada
  Z6. Ej. #401: rec 450 → 250. Aquí `hardness` no se mueve (la densidad ya era
  no fiable, ver §1).

`PROPUESTA_NO_APLICADA_dureza_trabajo_fuera_de_zona.sql` decía **81 filas**; la
migración de la rampa (`20260824183458`, aplicada) ya se llevó **10** de las
que salían en las dos. **81 − 10 = 71.** El recálculo independiente da 71
exactas: la propuesta sigue siendo correcta, solo hay que restarle el solape.

⚠️ Antes de aplicarla, léase su **§3**: el bloque 83
(`ciclismo·Z5·desarrollo_habilidad·N10`) **mueve la elección del pico**.

Guion: `_malmedido-recalculo.ts`.

---

## 4. Los 45 que el plan no puede elegir: no es una familia, son tres

No es que les falte `hardness`: **les faltan las ocho columnas de métrica**.
Nunca se midieron.

- **10 · `N’ puerto progresivos PZ3 a PZ6`** (`ciclismo·Z6·desarrollo_habilidad`,
  uno por nivel, `variation_index = 7`) — **el texto dice ocho minutos y la
  estructura no lleva duración ninguna**: un `ramp` sin `duration_s`. Sin
  duración no hay medida, y por eso las ocho columnas están en NULL.
  **Es la misma familia de las rampas y NO está arreglada**: la migración
  aplicada no toca ninguno de estos diez ids (691, 759, 827, 895, 963, 1031,
  1099, 1167, 1235, 1324) — comprobado grep a grep — porque solo recalculaba
  filas que ya tenían valores.
  Sus hermanos con la misma forma **sí** conservan la duración
  (`2x(4’ progresivos PZ3 a PZ6)` → `ramp: 240s`), así que el fallo aparece
  cuando la rampa es **el entreno entero**, no cuando va dentro de un `Nx(...)`.
  Son los **únicos 10 pasos de trabajo sin medida de todo el catálogo**.

- **32 medibles hoy mismo, solo sin sellar** —
  `natacion·Z4·desarrollo_progresion` (11), `natacion·Z4·desarrollo_habilidad`
  (11) y `ciclismo·Z3·desarrollo_progresion` (10). Se sembraron sin métricas.
  Una pasada de `backfill-hardness-metrics.ts` las deja bien; el recálculo en
  seco da valores sensatos para las 32.

- **3 filas de prueba en producción** — #3680, #3681, #3682, todas con el texto
  `[PRUEBA rutas] …` en `carrera·Z3·desarrollo_activar·N1`, `structure_status =
  manual`. No son catálogo.

Guion: `_malmedido-sin-dureza.ts`, `_malmedido-sin-medida.ts`.

---

## 5. Series soldadas: 20 entrenos que él escribió en trozos y se miden de una tirada

    6x8’ PZ4, subiendo puerto   →  pieces = 1 · longest_bout = 2880 · hardness = 1

La estructura está **bien**: `6x(interval 480s Z4)`, seis vueltas. Lo que falla
es la medida: al aplanar el árbol, seis tramos en zona seguidos **sin un paso
de descanso escrito entre medias** se leen como una sola tirada de 48 minutos.
**Él escribió seis. El número dice una.** Y como una tirada continua es por
definición lo más duro que la escala admite, salen con `hardness = 1`.

Las 20, por coordenada:

- **10 · `carrera·Z1·mantenimiento`** N1..N10 — `10' suaves + 4x40" progresivos
  + 5' suaves` medido como **una** pieza de 1.060 s. Tres partes y cuatro
  progresivos, soldados.
- **8 · `ciclismo·Z4·desarrollo_activar·N10`** — `6x8’`, `4x12’`, `3x17’`,
  `2x25’`, `6x10’`, `4x15’`, `3x20’`, `2x30’ PZ4, subiendo puerto`.
- **2 · `ciclismo·Z5·desarrollo_habilidad·N10`** — `5x4’` y `4x5’ PZ5`
  (hardness 0,96).

Coinciden exactamente con las dos cifras que ya da `npm run salud` (20 «como una
sola pieza» y 18 «con la dureza al tope»): son **la misma avería contada dos
veces**, no dos problemas.

Guion: `_malmedido-serie-soldada.ts`.

---

## 6. `95%RZ6` leído como zona de trabajo: 34 de 35

`natacion·Z5·desarrollo_habilidad` (N7..N10) tiene 35 peldaños. **34 guardan
`Z6` como zona de trabajo** porque el texto termina en `(95%RZ6)`:

    4x50/15" + 4x300 Z5/100Z1 + 4x200/100Z1 (95%RZ6)   →  target.zone = "Z6"

`95%RZ6` es una **referencia de ritmo** — «al 95% de tu ritmo de Z6» — no la
zona del esfuerzo. En #467 el texto dice literalmente `4x300 **Z5**` y la
estructura guarda `Z6` con `note: "95%R"`. La coordenada entera está archivada
bajo Z5 y medida contra Z6.

Efecto colateral en la misma fila: como `inferTargetZone` coge la zona más alta
presente (Z6), el `4x50` inicial —que no lleva zona y hereda la Z5 de la
coordenada— deja de contar como trabajo. 200 m desaparecen del volumen en zona.

**Es la única coordenada del catálogo con notación `%R`** (35 entrenos, ninguno
más).

Guion: `_malmedido-zonas.ts`.

---

## 7. La pirámide: cuatro esfuerzos medidos como uno, y al tope

**10 entrenos**, uno por nivel de `ciclismo·Z6·desarrollo_habilidad`:

    7’PZ4/bajada; 5’ prog PZ4-PZ5/bajada; 3’PZ5/bajada; 1’PZ6/bajada;
    →  pieces = 1 · zone_amount = 60 · hardness = 1

`pieces` no miente: solo hay **un** trozo de Z6 (el minuto final). Responde a
otra pregunta. `lib/workouts/hardness.ts` ya lo vio y añadió `piezasDeTrabajo`,
que aquí vale **4** y es correcto.

**Pero la dureza no lo usa.** `piezasDeTrabajo` no está persistido, no entra en
la fórmula (`hardness.ts:1351-1354` combina densidad y continuidad, y la
continuidad se calcula con `pieces`/`longestBout`), y **nadie en producción lo
lee**: solo aparece en tests y guiones de evaluación. El segundo número existe,
es correcto, y no sirve de nada todavía.

---

## 8. Dos estructuras fabricadas: el texto y el número no se parecen en nada

Los dos peores del catálogo. Los dos en `ciclismo·Z6·desarrollo_habilidad`.

**#1294 — N10, peldaño 4**

| | |
|---|---|
| texto | `10x2’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada` |
| estructura | `1x( interval 2100 s **Z4** )` |
| guardado | `pieces = 1 · zone_amount = 2100 · longest_bout = 2100 · continuity = 1 · **hardness = 1**` |

Diez rampas de dos minutos de PZ5 a PZ6 convertidas en **una tirada continua de
35 minutos a Z4**. Se equivoca en las repeticiones, en la duración, en la forma
y en la zona, las cuatro a la vez.

Y **hardness = 1 es el peldaño más duro de su coordenada**, que
`select-rung-by-hardness` **reserva para la semana de pico** (`topRungPhases`,
`maxTopRungUses`). El entreno de pico de `ciclismo·Z6·desarrollo_habilidad·N10`
es hoy este.

**#1214 — N9, peldaño 4**

| | |
|---|---|
| texto | `9x2’ progresivo PZ5 a PZ6 cuesta 5-7% r= bajada` |
| estructura | `2x( ramp 510 s **Z3→Z6** )` |
| guardado | `pieces = 2 · zone_amount = 255 · hardness = 0,5` |

Nueve piezas de dos minutos → dos de ocho y medio. Y la rampa arranca en **Z3**
cuando él escribió **PZ5** — con el reparto de la rampa entre zonas recién
aplicado, eso divide el volumen entre cuatro zonas en vez de dos.

**Que son un fallo de fila y no una regla se prueba con sus vecinos**: en la
misma coordenada y con el mismo patrón de texto, `6x3’ progresivo PZ5 a PZ6` →
`6x(ramp 180s Z5→Z6)` ✓ y `5x4’ progresivo PZ5 a PZ6` → `5x(ramp 240s Z5→Z6)` ✓.
La misma forma se lee bien dos veces de cada tres.

---

## 9. `piezasDeTrabajo ≠ pieces` en 48 filas

Medido con la función viva sobre las 3.409 medibles: **48 filas** donde los dos
números discrepan, y en las 48 la columna persistida guarda **siempre** el
estrecho (`pieces`). Cero desalineados respecto a lo persistido.

- 30 · `ciclismo·Z7·desarrollo_generico` — `4x(60"Z6 r’:60"Z1 + 40"Z7) R’:3’Z1`:
  4 trozos de Z7, **8 esfuerzos**.
- 10 · `ciclismo·Z6·desarrollo_habilidad` — las pirámides de §7.
- 8 · `natacion·Z6·mantenimiento` — la cola de Z5.

Guion: `_malmedido-piezas.ts`.

---

## 10. Seis textos con los paréntesis descuadrados

- 4 · `natacion·Z6·desarrollo_activar` (#16, #66, #116, #166):
  `2x100Z6 C/2’15 + 4x50Z6 C/1’30 + 8x25 Z6 C/45")200Z1` — cierra un paréntesis
  que nunca abrió.
- 2 · `natacion·Z8·desarrollo_generico` (#565 en N9, #648 en N10):
  `3x(3x75 c/2:45 Z8 + 600 remadas/técnica/nado Z1` — abre y no cierra.

Un texto descuadrado es un texto que el parser tiene que **adivinar**. Son de su
fuente, no del código.

---

## 11. El eje de niveles, medido al revés

Sobre las **46 coordenadas disciplina·zona·objetivo con 4 o más niveles
poblados**:

- el **volumen en zona SUBE** con el nivel en **44 de 46** (Spearman > 0,5)
- la **dureza SUBE** con el nivel en **3 de 46**
- la **dureza BAJA** con el nivel en **27 de 46**

`natacion·Z6·mantenimiento`: volumen 75 → 870 m, dureza **0,667 → 0,097**,
correlación **−1,00 perfecta**. `carrera·Z6·desarrollo_activar`: volumen
1.760 → 6.020, dureza 0,154 → 0,056, **−1,00**.

**El mecanismo no es un fallo, es la definición.** `hardness` se declara a sí
misma «dureza **a volumen-en-zona constante**» y vale 0,3·densidad +
0,7·continuidad — dos proporciones en [0,1] que no contienen el volumen. Al
subir de nivel él añade piezas, la continuidad (trozo más largo / total) se
hunde, y la dureza con ella.

**Dentro de un nivel el número es válido** y `select-rung-by-hardness` solo
compara peldaños de la misma coordenada, así que **la elección del plan no está
corrompida por esto**. Lo que no vale es comparar la dureza **entre** niveles —
y eso es exactamente lo que se ve al mirar la biblioteca de un vistazo.

Coincide con lo que ya se había anotado sobre los 70 entrenos exportados por él
(`historico-tp/biblioteca/LEEME.md`, «PROBLEMA ABIERTO»), medido allí sobre 7
niveles; aquí se confirma sobre 27 coordenadas de las 46 del catálogo.

---

## Lo que hay que preguntarle

1. **La `R=` de cierre** (§2, **1.023 entrenos, ~30% del catálogo**).
   En `3x(A) R=200Z1`, ¿los 200 de Z1 se hacen **una vez** al final, **entre
   vueltas** (dos), o **después de cada vuelta** (tres)? Hoy la base asume
   tres. Es la respuesta que mueve más números de todo el catálogo.

2. **`95%RZ6`** (§6, 34 entrenos). ¿`4x300 Z5 … (95%RZ6)` es trabajo de **Z5
   nadado al 95% del ritmo de Z6**, o es trabajo de **Z6**? Él lo archivó bajo
   Z5 y el número dice Z6.

3. **`6x8’ PZ4, subiendo puerto`** (§5). Entre las seis subidas se baja el
   puerto y eso es descanso, pero no lo escribe. ¿Deben contar como **seis
   piezas con recuperación sin cuantificar**, o realmente lo considera una sola
   tirada? De la respuesta depende que 20 entrenos dejen o no de estar en el
   tope de la escala.

4. **`10x2’ progresivo PZ5 a PZ6`** (§8, #1294 y #1214). ¿Confirma que el texto
   es el bueno y que hay que reconstruir la estructura desde él? Son las dos
   únicas filas donde no me atrevo a decidir sin él, porque una de ellas es el
   entreno de pico de su coordenada.

5. **Las 3 filas `[PRUEBA rutas]`** (§4). ¿Se pueden retirar del catálogo?

---

## Lo que NO he podido verificar

- **Ninguna de estas cifras se ha corregido en producción.** Cero escrituras.
  No hay migración nueva: la que hace falta para §3 **ya existe** y solo espera
  su visto bueno.
- **No he vuelto a medir la dureza contra su orden.** No sé si arreglar §5 o §7
  mejora o empeora la correlación de Spearman con las escaleras que él ordenó.
  Antes de tocar nada de eso hay que pasar `_fuera-de-zona-orden.ts` o
  equivalente.
- **Los tres exports suyos no cubren estas coordenadas.** Son
  `ciclismo·Z6·D.A` y `ciclismo·Z6·D.MA`; las dos estructuras fabricadas de §8
  viven en `ciclismo·Z6·desarrollo_habilidad`, que no está exportada. **No he
  podido contrastar #1214 ni #1294 contra su etiquetado.**
- **La `R=` de cierre en los 18 casos con doble anidamiento** (`2x(Nx(...))R’=…`)
  la clasifico como «fuera» por una simplificación de mi guion, que solo mira el
  último hijo de la repetición externa. No cambia la conclusión (cero
  incoherencias por forma), pero esos 18 no están bien clasificados.
- **El evaluador de volumen de natación** (`_malmedido-volumen.ts`) tiene un
  suelo de ruido del 43,7% de coincidencia y **no sirve como medida**: lo
  dominan la convención de §2 y las alternativas `o 200Z1`. Queda escrito para
  que nadie lo repita creyendo que mide algo.
- **`docs/salud/` no se ha regenerado.** Las cifras de `npm run salud` que cito
  son las de su última pasada (2026-08-24 18:53 UTC, commit `08cd5b1`).
