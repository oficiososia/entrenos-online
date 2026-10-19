# La técnica en el calentamiento: lo que hace el entrenador de verdad

> Medición de solo lectura (19-oct-2026). Sirve para calibrar
> `lib/library/pedido/tecnica-en-el-calentamiento.ts` (hoy: 200-500 m tras el
> progresivo, repeticiones de 25 o 50, 1-3 ejercicios). No toca código.
> Lo MEDIDO va aparte de lo INFERIDO; donde hay duda, se dice.

## 0. Fuente, universo y límites

- **Fuente**: `corpus_sesiones` de producción (proyecto `nlxoxzvtykvjuzbwkubs`,
  solo SELECT): 1.010 filas, **un único perfil** (un triatleta), 2 temporadas
  (corte 1-jul), 298 filas `Swim`, **228 con descripción** (los CSV de
  `historico-tp/{y2425,y2526}` dan 229; mismos conteos de DESC/PUÑOS/GAMBRILL/N1BZ
  que la BD, así que se leyó el CSV para poder correr el segmentador del repo).
- **Autoría**: la BD NO tiene campo de autoría (`corpus_sesiones` solo guarda las
  6 columnas planificadas). Criba mía por notación: es del ATLETA si el título es
  `GRUPO`, o lleva `aer1/2/3`, `ae1`, `vr`, `sv`, `ps`, `rt 200`, `c/1'35`, o es
  una anotación de diario sin estructura (`z1`, `Easy`, `paja y duro`, `neopreno`…).
  Resultado: **145 prescripciones del entrenador** y 84 del atleta/otras (27
  `GRUPO` con texto). **No coincide con la memoria del proyecto** (66 del atleta,
  161 del entrenador): yo cuento como atleta las anotaciones cortas sin título de
  oct-2025 a jun-2026; si el entrenador escribió alguna de ellas, mis 145 se
  quedan cortos. Excluí además 2 dudosas (ids de fila 128 y 170, minúsculas
  `z6`/`tope`/`flexiones`). Las cifras de abajo son SOLO del entrenador.
- **Método**: segmentador del repo (`lib/workouts/segmentar-sesion.ts`,
  `classifySession` + `mergeRuns`) para ver el reparto preparación/activación/
  principal/calma, y **lectura a mano de las 112 plantillas distintas** (el
  segmentador mete casi todo en «preparación» porque él no separa con saltos de
  línea: el export de TP aplana la descripción). Los metros de técnica son
  estimaciones leídas a mano de su notación (±25-50 m en las composiciones
  tipo `25 DESC-25Z1`), no salida de un parser. El segmentador falla en esta
  tarea: por eso no se fía de sus roles.
- **Glosario**: `DESC` no está en `vocabulario-natacion.ts`; por su propia lista
  («25 tocando agua - 25 **descompensado** - 25 gambrill») lo leo como
  «descompensado» (INFERIDO). Los caracteres `�` de los ejemplos son un defecto
  del export (la Ñ de PUÑOS), no míos.

### Dos clases de sesión (esto condiciona todo)

| Clase | Qué es | n sesiones |
|---|---|---:|
| **A. Con serie principal de calidad** (título Z3-Z8, `OPEN WATER`, `transicion`, o sin título y principal Z3+) | Calentamiento → principal → calma. **Aquí tiene sentido preguntar por el calentamiento.** | **51** |
| **B. Rodajes Z1/Z2** (Z1, Z2, Z1/2 NEOPRENO, o sin zona alta) | No hay calentamiento separado: la sesión ENTERA es el rodaje (coincide con la memoria «Z1 es la sesión entera»). | **94** |

Tres sesiones `Z4 + Z8` y los `Z6` van en A. 6 de las 51 de A son aguas abiertas
por tiempo (`3x8'`, `-20'`) y no se pueden medir en metros.

## 1. ¿Con qué frecuencia hay técnica en el calentamiento? (sesiones A, n=51)

Tres definiciones, de estricta a amplia:

