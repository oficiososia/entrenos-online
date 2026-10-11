# Progresión de Nivel — Volumen entre Niveles del Catálogo (N1→N10)

> **BORRADOR — pendiente de que el entrenador lo corrija.** Este documento no es
> doctrina cerrada. Es una redacción hecha a partir de sus palabras (2026-08-12)
> y de mediciones sobre su catálogo real, no una regla que él haya dictado
> frase por frase. Donde falta su confirmación explícita queda marcado como
> **pregunta abierta** en la §7. No sustituye su criterio — lo recoge para que
> lo corrija.
>
> **Documento hermano:** [`escaleras-peldanos.md`](./escaleras-peldanos.md) —
> cubre el OTRO eje de progresión del catálogo (dentro del nivel). Hoy los dos
> ejes comparten el nombre "peldaño" en el habla del proyecto y eso ha causado
> confusión real — ver §5 antes de leer cualquiera de los dos documentos como
> si fuera el único.

## 0. Por qué existe este documento

`escaleras-peldanos.md` documentaba un único eje de progresión — pasar de
fraccionado a continuo dentro de un nivel, a volumen constante — como si fuera
TODA la progresión del catálogo. No lo es. Medido sobre el catálogo real: la
correlación entre nivel y volumen es **+0,95** (§3) — mucho más fuerte que la
del otro eje. El nivel del atleta es un eje de progresión aparte, con su
propia mecánica, y hasta ahora no tenía su propio documento. Este lo cubre.

## 1. Qué es este eje (y qué NO es)

**[Redacción, a partir de sus palabras]** El nivel no es una progresión en el
sentido de una serie temporal para un mismo atleta — es **dónde está el
atleta**. Que un atleta de nivel N8 nade más metros que uno de nivel N3 en la
misma celda del catálogo no es que el N3 "haya progresado hasta N8": son dos
atletas distintos, en dos puntos distintos de su desarrollo. Lo que sí es un
eje real de progresión es la ESTRUCTURA del catálogo: cada familia tiene 10
niveles (N1..N10) y el volumen objetivo sube de forma casi monótona entre
ellos — eso es lo que mide este documento.

**[Dicho, 2026-08-12]** El propio entrenador distingue esto de la progresión
dentro del nivel: *"Al final son progresiones del entrenamiento, y hay dos
formas: dentro de que el atleta está en su nivel, puede ir aumentando la
continuidad del entrenamiento, o aumentando el tiempo que está en la zona, o
las dos a la vez."* — la progresión que él describe con ese verbo ocurre
**dentro** de un nivel (documento hermano). El nivel en sí es el punto de
partida, no el movimiento.

**[Dicho, 2026-08-12, sobre el objetivo "desarrollo"]** Relacionado y también
pendiente de encaje fino en `objetivos-catalogo.md` (no tocado por este
documento): *"Desarrollo es desarrollar esa zona: entrenos en los que se
intenta mejorar los ritmos de esa zona."* Aplica a los dos ejes por igual — ni
este documento ni el hermano deciden solos a qué `objective_code` concreto
mapea la frase.

## 2. Qué mueve, qué mantiene constante, con qué mecánica

| | Eje NIVEL (este documento) |
|---|---|
| **Qué mueve** | El volumen objetivo total en zona (`zone_amount`) — sube al subir de nivel |
| **Qué mantiene constante** | La disciplina, la zona y el objetivo — misma celda del catálogo, solo cambia el nivel |
| **Mecánica dominante** | Rampa de volumen: más repeticiones, piezas más largas, o ambas — ver §3 |
| **Vive en el código** | `workout_blocks.level_id` — una fila de `workout_blocks` es una celda (disciplina×zona×objetivo×nivel); `workout_families` ata los 10 niveles de una familia (`canonical_block_id` ancla el N10) |

**Ejemplo real, verificado en BD** (familia `d7b4c012`, natación Z3, blocks
524/525/512/526-532 = N1..N10; tabla citada en engram
`motor/eje-volumen-entre-niveles`):

