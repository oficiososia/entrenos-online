# El mapa de la temporada, leído de sus sesiones

> **Qué es esto.** El diseño de lo que el entrenador pidió el 22-oct-2026:
>
> > *«La idea es que entiendas de todas sus sesiones cuando se parecen para poder
> > sacar ya el mapa de la temporada e ir trabajando a partir de ahí.»*
>
> **Fecha**: 2026-10-22 · **Base**: rama `main-pdlofp` sobre `f9416a10`.
> **Método**: lectura de código + **medición en solo lectura** sobre
> `corpus_sesiones` (lo PLANIFICADO de TrainingPeaks) de los tres atletas reales
> del grupo Adarraga. El script vive fuera del repo (scratchpad de la sesión,
> `mapa-temporada-medicion.ts`); sus cifras están abajo con su procedencia.
> **Estado (22-oct, tarde)**: decisiones D1-D10 **tomadas** (§4.0). **F1 y F2
> construidas** (`lib/corpus/mapa-de-temporada.ts` y `-queries.ts`, con sus
> tests), sin llamante en la app todavía. **F3 sin construir**: su caso concreto
> (Adarraga) está en §6 con la tabla semana a semana, pendiente de su visto
> bueno. Nada escrito en la BD.

---

## §0 · Cómo se lee

| Marca | Significa |
|---|---|
| **HOY** | Lo que el sistema hace ahora; lleva `fichero` o `tabla.columna` |
| **MEDIDO** | Cifra sacada hoy de la BD por el script; lleva la consulta o la sección del script |
| **HIPÓTESIS** | Lectura mía de lo medido que **él no ha confirmado** |
| **PROPUESTA** | Lo que sugiere este documento; nadie lo ha aprobado. Los números que él no ha dado van **«a calibrar»** |

Vocabulario (VOCABULARIO.md y mini-semana §0.1): aquí **«bloque» = mesociclo**;
**«familia»** = sesiones que se parecen (su «bloque» de la biblioteca es otra
cosa y aquí no aparece); **«sesión tipo»** y **«mini semana»** son las de
`lib/periodization/mini-semana.ts`.

---

## §1 · Qué existe ya — inventario (norma «UN concepto, UN sitio»)

### 1.1 Construido Y llamado

| Pieza | Qué hace | Quién la llama (HOY) | Sirve para el mapa |
|---|---|---|---|
| `corpus_sesiones` + `lib/corpus/sesiones.ts` (`leerSesionesDelPerfil`) | La ÚNICA lectura de lo planificado de un perfil, paginada | resumen, veredicto, temporadas pasadas, importador | **Es la entrada.** Ni una lectura nueva |
| `lib/corpus/perfil.ts` (`perfilDelAtleta`) + `corpus_identidad` | Único paso atleta → seudónimo | importador, `leer.ts` | Para leer los 3 del grupo |
| `lib/corpus/leer.ts` | ÚNICA puerta para enseñar/pasar el corpus a un modelo | ficha «Temporadas pasadas» | Si algo va a un modelo, va por aquí |
| `lib/corpus/temporadas-core.ts` | Temporadas = ventanas sobre una línea continua (corte 1-nov) | importador, resumen | El mapa **no** usa el corte: usa fronteras reales (§3.5) |
| `lib/corpus/continuidad.ts` (`coserTemporadas`) | Frontera entre temporadas: carga a los dos lados, bloque que cierra/abre, progresiones que siguen | `temporadas-pasadas.ts` | Su cuenta de carga por semana es la misma que necesita el mapa: **se reutiliza, no se copia** |
| `lib/corpus/reglas-de-lectura.ts` | Reglas validadas (consolidación anuncia cierre, notación cambia, fuerza declara fase, nunca lo ejecutado…) con procedencia | prompt del resumen | Son las reglas del mapa; el mapa las **ejecuta** en código |
| `lib/ai/resumen-temporada-historica.ts` + `lib/corpus/resumen-core.ts` + `veredicto.ts` | UNA llamada por temporada → idea, bloques, competiciones, progresiones, **con citas** (lunes + sN); veredicto confirmar/corregir | `POST /api/corpus/resumen-temporada`, ficha | Ya es «el mapa en prosa». Estado MEDIDO: Gonzalo/Alejandro/Iván con sus 2 temporadas **pendientes** (sin generar); solo el perfil de pruebas `2784b19b` tiene 2 generadas, sin veredicto |
| `lib/importacion-tp/planificadas-al-calendario.ts` (sin commitear hoy, otro agente) | Lo planificado de sep-oct → entreno «Libre» en SU calendario (decisión A, 22-oct) | importador | El Libre guarda TEXTO, no estructura, y los totales por disciplina no lo cuentan (salvo fuerza): **el mapa no debe leer los Libres**, lee el corpus |
| `lib/periodization/mini-semana.ts` + `-queries.ts` + `mesocycle_week_sessions` | La mini semana de un bloque: `SesionTipo` {día, orden, disciplina, tipo `suave/larga/series/tecnica/gym`, zonas, carácter, duración, nota} | panel bajo el mapa, «＋», «Poner la semana», mapa | **Es el destino** de la semana tipo medida (§3.3). MEDIDO: 0 filas en el plan del grupo |
| «Poner la semana» (`poner-la-semana.ts` + `-queries.ts`, `app/(app)/periodization/poner-la-semana-actions.ts`) | Materializa la mini semana en una semana concreta, con firma y deshacer | panel de la mini semana | El camino para que el mapa leído se convierta en semanas |
| El mapa (`lib/periodization/mapa-temporada/`: `borrador.ts`, `casillas-guardadas.ts`, `escribir-cambios.ts`, `casilla-deducida.ts`, `horas-de-la-mini-semana.ts`) | Bloques × deporte (fase, foco, sin carga, nota), horas, carga prevista; **«lo que el motor proponga entra como borrador editable»** (`borrador.ts`) | pestaña Temporada del grupo y del atleta | **Es el destino** de bloques, casillas y horas. MEDIDO: plan del grupo `a5832b89` = 5 bloques desde 19-oct, **casillas vacías** |
| Plan del grupo (`lib/grupos/*`: `estructura-del-plan`, `hueco`, `aplicar-plan`, `quien-manda`) | Huecos por semana/día; «Aplicar» al atleta; excepción del atleta → grupo → ficha | ficha del grupo | Donde va **lo común** de los tres; las separaciones van como excepción del atleta |
| La Foto (`foto-plan-puesto.ts`, `foto-del-plan.ts`, solo lectura) | Cuenta lo PUESTO por zona y semana | `/athletes/[id]/temporada?vista=foto` | No se toca: se llena sola cuando se pongan las semanas |
| Tabla de volúmenes (`lib/strava/volumenes.ts`) | Hecho vs planificado por semana/mes | pestaña Carga | Lo planificado ahí es lo PUESTO, «nunca el presupuesto de la Foto» — tampoco el corpus |
| `lib/library/firma-exacta.ts` | «Es el mismo entreno» (notación canónica) | todas las puertas que escriben peldaños | Nivel 1 posible de «misma sesión» si el lector la lee (ver §2.6) |
| `lib/workouts/parser.ts` + `sesion-leida.ts` + `summarizeWorkload` | El lector y su volumen/reps | todo | MEDIDO: 74 parsed / 34 partial / 3 unparsed de 111 con texto — sirve para medir **qué cambia** dentro de una familia, no para decidir quién se parece |
| `lib/library/lectura-de-entreno.ts` | La lectura instantánea del panel «Escribir un entreno» | ese panel | No aplica (es de UNA sesión pegada) |

