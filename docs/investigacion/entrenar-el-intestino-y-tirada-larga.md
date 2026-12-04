# Entrenar el intestino y la tirada larga: lo que mueve el plan (4-dic-2026)

> **Brief corto** que amplía [`preparar-carrera-evidencia.md`](preparar-carrera-evidencia.md) §1.8
> («Entrenar el estómago») y R1–R2, R7–R8. Lo usa `lib/preparacion-carrera/reglas.ts`
> (pc-reglas-1.5). **Un concepto, un sitio:** la evidencia general de hidratos en carrera sigue
> allí; aquí, solo lo que responde a tres preguntas del dueño (4-dic):
>
> 1. ¿Cuánto se puede subir sobre lo ya tolerado y cuánto tiempo hace falta para subir un escalón?
> 2. ¿La tirada larga corta es señal de un objetivo demasiado ambicioso o de «el muro»?
> 3. ¿El objetivo (terminar, mejorar, competir) justifica cambiar algo más que el calentamiento?
>
> Búsqueda: PubMed (gut training; gut-challenge; feeding challenge; longest training run marathon;
> hitting the wall), revisiones 2023–2026, y Crossref para lo que PubMed no indexa. Cada cifra con
> DOI o PMID. **Los parámetros que salen de aquí son del entrenador y van como PROPUESTA.**

## 1. ¿Cuánto se puede subir sobre lo ya tolerado?

- **Ningún estudio mide cuánto se puede subir el día de la carrera sin haberlo practicado.**
  Los ensayos no prueban escalones: llevan a todos de golpe a ~90 g/h en una «prueba de
  intestino» (2 h de carrera tomando 30 g cada 20 min) y miden cuánto bajan las molestias
  después de practicar (Costa 2017; Miall 2018; Martinez 2025).
- **Lo que sí está medido:** en carreras reales, los hidratos por hora van con más náusea y
  flatulencia, y también con mejor marca en Ironman; las molestias serias se concentran en
  quien ya las tenía antes (Pfeiffer 2012: de 6 a 136 g/h; maratón 35 ± 26 g/h con un 4 % de
  molestias serias; Ironman 62–71 g/h con un 31 %).
- **Por debajo de 30 g/h también rinde:** 15 g/h de glucosa ya mejoraron la contrarreloj un
  7,4 % frente a placebo, 30 g/h un 8,3 % y 60 g/h un 10,7 % (Smith 2010). La curva sigue
  subiendo hasta ~78 g/h (Smith 2013). El ACSM pide 30–60 g/h de 1 a 2,5 h (Thomas 2016).
- **Las guías piden subir poco a poco y practicado, sin cifra:** Jeukendrup 2017 («it is
  important to practice a race nutritional strategy in training») y la ISSN en ultras
  (Tiller 2019: «progressive gut-training»). Ninguna da el tamaño del escalón.
- **La práctica de entrenadores** (fuentes divulgativas, sin ensayo): +10 g/h por semana en la
  sesión larga, una o dos veces por semana, hasta la cifra objetivo.

**Veredicto.** Certeza **ausente** para el escalón del día de la carrera. Se propone **15 g/h**
(`R1.escalon_sobre_lo_tolerado_gh`): medio tramo del formulario, el mismo salto que ya hacía la
decisión del dueño del 29-nov (`banda_larga_por_entreno`: «hasta 30» → 30–45). El techo nunca
baja de **30 g/h** (`R1.techo_minimo_sin_practica_gh`, el extremo bajo del ACSM y lo que se toma
sin problema en maratón popular), y la banda puede bajar a **15 g/h** por abajo (Smith 2010).

## 2. ¿Cuánto tiempo hace falta para subir un escalón?

- **2 semanas de práctica diaria** (1 h al 60 % del VO₂máx tomando 90 g/h) bajaron las molestias
  totales, altas y bajas y la malabsorción (H₂ espirado 13 → 6 ppm) y la distancia del test subió
  de 11,7 a 12,3 km (n = 18; Miall 2018). Mismo grupo: molestias −60 % y distancia +5,2 %
  (n = 25; Costa 2017).
- **7 días** de práctica (1 h con 29 g de hidratos cada 20 min, ~87 g/h) ya bajaron la gravedad
  de las molestias un 38 % (n = 44; Martinez 2025). El grupo con grasa también bajó (27 %):
  parte del efecto es acostumbrarse a comer corriendo.
- **28 días** con hidratos en cada entreno subieron la glucosa oxidada de 54,6 a 63,6 g en 100 min
  (n = 16; Cox 2010).
- La revisión sistemática (8 estudios, 4–28 días) resume: −47 % de molestias con 2 semanas de
  práctica repetida, y malabsorción −45 a −54 % (Martinez 2023).