| Nivel | Descripción | Volumen en zona | Send-off |
|---|---|---|---|
| N1 | 6x100 c/2'00" | 600 m | 120" |
| N2 | 7x100 c/1'50" | 700 m | 110" |
| N3 | 8x100 c/1'45" | 800 m | 105" |
| N4 | 9x100 c/1'40" | 900 m | 100" |
| N5 | 10x100 c/1'35" | 1000 m | 95" |
| N6 | 10x100 c/1'30" | 1000 m | 90" |
| N7 | 11x100 c/1'20" | 1100 m | 80" |
| N8 | 12x100 c/1'15" | 1200 m | 75" |
| N9 | 13x100 c/1'10" | 1300 m | 70" |
| N10 | 14x100 c/1'5" | 1400 m | 65" |

El volumen sube en 9 de los 10 pasos (N5→N6 empata en metros y solo se separa
por el send-off, más exigente). Es el ejemplo más limpio para ver el eje de
un vistazo.

## 3. Lo que se ha medido: el eje es real y es fuerte

**[Medido]** Correlación entre nivel y volumen, calculada sobre el catálogo
real (agrupando por disciplina×zona×objetivo con la variación fija, recorriendo
`level_id`):

> **corr(nivel, volumen) = +0,95** (279 grupos con ≥8 filas)

Fuente: `scripts/tmp-dos-ejes.ts` (archivo 2026-10-11-scripts-versionados) (solo lectura sobre `workout_blocks` +
`workouts`), resultado citado en engram `motor/agente-constructor-de-progresiones`.
Es, con diferencia, la correlación más fuerte de todo este análisis — compárese
con el eje hermano, mucho más débil: `corr(variación, volumen) = +0,28` y
`corr(variación, piezas) = -0,53` (`escaleras-peldanos.md` §2).

**[Medido]** Gramática de las transiciones nivel a nivel, sobre 2.974 de 3.419
filas del catálogo con origen documentado (2 lotes: siembra 2026-05-24 +
reimportación de carrera verificada por MD5 2026-08-03 — el filtro fue POR
FILA, no por bloque, porque hay bloques con fecha antigua que contienen filas
reescritas después: el 85% de los entrenos de carrera Z3 cayeron en ese caso).
Unidad de análisis: (celda × variación fija) recorrida por nivel. 304
escaleras, 2.600 transiciones N→N+1, 269 completas de 10 niveles:

- **41% de las transiciones no cambian nada** (N2 repite literalmente a N1 en
  el 87% de los casos; los movimientos se sesgan a los niveles pares).
- De las que sí cambian algo (1.538): **71% mantienen el andamio del texto
  exacto** (solo cambian números, no la forma de la sesión).
- De ésas (1.088): **81% mueve un solo número.**
- Las palancas que mueve, y cuánto (de esas 1.088 transiciones):

  | Palanca | Veces | Sube / Baja | Ratio o delta mediano |
  |---|---|---|---|
  | `nReps` (nº de repeticiones) | 700 | 618 / 82 | +1 rep, ×1,20 |
  | `repSize` (tamaño de la repetición) | 303 | 284 / 19 | ×1,25 |
  | `continuo` (tramo continuo) | 153 | 149 / 4 | ×1,25 |
  | `series` | 86 | 81 / 5 | +1 |
  | `descanso` | 36 | 26 / 10 | ×1,45 |
  | `salida` (send-off, natación) | 31 | 5 / 26 | ×0,833 |

- **Orden habitual**: `continuo`/`salida` se mueven primero, `repSize`/`nReps`
  a mitad de camino, y `descanso` casi siempre el último — y casi siempre
  SUBE (92% de las veces después de mover `repSize`, 80% después de `nReps`).
  El descanso no actúa como un mando independiente aquí: es lo último que se
  ajusta, y casi siempre en la dirección de dar más margen.

Fuente: engram `motor/agente-constructor-de-progresiones` (prototipo
`lib/workouts/ladder-grammar.ts`, 2026-08-12).