### 1.2 Solo diseño, script o algo con otro fin

| Pieza | Estado | Consecuencia |
|---|---|---|
| **Detector de escaleras** (esqueleto, Jaccard 45/55, 0,72/0,58/24 días) | **Solo método documentado** (`docs/specs/importacion-historico-coach/progresiones.md` §1); el script original no se guardó; la reimplementación (`scripts/analisis-historico-tp.ts`) está **archivada** | No hay en `lib/` ningún detector de «sesiones que se parecen». Es lo que falta construir — **una vez**, en `lib/corpus/` |
| `lib/library/cluster-blocks-into-families.ts` | Construido, pero agrupa **casillas del catálogo** por (disciplina, zona, objetivo) | Otro concepto (familia del catálogo); no se reutiliza para sesiones del corpus |
| `lib/library/find-similar-blocks.ts` | RAG por disciplina/zona/tags para el proponedor de progresiones | Otro fin |
| `lib/workouts/ladder-grammar.ts` | Lee/sitúa/construye peldaños de UNA escalera del catálogo | Útil más tarde para «guardar esta familia como escalera»; no para detectarla |
| Consultas y premarcado del corpus (`corpus-historico/propuesta.md` §5) | Diseño | El mapa es su primer consumidor real |
| `workout_families` | Tabla del catálogo (familia ↔ casillas N1-N10) | Otro concepto: sus familias son de la biblioteca, no de su calendario |

**Conclusión del inventario.** Todo lo de DESTINO existe (bloques, casillas,
horas, mini semana, Poner la semana, plan del grupo, excepciones). Lo de
ENTRADA existe (corpus, lectura única). **Falta exactamente una pieza**: el
lector determinista que agrupa sesiones parecidas y de ahí saca bloques y
semana tipo. Y no puede ser un mapa paralelo: es un **proponedor del borrador**.

---

## §2 · Lo medido (sep-oct 2026, los tres)

Ventana `2026-09-01..2026-10-26`. MEDIDO: Gonzalo 77, Alejandro 70, Iván 47 =
**194 sesiones**; 70 sin texto (bici/carrera: el rodaje se dice con la duración).
El corpus tiene además sus dos temporadas completas (desde `2024-11-01`;
Gonzalo 1.317 filas, Alejandro 1.250, Iván 942), que se usan como referencia
del umbral.

### 2.1 La repetición manda: 194 sesiones = 37 esqueletos

| Deporte | Sesiones | Esqueletos distintos |
|---|---|---|
| Natación | 73 | 20 |
| Bici | 53 | 6 (+ «sin texto») |
| Carrera | 55 | 9 (+ «sin texto») |
| Fuerza | 13 | 2 |

**Consecuencia de método (MEDIDO).** Un percentil sacado de la ventana sale
**1,00** en todas las disciplinas: las repeticiones literales (y el mismo texto
en dos atletas) llenan la distribución. El método que funciona tiene **dos
niveles**:

1. **Misma sesión** = mismo esqueleto (números → `#`, sin acentos, comillas
   ASCII, nunca el título salvo en fuerza, donde el título ES la dosis).
2. **Variante de la familia** = esqueletos distintos con similitud
   `0,45·J(tokens) + 0,55·J(bigramas)` ≥ umbral, agrupados por enlace medio.

### 2.2 El umbral por percentil (y por qué no el 0,72 fijo)

Percentil sobre los pares de **esqueletos distintos** de TODO su corpus (dos
años, los tres atletas). MEDIDO:

| Deporte | Esqueletos en 2 años | P50 | P90 | P95 | **P99** |
|---|---|---|---|---|---|
| Natación | 238 | 0,29 | 0,43 | 0,47 | **0,66** |
| Bici | 151 | 0,09 | 0,39 | 0,51 | **0,75** |
| Carrera | 188 | 0,15 | 0,42 | 0,50 | **0,76** |
| Fuerza | 16 | 0,46 | 0,76 | 0,82 | **0,88** |

- El **0,72 fijo** de `progresiones.md` cae casi en el P99 de bici y carrera,
  pero en natación es **más estricto** que su P99: partiría familias de nado.
- **Sensibilidad** (MEDIDO): con P95 las 4 familias de series de carrera (las
  del bloque viejo Z5, la de Z4 de Alejandro, la de 1′ Z5 del bloque nuevo, la
  de 4′ Z4) se funden en una de 19 sesiones — malo. Con P99 salen separadas.
  En natación P95 y P99 dan **los mismos grupos**.
- **PROPUESTA**: P99 por deporte sobre el corpus entero del entrenador (a
  calibrar; se recalcula al importar).

Con P99: **21 familias de 2+ sesiones cubren 190 de 194**; quedan 4 sueltas
(«open water», «9x300 variado», «variiaados», «0W»: aguas abiertas y nados
libres de víspera).

### 2.3 Las familias y qué cambia entre repeticiones

