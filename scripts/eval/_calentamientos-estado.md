# El catálogo de calentamientos, medido

> [!IMPORTANT]
> **Repasado el 2026-08-24. Dos de sus hallazgos se cerraron el mismo día que se escribió.**
>
> - «los 46 calentamientos enteros… **el motor de sesiones no los mira nunca**» — **ya no**:
>   `5bb54a3` (2026-08-20, 20:15) cableó al motor las piezas buenas de natación.
> - «`getWarmupOrCooldownTemplates` **no pagina**» — **arreglado** en `3ce3149`, con test.
> - Los dos estantes y los títulos semánticos que este informe pide: **construidos** en
>   `3ce3149`.
> - **Corrección de una cifra suya:** aquí la mediana de series se da como **3**; `5bb54a3`
>   la remidió en **2,5** (media 2,62, máximo 5) y llamó al 3 «un artefacto de la mediana
>   sobre un reparto amontonado entre 2 y 3».
>
> **Sigue siendo verdad, y es lo que vale de aquí:** todo lo medido sobre su corpus real de
> dos temporadas —que escribe calentamientos de natación de 3 series y 1.600 m, el reparto
> por disciplina, el 75% de sus salidas de bici sin calentamiento escrito—, y las 8 piezas
> que se comieron el principal, que nadie ha recortado.

**Fecha:** 2026-08-20 · **Estado:** SOLO LECTURA. Cero escrituras en la base, cero cambios en código.
**Fuente:** proyecto `nlxoxzvtykvjuzbwkubs`, tabla `workout_sessions` + `session_segments`, paginado
con `.range()` (PostgREST corta en 1.000 filas y `.limit()` no lo levanta).
**Scripts:** `scripts/eval/_estado-cal-censo.ts` · `scripts/eval/_estado-cal-detalle.ts`

---

## 0. La respuesta corta

Tienes razón en las dos cosas, y las dos se miden:

- **61 de las 112 piezas (54%) son de una sola serie.** En bici y en carrera **no hay ni una**
  pieza con más de una serie: las 21 son fragmentos sueltos.
- **La cifra que lo cierra:** en tu histórico real escribes calentamientos de natación de
  **3 series y 1.600 m** (mediana sobre 92 calentamientos tuyos de dos temporadas). La tarjeta
  mediana del catálogo tiene **2 series y 1.100 m**. Donde tú tienes un **12 %** de calentamientos
  de una sola serie, el catálogo tiene un **35 %**.
- **Los nombres son la coordenada.** 95 de 112 nombres **repiten literalmente el texto de su
  propia serie**, y 51 llevan además el volumen y el número de series metidos delante. La plantilla
  la escribió un script, línea 56 de `scripts/tmp-generar-migracion-calentamientos.mjs`:
  `Calentamiento natacion · ${metros_total} m en ${n_series} series · ${corte}`.

Con un matiz que conviene decir: **el catálogo no está mal medido, está mal MEZCLADO.** Si se
miran solo los 46 calentamientos enteros que se recompusieron de tu histórico, la mediana es 3
series y 1.750 m — te retratan. Lo que hunde la mediana son las **27 piezas de nado de una serie**
que comparten estantería con ellos, y de esas **15 (el 56 %) son literalmente una serie que ya vive
dentro de uno de los 46**. El mismo material servido dos veces: entero y en trozos.

Y hay dos hallazgos que no estaban en tu queja y pesan más que ella:

- **De las 99 piezas de calentamiento, solo 5 las usa algún bloque.** Las otras 94 no las apunta
  nadie. Y de esas 5, una sola —una rampa que generó la app, no tú— es el calentamiento de
  **340 bloques**: los 226 de carrera y los 114 de ciclismo, todos.
- **Los 46 calentamientos enteros tuyos (los buenos, de 2-5 series) el motor de sesiones no los
  mira nunca.** `pickTemplateForSegment` solo pide `preparation`, `activation` y `cooldown`; esas
  46 están marcadas `warmup` y quedan fuera del filtro.