- **El vaciado del estómago** se adapta en 3 días de dieta alta en un azúcar; los transportadores
  del intestino, en días a 2 semanas (en animales; Jeukendrup 2017).

**Veredicto.** Certeza **baja–moderada** para «1–2 semanas de práctica reducen las molestias»
(los ensayos son de práctica DIARIA; un popular hace 1–2 sesiones largas por semana). Se propone
**+10 g/h por semana** (`R2.subida_por_semana_gh`, la práctica de entrenadores) y nunca menos de
los **14 días** de `R2.dias_min_intestino`. La práctica acaba **una semana antes** («nada nuevo la
última semana», `R2.dias_sin_estrenar` = 7; IOC, Maughan 2018; DGE, König 2020).

### 2.1 Cómo entra en el plan (pc-reglas-1.5)

- **Techo del día** = `max(lo tolerado + 15, 30)`, recortado a 90. Lo tolerado es el extremo alto
  de su respuesta (0 · 30 · 60 · 90). Sin respuesta, la banda de siempre.
- **La banda NO depende de los días que faltan.** Así no cambia al rehacerse a D-7 (sería un
  cambio material y obligaría a revisar). Lo que depende de los días es la **línea** del plan:
  «Has entrenado hasta 30 g/h: el día de la carrera, como mucho 45 g/h. Si quieres llegar a
  60 g/h, entrénalo 2 semanas en tus sesiones largas». Sin tiempo: «Para subir más ya no da
  tiempo antes de la carrera».
- **Semanas** = `max(⌈(banda entera − techo) / 10⌉, 2)`; da tiempo si `faltan − 7 ≥ semanas × 7`.

| Respuesta | Prueba media (75–150 min): antes → ahora | Prueba larga (> 150 min): antes → ahora |
|---|---|---|
| Sin respuesta | 30–60 → 30–60 | 30–60 → 30–60 |
| Nunca | 30–60 → **15–30** (+ entrenarlo 3 semanas para 60) | 30–45 → **15–30** (+ 2 semanas para 45) |
| Hasta 30 g/h | 30–60 → **30–45** (+ 2 semanas para 60) | 30–45 → 30–45 |
| 30–60 g/h | 30–60 → 30–60 | 45–60 → 45–60 |
| Más de 60 g/h | 30–60 → 30–60 | 60–90 → 60–90 |

## 3. La tirada larga contra el tiempo previsto

- **Maratón (n = 441):** una tirada más larga de **menos de 25 km** (~59 % de la distancia) fue
  con **+13,4 min** en meta (IC 95 % 5,3–21,6) frente a 30–35 km; más de 35 km no mejoró nada.
  En el frenazo (5–10 km frente a 35–40 km) no hubo asociación (Fokkema 2020).
- **Media (n = 556):** una tirada de **más de 21 km** fue con −3,9 min en meta y **menos
  frenazo** (−1,9 %); más de 32 km/semana, igual (Fokkema 2020).
- **«El muro» (autoinforme, maratón popular):** el 43 % dice haberlo tenido; van con él ser
  hombre, esperarlo, haberlo tenido antes y **una tirada más larga más corta** (Buman 2008). El
  riesgo sube con tiradas de 20 millas (32 km) o menos y tiene su pico en la milla 21 (Buman 2009).
- **Datos masivos:** el 28 % de los hombres y el 17 % de las mujeres «chocan con el muro»
  (Smyth 2021, > 4 millones de registros); no miran el entrenamiento.
- **Meta-regresión (85 estudios):** la distancia de la tirada más larga, el volumen semanal y
  las tiradas de ≥ 32 km van con maratones más rápidos (Doherty 2020). Es nivel, no un umbral.
- **En corredores igualados en 10 km**, quien hace tiradas de ≥ 90 min pierde menos economía en
  1,5 h de carrera (+3,1 % frente a +6,0 %; Zanini 2026): la tirada larga da «durabilidad».

**Veredicto.** Certeza **baja** (observacional; en km, no en minutos; nada en triatlón). Apoya
un **aviso**: una sesión más larga por debajo de ~60 % del tiempo previsto va con peor marca y
con más «muro». **No apoya** mover el plan de ritmo: ningún estudio prueba que salir más lento
lo arregle en estas personas, y la doctrina del dueño (1-dic) es UN plan en su objetivo. Por eso
la línea solo **sugiere** la mitad lenta de su rango; el plan no se mueve.