Leído de la cadena por atleta (sección «Grupos» del script):

| Familia (día) | Quién | Semanas | Qué cambia | Lectura |
|---|---|---|---|---|
| Nado técnica L `2X 8x75 … TUBO pa` | Gon+Iván (+Ale 19-oct) | 28-sep → 19-oct | idéntica ×2, luego 2000 → 2400 → 2800 m | repetir y luego **subir volumen** (+20 %/sem) |
| Nado técnica X `… AL N1BZO … REM` | Gon+Iván | ídem | idéntica ×2, luego `6x→8x` en las 4 series, 2100 → 2700 → 3000 | ídem, la palanca es el **nº de repeticiones** |
| Nado técnica J `… recobro … MAT CRUZ` | Gon+Iván | ídem | idéntica ×2, + `8x50 PROG`, luego `2x200→2x300` | ídem |
| Nado técnica V `… SUB OND …` | Gon+Iván | ídem | idéntica ×2, `4x→6x→8x` en tres series, 2000 → 2500 → 3000 | ídem |
| Bici J `4x15' fáciles` | Gon+Iván | 1 → 22-oct | 15′ → 17′ → 20′ → 22′ (60 → 88 min) | **subida de volumen** semanal (~+10-15 %), mismo esqueleto |
| Bici S/D sin texto (larga) | los tres | todas | Gon/Iván 2h00 → 2h15 → 2h40 → 2h50 | la larga sube cada semana |
| Carrera X `16'Z1 4x40" PROG …Z5… 10'Z1` | Gon (+Iván 2 de 4) | 30-sep → 21-oct | 8x1′Z5 → 10x1′Z5 → 4x(1′Z5/1′Z6) → 3x(1′Z5/1′Z6/30″Z7); volumen ~50 min constante | **sube la ZONA, no el volumen** |
| Gym L «acumulado» / V «circuito» `3x8 (20) ~65 % 1RM` | Gon+Iván (+Ale 19-oct) | desde 5-oct | idéntico 3 semanas | dosis consolidada; el gym **entra en la 2ª semana** del bloque |
| Nado V Z4 (bloque viejo) | Alejandro | 4-sep → 16-oct | 23 → 25 → 30x100Z4 → **12x200Z4** → 5x200Z4 → «0W» | acumular → **consolidar** (menos trozos, más largos) → cerrar. Es la regla «la consolidación anuncia el cierre» (corpus §10), vista otra vez |
| Carrera X Z4 (bloque viejo) | Alejandro | 9-sep → 14-oct | 2x8′ → 3x6′ → 6x4′ → 5x4′ → 4x4′ → 4x3′Z3 | sube el tiempo en Z4 partiéndolo, y baja al afinar |
| Bici M Z4 (bloque viejo) | Alejandro | 17-sep → 6-oct | 8 → 10 → 8 → 6 × 2′Z4 | pico y afinamiento |

**Precedentes (MEDIDO, sección «Precedente» del script).** Las familias del
bloque viejo y la fuerza **vuelven** de temporadas anteriores (mejor similitud
≥ umbral; el esquema de fuerza «circuito» ya estaba el 3-oct-2025). Las del
**bloque nuevo** —los 4 nados de técnica, la bici `4xN' fáciles`, la carrera
de 1′ Z5→Z7— **no tienen precedente** ≥ umbral en dos años (mejor 0,36-0,71):
son nuevas. Confirma la regla «su notación cambia entre temporadas»: buscarlas
por su texto de otros años no las encontraría.

### 2.4 La semana tipo existe y es estable

Firma de semana = conjunto (día × deporte × tipo); Jaccard con la anterior.
MEDIDO:

| | 05-oct | 12-oct | 19-oct |
|---|---|---|---|
| Gonzalo | 0,64 | 0,73 | 0,73 |
| Iván | 0,57 | 0,60 | 0,67 |

Antes del 28-sep la firma de Gonzalo cae a 0,36 → 0,19 → vacía (afinamiento y
carrera) y la de Alejandro se mueve 0,06-0,67 hasta caer a 0 el 19-oct (cambio
de bloque).

**La mini semana del bloque nuevo, medida** (Gonzalo, idéntica en Iván la 1ª y
la 4ª semana):

| L | M | X | J | V | S | D |
|---|---|---|---|---|---|---|
| Nado técnica · Carrera suave 30′ · Gym (desde 2ª sem) | Bici suave 1h30 | Nado técnica · Carrera series Z5→Z7 | Nado técnica · Bici Z1 4xN′ | Nado técnica · Carrera suave · Gym (desde 2ª sem) | Bici larga 2h→2h50 | Carrera larga 1h-1h05 (desde 3ª sem) |

Horas planificadas por semana (MEDIDO): Gonzalo 8,9 → 11,5 → 12,8 → 13,7;
Iván 9,4 → 10,9 → 12,4 → 14,4. Nado en metros **idéntico** en los dos
(8.100 / 8.100 / 10.000 / 11.600): el plan de nado se escribe en metros y
cada uno tiene su duración. **Sin descarga en las 4 primeras semanas**
(HIPÓTESIS: la 5ª, desde 26-oct, sería la descarga de un ciclo 4+1; no hay
filas aún para verla).

### 2.5 Qué comparten y dónde se separan

| Par | Firma de semana (Jaccard) | Misma familia el mismo día |
|---|---|---|
| Gonzalo–Iván, 28-sep | **1,00** | **1,00** |
| Gonzalo–Iván, 5 y 12-oct | 0,79 | 0,79 |
| Gonzalo–Iván, 19-oct | **1,00** | **1,00** |
| Gonzalo–Alejandro, 31-ago | 0,80 | 1,00 |
| Gonzalo–Alejandro, 7-sep → 12-oct | 0,11-0,38 | 0,05-0,13 |
| Alejandro–cualquiera, 19-oct | 0,23 | 0,23 (solo tiene el lunes) |

- **Plan del grupo** = Gonzalo + Iván desde el 28-sep; textos idénticos el
  mismo día en todos los días compartidos (8/8 carrera, 11/11 bici, 4/4 en cada
  nado y en la fuerza).
