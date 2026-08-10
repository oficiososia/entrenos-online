# Inventario de calentamientos reales del entrenador — temporada 2025-26

> **Qué es esto.** El censo completo y auditable de lo que el entrenador escribe
> de verdad antes (y después) del bloque principal, contado sobre su histórico de
> TrainingPeaks. No propone nada: cuenta. Es el paso previo a diseñar los
> calentamientos por nivel N1-N10.
>
> **Corpus**: temporada 2025-26 (`historico-tp\extraccion\y2526\`), 274 sesiones
> de nado/bici/carrera con descripción, 289 segmentos de calentamiento con
> literal verificado. 2024-25 entra **solo** en la sección de contraste.
>
> **Toda cifra de este documento sale de contar el corpus.** Los filtros exactos
> están en §"Cómo se ha contado". Los literales van **sin normalizar**, en el
> castellano del entrenador. Ningún dato personal de atleta aparece aquí.
>
> Fecha del recuento: 2026-08-10.

---

## 0. Corrección de partida: el esquema real no es el que dice el encargo

El encargo pedía alinear las columnas con las migraciones `20260805190000`
(split preparación/activación + `size_band`) y `20260805200000`
(`activation_regime`). **El esquema real ha seguido moviéndose desde entonces y
gana el esquema real.** Lo que hay hoy en `supabase/migrations/`:

| Migración | Qué hizo | Estado hoy |
|---|---|---|
| `20260805190000_split_warmup_into_preparation_and_activation.sql` | `piece_kind` admite `preparation`/`activation`; crea `activation_zone_band` y `size_band` | **`size_band` vive**; `activation_zone_band` ya no |
| `20260805200000_activation_by_regime_not_zone.sql` | tira `activation_zone_band`, crea `activation_regime` (`sostenido`/`maximo`/NULL) | **revertida** |
| `20260806090000_drop_activation_regime.sql` | tira `activation_regime` sin migrar datos (0 filas) | **vigente** |
| `20260806100000_seed_piezas_calentamiento_2526.sql` | siembra **46 piezas** (`preparation` + `activation`) extraídas de esta misma temporada | **vigente** |

Consecuencias para este inventario, y son dos gordas:

1. **`activation_regime` no existe.** La activación no tiene hoy ningún eje
   intrínseco en la tabla: una activación es, simplemente, una pieza de una
   disciplina. La Tabla B se publica igualmente por régimen porque el encargo la
   pide, pero con una advertencia que hay que leer entera (§2.0): **el régimen
   no es contable de forma independiente sobre 2025-26**.
2. **La app ya no está vacía de calentamientos.** El encargo dice "ahora mismo
   la app no tiene calentamientos poblados"; la migración `20260806100000`
   siembra 46 piezas. Este inventario es, en la práctica, **el censo total del
   que esas 46 son un subconjunto** — el subconjunto "escrito más de una vez".
   No se ha comprobado contra la base de datos en vivo si la migración está
   aplicada (el MCP de Supabase de esta sesión no está autenticado): **eso hay
   que verificarlo antes de sembrar nada más**, o se duplicará.

El único eje que los datos sostienen y que sobrevive en la tabla es `size_band`
(`corto` / `medio` / `largo`), y solo en `preparation` / `warmup`.

### 0.1 Una discrepancia en cómo se calculó `size_band` en la siembra

La columna está comentada en el esquema como *"Tamaño de **sesión** al que sirve
esta preparación"*. Pero los valores sembrados en `20260806100000` se derivaron
del tamaño de la **pieza**, no del de la sesión (`800 m → medio`, `20' → medio`).
No son lo mismo, y no coinciden: cruzando ambos criterios sobre los mismos 147
segmentos de preparación, sale esto.

| Disciplina | Por tamaño de **pieza** (criterio sembrado) | Por tamaño de **sesión** (criterio del comentario) |
|---|---|---|
| natación | corto 34 · medio 45 · largo 4 | corto 27 · medio 31 · largo 25 |
| ciclismo | corto 10 · medio 9 · sin dato 3 | corto 16 · medio 6 · largo 0 |
| carrera | corto 9 · medio 27 · largo 2 · sin dato 4 | corto 14 · medio 15 · largo 13 |

Las dos lecturas dan repartos distintos y **la primera decisión del entrenador**
es cuál de las dos es la buena (§"Decisiones"). En las tablas de abajo se dan
**las dos columnas** para que no haya que volver a contar.

---

## 1. Tabla A — Preparación

147 segmentos, 70 formas distintas. Ordenado por frecuencia dentro de cada
disciplina. `%` = sobre los segmentos de preparación de esa disciplina.
`banda pieza` = por el tamaño del propio tramo. `banda sesión` = por el tamaño
de la sesión que lo contiene (moda; se listan todas si hay empate de contexto).

### 1.A.1 Natación — 83 segmentos, 47 formas

**Ninguna forma domina**: la más repetida sale 5 veces (6,0 %). En nado el
calentamiento *es* la sesión, y la sesión entera se copia como plantilla y se
repite unas semanas. Eso explica la cola larga: 28 de las 47 formas aparecen
una sola vez.

| Literal | Volumen | n | % | Banda pieza | Banda sesión | Primera → última |
|---|---:|---:|---:|---|---|---|
| `8x50/10" 1 Z1 - 1 25M25Z1` | 400 m | 5 | 6,0 | corto | medio (4) / corto (1) | 2025-07-07 → 2025-09-01 |
| `4x100/10". 75Z1-25DESC` | 400 m | 5 | 6,0 | corto | medio (4) / corto (1) | 2025-07-07 → 2025-09-01 |
| `4x200/15" 50Z2-150Z1. saltando estimulo` | 800 m | 5 | 6,0 | medio | medio (4) / corto (1) | 2025-07-07 → 2025-09-01 |
| `12x50/10". 1 Z1 - 1 PROG Z2` | 600 m | 3 | 3,6 | medio | largo (2) / corto (1) | 2025-07-01 → 2025-09-02 |
| `4x100/15" Z1` | 400 m | 3 | 3,6 | corto | corto | 2025-07-28 → 2025-08-11 |
| `400/20"AL 25PN ESP - 75 Z1` | 400 m | 3 | 3,6 | corto | corto | 2025-07-28 → 2025-08-11 |
| `4x150/10" 50Z1-25 DESC-50Z1-25ESP` | 600 m | 3 | 3,6 | medio | largo | 2025-12-23 → 2026-01-08 |
| `800/20" AL PA Z1` | 800 m | 3 | 3,6 | medio | largo | 2025-12-23 → 2026-01-08 |
| `2x 200 5CLPROG-5CLZ1` | 400 m | 3 | 3,6 | corto | largo | 2025-12-23 → 2026-01-08 |
| `4x200/10" TUBO BR pa 75Z1-25 MAX DESL.` | 800 m | 3 | 3,6 | medio | medio | 2025-12-26 → 2026-01-09 |
| `3x 4x75/10" 25PM LAT 25GAMBRILL 25ROCE AGUA` | 900 m | 3 | 3,6 | medio | medio | 2025-12-26 → 2026-01-09 |
| `600 AL VLM` | 600 m | 2 | 2,4 | medio | largo | 2025-07-01 → 2025-07-08 |
| `1000 variando entre pies y tecnica nado Z1.` | 1000 m | 2 | 2,4 | largo | medio | 2025-07-09 → 2025-09-03 |
| `4x200/15" br tubo pa (25 rem - 25 prog)` | 800 m | 2 | 2,4 | medio | medio | 2025-07-09 → 2025-09-03 |
| `12x75/10" 6/Z1 6/25Z1-25Z2-25Z1 pa` | 900 m | 2 | 2,4 | medio | corto | 2025-07-10 → 2025-09-04 |
| `6x100/10" 1. Z1 1. puños-ok-manos-prog` | 600 m | 2 | 2,4 | medio | corto | 2025-08-01 → 2025-08-08 |
| `4x150/10" 50Z1 - 25DESC` | 600 m | 2 | 2,4 | medio | corto | 2025-08-19 → 2025-08-26 |
| `400/20" TUBO PA Z1` | 400 m | 2 | 2,4 | corto | corto | 2025-08-19 → 2025-08-26 |
| `8x100/10" AL 1º 75Z1 25 ESP 2º 75Z1 25 PN ESP` | 800 m | 2 | 2,4 | medio | largo | 2025-12-29 → 2026-01-05 |
| `12x100/10" 4/ 25Z1 25DESC 50Z1 4/ 25 PN 25 Z1 4/ 25M - 25 ESP- 50 Z1` | 1200 m | 1 | 1,2 | largo | largo | 2025-07-02 |
| `2x 4x100/10" tca. puños-ok-manos-progresivo` | 800 m | 1 | 1,2 | medio | largo | 2025-07-02 |
| `4x300/20" 1º Z1 2º 25 DESC - 75 Z1 3º 25 PN ESP - 75 Z1 4º 100 EST - 200 PROG Z2` | 1200 m | 1 | 1,2 | largo | corto | 2025-07-04 |
| `4x100/15" 25Z2 - 75Z1` | 400 m | 1 | 1,2 | corto | corto | 2025-07-28 |
| `400/20" 5CL PROG - 10CL Z1` | 400 m | 1 | 1,2 | corto | corto | 2025-07-28 |
| `8x100/10" 1. Z1 1. puños-ok-manos-prog` | 800 m | 1 | 1,2 | medio | medio | 2025-08-15 |
| `400 AL VLM` | 400 m | 1 | 1,2 | corto | corto | 2025-09-02 |
| `6x100/10" TUBO` | 600 m | 1 | 1,2 | medio | corto | 2025-10-03 |
| `2x 6x75/10". 25 (max empuje/PMD/puños) 25 PROG - 25 ESP` | 900 m | 1 | 1,2 | medio | corto | 2025-10-03 |
| `200/10" VML` | 200 m | 1 | 1,2 | corto | corto | 2025-10-03 |
| `2X500 Z2` | (no contable)¹ | 1 | 1,2 | corto¹ | largo | 2025-12-01 |
| `200 Z2 PALAS` | 200 m | 1 | 1,2 | corto | largo | 2025-12-01 |
| `8x75/10" VML` | 600 m | 1 | 1,2 | medio | medio | 2025-12-27 |
| `8x75/10" 2-25 PUÑOS-25 OK-25 PROG 2-25 REC SUB - 25 PMD - 25 PROG` | 600 m | 1 | 1,2 | medio | largo | 2025-12-29 |
| `8x50/10" 25 estilo propio 25 Z1` | 400 m | 1 | 1,2 | corto | largo | 2025-12-29 |
| `2x 4x75/10" 2-25 PUÑOS-25 OK-25 PROG 2-25 REC SUB - 25 PMD - 25 PROG` | 600 m | 1 | 1,2 | medio | largo | 2026-01-05 |
| `4x50/10" 25 estilo propio 25 Z1` | 200 m | 1 | 1,2 | corto | largo | 2026-01-05 |
| `8x100/10" Z1` | 800 m | 1 | 1,2 | medio | largo | 2026-01-07 |
| `800 Z1` | 800 m | 1 | 1,2 | medio | largo | 2026-01-07 |
| `3x150/15" 50Z1-25DESC-50Z1-25PROG` | 450 m | 1 | 1,2 | corto | medio | 2026-05-26 |
| `3x150/15" TUBO pa 25REM-50PROGZ2` | 450 m | 1 | 1,2 | corto | medio | 2026-05-26 |
| `8x75/10" 2Z1-2EST` | 600 m | 1 | 1,2 | medio | corto | 2026-05-28 |
| `2x 6x25/10" 1PROG-1suave` | 300 m | 1 | 1,2 | corto | corto | 2026-05-28 |
| `8x75/10" AL pa 1- M/ESP/CR 1- 25 SUB/50Z1` | 600 m | 1 | 1,2 | medio | medio | 2026-06-29 |
| `8x75/10" 1- 50 PN LAT C6 PAT/25 PROG 1- RESP C3-C5` | 600 m | 1 | 1,2 | medio | medio | 2026-06-29 |
| `3x300/20" 100.Z1 100. 25DESC-25Z1 100. 25 PUÑOS- 25 Z1-25 MANOS-25 PROG` | 900 m | 1 | 1,2 | medio | medio | 2026-06-30 |
| `500/40" AL PA. LOCOMOTOR Z1-Z2` | 500 m | 1 | 1,2 | corto | medio | 2026-06-30 |
| `2x200/20" 100Z1 100. 5CL PROG-5CL Z1` | 400 m | 1 | 1,2 | corto | medio | 2026-06-30 |

¹ `2X500 Z2` — el extractor devuelve `trabajo_m: 4`, que es un error de parseo
(lee el `2X` como distancia). El volumen real, 1000 m, **no está contado en el
corpus**: aquí se marca no contable en vez de arreglarlo a mano.

**Material y estilo** (lo que el encargo pide para nado): el entrenador **no lo
escribe como campo**, lo mete dentro del literal. Contado sobre las **47 formas**
de preparación de nado (una forma puede llevar varios códigos):

| Código | En n formas | Código | En n formas |
|---|---:|---|---:|
| `PROG` (progresivo) | 17 | `DESC` (descenso) | 7 |
| `PA` / `palas` | 9 | `ESP` (espalda) | 6 |
| `AL` (a libre) | 7 | `TUBO` | 5 |
| `PUÑOS` | 7 | `PN` (pies) | 4 |
| `VML` / `VLM` | 4 | `EST` / `estilos` | 3 |
| `BR` (braza) | 2 | `TCA` / `tecnica` | 2 |
| `CL` (ciclos) | 2 | `M` / `PM` (mariposa) | 1 |
| `resp C3-C5` | 1 | | |

**No es un inventario de material cerrado**: es vocabulario libre, se solapa
(9 formas llevan palas *y* otra cosa), y hay que decidir si se extrae a campos o
se conserva como texto. Nótese que el código más frecuente no es material sino
intención: `PROG`, en 17 de 47.

### 1.A.2 Ciclismo — 22 segmentos, 11 formas

| Literal | Duración | n | % | Banda pieza | Banda sesión | Primera → última | Dominante |
|---|---:|---:|---:|---|---|---|---|
| `20' Z1` | 20' | 5 | 22,7 | medio | corto (3) / medio (2) | 2026-02-20 → 2026-03-17 | **sí** |
| `1º. 6'Z1` | (no contable)² | 3 | 13,6 | sin dato | corto | 2025-11-19 → 2025-12-06 | |
| `2x(5'z2+1'z1)` | 10' | 3 | 13,6 | corto | corto | 2025-11-19 → 2025-12-06 | |
| `6'Z1` | 6' | 3 | 13,6 | corto | corto | 2025-11-19 → 2025-12-06 | |
| `calentamiento 20' Z1` | 20' | 2 | 9,1 | medio | corto (1) / medio (1) | 2025-12-18 → 2025-12-26 | |
| `3x 8'Z1` | 24' | 1 | 4,5 | medio | corto | 2025-10-02 | |
| `2x(5'Z2-2'suave)` | 10' | 1 | 4,5 | corto | medio | 2025-11-13 | |
| `10'Z1` | 10' | 1 | 4,5 | corto | medio | 2025-11-13 | |
| `calentamiento 12' Z1` | 12' | 1 | 4,5 | corto | corto | 2026-02-09 | |
| `15' Z1` | 15' | 1 | 4,5 | corto | corto | 2026-03-26 | |
| `30' Z1` | 30' | 1 | 4,5 | medio | medio | 2026-04-07 | |

² El prefijo ordinal `1º.` rompe el parser de duración. Duración real 6′,
pero **no está contada en el corpus**.

Ojo con `20' Z1` + `calentamiento 20' Z1`: si se unifican (es el mismo texto con
prefijo) suman **7 (31,8 %)** y la dominancia se refuerza. La siembra de
`20260806100000` **sí las unificó**.

### 1.A.3 Carrera — 42 segmentos, 12 formas

| Literal | Duración | n | % | Banda pieza | Banda sesión | Contexto | Primera → última | Dominante |
|---|---:|---:|---:|---|---|---|---|---|
| `20'Z1` | 20' | 12 | 28,6 | medio | largo (10) / medio (2) | día de calidad (12/12) | 2026-01-18 → 2026-05-10 | **sí** |
| `20' suaves` | 20' | 7 | 16,7 | medio | corto | rodaje (7/7) | 2026-02-10 → 2026-06-27 | **sí (rodaje)** |
| `30' suaves` | 30' | 5 | 11,9 | medio | medio | rodaje (5/5) | 2026-02-05 → 2026-05-08 | |
| `15'Z1` | 15' | 5 | 11,9 | corto | medio (4) / corto (1) | día de calidad (5/5) | 2026-04-08 → 2026-05-27 | |
| `rodaje en terreno roto` | (no contable)³ | 3 | 7,1 | sin dato | largo | día de calidad (3/3) | 2025-11-23 → 2025-12-05 | |
| `30' Z1` (+1 variante orto.) | 30' | 2 | 4,8 | medio | medio | rodaje (2/2) | 2025-12-15 → 2026-01-05 | |
| `10' suaves` | 10' | 2 | 4,8 | corto | corto | rodaje (2/2) | 2026-05-22 → 2026-05-29 | |
| `40' suaves` | 40' | 2 | 4,8 | largo | medio | rodaje (2/2) | 2026-06-01 → 2026-06-21 | |
| `2X 5'Z1` | (no contable)² | 1 | 2,4 | sin dato | corto | día de calidad | 2025-11-07 | |
| `10'Z1` | 10' | 1 | 2,4 | corto | corto | día de calidad | 2025-11-14 | |
| `15' suaves` | 15' | 1 | 2,4 | corto | corto | rodaje | 2026-04-10 | |
| `25' suaves` | 25' | 1 | 2,4 | medio | corto | rodaje | 2026-06-09 | |

³ `rodaje en terreno roto` no lleva duración escrita. No contable.

#### El hallazgo de carrera: `Z1` y `suaves` NO son sinónimos

Son dos vocabularios distintos y **discriminan el tipo de día casi
perfectamente**, sobre 79 segmentos de carrera (preparación + cierre):

| Vocabulario | En día con bloque principal | En rodaje sin bloque principal |
|---|---:|---:|
| `…Z1` (preparación) | 19 | 2 |
| `…suaves` (preparación) | **0** | 18 |
| `…Z1` (cierre) | 16 | 1 |
| `…suaves` (cierre) | **0** | 19 |

**`suaves` no aparece ni una sola vez en un día de calidad.** La siembra de
`20260806100000` fundió `20'Z1` con `20' suaves` en una sola pieza de 19
repeticiones "por ser variante ortográfica". No lo es: es la misma dosis con dos
significados, y fundirlas borra la única señal de contexto que el entrenador da
gratis en carrera. **Esto hay que decidirlo antes de sembrar nada más.**

#### La regla del relleno: se sostiene, pero no con los números que circulan

El encargo (y `rodaje-z1-progresivos.md`) dan `prep = duración total − 16'`, con
r = 0,98. Recontado aquí, sobre las preparaciones de carrera con duración
parseable y sesión con duración planificada:

| Subconjunto | n | r | Media total | Media prep | Resto (total − prep) |
|---|---:|---:|---:|---:|---|
| Carrera, rodaje (sin bloque principal) | 20 | **0,934** | 43,4' | 24,5' | 13'–24', mediana ≈ 19' |
| Carrera, día de calidad | 18 | 0,881 | 58,2' | 18,1' | 26'–49' |
| Carrera, todo junto | 38 | 0,275 | 50,4' | 21,4' | — |

La correlación es alta **solo dentro del rodaje** (r = 0,934, no 0,98) y el resto
no es una constante de 16' sino una banda de 13' a 24'. Descompuesto, se ve por
qué: en las 20 sesiones de rodaje, `total − preparación − activación − cierre`
da **8,0' en 12 de 20 casos** y entre 5,3' y 10,7' en el resto. Esos ~8'
invisibles son las **recuperaciones entre progresivos que el entrenador no
escribe**. La regla del relleno es real; la constante que hay que usar es
"cierre + activación + ~8' de recuperación no escrita", no "16'".

---

## 2. Tabla B — Activación

68 segmentos, 29 formas distintas.

### 2.0 Advertencia obligatoria: el régimen no es contable sobre 2025-26

El encargo pide la tabla por `sostenido / máximo / invariante`. **En 2025-26 ese
eje no se puede contar de forma independiente**, y hay que decirlo antes de
enseñar la tabla:

1. **No existe campo de régimen** en el corpus. Lo único disponible es la zona
   del bloque principal. Derivar el régimen de la zona (Z7/Z8 → máximo) y luego
   usar la tabla para demostrar que el régimen manda es **circular**: se estaría
   comprobando la zona con otro nombre.
2. **No hay ni un solo solapamiento.** Ninguna de las 29 formas de activación
   aparece en los dos regímenes derivados. Sin solapamiento, la tabla no puede
   distinguir "el régimen predice la activación" de "la plantilla del trimestre
   predice la activación y esa plantilla coincidió con esas zonas".
3. **La migración `20260806090000` ya llegó a esta conclusión** y tiró la
   columna: la regla del régimen se cumplía 10/10 y 4/4 en 2024-25, y esa
   temporada está descartada por muerta.

Lo que **sí** es contable, y lo demuestra el calendario: la activación es una
**plantilla que vive 3-4 semanas y luego se sustituye entera**.

Carrera, todas las activaciones que preceden a un bloque principal en 2025-26,
en orden (12 de 12):

| Fecha | Zona del main | Activación |
|---|---|---|
| 2026-01-18 | Z6 | `6x30" PROG /1'30"` |
| 2026-01-25 | Z6 | `6x30" PROG /1'30"` |
| 2026-02-01 | Z6 | `6x30" PROG /1'30"` |
| 2026-02-08 | **Z5** | `6x30" PROG /1'30"` |
| 2026-02-15 | Z5 | `10x40" en subida. rec bajada suave` |
| 2026-02-22 | Z5 | `10x40" en subida. rec bajada suave` |
| 2026-03-01 | **Z4** | `6x60" en subida. rec bajada suave` |
| 2026-03-06 | Z4 | `6x60" en subida. rec bajada suave` |
| 2026-03-12 | Z4 | `6x60" en subida. rec bajada suave` |
| 2026-04-25 | **Z6** | `4x20" PROGR` |
| 2026-05-02 | Z6 | `4x20" PROGR` |
| 2026-05-10 | Z6 | `4x20" PROGR` |

Cuatro plantillas, cada una de 2-4 semanas consecutivas, cada una constante
carácter a carácter, y la zona cambiando **dentro** de la ventana (8-feb) sin que
la activación se entere.

Ciclismo, lo mismo, y además con la progresión de dosis **por calendario**:

| Fecha | Zona del main | Activación | Reps totales |
|---|---|---|---:|
| 2025-07-08 | Z3 | `4 progresiones de 20"` | 4 |
| 2025-09-02 | Z4 | `4 progresiones de 20"` | 4 |
| 2026-02-20 | Z4 | `2x 4x20"Z7/1'40suave"` | 8 |
| 2026-02-24 | Z5 | `3x 4x20"Z7/1'40suave"` | 12 |
| 2026-03-03 | Z5 | `2x 6x20"Z7/1'40suave"` | 12 |
| 2026-03-10 | Z5 | `2x 6x20"Z7/1'40suave"` | 12 |
| 2026-03-17 | Z5 | `2x 6x20"Z7/1'40suave"` | 12 |
| 2026-03-26 | **Z4** | `6x20"Z7/1'40suave"` | 6 |
| 2026-04-07 | Z4 | `6x20"Z7/1'40suave"` | 6 |
| 2026-05-07 | (rodaje) | `6x20"PROG r=1’40` | 6 |

La misma Z4 recibe 8, 6 y 6 según la fecha. Sube a 12 el 24-feb, se congela
cuatro semanas, y cae a 6 el 26-mar al cambiar el bloque.

### 2.B.1 Natación — 22 segmentos, 10 formas

| Literal | Dosis | Volumen | n | % | Material / estilo escrito | Régimen derivado (circular) | Fechas |
|---|---|---:|---:|---:|---|---|---|
| `8x50/10" prog 1-4` | 8×50 m, r 10" | 400 m | 4 | 18,2 | — | sostenido | 2025-07-09 → 2026-06-29 |
| `12x50/10" PORG 1-4` | 12×50 m, r 10" | 600 m | 4 | 18,2 | — | sostenido | 2025-08-19 → 2025-08-26 |
| `4x50 PROG 1-4` | 4×50 m | 200 m | 3 | 13,6 | — | máximo | 2025-12-23 → 2026-01-08 |
| `6x50/20" prog 1-3` | 6×50 m, r 20" | 300 m | 2 | 9,1 | — | sostenido | 2025-07-10 → 2025-09-04 |
| `6x50/10" prog 1-3` | 6×50 m, r 10" | 300 m | 2 | 9,1 | — | sostenido | 2025-08-01 → 2025-08-08 |
| `8x25/10" PROG 1-4` (+1 var. orto.) | 8×25 m, r 10" | 200 m | 2 | 9,1 | — | sostenido | 2025-12-29 → 2026-06-30 |
| `6x25/30" Z8` | 6×25 m, r 30" | 150 m | 2 | 9,1 | — | máximo | 2026-01-08 |
| `2x 4x100/20" prog 1-4` | 2×(4×100 m), r 20" | 800 m | 1 | 4,5 | — | (rodaje) | 2025-07-04 |
| `4x25/10" PROG 1-4` | 4×25 m, r 10" | 100 m | 1 | 4,5 | — | sostenido | 2026-01-05 |
| `2x 8x50/10" PROG 1-3` | 2×(8×50 m), r 10" | 800 m | 1 | 4,5 | — | sostenido | 2026-05-26 |

**Ninguna activación de nado lleva material ni estilo escrito.** La plantilla es
siempre `N × (25|50|100) progresivo 1-3 o 1-4`, a libre implícito. El único
literal que sale del molde es `6x25/30" Z8`, que en vez de "progresivo" nombra la
zona. Eso, y no el material, es la variable que el entrenador mueve en nado.

### 2.B.2 Ciclismo — 10 segmentos, 6 formas

| Literal | Dosis | Duración de trabajo | n | % | Régimen derivado (circular) |
|---|---|---:|---:|---:|---|
| `2x 6x20"Z7/1'40suave"` | 12×20", r 1'40 | 240" | 3 | 30,0 | sostenido |
| `4 progresiones de 20"` | 4×20" | no escrito | 2 | 20,0 | sostenido |
| `6x20"Z7/1'40suave"` | 6×20", r 1'40 | 120" | 2 | 20,0 | sostenido |
| `2x 4x20"Z7/1'40suave"` | 8×20", r 1'40 | 160" | 1 | 10,0 | sostenido |
| `3x 4x20"Z7/1'40suave"` | 12×20", r 1'40 | 240" | 1 | 10,0 | sostenido |
| `6x20"PROG r=1’40` | 6×20", r 1'40 | 120" | 1 | 10,0 | (rodaje) |

Cinco de las seis formas son **la misma pieza** — `Nx20"Z7 / 1'40 suave` — con la
dosis moviéndose entre 4 y 12 repeticiones. **Es la única familia de activación
del entrenador con eje de escalado limpio y visible.** El régimen `maximo` no
aparece en bici en 2025-26: en 2024-25 sí (`Nx30" al 100% R'=3'`, 5 apariciones).

### 2.B.3 Carrera — 36 segmentos, 13 formas

| Literal | Dosis | Duración de trabajo | n | % | Contexto | Fechas | Dominante |
|---|---|---:|---:|---:|---|---|---|
| `6x40" progresivos` | 6×40" | 240" | 11 | 30,6 | **rodaje (11/11)** | 2025-12-15 → 2026-06-27 | **sí (rodaje)** |
| `6x30" PROG /1'30"` | 6×30", r 1'30 | 180" | 4 | 11,1 | calidad (4/4) | 2026-01-18 → 2026-02-08 | |
| `6x60" en subida. rec bajada suave` | 6×60", rec bajando | 360" | 3 | 8,3 | calidad (3/3) | 2026-03-01 → 2026-03-12 | |
| `8x40" progresivos` | 8×40" | 320" | 3 | 8,3 | rodaje (3/3) | 2026-04-17 → 2026-05-08 | |
| `4x20" PROGR` | 4×20" | 80" | 3 | 8,3 | calidad (3/3) | 2026-04-25 → 2026-05-10 | |
| `6x40 progresivos` | 6×40 | (mal parseado)⁴ | 2 | 5,6 | rodaje (2/2) | 2025-07-11 → 2025-09-05 | |
| `10x40" en subida. rec bajada suave` | 10×40", rec bajando | 400" | 2 | 5,6 | calidad (2/2) | 2026-02-15 → 2026-02-22 | |
| `6x60" progresivos` | 6×60" | 360" | 2 | 5,6 | rodaje (2/2) | 2026-03-04 → 2026-03-15 | |
| `4x40" progresivos` | 4×40" | 160" | 2 | 5,6 | rodaje (2/2) | 2026-05-29 → 2026-06-01 | |
| `8x40 progresivos` | 8×40 | (mal parseado)⁴ | 1 | 2,8 | rodaje | 2025-07-04 | |
| `6x30” prog a z5` | 6×30" | 180" | 1 | 2,8 | rodaje | 2026-01-05 | |
| `5x40" progresivos` | 5×40" | 200" | 1 | 2,8 | rodaje | 2026-02-05 | |
| `4x60" progresivos` | 4×60" | 240" | 1 | 2,8 | rodaje | 2026-02-23 | |

⁴ Sin el símbolo `"` de segundos, el extractor mete los 240/320 en el campo de
**metros**. Guardarlo diría que la activación son 240 m de carrera. No contable
como duración sin corregir el extractor.

**`6x40" progresivos`, la forma más repetida de toda la carrera (30,6 %), no
precede nunca a un día de calidad.** Las 11 apariciones son rodajes sin bloque
principal. Sembrarla como "la activación de carrera" sería sembrar la forma
equivocada para el caso de uso equivocado. Lo confirma de forma independiente
`analisis-zona-calentamiento\carrera\informe.md`.

---

## 3. Tabla C — Cierre y "cuarto acto"

### 3.C.1 El `Nx25 TOPE` posterior al main está MUERTO en 2025-26

El encargo lo da como cuarto acto vivo a inventariar. **No lo está.** Contado
sobre las 274 sesiones de 2025-26:

| Búsqueda | Resultado |
|---|---|
| Segmentos con la palabra `tope` (cualquier grafía) | **12**, en 9 sesiones |
| …de esos, en posición POST-main | **0** |
| …de esos, clasificados como el propio bloque principal | 8 |
| …de esos, en sesiones de bitácora de nado (excluidas por el encargo) | 6 |
| …de esos, en sesiones de carrera | 1 (`6x30" aa tope!!`, y es el main) |

Los 12 literales completos, para que se vea que no hay nada que inventariar:

| Disciplina | Fecha | Registro | Rol | Posición | Literal |
|---|---|---|---|---|---|
| carrera | 2025-08-17 | notación coach | main | es el main | `6x30" aa tope!!` |
| natación | 2025-11-29 | bitácora | main | es el main | `4x100 (75 intenso +25 tope)` |
| natación | 2025-12-02 | bitácora | main | es el main | `4X 75 rt200 50 rt200 25 TOPE` |
| natación | 2026-02-10 | bitácora | main | es el main | `2x50 c/50 100 a tope` |
| natación | 2026-02-14 | mixto | main | pre-main | `12x50 RT200-Medio-Tope-Suave` |
| natación | 2026-02-26 | simple | main | pre-main | `3x200PS(150tope-50sv)` |
| natación | 2026-03-14 | bitácora | main | es el main | `8 x 100 atope c/5' …` |
| natación | 2026-03-21 | bitácora | main | es el main | `2x75 c1'30. … 50 tope 28'4` |
| natación | 2026-04-25 | simple | main | pre-main | `8x25 tope` |
| natación | 2026-04-25 | simple | main | pre-main | `3x50 tope relevos` |
| natación | 2026-04-25 | simple | main | pre-main | `8x25 tope 100 tope` |
| natación | 2026-04-25 | simple | main | es el main | `8x25 tope` |

**Donde sí existía era en 2024-25**, y ahí eran 6 apariciones clasificadas como
activación (forma detectada `toque TOPE nado`), con posición mixta — 2 después
del main, 4 antes:

| Fecha | Literal | Posición respecto al main | Zona del main |
|---|---|---|---|
| 2024-10-25 | `2x30 tope /30"` | **POST-main** | Z3 |
| 2024-11-05 | `6x20 TOPE c/1'` | pre-main | tope |
| 2024-11-18 | `4x25 TOPE` | pre-main | tope |
| 2024-12-04 | `2x20 TOPE /20"` | pre-main | Z5 |
| 2025-03-27 | `4x25 TOPE c/40"` | **POST-main** | Z5 |
| 2025-04-01 | `28x25 tope` | pre-main | Z3 |

Con n = 6 y la posición repartida 4/2, **no hay base para modelarlo como un
cuarto acto**. Y en la temporada que vale ha desaparecido. Recomendación: no
modelarlo. Si el entrenador dice que lo sigue haciendo, es material de la
próxima temporada, no de este inventario.

### 3.C.2 El cierre (`cooldown`) sí existe y es sencillo — 74 segmentos, 23 formas

Esto no lo pedía el encargo pero sale gratis del mismo corpus y es la mitad que
falta de la sesión.

**Natación — 33 segmentos, 12 formas**

| Literal | Volumen | n | % |
|---|---:|---:|---:|
| `200Z1` | 200 m | 13 | 39,4 |
| `100Z1` | 100 m | 3 | 9,1 |
| `200 Z1` | 200 m | 3 | 9,1 |
| `400. 50 RECP C3/5 - 50Z1` | 400 m | 3 | 9,1 |
| `200/20" 75Z1-25ESP` | 200 m | 3 | 9,1 |
| `600 AL PA VML resp C3` | 600 m | 2 | 6,1 |
| `400. 100RESP C3-5 7` · `400 AL 50 ESP - 50Z1` · `400 AL PA VML resp C3` · `8x25/5" PN tabla` · `2x50/10" Z1` · `2x50/10" PN 4 pos.` | — | 1 c/u | 3,0 c/u |

**Ciclismo — 5 segmentos, 3 formas**: `5' Z1` (3 · 60 %), `8'Z1` (1), `2' suaves` (1).
Cinco segmentos en toda la temporada: **el entrenador casi nunca escribe el
cierre en bici.**

**Carrera — 36 segmentos, 8 formas**

| Literal | Duración | n | % | Contexto |
|---|---:|---:|---:|---|
| `5' suaves` | 5' | 11 | 30,6 | rodaje (11/11) |
| `8'Z1` | 8' | 10 | 27,8 | calidad (10/10) |
| `10' suaves` | 10' | 7 | 19,4 | rodaje (7/7) |
| `10'Z1` | 10' | 4 | 11,1 | calidad (4/4) |
| `4'Z1` · `5'Z1` | 4' · 5' | 1 c/u | 2,8 | calidad |
| `8' muy suaves` · `5’ z1` | 8' · 5' | 1 c/u | 2,8 | rodaje |

La misma partición `Z1` / `suaves` que en la preparación, igual de limpia.

---

## 4. Tabla D — Cobertura. Que se vea el denominador

### 4.D.1 De 520 filas de CSV a 289 segmentos

| Paso | Descarte | Quedan |
|---|---:|---:|
| Filas del CSV de TrainingPeaks 2025-26 | — | **520** |
| − fuera del modelo (`Strength` 56, `Brick` 6, `Custom` 1) | 63 | 457 |
| − sin descripción escrita (bici 83, carrera 69, nado 31) | 183 | **274** = corpus de sesiones |
| − no parseables (§4.D.3) | 53 | 221 |
| − parseables que no producen ningún segmento (§4.D.4) | 118 | **103** sesiones aportan |
| Segmentos producidos por esas 103 sesiones | — | **289** (147 prep · 68 act · 74 cierre) |

> **Aviso de auditoría**: la cabecera de `y2526\calentamientos.json` publica
> `sesiones_que_aportan: 180`. Ese 180 es el flag `emite_segmentos` del
> extractor, que significa *"tiene contenido y es parseable"*, **no** *"produjo
> un segmento"*. Las sesiones que de verdad aportan al menos un segmento son
> **103**; las que aportan preparación o activación, **102**. Usar 180 como
> denominador infla la cobertura.

### 4.D.2 Cobertura por disciplina

| Disciplina | Sesiones del corpus | No parseables | Aportan ≥1 segmento | Con preparación | Con activación | Con las dos |
|---|---:|---:|---:|---:|---:|---:|
| natación | 100 | 30 | 38 | 38 | 18 | 18 |
| ciclismo | 67 | 10 | 19 | 15 | 10 | 7 |
| carrera | 107 | 13 | 46 | 42 | 36 | 32 |
| **Total** | **274** | **53** | **103** | **95** | **64** | **57** |

### 4.D.3 Las 53 no parseables, por motivo

| Disciplina | Motivo | n |
|---|---|---:|
| natación | notación de bitácora de piscina (`rt NNN` / `c/N`): sin zonas ni separadores, no aísla el calentamiento | **21** |
| natación | texto libre sin notación (la intención del día, no la sesión escrita) | 7 |
| natación | crónica en primera persona (lo que hizo, no lo que prescribe) | 2 |
| carrera | texto libre sin notación | 13 |
| ciclismo | texto libre sin notación | 9 |
| ciclismo | prosa narrativa (relato, no prescripción) | 1 |

La **bitácora de nado** que el encargo manda excluir son esas 21 + 6 más
clasificadas `mixto`. Repartidas por mes: 2025-09 (1), 2025-10 (1), 2025-11 (5),
2025-12 (1), 2026-01 (4), 2026-02 (5), 2026-03 (3), 2026-05 (2). **Nota: el
encargo la sitúa en feb-abr 2026; en el corpus arranca en septiembre de 2025 y
llega hasta mayo de 2026.** No es un episodio de tres meses, es un cambio de
registro de nueve.

### 4.D.4 Las 118 parseables que no producen segmento — y aquí está el dato duro

No son fallos del parser. Son sesiones donde **el entrenador no escribió
calentamiento**:

| Situación | n | Qué es |
|---|---:|---|
| Sesión con bloque principal y **solo** el bloque principal escrito | **77** | ej. `4x1200/1' Z5`, `2x14' Z4/Z5 en circuito`, `3x(6x200Z6 r=20"Z1)R=5'Z1` |
| Sesión continua sin estructura (todo Z1, sin bloque de calidad) | 41 | ej. `12x200/20" variados Z1`, `continuo Z1` |

Y el mismo dato, mirado desde los días de calidad, que es lo que importa para
poblar la app:

| Disciplina | Días de calidad parseables (con bloque principal) | Con preparación o activación escrita | **Sin nada escrito** |
|---|---:|---:|---:|
| natación | 44 | 37 | 7 (**16 %**) |
| ciclismo | 56 | 17 | 39 (**70 %**) |
| carrera | 54 | 22 | 32 (**59 %**) |
| **Total** | **154** | **76** | **78 (51 %)** |

**En la mitad de sus días de calidad el entrenador no escribe el calentamiento.**
Eso no significa que el atleta no caliente: significa que es un ritual tácito y
que **el histórico no puede decir cuál es**. Cualquier cifra sobre "qué calienta
en un día de calidad de bici" descansa sobre 17 sesiones, no sobre 56.

Y en el otro sentido: de las **67 sesiones parseables sin bloque principal**
(rodajes), 40 son de carrera y **20 de ellas llevan los tres actos completos** —
que es la forma `rodaje Z1 con progresivos` ya documentada en
`rodaje-z1-progresivos.md`.

---

## 5. Contraste 2024-25 vs 2025-26

325 registros contra 289 segmentos. 127 formas distintas contra 122.
**Solo 20 formas son comunes a las dos temporadas** (16 % / 16 %). No es una
evolución: es un recambio de vocabulario.

### 5.1 Lo que murió (≥2 veces en 24-25, cero en 25-26)

**40 formas** cumplen el criterio. Se listan agrupadas por frecuencia:

| Frec. 24-25 | Disciplina · rol | Literal |
|---:|---|---|
| 16 | natación · cierre | `100 Z1` |
| 10 | ciclismo · preparación | `50' Z1` |
| 10 | ciclismo · activación | `4x1' Z5 /2'` |
| 9 | carrera · preparación | `20' Z1` (con espacio; sobrevive `20'Z1` sin él) |
| 7 | carrera · activación | `6x40" prog a Z5` |
| 5 | natación · cierre | `200 Z1, deslizando con mínima frecuencia` |
| 4 | natación · preparación | `3x8' 1º. Z1 2º. prog Z2 3º. 10 cl Z1 - 10cl prog` |
| 4 | natación · preparación | `1000 vr` |
| 4 | natación · cierre | `400sv` · `8'Z1` |
| 3 | natación · activación | `6x25/5" prog 1-3` |
| 3 | carrera · activación | `8x40 progresivos de la 1-4` |
| 3 | carrera · preparación | `16'Z1` · `10' Z2` |
| 2 | natación · activación | `2x 4x25 salidas` · `6x25 salidas` · `6x30" salidas` |
| 2 | ciclismo · activación | `2x30" al 100% R'=3'` |
| 2 | ciclismo · cierre | `20'Z1` |
| 2 | carrera · activación | `6x15" prog a Z5` |

Tres muertes que importan más que las otras:

- **`50' Z1 + 4x1' Z5 /2'` de bici** — el ritual de 2024-25, 10 apariciones
  idénticas. En 2025-26 la preparación de bici más larga es de 30' y la
  activación ya no es Z5: es `Nx20" Z7`. El toque de potenciación se ha vuelto
  **más corto y más intenso**.
- **Las `salidas` de open water en nado** (6 apariciones en 24-25, 0 en 25-26).
  Vocabulario de temporada con competición en aguas abiertas.
- **El régimen `al 100%` de bici** (5 apariciones en 24-25, 0 en 25-26). Es
  exactamente la mitad de la hipótesis del `activation_regime`, y ha
  desaparecido. Por eso el régimen no es contable hoy (§2.0).

### 5.2 Lo que nació (≥2 veces en 25-26, cero en 24-25) — las 12 más repetidas

| Frec. 25-26 | Disciplina · rol | Literal |
|---:|---|---|
| 11 | carrera · activación | `6x40" progresivos` |
| 11 | carrera · cierre | `5' suaves` |
| 10 | carrera · cierre | `8'Z1` |
| 7 | carrera · cierre | `10' suaves` |
| 7 | carrera · preparación | `20' suaves` |
| 5 | carrera · preparación | `30' suaves` |
| 5 | ciclismo · preparación | `20' Z1` |
| 5 | natación · preparación | `8x50/10" 1 Z1 - 1 25M25Z1` |
| 5 | natación · preparación | `4x100/10". 75Z1-25DESC` |
| 5 | natación · preparación | `4x200/15" 50Z2-150Z1. saltando estimulo` |
| 4 | natación · activación | `12x50/10" PORG 1-4` |
| 4 | carrera · activación | `6x30" PROG /1'30"` |

(La lista completa son 48 formas nuevas con ≥2 apariciones; están todas contadas
en el script de §7.)

Lo que nace es sobre todo **el vocabulario `suaves`** — que no existía en
2024-25 — y con él toda la familia del rodaje de carrera.

### 5.3 Lo que sobrevivió (≥2 en ambas)

| 24-25 → 25-26 | Disciplina · rol | Literal |
|---|---|---|
| 7 → **13** | natación · cierre | `200Z1` |
| 10 → **12** | carrera · preparación | `20'Z1` |
| 11 → 5 | carrera · preparación | `15'Z1` |
| 3 → 4 | natación · activación | `8x50/10" prog 1-4` |
| 7 → 4 | carrera · cierre | `10'Z1` |
| 9 → 3 | natación · cierre | `100Z1` |
| 7 → 3 | natación · cierre | `200 Z1` |
| 4 → 2 | carrera · preparación | `30' Z1` |
| 2 → 2 | natación · activación | `6x50/20" prog 1-3` |
| **13 → 2** | carrera · activación | `4x40" progresivos` |
| 3 → 2 | carrera · activación | `6x60" progresivos` |

El caso `4x40" progresivos` (13 → 2, sustituido por `6x40"`) es el que el
encargo cita, y se confirma exactamente.

**Núcleo estable de las dos temporadas**: `20'Z1` y `15'Z1` de carrera, `200Z1` y
`100Z1` de cierre de nado, y `Nx50 prog 1-3/1-4` de activación de nado. Cinco
formas. Todo lo demás es de temporada.

---

## 6. Huecos

Combinaciones que **no tienen ni una sola forma** en el histórico 2025-26 y que,
por tanto, habrá que inventar o escalar para cubrir N1-N10.

### 6.1 Preparación: disciplina × banda de tamaño de sesión

Formas distintas por celda (segmentos entre paréntesis):

| Disciplina | corto | medio | largo |
|---|---:|---:|---:|
| natación | 19 (27) | 16 (31) | 16 (25) |
| ciclismo | 8 (16) | 5 (6) | **0 (0)** ← hueco |
| carrera | 7 (14) | 5 (15) | 2 (13) ← casi hueco |

- **Ciclismo largo: hueco total.** El entrenador no escribe preparación en
  ninguna salida larga de bici. Cero formas. Y es la salida más frecuente de la
  temporada.
- **Carrera largo: 2 formas** (`20'Z1` y `rodaje en terreno roto`), y una de las
  dos no tiene duración. Es un hueco de facto.
- Natación es el único caso cubierto en las tres bandas — y aun así con 28
  formas que salen una sola vez, que no son catálogo sino sesión concreta.

### 6.2 Activación: disciplina × régimen del bloque principal

| Disciplina | sostenido | máximo | rodaje (sin main) |
|---|---:|---:|---:|
| natación | 7 formas (16 seg.) | 2 formas (5 seg.) | 1 forma (1 seg.) |
| ciclismo | 5 formas (9 seg.) | **0** ← hueco | 1 forma (1 seg.) |
| carrera | 4 formas (12 seg.) | **0** ← hueco | 9 formas (24 seg.) |

- **`máximo` en bici y en carrera: hueco total en 2025-26.** En bici existía en
  2024-25 (`Nx30" al 100% R'=3'`, 5 apariciones) y murió.
- Y recuérdese §2.0: el régimen está derivado de la zona, así que esta tabla
  dice de verdad *"no hay activación escrita delante de un main Z7/Z8 en bici ni
  en carrera"*, que sigue siendo un hueco real, pero no valida el eje.

### 6.3 Huecos que no son de tabla, son de corpus

- **Días de calidad de bici: 39 de 56 sin nada escrito (70 %).** El hueco más
  grande del inventario no es una celda vacía, es que la disciplina entera está
  sub-documentada.
- **Días de calidad de carrera: 32 de 54 sin nada escrito (59 %).**
- **Nivel: no hay ni un solo dato.** El corpus no distingue atletas por nivel y
  este documento no los mira (regla de privacidad). **La dimensión N1-N10 es
  100 % invención**; el histórico no aporta ni un peldaño. Esto hay que decirlo
  antes de que nadie diga "los niveles salen del histórico": no salen.
- **Material y estilo de nado**: existe en el literal pero **no como campo**. No
  contable sin decidir una taxonomía.

---

## 7. Listo para escalar

Para cada forma dominante, por dónde escala — sin diseñar todavía los diez
peldaños.

| Forma | Disciplina · rol | n | Eje de escalado | Rango observado en el histórico |
|---|---|---:|---|---|
| `20'Z1` (día de calidad) | carrera · prep | 12 | **duración** | 10' · 15' · 20' · 30' — cuatro peldaños reales |
| `20' suaves` (rodaje) | carrera · prep | 7 | **duración** | 10' · 15' · 20' · 25' · 30' · 40' — **seis peldaños reales**, el mejor material de escalera del corpus |
| `20' Z1` | ciclismo · prep | 5 (7 con la variante) | **duración** | 6' · 10' · 12' · 15' · 20' · 24' · 30' — siete peldaños, pero solo 22 segmentos en total |
| `Nx20"Z7 / 1'40 suave` | ciclismo · activación | 7 de 10 | **nº de repeticiones** | 4 · 6 · 8 · 12 — cuatro peldaños, con progresión de calendario documentada (§2.0) |
| `6x40" progresivos` | carrera · activación (rodaje) | 11 | **nº de repeticiones**, con la duración casi fija en 40" | 4 · 5 · 6 · 8 reps; duración 20" · 30" · 40" · 60" |
| `6x30" PROG /1'30"` etc. | carrera · activación (calidad) | 12 en total | **NO escala: se sustituye** | cuatro plantillas distintas en cinco meses, cada una constante |
| `Nx50 prog 1-3/1-4` | natación · activación | 16 de 22 (6 formas) | **nº de repeticiones** y **distancia del intervalo** | reps 4 · 6 · 8 · 12 · 16; intervalo 25 m (5 seg.) · 50 m (16) · 100 m (1) |
| `200Z1` | natación · cierre | 13 | **volumen** | 100 · 200 · 400 · 600 m |
| `5' suaves` / `8'Z1` | carrera · cierre | 21 | **duración** | 4' · 5' · 8' · 10' |
| Preparaciones de natación | natación · prep | 83 | **INVARIANTE en forma, variable en contenido técnico** | 47 formas, ninguna >6 %. No hay escalera: hay repertorio |

**Resumen de la lectura:**

1. **Las preparaciones de tiempo (bici y carrera) escalan por duración**, y el
   entrenador ya escribió los peldaños. No hay que inventar: hay que ordenarlos.
2. **Las activaciones escalan por número de repeticiones**, con la duración del
   toque casi fija dentro de cada plantilla. Bici y nado dan la escalera; carrera
   de calidad **no escala — se sustituye cada 3-4 semanas**, y eso no es un eje
   de la pieza sino de su asociación a una ventana de semanas, exactamente como
   dejó dicho `20260806090000`.
3. **La preparación de natación no tiene eje.** 47 formas para 83 segmentos: es
   un repertorio técnico, no una escalera. Si hay que dar N1-N10 en nado, saldrá
   de la complejidad técnica del literal (material, número de estilos, drills
   encadenados) y **eso no está en el corpus como dato**: hay que decidirlo.

---

## 8. Cómo se ha contado

Todo es reproducible. El script está en
`%TEMP%\claude\C--Users-migue-Desktop-entrenos-online\<sesión>\scratchpad\inv.js`
(usar y tirar; se puede regenerar desde esta sección).

### 8.1 Ficheros leídos

| Fichero | Para qué |
|---|---|
| `historico-tp\extraccion\y2526\segmentos.json` (289 registros) | **Fuente única de las Tablas A, B y del cierre.** Un registro = un tramo de calentamiento con literal verificado. |
| `historico-tp\extraccion\y2526\sesiones.json` (274 registros) | Tabla D (cobertura), tamaño de sesión, `hay_bloque_principal`, `registro_escritura`, `segmentos_debug` (rol `intermedio`/`main`, que no se exporta a `segmentos.json`) |
| `historico-tp\extraccion\y2526\contadores.json` | El embudo de §4.D.1 (520 filas → 274 sesiones) |
| `historico-tp\extraccion\y2526\extraer.js` | Definición de `emite_segmentos` (línea 345: `hayContenido && noParseable === null`) y de los motivos de `no_parseable` (líneas 311-343) |
| `historico-tp\extraccion\y2425\calentamientos.json`, clave `registros` (325) | **Solo** §5 (contraste) y §3.C.1 (el `TOPE` histórico) |
| `historico-tp\analisis-zona-calentamiento\{natacion,ciclismo,carrera}\pares.json` | Verificación del denominador de los 167 pares zona↔calentamiento: 75 + 34 + 58 = 167 ✓ |
| `historico-tp\analisis-zona-calentamiento\carrera\informe.md` | Confirmación independiente de que `6x40" progresivos` no precede nunca a un día de calidad |
| `supabase\migrations\2026080{5190000,5200000,6090000,6100000}*.sql` | §0, el esquema real |

No se ha leído `y2526\workouts.csv` ni `y2526\debug.txt`: todas las cifras salen
de los JSON, que ya vienen verificados carácter a carácter contra el CSV por el
extractor y por los tres informes de zona.

### 8.2 Filtros aplicados

- **Temporada**: solo 2025-26 en las Tablas A-D. 2024-25 aparece únicamente en §5
  y §3.C.1, y ahí siempre etiquetado.
- **Exclusión de la bitácora de nado**: automática. Las sesiones con
  `registro_escritura ∈ {bitacora, mixto}` tienen `no_parseable` no nulo y
  **no emiten ningún segmento**, así que no entran en las Tablas A/B/C por
  construcción. Se cuentan explícitamente en §4.D.3.
- **Exclusión de sesiones sin bloque principal**: **NO se ha aplicado.** Se
  cuentan, pero etiquetadas como `rodaje` en la columna de contexto, porque el
  rodaje Z1 con progresivos es una forma de sesión confirmada por el entrenador
  y no un residuo.
- **`NN' a Zx` como contenido, no calentamiento**: ya lo resuelve el extractor al
  asignar el rol `main`. Este documento no reclasifica nada.
- **Progresivos `Nx40"` como activación**: idem, rol `activation` del extractor
  (criterio `forma` en 59 de 68 casos, `posicion` en 9).

### 8.3 Agrupación de literales

Las frecuencias agrupan por una clave de normalización que **solo** toca la
ortografía: mayúsculas, unificación de comillas tipográficas (`"` `"` → `"`,
`'` `'` → `'`), colapso de espacios, y borrado de puntuación final (`.,;:!`).
**Nunca se funden dosis distintas ni vocabularios distintos.** `20'Z1` y
`20' suaves` **cuentan por separado** en este documento (a diferencia de la
siembra `20260806100000`, ver §1.A.3). El literal que se muestra es la grafía
**más frecuente** dentro del grupo; si hay más de una se anota `[+N var]`.

Validación de la clave: aplicada al corpus, reproduce **exactamente** las cifras
de cobertura que declara la migración de siembra (preparación nado 66 % · bici
73 % · carrera 90 %; activación nado 86 % · bici 70 % · carrera 89 %). La clave
es la misma.

### 8.4 Bandas de tamaño

- **Banda de la pieza** (criterio que usó la siembra): natación por volumen —
  ≤500 m corto, 501-900 m medio, >900 m largo. Bici y carrera por duración —
  ≤15' corto, 15'-30' medio, >30' largo.
- **Banda de la sesión** (criterio del comentario del esquema): terciles de
  `duracion_plan_h` **por disciplina**, sobre las sesiones parseables con
  duración > 0. Cortes calculados: natación 49,4' / 56,7' (n=43); ciclismo
  66,7' / 98,0' (n=57); carrera 45,0' / 60,0' (n=78).

### 8.5 Régimen (derivado, circular — ver §2.0)

`maximo` si las zonas del bloque principal incluyen Z7 o Z8, **o** si el literal
del main contiene `al 100` / `a tope` / `tope` / `max` / `maxim` / `sprint`;
`sostenido` si hay bloque principal y no se cumple lo anterior; `rodaje` si no
hay bloque principal. **Este criterio se deriva de la zona, así que no puede usarse
para demostrar que el régimen sea el eje.** Se publica porque el encargo lo pide,
con la advertencia delante.

### 8.6 Correlación del relleno (§1.A.3)

Pearson sobre los pares (duración planificada de la sesión, duración de la
preparación), solo segmentos de carrera con `interpretacion.trabajo_s` no nulo
y sesión con `duracion_plan_h > 0`. n = 20 en el rodaje, n = 18 en calidad,
n = 38 en total. Los residuos por sesión están listados en el script.

### 8.7 Lo que NO es contable, y por qué

| Magnitud | Por qué no |
|---|---|
| Régimen de la activación como eje | Circular: solo hay zona, no régimen. Y cero solapamiento entre formas (§2.0) |
| Nivel N1-N10 | El corpus no tiene niveles. Cero datos (§6.3) |
| Duración de `rodaje en terreno roto`, `1º. 6'Z1`, `2X 5'Z1` | El entrenador no la escribe, o el prefijo ordinal rompe el parser |
| Duración de `6x40 progresivos`, `8x40 progresivos` (sin `"`) | El extractor los mete en el campo de metros. Diría "240 m de carrera" |
| Volumen de `2X500 Z2` | Error de parseo: devuelve 4 m en vez de 1000 m |
| Descansos entre progresivos | El entrenador no los escribe salvo cuando pone `/1'30"` o `r=1'40`. Los ~8' que faltan en el rodaje de carrera (§1.A.3) son justo eso |
| Material y estilo de nado como campo | Vive dentro del literal, sin taxonomía (§1.A.1) |
| Si la siembra `20260806100000` está aplicada en producción | El MCP de Supabase de esta sesión no está autenticado. **Verificar antes de sembrar** |

---

## 9. Decisiones que hay que tomar antes de sembrar

Tres, y ninguna la puede tomar el corpus.

1. **`size_band` — ¿tamaño de la pieza o tamaño de la sesión?** El comentario del
   esquema dice sesión; los 46 valores sembrados dicen pieza. Dan repartos
   distintos (§0.1) y ahora mismo el dato de la tabla no significa lo que la
   tabla dice que significa.

2. **`Z1` y `suaves` — ¿una pieza o dos?** La siembra las fundió. Los datos dicen
   que `suaves` marca rodaje y `Z1` marca día de calidad, con 0 de 37
   excepciones (§1.A.3). Si se fusionan, se pierde la única señal de contexto que
   el entrenador da gratis en carrera.

3. **Los 39 días de calidad de bici sin calentamiento escrito (70 %)** — ¿qué
   calienta ahí? El histórico no lo sabe y no lo va a saber. O el entrenador lo
   dicta, o esa celda del catálogo se queda vacía, o se rellena por analogía con
   carrera y deja de ser "extraído del histórico".

Y un aviso que no es decisión sino comprobación previa: **verificar si
`20260806100000` está aplicada en producción** antes de insertar nada, o se
duplicarán 46 piezas.