- **Ejercicios con nombre** (PUÑOS, OK, MANOS, DESC, REMADAS, OND SUB, PMD, PM,
  GAMBRILL…): la técnica en sentido propio.
- **+ patada** (`PN`, `PN TABLA`, `PN ESP`, `PN LAT C6 PAT`): el `PIES` del generador.
- **Amplia**: lo anterior + variedad de estilos (`25M`, `M/ESP/BZ/CR`, `EST`) +
  respiración (`RESP C3-C5`) + ciclos (`10 CL PROG`).

| | Ejercicios con nombre | + patada | Amplia | Ninguna |
|---|---:|---:|---:|---:|
| **Las 51** | **19 (37 %)** | **26 (51 %)** | 44 (86 %) | 7 (14 %) |
| Temporada 24/25 (n=32) | 4 (12 %) | 8 (25 %) | 25 (78 %) | 7 |
| Temporada 25/26 (n=19) | **15 (79 %)** | **18 (95 %)** | 19 (100 %) | 0 |

- **Medido**: «casi siempre» es cierto en sentido amplio (86 %) y en la temporada
  actual (95-100 %), pero NO en la pasada: en 24/25 su calentamiento de calidad
  era sobre todo **respiración + ciclos + variedad de estilos** (p. ej. 2-ago-24:
  `8x100 AL M/ESP/BR pies ondulatorios/CR`, `2x200 resp C3-C5`, `200 10 CL PROG`)
  y casi sin ejercicios con nombre. **Es una evolución de método**: en 25/26 los
  ejercicios con nombre (`DESC`, `PUÑOS-OK-MANOS`, `REMADAS`) entran en casi todos.
- Los 7 sin técnica: 5 de julio de 2024 (días 3, 4, 5, 9 y 12), 1 de oct-2024
  (día 16) y 1 de jun-2025 (día 28).
- **Por zona de la principal** (segmentador + título; la T de «Z8» incluye los 3
  `Z4 + Z8`):

| Principal | n | ejercicios | + patada | amplia |
|---|---:|---:|---:|---:|
| Z3 | 6 | 6 | 6 | 6 |
| Z4 | 18 | 2 | 5 | 16 |
| Z5 | 5 | 3 | 3 | 5 |
| Z6 | 13 | 5 | 6 | 11 |
| Z7 | 1 | 0 | 0 | 0 |
| Z8 | 7 | 3 | 6 | 6 |

- **Medido**: NO hay menos técnica antes de Z5+ (Z5/Z6/Z8 tienen tanta o más que
  Z4). **Inferido, con cautela**: el efecto zona está confundido con la
  temporada (casi todas las Z4 son de 24/25, la época sin ejercicios; casi todas
  las Z3/Z5/Z6/Z8 con ejercicios son de 25/26). No se puede aislar la zona con
  este n.
- En las **sesiones B**: ejercicios con nombre en **45 de 94 (48 %)**; con patada
  52 (55 %); cualquier técnica amplia 60 (64 %). Los que no la llevan son los
  rodajes continuos (`5x600 Z1`, `continuo Z1`, `12x200 variados`) y los Z/NEOPRENO.
  (Regex sobre texto completo, no por trozo; subestima ligeramente por escrituras
  pegadas.)

## 2. Cuánto: metros y fracción del calentamiento

Calentamiento de las sesiones A (estimado a mano, hasta donde empieza la
serie): **600-2.400 m, mediana 1.600 m** (generador: 1.300-2.100).

Metros de técnica dentro del calentamiento (solo sesiones que la llevan):

| Definición | n | mín | p25 | **mediana** | p75 | máx |
|---|---:|---:|---:|---:|---:|---:|
| Ejercicios con nombre | 19 | 100 | 100 | **150** | 300 | 500 |
| + patada | 26 | 100 | 100 | **125** | 300 | 1.400 (*) |
| + patada, sin el caso «1.000» | 23 | 100 | 100 | **100** | 262 | 700 |
| Amplia (con RESP/CL/EST) | 38 | 100 | 200 | 550 | 600 | 1.400 |

