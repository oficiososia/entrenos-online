# El mapa del catálogo: qué cabe y qué se enseña

> **Fechado el 2026-09-21.** Todo lo que sigue está **medido en la pantalla
> real** con el arnés autenticado (`tests/.auth/coach.json`, Chromium, dev
> server en 3000) y **en la base** (SELECT, contrastado con `count(*)`). Las
> cifras que no se pudieron medir se dicen como tales.
>
> Boceto: [`mapa-del-catalogo-boceto.html`](./mapa-del-catalogo-boceto.html)
> — ábrelo en el navegador, tiene el ANTES y el DESPUÉS con datos reales.

El encargo venía con un diagnóstico: *«tenemos muy poca parte de la pantalla
utilizable»*, y una causa sospechada —las casillas vacías— y luego una segunda
—el marco vertical—. **Al medir, la causa es una tercera**, y las dos primeras
resultan ser: una, falsa del todo; la otra, verdadera pero solo en una de las
tres pantallas. Esto lo cuenta la sección 1 antes que nada, porque cambia qué
hay que construir.

---

## 1 · Las tres cosas que la medición desmiente

### 1.1 · Esconder las casillas vacías no recupera NI UN PÍXEL

El encargo dice: *«Una coordenada VACÍA ocupa lo mismo que una llena — unos
230 px»*. Medido:

| | alto real (1900×1010) |
|---|---|
| coordenada llena | **114 px** |
| coordenada vacía | **56 px** (ya está de-enfatizada) |
| **la FILA que las contiene** | **115 px** |

Una fila de tabla mide lo que mide **su celda más alta**. Y las ocho filas de
zona tienen al menos una coordenada llena — en **las tres disciplinas**:

```
natación  Z1:2  Z2:1  Z3:1  Z4:2  Z5:1  Z6:4  Z7:2  Z8:2   → 15 llenas
ciclismo  Z1:1  Z2:2  Z3:1  Z4:2  Z5:1  Z6:3  Z7:2  Z8:2   → 14 llenas
carrera   Z1:2  Z2:2  Z3:2  Z4:4  Z5:4  Z6:4  Z7:3  Z8:2   → 23 llenas
```

**Cero filas totalmente vacías, de 24 filas en las tres disciplinas.** Por
tanto: colapsar, esconder o encoger las 25 coordenadas vacías de natación
devuelve **0 px de alto**. Quien manda en el alto de la fila es la coordenada
LLENA, siempre.

> Esto no quiere decir que el tratamiento de lo vacío dé igual — sigue siendo
> información, y se trata en cada opción. Quiere decir que **no es la palanca
> del espacio**.

### 1.2 · El mapa nunca ha tenido un problema de ANCHO

*«En una pantalla de 1900 px caben 3 zonas: 15 de 40»*. Medido, las cinco
columnas de objetivo caben enteras **en los tres anchos** (6/6 columnas
visibles siempre, cero scroll horizontal):

| ancho | ancho de columna | columnas visibles | zonas sin scroll | **coordenadas** |
|---|---|---|---|---|
| 1280×800 | 187 px | 5 de 5 | **3 de 8** | **15 de 40** |
| 1440×900 | 219 px | 5 de 5 | **4 de 8** | **20 de 40** |
| 1900×1010 | 311 px | 5 de 5 | **6 de 8** | **30 de 40** |

El «15 de 40» es exacto — pero es la cifra de **1280×800**, no la de 1900. Lo
que corta es **el alto, y solo el alto**.

### 1.3 · El marco es el problema de la pantalla de COORDENADA, no del mapa

Marco vertical (todo lo que hay encima del contenido) medido de las tres
pantallas:

| pantalla | 1280×800 | 1440×900 | 1900×1010 |
|---|---|---|---|
| Mapa | 282 px (**38 %** con el pie) | 276 px (33 %) | 242 px (**26 %**) |
| Hoja completa | 288 px (45 %) | 282 px (39 %) | 248 px (30 %) |
| **Coordenada** | **400 px (50 %)** | 366 px (41 %) | 332 px (**33 %**) |

La estimación del encargo para la coordenada (595 px, 59 %) **no sale en
ninguno de los tres tamaños** — sale 332 px a 1900 y 400 px a 1280. Pero la
dirección es la correcta, y empeora cuanto más estrecha es la pantalla.

