# Semana tipo del entrenador — derivada del histórico real de TrainingPeaks

> **Qué es este documento.** Investigación de viabilidad + resultado: ¿se puede
> DERIVAR la "semana tipo" del coach ("martes calidad, domingo largo") desde su
> histórico real de 2 años de TrainingPeaks, para presentársela PRE-RELLENADA
> en la demo y que solo confirme? **Veredicto: SÍ, con matices por disciplina**
> (abajo, §3). Todos los números salen de una ejecución real de
> `scripts/derive-week-pattern.ts` (archivo 2026-10-11-scripts-versionados) el 2026-08-03 — nada estimado a mano.
>
> **Reproducibilidad**: `npx tsx scripts/derive-week-pattern.ts (archivo 2026-10-11-scripts-versionados) [csv1] [csv2]
> [--json salida.json]`. Sin base de datos, sin dotenv. Los umbrales del
> análisis (`QUALITY_MIN_ZONE_RANK=4`, `MIN_SESSIONS_FOR_LONG=2`,
> `LAST_12M_DAYS=365`) son constantes a la vista al inicio del script, no
> números enterrados.
>
> **PRIVACIDAD.** Misma regla dura que `scripts/analisis-historico-tp.ts` (archivo 2026-10-11-scripts-versionados): del
> CSV solo se leen `Title`, `WorkoutType`, `WorkoutDescription`,
> `PlannedDuration`, `PlannedDistanceInMeters`, `WorkoutDay`. Ninguna métrica
> de ejecución ni de salud se lee nunca. Los CSV viven FUERA del repo; aquí
> solo llegan agregados (histogramas por día de la semana).

---

## 0. El dataset — qué es exactamente

- **Fuente**: dos exports anuales del **mismo calendario de TrainingPeaks**
  (2024-07-01 → 2026-07-01), los mismos ficheros que alimentaron
  [`progresiones.md`](../importacion-historico-coach/progresiones.md) y
  [`medicion-historico.md`](../importacion-historico-coach/medicion-historico.md).
- **Qué contiene**: las **prescripciones del coach a su atleta** — el plan
  colocado en el calendario (título, tipo, descripción escrita, duración y
  distancia planificadas, fecha). No son "entrenos propios" del coach ni un
  agregado de varios atletas: el CSV no tiene columna de atleta, es **un único
  calendario**. El split "por atleta y agregado" que pedía el encargo **no
  aplica** — hay un solo atleta; lo que sí se hace es el split temporal.
- **Volumen**: 1.112 filas brutas → **1.099 únicas** tras deduplicar (0 fechas
  inválidas) → **909 sesiones Swim/Bike/Run con señal** (602 con prescripción
  escrita + 307 solo con duración/distancia planificada). Excluidas por no
  tener disciplina en el modelo: Strength=82, Brick=12, Custom=5, Day Off=1.
- **Por disciplina** (sesiones con señal): natación 297 · ciclismo 289 ·
  carrera 323.

## 1. Viabilidad — qué señal hay para cada pregunta

| Necesidad | Columna/herramienta | Cobertura real | Veredicto |
|---|---|---|---|
| Día de la semana | `WorkoutDay` (fecha ISO) | 100% (0 inválidas) | ✅ |
| Disciplina | `WorkoutType` → Swim/Bike/Run | 909 filas | ✅ |
| LARGA (mayor volumen de su disciplina esa semana) | `PlannedDuration` (métrica elegida por cobertura por disciplina; fallback `PlannedDistanceInMeters`) | nado 290/297 · bici 288/289 · carrera 322/323 con duración | ✅ |
| CALIDAD (Z4+) | zona máxima citada en el texto (regex `Z1-8`, cubre también el 82,6% que el parser degrada a `partial`) ∪ `inferTargetZone` sobre la estructura parseada | ~70% de descripciones citan alguna zona (el resto son rodajes/técnica sin Z, correctamente "no calidad") | ✅ |

`measureHardness` **no se usa** a propósito: solo puede medir el 14,5% del
histórico (medicion-historico.md §0) y para saber *qué día* cae la calidad no
hace falta medir dureza fina — basta con saber si la sesión menciona Z4+. La
regex de zona máxima + el parser real (`parseWorkoutDescription` →
`inferTargetZone`) dan esa señal sobre casi todo el histórico.