---

## 1. El censo, por disciplina

Población: las **112** filas de `workout_sessions` con `piece_kind` en
`warmup` / `preparation` / `activation` / `cooldown`. (La tabla tiene 125 filas en total; las
otras 13 son 12 `full_session` y 1 sin `piece_kind`.)

### Calentamientos — 99 piezas

| disciplina | piezas | 1 serie | 2+ series | con medida | sin ninguna medida | volumen mediano |
|---|---:|---:|---:|---:|---:|---:|
| natación | 78 | 27 | **51** | 77 | 1 | 1.100 m |
| carrera | 14 | **14** | **0** | 5 | **9** | — (20' mediana) |
| ciclismo | 6 | **6** | **0** | 3 | **3** | — (12' mediana) |
| multidisciplina | 1 | 1 | 0 | 1 | 0 | — (15') |

Desglose por rol dentro de esas 99: `warmup` 53 · `preparation` 28 · `activation` 18.
**Las 28 preparaciones y las 18 activaciones son TODAS de una sola serie.** De las 53 `warmup`,
solo 2 lo son.

### Vueltas a la calma — 13 piezas

| disciplina | piezas | 1 serie | volumen / duración mediana |
|---|---:|---:|---:|
| natación | 8 | **8** | 400 m |
| carrera | 3 | **3** | 8' |
| ciclismo | 1 | **1** | 5' |
| multidisciplina | 1 | **1** | 10' |

**Las 13 vueltas a la calma son de una sola serie. Sin excepción.**

### Volumen (natación, calentamientos, n=77 con volumen declarado)

`min 150 · p25 600 · mediana 1.100 · p75 1.800 · max 3.900`

**Dentro de tu banda 1.300–2.100 m: 19 de 78.** (La cifra de 15 sobre 63 que circulaba se midió
sobre otra población; la mía está definida arriba, pieza a pieza.)

### Sin ninguna medida — 13 piezas, se listan enteras

Nueve de carrera, tres de bici, una de nado. Todas menos una son **activaciones**, y el motivo
está escrito en la propia migración de siembra: *«los descansos entre progresivos no los escribe,
así que la mayoría de las activaciones van sin duración total»*. No es un olvido, es que el dato
no existe en tu texto.

```
[carrera] Activación · 4x20" PROGR · 8x40" progresivos · 4x40" progresivos · 6x30" PROG /1'30"
          · 6x40" progresivos · 10x40" en subida. rec bajada suave
          · 6x60" en subida. rec bajada suave · 6x60" progresivos
[carrera] Preparación · rodaje en terreno roto
[ciclismo] Activación · 2x 6x20"Z7/1'40suave" · 4 progresiones de 20" · 6x20"Z7/1'40suave"
[natación] Calentamiento progresivo con drills      ← la única que NO es tuya (la creaste en la app)
```

---

## 2. Cuántas son de una sola serie

| | piezas | de 1 serie | % |
|---|---:|---:|---:|
| Calentamientos | 99 | 48 | 48% |
| Vueltas a la calma | 13 | 13 | 100% |
| **Total** | **112** | **61** | **54%** |

Distribución completa de series, calentamientos:

| disciplina | n | 1s | 2s | 3s | 4s | 5s | mediana |
|---|---:|---:|---:|---:|---:|---:|---:|
| natación | 78 | 27 | 25 | 21 | 4 | 1 | 2 |
| carrera | 14 | **14** | 0 | 0 | 0 | 0 | 1 |
| ciclismo | 6 | **6** | 0 | 0 | 0 | 0 | 1 |
| multidisciplina | 1 | 1 | 0 | 0 | 0 | 0 | 1 |

**Confirmado: en bici y en carrera ninguna pieza del catálogo tiene más de una serie.**

Y las de una sola serie son cortas, exactamente como dices — natación, las 27:

```
150, 200, 200, 300, 300, 400, 400, 400, 400, 400, 400, 400, 600, 600, 600,
600, 600, 600, 800, 800, 800, 800, 800, 900, 900, 1000   (una sin medir)
```

---

## 3. De dónde salió cada una

`workout_sessions` **no tiene columna `source`**. Lo que hay son dos cosas: `owner_user_id`
(null = semilla del sistema) y la procedencia escrita como prosa dentro de `notes`, que ya sabe
leer `lib/library/piece-provenance.ts`. He usado ese lector, no uno nuevo.

| procedencia | piezas | mediana de series | qué es |
|---|---:|---:|---|
| `historico` — **suyo, entero** | 46 | **3** | tu calentamiento tal cual, recompuesto de tu histórico |
| `escrito` — **suyo, literal** | 55 | **1** | una serie tuya suelta, sembrada por frecuencia |
| `compuesto` — no tuyo | 5 | 2 | series tuyas reales, pero combinadas por una migración |
| `app` — no tuyo | 6 | 1 | generado o creado en la aplicación |

**Tuyo: 101 de 112. Nuestro: 11.** La distinción importa y cae limpia:

- **Las 46 `historico` son las buenas**: mediana 3 series, 2,65 de media, mediana de volumen
  1.750 m. Ninguna tiene una sola serie. Vienen de la migración `20260812172003_recompose_swim_warmups_from_history.sql`,
  que las sacó de tus 227 sesiones de natación con texto de dos temporadas. 34 de las 46 las
  escribiste **una sola vez** — la propia migración lo marca en la nota.
- **Las 55 `escrito` son fragmentos, no calentamientos.** Todas de una serie, todas de la
  migración `20260807064509_seed_piezas_calentamiento_2526.sql`, sembradas con el criterio
  «escrito dos veces o más» (mínimo 2 usos, mediana 3, máximo 19). **Son tuyas y son correctas
  como ingrediente** — el problema es que la biblioteca las enseña en la misma estantería que un
  calentamiento entero, así que parecen calentamientos pobres cuando son piezas de Lego.
  Reparto: nado 31 (19 preparación + 7 activación + 5 vuelta), carrera 17, bici 7.
- **Las 6 `app` son las únicas verdaderamente ajenas**: la rampa `10' Z1 · 3' Z2 · 2' Z3` de
  bici/carrera, su vuelta `10' Z1`, tres vueltas de nado (`400Z1`, `500Z1`, `300Z1 · 250Z1`) y
  «Calentamiento progresivo con drills», que es la única pieza del catálogo con dueño (la creaste
  tú en la app el 11-08 y no la usa ningún bloque).

Fechas de creación: 55 el 2026-08-07 (siembra), 5 el 08-08 (semillas de la app), 1 el 11-08,
51 el 12-08 (recomposición + compuestas). Owner: 111 del sistema, 1 tuya.

---

## 4. Los nombres

Reutilicé `lib/library/nombre-de-celda.ts`, como pediste. Resultado tal cual:

- `esNotacionCruda()` → **0 de 112**
- `esNombreAutogenerado()` → **0 de 112**

**La regla existente no ve el problema, y es correcto que no lo vea**: está escrita para nombres de
BLOQUE (`Z4 · desarrollo_habilidad · N3`) y para notación pelada (`+-300metros`). Estos nombres
tienen palabras de sobra, así que pasan el filtro. La coordenada de esta familia tiene otra forma,
y la medí aparte:

| patrón | piezas de 112 |
|---|---:|
| empieza por «`<Rol> <disciplina>`» (`Calentamiento natacion ·`, `Activación carrera ·`) | **109** |
| **el nombre repite, literal, el texto de una de sus propias series** | **95** |
| lleva el volumen metido en el nombre (`· 1200 m ·`) | 51 |
| lleva «en N series» metido en el nombre | 51 |
| escribe «natacion» / «activacion» / «preparacion` **sin tilde** | **82** |

**Nombres que no son ni prefijo de rol ni repetición: 3.** Los tres:

```
Calentamiento bici/carrera · rampa progresiva 15' (Z1→Z2→Z3)
Vuelta a la calma bici/carrera · 10' Z1 suave
Calentamiento progresivo con drills
```

Y los tres los escribió la app, no tú. **En el catálogo no hay ni un solo nombre humano.**

La plantilla es literal, de `scripts/tmp-generar-migracion-calentamientos.mjs:56`:

```js
return `Calentamiento natacion · ${f.metros_total} m en ${f.n_series} series · ${corte}`;
```

Donde `corte` es el texto de la primera serie, truncado. Por eso la tarjeta te enseña tres veces
lo mismo: la insignia de volumen dice «1,2 km», la insignia de series dice «2 SERIES», y el nombre
vuelve a decir «1200 m en 2 series» y encima repite la notación que ya está debajo en monoespaciada.

Nota menor pero visible: la tarjeta solo pinta la insignia de series **cuando hay más de una**
(`library-templates-grid.tsx`, `card.segment_count > 1`). Por eso las activaciones salen sin
contador — no es un fallo, es que tienen una.

Precedente aplicable: ya existe `supabase/migrations/PROPUESTA_NO_APLICADA_titulos_por_familia.sql`
+ `scripts/eval/_titulos-propuestos.md`, que hacen esto mismo para los bloques y esperan tu visto
bueno. Para las piezas no hay equivalente todavía.

---

## 5. Contra lo que escribes de verdad

Medido sobre tu corpus crudo de TrainingPeaks, dos temporadas (`historico-tp/y2425` + `y2526`,
1.099 filas deduplicadas), con el mismo extractor que ya usa el repo — no con regex nuevas.
Población con calentamiento escrito y reconocible: **natación 92 · carrera 99 · ciclismo 31**.

### La cifra que cierra la discusión

| | tu histórico real | el catálogo hoy |
|---|---|---|
| **natación — mediana de series** | **3** (media 3,0) | **2** |
| natación — con 2 o más series | **88 %** | 65 % |
| natación — con 3 o más series | **54 %** | 33 % |
| natación — de UNA sola serie | **12 %** | **35 %** |
| **natación — volumen mediano** | **1.600 m** | **1.100 m** |
| carrera — mediana de series | 1 (media 1,53) | 1 |
| ciclismo — mediana de series | 1 (media 1,45) | 1 |
| carrera — duración mediana | 20' | 20' |

**Escribes calentamientos de natación de 3 series y 1.600 m. La tarjeta mediana del catálogo tiene
2 series y 1.100 m.** Y donde tú tienes un 12 % de piezas de una sola serie, el catálogo tiene un
35 %: casi el triple.

### Pero el material bueno sí te retrata

Si se miden **solo los 46 calentamientos enteros** (`historico`), el retrato es fiel:

| | tu histórico real | las 46 recompuestas |
|---|---|---|
| mediana de series | 3 | **3** |
| media de series | 3,0 | **2,65** |
| volumen mediano | 1.600 m | **1.750 m** |
| de una sola serie | 12 % | **0 %** |

**El catálogo no está mal medido: está mal MEZCLADO.** Los 46 buenos coinciden contigo. Lo que
tira la mediana abajo son las **27 piezas de nado de una serie** que comparten estantería con
ellos — y de esas, **15 (el 56 %) son literalmente una serie que ya vive dentro de uno de los 46
enteros** (`4x100/15" Z1` aparece en 4 de ellos, `6x50/20" prog 1-3` en otros 4). No es catálogo
nuevo: es el mismo material servido dos veces, entero y en trozos.

### Bici y carrera: aquí NO tienes razón, y conviene decirlo

Tu queja dice «dentro de los calentamientos **de natación**», y los datos te dan la razón
exactamente ahí. En bici y carrera el catálogo de una serie **no se aleja de ti**:

- Carrera: 52 % de tus calentamientos reales son de UNA serie, 44 % de dos, y solo 4 de 99 llegan
  a tres. Media 1,53.
- Ciclismo: 55 % de una, 45 % de dos, **ninguno de tres**. Media 1,45.
- Y **el 75 % de tus sesiones de bici con estructura no llevan calentamiento escrito**
  (`"2x5' 83%FTP"`, `"20' Z4"` — solo el principal). No es que el extractor falle: es que no lo
  escribes.

Lo que sí es real en bici y carrera es otra cosa: tu calentamiento de dos series es
`30' z1 + 8x20" prog a z5` — **preparación + activación**. El catálogo tiene esas dos mitades como
**dos tarjetas separadas**, y el motor las vuelve a juntar al generar. La forma es correcta; lo que
está mal es la estantería, que te enseña las mitades como si fueran calentamientos.

### Aviso sobre la frontera

Dónde acaba tu calentamiento y empieza el principal **lo decide el clasificador compartido**
(`historico-tp/extraccion/_script/segmenta.mjs`), no yo ni el corpus. Las dos columnas de la tabla
de arriba están medidas con **la misma regla**, así que la comparación es limpia. Pero si los 8
casos de §6.2 son de verdad un error de esa regla, tu mediana real de volumen en natación sería
algo **menor** que 1.600 m, y la del catálogo también. La forma del hallazgo no cambia; el número
absoluto puede moverse.

Otras dos cosas que la medición del corpus deja claras y conviene tener presentes:

- **397 de tus 999 entrenos modelables (40 %) no llevan ni una palabra escrita.** Todo lo de arriba
  está medido sobre lo que sí escribiste.
- El recuento de series por calentamiento tiene **~15 % de error** en casos de notación
  genuinamente ambigua (`400 vr 400 ... 300 ... 200 ps 200 prog`). Las medianas agregadas son
  sólidas; una fila concreta puede bailar ±1.

---

## 6. Dos averías que no estaban en la queja

### 6.1 Nadie usa el catálogo

De los 502 bloques:

| disciplina | bloques | con calentamiento | piezas distintas que usan |
|---|---:|---:|---:|
| carrera | 226 | 226 | **1** |
| ciclismo | 114 | 114 | **1** |
| natación | 162 | 92 | 4 |

**Confirmado: los 226 de carrera y los 114 de ciclismo apuntan todos a la misma pieza** —
`Calentamiento bici/carrera · rampa progresiva 15' (Z1→Z2→Z3)`, una sola serie, generada por la
app el 08-08. Lo mismo en la vuelta a la calma: los mismos 340 bloques apuntan a `10' Z1`.

Los 4 de natación son: dos calentamientos tuyos de 1.200 m (40 y 20 bloques), uno de 450 m
(22 bloques) y una preparación suelta de 400 m (10 bloques). **70 bloques de natación no tienen
calentamiento asignado.**

**94 de las 99 piezas de calentamiento no las usa ningún bloque.** Incluidos los 46 tuyos enteros
menos tres.

Y el motor de sesiones tampoco los alcanza: `pickTemplateForSegment`
(`lib/ai/sessions-helper.ts:158`) filtra `.eq("piece_kind", pieceKind)` con
`pieceKind ∈ {preparation, activation, cooldown}`. **Las 52 piezas marcadas `warmup` —donde están
tus 46 calentamientos enteros— no entran nunca en ese sorteo.** El motor coge una preparación
suelta + una activación suelta y las apila: un calentamiento de **exactamente 2 series**, siempre.
Tu mediana real es 3.

### 6.2 Ocho «calentamientos» se comieron la serie principal

Al recomponer desde tu histórico, el clasificador (`historico-tp/extraccion/_script/segmenta.mjs`)
etiquetó como calentamiento bloques que son la serie principal. El criterio que lo prueba sin
discusión: **una sesión de ≥ 2.000 m cuyo «principal» clasificado mide ≤ 400 m no existe.**

| fecha | pieza guardada | sesión real | el «principal» que detectó |
|---|---|---|---|
| 2024-08-13 | 3.900 m / 3 series | 4.300 m | 200 m |
| 2024-08-06 | 3.500 m / 3 series | 3.900 m | 200 m |
| 2024-07-30 | 3.400 m / 3 series | 3.800 m | 200 m |
| 2024-08-23 | 3.000 m / 3 series | 3.425 m | 225 m |
| 2024-09-11 | 3.000 m / 2 series | 3.300 m | 200 m |
| 2024-07-05 | 2.800 m / 3 series | 3.400 m | 400 m |
| 2024-08-29 | 2.800 m / 3 series | 3.225 m | 225 m |
| 2024-09-04 | 1.600 m / 2 series | 2.025 m | 225 m |

Tu texto crudo del 13-08-2024, entero:

```
10x50/10" 1 Z1 1 ESP   10x100/10" 1 Z1 1 Z2   12x200/10" BR PA 1 Z1 1 Z2 1
50Z1-100 PROG Z3-50Z1   200 Z1
```

El calentamiento son los dos primeros (1.500 m). El tercero —12x200 BR PA, 2.400 m— es el
principal. El extractor se lo tragó dentro del calentamiento. **Y la prueba de que 1.500 es la
lectura buena: cae justo dentro de tu banda de 1.300-2.100 m.** Lo mismo en el 06-08 (1.500) y en
el 30-07 (1.800), los dos en banda.

**Siete de las ocho comparten la misma firma exacta**: la última serie de la pieza es un bloque
`Nx150-200 BR PA` en Z1/Z2 — braza con palas, aeróbico, de 800 a 2.400 m. Eso es tu serie
principal, no tu calentamiento. La octava (2024-07-05) es distinta y más dudosa: su última serie
es `200Z1 400.` y el principal detectado (`100Z6-200Z4-100Z5`) sí parece un principal de verdad;
ahí el sospechoso son los `9x200/20" variados` de 1.800 m que abren la pieza.

**Ojo: la reparación NO es «quitar la última serie» en general.** Lo he simulado sobre las 46:
hoy hay 19 en banda, y quitando la última a todas quedarían 16 — porque en muchas la última serie
es tu **activación** legítima (`8x50/10" prog 1-4`, `8x50/10" 25 Z8 - 25Z1`), justo lo que no se
puede tocar. La reparación es pieza a pieza, y solo sobre las 7 de firma `BR PA`.

Hay otras 22 piezas donde el calentamiento sale mayor que el principal sin que se pueda afirmar
que es un error: en natación técnica eso puede ser real. **Las 8 de arriba son demostrables; las
otras 22 son juicio tuyo.**

---

## 7. Qué tirar y qué conservar

### Se conserva íntegro — 101 piezas

Todo lo tuyo. **Ni una pieza que escribieras se tira, por corta que sea.**

- **46 `historico`** — los calentamientos enteros. Son el material bueno del catálogo, y hoy están
  casi todos muertos (3 usados por bloques, 0 usados por el motor).
- **55 `escrito`** — los fragmentos. Se conservan, pero **dejan de ser calentamientos**: son la
  despensa. Todos tienen ≥ 2 usos históricos, mediana 3 (el `20'Z1` de carrera lo escribiste 19
  veces). Tirarlos sería tirar tu vocabulario.

### Se revisa — 8 piezas

Las 8 de §6.2. No se borran: se **recortan**, y **una a una, no con una regla**. En las 7 de firma
`BR PA` lo que sobra es la última serie (es tu principal); al quitarla, cuatro caen limpiamente
dentro de tu banda (1.500, 1.500, 1.800, 1.500 m). La octava (2024-07-05) necesita tu ojo: ahí
el sospechoso está al principio, no al final.

### Se decide — 11 piezas que no son tuyas

- **5 `compuesto`** (nado, 350-1.100 m): las montó una migración con series tuyas. La nota lo dice
  y la ficha lo pinta. Como son todas de menos de 1.300 m, ninguna cumple tu banda: son
  candidatas naturales a rehacerse o retirarse.
- **1 rampa de bici/carrera + 1 vuelta `10' Z1`**: es la pieza que usan 340 bloques. **No se puede
  tirar sin sustituirla antes** — dejaría 340 bloques sin calentamiento. Pero es exactamente el
  agujero: bici y carrera no tienen ni un calentamiento tuyo compuesto, solo 21 fragmentos sueltos.
- **3 vueltas de nado generadas** (`400Z1`, `500Z1`, `300Z1 · 250Z1`) frente a **5 vueltas tuyas
  literales** que no usa nadie. Las tuyas deberían ocupar el sitio de las generadas.
- **1 «Calentamiento progresivo con drills»**: la creaste tú en la app, sin medida, sin usar.

### El trabajo de fondo, en orden de tamaño

1. **Separar la despensa de los platos.** Es la causa directa de tu queja. Los 46 calentamientos
   enteros y las 55 series sueltas no pueden compartir estantería: 15 de las sueltas son
   literalmente un trozo de uno de los enteros, así que el catálogo se enseña a sí mismo dos veces
   y la mitad de las tarjetas parecen pobres. Separadas, la estantería de calentamientos de nado
   pasa de mediana 2 (78 piezas) a mediana 2,5 si se deja solo `piece_kind='warmup'` (52), y a
   mediana 3 si se deja solo lo recompuesto entero (46) — que es exactamente tu mediana real.
   Sin tocar un solo dato.
2. **Los 46 buenos están desconectados.** El motor no los mira nunca (`piece_kind='warmup'` queda
   fuera del filtro) y solo 3 los usa un bloque. O el motor aprende a servirlos, o seguirán siendo
   decoración de biblioteca.
3. **Los nombres.** 109 de 112 son la coordenada, 95 repiten su propio contenido y 82 van sin
   tilde. Hay precedente de cómo se hace bien (`_titulos-propuestos.md` + la migración
   `PROPUESTA_NO_APLICADA_titulos_por_familia.sql`, ambos esperando tu visto bueno para los
   bloques); falta el mismo trabajo para las piezas.
4. **Bici y carrera: el problema NO es el número de series.** Ahí tus propios calentamientos son
   de 1-2 series (media 1,5), así que el catálogo acierta la forma. Lo que falta es que existan
   como calentamiento compuesto (preparación + activación juntas, que es como los escribes) en vez
   de 21 mitades sueltas — y sobre todo que 340 bloques dejen de compartir una rampa que no es
   tuya. Ojo al invertir aquí: **el 75 % de tus sesiones de bici no llevan calentamiento escrito**,
   así que hay poco material real del que tirar.

---

## Notas de método

- Todo paginado con `.range()` en bucle. Poblaciones reales: 125 `workout_sessions`,
  233 `session_segments`, 502 `workout_blocks`. Muy por debajo del tope de 1.000, así que hoy
  ninguna cifra está truncada. **Aviso**: la consulta que alimenta la pantalla
  (`getWarmupOrCooldownTemplates` en `lib/library/queries.ts:324`) **no pagina**. Con 190 segmentos
  de calentamiento hoy no pasa nada; a partir de 1.000 empezaría a ocultar tarjetas en silencio.
- El cotejo contra tu texto crudo usa `csvlib.mjs` y `segmenta.mjs` de `historico-tp` tal cual, sin
  regex propias. Comprobado en el corpus: conviven **891 apóstrofos rectos y 140 tipográficos**
  (`’`), y el `norm()` del extractor ya normaliza los dos — una regex nueva habría mentido.
- Comprobado también: **ninguna** de las 604 descripciones tiene salto de línea. TrainingPeaks
  exporta cada prescripción como una línea corrida, y el separador de serie es implícito (una
  cabeza `NxD` o una distancia suelta). Los dos CSV son UTF-8 sin BOM.
- La medición del corpus se reconcilió al 100 % contra `extraccion/calentamientos.json`
  (197 de 197 segmentos de preparación coinciden), así que ese JSON es fiable.
- No se ha ejecutado ninguna escritura, ni en la base ni en el corpus. Los dos scripts del repo son
  `SELECT` y un volcado a JSON local; el resto del trabajo vive en el scratchpad.