Y aquí está lo que decide el trabajo: **adelgazar el marco casi no mueve el
mapa.** Si al mapa le quitáramos 72 px de marco a 1900 (todo el bloque de
título y el contador), pasaría de 750 a 822 px de contenido — y como la fila
mide 115 px, seguirían cabiendo **6 zonas**: 7 × 115 = 805 px no entra en
785 px útiles. **La fila es demasiado alta para que el marco importe.**

> **Conclusión, y es lo que parte el encargo en dos trabajos distintos:**
> · En el **mapa**, la palanca es **la casilla**. El marco no.
> · En la **coordenada**, la palanca es **el marco**. La casilla ya está bien
>   —enseña su notación— y no se toca.

---

## 2 · Dónde se va el alto, banda por banda

### 2.1 · El marco, medido (1900 / 1280)

| banda | mapa | coordenada | qué es |
|---|---|---|---|
| barra superior de la app (migaja · buscador · usuario) | 56 / 56 | 56 / 56 | navegación |
| barra de biblioteca (tipos · disciplinas · Nuevo) | 51 / **91** | 51 / **91** | navegación |
| «← Catálogo de Natación» | — | 30 / 30 | navegación (**repetida**) |
| título (`Catálogo` · `Z6 Progresión…`) | 86 / 86 | 35 / 35 | navegación |
| contador `15/40 coordenadas · 136/400 niveles` | 32 / 32 | — | dato |
| `LA MATRIZ DE N10` + selector de nivel | — | 28 / 28 | navegación |
| la frase de N10 + botón «Bajar N10» | — | 28 / **56** | **acción** |
| `Ficha de N10 · Hablar · Vaciar N10` | — | 28 / 28 | **acción** |
| `Progresiones guardadas · Ninguna · + Nueva` | — | 30 / 30 | **acción** |
| separaciones y bordes | 17 / 17 | 46 / 46 | — |
| **total sobre el contenido** | **242 / 282** | **332 / 400** | |

**La barra de biblioteca se parte en dos renglones por debajo de ~1500 px**
(51 px → 91 px). No es que «Gimnasio no quepa»: es que la fila entera lleva
`flex-wrap` y ya hay un comentario en `library-topbar.tsx` avisando de que a
1280 iba justa. A 1900 es un solo renglón.

### 2.2 · La repetición, contada

En la pantalla de coordenada, **dónde estás se dice cuatro veces** en 190 px:

1. migaja: `Biblioteca › Coordenada › Natación › Z6 › Progresión`
2. enlace: `← Catálogo de Natación`
3. título: `[Z6]` `Progresión a máximo volumen de zona`
4. rótulo: `LA MATRIZ DE N10`

Las bandas 2 y 3 son **dos franjas horizontales para decir lo que la migaja ya
dice entero**. Y `N10` aparece **seis veces** en 90 px verticales: en el rótulo,
en el selector (el 10 resaltado), en la frase, en «Bajar N10 a todos los
niveles», en «Ficha de N10» y en «Vaciar N10».

En el mapa la repetición es menor pero existe: la migaja dice `Biblioteca`, la
pestaña activa dice `Bloques`, la píldora activa dice `Natación` y el `<h1>`
dice `Catálogo`.

### 2.3 · Y hay repetición DENTRO de la casilla

Esto no estaba en el encargo y es la mitad del hallazgo. La línea más alta de
la casilla (19 px, la que manda en el alto de toda la fila) es el **nombre**. Y
el nombre real existe solo en el **33,1 %** de los bloques (166 de 502). En el
resto, la casilla pinta la coordenada en palabras — en cursiva y gris:

```
Z3 · Activar y recuperar        ← la fila ya dice Z3, la columna ya dice Activar
Z4 · Habilidad de mantener      ← ídem
Z5 · Habilidad de mantener      ← ídem
Z6 · Activar y recuperar        ← ídem
Z7 · Desarrollo                 ← ídem
Z8 · Desarrollo                 ← ídem
```

En natación, **6 de las 8 filas están dimensionadas por una línea que no dice
nada que la cabecera de fila y la de columna no digan ya**.

### 2.4 · Anatomía de la casilla llena (1900 × 1010)

```
┌ p-3 arriba ──────────────────────────── 12 px
│ nombre                                  19 px   ← 2 de cada 3 veces, la coordenada otra vez
│ (gap)                                    8 px
│ 1500 m → 3000 m                         16 px
│ (gap)                                    8 px
│ ▮▮▮▮▮▮▮▮▮▮ 10/10                        16 px
│ (gap)                                    8 px
│ sin variantes · propuesto por la IA      15 px
└ p-3 abajo ───────────────────────────── 12 px
                                     TOTAL 114 px
```