- **Iván se separa en la carrera**: en la 2ª semana el X de series es para él
  carrera suave y no tiene la de domingo; horas de carrera 1,7 vs 2,8 y 2,0 vs
  3,0. En la 3ª semana además mueve la bici del M al L y la larga del S al D.
  En la 4ª vuelve a ser idéntico (3,2 h los dos). HIPÓTESIS: recorte de
  carrera por carga o lesión, no un plan distinto.
- **Alejandro va en otro tramo**: compartió con Gonzalo la semana del 31-ago,
  siguió un bloque específico Z4 hasta el 12-oct y entra al del grupo el
  **19-oct** (su lunes ya es la familia del grupo: nado técnica L + gym L).
  Desde el 16-oct no hay más filas suyas.

### 2.6 Carreras y fronteras (sin fila de competición)

`athlete_goal_events` no tiene ninguna carrera de los tres en sep-oct 2026
(MEDIDO). Por la forma (regla «competiciones sin fila»):

- **Gonzalo**: semana del 14-sep a 7,0 h (afinamiento), sábado 19-sep nado
  1.000 m «variados» + bici 50′ (víspera), y **8 días sin nada** (20 → 27-sep).
  HIPÓTESIS: carrera el **20-sep**.
- **Alejandro**: 12x200Z4 (consolidación) el 9-oct, 5x200Z4 el 15-oct, «0W»
  (aguas abiertas, 700 m) el viernes 16-oct, semana del 12-oct a 6,3 h y sin
  sábado ni domingo. HIPÓTESIS: carrera el **17 o 18-oct**.

**Fronteras de bloque (MEDIDO + HIPÓTESIS)**: Gonzalo e Iván, bloque nuevo
desde el **28-sep**; Alejandro, desde el **19-oct**. El plan del grupo en la
app (`a5832b89`) empieza el **19-oct**: su primer bloque (19-oct → 15-nov) va
**3 semanas por detrás** del bloque real de Gonzalo e Iván. Y el corte del
corpus (1-nov) partirá este bloque en dos temporadas — el mapa no debe usar el
corte.

---

## §3 · La propuesta: qué es «el mapa de la temporada» leído

### 3.1 Una frase

**Una LECTURA determinista de lo que él planificó** —bloques, mini semana de
cada bloque, horas, familias con su progresión y carreras deducidas—, **cada
dato con las semanas y sesiones que lo prueban**, que entra como **BORRADOR**
en el mapa que ya existe y se acepta casilla a casilla. No es una pantalla ni
una tabla nueva: es un proponedor más del borrador (`borrador.ts`: «lo que el
motor proponga entra aquí como borrador editable»).

### 3.2 Qué produce (la forma)

`LecturaDeTemporada` (PROPUESTA, puro):

- **familias**: id, deporte, esqueleto, sesiones (ids de `corpus_sesiones`),
  atletas, día(s) de la semana, tipo de sesión, y la **cadena** por atleta con
  la palanca de cada paso (`idéntica` · `volumen↑` · `volumen↓` ·
  `consolidación` = mismo volumen ±5 %, menos trozos · `zona↑` · `forma`).
- **bloques**: desde (lunes) · hasta (domingo) · cierre (descarga · carrera ·
  consolidación · sin ver) · **procedencia** (lunes de cada semana y la regla
  que puso la frontera).
- **por bloque**: la **mini semana** como lista de `SesionTipo` (la MISMA forma
  de `mini-semana.ts`: día, orden, disciplina, tipo, zonas, duración); las
  **horas** por semana y deporte; la **casilla** por deporte (zona dominante de
  calidad, igual que `casilla-deducida.ts`); y lo que **no es de la semana tipo**
  (sesiones que no cuadran, con sus ids).
- **grupo**: lo común (sesión tipo presente en todos los atletas del grupo ese
  bloque) y **las separaciones por atleta** (qué sesión tipo no tiene, o tiene
  otra, y en qué semanas).
- **carreras deducidas**: fecha probable, señales (afinamiento, víspera,
  silencio), sesiones que lo prueban. Nunca se escriben solas.

### 3.3 Dónde va cada cosa (sin concepto paralelo)

| Lo leído | Destino que YA existe | Gesto |
|---|---|---|
| Bloques | `mesocycles` del plan, vía el borrador del mapa (`borrador.ts` → `escribir-cambios.ts`) | Él acepta los límites; nunca de un clic |
| Mini semana del bloque | `mesocycle_week_sessions` vía `guardarMiniSemana` | Panel de la mini semana con la propuesta precargada |
| Casilla por deporte | `mesocycle_discipline_intent` vía `casillas-guardadas.ts` | Igual que hoy la «deducida»: se enseña, él la hace suya con un toque |
| Horas por semana | `mesocycles.weekly_hours_target` / `microcycles.planned_hours_override` | Celda «Horas» del mapa |
| Lo común del grupo | El plan del grupo (`group_plan_slots` vía «Poner la semana») | Ya existe |
| Separación de un atleta (D8) | **Posible lesión/restricción** a confirmar: si la confirma, es una lesión con sus etapas (`crearLesion`, `lib/athletes/lesiones/lesiones-escritura.ts`) y «Aplicar» del grupo ya la adapta (`adaptarPorLesion`). Nunca una excepción permanente | Se enseña como fila del atleta bajo el grupo, con «¿lesión?» |
| Familias y su progresión | **No se guardan** como entidad nueva: son la procedencia de la mini semana y el peldaño de «Poner la semana». Si una familia se quiere en la biblioteca, va por las puertas de siempre (`firma-exacta.ts`, `catalog-cell-core.ts`) | Opcional, decisión 7 |
| Carreras | `athlete_goal_events` (`competiciones-core.ts`) | Él la confirma con fecha |
| Idea en palabras | El resumen de temporada que ya existe (`corpus_temporadas.resumen`) | Decisión 6 |

**La Foto, la tabla de volúmenes y la carga prevista no se tocan**: se llenan
solas cuando las semanas se pongan.

### 3.4 Qué se calcula determinista y qué pediría un modelo

**Todo determinista** (PROPUESTA): esqueleto, similitud, umbral por percentil,
familias, palanca entre repeticiones, tipo de sesión, firma de semana, fronteras,
mini semana, horas, común vs separación, carreras por la forma. Lo medido en §2
sale íntegro sin modelo.