- **Umbral** (`R8.tirada_larga_min_pct` = **60 %**, propuesta, extrapolado del km al minuto): la
  sesión larga en minutos se compara con el TOPE de su tramo (lo más generoso: «1–2 h» cuenta
  como 120 min). Una tirada se corre más lenta que la carrera, así que el mismo % en minutos es
  más indulgente que en km: el aviso solo salta cuando se queda **claramente** corta.
- Solo en carrera a pie con ritmo (su objetivo o su marca). Ejemplos con el 60 %: maratón en 4 h
  avisa con «1–2 h» (120 < 144); media en 2 h avisa con «menos de 1 h» (60 < 72); un 10 km no
  avisa nunca.

### 3.1 ¿Aporta algo el volumen semanal (`volumen_semanal_h`)?

**No, de forma defendible.** El volumen va con la marca (Fokkema 2020; Doherty 2020), pero esa
información ya la trae la marca reciente o el objetivo; no hay estudio que lo use para decir
que un objetivo es demasiado ambicioso; y el formulario lo pide en **horas** en tramos anchos
(«3–6 h»), mientras los estudios lo miden en km. Se deja como está (sin cifra; la carga lo
podría usar con `R3.nivel_exigir_volumen`, apagado por el dueño el 3-dic).

## 4. El objetivo (terminar, mejorar, competir)

| Qué | ¿Lo justifica la evidencia? | Decisión |
|---|---|---|
| La banda de ritmo | **No.** La meta ya es su objetivo (o su marca) ± 1 min; «el muro» lo tienen el 17–28 % de los populares, sea cual sea su meta (Smyth 2021). Ningún estudio pide otra banda según el «para qué corre» | Sin cambio. **Propuesta para Borja:** con «terminar» y «primera vez», sugerir la mitad lenta como con la tirada corta (doctrina, no evidencia) |
| La cafeína | **No.** Mejora el rendimiento en entrenados y no entrenados por igual (ISSN, Guest 2021); el riesgo es individual, no del objetivo. Ya va solo si la quiere y la probó | Sin cambio |
| La carga de hidratos | **No.** Depende de la duración (> 90 min; Thomas 2016), no de la meta | Sin cambio |
| Los hidratos en carrera | **No.** La dosis–respuesta (Smith 2013) vale para todos; lo que limita es lo tolerado (§1) | Sin cambio (lo cubre §2.1) |

## 5. Parámetros (todos del entrenador, `reglas.ts`)

| Parámetro | Valor | Grado | Marca |
|---|---|---|---|
| `R1.escalon_sobre_lo_tolerado_gh` | 15 g/h | ausente | propuesta (0–30) |
| `R1.techo_minimo_sin_practica_gh` | 30 g/h | baja | propuesta (15–60) |
| `R2.tolerado_por_entreno_gh` | 0 · 30 · 60 · 90 | ausente | propuesta (era la constante `TOLERA`) |
| `R2.subida_por_semana_gh` | 10 g/h | muy baja | propuesta (5–30) |
| `R2.dias_sin_estrenar` | 7 días | alta | (0–14) |
| `R8.tirada_larga_min_pct` | 60 % | baja | propuesta, extrapolado (30–100) |

## 11. Referencias

1. Costa RJS, Miall A, Khoo A, et al. (2017). Gut-training: the impact of two weeks repetitive
   gut-challenge during exercise on gastrointestinal status, glucose availability, fuel kinetics,
   and running performance. *Appl Physiol Nutr Metab* 42(5):547–557. PMID 28177715.
   DOI 10.1139/apnm-2016-0453
2. Miall A, Khoo A, Rauch C, et al. (2018). Two weeks of repetitive gut-challenge reduce
   exercise-associated gastrointestinal symptoms and malabsorption. *Scand J Med Sci Sports*
   28(2):630–640. PMID 28508559. DOI 10.1111/sms.12912
3. Martinez IG, Biesiekierski JR, Rauch CE, Costa RJS (2025). Repetitive Feeding-Challenge With
   Different Nutritional Densities on Markers of Gastrointestinal Function, Substrate Oxidation,
   and Endurance Exercise Performance. *Int J Sport Nutr Exerc Metab* 35(3):173–191.
   PMID 39914376. DOI 10.1123/ijsnem.2024-0145
4. Martinez IG, et al. (2023). The Effect of Gut-Training and Feeding-Challenge on Markers of
   Gastrointestinal Status in Response to Endurance Exercise: A Systematic Literature Review.
   *Sports Med* 53(6):1175–1200. PMID 37061651. DOI 10.1007/s40279-023-01841-0
5. Cox GR, Clark SA, Cox AJ, et al. (2010). Daily training with high carbohydrate availability
   increases exogenous carbohydrate oxidation during endurance cycling. *J Appl Physiol*
   109(1):126–134. PMID 20466803. DOI 10.1152/japplphysiol.00950.2009