**66 px de tinta, 48 px de aire (42 %).** Y de los 66, tres de las cuatro
líneas son **cifras derivadas**; la cuarta es el nombre, que dos de cada tres
veces es la coordenada. **La notación del entrenador ocupa 0 px.**

---

## 3 · Qué dato EXISTE y no llega a la pantalla

Medido en base (SELECT, contrastado con `count(*)`; 502 bloques, 3.416
peldaños, 1:1 con `workouts`).

### 3.1 · Su notación cabe. Ésta es la cifra que decide el diseño

Longitud de `workouts.description` — la notación con la que él escribe:

| | mín | mediana | p75 | p90 | **máx** |
|---|---|---|---|---|---|
| carrera (1.898) | 5 | 17 | 26 | 37 | 62 |
| ciclismo (750) | 14 | 31 | 46 | 52 | 76 |
| natación (768) | 9 | 34 | 40 | 52 | 72 |
| **total (3.416)** | **5** | **23** | 35 | 47 | **76** |

**83,3 % ≤ 40 caracteres. CERO por encima de 80 en todo el catálogo.** Su
notación no es prosa: es una fórmula. Una línea de una casilla de 311 px
(1900) entra ~50 caracteres; una de 187 px (1280), ~30.

**El peldaño más largo de las tres disciplinas mide 76 caracteres.** Es decir:
lo que el mapa lleva cuatro meses sin enseñar **siempre cupo en una línea**.

### 3.2 · Los datos que están en la fila y no se pintan

Ordenados por cobertura:

| dato | cobertura | ¿lo enseña el mapa? |
|---|---|---|
| métricas del peldaño (`hardness`, `density`, `continuity`, `pieces`, `zone_amount`, `recovery_amount`) | **100 %** (3.416) | **no** |
| `family_id` — qué coordenadas son hermanas | 77,3 % (43 familias) | **no** |
| `progression_mechanic` + `hardness_span` | 67,1 % (337) | **no** |
| **`progression_semantics.perilla`** — la frase escrita que dice QUÉ HACE la progresión | **65,5 %** (329, 215 frases distintas) | **no** |
| `flags` de honestidad (`serie_identica_niveles` marca **157**) | 221 coordenadas | **no** (hay un aviso propio que lo duplica peor) |
| `name` / `notes` — 110 anotaciones suyas de verdad | 33,1 % | solo el nombre |
| **la notación del peldaño** | **100 %** | **no** |
| `colgadas` | **0 filas en toda la base** | **sí — insignia muerta** |
| `level_locked` | **0 de 502** | **sí — insignia muerta** |

Dos insignias ocupan sitio para no pintarse nunca. Y la más cara de todas las
ausencias es `perilla`: 329 coordenadas llevan una frase escrita como *«suma
repeticiones al mismo 50/30″: 6→8→10→12→14; cuando revienta, crece la pieza»* —
y la casilla enseña `10/10` en su lugar. (Media 127 caracteres: **no cabe** en
una casilla del mapa. Su sitio es el `title` o la pantalla de coordenada.)

### 3.3 · Lo que él ve hoy vs. lo que podría ver — con datos reales

Natación, las 15 coordenadas con contenido. Columna izquierda: lo que pinta el
mapa hoy. Derecha: el arco de la matriz del nivel canónico, en su notación,
tal cual está en la base.

