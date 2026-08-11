# Los días de calidad de bici, en crudo — temporada 2025-26

> **Qué es esto.** El entrenador no se fía del "39 de 56 días de calidad de bici
> (70 %) sin calentamiento" que publica
> [`inventario.md`](inventario.md) §6.3 y §9.3, y pidió ver los entrenamientos.
> Aquí están los 56, enteros, tal como los escribió. Y antes, el criterio con el
> que se les puso la etiqueta de "día de calidad", que es donde está el problema.
>
> **Fuente de verdad**: `historico-tp\y2526\workouts.csv`, columna
> `WorkoutDescription`, `WorkoutType = Bike`. Los 67 literales de bici de
> `sesiones.json` se han cotejado uno a uno contra el CSV: **67 coincidencias
> exactas, 0 discrepancias**. Los literales van sin normalizar, con sus
> comillas tipográficas, sus erratas y sus mayúsculas.
>
> Fecha del recuento: 2026-08-10. Ningún dato personal de atleta aparece aquí.

---

## 1. El criterio, al desnudo

### 1.1 La regla exacta

No hay ninguna definición escrita de "día de calidad" en bici. La etiqueta es un
subproducto del extractor. Sale de dos flags de `sesiones.json`, y los dos los
fabrica `historico-tp\extraccion\y2526\extraer.js`:

```
día de calidad  ==  no_parseable === null   &&   hay_bloque_principal === true
```

- `hay_bloque_principal` es `roles.main > 0` (línea 352 de `extraer.js`).
- Un segmento recibe el rol `main` por **descarte**: si no es "blando" y no es
  activación, es main (líneas 281-284).
- Y "blando", en bici, es esto (líneas 249-258):

```js
const esBlando = (g) => {
  if (g.duro) return false;
  if (g.zmax !== null && g.zmax >= 3) return false;
  if (g.zmax === 2) return hayDuro || (g.zonas.includes(1) && g.tec);
  if (g.zmax === 1) return true;
  ...
  return !g.set && g.suave;   // en tiempo, sin zona: solo continuo suave
};
```

La última línea es la que hay que leer dos veces. **En bici, un tramo sin zona
escrita y sin la palabra "suave" es automáticamente bloque principal.** Da igual
lo que ponga. `TEST 20'` es bloque principal. `OPCIONAL` es bloque principal.
`2h30' metiendo` es bloque principal.

Y `duro` es el regex `RE_DURO` (línea 163), que incluye `\brp\b` y `\bmedio\b`.

### 1.2 El denominador, contado sobre el CSV

| Paso | Descarte | Quedan |
|---|---:|---:|
| Filas con `WorkoutType = Bike` en `y2526\workouts.csv` | — | **150** |
| − sin nada escrito en `WorkoutDescription` | 83 | **67** |
| − no parseables (10) + parseable sin bloque principal (1) | 11 | **56** |
| **Clasificadas "día de calidad"** | | **56** |
| …de esas, sin preparación ni activación escrita | | **39 (69,6 %)** |
| …de esas, con algo escrito | | **17 (30,4 %)** |