**Veredicto de viabilidad: VIABLE.** Las tres señales existen con cobertura
alta. La única pata coja es "larga de natación" (§4, empates).

## 2. El patrón encontrado (ejecución real, 2026-08-03)

Semana = lunes→domingo (UTC). "Conc." = fracción del día modal. Empates de
volumen repartidos 1/n (desempate previo por la métrica secundaria cuando
todos los empatados la tienen).

### LARGA — la sesión de mayor volumen planificado de su disciplina esa semana
(solo semanas con ≥2 sesiones de la disciplina: con 1 sola, "la más larga" no discrimina)

| Ventana | Disciplina | Métrica (cobertura) | Día modal | Conc. | Top días | Semanas ≥2 (tot.) | Empates |
|---|---|---|---|---|---|---|---|
| total | natación | duración (290/297) | martes | 28% | martes 28% · lunes 21% · miércoles 17% | 76 (de 77) | 32 |
| total | ciclismo | duración (288/289) | **sábado** | 37% | sábado 37% · domingo 30% · martes 12% | 93 (de 97) | 6 |
| total | carrera | duración (322/323) | **domingo** | 35% | domingo 35% · miércoles 26% · sábado 12% | 93 (de 96) | 5 |
| últimos 12m | natación | duración (115/121) | martes | 41% | martes 41% · lunes 18% · jueves 16% | 31 (de 32) | 14 |
| últimos 12m | ciclismo | duración (128/128) | **sábado** | 43% | sábado 43% · domingo 23% · martes 14% | 44 (de 48) | 2 |
| últimos 12m | carrera | duración (155/156) | **domingo** | 46% | domingo 46% · miércoles 27% · sábado 10% | 45 (de 47) | 1 |