| coordenada | hoy | su notación (N10) |
|---|---|---|
| Z1 · Activar | `1500 m → 3000 m` | `3000m continuo Z1` |
| Z1 · Progresión | `2400 m → 4800 m` | `4800m continuo Z1` |
| Z2 · Desarrollo | `1200 m → 2800 m` | `7x200/20" BR PA Z2 7x200/20" Z2` |
| Z3 · Activar | `600 m → 1400 m` | `14x100Z3 c/1'30"` |
| Z4 · Habilidad | `475 m → 1900 m` | `1900m continuo Z4` |
| Z4 · Progresión | `475 m → 1900 m` | `1900m continuo Z4` |
| Z5 · Habilidad | `2001 m` | `4x50/15" + 6x200/100Z1 + 12x100/50 Z1. (95%RZ6)` → `4x50/15" + 6x400 95%RZ6 r=100Z1` |
| Z6 · Activar | `850 m → 1500 m` | `3x(10x50Z6 C/1') R=200Z1` → `3x(5x100Z6 C/1'45)R=200Z1` |
| Z6 · Habilidad | `1250 m → 1800 m` | `3x(200Z6 r=100Z1 + 8x50 Z6 C/1')R=200Z1` → `6x300 Z6 r'=2'30 o 100 Z1` |
| Z6 · Progresión | `300 m → 700 m` | `14x50/30" Z6` → `7x200/90"Z6` |
| Z6 · Mantenimiento | `75 m → 1150 m` | `6x50Z6 C/1' R=150Z1 + …` → `3x(3x100Z6 C/1'45)R=300Z1` |
| Z7 · Desarrollo | `300 m → 1000 m` | `2x(10x50 c/1') R';3' o 200Z1` → `9x100 Z7 c/4'` |
| Z7 · Mantenimiento | — | `2x(5x50 c/1')r';200Z1` → `4x100z7 c/4'` |
| Z8 · Desarrollo | `300 m → 400 m` | `4x(4x25/5"Z8)/10' o 600Z1` → `3x(3x75 c/2:45 Z8 + 600 remadas…` |
| Z8 · Mantenimiento | — | `8x25 c/1'` → `3x75 c/2:45 Z8` |

Obsérvese la fila Z4: hoy dice `475 m → 1900 m` en **Habilidad** y **Progresión**
— las dos exactamente igual. Con su notación las dos dicen `1900m continuo Z4`,
que es la verdad incómoda: **son la misma cosa escrita dos veces**. El rango de
volumen lo tapaba; su notación lo enseña.

---

## 4 · Las tres opciones

Presupuesto de alto para las filas (contenido menos la cabecera de 37 px):

| | 1280×800 | 1440×900 | 1900×1010 |
|---|---|---|---|
| alto disponible para 8 filas | 463 px | 569 px | 713 px |
| **alto máximo de fila para que entren las 8** | **57 px** | **71 px** | **89 px** |
| alto de fila HOY | 131 px | 125 px | 115 px |

### Opción A — «Solo el marco»

Adelgazar el marco de las tres pantallas y no tocar la casilla: fundir el
contador en la fila del título, fundir el enlace «← Catálogo» con el título de
la coordenada, y evitar que la barra de biblioteca se parta a 1280.

| | coordenadas visibles | filas de matriz (coordenada) |
|---|---|---|
| 1280 | 15 → **20** (4 zonas) | 3 → **4** |
| 1440 | 20 → **20** (4 zonas) | 3 → **4** |
| 1900 | 30 → **30** (6 zonas) | 5 → **6** |

- **Qué lleva la casilla:** lo mismo que hoy.
- **Qué se sacrifica:** nada.
- **Lo vacío:** igual que hoy.
- **Veredicto:** **a 1900 el mapa no mejora NADA** (7 filas de 115 px no entran
  en 785 px). Arregla la pantalla de coordenada y no arregla el mapa. Y no
  responde a *«sin info real de lo que hay dentro»*: sigue sin enseñarse ni un
  peldaño.

### Opción B — «La casilla de dos renglones» ← **recomendada**

No tocar el marco del mapa. Rehacer la casilla para que quepan **las 40
coordenadas en los tres anchos** y que la línea principal sea **su notación**.

```
┌ p-2 ──────────────────────────────────── 8 px
│ 14x50/30" Z6 → 7x200/90"Z6              16 px   ← SU NOTACIÓN (mono)
│ (gap)                                    3 px
│ ▮▮▮▮▮▮▮▮▮▮ 10/10 · sin variantes · …    15 px   ← estado de la escalera
└ p-2 ──────────────────────────────────── 8 px
                                     TOTAL 50 px
```

| | coordenadas visibles | alto de fila |
|---|---|---|
| 1280 | 15 → **40 de 40** | 131 → ~51 px |
| 1440 | 20 → **40 de 40** | 125 → ~51 px |
| 1900 | 30 → **40 de 40** | 115 → ~51 px |

- **Qué lleva la casilla:**
  1. **Renglón 1** — el arco de la matriz del nivel canónico en su notación:
     primer peldaño `→` último. Cuando la escalera no progresa (un solo peldaño
     o todos iguales), el texto una vez. Mono, color de primer plano. El texto
     íntegro, en el `title`.
  2. **Renglón 2** — los diez puntos + `10/10` anclados a la izquierda (ancho
     fijo, nunca se recortan: alinean en columna), y a continuación, truncando
     por la derecha: **los avisos primero** (`sin variantes`, `N propuestos por
     la IA`, `peldaños repetidos`), luego el rango de volumen, luego el nombre
     real si lo hay.