Un modelo **solo** para poner en palabras la idea del bloque («base aeróbica con
técnica de nado»), y ya existe: el resumen de temporada. PROPUESTA: si se usa,
que reciba la lectura determinista como hechos con sus ids, para que sus citas
salgan de ahí y no de releer 600 filas.

### 3.5 El algoritmo (PROPUESTA; números a calibrar)

1. **Leer** con `leerSesionesDelPerfil` los perfiles del grupo (el corpus
   entero: el percentil sale de ahí; la lectura, de la ventana pedida).
2. **Esqueleto** de cada fila (§2.1). Sin texto en bici/carrera →
   «rodaje por duración» (la regla del 22-oct, `sesion-sin-texto.ts`).
3. **Nivel 1**: colapsar esqueletos idénticos.
4. **Umbral**: P99 por deporte de los pares entre esqueletos distintos del
   corpus entero (`percentil_familia`, a calibrar).
5. **Familias**: enlace medio entre esqueletos ≥ umbral.
6. **Palanca** entre repeticiones consecutivas del mismo atleta: volumen
   planificado (m en nado, min en bici/carrera) y reps del lector
   (`summarizeWorkload`); ±5 % = mismo volumen (a calibrar).
7. **Tipo de sesión** (`suave/larga/series/tecnica/gym`): fuerza → gym;
   zona ≥ Z4, o Z3 con series → series; nado con ≥4 marcas de técnica (PN, PA,
   AL, TUBO, recobro, ESP, BZ, SUB, OND…) → técnica; la más larga de la semana
   y ≥1,3× la mediana del atleta → larga; el resto, suave. Las marcas y el 1,3
   a calibrar.
8. **Firma de semana** (día × deporte × tipo). **Frontera** donde la Jaccard
   con la semana anterior cae por debajo de su percentil bajo (a calibrar),
   **o** tras un silencio ≥4 días, **o** tras una consolidación + caída de
   volumen, **o** donde cambia el esquema de fuerza (regla validada). Toda
   frontera dice cuál de las reglas la puso.
9. **Mini semana del bloque** = para cada (día, deporte), la sesión tipo que
   aparece en ≥ la mitad de sus semanas (a calibrar), con su zona dominante y la
   duración de su primera semana; lo que aparece menos queda como «no es de la
   semana tipo».
10. **Grupo**: sesión tipo en todos → común; en alguno → separación del atleta.

**Innegociable** (no se calibra): nunca lo ejecutado; nunca el título como
señal (salvo la dosis de fuerza); toda cifra con sus ids; nada se escribe sin su
toque. **Variación** (se calibra): el percentil, el ±5 %, el 1,3×, la mayoría
de la mini semana, las marcas de técnica.

### 3.6 La pantalla (PROPUESTA)

Ninguna pantalla nueva. En la pestaña **Temporada del grupo**, sobre el mapa:

- El borrador llega **ya rellenado** con lo leído: los límites de bloque, la
  casilla deducida de cada deporte y las horas. Cada celda con lo leído lleva el
  mismo punto que hoy distingue «deducida»; tocarla abre la lista de sesiones
  que la prueban (fecha + texto, como las evidencias de «Temporadas pasadas»).
- El panel de **mini semana** del bloque, precargado: la rejilla L-D × deporte
  con códigos cortos (`N·t`, `B·Z1 4x15'`, `C·S Z5`, `F`), y bajo el grupo una
  fila por atleta solo con lo que se separa.
- Tabla densa, sin leyendas ni textos explicativos; todo táctil (iPad 1366×1024
  y 1024×1366, sin hover).

### 3.7 Fases

| | Qué | Dónde | Estado |
|---|---|---|---|
| F1 | El lector puro: esqueleto, umbral por percentil de la referencia, familias, palanca, tipo (el deductor único), firma, fronteras, mini semana, núcleo del grupo, posibles restricciones, carreras probables | `lib/corpus/mapa-de-temporada.ts` (+ `.test.ts`, 29 casos sobre una temporada sintética con la forma medida) | **HECHO 22-oct** |
| F2 | Su lectura: seudónimo (`perfilDelAtleta`), corpus entero (`leerSesionesDelPerfil`) recortado a la ventana en memoria, lesiones (`leerLesionesConEtapas`) | `lib/corpus/mapa-de-temporada-queries.ts` (+ `.test.ts`, 4 casos) | **HECHO 22-oct**; sin llamante en la app |
| F3 | Que el mapa del grupo reciba lo leído como BORRADOR que él revisa | §6 | Pendiente de su visto bueno a la tabla de §6 |
| F4 | Enseñárselo: «¿es esto lo que hiciste?» | — | — |

**Contrastado con los datos reales** (script del scratchpad
`mapa-lector-real.ts`, solo lectura): el lector de F1/F2 reproduce la
medición de §2 — umbrales 0,66/0,75/0,76/0,88, 21 familias de 2+, bloque de
Gonzalo e Iván desde el 28-sep, carreras probables Gonzalo 20-sep (con
silencio) y Alejandro 17-oct, núcleo Gonzalo+Iván del 28-sep al 19-oct y la
posible restricción de Iván en carrera las semanas del 5 y 12-oct
(1,7/2,8 h y 2,0/3,0 h), sin lesión registrada que la cubra
(`athlete_injuries` vacía para los tres: «a confirmar»). 2,8 s para los tres
atletas con sus dos años.

**Dos correcciones a §2 y §3 al construir**:
- La regla «la consolidación anuncia el cierre» queda como **señal**, no como
  frontera: `docs/investigacion/progresion-historico-vs-app.md` la refuta en
  sus históricos [R]. Y el 30x100 → 12x200 de Alejandro no es «consolidación»
  con D10 (mismo volumen ±5 %): baja un 15 %. El lector lo llama
  `trozos_mas_largos` (menos trozos, más largos, sin subir volumen).
- El tipo de sesión es el del deductor único `deducirTipoDeSesion`
  (`lib/athletes/lesiones/tipo-de-sesion.ts`), no el de mi script de medición.
  Por eso los recuentos de tipo cambian (técnica 47, larga 37). **Hallazgo
  sobre ese deductor**: con dos sesiones de la misma disciplina y la misma
  duración máxima en la semana, las dos salen «larga» (`d >= max`). Con sus
  carreras de 30′ sin texto del lunes y el viernes pasa: el viernes de Gonzalo
  sale «larga · 30′». Es de la gestión de lesiones; no se ha tocado.

