# Competiciones y carga desde una importación de TrainingPeaks — lo medido

> 20-oct-2026. Encargo del entrenador: «que detecte cuándo ha habido
> COMPETICIONES y podamos sacar datos de CARGA de esas importaciones y de esos
> PERIODOS». Medido sobre **dos temporadas reales de un triatleta** (1-nov-2024
> → 25-oct-2026: dos ZIP de resumen y dos de ficheros de actividad), en seco,
> con el código del importador y sin tocar la base. **Sin datos personales**:
> solo cifras agregadas, meses y tipos de prueba. Nada de esto está construido;
> la propuesta está en §5.

Leyenda: **[M]** medido sobre los ficheros · **[I]** inferido (un umbral, una
interpretación o un criterio mío que el entrenador tiene que confirmar).

## 1 · Lo que traen los ficheros (y lo que no)

| | 24/25 | 25/26 (hasta 25-oct) |
|---|---|---|
| Filas del CSV (sin Day Off ni vacías) | 529 | 656 |
| Hechas · planificadas | 482 · 378 | 596 · 564 |
| Hecho y planificado · solo hecho · solo planificado | 352 · 130 · 26 | 510 · 86 · 54 |
| Horas hechas (≈ h/semana) | 596 (11,5) | 701 (13,5) |
| Ficheros `.FIT.gz` leídos · con potencia | 396 · 222 | 376 · 343 |

[M] Los cuatro ZIP se leen sin error; cero filas repetidas entre ZIP; 771 de
772 FIT casan con una sesión del CSV. Por deporte (hechas): carrera 372, bici
368 (8 de MTB), nado 260, fuerza 65, otras 13.

**Lo que NO viene, y es lo que más importaría para detectar carreras [M]:**

- No hay tipo «Race» ni «Competición»: el `WorkoutType` trae 9 valores (Run,
  Bike, Swim, Strength, Custom, Walk, MTB, Other, Brick).
- No hay prioridad A/B/C ni columna de «evento»: los **eventos del calendario
  de TP no salen en «Export Data»** (ni en el CSV ni en el ZIP de ficheros, que
  solo trae `.FIT.gz`).
- Columnas siempre vacías: `VelocityMax`, `CadenceMax`, `TorqueAverage`,
  `TorqueMax`, `HRZone8-10`, `PWRZone7-10`. Pulso solo en 534 de 1.078 hechas
  (bici 135/368, nado 22/260); potencia en 565; RPE en 370; sensación en 412.

## 2 · El TSS: con qué umbrales sale la carga

El repo nunca usa el TSS de TP como carga (`TSS_RESPALDO_TP = false`): lo
recalcula con `computeTSS` y los umbrales del atleta.

| Escenario | Sesiones con TSS (de 1.078) |
|---|---|
| Atleta nuevo, sin umbrales (lo que dice hoy la pasada) | 0 — «sin carga hasta que tenga umbrales» |
| Tras «Usar» la FC del histórico (F3: FCmáx 188 de 173 carreras, umbral 169 [I: sexo supuesto]) | 534 — faltan CSS (238), FTP (209), sesiones sin pulso (94), ritmo (3) |
| Con FTP, ritmo umbral y CSS inferidos [I] | 984 |

[M] Con solo la FC, **el CTL sale a la mitad o menos** del de los otros dos
escenarios (p. ej. ~30 frente a ~90 en primavera de 25/26): la natación no
carga casi nada y la bici solo cuando hubo pulsómetro. Para mirar carga por
periodos **hacen falta los tres umbrales**, no solo la FC.

[I] Umbrales inferidos para la medición: FTP = 0,95 × mejor 20 min de los FIT
de bici (328 W → 312 W); ritmo umbral = mejor carrera sostenida de 25-70 min ×
1,03 (≈ 3:11/km); CSS = la implícita en el IF de TP (≈ 1:30/100 m).