Las 83 sin descripción no son ruido: son la mitad larga de la bici de la
temporada. Con duración planificada 61 de ellas (mediana 90', rango 40'-160'), y
sus títulos son `Z1` (38), `Road Cycling` (24), vacío (13), `Indoor Cycling` (7)
y **`Z4` (1, el 2025-11-06, 90')**. Esa última es un día de calidad que no entra
en ningún recuento porque el entrenador no escribió descripción: el título lo
dice y nadie lo mira.

Las 11 excluidas, enteras, para que se vea que la exclusión es razonable:

| Fecha | Plan | Literal | Motivo |
|---|---:|---|---|
| 2025-07-11 | 50' | `5 progresiones de 20"` | sin notación |
| 2025-08-18 | 90' | `paseo` | sin notación |
| 2025-08-19 | 90' | `paseo` | sin notación |
| 2025-08-25 | 90' | `paseo` | sin notación |
| 2025-08-26 | 90' | `paseo` | sin notación |
| 2025-09-05 | 70' | `5 progresiones de 20"` | sin notación |
| 2025-12-25 | 120' | `OPCIONAL` | sin notación (pero `hay_bloque_principal = true`) |
| 2026-01-01 | 120' | `OPCIONAL` | sin notación (pero `hay_bloque_principal = true`) |
| 2026-04-02 | 210' | `Competicion en Rates. 2 equipos, hechos por los dos lideres del KOM del martes. …` | prosa narrativa |
| 2026-04-26 | 120' | `salida en bici con la 208 tenian simulacro de crono. muy duro` | prosa narrativa |
| 2026-05-07 | 82' | `6x20"PROG r=1'40` | parseable, pero sin bloque principal |

### 1.3 Por qué el criterio está mal: es circular

El "70 %" mide una cosa y se lee como otra. **La etiqueta "día de calidad" y la
etiqueta "sin calentamiento" salen de la misma segmentación**, y una implica la
otra por construcción:

> **35 de las 56 sesiones producen un solo segmento.** Una sesión de un segmento
> no puede tener preparación: el rol `preparation` solo se asigna a segmentos que
> están *antes* del primer contenido (línea 283). Si solo hay un segmento, ese
> segmento es el contenido. **Las 35 caen en "sin calentamiento" automáticamente,
> sin que nadie mire el texto.**

35 de los 39 "sin calentamiento" (90 %) son exactamente eso: sesiones de un solo
segmento. El indicador no está midiendo la práctica del entrenador; está midiendo
**cuántas líneas escribió**.

### 1.4 Y además cuenta como calidad cosas que no lo son

Cuatro de las 56 tienen como bloque principal una zona que el propio análisis de
zonas descarta como calidad (`analisis-zona-calentamiento\ciclismo\informe.md`
filtra "solo Z3 en adelante"):

| Fecha | Plan | `zona_main` | Literal | ¿Sin calentamiento? |
|---|---:|---|---|---|
| 2025-10-02 | 60' | Z2 | `3x 8'Z1 4'Z2 8'Z1` | no |
| 2026-06-17 | 60' | Z2 | `20' Z2` | **sí** |
| 2026-06-23 | 90' | Z2 | `30' Z2` | **sí** |
| 2026-06-30 | 85' | Z2 | `20' Z2` | **sí** |

El caso 2025-10-02 es el más elocuente al revés: en un rodillo de 60' que es
`3x 8'Z1 4'Z2 8'Z1`, el extractor llama "bloque principal" a los `4'Z2` y
"preparación" a los `3x 8'Z1`. Esa sesión suma **una** al numerador de "días de
calidad de bici con calentamiento escrito" — que tiene 17 en total. Una de cada
17 no es un día de calidad.

Y otras cinco tienen bloque principal **sin zona numérica escrita**, así que
entraron por la puerta de atrás del `return !g.set && g.suave`:

| Fecha | Título en TP | Literal | Veredicto |
|---|---|---|---|
| 2025-08-24 | `Z5` | `2x12' RP` | es calidad — entró por `RE_DURO` (`\brp\b`) |
| 2025-08-31 | `Road Cycling` | `3x8' RP` | es calidad — igual |
| 2025-12-13 | *(vacío)* | `TEST 20'` | es un test, no un entreno de calidad |
| 2026-01-19 | `Z8` | `3x(6x10"/10")2' suaves` | es calidad — **lo dice el título, no el texto** |
| 2026-01-26 | `Z8` | `6x10"/10". 2' suaves 3x20"/20". 2' suaves 6x10"/10". 2' suaves` | igual |

Los dos últimos son el aviso más útil de toda esta sección: **el entrenador ya
escribe la zona, pero en el título de TrainingPeaks, no en la descripción**. El
extractor nunca mira el título. Tampoco mira `CoachComments` — que en bici solo
tiene 2 filas rellenas en toda la temporada (2025-11-27 y 2025-12-06, las dos con
`8' de descanso entre transiciones`), así que ahí no se está perdiendo ningún
calentamiento.

### 1.5 Dos documentos, dos cifras opuestas, y las dos "ciertas"

`analisis-zona-calentamiento\ciclismo\informe.md` §0 dice, sobre el mismo corpus:

> *"Los días de calidad SÍ llevan calentamiento escrito con mucha más frecuencia
> (33/34 = 97 %)"*

y el inventario dice 30 %. No se contradicen: **cuentan denominadores distintos**.
El informe de zonas parte de `calentamientos.json`, que por construcción solo
contiene sesiones **que ya produjeron un segmento**. Es un denominario
superviviente: pregunta "de los días de calidad que tienen calentamiento
registrado, ¿cuántos tienen calentamiento registrado?". El inventario parte de
todas las sesiones. El bueno es el del inventario; el 97 % hay que dejar de
citarlo.

Lo que sí sostiene el corpus, y conviene fijarlo: de las **67 sesiones de bici con
descripción**, solo **18** llevan preparación o activación escrita, y **17 de esas
18 son días de calidad** (la excepción es `6x20"PROG r=1'40` del 2026-05-07).
Cuando el entrenador escribe calentamiento en bici, es casi siempre un día duro.
Lo que pasa es que la mayoría de los días duros no lo llevan.

---

## 2. Los entrenos, uno a uno

Los 56, por fecha. `plan` = `PlannedDuration` de TrainingPeaks. `trabajo escrito`
= suma de los intervalos de trabajo del literal expandiendo multiplicadores y
paréntesis, **descontando** los descansos escritos (`/N'`, `r='`, `N" suave`);
es reproducible con el script de §5. El literal va en bloque de código, entero y
sin tocar.

- **[SIN CALENTAMIENTO ESCRITO]** — el extractor no encontró ni preparación ni
  activación. 39 sesiones.
- El cubo `(a)` / `(b)` / `(c)` es la revisión a mano de §3.

#### 2025-07-02 — 124' planificados — main Z5 **[SIN CALENTAMIENTO ESCRITO]** · cubo (a) · **[Z3+]** · carretera · **HUECO**

```
2x14' Z4/Z5 en circuito
```

Fila 5 del CSV · trabajo escrito 28' · lo que el extractor ve: 1 segmento (main)

#### 2025-07-08 — 126' planificados — main Z3 [con calentamiento escrito] · **[Z3+]** · carretera

```
4 progresiones de 20" 3x4' Z3 controlado
```

Fila 16 del CSV · trabajo escrito 12'20" · lo que el extractor ve: 2 segmentos (activation + main)

#### 2025-07-29 — 88' planificados — main Z6 **[SIN CALENTAMIENTO ESCRITO]** · cubo (a) · **[Z3+]** · carretera · **HUECO**

```
3x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6 r’=4’) *en subida
```

Fila 37 del CSV · trabajo escrito 6' · lo que el extractor ve: 1 segmento (main)

#### 2025-08-02 — 120' planificados — main Z5 **[SIN CALENTAMIENTO ESCRITO]** · cubo (a) · **[Z3+]** · carretera · **HUECO**

```
4x5'Z5/5' acompañando pedales
```

Fila 49 del CSV · trabajo escrito 20' · lo que el extractor ve: 1 segmento (main)

#### 2025-08-05 — 96' planificados — main Z6 **[SIN CALENTAMIENTO ESCRITO]** · cubo (a) · **[Z3+]** · carretera · **HUECO**

```
3x(2x60"PZ6/20"+4x20"PZ6 r’=5’) *en subida
```

Fila 57 del CSV · trabajo escrito 10' · lo que el extractor ve: 1 segmento (main)

#### 2025-08-12 — 98' planificados — main Z6 **[SIN CALENTAMIENTO ESCRITO]** · cubo (a) · **[Z3+]** · carretera · **HUECO**

```
3x(3x60"PZ6/20"+3x20"PZ6 r’=5’) *en subida
```

Fila 73 del CSV · trabajo escrito 12' · lo que el extractor ve: 1 segmento (main)

#### 2025-08-16 — 134' planificados — main Z5 **[SIN CALENTAMIENTO ESCRITO]** · cubo (a) · **[Z3+]** · carretera · **HUECO**

```
3x10'Z5/8' acompañando pedales
```

Fila 84 del CSV · trabajo escrito 30' · lo que el extractor ve: 1 segmento (main)

#### 2025-08-24 — 116' planificados — main sin zona escrita **[SIN CALENTAMIENTO ESCRITO]** · cubo (a) · **[sin zona]** · carretera · **HUECO**

```
2x12' RP
```

Fila 102 del CSV · trabajo escrito 24' · lo que el extractor ve: 1 segmento (main)

#### 2025-08-31 — 87' planificados — main sin zona escrita **[SIN CALENTAMIENTO ESCRITO]** · cubo (a) · **[sin zona]** · carretera · **HUECO**

```
3x8' RP
```

Fila 116 del CSV · trabajo escrito 24' · lo que el extractor ve: 1 segmento (main)

#### 2025-09-02 — 132' planificados — main Z4 [con calentamiento escrito] · **[Z3+]** · carretera

```
4 progresiones de 20" 6x2' Z4 controlado
```

Fila 121 del CSV · trabajo escrito 12'20" · lo que el extractor ve: 2 segmentos (activation + main)

#### 2025-10-02 — 60' planificados — main Z2 [con calentamiento escrito] · **[Z2]** · rodillo

```
3x 8'Z1 4'Z2 8'Z1
```

Fila 139 del CSV · trabajo escrito 4' · lo que el extractor ve: 3 segmentos (preparation + main + cooldown)

#### 2025-11-13 — 94' planificados — main Z4 [con calentamiento escrito] · **[Z3+]** · carretera

```
2x(5'Z2-2'suave) 10'Z1 5x(2'Z4-2'suave)
```

Fila 188 del CSV · trabajo escrito 20' · lo que el extractor ve: 3 segmentos (preparation + preparation + main)

#### 2025-11-19 — 60' planificados — main Z7 [con calentamiento escrito] · **[Z3+]** · rodillo

```
1º. 6'Z1 + 2x(5'z2+1'z1) 2º 6'Z1 + 3x(3'Z4+2'Z1) 3º 6'Z1 + 8x(15"Z7 + 45" suave) + 5' Z1
```

Fila 197 del CSV · trabajo escrito 21' · lo que el extractor ve: 7 segmentos (preparation + preparation + preparation + main + intermedio + main + cooldown)

#### 2025-11-22 — 150' planificados — main Z3 **[SIN CALENTAMIENTO ESCRITO]** · cubo (b) · **[Z3+]** · carretera · **HUECO**

```
2h30' metiendo 20' en sensacion de Z3
```

Fila 199 del CSV · trabajo escrito 20' · lo que el extractor ve: 2 segmentos (main + main)
> Nota de conteo: duracion-sesion-en-texto:2h30'

#### 2025-11-27 — 60' planificados — main Z7 [con calentamiento escrito] · **[Z3+]** · rodillo

```
1º. 6'Z1 + 2x(5'z2+1'z1) 2º 6'Z1 + 3x(3'Z4+2'Z1) 3º 6'Z1 + 8x(15"Z7 + 45" suave) + 5' Z1
```

Fila 208 del CSV · trabajo escrito 21' · lo que el extractor ve: 7 segmentos (preparation + preparation + preparation + main + intermedio + main + cooldown)

#### 2025-11-29 — 150' planificados — main Z3 **[SIN CALENTAMIENTO ESCRITO]** · cubo (c) · **[Z3+]** · carretera · **HUECO**

```
metiendo 2x15' en sensacion de Z3
```

Fila 211 del CSV · trabajo escrito 30' · lo que el extractor ve: 1 segmento (main)

#### 2025-12-04 — 150' planificados — main Z3 **[SIN CALENTAMIENTO ESCRITO]** · cubo (c) · **[Z3+]** · carretera · **HUECO**

```
metiendo 2x15' en sensacion de Z3
```

Fila 219 del CSV · trabajo escrito 30' · lo que el extractor ve: 1 segmento (main)

#### 2025-12-06 — 60' planificados — main Z7 [con calentamiento escrito] · **[Z3+]** · rodillo

```
1º. 6'Z1 + 2x(5'z2+1'z1) 2º 6'Z1 + 3x(3'Z4+2'Z1) 3º 6'Z1 + 8x(15"Z7 + 45" suave) + 5' Z1
```

Fila 221 del CSV · trabajo escrito 21' · lo que el extractor ve: 7 segmentos (preparation + preparation + preparation + main + intermedio + main + cooldown)

#### 2025-12-13 — 112' planificados — main sin zona escrita **[SIN CALENTAMIENTO ESCRITO]** · cubo (c) · **[sin zona]** · carretera · **HUECO**

```
TEST 20'
```

Fila 231 del CSV · trabajo escrito 20' · lo que el extractor ve: 1 segmento (main)

#### 2025-12-18 — 60' planificados — main Z8 [con calentamiento escrito] · **[Z3+]** · rodillo

```
calentamiento 20' Z1 2x (10'Z1+6x20"Z8/1'20"Z1)
```

Fila 237 del CSV · trabajo escrito 4' · lo que el extractor ve: 2 segmentos (preparation + main)

#### 2025-12-20 — 120' planificados — main Z4 **[SIN CALENTAMIENTO ESCRITO]** · cubo (a) · **[Z3+]** · carretera · **HUECO**

```
4x7'en sensacion de Z4
```

Fila 239 del CSV · trabajo escrito 28' · lo que el extractor ve: 1 segmento (main)

#### 2025-12-26 — 67' planificados — main Z8 [con calentamiento escrito] · **[Z3+]** · rodillo

```
calentamiento 20' Z1 2x (10'Z1+8x20"Z8/1'20"Z1)
```

Fila 248 del CSV · trabajo escrito 5'20" · lo que el extractor ve: 2 segmentos (preparation + main)

#### 2025-12-28 — 194' planificados — main Z4 **[SIN CALENTAMIENTO ESCRITO]** · cubo (a) · **[Z3+]** · carretera · **HUECO**

```
4x8' haciendo relevos en sensacion de Z4
```

Fila 254 del CSV · trabajo escrito 32' · lo que el extractor ve: 1 segmento (main)

#### 2026-01-03 — 192' planificados — main Z4 **[SIN CALENTAMIENTO ESCRITO]** · cubo (a) · **[Z3+]** · carretera · **HUECO**

```
3x10' haciendo relevos en sensacion de Z4
```

Fila 265 del CSV · trabajo escrito 30' · lo que el extractor ve: 1 segmento (main)

#### 2026-01-19 — 42' planificados — main sin zona escrita **[SIN CALENTAMIENTO ESCRITO]** · cubo (a) · **[sin zona]** · rodillo · **HUECO**

```
3x(6x10"/10")2' suaves
```

Fila 290 del CSV · trabajo escrito 3' · lo que el extractor ve: 1 segmento (main)

#### 2026-01-26 — 42' planificados — main sin zona escrita **[SIN CALENTAMIENTO ESCRITO]** · cubo (a) · **[sin zona]** · rodillo · **HUECO**

```
6x10"/10". 2' suaves 3x20"/20". 2' suaves 6x10"/10". 2' suaves
```

Fila 297 del CSV · trabajo escrito 3' · lo que el extractor ve: 6 segmentos (main + intermedio + main + intermedio + main + cooldown)

#### 2026-02-06 — 54' planificados — main Z7 **[SIN CALENTAMIENTO ESCRITO]** · cubo (a) · **[Z3+]** · rodillo · **HUECO**

```
4x2'Z4/2'suaves 4x20"Z7/1'40"
```

Fila 313 del CSV · trabajo escrito 10' · lo que el extractor ve: 2 segmentos (main + main)

#### 2026-02-09 — 56' planificados — main Z7 [con calentamiento escrito] · **[Z3+]** · rodillo

```
calentamiento 12' Z1 6x2'Z4/2'Z1 + 6x20"Z7/1'40suave"
```

Fila 316 del CSV · trabajo escrito 14' · lo que el extractor ve: 3 segmentos (preparation + main + main)

#### 2026-02-13 — 58' planificados — main Z5 **[SIN CALENTAMIENTO ESCRITO]** · cubo (a) · **[Z3+]** · rodillo · **HUECO**

```
2x6' Z5
```

Fila 321 del CSV · trabajo escrito 12' · lo que el extractor ve: 1 segmento (main)

#### 2026-02-16 — 60' planificados — main Z5 **[SIN CALENTAMIENTO ESCRITO]** · cubo (a) · **[Z3+]** · rodillo · **HUECO**

```
2x7' Z5
```

Fila 326 del CSV · trabajo escrito 14' · lo que el extractor ve: 1 segmento (main)

#### 2026-02-20 — 58' planificados — main Z4 [con calentamiento escrito] · **[Z3+]** · rodillo

```
20' Z1 2x 4x20"Z7/1'40suave" 4'Z4/2'Z1
```

Fila 329 del CSV · trabajo escrito 6'40" · lo que el extractor ve: 3 segmentos (preparation + activation + main)

#### 2026-02-24 — 69' planificados — main Z5 [con calentamiento escrito] · **[Z3+]** · rodillo

```
20' Z1 3x 4x20"Z7/1'40suave" 3'PROG Z3-Z5/2'Z1
```

Fila 336 del CSV · trabajo escrito 7' · lo que el extractor ve: 3 segmentos (preparation + activation + main)

#### 2026-02-27 — 82' planificados — main Z5 **[SIN CALENTAMIENTO ESCRITO]** · cubo (a) · **[Z3+]** · carretera · **HUECO**

```
7x3' Z5
```

Fila 339 del CSV · trabajo escrito 21' · lo que el extractor ve: 1 segmento (main)

#### 2026-03-03 — 68' planificados — main Z5 [con calentamiento escrito] · **[Z3+]** · rodillo

```
20' Z1 2x 6x20"Z7/1'40suave" 5'PROG Z3-Z5/2'Z1
```

Fila 347 del CSV · trabajo escrito 9' · lo que el extractor ve: 3 segmentos (preparation + activation + main)

#### 2026-03-08 — 65' planificados — main Z5 **[SIN CALENTAMIENTO ESCRITO]** · cubo (a) · **[Z3+]** · rodillo · **HUECO**

```
5x4' Z5
```

Fila 352 del CSV · trabajo escrito 20' · lo que el extractor ve: 1 segmento (main)

#### 2026-03-10 — 66' planificados — main Z5 [con calentamiento escrito] · **[Z3+]** · rodillo

```
20' Z1 2x 6x20"Z7/1'40suave" 6'PROG Z3-Z5/5'Z1
```

Fila 356 del CSV · trabajo escrito 10' · lo que el extractor ve: 3 segmentos (preparation + activation + main)

#### 2026-03-15 — 70' planificados — main Z5 **[SIN CALENTAMIENTO ESCRITO]** · cubo (a) · **[Z3+]** · rodillo · **HUECO**

```
5x5' Z5
```

Fila 362 del CSV · trabajo escrito 25' · lo que el extractor ve: 1 segmento (main)

#### 2026-03-17 — 66' planificados — main Z5 [con calentamiento escrito] · **[Z3+]** · rodillo

```
20' Z1 2x 6x20"Z7/1'40suave" 6'PROG Z3-Z5/5'Z1
```

Fila 366 del CSV · trabajo escrito 10' · lo que el extractor ve: 3 segmentos (preparation + activation + main)

#### 2026-03-21 — 104' planificados — main Z3 **[SIN CALENTAMIENTO ESCRITO]** · cubo (a) · **[Z3+]** · carretera · **HUECO**

```
2x9' Z3 3x6' Z3
```

Fila 371 del CSV · trabajo escrito 36' · lo que el extractor ve: 2 segmentos (main + main)

#### 2026-03-26 — 55' planificados — main Z4 [con calentamiento escrito] · **[Z3+]** · rodillo

```
15' Z1 6x20"Z7/1'40suave" 3x4'Z4/2'Z1
```

Fila 378 del CSV · trabajo escrito 14' · lo que el extractor ve: 3 segmentos (preparation + activation + main)

#### 2026-03-28 — 106' planificados — main Z3 **[SIN CALENTAMIENTO ESCRITO]** · cubo (a) · **[Z3+]** · carretera · **HUECO**

```
2x15' Z3
```

Fila 380 del CSV · trabajo escrito 30' · lo que el extractor ve: 1 segmento (main)

#### 2026-04-07 — 77' planificados — main Z4 [con calentamiento escrito] · **[Z3+]** · carretera

```
30' Z1 6x20"Z7/1'40suave" 3x3'Z4/2'Z1
```

Fila 395 del CSV · trabajo escrito 11' · lo que el extractor ve: 3 segmentos (preparation + activation + main)

#### 2026-04-21 — 56' planificados — main Z7 **[SIN CALENTAMIENTO ESCRITO]** · cubo (c) · **[Z3+]** · rodillo · **HUECO**

```
8x20"Z7 r=1’40
```

Fila 417 del CSV · trabajo escrito 2'40" · lo que el extractor ve: 1 segmento (main)

#### 2026-04-24 — 80' planificados — main Z3 **[SIN CALENTAMIENTO ESCRITO]** · cubo (a) · **[Z3+]** · carretera · **HUECO**

```
2x12'Z3
```

Fila 421 del CSV · trabajo escrito 24' · lo que el extractor ve: 1 segmento (main)

#### 2026-04-28 — 56' planificados — main Z7 **[SIN CALENTAMIENTO ESCRITO]** · cubo (c) · **[Z3+]** · rodillo · **HUECO**

```
8x20"Z7 r=1’40
```

Fila 430 del CSV · trabajo escrito 2'40" · lo que el extractor ve: 1 segmento (main)

#### 2026-05-01 — 124' planificados — main Z3 **[SIN CALENTAMIENTO ESCRITO]** · cubo (a) · **[Z3+]** · carretera · **HUECO**

```
2x14'Z3
```

Fila 434 del CSV · trabajo escrito 28' · lo que el extractor ve: 1 segmento (main)

#### 2026-05-08 — 103' planificados — main Z3 **[SIN CALENTAMIENTO ESCRITO]** · cubo (a) · **[Z3+]** · carretera · **HUECO**

```
3x8'Z3
```

Fila 445 del CSV · trabajo escrito 24' · lo que el extractor ve: 1 segmento (main)

#### 2026-05-12 — 86' planificados — main Z3 **[SIN CALENTAMIENTO ESCRITO]** · cubo (a) · **[Z3+]** · carretera · **HUECO**

```
6x3'Z3/3' suaves
```

Fila 453 del CSV · trabajo escrito 18' · lo que el extractor ve: 1 segmento (main)

#### 2026-05-14 — 85' planificados — main Z6 **[SIN CALENTAMIENTO ESCRITO]** · cubo (a) · **[Z3+]** · carretera · **HUECO**

```
5x1'Z6/2' suaves
```

Fila 456 del CSV · trabajo escrito 5' · lo que el extractor ve: 1 segmento (main)

#### 2026-05-19 — 108' planificados — main Z4 **[SIN CALENTAMIENTO ESCRITO]** · cubo (a) · **[Z3+]** · carretera · **HUECO**

```
8x3'Z4/3' suaves
```

Fila 461 del CSV · trabajo escrito 24' · lo que el extractor ve: 1 segmento (main)

#### 2026-05-21 — 88' planificados — main Z6 **[SIN CALENTAMIENTO ESCRITO]** · cubo (a) · **[Z3+]** · carretera · **HUECO**

```
6x1'Z6/2' suaves
```

Fila 463 del CSV · trabajo escrito 6' · lo que el extractor ve: 1 segmento (main)

#### 2026-05-26 — 96' planificados — main Z4 **[SIN CALENTAMIENTO ESCRITO]** · cubo (a) · **[Z3+]** · carretera · **HUECO**

```
6x3'Z4/3' suaves
```

Fila 472 del CSV · trabajo escrito 18' · lo que el extractor ve: 1 segmento (main)

#### 2026-05-28 — 82' planificados — main Z6 **[SIN CALENTAMIENTO ESCRITO]** · cubo (a) · **[Z3+]** · carretera · **HUECO**

```
4x1'Z6/2' suaves
```

Fila 476 del CSV · trabajo escrito 4' · lo que el extractor ve: 1 segmento (main)

#### 2026-06-17 — 60' planificados — main Z2 **[SIN CALENTAMIENTO ESCRITO]** · cubo (c) · **[Z2]** · medio dudoso · **HUECO**

```
20' Z2
```

Fila 500 del CSV · trabajo escrito 20' · lo que el extractor ve: 1 segmento (main)

#### 2026-06-23 — 90' planificados — main Z2 **[SIN CALENTAMIENTO ESCRITO]** · cubo (c) · **[Z2]** · carretera · **HUECO**

```
30' Z2
```

Fila 508 del CSV · trabajo escrito 30' · lo que el extractor ve: 1 segmento (main)

#### 2026-06-30 — 85' planificados — main Z2 **[SIN CALENTAMIENTO ESCRITO]** · cubo (c) · **[Z2]** · carretera · **HUECO**

```
20' Z2
```

Fila 519 del CSV · trabajo escrito 20' · lo que el extractor ve: 1 segmento (main)

---

## 3. Qué hay antes, mirado a mano

Revisadas una a una las **39** marcadas como "sin calentamiento escrito",
leyendo el literal completo del CSV y no la salida del extractor.

| Cubo | n | Qué es |
|---|---:|---|
| **(a)** De verdad no hay nada antes del bloque | **30** | El literal empieza directamente por el bloque. No hay prefijo, ni frase, ni ordinal, ni referencia. El extractor no perdió nada. |
| **(b)** Hay algo y el extractor lo perdió | **1** | 2025-11-22 |
| **(c)** Dudoso, que lo juzgue el entrenador | **8** | 2025-11-29 · 2025-12-04 · 2025-12-13 · 2026-04-21 · 2026-04-28 · 2026-06-17 · 2026-06-23 · 2026-06-30 |

### 3.1 El cubo (b) — lo único que el extractor perdió

**2025-11-22**, 150' planificados:

```
2h30' metiendo 20' en sensacion de Z3
```

Aquí sí hay algo antes del bloque, y está escrito: **`2h30'`**, la salida entera.
El entrenador está diciendo "dos horas y media de bici, y dentro le metes 20' en
sensación de Z3". El extractor partió el texto en dos y llamó `main` a los dos
trozos:

```
main >> 2h30' metiendo
main >> 20' en sensacion de Z3
```

Se perdió porque `2h30'` no encaja en ningún patrón de duración del extractor
(solo entiende `N'` y `N"`, no `NhMM`) y porque `metiendo` está en la lista
`KW_PEGA`, que impide cortar después de esa palabra pero no la reconoce como
contenedor. Es **una** sesión de 39. El resto no son fallos de extracción.

### 3.2 El cubo (c) — ocho que no debería decidir un script

| Fecha | Plan | Literal | Por qué es dudoso |
|---|---:|---|---|
| 2025-11-29 | 150' | `metiendo 2x15' en sensacion de Z3` | `metiendo` dice que el bloque va dentro de algo, pero el entrenador no escribe dentro de qué. Sin `2h30'` delante, no es contable. |
| 2025-12-04 | 150' | `metiendo 2x15' en sensacion de Z3` | idem, es la misma sesión repetida |
| 2025-12-13 | 112' | `TEST 20'` | Es un test, no un entreno. ¿Cuenta como día de calidad? Y si cuenta, ¿el protocolo de calentamiento del test es el mismo? |
| 2026-04-21 | 56' | `8x20"Z7 r=1'40` | **Es literalmente la pieza que en otras seis sesiones el extractor llama *activación*.** Aquí, sola, la llama bloque principal. Lo que se está contando como "día de calidad sin calentamiento" es un día cuyo entreno es el propio calentamiento. |
| 2026-04-28 | 56' | `8x20"Z7 r=1'40` | idem |
| 2026-06-17 | 60' | `20' Z2` | El bloque es Z2. No es un día de calidad. |
| 2026-06-23 | 90' | `30' Z2` | idem |
| 2026-06-30 | 85' | `20' Z2` | idem |

### 3.3 El cubo (a) — 30 veces no hay nada, y no es lo mismo en los 30

En 30 de las 39 el extractor tenía razón: el literal empieza por el bloque y
punto. Pero al mirarlas juntas con la duración planificada, se parten limpiamente
en dos familias:

| Familia | n | Plan (mediana) | Minutos planificados que el trabajo escrito NO cubre |
|---|---:|---:|---|
| **El bloque va DENTRO de una salida** (plan > 75') | **23** | 106' | mín 56' · **mediana 82'** · máx 162' |
| **La sesión ES el entreno** (plan ≤ 75') | **7** | 58' | mín 39' · mediana 45' · máx 46' |

Las 23 de la primera familia son sesiones como estas:

```
2026-05-19   108' planificados   8x3'Z4/3' suaves          (24' de trabajo)
2025-12-28   194' planificados   4x8' haciendo relevos en sensacion de Z4   (32')
2026-05-01   124' planificados   2x14'Z3                   (28')
2025-08-16   134' planificados   3x10'Z5/8' acompañando pedales   (30')
```

Ahí **el calentamiento no falta: es la salida**. El entrenador escribe la parte
que hay que ejecutar con precisión y deja el resto al hecho de que se sale a
rodar. Mediana de 82 minutos planificados que no aparecen en el texto — eso no es
un olvido, es el continente. Es exactamente la misma "regla del relleno" que el
inventario documenta en carrera (§1.A.3), pero en bici es mucho más grande.

Las 7 de la segunda familia son las que de verdad merecen la pregunta *"¿y aquí
qué calienta?"*:

```
2026-01-19   42'   3x(6x10"/10")2' suaves                                   (3' de trabajo)
2026-01-26   42'   6x10"/10". 2' suaves 3x20"/20". 2' suaves 6x10"/10". 2' suaves   (3')
2026-02-06   54'   4x2'Z4/2'suaves 4x20"Z7/1'40"                            (10')
2026-02-13   58'   2x6' Z5                                                  (12')
2026-02-16   60'   2x7' Z5                                                  (14')
2026-03-08   65'   5x4' Z5                                                  (20')
2026-03-15   70'   5x5' Z5                                                  (25')
```

Y de esas 7, la del **2026-02-06** se responde sola: tres días después, el
2026-02-09, el entrenador escribe la **misma sesión con el calentamiento delante**:

| Fecha | Plan | Literal |
|---|---:|---|
| 2026-02-06 | 54' | `4x2'Z4/2'suaves 4x20"Z7/1'40"` |
| 2026-02-09 | 56' | `calentamiento 12' Z1 6x2'Z4/2'Z1 + 6x20"Z7/1'40suave"` |

Misma familia, mismo bloque, misma dosis de toque. El 6 de febrero no lo escribió;
el 9 sí. **Eso es la prueba de que el hueco es de escritura, no de práctica** — y
también de que el histórico sí sabe qué se calienta ahí, porque la sesión hermana
lo dice.

### 3.4 La cifra corregida

**El 70 % no es falso, pero no significa lo que parece.**

| Lectura | Cifra |
|---|---|
| Lo que dice el inventario: *"en 39 de 56 días de calidad de ciclismo (70 %) el entrenador no escribe calentamiento"* | **39/56 = 69,6 %** — aritméticamente correcto |
| Quitando los 4 cuyo bloque principal es Z1/Z2 (no son días de calidad) | **36/52 = 69 %** |
| Días de calidad donde **de verdad** no hay nada antes del bloque (cubo a) | **30/52 = 58 %** |
| …de esos, sesiones donde el bloque va dentro de una salida y la salida es el calentamiento | **23** |
| **Días de calidad de bici donde falta un calentamiento que debería estar escrito** | **7 de 52 = 13 %** |

La cifra que hay que llevarse no es 70 %: es **13 %**. Y de esos 7, uno (2026-02-06)
tiene la respuesta escrita en su sesión hermana.

Lo que hay que corregir en `inventario.md` (no lo he tocado, como se pidió):

1. §6.3, primer bullet: *"Días de calidad de bici: 39 de 56 sin nada escrito
   (70 %). El hueco más grande del inventario…"* — el número es correcto pero la
   conclusión no. 23 de esos 39 son bloques dentro de salidas largas donde el
   calentamiento es la propia salida.
2. §9, decisión 3: *"¿qué calienta ahí? El histórico no lo sabe y no lo va a
   saber."* — el histórico sí lo sabe para la mayoría. Sabe que son salidas de
   80-190' con un bloque de 20-35' dentro. La pregunta abierta se reduce a **7
   sesiones de rodillo/corta**, no a 39.
3. §4.D.4, tabla final: la columna "Días de calidad parseables (con bloque
   principal)" hereda el criterio circular de §1.3 de este documento. En bici, 35
   de sus 56 son sesiones de un solo segmento que **no pueden** tener
   calentamiento por construcción.
4. §6.1: *"Ciclismo largo: hueco total. El entrenador no escribe preparación en
   ninguna salida larga de bici. Cero formas."* — cierto, y ahora se sabe por qué:
   en la salida larga la preparación no es una pieza, es el continente.

---

## 4. Propuesta de criterio

**Un día de calidad en bici, para este entrenador, es una sesión con un bloque
prescrito a Z3 o más, o marcado con un código de dureza propio (`RP`, `race
pace`, `PZ6`, `tope`, `al 100%`).** Todo lo demás — Z1, Z2, `paseo`, rodaje sin
bloque — no lo es, aunque el texto tenga estructura de serie.

Tres cambios concretos sobre lo que hay hoy:

**1. La zona manda, no el descarte.** Sustituir `main = lo que no es blando` por
`main = tramo con zona ≥ Z3 o código de dureza`. Hoy un tramo sin zona y sin la
palabra "suave" es bloque principal por defecto, y eso mete `TEST 20'`,
`OPCIONAL` y `2h30' metiendo` en la lista. Efecto en el recuento: **56 → 52**
(salen los cuatro Z2), y `OPCIONAL` deja de ser bloque principal aunque siga
siendo no parseable.

**2. Leer el título de TrainingPeaks.** El entrenador ya escribe la zona ahí:
`Z4/Z5`, `Z6`, `Z8`, `Z4/Z7`, `relevos Z4`, `Z2 (RODILLO)`. En 2 de las 56 el
título es la **única** fuente de zona (`Z8` los 2026-01-19 y 2026-01-26), y hay
**1 sesión de calidad completamente invisible** porque solo tiene título
(2025-11-06, título `Z4`, 90', descripción vacía). Efecto: **52 → 53** días de
calidad, y 5 sesiones dejan de estar "sin zona".

**3. Separar dos cosas que hoy se cuentan juntas: la sesión y el bloque.** El
discriminador real está en los datos y es la duración planificada:

| Duración planificada | n | Con calentamiento escrito | Sin |
|---|---:|---:|---:|
| ≤ 75' (la sesión *es* el entreno) | 23 | **13 (57 %)** | 10 |
| > 75' (el bloque va dentro de una salida) | 33 | 4 (12 %) | **29 (88 %)** |

El corte más limpio del corpus está en **69'** (76,8 % de acierto clasificando
"lleva calentamiento escrito / no lo lleva" solo con la duración). Por debajo, el
entrenador escribe la sesión entera y el calentamiento es una pieza. Por encima,
escribe solo el bloque y el calentamiento es el kilometraje.

Con eso, el catálogo no necesita inventar nada para las salidas largas: para un
día de calidad de bici de más de 75', la preparación **es** rodar hasta el bloque,
y el dato que hay que guardar no es una pieza de calentamiento sino el reparto
"bloque escrito / relleno" — que el corpus sí da: **mediana de 82' de relleno**
sobre 23 sesiones.

Y el hueco real que queda por rellenar a mano se reduce a **una celda**: qué
calienta en las **7** sesiones de ≤75' con bloque duro y nada escrito. Y para esa
celda el corpus ya propone dos candidatas suyas, escritas por él, en esas mismas
semanas:

| Forma | n | Contexto |
|---|---:|---|
| `20' Z1` (+ `calentamiento 20' Z1`, `15' Z1`, `12' Z1`, `30' Z1`) | 12 | preparación de bici en sesión corta |
| `Nx20"Z7/1'40suave"` (N = 4·6·8·12) | 7 | activación de bici, siempre pegada a la anterior |

---

## 5. Cómo se ha contado

Todo reproducible. Scripts de usar y tirar en
`%TEMP%\claude\C--Users-migue-Desktop-entrenos-online\<sesión>\scratchpad\`
(`a1.js`-`a10.js`, `gen2.js`).

| Fichero | Para qué |
|---|---|
| `historico-tp\y2526\workouts.csv` | **Fuente de verdad de los literales.** Columnas `Title`, `WorkoutType`, `WorkoutDescription`, `PlannedDuration`, `WorkoutDay`, `CoachComments` |
| `historico-tp\extraccion\y2526\sesiones.json` | Flags `no_parseable`, `hay_bloque_principal`, `roles`, `zona_main`, `segmentos_debug` |
| `historico-tp\extraccion\y2526\extraer.js` | El criterio: líneas 249-258 (`esBlando`), 279-285 (asignación de roles), 352 (`hay_bloque_principal`) |
| `historico-tp\extraccion\y2526\contadores.json` | El embudo (150 filas Bike, 83 sin descripción) |
| `historico-tp\analisis-zona-calentamiento\ciclismo\informe.md` | §1.5, la cifra 33/34 = 97 % y su denominador superviviente |

**Verificación de literales**: los 67 literales de bici de `sesiones.json` se
cotejaron carácter a carácter contra `WorkoutDescription` del CSV, casando por
número de fila y fecha. 67 ok, 0 discrepancias.

**`trabajo escrito`**: se recorre el literal normalizando solo comillas
tipográficas (`'`→`'`, `"`→`"`) y `×`→`x`. Se expanden multiplicadores `Nx` y
paréntesis. Un token de duración cuenta como **descanso** si va precedido de `/`
o de `r=` / `r'=`, o si le siguen (≤14 caracteres) `suave`, `Z1`, `acompañando` o
`bajada`; en otro caso cuenta como trabajo.

**Lo que NO es contable, y se declara como tal:**

| Magnitud | Por qué no |
|---|---|
| Duración total escrita (trabajo + descansos) | Los descansos dentro de un multiplicador (`6x3'Z3/3' suaves`) se cuentan una vez, no seis. Por eso este documento publica **trabajo** y **plan**, y nunca la resta exacta |
| `2h30'` de la sesión 2025-11-22 | El parser solo entiende `N'` y `N"`. Marcado en la ficha |
| El `40"` de `4x20"Z7/1'40"` del 2026-02-06 | Sin la palabra `suave` detrás, cuenta como trabajo. Sobreestima esa sesión en 40" |
| Lo que hace el atleta en los 82' de mediana no escritos | El entrenador no lo escribe. Se sabe **cuánto** (plan − trabajo), no **qué** |
| Si el bloque de las 83 sesiones sin descripción era duro | Solo 1 de las 83 lo declara, y en el título (`Z4`, 2025-11-06) |
