# Metodología: Fuerza para deportes de resistencia

**methodology_code: fuerza_resistencia**

> Metodología TRANSVERSAL (complementa cualquier metodología de zonas de resistencia; no la
> sustituye). Describe cómo periodizar el entrenamiento de fuerza junto al de resistencia en
> triatlón, ciclismo, carrera y natación. Las cifras llevan su grado de evidencia y su fuente.

## Identidad y filosofía

La fuerza no es para "ganar músculo": en el deportista de resistencia, el trabajo de **fuerza
pesada (>=80% 1RM) y explosiva mejora la economía y el rendimiento de resistencia SIN aumentar el
VO2max ni la masa corporal**. Es uno de los hallazgos más robustos y replicados del campo
(metaanálisis en carrera y ciclismo, RCT en triatlón). Las adaptaciones son **neuromusculares y de
rigidez músculo-tendinosa**, no metabólicas: corres/pedaleas más eficiente al mismo coste de
oxígeno.

Principio rector (Bompa/Friel): al desarrollar una cualidad, **mantén las demás**; la fuerza se
periodiza en fases que preparan la siguiente, y se **mantiene** hasta la competición (no se
abandona). Aviso de honestidad: el modelo de 4 fases es un **marco doctrinal de autor (Bompa,
Friel), no validado como tal en ensayos**; lo validado es el **efecto** (mejora del rendimiento) y
la **dirección** (de cargas moderadas a pesadas a lo largo de la temporada).

## Fases de la fuerza y su mapeo a las fases del plan

| Fase de fuerza | Fase del plan (meta) | Objetivo | Series x reps | Carga | Sesiones/sem |
|---|---|---|---|---|---|
| Adaptación Anatómica (AA) | base (inicio) | Tendones, técnica, base, tolerancia | 2-3 x 12-20 (circuito) | 40-60% 1RM | 2-3 |
| Fuerza Máxima (MxS) | base tardía / construcción | Reclutamiento neural, fuerza máxima sin hipertrofia | 3-6 x 3-6 | >=80-85% 1RM | 2 |
| Conversión / Potencia | construcción tardía / pico | Transferir fuerza a potencia (explosivo/pliometría) | 3-5 x 3-8 intención explosiva | 30-80% 1RM o pliometría | 1-2 |
| Mantenimiento | pico / competición | Retener fuerza con mínima fatiga | 1-3 x 3-6 | carga alta >=80% 1RM, volumen bajo | 1 |

(Los rangos series x reps son el marco doctrinal de Bompa/Friel; coinciden con los protocolos que
sí se han ensayado.)

## Sesiones de fuerza por semana y fase (lo que el plan reparte)

| Fase del plan | Sesiones de fuerza/semana |
|---|---|
| base | 2-3 |
| construcción (build) | 2 |
| pico (peak) | 1-2 |
| competición / taper | 1 (carga alta, volumen mínimo) |
| transición / off | 1-2 (AA / regeneración) |

**Regla crítica del taper**: al acercarse la carrera **NO se baja la carga; se baja el volumen y la
frecuencia manteniendo la intensidad alta**. Una sola sesión pesada por semana preserva la fuerza
durante semanas (Spiering et al. 2021). Bajar la carga hace perder fuerza, que es un error común.

**Segundo dial: las HORAS del atleta** (dictado del entrenador, 2026-08-16). La fase dice cuánta
fuerza *pide* el macrociclo; las horas semanales disponibles ponen el **techo**: «uno, dos o tres
días máximo de gym a la semana». La sesión de la semana es el mínimo de los dos. Los cortes de
horas son **propuesta a calibrar por el entrenador** y viven en un solo sitio
(`lib/periodization/doctrina-gimnasio.ts`); están anclados en el caso límite de arriba («poco
tiempo: 2 sesiones pesadas/semana ya dan beneficio») y en el coste real de una sesión de fuerza
máxima (~45 min): tres sesiones son ~2,25 h/semana, que sobre 6 h de presupuesto es el 37% de la
semana de un deportista de resistencia.