## §4 · Decisiones para el entrenador (encuesta)

### 4.0 Lo decidido (22-oct-2026, el entrenador, transmitido por el coordinador)

| | Decisión | Quién | Cómo queda en el código |
|---|---|---|---|
| D1 | Misma sesión = mismo esqueleto | el entrenador acepta la rec. | `esqueletoDe`, nivel 1 |
| D2 | P99 de sus dos años, por deporte | el entrenador acepta la rec. | `PARAMETROS_MAPA_DE_TEMPORADA.percentilDeFamilia` |
| D3 | Sin texto = rodaje por duración; la más larga de la semana, larga | el entrenador acepta la rec. | `rodajeDeSesionSinTexto` + `deducirTipoDeSesion` |
| D4 | **Adelantar el bloque/plan del grupo al 28-sep** | el entrenador | Ya hecho por otro agente: el plan `a5832b89` empieza el 28-sep con un bloque de base 28-sep..18-oct (C, C, I sin descarga) |
| D5 | Carreras deducidas como «probables»; él pone nombre y fecha | el entrenador | `carrerasProbables`, nunca se escriben solas |
| D6 | Sin modelo para la idea del bloque | el entrenador acepta la rec. | — |
| D7 | Las familias **no** van a la biblioteca: solo procedencia en el mapa | el entrenador | `familias` no se guarda; viaja como procedencia |
| D8 | **No es una excepción: «Iván tiene una lesión».** El mapa detecta «atleta del grupo que se separa» y lo propone como posible lesión/restricción a confirmar, casada con la gestión de lesiones (`lib/athletes/lesiones/*`, `injury_stages`, `adaptarPorLesion` en «Aplicar») | el entrenador | `posiblesRestricciones` con `explicadaPor` (la lesión que cubre esas semanas, o null = a confirmar) |
| D9 | Menos de la mitad de las semanas → fuera de la mini semana | el entrenador acepta la rec. | `mayoriaDeLaMiniSemana: 0.5` |
| D10 | Mismo volumen = ±5 % | el entrenador acepta la rec. | `mismoVolumen: 0.05` |

Lo que queda abajo es la encuesta tal como se le pasó, con su recomendación
**(rec.)**.

**D1. ¿Qué es «la misma sesión»?**
- a) mismo esqueleto: los números pueden cambiar **(rec.)**
- b) mismo texto exacto
- c) misma zona y tipo, aunque el texto cambie

**D2. ¿Qué umbral para «se parece»?**
- a) P99 de sus dos años, por deporte (nado 0,66 · bici 0,75 · carrera 0,76) **(rec.)**
- b) P95 (junta las series de carrera de bloques distintos)
- c) el 0,72 fijo de siempre (parte familias de nado)

**D3. Sus sesiones sin texto (bici y carrera, 70 de 194): ¿cómo entran?**
- a) como «rodaje por duración», y la más larga de la semana como larga **(rec.)**
- b) solo cuentan horas, sin sesión tipo
- c) se las escribe él antes

**D4. ¿Dónde empieza el bloque nuevo de Gonzalo e Iván?**
- a) el 28-sep, como dicen sus sesiones, y el plan del grupo se adelanta **(rec.)**
- b) el 19-oct, como está el plan del grupo; lo anterior queda fuera
- c) otra fecha (él la dice)

**D5. Las carreras deducidas (Gonzalo ~20-sep, Alejandro ~17/18-oct): ¿qué se hace?**
- a) se enseñan como «carrera probable» y él pone fecha y nombre **(rec.)**
- b) se apuntan solas
- c) se ignoran

**D6. ¿La idea del bloque en palabras?**
- a) sin modelo: fase y foco de las casillas bastan **(rec.)**
- b) el resumen de temporada que ya existe, con la lectura como hechos
- c) un texto nuevo por bloque

**D7. Las familias que se repiten: ¿a la biblioteca?**
- a) no: se quedan como procedencia de la mini semana **(rec.)**
- b) sí, como casilla nueva, con su toque
- c) solo las que ya tienen precedente de otros años

**D8. La separación de Iván en carrera: ¿cómo se guarda?** (decidido: ninguna de las tres — es una lesión, §4.0)
- a) como excepción del atleta bajo el plan del grupo (rec. original)
- b) su propio plan
- c) no se guarda, se ajusta semana a semana

**D9. Una sesión que está menos de la mitad de las semanas: ¿es de la mini semana?**
- a) no, va a «no es de la semana tipo» **(rec.)**
- b) sí, desde la semana en que aparece (ej.: el gym desde la 2ª semana)
- c) él lo marca

**D10. ¿Cuánto se puede mover el volumen para seguir siendo «mismo volumen»?**
- a) ±5 % **(rec.)**
- b) ±10 %
- c) otro (él lo dice)

---

## §5 · Verificado frente a hipótesis

| | |
|---|---|
| **Verificado (MEDIDO hoy)** | Las cifras de §2.1-§2.5; el plan del grupo `a5832b89` desde 19-oct con casillas vacías y 0 sesiones de mini semana; 0 carreras de los tres en sep-oct en `athlete_goal_events`; temporadas 24/25 y 25/26 de los tres sin resumen; el inventario de §1 (cabeceras y llamantes por `git grep`) |
| **Hipótesis** | Las dos carreras de §2.6; la descarga en la 5ª semana; que la separación de Iván sea recorte y no otro plan; que la técnica de nado sea el foco del bloque y no solo su calentamiento; los nombres de fase de cada bloque |
| **No comprobado** | Que el tipo de sesión de §3.5 coincida con lo que él llamaría «series» o «técnica» (él decide); el comportamiento en temporadas con dos calendarios (club de nado nov→may); la escala con 10 atletas |
| **Límites** | El volumen del lector se desvía en descansos con guion dentro de paréntesis (`progresiones.md` §1) y en series de distancia con descanso en tiempo (`medicion-historico.md`, punto ciego de `measureHardness`): por eso la palanca usa el volumen PLANIFICADO de TrainingPeaks y el lector solo para las reps |

---

## §6 · F3 para Adarraga — lo que el borrador recibiría (PENDIENTE de su visto bueno)