[M] El TSS de TP no sirve de vara para la carrera a pie: su IF da **1,0-1,06 en
rodajes Z1** (su ritmo umbral implícito está en ≈ 4:55/km), así que el TSS de
carrera de TP sale inflado (29.300 frente a ~13.000 con un umbral coherente).
Ojo también: el CSV trae potencia MEDIA, no normalizada, y el TSS de bici del
repo sale por debajo del de TP (24.000 frente a 29.300) en salidas variables.

[M] La curva de potencia: el máximo bruto de todos los FIT da 3.613 W a 5 s
porque los FIT de **carrera** también traen vatios; la curva del repo solo
mira bici (`curva-de-potencia.ts`) y ahí sale razonable (1.134 W a 5 s, 328 W a
20 min, 269 W a 60 min). Se guardan 564 MMP, 247 de ellas de carrera que la
curva nunca lee.

[M] Un duplicado: el día de un 10K hay DOS filas hechas con la misma sesión
(una con el título de la prueba, otra «Running» sin planificar, mismos 10,1 km
y 31 min). Con huellas distintas, el importador entraría las dos y ese día
contaría doble.

## 3 · Cómo se detecta una competición: qué método acierta

No hay verdad de referencia en el export (ni eventos ni prioridades) y el
atleta no está en la base; la tabla de §4 es **mi lectura [I]**, a confirmar
por el entrenador. Lo medido es cuánto dispara cada señal y cuántas de sus
detecciones resisten la lectura de la sesión.

| Señal | Disparos | Acierta | Veredicto |
|---|---|---|---|
| Palabras en el título («carrera», «sprint»…) | 33 filas | 1 | **No sirve**: «carrera» es *correr* (29 rodajes); «sprints» son series. Solo un título lleva el nombre de una prueba |
| `IF ≥ 0,9` | cientos | — | **No sirve**: el IF de carrera de TP está desplazado (§2) |
| RPE ≥ 8 | 34 días | ~6 | Ruido: marca entrenos duros. Sirve para subir la confianza, no para decidir |
| **Cadena multideporte** (FIT seguidos con transiciones de 0-5 min, empieza por nado o carrera y lleva bici) | 10 | 9-10 | **La señal buena**: 6 duatlones, 4 triatlones. Los «brick» de entreno empiezan por bici o tienen huecos de 10-15 min y quedan fuera |
| **Carrera a pie rápida y sin planificar** (velocidad ≥ p95 de sus carreras de ≥ 8 min, fila hecha sin plan) | 10 | ~7 | Buena con confianza media: caza 5K, 10K y pruebas cortas; a veces un test |
| Taper (bajada de carga antes) | — | — | **No discrimina** aquí: en las sprint la semana previa no baja (−20 % a +115 %). Sirve para DESCRIBIR, no para detectar |
| Día sin nada planificado | — | — | Refuerza (la mayoría de las pruebas entran como «Running» / «Road Cycling» del reloj, sin plan) |

**El método que gana [M]: cadena multideporte + carrera rápida sin plan**, con
RPE y título como refuerzo. Lo que convierte el FIT en imprescindible: la
cadena sale de las HORAS de inicio y fin de cada fichero, que el CSV no tiene.

## 4 · Las competiciones detectadas y la carga de cada periodo

TSS con el método del repo (umbrales inferidos [I]); CTL/ATL/TSB con
`computePMC` (τ 42/7 de `doctrina-carga.ts`), la víspera. **El CTL antes de
mayo de 2025 está frío** [M]: la serie empieza el 1-nov-2024 y el CTL necesita
180 días (`CTL_WARMUP_DAYS`) para olvidar el cero de arranque.