### CALIDAD — sesiones cuya zona máxima (texto ∪ parser) es ≥ Z4
"Conc. ses." = % de las sesiones de calidad en el día modal; "conc. sem." = %
de semanas-con-calidad que tienen ≥1 en ese día (la métrica de "si pre-relleno
ese día, ¿cuántas semanas acierto?").

| Ventana | Disciplina | Día modal | Conc. ses. | Conc. sem. | Top días | Sesiones | Semanas | Ses/sem |
|---|---|---|---|---|---|---|---|---|
| total | natación | lunes | 20% | 30% | lunes 20% · jueves 20% · viernes 20% | 70 | 47 | 1,5 |
| total | ciclismo | sábado | 24% | 32% | sábado 24% · martes 20% · domingo 15% | 84 | 63 | 1,3 |
| total | carrera | **miércoles** | 31% | 42% | miércoles 31% · domingo 21% · jueves 18% | 110 | 81 | 1,4 |
| últimos 12m | natación | martes | 26% | 35% | martes 26% · jueves 26% · lunes 17% | 23 | 17 | 1,4 |
| últimos 12m | ciclismo | **martes** | 35% | 50% | martes 35% · jueves 19% · viernes 14% | 37 | 26 | 1,4 |
| últimos 12m | carrera | **miércoles** | 42% | 50% | miércoles 42% · domingo 32% · jueves 8% | 50 | 42 | 1,2 |

## 3. Lectura y confianza (honesta)

**La semana tipo del coach, últimos 12 meses:**

- **Sábado largo de bici** (43%, n=44 semanas; domingo segundo con 23%).
- **Domingo largo de carrera** (46%, n=45 — la señal más fuerte del histórico
  junto al miércoles de calidad).
- **Miércoles calidad de carrera** (42% de las sesiones; el 50% de las semanas
  con calidad tienen calidad en miércoles; n=50 sesiones).
- **Martes calidad de bici** (35% ses. / 50% sem.; n=37).
- **Martes nado "fuerte"**: martes es a la vez modal de larga (41%) y
  co-modal de calidad (26%, empatado con jueves) — el nado importante de la
  semana vive el martes, con el matiz de fiabilidad de §4.

**Cuánto fiarse**: las concentraciones van de 26% a 46% — el coach tiene
**costumbre, no rigidez**. Eso es exactamente lo que un pre-relleno editable
necesita: acertar "más que cualquier otro día" (el modal dobla o triplica al
azar, 14%) sin pretender ser una regla dura. La métrica "conc. sem." de
calidad (50% en bici y carrera 12m) es la honesta para la demo: pre-rellenando
martes+miércoles aciertas la mitad de las semanas reales, y el resto queda a
un clic de ajuste.

## 4. Rarezas encontradas

1. **"Larga de natación" es la pata coja**: 14 de 31 semanas (12m) empatan la
   duración máxima exacta — la piscina se planifica a duración fija (p.ej.
   1h) y "la más larga" pierde sentido. El desempate por metros solo resolvió
   1 caso en todo el histórico (las sesiones empatadas no siempre traen
   distancia, y entonces no se desempata para no inventar). El martes 41% se
   apoya en parte en repartos 1/n de empates → **confianza baja**; en la demo,
   o no pre-rellenar natación/larga o marcarla como sugerencia débil.
2. **El largo lleva calidad dentro**: 32 de 45 largas de carrera (12m) y 14 de
   44 de bici mencionan Z4+ dentro del propio largo. Consecuencia visible: en
   la ventana TOTAL la "calidad" modal de bici salía **sábado** (el día del
   largo), y en los últimos 12m sale **martes** — no es (solo) un cambio de
   costumbre, es que el largo con bloques Z4 contamina la clase "calidad".
   Para la demo: el slot `calidad` debe leerse como "la sesión dura APARTE del
   largo", y el par martes(bici)/miércoles(carrera) reciente es la mejor
   estimación de ese hueco.
3. **Bimodalidades reales**: bici larga sábado 37% vs domingo 30% (total) —
   los dos días de fin de semana se reparten el largo (sábado bici + domingo
   carrera es el patrón clásico de triatlón y el reciente lo confirma);
   nado calidad martes 26% = jueves 26% (empate exacto, n=23 — muestra corta).
4. **Total vs 12m**: carrera y bici AFINAN el patrón en la temporada 25-26
   (domingo 35%→46%, sábado 37%→43%, miércoles 31%→42%): el split temporal
   estaba justificado — **para la demo, usar la ventana 12m**.

## 5. Cómo se usaría en la demo (`coach_week_pattern`)

La tabla ya existe — la creó la migración `20260803110000_coach_week_pattern.sql`
(en curso hoy mismo, con `lib/periodization/coach-week-pattern.ts` como módulo
de siembra plan-a-plan): un pin por `(coach_id, discipline_id, slot_kind
'larga'|'calidad', day_of_week 1-7 ISO)`. Su definición de `calidad`
("sesiones DURAS Z4+") coincide con la de este análisis. **Este informe no
crea ni siembra nada** — solo deja el mapeo listo:

| discipline | slot_kind | day_of_week (ISO) | Respaldo (12m) |
|---|---|---|---|
| ciclismo | larga | 6 (sábado) | 43%, n=44 semanas |
| carrera | larga | 7 (domingo) | 46%, n=45 semanas |
| ciclismo | calidad | 2 (martes) | 35% ses. / 50% sem., n=37 |
| carrera | calidad | 3 (miércoles) | 42% ses. / 50% sem., n=50 |
| natación | calidad | 2 (martes) | 26%, empatado con jueves (n=23) — sugerencia, no dato duro |
| natación | larga | 2 (martes) | 41% pero degradado por empates — **mejor no pre-rellenar**, o marcar confianza baja |

Guion de demo: "esto no lo has configurado tú — lo hemos **aprendido de tus
dos años de TrainingPeaks**: sábado largo de bici, domingo largo de carrera,
martes calidad de bici, miércoles calidad de carrera. ¿Lo confirmas?" — y el
wizard muestra cada pin con su % como subtítulo. Si mañana se quiere derivar
para otro coach, el script acepta cualquier par de CSVs de TrainingPeaks por
argv y `--json` da la salida estructurada para sembrar.

---

_Generado a mano sobre la salida real de `scripts/derive-week-pattern.ts` (archivo 2026-10-11-scripts-versionados)
(2026-08-03). El JSON completo de esa ejecución (todas las ventanas, variante
all-weeks, pesos por día) se regenera con `--json`._