Plan del grupo `a5832b89` tal como está hoy (MEDIDO 22-oct, tras el trabajo
del otro agente): bloque 1 de base **28-sep..18-oct** (C · C · I, sin
descarga, 36 huecos de texto libre), bloque 2 **19-oct..15-nov** (C · C · I ·
**REC el 9-nov**, 14 huecos la primera semana), luego 16-nov, 14-dic, 4-ene y
25-ene (AJUSTE). Casillas: **ninguna guardada**. Horas del grupo
(`athlete_groups`): **15 h** (mín 10, máx 19,5), ciclo 3. Mini semana: 0
sesiones tipo. El grupo tiene 9 miembros; solo 3 tienen corpus de esta
temporada (Gonzalo, Alejandro, Iván).

Lectura: `leerMapaDeTemporadaDeAtletas` sobre los tres, por bloque del plan
(script `f3-tabla-adarraga.ts` del scratchpad). **Núcleo** (los que siguen el
plan del grupo): Gonzalo + Iván las cuatro semanas; Alejandro fuera (otro
bloque hasta su carrera del ~17-oct; el 19-oct solo tiene el lunes).

### 6.1 Semana a semana

Horas propuestas = las del atleta del núcleo **sin posible restricción**
(Gonzalo); entre paréntesis, Iván. Procedencia: las sesiones de esa semana en
`corpus_sesiones` (ids en `lectura.semanas[].sesiones`).

| Semana | Plan hoy | TP Gonzalo (Iván) | Nado · Bici · Carrera · Gym (Gonzalo) | Propuesta | Choca con |
|---|---|---|---|---|---|
| 28-sep | C | **8,9** (9,4) | 2,1 h/8.100 m · 4,7 · 2,1 · 0 | horas 8,9 · carga | lo que el mapa calcula con 15 h |
| 5-oct | C | **11,5** (10,9) | 2,1/8.100 · 5,1 · 2,8 · 1,5 | horas 11,5 · carga | ídem |
| 12-oct | I | **12,8** (12,4) | 2,6/10.000 · 5,7 · 3,0 · 1,5 | horas 12,8 · carga | ídem |
| 19-oct | C | **13,7** (14,4) | 2,9/11.600 · 6,0 · 3,3 · 1,5 | horas 13,7 · carga | ídem |
| 26-oct | C | — (aún sin planificar en TP) | — | calculada | ver 6.3 |
| 2-nov | I | — | — | calculada | ver 6.3 |
| 9-nov | REC | — | — | descarga ≈ 70 % de las tres previas (su histórico) | ver 6.3 |

Lo que se ve en TP no es su 3+1 de invierno (+7 % de la semana 1 a la 3):
**+54 % en tres semanas** (8,9 → 13,7), una vuelta tras la carrera del
~20-sep, más empinada que su pretemporada histórica (~+6 %/semana).

### 6.2 Casillas por bloque (lo que pondría `ponerCasilla`)

| Deporte | Bloque 1 (28-sep..18-oct) | Bloque 2 (solo la semana del 19-oct leída) | Procedencia |
|---|---|---|---|
| Natación | fase base · sin zona de foco (24 de 24 sesiones son técnica Z1-Z2) | ídem (8 de 8, técnica) | las 4 familias de técnica L/X/J/V |
| Bici | fase base · sin zona de foco (todo Z1: 12 suaves, 6 largas) | ídem | rodajes sin texto + `4xN' fáciles` |
| Carrera | fase base · foco **Z5** con Z4 cerca (series: 154′ Z5, 150′ Z4, 99′ Z6) | series de 1′ Z5/Z6 con 30″ Z7 | la familia de series del X (+ las Z4 del 2 y 11-oct) |
| Fuerza | fase **AA** (HIPÓTESIS: 3x8 ~65 % 1RM es el primer peldaño de `STRENGTH_LADDER`), desde la 2ª semana | ídem | las dos familias de gym: L (acumulado) y V (circuito) |

**Choca con lo que hay**: él ve hoy «Bici Z4 · puesto» (la casilla deducida
de lo puesto). En TP el núcleo **no tiene ninguna bici Z4** desde el 28-sep; el
único Z4 de bici es de Alejandro (`8x2'Z4/2'` el 29-sep y el 6-oct), que va
fuera del núcleo. HIPÓTESIS: algún hueco, o el plan de Alejandro colgado del
grupo, lo aporta. Sin comprobar en pantalla.

**Límite del lector**: la zona de una sesión es la MÁS ALTA escrita; la del
19-oct sale Z7 por 30″, aunque casi todo es Z5/Z6. Para la casilla habría que
contar el tiempo por zona (lo que hace `casilla-deducida.ts` con lo puesto).

### 6.3 La descarga — el choque principal

Desde el 28-sep llevan **4 semanas de carga** en TP sin descarga. El plan pone
la primera descarga el **9-nov**: serían **6 semanas de carga seguidas**
(28-sep → 8-nov). Eso no es su 3+1 de invierno, pero **sí es su pretemporada
histórica**: `docs/investigacion/progresion-historico-vs-app.md` §1.4 mide una
pretemporada de 6 semanas en ascenso con descarga el 10-nov (otro año).
Opciones para él:
- a) dejar la descarga el 9-nov (6+1, como su pretemporada) **(rec.)**;
- b) adelantarla al 26-oct (4+1, tras lo que ya hay en TP);
- c) que la diga él cuando planifique en TP la semana del 26-oct.

Descarga: horas ≈ 70 % de las tres semanas de carga anteriores, **manteniendo
la calidad** (en sus 38 descargas, las sesiones de Z≥4 se quedan al 88 %). El
mapa ya tiene la profundidad 3+1 = 0,70 (`factor-de-descarga.ts`).
**Rampa**: el mapa calcula con 0,82→1,18 o con 0,7/0,85/1,0; su histórico es
casi plano en un 3+1. Con horas a mano por semana (6.1), la rampa del mapa no
interviene en las semanas leídas; en las no leídas sí, y eso es otra decisión
(investigación, punto 1).

### 6.4 Por qué camino iría cada cosa, y lo que NO tiene camino de borrador