(*) Los tres `Z5` de jun-sep 2025 abren con **`1000 variando entre pies y
tecnica nado Z1`** (1.000 m sin desglose): lo cuento como patada/técnica.

Fracción del calentamiento: ejercicios con nombre, mediana **8 %** (máx 36 %);
amplia, mediana **30 %** (p25 14 %, p75 42 %).
En 25/26 (solo ejercicios con nombre, n=15): mediana 100 m, p75 262, máx 400.

- **Medido**: el bloque de ejercicios es **más pequeño** que el 200-500 m del
  generador: la mediana son 100-150 m, y 500 m es su máximo (el 12-ene-2025). El
  rango 200-500 solo lo alcanza la definición amplia (con respiración y ciclos).
- **Inferido**: si el generador quiere imitar su calentamiento *con ejercicios
  con nombre*, el mínimo de 200 m ya es exigente; lo que él llena de más es con
  respiración, ciclos y variedad de estilos, no con más ejercicios.

## 3. Longitud de repetición y nº de ejercicios

- **Repetición** (26 sesiones con ejercicios/patada): **25 m en 25 de 26**
  (una de 50: `6x50 PN variados`). Pero casi nunca como serie plana de 25: va
  **embebida en una repetición mayor**: `4x150 50Z1-25 DESC-50Z1-25ESP`,
  `3x150 … 50Z1-25DESC-50Z1-25PROG`, `4x200 75Z1-25ESP-75Z1-25PN ESP`,
  `6x100 1.Z1 1.puños-ok-manos-prog` (la técnica son los 25 que ocupa cada
  ejercicio). Las series planas de 25/50 existen (`8x25 PN tabla`,
  `2X 6x25 PN tabla`, `4x100 tecnica puños-PMD-gambrill-progresivo`) pero son la
  minoría. **Medido** (lectura a mano). No usa 100 m de repetición de técnica
  pura.
- **Nº de ejercicios por bloque** (26 sesiones): 1 → 5; **2 → 16**; 3 → 4; 4 → 1
  (media 2,0). El generador (1-3) cuadra. Cuando encadena tres, es
  `PUÑOS-OK-MANOS` (+ `prog`).
- **Ejercicios** (nº de sesiones del entrenador, 145, que los contienen en
  cualquier parte, no solo en el calentamiento):

| # | Ejercicio | sesiones | # | Ejercicio | sesiones |
|---|---|---:|---|---|---:|
| 1 | `PN` (patada, cualquier forma) | 47 | 9 | `GAMBRILL` | 8 |
| 2 | `DESC` (descompensado) | 26 | 10 | `OK` | 7 |
| 3 | `TCA`/`TECNICA` | 17 | 11 | `REC SUB`/recobro | 7 |
| 4 | `PUÑOS` | 15 | 12 | `MANOS` | 6 |
| 5 | `PN TABLA`/`n POS` | 15 | 13 | `PMD` | 6 |
| 6 | `VML` (virajes muy largos) | 13 | 14 | `MAX DESL`/`MÁXIMO EMPUJE` | 5 |
| 7 | `PN ESP` | 13 | 15 | `PM` · `N1BZ` · `ROCE AGUA` | 4·3·3 |
| 8 | `REMADAS` | 11 | | `OND SUB`/ondulatorio | 11 |

  Aparte: estilos alternos (`25M`, `M-ESP-BZ-CR`, `EST`) en 51; respiración
  (`RESP C3-C5`, `C5/C7/C9`) en 49; ciclos (`n CL PROG`) en 22.