| Mes | Prueba [I] | Duración | Cómo | Confianza | CTL · TSB víspera | Semana previa vs semanas −6..−3 |
|---|---|---|---|---|---|---|
| dic-24 | carrera a pie ~6 km | 19 min | rápida sin plan | media | 46 · −31 (frío) | +5 % |
| ene-25 | 10K | 32 min | rápida sin plan + calentamiento | media-alta | 51 · +3 (frío) | −53 % |
| feb-25 | carrera corta (+ bici) | 15 min | rápida sin plan | media | 39 · +22 (frío) | −58 % |
| mar-25 | duatlón (víspera «reconocimiento crono») | 63 min | cadena C-B-C | alta | 42 · −2 (frío) | +115 % |
| mar-25 | duatlón sprint | 56 min | cadena | alta | 41 · +4 (frío) | −20 % |
| mar-25 | duatlón sprint | 54 min | cadena | alta | 41 · +6 (frío) | −6 % |
| abr-25 | duatlón (sin 2.º tramo a pie) | 77 min | cadena C-B | media | 45 · −9 (frío) | +72 % |
| jun-25 | triatlón sprint | 59 min | cadena N-B-C + RPE | alta | 75 · −36 | +103 % |
| jun-25 | triatlón sprint | 69 min | cadena + RPE | alta | 81 · −17 | −1 % |
| jul-25 | triatlón sprint | 60 min | cadena | alta | 84 · −7 | −16 % |
| jul-25 | carrera corta (+ MTB) | 17 min | rápida sin plan + RPE | media | 74 · +23 | −31 % |
| dic-25 | 3 km (¿test?) | 9 min | rápida sin plan | media-baja | 101 · −8 | +4 % |
| dic-25 | carrera ~6 km | 20 min | rápida sin plan | media | 101 · −7 | +7 % |
| dic-25 | 5 km (31-dic) | 17 min | rápida sin plan | media-alta | 103 · −10 | +7 % |
| ene-26 | 10K (título con la prueba, RPE 10) | 31 min | título + rápida + RPE | alta | 99 · +16 | −32 % |
| feb-26 | 5 km | 15 min | rápida sin plan | media | 99 · +8 | −17 % |
| abr-26 | duatlón sprint | 55 min | cadena | alta | 87 · −16 | +34 % |
| may-26 | duatlón | 52 min | cadena | alta | 96 · +4 | −20 % |
| jun-26 | 10K (RPE 8) | 32 min | rápida sin plan + RPE | alta | 89 · +18 | −41 % |
| ago-26 | triatlón de larga distancia (≈2/120/19 km, RPE 10) | 7 h 39 | cadena + RPE | alta | 108 · +7 | −20 % |

**Los periodos, leídos [I]:**

1. **Invierno 24/25 → duatlones de marzo.** Pico en dic-24 (≈ 900 TSS y 21 h
   la semana más alta), febrero muy bajo (4-5 h/semana tres semanas: parece
   parón, no taper) y un bloque corto de 4 semanas a 230-420 TSS con tres
   duatlones en 15 días. Sin taper: la semana previa a cada uno, igual o más.
2. **Triatlones sprint de jun-jul 25.** Subida brusca de ≈ 300 a 790-850 TSS
   (8-9 h → 15-18 h) en las 3 semanas antes del primero, que llega con TSB −36:
   se corrió **cargado, como entreno**. Los dos siguientes, cada 2 semanas, con
   la carga plana (≈ 650 TSS) y el TSB subiendo (−17, −7). Tras el último, dos
   semanas de 1.270 y 800 TSS (concentración) y luego el hueco de agosto (sin
   ficheros del 14 al 28: no se sabe si hubo prueba).
3. **La frontera del 1-nov-25.** No hay transición: el CTL entra en 25/26 en
   ≈ 90 y sigue subiendo; el bloque de invierno 25/26 es el más estable de los
   dos años (14-18 h/semana durante 3 meses). Las carreras a pie de dic-ene
   entran sin taper salvo el 10K de enero (−32 % la semana previa, TSB +16).
4. **Feb-26: parón** (una semana de 19 TSS y 1 h, luego paseos): CTL de 140 a 94
   en 6 semanas, y vuelta con un bloque de 900 TSS antes del duatlón de abril.