El «borrador» del mapa es el estado EN PANTALLA (`borrador.ts`): nada se
escribe hasta que él pulsa «Guardar» y ve la vista previa
(`guardar-dialogo.tsx` → `escribirCambiosDeBloques`). **No hay borrador
guardado en la BD.** Así que F3 no escribe nada: precarga el borrador en
pantalla con gestos que ya existen.

| Lo leído | Gesto del borrador (puro, ya existe) | Lo que guarda «Guardar» | ¿Camino de borrador? |
|---|---|---|---|
| Horas por semana | `ponerHorasDeSemana(b, lunes, h)` | `microcycles.planned_hours_override` (`guardarHorasAMano`) | **Sí** |
| Horas del bloque | `ponerHoras(b, i, h)` | `mesocycles.weekly_hours_target` | **Sí** |
| Carga / descarga | `alternarSemana`, `ponerPatron`, `ponerFactorDescarga` | `semanas_a_mano`, `loading_pattern`, `deload_factor` | **Sí** |
| Casillas | `ponerCasilla(b, i, deporte, casilla)` | `mesocycle_discipline_intent` (`guardarCasillas`) | **Sí** |
| Mini semana por bloque | — | `guardarMiniSemana` guarda **a cada toque** (decisión 18 de la mini semana) | **No.** Ni se escribe ni se precarga sin otra pieza: un estado «propuesta» en el panel, o que él la acepte de un toque por bloque |
| Horas del grupo (15 h, 10-19,5) | — | `actualizarGrupo` (`lib/grupos/grupos-escritura.ts`) escribe directo | **No.** Se le enseña la cifra (8,9-13,7 h en TP) y la cambia él en «Lo que decide el grupo» |
| Posible lesión de Iván | — | `crearLesion` | **No**, y no debe: D8 dice «a confirmar» |
| Carreras probables | — | `athlete_goal_events` | **No** (D5: él pone nombre y fecha) |

**La mini semana del bloque 1 que se propondría** (Gonzalo = grupo; entre
paréntesis, en cuántas de las 3 semanas está): L nado técnica 33′ (3) ·
carrera suave 30′ (3) · gym (2) — M bici suave 90′ (3) — X nado técnica 31′
(3) · carrera series Z5 50′ (3) — J nado técnica 30′ (3) · bici suave 72′ (3)
— V nado técnica 31′ (3) · carrera 30′ (2) · gym (2) — S bici larga 120′ (2).
Domingo vacío (la carrera del 11-oct está 1 de 3). En Iván, igual salvo la
serie del X (2 de 3) y la bici del M (2 de 3).

**F3, lo que hay que construir** (cuando él dé el visto bueno a 6.1-6.3):
1. Puro: `borradorDesdeTrainingPeaks(borrador, lectura, nucleo)` en
   `lib/periodization/mapa-temporada/`, que aplica los gestos de la tabla y
   devuelve también la procedencia de cada cambio (semana → ids de sesión).
2. Su lectura: una server action fina que llama a
   `leerMapaDeTemporadaDeAtletas` con los atletas del grupo y los límites del
   plan.
3. Pantalla: en la pestaña Temporada del grupo, un botón que precarga el
   borrador (con «Deshacer», como «Proponer bloques»); cada celda tocada lleva
   el punto de «deducida» y abre sus sesiones de procedencia.
4. Verificar en pantalla a 1366×1024 y 1024×1366.

### 6.5 F3 construida (22-oct, noche) — sus respuestas y lo que hace

**Sus respuestas** (22-oct, por el coordinador): descarga «la digo yo más
adelante» (el borrador no toca carga/descarga de semanas sin lectura ni mueve
la REC del 9-nov; en las leídas, carga); horas = las de Gonzalo; horas del
grupo = las cambia él; botón = sí, con Deshacer.

**Qué hay**:
- `lib/periodization/mapa-temporada/desde-trainingpeaks.ts`
  (`borradorDesdeTrainingPeaks`, puro, con test): aplica `ponerHorasDeSemana`,
  `alternarSemana` (solo semanas leídas que el mapa calcula descarga) y
  `ponerCasilla` (solo casillas en blanco, solo bloques con la mitad de sus
  semanas leídas, zona por TIEMPO con `calidadPuesta` + `zonasDominantes`).
  Cada cambio lleva el atleta y los ids de sus sesiones.
- `loLeidoParaElMapa` (lector) y `leerTrainingPeaksParaElMapaDelGrupo`
  (queries): la referencia es el del núcleo que no recorta nunca en la lectura
  (Gonzalo); con varios, el de horas medianas.
- Acción fina `leerTrainingPeaksParaElMapaAction` (solo lectura) y el botón
  «TrainingPeaks» en la cabecera del mapa del grupo (solo con plan guardado):
  precarga el borrador como un gesto más; «Deshacer» lo quita; nada se guarda
  hasta «Guardar cambios…».
- Arreglos pedidos: la zona de una sesión es por TIEMPO en zona
  (`segundosPorZona`, con la dosis sin zona — `4x40" PROG` — a la zona de más
  dosis, no a la más alta escrita); y `deducirTipoDeSesion` ya no da dos
  «larga» empatadas (test colocado nuevo).

**En seco contra el plan real** (script `f3-real.ts` del scratchpad, solo
lectura): 9 miembros, 5 sin corpus; semanas leídas 28-sep 8,9 h · 5-oct
11,5 · 12-oct 12,8 · 19-oct 13,7 (todas de Gonzalo); casilla carrera del
bloque 1 = **Z4 + Z5** por tiempo (5 sesiones de calidad); bloque del 19-oct
sin casillas (1 de 4 semanas leída); natación y bici en blanco (sin calidad);
**ningún cambio de tipo de semana**: la REC del 9-nov sigue.

**De dónde sale «Bici Z4 · puesto»** (no se ha tocado): del hueco del lunes
19-oct del plan del grupo con el entreno del catálogo **1017**
(`10’PZ4/bajada; 5’ prog PZ4-PZ5/bajada; 4’PZ5/bajada; 3’PZ6/bajada;`,
importado de su biblioteca), puesto el 15-oct, antes de la importación de TP
(el hueco guarda zona Z6, pero por tiempo domina PZ4). No viene de TP: el
núcleo no tiene bici Z4 desde el 28-sep. Está en el bloque del 19-oct, que el
botón no toca.