6. Jeukendrup AE (2017). Training the Gut for Athletes. *Sports Med* 47(Suppl 1):101–110.
   PMID 28332114. DOI 10.1007/s40279-017-0690-6
7. Tiller NB, Roberts JD, Beasley L, et al. (2019). International Society of Sports Nutrition
   Position Stand: nutritional considerations for single-stage ultra-marathon training and
   racing. *J Int Soc Sports Nutr* 16(1):50. PMID 31699159. DOI 10.1186/s12970-019-0312-9
8. Pfeiffer B, Stellingwerff T, Hodgson AB, et al. (2012). Nutritional intake and
   gastrointestinal problems during competitive endurance events. *Med Sci Sports Exerc*
   44(2):344–351. PMID 21775906. DOI 10.1249/MSS.0b013e31822dc809
9. Smith JW, Zachwieja JJ, Péronnet F, et al. (2010). Fuel selection and cycling endurance
   performance with ingestion of [13C]glucose: evidence for a carbohydrate dose response.
   *J Appl Physiol* 108(6):1520–1529. PMID 20299609. DOI 10.1152/japplphysiol.91394.2008
10. Smith JW, Pascoe DD, Passe DH, et al. (2013). Curvilinear dose-response relationship of
    carbohydrate (0–120 g·h⁻¹) and performance. *Med Sci Sports Exerc* 45(2):336–341.
    PMID 22968309. DOI 10.1249/MSS.0b013e31827205d1
11. Thomas DT, Erdman KA, Burke LM (2016). American College of Sports Medicine Joint Position
    Statement. Nutrition and Athletic Performance. *Med Sci Sports Exerc* 48(3):543–568.
    PMID 26891166. DOI 10.1249/MSS.0000000000000852
12. Fokkema T, van Damme AADN, Fornerod MWJ, et al. (2020). Training for a (half-)marathon:
    Training volume and longest endurance run related to performance and running injuries.
    *Scand J Med Sci Sports* 30(9):1692–1704. PMID 32421886. DOI 10.1111/sms.13725
13. Buman MP, Brewer BW, Cornelius AE, Van Raalte JL, Petitpas AJ (2008). Hitting the wall in
    the marathon: Phenomenological characteristics and associations with expectancy, gender, and
    running history. *Psychol Sport Exerc* 9(2):177–190. DOI 10.1016/j.psychsport.2007.03.003
14. Buman MP, Brewer BW, Cornelius AE (2009). A discrete-time hazard model of hitting the wall
    in recreational marathon runners. *Psychol Sport Exerc* 10(6):662–666.
    DOI 10.1016/j.psychsport.2009.04.004
15. Smyth B (2021). How recreational marathon runners hit the wall: A large-scale data analysis
    of late-race pacing collapse in the marathon. *PLoS One* 16(5):e0251513. PMID 34010308.
    DOI 10.1371/journal.pone.0251513
16. Doherty C, Keogh A, Davenport J, et al. (2020). An evaluation of the training determinants
    of marathon performance: A meta-analysis with meta-regression. *J Sci Med Sport*
    23(2):182–188. PMID 31704026. DOI 10.1016/j.jsams.2019.09.013
17. Zanini M, Folland JP, Blagrove RC, et al. (2026). Regular Long Runs and Higher Training
    Volumes Are Associated with Better Running Economy Durability in Performance Matched
    Well-Trained Male Runners. *Med Sci Sports Exerc* 58(1):162–173. PMID 40878015.
    DOI 10.1249/MSS.0000000000003840
18. Guest NS, VanDusseldorp TA, Nelson MT, et al. (2021). International society of sports
    nutrition position stand: caffeine and exercise performance. *J Int Soc Sports Nutr*
    18(1):1. PMID 33388079. DOI 10.1186/s12970-020-00383-4
19. Wilson PB (2026). A Narrative Review of the High-Carbohydrate Fueling Revolution
    (≥ 100 g/h) in the Professional Peloton. *Sports Med* 56(2):295–313. PMID 41343040.
    DOI 10.1007/s40279-025-02372-6 (para lo que NO se propone: más de 90 g/h no tiene ventaja
    clara frente a 60–90 g/h)

Divulgativas (sin revisión por pares; solo para «la práctica de entrenadores» de §1 y §2):
TrainingPeaks, «How to train your gut for high carbohydrate intake»
(https://www.trainingpeaks.com/blog/how-to-train-your-gut-for-high-carbohydrate-intake/);
Precision Fuel & Hydration, «How to train your gut»
(https://www.precisionhydration.com/performance-advice/nutrition/how-to-train-your-gut/).
