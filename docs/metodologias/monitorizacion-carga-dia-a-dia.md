# Monitorización de carga y forma día a día (TSB, rampa, ACWR, subjetivo) — brief de evidencia (base de Obj5)

**Ámbito:** brief de evidencia — NO es una metodología de periodización (eso lo cubren
`cejuela.md`, `polarized_80_20.md`, `friel.md`, etc.) ni doctrina de contenido de sesión (eso lo
cubre `estructura-sesion-validez.md`). Es la base científica para **Obj5** (panel de estado del
atleta día a día: TSB/forma, rampa, ACWR, frescura de umbrales) — qué mostrar, con qué certeza, y
qué debería disparar un aviso del copiloto. Población objetivo: **triatleta/deportista de
resistencia**, contexto de entrenamiento recreativo-avanzado con un coach humano en el bucle (no
deporte de equipo profesional, que es donde vive el 90% de la literatura de ACWR).

> **Naturaleza de este documento.** El código del proyecto YA calcula estos números
> (`lib/strava/metrics.ts` + `metrics-sql.ts` — PMC diario multi-disciplina, calculado al vuelo; `lib/periodization/coach-metrics.ts` —
> PMC semanal proyectado, `classifyTsb`, `computeRampSeries`, `computeAcwrSeries`;
> `lib/planning/ctl-objetivo.ts` — `rampCapPerWeek`). Este brief audita esos números contra la
> literatura real: qué está bien fundado, qué es convención de industria, y qué está activamente
> cuestionado. Cada afirmación distingue **dato medido** `[evidencia]` de **convención de
> practitioner** `[heuristica]` de **inferencia propia** `[inferencia]`, siguiendo la convención ya
> establecida en `estructura-sesion-validez.md` / `lib/ai/swim/expert-review-rubric.ts`. Construye
> sobre `docs/specs/motor-distancia-ironman/evidencia.md` (Bloque 4.2 rampa, Bloque 6.1 ACWR) sin
> repetirlo — lo profundiza y, en el caso de ACWR, lo actualiza con la crítica metodológica fuerte
> que ese documento mencionaba solo de pasada.
>
> **Proceso de búsqueda (2026-07-18).** El harness `deep-research` no estaba disponible como
> herramienta ejecutable en este entorno (solo devolvió instrucciones a una tool inexistente) —
> la investigación se hizo con búsqueda + **fetch directo verificado** (PubMed/PMC/editor
> original) en 5 líneas: (1) modelo Banister/PMC, (2) rampa de carga, (3) ACWR y su crítica, (4)
> monitorización subjetiva, (5) evidencia específica en resistencia/triatlón para cada una de las
> anteriores. Cada cita marca su nivel de verificación; ninguna fuente fue inventada.

---

## 0. Resumen ejecutivo (para quien tenga 2 minutos)

| Pregunta | Certeza | Conclusión en una frase |
|---|---|---|
| ¿El concepto fitness-fatiga (CTL/ATL/TSB) tiene base real? | **Moderada** (el concepto) / **Baja** (la implementación concreta de industria) | Sí como marco conceptual (Banister 1975; Morton/Fitz-Clarke/Banister 1990), pero la versión TrainingPeaks/Coggan que usa el proyecto **elimina deliberadamente** los factores de ganancia del modelo original — es un indicador relativo de "frescura", no un predictor validado de rendimiento. |
| ¿Los rangos exactos de TSB (qué número = "fresco") están validados? | **Muy baja** | NO. Ninguna fuente peer-reviewed fija un número. Las fuentes de practitioner ni siquiera coinciden entre sí (TrainingPeaks: -10/+10; otros: +5 a +25 en día de carrera; el código del proyecto: -20/-5/10). La dirección cualitativa (muy negativo = fatiga) sí es razonable. |
| ¿La "regla del 10%" de progresión semanal tiene base? | **Baja — explícitamente NO soportada** | El único RCT que la testó (Buist 2008, n=532) no encontró diferencia con progresiones del doble. Nielsen 2014 (n=874) encontró un HR de 1.59 para saltos >30%/2 semanas que **no alcanzó significancia** (p=.07). La señal real está en otro sitio (ver siguiente fila). |
| ¿Dónde está el riesgo real de un salto de carga? | **Alta (dirección)** | En el **pico de UNA sesión** frente al historial reciente, no en la rampa semanal suave. Frandsen et al. 2025 (n=5.205, BJSM) lo confirma con HR significativos y, en el MISMO estudio, el ACWR semanal mostró el efecto **contrario** (protector) — evidencia directa de que "avisar por semana" puede ser la métrica equivocada. |
| ¿Sigue siendo defendible mostrar ACWR? | **Baja — con caveats fuertes, tendencia a la baja** | El "sweet spot" 0.8-1.3 (Gabbett 2016) tiene una crítica metodológica seria y creciente (acoplamiento matemático real, ausencia de marco causal, Impellizzeri et al. 2020/2021) que NO es fringe — es la corriente dominante en la literatura reciente. Defendible solo como guardarraíl blando con aviso, nunca como bloqueo ni como "predictor validado". Casi no hay evidencia específica de resistencia/triatlón (2 estudios encontrados, de docenas). |
| ¿La monitorización subjetiva barata (sRPE, wellness) funciona? | **Moderada-Alta** (sRPE y "lo subjetivo aporta señal real") / **Baja** (qué ítem específico y qué umbral) | Sí: Saw et al. 2016 (revisión sistemática, 56 estudios) muestra que lo subjetivo es MÁS sensible que lo objetivo para reflejar carga aguda/crónica. Pero qué ítem concreto (sueño vs. DOMS vs. estrés) y con qué corte de alarma NO está resuelto, y hay un hueco específico de estudios longitudinales día-a-día en deportes de resistencia. |

---

## 1. Modelo Banister/PMC (CTL/ATL/TSB, "fitness-fatigue model")

### 1.1 Origen — qué es ciencia real

El modelo nace de Banister, Calvert, Savage & Bach (1975, *Australian Journal of Sports Medicine*
7(3):57-61) — el "systems model of training", desarrollado originalmente con nadadores
universitarios. **Nota de verificación**: este paper de 1975 es anterior a la indexación
sistemática con DOI/PubMed; se confirma su existencia de forma consistente en múltiples fuentes
secundarias de calidad (revisiones posteriores, blogs técnicos especializados), pero no pude
acceder ni verificar el texto original directamente — trátese con un grado de verificación menor
que el resto de citas de este brief.

La versión **más citada y con mejor trazabilidad** es el refinamiento no-lineal: **Morton RH,
Fitz-Clarke JR, Banister EW (1990). "Modeling human performance in running." *Journal of Applied
Physiology* 69(3):1171-1177**, DOI: 10.1152/jappl.1990.69.3.1171 `[evidencia]`. Aquí el
rendimiento se modela como la diferencia entre dos respuestas antagonistas a un mismo impulso de
entrenamiento — "fitness" (decae lento) y "fatiga" (decae rápido) — con 5 parámetros ajustables:
nivel de rendimiento inicial, 2 constantes de tiempo, y 2 factores de ganancia (`ka`, `kf`).

**Esto es el núcleo real de evidencia**: el concepto de dos efectos antagonistas con diferente
cinética de decaimiento tiene soporte real en estudios controlados pequeños (natación, carrera).
**Esto NO es lo que el proyecto implementa tal cual** — ver 1.2.

