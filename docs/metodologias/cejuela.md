# Metodología Roberto Cejuela — Cuantificación ECO y distribución piramidal→polarizada

**methodology_code:** `cejuela`

> **Naturaleza de este documento.** Casi todos los números aquí recogidos provienen de
> estudios **revisados por pares** de Cejuela y colaboradores (ver Fuentes), no de
> opinión de coaching. Las fichas de sesión individuales NO son públicas (están en su
> app *All In Your Mind* y su libro *Manual para Entrenar Deportes de Resistencia*). La
> tabla de puntos ECO por zona **sí lo es** (Cejuela-Anta & Esteve-Lanao 2011, Tabla 2;
> corregido el 21-oct-2026, ver `docs/investigacion/zonas-cejuela.md`). Lo aquí recogido es su **MARCO**
> (zonas, distribución por fase, volúmenes, cuantificación de carga), citable y editable
> por el entrenador. Cuando un dato sea secundario o inferido, se marca explícitamente.

---

## Identidad y filosofía

Roberto Cejuela Anta (Universidad de Alicante) es **entrenador olímpico de triatlón
(Tokio 2020)** e investigador en fisiología del ejercicio. Es co-creador, junto a
Jonathan Esteve-Lanao, del sistema de cuantificación de carga **ECO** ("Equivalentes
de Carga Objetiva", Cejuela-Anta & Esteve-Lanao, 2011) y de la plataforma de
entrenamiento *All In Your Mind* (AIYM).

Su doctrina se asienta en dos pilares que la distinguen tanto de Friel como del
polarizado puro de Seiler:

1. **Base aeróbica amplia + control fino de la intensidad.** El grueso del volumen vive
   por debajo del primer umbral (VT1/LT1), pero la intensidad se gobierna con precisión
   por zonas fisiológicas medidas (no estimadas), y se **cuantifica en ECOs**, no en horas
   ni en kilómetros.

2. **La base es PIRAMIDAL, no polarizada.** A diferencia de Seiler (que minimiza la
   "zona media" desde el principio), Cejuela prescribe en la fase preparatoria una
   distribución **piramidal** donde la zona entre umbrales (Z2) es *sustancial* (~10 %),
   y solo **evoluciona a polarizada** en la fase específica/competitiva, subiendo Z3 y
   bajando Z2. Esta transición piramidal→polarizada a lo largo del macrociclo es la
   firma de su método.

La filosofía operativa: medir lo que importa (umbrales reales, no porcentajes de FCmáx
genéricos), repartir el estímulo por **tiempo en zona** (no por nº de sesiones), y
ponderar la carga real de cada disciplina con un factor que refleja su coste
fisiológico (carrera > natación > ciclismo).

**Para quién encaja.** Triatletas de todas las distancias (sprint a Ironman) y atletas
de resistencia cíclica con acceso a un control de intensidad razonable (idealmente test
de umbrales). Es especialmente fuerte como **marco de cuantificación de carga
multidisciplina**: el ECO permite comparar una semana con mucha bici frente a otra con
mucha carrera, algo que ni las horas ni la distancia bruta consiguen.

---

## Sistema de zonas: 8 operativas → 3 macro-zonas

Cejuela trabaja con un sistema propio de **8 zonas operativas** (Cejuela & Esteve-Lanao,
2011) para prescribir el entrenamiento día a día. Para el **análisis de distribución de
intensidad (TID)**, esas 8 zonas se **colapsan en 3 macro-zonas** ancladas en umbrales
fisiológicos:

| Macro-zona | Frontera | Significado | Papel |
|---|---|---|---|
| **Z1** | ≤ VT1 / LT1 | Aeróbico extensivo / recuperación | **El grueso del volumen** (sustrato, no "recuperación mínima") |
| **Z2** | entre VT1–VT2 / LT1–LT2 | Zona "entre umbrales" (tempo / aeróbico medio) | La "zona media" que se minimiza en específico |
| **Z3** | ≥ VT2 / LT2 | Umbral anaeróbico y por encima | Trabajo de calidad; sube en fase específica |

**Cómo se fijan las fronteras (medición, no estimación):**

- **Ciclismo y carrera:** por **umbrales ventilatorios (VT1, VT2)** obtenidos en análisis
  de gases (prueba de esfuerzo incremental). VT1 separa Z1/Z2; VT2 separa Z2/Z3.
- **Natación:** por **lactato**, con un test de **7×200 m** incremental. El primer
  umbral (LT1) se sitúa en **+0,5 mmol/L** sobre la línea base y el segundo (LT2) en
  **+1,0 mmol/L**. Es decir, la natación se ancla en lactato porque el análisis de gases
  no es practicable en el agua.

**Ponderación exponencial.** La intensidad no pesa de forma lineal: pasar de Z1 a Z3 no
duplica el estrés, lo multiplica de forma **exponencial**. Esto es central para entender
el modelo ECO (abajo) y por qué la distribución medida por *carga* difiere tanto de la
medida por *tiempo*.

> **Nota de consistencia con el código.** El motor (`lib/planning/zone-distribution.ts`)
> opera internamente sobre un eje de **8 bandas Z1–Z8** —las 8 zonas de Cejuela, con
> Z2 = VT1, Z4 = VT2 y Z6 = VO2max como hitos, y bordes en % del umbral propios de cada
> deporte (`zone_definitions`, migración `20261021120000_zonas_cejuela_por_deporte.sql`)—
> y usa la tabla **publicada** de puntos ECO por zona (Z1..Z8 = 1, 2, 3, 4, 6, 9, 15, 50;
> Cejuela-Anta & Esteve-Lanao 2011, Tabla 2). Hasta el 21-oct-2026 usaba una escala
> inventada (1, 2, 4, 8, 12, 20, 30, 45) porque se creía que la tabla no se publicaba.
> Para la TID y la doctrina, esas 8 bandas se reagrupan en las **3 macro-zonas** de
> arriba (Z1≤VT1, Z2 entre umbrales, Z3≥VT2). No confundir la "Z2/Z3" macro de este
> documento con la "Z2/Z3" de 8 bandas del código: son ejes distintos que conviven.

---

## Cuantificación de carga: el modelo ECO

**Fórmula:**

```
ECO = Σ_zona [ tiempo (min) en la zona × valor de la zona (escala 1–50) × factor de disciplina ]
```

**Factores de disciplina** (relativos a la carrera = 1,00):

| Disciplina | Factor | Lógica |
|---|---|---|
| **Carrera a pie** | **1,00** | Referencia: máximo daño muscular (impacto excéntrico) y demanda cardiovascular |
| **Natación** | **0,75** | Menor impacto, pero alta demanda técnica y de tren superior |
| **Ciclismo** | **0,50** | Menor coste energético relativo, menor daño muscular, concéntrico |

El factor inferior del ciclismo refleja que **1 h de carrera ≈ 2 h de bici** en estrés
fisiológico equivalente. En **transiciones** se añade un recargo: **+0,10 (bici)** y
**+0,15 (carrera)** para capturar el sobrecoste del cambio de disciplina (**confirmado**
en el paper original, Tabla 3; el motor aún no lo aplica: `TRANSITION_COST = 0` en
`lib/workouts/brick-split.ts`).

**Variante subjetiva (ECS).** Existe un "Equivalente de Carga Subjetiva" que contrasta
el **RPE percibido** por el atleta con el ECO calculado objetivamente. La divergencia
entre ambos es señal de fatiga, mala recuperación o error de prescripción.

**Los puntos ECO por minuto de cada zona están publicados** en el paper original
(Cejuela-Anta & Esteve-Lanao 2011, Tabla 2, «Zones and Zone Scores leading to rough
Objective Load Equivalents»): **Z1 = 1 · Z2 = 2 · Z3 = 3 · Z4 = 4 · Z5 = 6 · Z6 = 9 ·
Z7 = 15 · Z8 = 50**. Son los del motor desde el 21-oct-2026 (`ECO_ZONE_VALUE`,
`lib/planning/zone-distribution.ts`, el único sitio). Este documento decía antes que la
tabla no se publicaba: era falso.

### ECO vs horas vs TSS

- **ECO vs horas.** Las horas tratan toda actividad por igual: 3 h de bici "valen" más
  que 1 h de carrera por tiempo, pero por ECO se **invierten** (3 h bici × 0,5 = 1,5
  unidades-tiempo; 1 h carrera × 1,0 = 1,0; y la intensidad pondera aún más). Una semana
  puede tener un reparto de horas dominado por la bici y un reparto de **carga ECO**
  dominado por la carrera. El planificador hace explícito este contraste
  (`compareEcoVsHours` en `lib/planning/eco-load.ts`).

- **ECO vs TSS.** El TSS (TrainingPeaks) es **mono-disciplina por diseño** (cada
  disciplina tiene su propio TSS basado en su umbral, y sumarlos entre deportes es
  problemático). El ECO nace **multidisciplina**: el factor de disciplina permite sumar
  natación + bici + carrera en una sola moneda de carga. Esta es la ventaja estructural
  del ECO para triatlón.

---

## Distribución de intensidad — números reales de sus estudios

La TID se mide por **TIEMPO en cada macro-zona** (modelo trifásico). El patrón robusto a
través de sus estudios: élite y bien entrenados dedican el **78–85 % del tiempo a Z1**,
con Z2 reducida y Z3 ~10–13 %.

| Estudio | Muestra | Z1 | Z2 | Z3 | Volumen | Certeza |
|---|---|---|---|---|---|---|
| **Tokio 2020** (Cejuela & Sellés-Pérez, 2022) | 1 triatleta *world-class* | **81,93 % ±6,74** | **7,16 % ±2,03** | **10,91 % ±6,90** | 14,74 ±3,01 h/sem | Alta (medido) |
| **Half-Ironman, grupo POLARIZADO** (Sellés-Pérez et al., 2019) | 6 triatletas | **84,5 % ±1,3** | **4,2 % ±1,5** | **11,3 % ±0,5** | ~11,9 h/sem | Alta (medido, n bajo) |
| **Half-Ironman, grupo PIRAMIDAL** (Sellés-Pérez et al., 2019) | 7 triatletas | **77,9 % ±1,9** | **18,8 % ±0,8** | **3,3 % ±0,5** | ~11,9 h/sem | Alta (medido, n bajo) |
| **U23 femeninas élite** (Sellés-Pérez et al., 2024) | 3 triatletas | ~82 % | ~6 % | ~12 % | 10–12 h/sem | Moderada (n=3) |
| **Half-Ironman comp. corporal** (2019) | varios | ~80 % | ~11 % | ~9 % | ~13,3 h/sem | Moderada |
| **Temporada Ironman** (Muñoz et al., 2014) | 9 triatletas | **68 % ±14** | **28 % ±13** | **4 % ±3** | — | Alta (medido) |
| **Base, triatletas populares** | popular | ~88 % | ~10 % | ~2 % | — | Moderada (cifra de referencia) |

**Medida por CARGA (ECO), los ratios cambian radicalmente.** Como el ECO pondera
exponencialmente la intensidad alta, en **Tokio 2020** el reparto por carga fue
**Z1 ≈ 50,6 %** y **Z3 ≈ 40,7 %** de la carga total — frente al 81,9 % / 10,9 % por
tiempo. Esto ilustra el doble lenguaje del método: **por tiempo** la distribución parece
muy fácil; **por carga** la intensidad pesa casi tanto como el volumen.

**Hallazgo clave (Muñoz et al., 2014 — temporada Ironman).** El tiempo en **Z1
correlacionó con MEJOR rendimiento (r = −0,92)**, mientras que un mayor % de **Z2
correlacionó con PEOR rendimiento**. Es soporte empírico directo de la doctrina de
**minimizar la "zona gris"** (Z2 alta sin el beneficio adaptativo de Z3 ni el sustrato
de Z1).

---

## La base es PIRAMIDAL (no polarizada pura)

Cejuela lo afirma de forma explícita:

> *"Del 80 % al 90 % se entrena a una intensidad muy moderada, y después de manera
> **piramidal** se entrena otro 10–20 % por encima del primer umbral ventilatorio."*

Traducido a la estructura del macrociclo:

| Fase | Distribución | Carácter |
|---|---|---|
| **Ultra-base** (sem. 1–4) | > 90 % Z1 | Aeróbico ligero puro + técnica + fuerza |
| **Preparatorio general / base** (≈ sem. 1–14) | **PIRAMIDAL** — Z2 acumula más que Z3 | Z2 sustancial (~10 %), Z3 mínima |
| **Preparatorio específico / competitivo** | **POLARIZADO** — sube Z3, baja Z2 | La "zona media" se vacía hacia los extremos |

**Distribución de la fase base en triatletas populares: Z1 88 % / Z2 10 % / Z3 2 %.**

La clave doctrinal — y la diferencia con Seiler — es que en base **Z2 es sustancial
(~10 %)**, no minimizada. El polarizado puro de Seiler mantiene Z2 en ~3–5 % desde el
principio; Cejuela la deja crecer en base (piramidal) y solo la recorta cuando llega la
fase específica. Es decir: la polaridad **emerge con el macrociclo**, no se impone desde
la semana 1.

> **Contraste con `docs/metodologias/polarized_80_20.md` y `pyramidal.md`.** El doc
> polarizado describe el modelo *bimodal desde el inicio* (Seiler); el piramidal describe
> la base escalonada con Z3/umbral sustancial (15–20 %). Cejuela NO es ninguno de los dos
> de forma pura: su base es piramidal **pero con la "punta" en Z2 (entre umbrales), no en
> Z3 alta** — su Z2 macro (entre umbrales) corresponde aproximadamente a lo que el doc
> piramidal etiqueta como Z3-Z4 sweet-spot/umbral. Hay que tener cuidado con el mapeo de
> etiquetas: las macro-zonas de Cejuela se definen por VT1/VT2, no por bandas de FC.

---

## Periodización

### Macrociclo tipo — caso Alarza (43 semanas)

El estudio del triatleta olímpico documenta un macrociclo de **43 semanas**:

1. **Preparatorio general — PIRAMIDAL.** Base aeróbica amplia, Z2 sustancial, fuerza y
   técnica. Volumen alto, intensidad contenida.
2. **Preparatorio específico — POLARIZADO** (incluye bloques de **altitud**). Sube Z3,
   baja Z2; aparece la especificidad de competición. La altitud se inserta aquí.
3. **Competitivo.** Mantenimiento de la forma, afinado de ritmos de carrera.
4. **Taper exponencial.** Reducción **no lineal** del volumen (cae rápido al principio,
   se aplana cerca del evento), preservando la intensidad y la frecuencia de estímulos.

### Bloques ATR en U23

En triatletas **U23** (Sellés-Pérez et al., 2024) la periodización tradicional se combina
con **bloques ATR** (modelo de Issurin): **Acumulación → Transmutación → Realización**.
Cada bloque concentra una capacidad y se apoya en la residualidad del anterior. Es un
híbrido entre periodización clásica y por bloques, no un ATR puro.

### Patrón de carga/descarga

La evidencia publicada de Cejuela documenta la **distribución** más que el detalle de
microciclos de carga/descarga. El patrón de descarga periódica (3+1 / 2+1) es consenso
de la disciplina (ver `friel.md`, `pyramidal.md`) y no un dato específico de sus papers;
si se aplica, márquese como convención y no como cifra de Cejuela.

---

## Volúmenes y reparto por disciplina

| Población | Volumen | Carga (ECO) | Fuente |
|---|---|---|---|
| Triatleta olímpico masculino | **~14,7 h/sem** (picos hasta 20 h) | **~1.186 ±321 ECOs/sem** (pico 1.757) | Cejuela & Sellés-Pérez, 2022 |
| Triatletas populares Half-Ironman | **~11,9 h/sem** | — | Sellés-Pérez et al., 2019 |
| Triatletas U23 femeninas élite | **10–12 h/sem** | — | Sellés-Pérez et al., 2024 |

**Reparto del volumen por disciplina (fase base, triatletas populares):**

- **Natación: ~26–28 %**
- **Ciclismo: ~31–38 %**
- **Carrera: ~34–43 %**

**Orden intra-semana — la natación a primera hora.** La natación se prioriza **al
principio del día y con poca fatiga previa**, por su **interacción negativa** con bici y
carrera: nadar bien exige técnica fina y sistema nervioso fresco, que se degradan tras una
sesión dura de tren inferior. Es una regla de secuenciación, no de volumen.

> **Nota de consistencia con `docs/REPARTO-disciplinas-investigacion.md`.** La tabla
> canónica del motor (que NO es específica de Cejuela, sino síntesis multi-fuente Friel/
> 80-20/TrainingPeaks) da, para **70.3 base**, natación 18 % / bici 52 % / carrera 30 %,
> con la **bici dominando en horas**. El reparto de Cejuela para **populares en base**
> (nat 26-28 / bici 31-38 / car 34-43) **carga más la carrera y menos la bici** que esa
> tabla genérica. No es contradicción de cifras "buenas vs malas": son poblaciones y
> filosofías distintas (Cejuela mide por ECO, donde la carrera pesa el doble que la bici,
> lo que naturalmente empuja a darle más peso relativo). Si se usa el reparto de Cejuela,
> hacerlo de forma coherente con la moneda ECO, no mezclando con la tabla de horas
> genérica.

---

## Natación específica

La natación es el punto donde la doctrina y la **evidencia** son más matizadas.

1. **La natación es MENOS polarizada en el extremo fácil que las disciplinas terrestres.**
   La revisión sistemática de **González-Ravé et al. (2021)** sobre nadadores de élite
   encontró que, **medida por frecuencia de sesiones**, la distribución parece polarizada
   (≈ 75 % Z1, ≈ 17 % Z3); pero **medida por tiempo/distancia de volumen**, Z1 supera el
   **90 %** del total, resultando más **piramidal**. Y por **modelo de evento**: los
   esprínters tienden a polarizado/umbral, los de media distancia a umbral/piramidal y
   los de larga distancia a piramidal.

   > *Cautela de cifra:* el número concreto "55–70 % del volumen bajo 2 mmol/L vs 75–80 %
   > en disciplinas terrestres" que circula en material de coaching **no está confirmado
   > en el abstract de González-Ravé (2021)**; el dato verificado de esa revisión es
   > "Z1 > 90 % por volumen / ~75 % por frecuencia". Trátese el "55–70 %" como secundario
   > (posiblemente de fuentes de práctica o del full-text) hasta verificarlo en primaria.

2. **Medir por pace/CSS + lactato, no por distancia bruta.** La carga de natación se
   prescribe por **ritmo (CSS — Critical Swim Speed) anclado en lactato** (test 7×200,
   LT1 +0,5 / LT2 +1,0 mmol/L), no por kilómetros nadados. Dos sesiones de 3 km pueden
   tener cargas opuestas según el ritmo.

3. **La literatura natación-Z1 es la más débil de todo el marco.** Hay menos estudios
   observacionales de calidad sobre la base aeróbica en nadadores, y las cifras exactas de
   reparto Z1/Z2 en natación tienen más incertidumbre que en carrera/ciclismo. Es el
   mayor hueco de evidencia del método (ver Huecos).

---

## Tratamiento de Z1 / base

Punto doctrinal central, fácil de malinterpretar:

- **Z1 = continuo fácil = el grueso del volumen (≤ VT1).** NO es "recuperación mínima"
  ni relleno. Es el **sustrato** sobre el que se construye todo: capilarización,
  densidad mitocondrial, eficiencia de sustrato, tolerancia de volumen.

- **Z1 se prescribe por VOLUMEN, duración y frecuencia**, no como un objetivo que "se
  desarrolla" o "se entrena" en el sentido de buscar una adaptación puntual. Es el lecho
  permanente del plan; su métrica es cuántas horas/ECOs hay debajo de VT1, no qué "test"
  mejora.

- El error que la doctrina combate: tratar Z1 como "tiempo perdido" y rellenar con Z2
  ("ir un poco más rápido"). Justo eso — Z2 acumulada sin diseño — es lo que el hallazgo
  de Muñoz et al. (2014) asocia a **peor** rendimiento.

> **Alcance de este documento.** Aquí solo se describe la **doctrina de Cejuela** sobre
> Z1/base. El diseño concreto de cómo el planificador reclasifica o representa la matriz
> de zonas (p. ej., si "Z1 base" se trata como objetivo prescriptible o como sustrato de
> volumen) corresponde a OTRO documento de implementación, no a éste.

---

## Implicaciones prácticas (para el planificador y el entrenador)

1. **Z1 = continuo fácil = el grueso del volumen** (≤ VT1), prescrito por volumen/
   duración/frecuencia, no como recuperación mínima.
2. **Base piramidal:** incluir **Z2 sustancial (~10 %)** además de Z1; **NO** polarizar
   desde la semana 1.
3. **Polarizar en fase específica/competitiva:** subir Z3, vaciar Z2 hacia los extremos.
4. **Cuantificar la carga en ECOs** (ponderando disciplina), no solo en horas: es la
   única moneda que suma natación + bici + carrera de forma fisiológicamente honesta.
5. **Medir la carrera en TIEMPO**, no en distancia; la **natación por pace/CSS** anclado
   en lactato; el ciclismo por potencia/zonas de VT.
6. **Minimizar la "zona gris"** (Z2 alta sin el beneficio de Z3): es el principio
   empíricamente mejor respaldado del método (r = −0,92 de Z1 con rendimiento).
7. **Secuenciación:** natación a primera hora, con poca fatiga previa.
8. **Transición piramidal→polarizada con el macrociclo**, con altitud insertada en la
   fase específica si el atleta y el calendario lo permiten.

---

## Consenso vs controversia

**Consenso (bien respaldado):**
- El grueso del volumen va en Z1 (≤ VT1) en atletas de resistencia — coincide con Seiler,
  Daniels, Friel y toda la literatura de TID.
- Minimizar la zona gris (Z2 alta) mejora el rendimiento — soportado por Muñoz et al.
  (2014) y por la literatura polarizada en general.
- La carga multidisciplina necesita una moneda que pondere el coste de cada deporte
  (el ECO la provee; el TSS no resuelve bien la suma entre deportes).

**Controversia / matices:**
- **Piramidal vs polarizada en base:** Cejuela (piramidal en base, Z2 ~10 %) frente a
  Seiler (polarizado desde el inicio, Z2 ~3-5 %). La evidencia no zanja cuál es superior
  para todos; depende de fase, nivel y deporte. En Half-Ironman, el grupo piramidal y el
  polarizado de Sellés-Pérez (2019) terminaron en rangos de rendimiento solapados (n muy
  bajo).
- **Natación:** la "polaridad" depende de si mides por frecuencia (parece polarizada) o
  por volumen (parece piramidal, Z1 > 90 %). No hay una respuesta única.

---

## Huecos y cautelas

- **Datos privados.** Las fichas de sesión están en AIYM/su libro, **no en abierto**.
  La tabla de puntos ECO por zona SÍ es pública (paper 2011, Tabla 2) y es la del motor.
  Lo que sigue sin publicar son los bordes de las zonas de carrera y bici en % del
  umbral: los de la app son la decisión del entrenador del 21-oct-2026 sobre los hitos
  medidos en su grupo (`docs/investigacion/zonas-cejuela.md` §3 y §6).
- **n bajo.** Varios estudios clave son *case studies* o muestras pequeñas (Tokio 2020
  n=1; Half-Ironman n=6/7; U23 n=3). Tienen **alta validez interna** (medición real,
  atletas reales de élite) pero **baja generalización**: describen lo que hacen atletas
  concretos de muy alto nivel, no un RCT que pruebe que ese reparto causa el rendimiento.
- **Natación-Z1.** Es la zona con literatura más débil del marco; el reparto fino Z1/Z2
  en natación y el umbral exacto "bajo 2 mmol" debe tratarse como secundario hasta
  verificar en full-text.
- **Carga/descarga (microciclos).** El detalle de descargas periódicas no es un dato
  específico de sus papers; es convención de disciplina. No atribuir cifras de descarga a
  Cejuela sin fuente.

**Qué búsquedas subirían la confianza:**
- Full-text de González-Ravé et al. (2021) para los porcentajes Z1/Z2/Z3 exactos en
  natación y la cifra "bajo 2 mmol/L".
- El paper ECO original (Cejuela-Anta & Esteve-Lanao, 2011) leído íntegro para la escala
  1–50 por zona, si llega a estar accesible.
- Estudios de intervención (no observacionales) que comparen piramidal-en-base vs
  polarizado-desde-inicio en triatletas, para zanjar la controversia doctrinal.

---

## Fuentes

Todas verificadas con DOI/URL reales. No se incluye ninguna cita no recuperada de fuente
primaria.

- **Cejuela R, Sellés-Pérez S** (2022). *Road to Tokyo 2020 Olympic Games: Training
  Characteristics of a World Class Male Triathlete.* Frontiers in Physiology.
  https://pmc.ncbi.nlm.nih.gov/articles/PMC9065268/
- **Sellés-Pérez S, Fernández-Sáez J, Cejuela R** (2019). *Polarized and Pyramidal
  Training Intensity Distribution: Relationship with a Half-Ironman Distance Triathlon
  Competition.* J Sports Sci Med. https://pmc.ncbi.nlm.nih.gov/articles/PMC6873141/
- **Sellés-Pérez S, et al.** (2019). *Changes in Triathletes' Performance and Body
  Composition During a Specific Training Period for a Half-Ironman.* J Human Kinetics.
  https://pmc.ncbi.nlm.nih.gov/articles/PMC6714369/
- **Muñoz I, Cejuela R, Seiler S, Larumbe E, Esteve-Lanao J** (2014). *Training-Intensity
  Distribution During an Ironman Season: Relationship With Competition Performance.* Int J
  Sports Physiol Perform 9(2):332–339. https://pubmed.ncbi.nlm.nih.gov/23921084/
- **Sellés-Pérez S, Arévalo-Chico H, Fernández-Sáez J, Cejuela R** (2024). *Training
  Characteristics, Performance, and Body Composition of Three U23 Elite Female
  Triathletes.* Sports 12(2):53. https://pmc.ncbi.nlm.nih.gov/articles/PMC10892950/
- **Cejuela R, et al.** (2023). *Training characteristics and performance of two male
  elite short-distance triathletes: From junior to "world-class".* Scand J Med Sci Sports.
  https://onlinelibrary.wiley.com/doi/10.1111/sms.14474
- **Cejuela-Anta R, Esteve-Lanao J** (2011). *Training load quantification in triathlon.*
  J Human Sport & Exercise 6(2):218–232 (origen del modelo ECO).
  https://rua.ua.es/bitstream/10045/17808/1/jhse_Vol_VI_N_II_218-232.pdf
- **González-Ravé JM, Hermosilla F, González-Mohíno F, Casado A, Pyne DB** (2021).
  *Training Intensity Distribution, Training Volume, and Periodization Models in Elite
  Swimmers: A Systematic Review.* Int J Sports Physiol Perform 16(7):913–926.
  https://doi.org/10.1123/ijspp.2020-0906 · https://pubmed.ncbi.nlm.nih.gov/33952709/
- Plataforma *All In Your Mind* (AIYM): https://www.allinyourmind.es — y libro *Manual
  para Entrenar Deportes de Resistencia* (Cejuela). **Fuentes NO públicas** para fichas de
  sesión y tabla exacta de valores ECO.

**Nota.** Donde el dato provenga del libro/AIYM y no de un paper revisado, se indica
explícitamente como tal en el texto. Ningún número de este documento se ha inventado: o
está medido en un estudio citado, o está marcado como secundario/inferido/convención.