- **Material** (en los calentamientos A; sesiones): `AL` aletas 21, `PA` palas 12,
  `TUBO` 12, `BR` 4, `TABLA` 2; en las 145: AL 65, PA 59, BR 37, TUBO 42, TABLA 11,
  `MAT CRUZ` 5. **Los ejercicios con nombre rara vez llevan material**: lo
  llevan las patadas (`PN TABLA`, `AL 25 PN ESP`) y las series de brazos
  (`BR tubo pa 25 remadas`). `TEC PUÑOS`/`TEC TUBO` del generador no aparece
  como forma suya: él no escribe `TEC` delante (`puños-ok-manos`, `25 DESC`,
  `25 PMD`).

## 4. Posición: ¿antes o después del progresivo?

- **Medido (lectura a mano de las 26 sesiones)**: su calentamiento no es
  «N progresivo + bloque de técnica». Es una **cadena de bloques** en la que la
  técnica va **primero o intercalada**, y el progresivo/activación
  (`prog 1-4`, `6x50 prog 1-3`, `4x50 PROG 1-4`, `4x25 salidas`) **cierra** el
  calentamiento justo antes de la serie. Ejemplo literal 1-ago-25:
  `6x100/10" 1.Z1 1.puños-ok-manos-prog` → `6x50/10" prog 1-3` → serie Z6.
  No encontré ninguna con un progresivo largo delante y la técnica detrás
  (lo que hace hoy el generador: `1400 progresivo + 3x50 TEC…`).
- Lo que el generador llama «progresivo» (1.000-1.400 m de rodaje) en él es
  `Z1`/`Z1-Z2 alterno` (`8x75 4/Z1 4/PROG Z2`, `8x100 4/Z1 4/25Z1-50PROG Z2-25Z1`) y
  en las sesiones sin técnica va **primero**. Cuando hay técnica, el
  rodaje y los ejercicios se mezclan (`75Z1 – 25 DESC`), no se suman.
- **Inferido**: la regla «va detrás del progresivo» es del entrenador (18-oct)
  y podría referirse a su `prog`; en su histórico, el único `prog` que está
  *detrás* de la técnica es el corto de activación. Conviene confirmarlo con él
  antes de tocar el orden.

### ¿Técnica fuera del calentamiento?

- **Sí, mucha.** En las 51 A, ~20 llevan trabajo técnico *después* de la serie o
  dentro de ella: `200 AL ESP/Z1 4x50 PN` tras la serie (8 sesiones de Z4,
  ago-sep 2024), `400. 50 RECP C3/5 - 50Z1` de vuelta a la calma (3 de Z8),
  `100. 50 ESP 50Z1 100. PN Z1` como recuperación entre series de Z6 (3),
  `8x25/5" PN tabla` o `2x50 PN 4 pos` al final. (Conteo a mano; el nº es
  aproximado.) **Medido**: la técnica NO vive solo en el calentamiento.
- **En las B (rodajes Z1) la técnica es el contenido de la sesión**: 45 de 94 con
  ejercicios con nombre, y en ellas empieza pronto (mediana de la primera mención
  a 20 % del texto; el 56 % de las que la llevan la empiezan en el primer cuarto).

## 5. Variación

- **Medido**: no varía sesión a sesión, **varía por familia de calentamiento**.
  De las 51 A hay 32 prefijos de calentamiento distintos; 29 sesiones pertenecen
  a familias que se repiten. Respecto a la sesión anterior *de la misma zona*, el
  calentamiento se repite idéntico en **14 de 46**. En la práctica: cada tipo de
  sesión tiene su calentamiento y lo conserva **3-6 semanas** mientras progresa
  la serie, y luego lo cambia:
  - 24/25: aguas abiertas `3x8' 1º Z1 2º PROG Z2 3º 10 CL…` ×4; Z4
    `8x100 AL M/ESP/BR…` ×3 (2, 9, 16-ago), luego `AL tubo` ×2, luego
    `4x200 AL tubo + 8x100 resp/CL/PROG Z3/estilos` ×5 (14-sep a 10-oct).
  - 25/26: Z3 `8x50 1Z1-1 25M25Z1 / 4x100 75Z1-25DESC…` ×6 (30-jun a 1-sep),
    Z8 `4x100 Z1 / 400 AL 25PN ESP…` ×3 (jul-ago), Z6 `6x100 1.Z1 1.puños-ok-manos-prog`
    ×3 (con 6 → 8 repeticiones de 100 según avanza), Z5 `1000 variando entre
    pies y técnica…` ×3, Z4+Z8 `4x150 50Z1-25DESC-50Z1-25ESP…` ×3 (23-dic a 8-ene).
  - **Se aumenta el volumen del bloque con las semanas** (no los ejercicios):
    `6x100 → 8x100` en el Z6 (1-ago → 15-ago-25). **Inferido**: «dinámico» para él es
    rotar la plantilla cada pocas semanas con el bloque de la serie, no variar
    cada sesión; el generador, que varía con semilla a diario, es más
    inquieto de lo que él hace.