## Entrenamiento concurrente e interferencia

- **Separa la fuerza de las sesiones clave de resistencia** (otro día u otro momento del día): en
  deportistas entrenados, así **no hay interferencia significativa** sobre la fuerza.
- Si han de ir en la **misma sesión**, haz la **fuerza antes** que la resistencia (favorece la
  fuerza de tren inferior; Eddens et al. 2018).
- En bloques de **mucho volumen aeróbico**, reduce la **frecuencia** de fuerza, no su intensidad
  (la interferencia de la resistencia sobre la fuerza es el riesgo real).

## Especificidad por deporte

- **Ciclismo**: evidencia fuerte para fuerza pesada (mejora eficiencia de pedaleo y potencia, no
  VO2max). Prioriza fuerza máxima de tren inferior (sentadilla/prensa).
- **Carrera**: evidencia fuerte para economía; funcionan **fuerza pesada Y pliometría**, y el
  método **combinado** es el mejor. Mejoras de economía ~2-8%.
- **Triatlón**: evidencia moderada y favorable (RCT con progresión moderado->pesado de 26 semanas).
  La fuerza de tren inferior sirve a bici y carrera, muy rentable por unidad de tiempo.
- **Natación**: el trabajo combinado (agua + fuerza en seco) es el mejor en **sprint**; en fondo la
  fuerza en seco aislada tiene evidencia más débil. Para el triatleta-nadador, el seco es de
  **menor prioridad** que bici/carrera.

## Reglas y principios propios

### Lo que sí hace distinta esta metodología
1. Busca **eficiencia/economía**, no hipertrofia. Cargas pesadas, pocas reps, descansos largos.
2. La fuerza se **mantiene** hasta competición (1 sesión pesada/semana), no se abandona.
3. Progresión **moderado -> pesado** a lo largo de la temporada.

### Qué NO hacer
- No bajar la carga en mantenimiento (se pierde la fuerza). Baja volumen/frecuencia.
- No buscar hipertrofia/fallo muscular sistemático (añade masa y fatiga sin beneficio de economía).
- No meter la fuerza pesada justo antes o pegada a una sesión clave de resistencia.
- No tratar la fuerza como sustituto de la base aeróbica: es complemento.

### Casos límite
- **Atleta de larga distancia con base ya alta**: la fuerza es especialmente rentable.
- **Poco tiempo**: 2 sesiones pesadas/semana ya dan beneficio; en pico, 1 de mantenimiento.
- **Nadador puro / fondo en agua**: prioridad de fuerza en seco menor.

## Microciclo (semana tipo) por fase

### Base (AA -> Fuerza Máxima), 2-3 sesiones de fuerza
```
Mar: Fuerza (circuito AA o fuerza máxima) ANTES de la sesión fácil de resistencia
Vie: Fuerza máxima (tren inferior pesado)
(Sab/Dom: largos de resistencia, sin fuerza pegada)
```
### Construcción, 2 sesiones
```
Mar: Fuerza máxima pesada
Vie: Fuerza/conversión
(separadas de las sesiones de calidad de resistencia)
```
### Pico, 1-2 sesiones (mantenimiento / potencia)
```
Una sesión pesada corta de mantenimiento (carga alta, 1-3 series), lejos de la competición.
```

## Cómo la manda el entrenador (corpus 2024-26)

Evidencia: un año suyo de TrainingPeaks importado a `corpus_sesiones` (tipo Strength, 83
sesiones, oct-2024 → jun-2026), agrupado por descripción. En su sistema el **título es la
dosis** y la **descripción, los ejercicios**.