**[Medido]** El volumen, específicamente, sube en el **90-100% de las
transiciones que cambian algo** (quitando duplicados), con una **mediana de
×1,167 por subida** (1.453 subidas medidas en el catálogo). Este número
**cruza-valida de forma independiente** el ×1,20 mediano ya medido antes en su
histórico REAL de calendario (TrainingPeaks, 2 años, regla R3 de
[`docs/specs/importacion-historico-coach/progresiones.md`](../../docs/specs/importacion-historico-coach/progresiones.md):
75 subidas de dosis semana a semana, 65% de ellas entre +10% y +20%). Son dos
corpus independientes — uno es la estructura del catálogo, el otro su
calendario real semana a semana — y coinciden en el mismo rango. **Nota de
precisión**: no son literalmente la misma medida (uno recorre `level_id` en
el catálogo, el otro recorre semanas reales de un atleta concreto); se citan
juntas porque el propio motor ya las trata como cruce de validación (comentario
`LADDER_DOCTRINE.volumeStepRatio` en `lib/workouts/ladder-grammar.ts`), no
porque sean idénticas por construcción.

**[Medido] Excepciones por zona** — el eje no es uniforme:

- **Z8, en las tres disciplinas, tiene 58-69% de niveles que repiten
  literalmente el anterior** (frente al 28% de carrera Z4) — mesetas largas
  con saltos puntuales, no una rampa suave.
- **En Z8 el volumen queda CLAVADO**: ~180 segundos de trabajo en su histórico
  real, 240 segundos en el catálogo (bloques 273/276) — y lo que se mueve es
  la arquitectura del descanso, no el volumen. Fuente:
  [`docs/specs/autoria-directa-entrenador/doctrina-escalera.md`](../../docs/specs/autoria-directa-entrenador/doctrina-escalera.md)
  §3 (tabla "Repertorio con pesos"), su regla R6.
- **Ciclismo nunca usa las palancas `continuo` ni `repSize`** en las 264
  transiciones medidas de Z6+Z7+Z8 (0 de 264): solo mueve `nReps` y `series`.
  Natación es la única disciplina que usa la palanca `salida` (30 de 31 usos).
- Repertorio completo por zona (histórico R3 cruzado con la textura del
  catálogo, mismo doc §3): Z3 consolidación (29/36/31 sube/iso/baja, n=16) ·
  Z4 ondulación, sube y recorta casi por igual (43/11/46, n=36) · Z5 volumen
  sube (47/23/30, n=30) · Z6 volumen sube, la zona que más (58/18/24, n=38) ·
  Z7 isovolumen (25/75/0, n=5, **confianza baja**) · Z8 arquitectura del
  descanso (arriba).

**[Pregunta abierta]** ¿Por qué el ciclismo no toca `continuo`/`repSize` en
este eje — es una decisión suya o el catálogo de ciclismo sencillamente no
tiene los niveles necesarios para mostrarlo? No hay literatura citada en este
proyecto que diga que el ciclismo deba usar menos la continuidad — ver el
mismo hueco, con más detalle, en el documento hermano.

## 4. Código: cómo se relaciona con el eje hermano

| | Eje NIVEL (este documento) | Eje VARIACIÓN (documento hermano) |
|---|---|---|
| Columna en BD | `workout_blocks.level_id` | `workouts.variation_index` (1-10) |
| Qué identifica | Una celda del catálogo (disciplina×zona×objetivo×nivel) | Un peldaño concreto DENTRO de esa celda |
| Jerarquía | `workout_families` → `workout_blocks` (nivel) → `workouts` (peldaño) | la misma jerarquía, un paso más abajo |
| Mecánica derivada persistida | No hay columna dedicada todavía — `lib/workouts/level-volume.ts` es una PROPUESTA no aplicada (`supabase/migrations/PROPUESTA_NO_APLICADA_level_volume_entre_niveles.sql`, engram `motor/eje-volumen-entre-niveles`) | `workout_blocks.progression_mechanic` ∈ `densidad`\|`consolidacion`\|`mixta`\|`plana` — columna real (`supabase/migrations/20260802130000_workout_hardness_metrics.sql:77`) |

Es decir: hoy el eje VARIACIÓN ya tiene una mecánica derivada y persistida por
nivel; el eje NIVEL todavía no tiene el equivalente — la tabla del §3 es la
aproximación medida bajo demanda, no un dato que viva en una columna.

## 5. El nombre: "peldaño" no alcanza para los dos ejes