- **Qué se sacrifica:**
  - **El nombre baja de rango.** Pasa de ser la línea principal a ser lo último
    del renglón 2, y a 1280 se truncará casi siempre. Es una pérdida aceptable
    porque **dos de cada tres nombres son la coordenada repetida** (§2.3) y
    porque el renglón 1 dice mejor lo que el nombre decía (`3000m continuo Z1`
    contra `Natación suave (recuperación)`).
  - **El rango de volumen pierde sitio** a anchos estrechos. Sigue en el
    `title` y entero en la pantalla de coordenada.
  - **A 1280 el renglón 2 trunca.** El `title` lleva todo.
- **Lo vacío:** la coordenada vacía sigue diciendo `+ Vacía`, sigue siendo un
  enlace y sigue ocupando su sitio en la rejilla — **el hueco se sigue viendo
  como hueco**. Lo que cambia es que ahora se ven **los 25 huecos a la vez**,
  que es justo para lo que existe el mapa. (Recordatorio de §1.1: encogerla no
  aporta px; se encoge por coherencia, no por espacio.)
- **Qué NO se toca:** las señales de procedencia, los cascarones y los avisos
  de escalera siguen todos, con su color y su `title`.

### Opción C — «Las dos cosas»

Opción B en el mapa + el adelgazamiento de marco de la opción A en las tres
pantallas.

| | coordenadas visibles | filas de matriz (coordenada) |
|---|---|---|
| 1280 | 15 → **40 de 40** | 3 → **4** |
| 1440 | 20 → **40 de 40** | 3 → **4** |
| 1900 | 30 → **40 de 40** | 5 → **6** |

- **Qué se sacrifica:** lo de B, más el enlace «← Catálogo de Natación» como
  banda propia (se funde en la línea del título; la migaja ya lo dice) y la fila
  suelta de `Ficha · Hablar · Vaciar` (se funde con la del rótulo y el selector).
- **Lo que NO puede desaparecer y no desaparece:** la frase de N10 («los de
  debajo salen de él, y lo que hayas escrito tú se queda») **se queda en su
  renglón, pegada al botón que explica**. Cambia de sitio en la pantalla, no de
  texto ni de vecino.

---

## 5 · Recomendación: **la C, construyendo primero la B**

**La B es la que responde a lo que él dijo**, y es la única que mueve el mapa:
lleva las 40 coordenadas a la pantalla en los tres anchos, y pone **su
notación** donde hoy hay una cifra derivada. La A sola no mejora el mapa a 1900
(0 zonas ganadas) y deja intacto el *«sin info real de lo que hay dentro»*.

El marco (la parte A) se construye **solo donde se ha medido que es la
palanca**: la pantalla de coordenada, y limitándose a **lo que se dice dos
veces**, que es gratis quitar. En el mapa el marco se deja como está: quitarle
72 px no le añade ni una zona y sí quitaría el contador, que él lee.

### Lo que NO se hace, y por qué

- **No se toca la hoja completa.** Su marco (248–288 px) es prácticamente el
  del mapa, y su fila mide 48 px: ya entran 14 filas a 1900. No es donde
  aprieta.
- **No se toca la barra de biblioteca** aunque se parta en dos renglones a
  ≤1440 (91 px en vez de 51). Recortarla exige tocar etiquetas —«Vueltas a la
  calma»— y **el vocabulario de esa fila no se toca sin él**. Queda anotado
  como el siguiente recorte disponible: vale 40 px en los dos anchos
  estrechos, en las tres pantallas a la vez.
- **No se renombra el cuadrito.** Este diseño **no necesita nombrarlo**: no
  añade ninguna etiqueta nueva a la pantalla. Las palabras del contador
  —«coordenadas», «niveles»— y las del subtítulo se quedan exactamente como
  están. (`casilla` sigue siendo la palabra del código y «celda» sigue
  bloqueada: ver `docs/biblioteca/VOCABULARIO.md`.)
- **No se retiran las dos insignias muertas** (`colgadas`, `level_locked`) en
  este paso. Están medidas a 0 filas hoy, pero retirarlas es una decisión sobre
  el modelo, no sobre el espacio, y no cuesta píxeles porque nunca se pintan.
  Anotado para su decisión.