### 1.2 La implementación de industria (TrainingPeaks/Coggan) vs. el modelo original

El código del proyecto (`lib/strava/metrics.ts`, `lib/periodization/coach-metrics.ts`) usa
exactamente la fórmula de industria: CTL (τ=42d) y ATL (τ=7d) como EWMA de TSS/ECO, TSB = CTL - ATL.
Esto es **la simplificación de Coggan/Allen** (popularizada en *Training and Racing with a Power
Meter* y en TrainingPeaks), no el modelo académico de Banister/Morton directamente.

La propia fuente de industria lo reconoce con precisión inusual (TrainingPeaks, "The Science of
the TrainingPeaks Performance Manager" — fuente de industria, no peer-reviewed, pero resume con
fidelidad la crítica académica real de Taha & Thomas 2003 y trabajo posterior):

- Coggan **eliminó deliberadamente los factores de ganancia** (`ka`, `kf`) del modelo original
  para simplificarlo a una herramienta práctica. Consecuencia explícita: CTL/ATL/TSB son
  **"indicadores relativos"** de cuán adaptado/fresco está un atleta a su carga reciente — **no**
  un predictor de rendimiento absoluto, aunque se use coloquialmente como si lo fuera.
- El modelo académico completo (con `ka`/`kf` ajustados) requiere **20-200 mediciones directas de
  rendimiento por individuo** para ser estadísticamente estable — es decir, está pensado para
  **calibrarse por atleta**, no para usar constantes de tiempo poblacionales fijas (42/7 días)
  como hace toda la industria (y el proyecto). `[heuristica confirmada por la propia fuente de
  industria]`.
- Los factores de ganancia muestran **alta variabilidad no explicada** entre estudios — no hay un
  valor "correcto" universal.

**Crítica académica independiente (peer-reviewed) que confirma lo mismo**: Taha T, Thomas SG
(2003). "Systems modelling of the relationship between training and performance." *Sports
Medicine* 33(14):1061-1073. DOI: 10.2165/00007256-200333140-00003. PMID: 14599233 `[evidencia,
verificado vía PubMed]`. Conclusión textual relevante: estos modelos son **"descripciones
empíricas"** que no incorporan el conocimiento fisiológico de especificidad del entrenamiento, y
las pruebas de los modelos contra datos publicados muestran **discrepancias entre lo predicho y lo
medido**, tanto en el curso temporal de adaptaciones fisiológicas como en la respuesta de
rendimiento al entrenamiento.

**Variabilidad individual de las constantes de tiempo**: Busso T (2003). "Variable dose-response
relationship between exercise training and performance." *Med Sci Sports Exerc* 35(7):1188-1195
`[evidencia, verificado vía URL de editor ACSM/Ovid, no fetch de texto completo]`. Este trabajo
propone un modelo no-lineal donde la fatiga se vuelve más persistente con cargas sostenidas, y
muestra que la constante de tiempo de fatiga puede variar **~33%** solo cambiando la frecuencia de
entrenamiento de 3 a 5 días/semana en el mismo grupo de sujetos. Esto **refuerza** que usar
τ=42/7 fijos para todo el mundo (como hace el código) es una simplificación de ingeniería
razonable, no un valor fisiológico universal.

### 1.3 Rangos de TSB — la divergencia entre fuentes ES el hallazgo

Busqué específicamente un estudio peer-reviewed que ligue un valor concreto de TSB a un resultado
de competición real (no un blog). **No lo encontré** `[evidencia — ausencia tras búsqueda
dirigida]`. Lo que sí encontré es que **las fuentes de practitioner no coinciden entre sí**, lo
cual es en sí mismo una señal de que no hay un número validado:

| Fuente | Rango citado para "fresco"/día de carrera | Tipo de fuente |
|---|---|---|
| TrainingPeaks (artículo oficial) | TSB < -10 "no muy fresco" · -10 a +10 "neutro" · > +10 "fresco" | Industria |
| Roadman Cycling / Hunter Allen (blogs especializados) | +5 a +15, o +15 a +25 según la fuente | Industria/coach |
| Código actual del proyecto (`classifyTsb`) | ≤ -20 fatiga · < -5 carga · < 10 neutro · ≥ 10 forma | Ingeniería propia, ya documentado como `[heuristica]` en el código |

Tres esquemas de corte **distintos entre sí**, ninguno derivado de un estudio prospectivo. El
código YA documenta esto correctamente como heurística de practitioner sin RCT — este brief lo
**confirma de forma independiente**: no hay ningún estudio que yo haya encontrado que valide un
corte numérico concreto de TSB contra resultado de carrera real. Certeza **muy baja** para el
número exacto; certeza **moderada** para la dirección cualitativa (TSB muy negativo antes de un
esfuerzo clave = peor preparado que uno cercano a neutro/positivo), que sí se deriva razonablemente
del concepto fitness-fatiga en sí.

### 1.4 Validez multideporte/triatlón — hueco confirmado

El modelo (original y su versión de industria) se desarrolló y testeó en contextos **mono-
disciplina** (natación, carrera, ciclismo con potenciómetro). El proyecto suma CTL/ATL de 3
disciplinas para obtener una serie "global" (`computePmcByDiscipline`, serie `global`). **No
encontré ningún estudio que valide esta suma inter-disciplina** como proxy fiel de carga
fisiológica total — es una extensión de ingeniería razonable (mismo principio que ya fundamenta el
modelo ECO de Cejuela, ver `cejuela.md` §"Cuantificación de carga"), pero no está validada como tal
en la literatura. `[evidencia — ausencia tras búsqueda dirigida; extensión razonada pero no
medida]`.

### 1.5 Veredicto para el código actual

- **Mantener** CTL/ATL/TSB como está (es la convención de industria estándar, coherente con lo que
  cualquier coach de TrainingPeaks/Intervals.icu reconoce) — pero el copiloto y la UI **no deben
  presentarlo como "predicción de rendimiento"**, sino como "indicador relativo de frescura/carga
  acumulada", que es literalmente lo que la fuente de industria misma reconoce que es.
- **Los umbrales exactos de `classifyTsb` (-20/-5/10) no tienen más ni menos validez que
  cualquier otro esquema de industria** — no hay razón científica para preferirlos sobre los de
  TrainingPeaks (-10/+10) o viceversa. Si se muestran, debe quedar claro en la UI que son
  convención, no ciencia (ej. tooltip: *"umbral de práctica habitual, no validado por estudio"*).
- **No perseguir una "calibración por atleta" de τ=42/7** como proyecto de corto plazo: la propia
  literatura dice que se necesitan 20-200 mediciones directas de rendimiento por atleta para
  hacerlo bien — no es viable con los datos disponibles hoy. Los valores poblacionales fijos son
  la elección correcta dado lo que hay.

---

## 2. Rampa de carga (ΔCTL semanal, % de progresión)

### 2.1 La "regla del 10%" — no soportada por la mejor evidencia

- **Buist I, Bredeweg SW, et al. (2008)**. RCT, n=532 corredores noveles (estudio GRONORUN). Un
  programa graduado de 13 semanas basado en la regla del 10% (~10.5%/semana) se comparó contra un
  programa estándar de 8 semanas (~23.7%/semana). **No hubo diferencia** en incidencia de lesiones
  entre ambos grupos. *Am J Sports Med* 36(1):33-39. DOI: 10.1177/0363546507307505. PMID: 17940147
  `[evidencia, ya verificado en `docs/specs/motor-distancia-ironman/evidencia.md`, reutilizado sin
  re-verificar]`.