| veces | título (prescripción) | descripción (ejercicios) |
|---|---|---|
| 19 | «4 x 5 (10) ~80% 1RM. R:25"/3m00» y «4 x 6 (12) ~75% 1RM. R:25"/3m00» | Trabajo en circuito: Cargada, Press de banca, paso profundo, Press de Hombro, Dominadas |
| 13 | «4 x 8 (16) ~70% 1RM. R:1m30» | Trabajo acumulado: Peso muerto, Press de banca, Sentadillas, Dominada |
| 12 | (sin título) | 4x8 zancada trasera con kettlebell encima de la cabeza · 4x8 aperturas de hombros · 4x3 dominadas con 5 kg · 4 (4x2 saltos máxima longitud) · 3x8 press banca buscando máxima velocidad en la subida 50 kg |
| 8 | «gomas» (0,17 h) | 10' de ejercicios de prevención de hombros con gomas antes de nadar |
| 8 | «3 x 8 (20) ~65% 1RM. R:1m30» | Trabajo acumulado: Cargada, Press de banca, Sentadillas, Press de Hombro, Dorsal remo |
| 4 | «3 x 8 (20) ~65% 1RM. R:1m30» / «4 x 6 (12) ~75% 1RM. R:2m00» | Trabajo acumulado: hip thrust, Press de banca, Sentadillas, Press de Hombro, Dorsal remo |
| 3 | «3 x 8 (20) ~65% 1RM. R:1m30» | Trabajo acumulado por pares: 1º cargada + press banca · 2º sentadillas + press hombro · 3º pasos profundos + remo dorsal |
| 3 | «3 x 8 (20) ~65% 1RM. R:20"/3m00» | Trabajo en circuito: Hip thrust, Press de banca, Pasos profundos, Press de Hombro, remo dorsal |
| 3 | (0,33 h) | circuito CORE |
| 2 | «3 x 8 (20) ~65% 1RM. R:20"/3m00» | Trabajo en circuito: peso muerto, press banca, pasos profundos, press hombro, dominadas asistidas |
| 3 | «Autocargas» (0,5 h) | 3 bloques (3-4 reps por ejercicio) de 30" trabajo/15" descanso: flexiones (pueden ser con rodillas), sentadillas, remo dorsal (agarrado a una valla horizontal), pasos profundos (caminando hacia delante), planchas abdominales (rodillas a codos alternos) |
| 2 | «4 x 8 (20) ~65% 1RM. R:1m30» | Trabajo acumulado (por pares): cargada + press banca · sentadilla + remo dorsal |

Lectura:

- **Notación**: `series x reps (reps posibles) ~%1RM. R:descanso`. El número entre paréntesis es
  el **carácter del esfuerzo** (8 hechas de 20 posibles): nunca al fallo.
- **Progresión** (escalera `STRENGTH_LADDER`): 3x8(20) @65 % → 4x8(16) @70 % → 4x6(12) @75 % →
  4x5(10) @80 %. Primero suben las series y después bajan las repeticiones mientras sube el %.