Hoy, en el habla del proyecto, "peldaño" se usa para dos cosas distintas:
subir de nivel (este documento) y avanzar dentro de la celda (documento
hermano). Mientras compartan nombre, van a seguir confundiéndose — ya ha
pasado dentro de este mismo proyecto:
[`docs/specs/autoria-directa-entrenador/doctrina-escalera.md`](../../docs/specs/autoria-directa-entrenador/doctrina-escalera.md)
§1 ya había detectado el mismo problema en julio y probó otros dos nombres
("peldaño-tier" para el eje de variación, "peldaño-semana" para una versión
temporal — no catalográfica — de un eje parecido al de aquí).

**Propuesta — no es una decisión, elige él:**

- **Eje VARIACIÓN → sigue llamándose "peldaño."** Es lo que ya nombra
  `escaleras-peldanos.md`, es la metáfora de la escalera (fraccionado →
  continuo), y ya está en el código (`lib/workouts/ladder-grammar.ts`,
  comentarios que hablan del "agente peldañista"). Cambiarlo ahora tiene
  coste y ningún beneficio claro.
- **Eje NIVEL → necesita un nombre que NO sea "peldaño" ni "escalón"** (son
  sinónimos exactos en español — reusar cualquiera de los dos no resuelve la
  confusión, solo la traslada). Dos candidatos, a elegir:
  1. **"nivel"**, a secas. Ya es el nombre de la columna (`level_id`), ya es
     como habla el propio entrenador ("el atleta está en su nivel"). Cero
     vocabulario nuevo. Para la transición N_k→N_k+1, si hace falta un verbo:
     "saltar de nivel" en vez de "subir un peldaño".
  2. **"planta"** (metáfora de edificio). Un edificio tiene plantas
     conectadas por escaleras hechas de peldaños; "cambiar de planta" es un
     salto discreto de sitio, "subir peldaños" es la mecánica fina dentro de
     un tramo. Coherente con la distinción real (posición del atleta frente
     a mecánica de progresión) y no reutiliza "nivel", que ya tiene otros
     usos sueltos en el proyecto (nivel de dificultad, nivel del atleta en
     genérico).

  **Aviso de colisión de código**: no se recomienda "rampa" para ninguno de
  los dos ejes. `Step.ramp` en `lib/workouts/structure.ts` ya significa algo
  distinto y específico (una progresión de ritmo DENTRO de un tramo, "prog Z3
  a Z6"). Usar "rampa" aquí crearía un tercer significado para la misma
  palabra — justo el problema que este documento intenta reducir, no sumar.

**Si renombra**: solo hace falta ajustar el vocabulario en prosa (este
documento, el hermano, y donde se hable de "peldaño" para referirse a
`level_id`) — ninguna columna de BD se llama "peldaño" hoy, así que no hay
migración de por medio.

## 6. Lo que dice la literatura

No se ha encontrado — ni se ha buscado específicamente para este documento —
literatura que hable de "en qué nivel debe estar un atleta" como pregunta de
investigación. Es una pregunta de diseño de catálogo/asignación, no una
pregunta de respuesta fisiológica al entrenamiento, así que es razonable que
no exista una capa de evidencia externa aquí. **[Pregunta abierta]**: si el
entrenador considera que sí hay una pregunta fisiológica de fondo (por
ejemplo, qué tamaño de salto entre niveles es seguro o efectivo), dígalo y se
puede encargar una búsqueda dedicada — este documento no la inventa.

## 7. Huecos — lo que falta confirmar con él

1. ¿Confirma que el volumen es la variable correcta para definir "nivel", o
   hay casos donde el nivel debería subir sin que suba el volumen (por
   ejemplo, solo por intensidad o técnica)?
2. ¿Por qué el ciclismo nunca mueve `continuo`/`repSize` en este eje —
   decisión suya o límite del catálogo? (mismo hueco que en el documento
   hermano, §7 allí)
3. ¿Cuál de los dos nombres del §5 prefiere — o ninguno de los dos?
4. La "dosis objetivo" de este eje hoy vive solo en memoria durante la
   asignación de un plan (`ladderCursor` en `assign-catalog-workouts.ts`) y
   nunca se persiste ni se muestra (engram `research/progresion-semanal-dureza`)
   — ¿quiere que el nivel objetivo del atleta sea un dato visible y editable,
   o prefiere que siga siendo implícito?
5. A qué `objective_code` concreto de `objetivos-catalogo.md` mapea mejor su
   frase sobre "desarrollo" (§1) — ese documento no se ha tocado aquí y
   probablemente merece su propia pasada.