- **Nielsen RØ, Parner ET, Nohr EA, Sørensen H, Lind M, Rasmussen S (2014)**. "Excessive
  progression in weekly running distance and risk of running-related injuries: an association
  which varies according to type of injury." *J Orthop Sports Phys Ther* 44(10):739-747. DOI:
  10.2519/jospt.2014.5164. PMID: 25155475 `[evidencia, verificado vía PubMed directamente — esto
  **resuelve** la nota de `evidencia.md` que pedía "verificar cita primaria exacta antes de citar
  número concreto"]`. Cohorte prospectiva, n=874 corredores noveles, 202 lesionados. El hazard
  ratio para progresión >30% en 2 semanas vs. <10% fue **HR=1.59 (IC95% 0.96-2.66, p=.07)** — **NO
  alcanzó significancia estadística** (el intervalo de confianza cruza 1). El propio código del
  proyecto (`ctl-objetivo.ts`) ya cita este DOI correctamente para el cap de +30%/2 semanas de
  carrera, pero **debe saberse que el hallazgo que lo respalda no es estadísticamente
  significativo** — es sugerente, no confirmado. Es razonable seguir usándolo como cap conservador
  de ingeniería, pero no debe presentarse como "la ciencia dice que >30% es peligroso".

**Conclusión honesta**: la "regla del 10%" tal cual (un número mágico de progresión semanal segura)
**no tiene** el respaldo que la cultura popular de running le atribuye. Esto coincide exactamente
con lo que `evidencia.md` Bloque 4.2 ya había concluido para volumen — este brief lo confirma
también para el marco ΔCTL.

### 2.2 Dónde SÍ está la señal: el pico de UNA sesión, no la rampa semanal suave

Este es el hallazgo más accionable de todo el brief, y es reciente (2025):

**Frandsen JSB, Hulme A, Parner ET, et al. (2025). "How much running is too much? Identifying
high-risk running sessions in a 5200-person cohort study." *Br J Sports Med* 59(17):1203-1210. DOI:
10.1136/bjsports-2024-109380. PMID: 40623829** `[evidencia, verificado vía fetch directo de
PMC]`. Cohorte prospectiva, **n=5.205 corredores** de 87 países, 18 meses, 588.071 sesiones vía
Garmin. Comparó 3 formas de definir "exceso de carga":

| Definición de "exceso" | Resultado sobre riesgo de lesión |
|---|---|
| **Pico de UNA sesión** vs. la carrera más larga de los 30 días previos: >10-30% | HR = 1.64 (IC95% 1.31-2.05, p<.01) — significativo |
| Ídem, >30-100% | HR = 1.52 (IC95% 1.16-2.00, p<.01) — significativo |
| Ídem, >100% | HR = 2.28 (IC95% 1.50-3.48, p<.01) — significativo |
| **ACWR semanal** (1 semana vs. media de 3 previas), pico grande | HR = 0.75 (IC95% 0.59-0.96) — **PROTECTOR**, dirección opuesta |
| **Ratio semana-a-semana** | Sin asociación significativa |

De 5.205 corredores, 1.820 (35%) se lesionaron, 1.311 (72% de esas) por sobreuso. **El patrón es
claro y el estudio es del mismo grupo/misma cohorte para las 3 métricas** — es decir, en los
mismos datos, el pico de sesión individual predice lesión con dosis-respuesta razonable
(certeza **alta** para la dirección), mientras que el ACWR semanal en esa cohorte **no solo no
predijo lesión, sino que apuntó al revés**. Esto es evidencia directa (no solo teórica) de que
**avisar por sesión individual puede ser una señal mejor que avisar por semana** para el caso de
uso de este proyecto.

**Caveat de inestabilidad operacional**: Cloosterman KLA, de Vos RJ, van Oeveren B, et al. (2024).
"Comparison of Weekly Training Load and Acute:Chronic Workload Ratio Methods to Estimate Change in
Training Load in Running." *J Athl Train* 59(10):1028-1034. DOI: 10.4085/1062-6050-0430.23. PMID:
38291782 `[evidencia, verificado vía PubMed]`. n=430 corredores recreativos, 22.839 sesiones.
Comparando 4 métodos de medir "cambio de carga" (carga semanal simple, ACWR acoplado, ACWR EWMA,
ACWR desacoplado), encontraron **43% de desacuerdo** entre el método de carga semanal y los
métodos ACWR sobre qué sesiones cuentan como "pico". `[evidencia]` **Implicación directa**: ni
siquiera la definición operacional de "spike" es estable — el copiloto debe elegir UNA definición
explícita y documentada (recomendado: pico de sesión vs. historial reciente, por 2.2) y no
presentar varias métricas de "carga alta" como si midieran lo mismo.

### 2.3 Los caps del código (`rampCapPerWeek`) frente a la evidencia

El código usa: 30% de CTL actual con techo absoluto 8 CTL/semana (5 para impacto de carrera),
citando Nielsen 2014 (+30%/2 semanas de distancia) y heurística de practitioner Coggan/Allen para
el absoluto. Con la evidencia reunida aquí:

- El **30%** relativo tiene un ANCLAJE real (Nielsen 2014), aunque ese hallazgo específico no fue
  significativo (§2.1) — es una elección conservadora razonable, no una ley.
- El **techo absoluto (8, 5 para running)** es heurística pura de practitioner — no encontré ningún
  estudio que fije un número de CTL/semana (CTL ni siquiera es una unidad que exista fuera de la
  industria del entrenamiento, así que no puede haber un "RCT de CTL"). Esto ya lo dice
  correctamente el código (`[heuristica]`); este brief no encuentra nada que lo mejore ni lo
  refute — sigue siendo la mejor opción disponible dado que no hay alternativa con más evidencia.
- **La pieza que el código HOY no captura y que la evidencia de 2.2 respalda con más fuerza que el
  cap semanal**: un guardarraíl al nivel de **sesión individual** (¿esta sesión es un salto grande
  vs. el historial reciente de esa disciplina?), no solo al nivel de ΔCTL semanal. Es la
  recomendación más concreta y mejor fundada de esta sección — ver tabla de recomendaciones §8.

---

## 3. ACWR (ratio agudo:crónico) — el estado real del debate

### 3.1 Origen y "sweet spot"

**Hulin BT, Gabbett TJ, et al. (2016)**. "The acute:chronic workload ratio predicts injury: high
chronic workload may decrease injury risk." *Br J Sports Med* 50(4):231-236. DOI:
10.1136/bjsports-2015-094817. PMID: 26511006 `[evidencia, ya verificado en evidencia.md, reutilizado]`.

**Gabbett TJ (2016)**. "The training—injury prevention paradox: should athletes be training
smarter and harder?" *Br J Sports Med* 50(5):273-280. DOI: 10.1136/bjsports-2015-095788
`[evidencia, verificado vía fetch directo del PDF]`. Populariza el "sweet spot" **0.8-1.3** (carga
aguda = última semana ÷ carga crónica = media de las 4 semanas previas) como zona de menor riesgo,
frente a valores fuera de ese rango. La idea central — la "paradoja" — es que una carga crónica
alta, construida gradualmente, puede hacer al atleta MÁS resistente a picos agudos, no menos.