- **Dos formatos**: **circuito** (`R:20-25"/3m00`: 20-25" entre ejercicios, 3' entre vueltas) y
  **acumulado** (`R:1m30`-`R:2m00` entre series), seguido o **por pares** (1º/2º/3º). Los peldaños
  ligeros van sobre todo en acumulado y los pesados en circuito.
- **Estructura tipo**, 4-5 ejercicios de cuerpo entero a la misma dosis: tirón olímpico o bisagra
  (cargada, peso muerto o hip thrust) + empuje horizontal (press de banca) + rodilla dominante
  (sentadilla o pasos profundos) + empuje vertical (press de hombro) + tracción (dominadas o remo
  dorsal).
- **Complementos**: gomas de prevención de hombro (10' antes de nadar), circuito de core,
  autocargas sin material (3 bloques de 30"/15") y una sesión de potencia (saltos de longitud
  máxima, press de banca a máxima velocidad, zancada con kettlebell sobre la cabeza).
- **Lo que no cuadra del todo**: la última fila trae `4 x 8 (20) ~65%`, que mezcla el 4x8 con el
  paréntesis y el % del 3x8 (se lee como un 3x8 con una serie más, no como peldaño propio); el
  4x5 solo aparece en circuito, así que su descanso de acumulado (`R:2m30`) es el heredado de la
  escalera anterior, no del corpus; y el corpus no trae sesiones de adaptación anatómica (nada
  por debajo del 65 %) ni de taper.

En el código: catálogo con sus nombres y alias (`lib/strength/catalog.ts`), su sesión tipo con
rotación determinista de variantes por semana y sesión y sus dos formatos
(`buildStrengthSessionPlan`, `lib/strength/session-plan.ts`) y los cuatro complementos como
plantillas (`lib/strength/plantillas-complementarias.ts`; hoy no los coloca ningún motor).
Adaptación anatómica conserva la dosis de doctrina (circuito 40-60 %) y mantenimiento su forma
corta.

## Fuentes y referencias (verificadas)

- Llanos-Lagos et al. (2024). Strength training and running performance (metaanálisis, 38 estudios). *Sports Medicine* 54(7):1801-1833. DOI: 10.1007/s40279-024-02018-z
- Llanos-Lagos et al. (2025). Strength training in cycling (metaanálisis, 17 estudios). *Eur J Appl Physiol* 126(1):193-222. DOI: 10.1007/s00421-025-05883-2
- Vikmoen et al. (2016). Strength training in female cyclists (RCT). *Scand J Med Sci Sports* 26(4):384-396. DOI: 10.1111/sms.12468
- Rønnestad & Mujika (2014). Strength training for endurance (revisión). *Scand J Med Sci Sports* 24(4):603-612. DOI: 10.1111/sms.12104
- Blagrove, Howatson & Hayes (2018). Strength training for distance runners (revisión, 24 estudios). *Sports Medicine* 48(5):1117-1149. DOI: 10.1007/s40279-017-0835-7
- Luckin-Baldwin et al. (2021). Strength training in long-distance triathletes (RCT, 26 semanas). *IJSPP* 16(5):663-673. DOI: 10.1123/ijspp.2020-0170
- Spiering et al. (2021). Maintaining strength with minimal dose. *J Strength Cond Res* 35(5):1449-1458. DOI: 10.1519/JSC.0000000000003937
- Eddens, van Someren & Howatson (2018). Intra-session exercise order (metaanálisis). *Sports Medicine* 48(1):177-188. DOI: 10.1007/s40279-017-0784-1
- Wang et al. (2025). Dry-land + in-water strength for swimmers (36 RCT). *Front Physiol* 16:1636595. DOI: 10.3389/fphys.2025.1636595
- Bompa & Buzzichelli (2019). *Periodization of Strength Training for Sports*, 4th ed. Human Kinetics. (Marco de fases.)

## Notas de implementación

- En el sistema, la fuerza se planifica como **sesiones/semana por fase Y por horas disponibles**
  (la fila "GYM Nº ses" de la foto), no por zonas. Solo se planifica si el atleta tiene
  `includes_gym = true`. La función de doctrina es `sesionesDeGymPorSemana`
  (`lib/periodization/doctrina-gimnasio.ts`), donde viven las dos tablas con su procedencia.
- **Cuando la resistencia y el gimnasio no caben** en los días del atleta hay un orden de cesión
  fijado por el entrenador (`lib/periodization/reparto-gimnasio.ts`): (a) la fuerza comparte día
  con una sesión de resistencia suave (Z1/Z2), (b) se recorta el gimnasio al mínimo de la fase
  redistribuyendo el volumen, (c) se recortan horas de resistencia un 10-20% preservando la
  intensidad, y (d) solo entonces baja la frecuencia de resistencia. Nunca se añade un día de
  entreno ni se alargan las sesiones sin freno. Cada cesión aplicada genera su aviso en el plan.
- Es **transversal**: se combina con cualquier metodología de zonas de resistencia.
- Esta metodología fija **cuándo y cuánta** fuerza; el detalle de cada sesión (series/reps/%1RM,
  ejercicios) sigue la forma del entrenador descrita en «Cómo la manda el entrenador (corpus 2024-26)».
- Honestidad de evidencia: el **efecto** (mejora de economía/rendimiento) es robusto; el **modelo
  de fases** es marco doctrinal; las **asignaciones exactas de sesiones/semana** son síntesis
  anclada en las frecuencias medidas en los estudios, no cifras copiadas de un único ensayo.