- **Zona de la principal**: cada zona tiene su familia propia (ver tabla de la
  §1): Z3 → `25M` + `25 DESC`; Z5 → `1000 pies/técnica` + `remadas`; Z6 →
  `puños-ok-manos`; Z8 → patada con aletas (`25 PN ESP`), sin ejercicios con
  nombre. **Inferido**: antes de Z8 usa poca técnica de brazo y sí patada;
  antes de Z3-Z6 la de brazo. n pequeño (7-13 por zona) y confundido con
  temporada (§1).

## 6. ¿Nadadores vs triatletas?

**No medible.** El corpus es **un solo perfil** (un triatleta: tiene Bike, Run y
Brick), no hay grupos en `corpus_*`. Los `GRUPO` (27 con texto) son el registro
que el atleta hace de los entrenos de su club, en otra notación; ahí la técnica
aparece como series planas ajenas al entrenador (`8x50 tec`, `4x100 tec aer1-z1`,
`3x200 (100tec-100tec)`, `500 20tec`: 5 sesiones) y NO debe usarse para calibrar
al entrenador. Para comparar nadadores y triatletas haría falta importar el
histórico de al menos un nadador puro.

## 7. Ejemplos literales (sus calentamientos con técnica)

Fechas = `WorkoutDay`; la serie va a continuación; el export pega los trozos.

1. **2025-08-01 (Z6)** — `6x100/10" 1. Z1 1. puños-ok-manos-prog 6x50/10" prog 1-3 ---------- 3x 3x100/30" Z6 …`
   (3 ejercicios encadenados en un 100, luego el progresivo corto).
2. **2025-06-30 (Z3)** — `8x50/10" 1 Z1 - 1 25M25Z1 4x100/10". 75Z1-25DESC 4x200/15" 50Z2-150Z1. saltando estimulo 2x400/10" 100Z1 - 100 prog Z3 800 LOCOMOTOR Z1-Z3`
   (técnica ≈ 100 m de `M` + 100 m de `DESC` dentro de ≈ 2.400 m).
3. **2025-12-23 (Z4 + Z8)** — `4x150/10" 50Z1-25 DESC-50Z1-25ESP 800/20" AL PA Z1 2x 200 5CLPROG-5CLZ1 4x50 PROG 1-4 3x 5x100/15" Z4 4x25/30" Z8 …`
   (técnica primero, activación `PROG 1-4` la última; repetida el 30-dic y el 8-ene).
4. **2025-01-10** — `2x 200 AL. 25 OND SUB/ 25 Z1 200 RESP C3/C5 200 25 tecnica-25 prog PUÑOS/MANOS/OK/PROG 8x25 PN TABLA 4 POS. ----- 2x200/ 10" tubo br. 25 remadas / 25 Z1 ----- 2x 8x50/10" prog 1-4 Z3-Z6 …`
   (el más técnico: ≈ 500 m de ejercicios con nombre + 200 patada + 200 respiración; 5 ejercicios distintos).
5. **2025-06-26 (Z5)** — `1000 variando entre pies y tecnica nado Z1. 4x200/15" br tubo pa (25 rem - 25 prog) 8x50/10" prog 1-4 2x300/1' Z5`
   (ejercicio de brazo con tubo y palas; la activación cierra).