Una variante posterior (Murray NB, Gabbett TJ, Townshend AD, Blanch P, ~2016-2017, *Br J Sports
Med*, PMID: 28003238 `[evidencia, citado vía agregador, no fetch directo de texto completo]`)
mostró que calcular el ACWR con **EWMA** (media móvil exponencial, más peso a lo reciente) es más
sensible que la media móvil simple ("rolling average") para detectar la asociación con lesión.

**Nota de implementación**: el código del proyecto (`computeAcwrSeries`) usa **media simple** de
hasta 4 semanas previas — la variante "rolling average" clásica, no la EWMA más sensible. Esto es
coherente con el Gabbett 2016 original, pero diverge de la variante que la literatura posterior
(y los 2 estudios específicos de resistencia de §3.3) tienden a preferir. No es un error — es una
elección de simplicidad razonable dado que la foto es semanal, no diaria — pero conviene saberlo.

### 3.2 Las críticas metodológicas fuertes — no son fringe, son la corriente actual

Esto es lo que `evidencia.md` Bloque 6.1 menciona solo de pasada ("críticas posteriores en BJSM");
aquí se profundiza porque es central para decidir cómo mostrar el ACWR en Obj5:

- **Lolli L, Batterham AM, Hawkins R, et al. (2019)**. "Mathematical coupling causes spurious
  correlation within the conventional acute-to-chronic workload ratio calculations." *Br J Sports
  Med* 53(15):921-922. DOI: 10.1136/bjsports-2017-098110. PMID: 29101104 `[evidencia, verificado
  vía PubMed]`. Argumento estadístico, no opinión: la carga aguda es **matemáticamente parte** del
  cálculo de la carga crónica (la semana "aguda" está incluida en las 4 semanas que promedia la
  "crónica"). Esto produce una correlación espuria estructural (~r=0.5) **independientemente de si
  existe o no una relación fisiológica real** entre ambas. Es un artefacto del propio cálculo, no
  un hallazgo biológico.
- **Impellizzeri FM, Tenan MS, Kempton T, Novak A, Coutts AJ (2020)**. "Acute:Chronic Workload
  Ratio: Conceptual Issues and Fundamental Pitfalls." *Int J Sports Physiol Perform* 15(6):907-913.
  DOI: 10.1123/ijspp.2019-0864 `[evidencia, verificado vía consistencia entre 3 fuentes
  secundarias — ResearchGate, Semantic Scholar, agregador OUCI; el fetch directo del editor
  (Human Kinetics) devolvió error de acceso, así que la verificación es de segundo grado]`.
  Argumento central: no existe un marco conceptual ni un modelo de referencia causal para el ACWR;
  las propiedades estadísticas del ratio lo hacen impreciso; **ningún estudio ha intentado siquiera
  estimar el efecto causal correctamente** — manipular el ACWR en la práctica para cambiar tasas de
  lesión sigue siendo "conjetura y una sobre-interpretación de los datos disponibles" (cita
  textual reportada).
- **Impellizzeri FM, Woodcock S, Coutts AJ, Fanchini M, McCall A, Vigotsky AD (2021)**. "What role
  do chronic workloads play in the acute to chronic workload ratio? Time to dismiss ACWR and its
  underlying theory." *Sports Medicine* 51(3):581-592. DOI: 10.1007/s40279-020-01378-6
  `[evidencia, verificado vía consistencia entre fuentes secundarias, no fetch directo]`.
  Sustituyeron la carga crónica REAL por valores aleatorios/inventados y obtuvieron un poder
  "predictivo" similar — sugiriendo que buena parte de la señal atribuida al componente crónico
  del ACWR podría ser artefacto, no información real.
- **Maupin D, Schram B, Canetti E, Orr R (2020)**. "The Relationship Between Acute:Chronic
  Workload Ratios and Injury Risk in Sports: A Systematic Review." *Open Access J Sports Med*. DOI:
  10.2147/OAJSM.S231405. PMID: 32158285 `[evidencia, verificado vía fetch directo de PMC]`.
  Revisión de 27 estudios: confirma la tendencia 0.8-1.3 = menor riesgo, PERO señala explícitamente:
  alta heterogeneidad metodológica entre estudios, mayoría diseño de cohorte (no RCT, limita
  inferencia causal), sesgo de publicación no evaluado, y **solo 1 de los 27 estudios era de
  deporte de resistencia** (el resto: rugby, cricket, fútbol, fútbol australiano — deporte de
  equipo con demanda de contacto/cambios de dirección, un perfil de lesión distinto al de
  resistencia).

**Verdicto de esta sección**: la crítica no es una voz aislada — es una línea de trabajo
consistente y de autores con credibilidad establecida en el campo (Impellizzeri es editor asociado
de revistas del área), publicada en las mismas revistas (BJSM, IJSPP, Sports Med) que originalmente
popularizaron el ACWR. La literatura reciente (2019-2024) tiende hacia **más escepticismo, no
menos**.

### 3.3 Evidencia específica de resistencia/triatlón — rara, y la única que hay es débil-moderada

De docenas de estudios de ACWR revisados, encontré **2** en población de resistencia (ninguno en
triatlón puro, pero uno SÍ incluye triatletas):

- **Johnston R, Cahalan R, Bonnett L, Maguire M, Nevill A, Glasgow P, O'Sullivan K, Comyns T
  (2019)**. "Training load and baseline characteristics associated with new injury/pain within an
  endurance sporting population: a prospective study." *Int J Sports Physiol Perform* 14(5):590-597.
  DOI: 10.1123/ijspp.2018-0644 `[evidencia, verificado vía PubMed]`. **n=95**, población mixta de
  **carrera, triatlón, natación, ciclismo y remo** (la única fuente de este brief que incluye
  triatletas directamente), seguimiento 52 semanas. ACWR (EWMA, retraso 7 días) en banda 0.8-1.3:
  **HR=1.21 (IC95% 1.01-1.44, p=.04)** — significativo, pero con el límite inferior del IC muy
  pegado a 1 (señal débil). El propio estudio recomienda "evitar picos altos en carga aguda
  manteniendo carga crónica moderada-alta" — coherente con la paradoja de Gabbett, pero con tamaño
  de efecto modesto.