---

## 6 · Cómo se comprueba

Capturas del antes y del después en 1280×800, 1440×900 y 1900×1010, de las tres
pantallas, con el arnés autenticado. La cifra que decide es una: **cuántas de
las 40 coordenadas se ven sin mover la rueda, y cuántas filas de matriz caben
en la pantalla de coordenada.**

---

## 7 · Lo construido, y lo medido después

Construido el 2026-09-21: la **opción C** — la casilla nueva del mapa (B) más
el recorte de lo repetido en la pantalla de coordenada (la parte de A que se
midió que era la palanca).

**Ficheros:** `lib/library/catalog-map.ts` (la muestra, con sus pruebas),
`components/library/catalog-map.tsx` (la casilla de dos renglones),
`components/library/cell-levels-screen.tsx` (las dos bandas fundidas en una y
la fila de puertas del nivel fundida con el rótulo).

### El mapa

| | 1280×800 | 1440×900 | 1900×1010 |
|---|---|---|---|
| alto de fila | 131 → **50 px** | 125 → **50 px** | 115 → **50 px** |
| zonas sin scroll | 3 → **8 de 8** | 4 → **8 de 8** | 6 → **8 de 8** |
| **coordenadas a la vista** | 15 → **40 de 40** | 20 → **40 de 40** | 30 → **40 de 40** |
| ¿hay barra de scroll? | sí | sí | sí → **no** |
| peldaños suyos en pantalla | 0 → **15** (natación) · 0 → **23** (carrera) | | |

Idéntico en natación y en carrera. El marco del mapa **no se tocó**: sigue en
242 / 276 / 282 px.

### La pantalla de coordenada

| | 1280×800 | 1440×900 | 1900×1010 |
|---|---|---|---|
| marco vertical | 400 → **338 px** | 366 → **304 px** | 332 → **270 px** |
| % de la pantalla que es marco | 50 % → **42 %** | 41 % → **34 %** | 33 % → **27 %** |
| **filas de matriz a la vista** | 3 → **3** | 3 → **4** | 5 → **6** |

A 1280 el marco baja 62 px y **aun así no entra una cuarta fila**: la fila de
matriz mide ahí 137 px (la notación se parte en dos líneas en una columna de
125 px), y harían falta otros 86 px. Los únicos 40 px que quedan sobre la mesa
son los del segundo renglón de la barra de biblioteca, y ésos no se tocan sin
él. **Se dice tal cual porque es la cifra que él va a mirar.**

### Lo que se comprobó, no solo se supuso

- `npx tsc --noEmit` limpio y **8.812 pruebas en verde**. La única roja es
  `lib/knowledge/chunker.test.ts`, que ya venía rota y no es de esto.
- Las tres pantallas abiertas **en el navegador con el arnés autenticado**, en
  los tres tamaños, las tres con 200 (no 500).
- **No hay recorte mudo**: medido `scrollWidth` contra `clientWidth` en las
  tres; el mapa no desborda en ninguna dirección a ningún ancho, y la matriz de
  la coordenada sigue teniendo su barra (`scrollHeight` 1.515 contra
  `clientHeight` 741 a 1900, y la rueda la mueve).
- Ninguna caja de la casilla usa margen automático para estirarse, y la tabla
  mantiene `table-fixed` con sus anchos: las dos trampas conocidas de rejilla
  quedan fuera por construcción.

### Lo que queda anotado para él

1. **El segundo renglón de la barra de biblioteca** vale 40 px en las tres
   pantallas a la vez, a 1280 y 1440. Exige tocar etiquetas suyas.
2. **Dos insignias nunca se pintan**: `colgadas` (0 filas en toda la base) y
   `level_locked` (0 de 502). No cuestan píxeles, pero son código vivo que
   describe algo que no existe.
3. **`progression_semantics.perilla`** — 329 coordenadas con una frase escrita
   que dice qué hace la progresión — sigue sin verse en el mapa. No cabe en una
   casilla (media 127 caracteres), pero cabría en el `title` o en la pantalla de
   coordenada, y `ProgressionKnobLine` ya existe para pintarla.
4. **Carrera Z4·Habilidad y Z4·Progresión son el mismo texto** (`1900m continuo
   Z4` las dos, y en natación igual). El mapa nuevo lo enseña; el viejo lo
   tapaba detrás de dos rangos de volumen idénticos.