5. **Bloque largo hacia el triatlón de agosto.** De mayo a julio, CTL de ≈ 82 a
   ≈ 108; tres semanas de 905-940 TSS (18-20 h) entre las semanas −5 y −3, y
   **un taper de dos semanas suave**: −20 % de TSS y −20/−25 % de horas, TSB
   +7 la víspera. Después, 3 semanas de 5-8 h (transición, con senderismo).

## 5 · La continuidad entre temporadas, medida

[M] Si el PMC se cortase en el 1-nov, el CTL caería de ≈ 91 a ≈ 4 y tardaría
más de 10 semanas en volver a ~80 % de su valor real (83 frente a 99 el
11-ene). En el producto **no pasa**: el PMC arranca siempre 545 días antes de
hoy (`PMC_ARRANQUE_DIAS`) sobre la línea continua de actividades, no por
temporada. Lo que sí hay que cuidar: **importar las dos temporadas**; con solo
la última, el CTL de noviembre sale frío.

## 6 · Lo que habría que construir (fases pequeñas)

> **F1, F2 y F3 construidas el 20-oct-2026** (sin migración): `duplicados.ts`,
> `competiciones.ts` y `competiciones-core.ts` en `lib/importacion-tp/`.
> Decisiones: entran solas las de confianza alta, prioridad C. Diferencias con
> lo de abajo: la tolerancia del duplicado es del 1 % (el 3 % juntaba
> repeticiones de 1 km del mismo día) y la confianza no usa RPE ni título: la
> carrera rápida sin plan de ≥ 25 min es alta (sale también el 10K de ene-25:
> 12 seguras sobre los datos de prueba, las 11 de §4 + esa).

1. **F1 · Deduplicar al importar** (pequeño, puro): misma fecha, deporte,
   duración y distancia a ±3 % → una sola sesión (la planificada manda el
   título). Hoy entraría doble.
2. **F2 · Detector de competiciones** (`lib/importacion-tp/competiciones.ts`,
   puro, con test): cadena multideporte de los FIT + carrera rápida sin plan,
   con RPE y título como refuerzo; devuelve fecha, tipo, duración, señales y
   confianza. Se enseña en la pasada en seco como «N competiciones probables»,
   **sin escribir nada**.
3. **F3 · Confirmarlas** en la pasada: el entrenador marca sí/no, prioridad y
   nombre; las confirmadas se guardan en `carreras` (`alta: 'importacion'`) +
   `athlete_goal_events` (`participa`), con la misma escritura que ya existe.
   Las que el atleta ya tenga en `athlete_goal_events` casan por fecha y no se
   repiten.
4. **F4 · Vista de carga por periodos** (tabla, sin textos): por cada carrera
   confirmada, 8 semanas antes y 3 después — TSS, horas por deporte, CTL, TSB
   la víspera, semana pico y % de bajada. Sale de `cargaDiaria` +
   `pmcDesdeElArranque`: ni una consulta nueva.
5. **F5 · Enganche con la continuidad**: `coserTemporadas` ya lleva
   «competiciones a ±21 días del corte» desde los resúmenes de IA; que lea
   también las confirmadas (deterministas) y que el resumen de temporada las
   reciba como hechos, no como algo que adivinar.
6. **F6 · Umbrales tras importar**: proponer FTP (de la curva), ritmo umbral y
   CSS además de la FC; sin ellos la carga sale a la mitad (§2).

**Decisiones del entrenador:**

1. ¿Una carrera detectada se guarda solo si él la confirma (recomendado), o
   entran todas las de confianza alta?
2. ¿Qué prioridad se pone por defecto a una carrera del histórico (C, y él la
   sube)?
3. ¿Un test (3 km a tope) cuenta como competición, o se marca aparte?
4. Los umbrales para la carga del histórico: ¿los de HOY para todo (lo que hace
   la app) o los de cada temporada? Con dos años de progresión, el de hoy
   infravalora la carga del primero.
5. ¿La vista de periodos va en la ficha del atleta (Temporadas pasadas) o en el
   PMC?