- **Nakaoka GB, Barboza SD, Verhagen E, et al. (2021)**. "The Association Between the
  Acute:Chronic Workload Ratio and Running-Related Injuries in Dutch Runners: A Prospective Cohort
  Study." *Sports Medicine* 51(11):2437-2447. DOI: 10.1007/s40279-021-01483-0 `[evidencia,
  verificado vía consistencia entre fuentes secundarias — el fetch directo del editor dio error de
  autenticación, así que la verificación es de segundo grado]`. n≈435 corredores. Usa una ventana
  aguda de **2 semanas** (no 1, a diferencia de Gabbett) contra crónica de 4-12 semanas, con 3
  variantes de cálculo (acoplado/desacoplado/EWMA). ACWR<0.70 → ~10% probabilidad de lesión
  (IC 7.5-12.4%); ACWR>1.38 → riesgo elevado.

**Certeza para esta subsección: Baja-Moderada.** La dirección (evitar picos agudos grandes
relativos a la base crónica) es razonable y estos 2 estudios apuntan en la misma línea que la
literatura de equipo, pero son n pequeños/moderados, ninguno es RCT, y las definiciones de ventana
difieren entre sí (1 semana vs. 2 semanas de "agudo") — no hay un número único "válido para
resistencia" que se pueda citar con confianza.

### 3.4 Veredicto: ¿sigue siendo defendible mostrar el ACWR?

**Sí, pero solo como guardarraíl blando con aviso explícito de sus límites — no como predictor
validado, y con menos confianza de la que su popularidad sugiere.** Esto coincide con lo que
`evidencia.md` Bloque 6.1 ya concluía ("útil como guardarraíl operativo, NUNCA como verdad
fisiológica") — este brief lo refuerza con el detalle de POR QUÉ (acoplamiento matemático real,
falta de marco causal, evidencia de resistencia escasa) y confirma que la tendencia de la
literatura 2019-2024 es hacia más cautela, no menos. La opción de simplemente eliminarlo tiene
respaldo real en la literatura (Impellizzeri et al. 2021 literalmente propone "dismiss ACWR"); la
opción de mantenerlo con caveats fuertes también es defendible dado que el propio Maupin 2020
(revisión sistemática) sigue viendo una tendencia (no una prueba causal) hacia 0.8-1.3.

### 3.5 Veredicto para el código actual

- `computeAcwrSeries` (media simple, no EWMA) es una simplificación razonable pero diverge de la
  variante que la evidencia más reciente en resistencia usa (EWMA) — no es necesario cambiarlo
  para esta entrega, pero si se invierte esfuerzo en mejorar el ACWR, EWMA tiene más respaldo que
  media simple.
- El semáforo verde/ámbar/gris ya existente es razonable como UI, pero el texto que lo acompañe
  debe evitar palabras como "riesgo de lesión" sin matizar — mejor: *"fuera de la banda de
  referencia habitual (0.8-1.3); esto es un patrón correlacional, no una predicción de lesión"*.
- **No convertir nunca el ACWR en un bloqueo duro** (P0/P1 de validación) — la propia literatura
  que lo originó ya lo trata como guardarraíl blando, y la crítica posterior refuerza que
  bloquear decisiones de entrenamiento en un número con esta base sería sobre-actuar sobre
  evidencia débil.

---

## 4. Monitorización subjetiva barata (día a día)

### 4.1 Session-RPE — el pilar mejor validado de todo el brief

**Foster C, Florhaug JA, Franklin J, Gottschall L, Hrovatin LA, Parker S, Doleshal P, Dodge C
(2001)**. "A new approach to monitoring exercise training." *J Strength Cond Res* 15(1):109-115.
PMID: 11708692 `[evidencia, verificado vía PubMed directamente]`. Diseño en 2 partes (ciclismo
estable/intervalos y baloncesto), comparando el método session-RPE (RPE × duración) contra un
método objetivo basado en frecuencia cardiaca. La relación entre ambos métodos fue **"altamente
consistente"** en ciclismo y **"consistente"** en baloncesto, con las regresiones de ambas partes
del estudio **prácticamente superpuestas** pese a usar grupos y modalidades distintas —
señal de que el método generaliza bien entre modalidades. Certeza **alta** para "sRPE es un proxy
válido y barato de carga interna".

### 4.2 Lo subjetivo supera a lo objetivo para reflejar la respuesta al entrenamiento

**Saw AE, Main LC, Gastin PB (2016)**. "Monitoring the athlete training response: subjective
self-reported measures trump commonly used objective measures: a systematic review." *Br J Sports
Med* 50(5):281-291. DOI: 10.1136/bjsports-2015-094758. PMID: 26423706 `[evidencia, verificado vía
PubMed directamente]`. Revisión sistemática de **56 estudios**. Hallazgo central: las medidas
subjetivas y objetivas de bienestar del atleta **generalmente NO correlacionan entre sí** (miden
cosas distintas, no son intercambiables) — pero las subjetivas muestran **mayor sensibilidad y
consistencia** que las objetivas para reflejar cambios de carga aguda y crónica. El bienestar
subjetivo empeora con incrementos agudos de carga y con estrés crónico de entrenamiento, y mejora
tras reducir la carga. Certeza **moderada-alta** (es una revisión sistemática publicada en BJSM,
ampliamente citada) para "lo subjetivo aporta señal real y barata, complementaria a lo objetivo,
no redundante con ello".

### 4.3 Cuestionarios de wellness — útiles como comunicación, no como instrumento predictivo fino

- **Hooper SL, Mackinnon LT (1995)**. "Monitoring overtraining in athletes." *Sports Medicine*
  20(5):321-327 `[evidencia, verificado vía múltiples fuentes secundarias consistentes]`. n=14
  nadadores elite, temporada de 6 meses. Estableció la tradición del cuestionario diario de
  bienestar (sueño, fatiga, estrés, DOMS en escala corta). Concluye que las valoraciones
  auto-reportadas de bienestar pueden ser un medio eficiente de monitorizar sobreentrenamiento y
  recuperación.
- **Duignan C, Doherty C, Caulfield B, Blake C (2020)**. "Single-item self-report measures of
  team-sport athlete wellbeing and their relationship with training load: A systematic review." *J
  Athl Train* 55(9):944-953. DOI: 10.4085/1062-6050-0528.19 `[evidencia, verificado vía fetch
  directo de PMC]`. 21 estudios, ~500 atletas, **deporte de equipo** (no resistencia). Los ítems
  más estudiados: dolor muscular (n=20), fatiga (n=20), sueño (n=19), estrés (n=14), ánimo (n=6).
  Hallazgo importante y matizador: las asociaciones entre estos ítems y la carga de entrenamiento
  van de **nulas a muy grandes según el estudio** — ningún ítem individual mostró una asociación
  consistentemente fuerte. Los autores concluyen que estas medidas funcionan mejor como
  **herramienta de comunicación** (abrir conversación coach-atleta) que como **instrumento
  predictivo/de decisión clínica**. `[evidencia, certeza moderada, contexto deporte de equipo — no
  resistencia]`.

### 4.4 Hueco específico de resistencia — el caso de uso exacto de Obj5 está poco estudiado

**Torres G, Maia F, Nakamura FY, Neiva HP, Sousa A (2025)**. "Rating of perceived exertion in
continuous sports: a scoping review with evidence gap map." *Frontiers in Sports and Active
Living* 7:1553998. DOI: 10.3389/fspor.2025.1553998 `[evidencia, verificado vía fetch directo de
Frontiers]`. Revisión de mapeo específica de RPE en **deportes continuos** (ciclismo, natación,
carrera — el perfil exacto de un triatleta). Confirma que el RPE está bien estudiado en estas 3
disciplinas, pero identifica huecos críticos y directamente relevantes para Obj5:

- **Los estudios longitudinales de RPE día-a-día son escasos** — la mayoría son diseños agudos
  (<1 semana) con muestras pequeñas (≤20 participantes). Es decir: la evidencia de que sRPE
  "funciona bien" es sobre todo de estudios cortos, no de seguimiento continuo de temporada
  completa, que es exactamente el caso de uso de un panel de estado día a día.
- Mujeres (~7% de los estudios) y masters (~1%) están muy infra-representados.

**Implicación honesta para Obj5**: el respaldo de "sRPE funciona" es real (§4.1, §4.2), pero el
respaldo específico de "un dashboard longitudinal de sRPE día a día en un triatleta durante una
temporada completa detecta algo accionable" es **más débil e inferido por extensión**, no medido
directamente. Certeza **baja** para esa extensión específica, aunque razonable.

### 4.5 Conexión con la doctrina ya existente del proyecto (Cejuela / ECS)

`cejuela.md` ya documenta el **ECS ("Equivalente de Carga Subjetiva")** — contrastar el RPE
percibido del atleta contra el ECO calculado objetivamente, donde la divergencia entre ambos es
señal de fatiga, mala recuperación o error de prescripción. Esto es **conceptualmente idéntico** a
lo que Saw et al. (2016) valida de forma genérica: lo subjetivo y lo objetivo no son redundantes,
y la divergencia entre ambos es información real, no ruido. El proyecto ya tiene la doctrina
correcta anclada; lo que falta (y esto sí es una aportación nueva de este brief) es que **el
propio ECS/divergencia subjetivo-objetivo tiene ahora respaldo de evidencia genérica real
(aunque no específica de ECO)** para ser un candidato de aviso — ver §5 y §8.

---

## 5. Qué debería avisar el copiloto — síntesis accionable

### 5.1 Spike de carga

**Recomendación con mejor respaldo de todo el brief**: avisar sobre **picos de SESIÓN individual**
frente al historial reciente de esa disciplina (p. ej. sesión de carrera >30% más larga/dura que
la más exigente de los últimos 30 días), no (solo) sobre el ACWR semanal. Respaldo: Frandsen et al.
2025, n=5.205, HR significativos y crecientes con la magnitud del pico (§2.2) — y en ese MISMO
estudio, el ACWR semanal fue protector/nulo, lo que es evidencia directa (no solo teórica) de que
la resolución semanal puede estar mirando la señal equivocada. Certeza **alta (dirección)** /
**baja (umbral exacto: no hay un corte único, usar el propio historial del atleta como referencia
móvil, no un % universal)**.

### 5.2 TSB muy negativo antes de sesión clave o competición

Aviso razonable **direccionalmente** (fitness-fatigue model, §1), pero **sin pretender que el
número exacto está validado** (§1.3). Recomendación: avisar de forma relativa al propio histórico
del atleta (¿este TSB es inusualmente bajo PARA ESTE atleta comparado con su rango habitual de las
últimas N semanas?) en vez de un corte absoluto universal (-20, -10, etc.), dado que ningún corte
absoluto tiene validación cruzada entre fuentes (§1.3). Certeza **moderada** (dirección) / **muy
baja** (número absoluto).

### 5.3 Incumplimiento repetido del plan

**No encontré ningún estudio que mida directamente si "avisar sobre incumplimiento repetido"
previene algo concreto** (no-progreso, lesión) `[evidencia — ausencia tras búsqueda dirigida]`. Es
una inferencia razonable por lógica de dosis-respuesta (no se puede obtener el efecto de un
entrenamiento no ejecutado) `[inferencia]`, coherente con el principio de especificidad que sí
está bien establecido en otros contextos (`evidencia.md` Bloque 2), pero como aviso específico es
**heurística de producto, no hallazgo científico**. Razonable mantenerlo, pero no presentarlo como
basado en evidencia de monitorización — es lógica de coherencia plan-realidad, ya cubierta
conceptualmete por `lib/methodologies/compliance.ts` (cumplimiento real/plan, ya separado del
ACWR según P0.4 de `revision-mockup.md`).

### 5.4 Frescura de umbrales fisiológicos

La decisión ya tomada en el proyecto (`parametros-y-variables.md`, D-G: avisar a los **45 días**,
justificado como "FTP y CSS cambian significativamente en 4-6 semanas con carga alta o bloque de
competición") **no tiene un estudio peer-reviewed que mida directamente la tasa de deriva de FTP/CSS
con el tiempo** — busqué específicamente y no lo encontré `[evidencia — ausencia tras búsqueda
dirigida]`. Lo que sí encontré es que la convención de coaching (no peer-reviewed, fuentes de
entrenadores/plataformas especializadas en potencia) recomienda re-testear FTP cada **6-8 semanas**
en fases de carga activa — el número del proyecto (45 días ≈ 6.4 semanas) es coherente con esa
convención, ni más ni menos fundado que ella. Certeza **baja** (convención razonable, sin estudio
que mida la deriva real).

---

## 6. Consenso vs. controversia

**Consenso razonablemente sólido:**
- El concepto fitness-fatiga (dos respuestas antagonistas con distinta cinética) tiene base real,
  aunque la implementación de industria simplifica el modelo original eliminando sus factores de
  ganancia (Morton/Fitz-Clarke/Banister 1990; Taha & Thomas 2003).
- El session-RPE es un proxy válido y barato de carga interna (Foster 2001), y lo subjetivo en
  general aporta señal real, no redundante con lo objetivo (Saw 2016).
- El riesgo de lesión por progresión de carga se concentra más en **picos de sesión individual**
  que en la rampa semanal suave (Frandsen 2025, coherente con el giro que ya señalaba Nielsen 2014
  aunque sin significancia en ese estudio concreto).
- La "regla del 10%" como número mágico universal no tiene el respaldo que su popularidad sugiere
  (Buist 2008 RCT, Nielsen 2014 no significativo).

**Controversia activa (no zanjada, y con tendencia reciente clara):**
- **El ACWR como herramienta de predicción de lesión está bajo ataque metodológico serio y
  creciente** (Lolli 2019, Impellizzeri 2020/2021) — no es una nota al pie, es la corriente
  dominante de la literatura metodológica más reciente en las mismas revistas que lo originaron.
  Sigue teniendo defensores (Gabbett, revisiones como Maupin 2020 que ven una tendencia), pero
  presentarlo sin esta controversia sería deshonesto.
- **Qué ítem subjetivo específico y qué umbral disparan una alerta útil** no está resuelto — Saw
  2016 valida "lo subjetivo funciona" en general, pero Duignan 2020 muestra que ítem por ítem los
  resultados son inconsistentes.
- **Los rangos numéricos exactos de TSB** varían según la fuente de industria consultada — no hay
  ganador claro, y ninguno está validado por un estudio prospectivo real.

---

## 7. Huecos y cautelas

- **Casi toda la evidencia de ACWR es de deporte de equipo (rugby, cricket, fútbol), no de
  resistencia.** Solo 2 estudios encontrados en población de resistencia (Johnston 2019 — que sí
  incluye triatletas — y Nakaoka 2021, solo corredores), ninguno con triatlón como población
  aislada. Transferencia desde deporte de equipo (perfil de lesión por contacto/cambios de
  dirección) a resistencia (perfil de sobreuso) es cuestionable.
- **Ningún estudio liga un valor exacto de TSB a un resultado de competición real** en cualquier
  deporte — toda la convención de rangos es de industria (TrainingPeaks, blogs de coaches), no de
  literatura peer-reviewed.
- **La validez de sumar CTL/ATL entre 3 disciplinas** (el enfoque "global" del proyecto) no está
  validada como tal en ningún estudio — es extensión de ingeniería razonable, no dato medido.
- **Ningún estudio mide la tasa real de deriva de FTP/CSS en el tiempo** — el umbral de 45 días de
  frescura es convención de coaching, no medición.
- **Verificación desigual entre citas de este brief**: Foster 2001, Saw 2016, Lolli 2019, Gabbett
  2016, Maupin 2020, Nielsen 2014, Cloosterman 2024, Frandsen 2025, Taha & Thomas 2003, Johnston
  2019, Duignan 2020, Bourdon 2017 y Torres 2025 se verificaron con **fetch directo** de
  PubMed/PMC/editor original. Banister 1975 (pre-DOI), Morton/Fitz-Clarke/Banister 1990, Busso
  2003, Hooper & Mackinnon 1995, Impellizzeri 2020/2021 y Nakaoka 2021 se verificaron por
  **consistencia entre varias fuentes secundarias de calidad** (PubMed listings, Semantic Scholar,
  ResearchGate, páginas de editor), sin poder acceder al texto completo/abstract original
  directamente (paywall o bloqueo de acceso) — tratar estas últimas con un grado menos de certeza
  de cita, aunque la consistencia entre múltiples fuentes independientes da razonable confianza en
  autores/año/título/DOI.
- **El consensus statement de Bourdon et al. 2017** se confirmó como cita real (PubMed, DOI
  correcto) pero no pude extraer su texto de recomendaciones específicas más allá del abstract de
  alto nivel — se cita como referencia estándar del campo, no como fuente de un número o
  recomendación concreta en este brief.

**Qué búsquedas adicionales subirían la confianza:**
- Texto completo de Impellizzeri et al. (2020, 2021) y del consensus statement de Bourdon et al.
  (2017) — ambos paywalled en este intento.
- Un estudio prospectivo que ligue TSB numérico a resultado de competición real en triatlón/IM
  específicamente — no existe hoy, sería la pieza que más cambiaría la certeza de §1.3.
- Estudios de deriva longitudinal de FTP/CSS con el tiempo en triatletas — no encontrados.
- Estudios de ACWR o rampa de carga con triatlón como población aislada (no mezclada con otros
  deportes de resistencia) — no encontrados.
- Un estudio que teste directamente si un aviso de "incumplimiento repetido" cambia algún resultado
  (adherencia futura, progreso, lesión) — no encontrado, y probablemente no existe como tal.

---

## 8. RECOMENDACIONES PARA OBJ5

| Métrica | ¿Mostrar? | Cómo mostrarlo | Umbral de aviso propuesto | Cita / certeza |
|---|---|---|---|---|
| **TSB / forma proyectada** | Sí | Como "indicador relativo de frescura", nunca como "predicción de rendimiento". Evitar un único corte universal; contextualizar contra el histórico propio del atleta. | Dirección cualitativa (muy negativo antes de un hito clave = aviso suave); NO fijar el número exacto como validado | Morton/Fitz-Clarke/Banister 1990 (concepto); TrainingPeaks (convención de rangos, industria); certeza **moderada** (dirección) / **muy baja** (número exacto) |
| **Ramp rate (ΔCTL semanal)** | Sí, pero como secundario | Mantener el cap actual (30%/8 CTL, 5 running) sin presentarlo como validado por RCT | Cap actual razonable como guardarraíl de ingeniería | Nielsen 2014 (no significativo, p=.07); heurística Coggan/Allen; certeza **baja** |
| **Pico de sesión individual vs. historial reciente** (NUEVO, no está en el código hoy) | **Sí — añadir** | Comparar cada sesión nueva contra la más exigente (duración/distancia) de los últimos 30 días de esa disciplina | >30% de exceso ya es zona de aviso (dosis-respuesta creciente); no bloquear, avisar | Frandsen et al. 2025 (n=5.205, HR 1.52-2.28, significativos); certeza **alta (dirección)** / **baja (corte exacto)** |
| **ACWR semanal** | Sí, pero degradado a guardarraíl blando explícito | Semáforo con texto que aclare "patrón correlacional, no predicción de lesión"; nunca bloqueante | 0.8-1.3 verde, fuera ámbar — mantener, pero rebajar el peso relativo frente al pico de sesión (fila anterior) | Gabbett 2016; Maupin 2020 (revisión); PERO Lolli 2019 + Impellizzeri 2020/2021 (crítica fuerte); Johnston 2019 es el único dato con triatletas (HR=1.21, p=.04, señal débil); certeza **baja, con tendencia a la baja** |
| **sRPE diario/por sesión** | Sí — candidato fuerte para añadir si no existe ya | Captura barata (1 número tras cada sesión); usar para contrastar contra ECO/TSS planeado (ECS ya doctrinado en `cejuela.md`) | Divergencia sostenida sRPE-alto vs. carga objetiva-baja (o viceversa) durante varias sesiones seguidas | Foster 2001 (validez); Saw 2016 (subjetivo > objetivo para sensibilidad); certeza **moderada-alta** |
| **Wellness / bienestar (sueño, DOMS, estrés, ánimo)** | Sí, como señal complementaria, no aislada | Cuestionario corto tipo Hooper-Mackinnon; usar como disparador de conversación coach-atleta, no como score automático de bloqueo | Sin corte numérico único defendible; usar tendencia (caída sostenida) no valor puntual | Hooper & Mackinnon 1995; Duignan 2020 (inconsistente ítem a ítem); certeza **baja-moderada** |
| **Incumplimiento repetido del plan** | Sí | Mostrar cumplimiento real/plan (ya separado del ACWR, P0.4) | Sin evidencia de un umbral específico; heurística de producto razonable | Sin cita directa — `[inferencia]`; certeza **no aplica (no es un hallazgo científico)** |
| **Frescura de umbrales (FTP/CSS/LTHR)** | Sí | Aviso vinculado a donde se muestra el valor, no solo en perfil (ya decidido en D-G) | 45 días (convención ~6-8 semanas de coaching) — mantener, no hay evidencia mejor | Sin estudio de deriva encontrado; certeza **baja (convención)** |

---

## 9. Referencias

**Modelo Banister/PMC:**
- Banister EW, Calvert TW, Savage MV, Bach TM (1975). A systems model of training for athletic
  performance. *Australian Journal of Sports Medicine* 7(3):57-61. *(Verificación parcial —
  pre-DOI, confirmado solo vía fuentes secundarias consistentes.)*
- Morton RH, Fitz-Clarke JR, Banister EW (1990). Modeling human performance in running. *Journal
  of Applied Physiology* 69(3):1171-1177. DOI: 10.1152/jappl.1990.69.3.1171.
- Taha T, Thomas SG (2003). Systems modelling of the relationship between training and
  performance. *Sports Medicine* 33(14):1061-1073. DOI: 10.2165/00007256-200333140-00003. PMID:
  14599233.
- Busso T (2003). Variable dose-response relationship between exercise training and performance.
  *Medicine & Science in Sports & Exercise* 35(7):1188-1195. DOI:
  10.1249/01.MSS.0000074465.13621.37. *(Verificado vía URL de editor, no fetch de texto completo.)*
- TrainingPeaks. "The Science of the TrainingPeaks Performance Manager."
  https://www.trainingpeaks.com/learn/articles/the-science-of-the-performance-manager/ — **fuente
  de industria, no peer-reviewed**, citada solo para caracterizar la convención comercial y su
  propia auto-crítica.

**Rampa de carga:**
- Buist I, Bredeweg SW, et al. (2008). No effect of a graded training program on the number of
  running-related injuries in novice runners: a randomized controlled trial. *American Journal of
  Sports Medicine* 36(1):33-39. DOI: 10.1177/0363546507307505. PMID: 17985980.
- Nielsen RØ, Parner ET, Nohr EA, Sørensen H, Lind M, Rasmussen S (2014). Excessive progression in
  weekly running distance and risk of running-related injuries: an association which varies
  according to type of injury. *Journal of Orthopaedic & Sports Physical Therapy* 44(10):739-747.
  DOI: 10.2519/jospt.2014.5164. PMID: 25155475.
- Frandsen JSB, Hulme A, Parner ET, et al. (2025). How much running is too much? Identifying
  high-risk running sessions in a 5200-person cohort study. *British Journal of Sports Medicine*
  59(17):e109380. DOI: 10.1136/bjsports-2024-109380. PMID: 40623829.
- Cloosterman KLA, de Vos RJ, van Oeveren B, et al. (2024). Comparison of Weekly Training Load and
  Acute:Chronic Workload Ratio Methods to Estimate Change in Training Load in Running. *Journal of
  Athletic Training* 59(10):1028-1034. DOI: 10.4085/1062-6050-0430.23. PMID: 38291782.

**ACWR — origen y crítica:**
- Hulin BT, Gabbett TJ, et al. (2016). The acute:chronic workload ratio predicts injury: high
  chronic workload may decrease injury risk. *British Journal of Sports Medicine* 50(4):231-236.
  DOI: 10.1136/bjsports-2015-094817. PMID: 26511006.
- Gabbett TJ (2016). The training—injury prevention paradox: should athletes be training smarter
  and harder? *British Journal of Sports Medicine* 50(5):273-280. DOI: 10.1136/bjsports-2015-095788.
- Murray NB, Gabbett TJ, Townshend AD, Blanch P (2016/2017). Calculating acute:chronic workload
  ratios using exponentially weighted moving averages provides a more sensitive indicator of
  injury likelihood than rolling averages. *British Journal of Sports Medicine*. PMID: 28003238.
  *(Citado vía agregador, no fetch directo de texto completo.)*
- Lolli L, Batterham AM, Hawkins R, Kelly DM, Strudwick AJ, Thorpe R, Gregson W, Atkinson G (2019).
  Mathematical coupling causes spurious correlation within the conventional acute-to-chronic
  workload ratio calculations. *British Journal of Sports Medicine* 53(15):921-922. DOI:
  10.1136/bjsports-2017-098110. PMID: 29101104.
- Impellizzeri FM, Tenan MS, Kempton T, Novak A, Coutts AJ (2020). Acute:Chronic Workload Ratio:
  Conceptual Issues and Fundamental Pitfalls. *International Journal of Sports Physiology and
  Performance* 15(6):907-913. DOI: 10.1123/ijspp.2019-0864. *(Verificado vía consistencia entre
  fuentes secundarias.)*
- Impellizzeri FM, Woodcock S, Coutts AJ, Fanchini M, McCall A, Vigotsky AD (2021). What role do
  chronic workloads play in the acute to chronic workload ratio? Time to dismiss ACWR and its
  underlying theory. *Sports Medicine* 51(3):581-592. DOI: 10.1007/s40279-020-01378-6.
  *(Verificado vía consistencia entre fuentes secundarias.)*
- Maupin D, Schram B, Canetti E, Orr R (2020). The Relationship Between Acute:Chronic Workload
  Ratios and Injury Risk in Sports: A Systematic Review. *Open Access Journal of Sports Medicine*
  11:51-75. DOI: 10.2147/OAJSM.S231405. PMID: 32158285.

**ACWR — específico de resistencia:**
- Johnston R, Cahalan R, Bonnett L, Maguire M, Nevill A, Glasgow P, O'Sullivan K, Comyns T (2019).
  Training load and baseline characteristics associated with new injury/pain within an endurance
  sporting population: a prospective study. *International Journal of Sports Physiology and
  Performance* 14(5):590-597. DOI: 10.1123/ijspp.2018-0644.
- Nakaoka GB, Barboza SD, Verhagen E, et al. (2021). The Association Between the Acute:Chronic
  Workload Ratio and Running-Related Injuries in Dutch Runners: A Prospective Cohort Study.
  *Sports Medicine* 51(11):2437-2447. DOI: 10.1007/s40279-021-01483-0. *(Verificado vía
  consistencia entre fuentes secundarias.)*

**Monitorización subjetiva:**
- Foster C, Florhaug JA, Franklin J, Gottschall L, Hrovatin LA, Parker S, Doleshal P, Dodge C
  (2001). A new approach to monitoring exercise training. *Journal of Strength and Conditioning
  Research* 15(1):109-115. PMID: 11708692.
- Saw AE, Main LC, Gastin PB (2016). Monitoring the athlete training response: subjective
  self-reported measures trump commonly used objective measures: a systematic review. *British
  Journal of Sports Medicine* 50(5):281-291. DOI: 10.1136/bjsports-2015-094758. PMID: 26423706.
- Hooper SL, Mackinnon LT (1995). Monitoring overtraining in athletes. *Sports Medicine*
  20(5):321-327. *(Verificado vía consistencia entre fuentes secundarias.)*
- Duignan C, Doherty C, Caulfield B, Blake C (2020). Single-item self-report measures of
  team-sport athlete wellbeing and their relationship with training load: A systematic review.
  *Journal of Athletic Training* 55(9):944-953. DOI: 10.4085/1062-6050-0528.19.
- Torres G, Maia F, Nakamura FY, Neiva HP, Sousa A (2025). Rating of perceived exertion in
  continuous sports: a scoping review with evidence gap map. *Frontiers in Sports and Active
  Living* 7:1553998. DOI: 10.3389/fspor.2025.1553998.
- Bourdon PC, Cardinale M, Murray A, Gastin P, Kellmann M, Varley MC, Gabbett TJ, Coutts AJ,
  Burgess DJ, Gregson W, Cable NT (2017). Monitoring Athlete Training Loads: Consensus Statement.
  *International Journal of Sports Physiology and Performance* 12(Suppl 2):S2161-S2170. DOI:
  10.1123/IJSPP.2017-0208. PMID: 28463642. *(Citación confirmada; recomendaciones específicas no
  extraídas — full text con acceso restringido.)*

**Ya citadas en `docs/specs/motor-distancia-ironman/evidencia.md` (reutilizadas aquí, no
re-verificadas de nuevo):** Buist et al. 2008 (arriba, re-listado por relevancia directa).

> **Nota de proceso.** Este brief lo produjo el agente `investigador-cientifico` (2026-07-18) vía
> búsqueda + fetch directo verificado (PubMed/PMC/editor original) en 5 líneas: (1) modelo
> Banister/PMC y sus límites, (2) rampa de carga y la regla del 10%, (3) ACWR — origen, crítica
> metodológica y evidencia específica de resistencia, (4) monitorización subjetiva barata, (5)
> síntesis de avisos accionables. El harness `deep-research` no estuvo disponible como herramienta
> ejecutable en este entorno de sesión. Cada cita marca su grado de verificación (fetch directo vs.
> consistencia entre fuentes secundarias vs. no verificable); ninguna fuente fue inventada. Este
> brief construye explícitamente sobre `docs/specs/motor-distancia-ironman/evidencia.md` (Bloques
> 4.2 y 6.1) y lo profundiza/actualiza, en particular la crítica de ACWR que ese documento
> mencionaba solo de pasada, y resuelve la verificación de cita primaria de Nielsen 2014 que ese
> documento dejaba pendiente.