6. **2024-08-02 (Z4)** — `8x100/10" AL M/ESP/BR pies ondulatorios/CR 2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1 2x 10x50/10" Z4 200 AL ESP/Z1 4x50 PN 100 Z1`
   (estilo 24/25: variedad y respiración, sin ejercicios con nombre; más técnica *después* de la serie).
7. **2026-06-30 (Z6)** — `3x300/20" 100.Z1 100. 25DESC-25Z1 100. 25 PUÑOS- 25 Z1-25 MANOS-25 PROG 500/40" AL PA. LOCOMOTOR Z1-Z2 2x200/20" 100Z1 100. 5CL PROG-5CL Z1 8x25/10" prog 1-4 3x 6x50/10" Z6 …`
8. **2024-07-10** — `6x200/10". 25 pn lat c/6pat - 75Z1 . 25 puños - 75Z1 2x400/20" 1º 100Z1-100progZ3 …`
   (patada lateral y puños, 25 m cada uno dentro de un 200).
9. **2026-05-26 (Z4)** — `3x150/15" 50Z1-25DESC-50Z1-25PROG ---- 3x150/15" TUBO pa 25REM-50PROGZ2 ---- 2x 8x50/10" PROG 1-3 200 AL 100Z1 ---- 8x100/15"Z4 8x25/5" PN tabla`
   (dos ejercicios, cada uno ligado a su propio progresivo corto).
10. **Rodaje Z1, 2025-12-29** — `8x100/10" AL 1º 75Z1 25 ESP 2º 75Z1 25 PN ESP 8x75/10" 2-25 PUÑOS-25 OK-25 PROG 2-25 REC SUB - 25 PMD - 25 PROG 8x50/10" 25 estilo propio 25 Z1 8x25/10" PROG 1-4 2x400/20" MAT CRUZ 3x200/10" TUBO 75Z1 - 25Z3`
    (en un rodaje la técnica es la sesión).

## 8. Qué implica para el generador (todo INFERIDO; decide él)

1. **Los metros**: su bloque de ejercicios con nombre es mucho más pequeño que el
   200-500 del generador (mediana 100-150 m, máx 500); lo grande de su
   calentamiento es respiración + ciclos + variedad de estilos. Si «técnica» en
   la app es solo ejercicios, una banda 100-300 m se parece más a él; si incluye
   los otros tres conceptos, la banda actual es razonable.
2. **La repetición**: él escribe la técnica como **25 m dentro de una repetición
   de 75-200** (`50Z1-25DESC-50Z1-25ESP`), no como `3x50 TEC PUÑOS`. Hoy el
   generador solo sabe emitir series planas.
3. **La posición**: su técnica va **delante o mezclada** y el progresivo corto
   **cierra**; el generador pone `progresivo + técnica`. Es lo más discordante.
4. **La variedad**: rota por familia cada 3-6 semanas y crece el volumen, no
   cada día. El generador cambia de semilla cada día (decisión suya del 19-oct:
   «dinámicos»; esto solo dice que él no lo hace así en su histórico).
5. **La zona**: la hipótesis «menos técnica antes de Z5+» NO sale del histórico
   (§1); no se puede probar ni refutar con n=51 y temporada confundida.
6. **No medible aquí**: nadadores vs triatletas (n=1 perfil) y qué quiere decir
   `DESC` (conviene preguntárselo y meterlo al glosario si es lo que parece).

## 9. Reproducibilidad

Scripts de trabajo (no versionados) en la carpeta temporal de la sesión:
`load.py`, `seg.mjs` (usa `classifySession`/`mergeRuns`), `auth.py` (criba),
`coach.py`, `stats.py`, `statsB.py`. La codificación a mano de las 48 plantillas A
está dentro de `stats.py` (diccionario `setc`). Las cifras de §2 salen de esa
tabla; si el entrenador corrige una lectura (p. ej. `DESC`), se recalculan.
