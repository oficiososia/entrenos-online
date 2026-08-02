# Medir la DUREZA de un peldaño: qué dice el mundo (literatura + productos)

> Encargado tras el comentario del entrenador: _"estamos siendo muy analíticos en vez de ver
> un entrenamiento de forma global"_. Punto de partida: `dureza = densidad × continuidad`
> reproduce su orden con ρ Spearman medio **0,64** (50% de escaleras ≥0,80, sólo 11/163 sin
> inversiones) y **60 de 255 escaleras ni siquiera son medibles** (`dureza-validacion.md`).
> **Convención**: `EV` = lo que dice la fuente · `LEC` = interpretación mía.

---

## 1. Cuantificar la dificultad de UNA sesión más allá del TSS

### 1.1 El propio ecosistema admite que TSS/IF no capturan la estructura

`EV` TrainingPeaks, en su blog: un VO2max de 5×4' al 120% FTP da un TSS bajo pese a ser durísimo, porque el TSS depende del FTP y el rendimiento en HIIT no; el TSS pierde "relatividad" entre baja y alta intensidad ([TrainingPeaks](https://www.trainingpeaks.com/blog/understanding-the-limitations-of-tss-and-if-during-hiit-training/)). CTS: "un TSS de 140 puede ser 2 h de resistencia o series con 30' en umbral; mirando sólo el TSS son equivalentes, y desafían sistemas fisiológicos distintos" ([CTS](https://trainright.com/training-stress-score-what-is-tss-for-cycling/)). Impellizzeri et al., *Internal and External Training Load: 15 Years On* (IJSPP 2019): carga externa (lo prescrito) e interna (la respuesta psicofisiológica) son constructos distintos y la adaptación la determina su interacción ([IJSPP](https://journals.humankinetics.com/view/journals/ijspp/14/2/article-p270.xml)).

`LEC` La dureza que ordena el entrenador es **carga interna prevista**, no externa. Ninguna métrica de carga externa (TSS, km, kJ) puede, por construcción, ordenarla.

### 1.2 Lo único que ya es sensible a la estructura

`EV` **Normalized Power / Variability Index** (Coggan): media móvil 30 s → 4ª potencia → media → raíz cuarta; la 4ª potencia pondera lo duro desproporcionadamente y el VI (NP/media) mide cuán fraccionado fue el esfuerzo ([TrainerRoad](https://www.trainerroad.com/blog/normalized-power-what-it-is-and-how-to-use-it/)). **W′ balance** (Skiba 2012/2015): la capacidad por encima de la potencia crítica se vacía **linealmente** al trabajar y se reconstituye **exponencialmente** con constante τ — el formalismo que explica con física por qué `8×3' r=30"` machaca y `8×3' r=2'` no ([IJSPP 2021](https://journals.humankinetics.com/view/journals/ijspp/16/11/article-p1561.xml)). **Xert Difficulty Score**: media móvil exponencialmente ponderada del *XSS Rate*, explícitamente **independiente de la duración**; el XSS mide trabajo cerca de la MPA (potencia máxima disponible), que **cae con la fatiga**, así que el mismo vatio genera más strain al final que al principio, y el pico de DS de la sesión es su *Difficulty Rating* ([Difficulty](https://www.baronbiosys.com/glossary/xert-difficulty-scoring/) · [XSS](https://www.baronbiosys.com/glossary/xert-strain-score/) · [XSS Rate](https://www.baronbiosys.com/glossary/xss-rate/)).

`LEC` Xert es lo más cercano a nuestra pregunta y su idea central es exactamente "densidad" pero fisiológica: **no cuenta el tiempo en zona, cuenta lo cerca que estás del techo en cada segundo**. Requiere firma fisiológica y series de potencia — inaplicable a `3x(5x50Z6 C/1'30)` en piscina.

### 1.3 El precedente que más se nos parece: TrainerRoad Workout Levels

`EV` Puntúa **1–10 dentro de cada zona** (comparar entre zonas está prohibido por diseño) e "incorpora factores como repetición, longitud del intervalo y tiempo de recuperación". Motivo declarado: "dos entrenos de la misma duración e IF pueden tener estructuras trabajo/recuperación muy distintas". No es una fórmula: se derivó **con machine learning** sobre su dataset ([blog](https://www.trainerroad.com/blog/introducing-workout-levels-a-new-way-to-understand-a-workouts-difficulty/) · [soporte](https://support.trainerroad.com/hc/en-us/articles/360061003592-Workout-Levels)). Encima han añadido *AI Predicted Difficulty*: la dificultad **personal** del mismo entreno para dos atletas distintos ([blog](https://www.trainerroad.com/blog/train-prepared-how-predictive-workout-difficulty-helps-you-get-faster/)). intervals.icu **no tiene** métrica de dificultad: el hilo que la pide concluye sin fórmula, citando a TrainerRoad y Xert como lo mejor que hay ([foro](https://forum.intervals.icu/t/training-difficulty/55138)).

`LEC` Es literalmente nuestra escalera: **1–10, ordinal, dentro de una celda, no comparable entre celdas**. Y el líder del sector la resolvió *abandonando la fórmula analítica* y ajustando un modelo a datos. Nosotros tenemos el orden de un experto en vez de millones de sesiones: mismo problema, otra fuente de verdad.

### 1.4 Fisiología: a trabajo igualado la forma cambia el coste — y no monótonamente

`EV`
- Seiler & Hetlelid: 6×4' con 1, 2 o 4' de recuperación — la velocidad autoseleccionada sube de 1' a 2' y **se estanca** a 4' ([PDF](https://www.academia.edu/32019084/The_Impact_of_Rest_Duration_on_Work_Intensity_and_RPE_during_Interval_Training)).
- Seiler et al. 2013 (4×4' vs 4×8' vs 4×16', igualadas por esfuerzo): la adaptación depende de la interacción intensidad × duración total ([Scand J Med Sci Sports](https://onlinelibrary.wiley.com/doi/10.1111/j.1600-0838.2011.01351.x)).
- Rønnestad, *effort-matched*: 30/15 supera a 4×5' en VO2max y rendimiento en ciclistas ([PDF](https://paulogentil.com/pdf/Short%20intervals%20induce%20superior%20training%20adaptations%20compared%20with%20long%20intervals%20in%20cyclists%20%E2%80%93%20An%20effort-matched%20approach.pdf)). **Y lo contrario en carrera**: las series cortas intensificadas dan *menos* tiempo >90% VO2max que las largas tradicionales ([PMC11743937](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11743937/)).
- Con distancia total igualada, intervalos largos (30–60 s, ratios 2:1 y 4:1) producen **más lactato y más RPE** que los cortos (15 s, 1:1) ([PLOS ONE 2018](https://journals.plos.org/plosone/article/file?id=10.1371/journal.pone.0200690&type=printable)).
- Session-RPE (Foster) sigue siendo el método validado más barato de carga interna real ([Frontiers 2017](https://www.frontiersin.org/journals/neuroscience/articles/10.3389/fnins.2017.00612/full)).

`LEC` Hay evidencia sólida de que la estructura importa, **pero el signo del efecto depende del deporte y del rango**. Eso mata la esperanza de una fórmula universal de dos variables y explica que las escaleras de natación Z6 sean las peores (ρ<0): ahí el entrenador ordena `5x50 → 2x100` (consolidación) y nuestra continuidad dice lo contrario que él. No es un bug: el eje que él usa ahí no es el que medimos.

---

## 2. Cómo representan los modelos de IA los entrenamientos

`EV`
- **No existe** literatura de *embeddings de sesiones de entrenamiento deportivo*. Lo que devuelve "exercise embeddings" es educativo — ejercicios de examen ([BCRNet/MANN](https://www.sciencedirect.com/science/article/abs/pii/S0925231223005325)).
- Lo más cercano es **FitRec** (Ni, Muhlstein, McAuley, WWW'19): LSTM sobre series de FC y velocidad de Endomondo con embeddings de usuario. Modela **la ejecución**, no la prescripción ni su dificultad relativa ([dataset](https://cseweb.ucsd.edu/~jmcauley/datasets/fitrec.html) · [paper](https://dl.acm.org/doi/fullHtml/10.1145/3308558.3313643)).
- **LLM generando planes**: existe ([Sci Rep 2026, LLM + base de conocimiento deportiva](https://www.nature.com/articles/s41598-026-37075-z)), pero la revisión de alcance JMIR sobre su evaluación (20 estudios, 2023–2025) es demoledora: mediana de rigor **2,5/5**, 55% de rigor bajo, sólo **45% reporta fiabilidad interevaluador**, 0 estudios con resultados a largo plazo ([JMIR 2025;27:e79217](https://www.jmir.org/2025/1/e79217)).
- **LLM juzgado por entrenadores**: planes de fuerza de GPT/Gemini valorados en 27 criterios por coaches expertos → casi todo **<4/5**; fallos en prescripción de intensidad ("escucha a tu cuerpo"), diferenciación de objetivo y exceso de conservadurismo ([PMC12492345](https://pmc.ncbi.nlm.nih.gov/articles/PMC12492345/)).
- **Notación libre → estructura**: no hay estándar ni benchmark. Lo que se hace es extracción estructurada con LLM; hay comparativa formal *code-generation vs extracción directa* sobre diálogos de coaching ([MDPI BioMedInformatics 5(3):50](https://www.mdpi.com/2673-7426/5/3/50)) y producto que hace justo eso para relojes: Workout Writer, texto del coach → estructura Garmin/Apple con prompt de sistema por atleta ([the5krunner](https://the5krunner.com/2026/05/01/workout-writer-apple-watch-garmin/)).
- **Aviso**: los LLM son flojos en comparación de magnitudes y aritmética sobre listas estructuradas — NumericBench lo mide explícitamente ([arXiv 2502.11075](https://arxiv.org/pdf/2502.11075)).
- Athletica (Laursen, coautor de *HIIT Science*) es el producto que más se apoya en doctrina explícita + adaptación; su motor son reglas fisiológicas, no un LLM libre ([FAQ](https://athletica.ai/frequently-asked-questions) · [HIIT Science](https://hiitscience.com/athletica-sports-science-ai/)).

`LEC` Dos conclusiones fuertes. **(1) El 14,5% del parser no se arregla con más regex**: el estado del arte para "entender la notación de un entrenador" es un LLM extractor con esquema fijo + validación, y ya es producto. Es el arreglo de menor riesgo y mayor palanca del informe — desbloquea las 60 escaleras no medibles y todo lo que venga después. **(2) No delegues la aritmética al juez**: si el LLM tiene que deducir que `r=1'50"` < `r=2'`, lo usas en su punto débil. Que la aritmética la haga el código sobre la estructura ya extraída y que el LLM juzgue lo que sí sabe, la forma global.

---

## 3. LLM como juez de un ORDEN (no de una nota)

`EV` **Pairwise > pointwise, y no por poco.** Qin et al., *Pairwise Ranking Prompting* (NAACL Findings 2024): los prompts pointwise y listwise sobrecargan al modelo, y el pointwise además **exige probabilidades calibradas** que las APIs no dan. Con PRP, Flan-UL2 (20B) iguala a GPT-4 y supera a InstructGPT (175B) en >10% nDCG; variantes *Allpair* O(n²), *Sorting* y **Sliding-K lineal** ([arXiv 2306.17563](https://arxiv.org/abs/2306.17563)). El pairwise ancla cada candidato en el otro → tarea más calibrada y mejor acuerdo humano, a cambio de O(N²) por intransitividad. El listwise (RankGPT, ventana deslizante) funciona y **se destila bien** a modelos abiertos: RankVicuna 7B, RankZephyr ([RankLLM](https://arxiv.org/html/2505.19284v1) · [explicación](https://zeroentropy.dev/concepts/listwise-reranking/)).

`EV` **Sesgos que nos afectan directamente.** Zheng et al., *Judging LLM-as-a-Judge* (NeurIPS 2023): GPT-4 alcanza **>80% de acuerdo** con humanos — el mismo nivel que humano-humano — pero documenta sesgo de **posición**, **verbosidad** y **auto-preferencia** ([arXiv 2306.05685](https://arxiv.org/abs/2306.05685)); *Justice or Prejudice* cuantifica 12 sesgos ([arXiv 2410.02736](https://arxiv.org/html/2410.02736v1)). El sesgo de posición **también aparece en rúbricas pointwise**, es específico de cada modelo (unos prefieren la primera opción, otros la última) y el orden de los criterios desplaza hasta 0,80 puntos sobre 5; mitigación: **3–5 permutaciones aleatorias capturan ~85% de la ganancia**, y escalas de 3–5 puntos sesgan menos que binaria o de 9 ([arXiv 2602.02219](https://arxiv.org/html/2602.02219v2)). **El fallo más peligroso para nosotros**: ante calidad parecida los jueces **empatan** en vez de discriminar; sólo aciertan cuando expresan preferencia decidida ([arXiv 2602.17170](https://arxiv.org/pdf/2602.17170)).

`EV` **Medir el acuerdo y agregar.** Métricas estándar frente a experto: Kendall τ-b (robusto a empates), Spearman ρ y Krippendorff α (corrige azar); en una revisión de 13 estudios con jueces validados contra expertos la concordancia va de **0,66 a 0,96 (mediana 0,83)** ([arXiv 2605.25273](https://arxiv.org/html/2605.25273v1)). Bradley–Terry / Elo convierten juicios pareados ruidosos en un **orden global latente** por máxima verosimilitud, absorbiendo intransitividades ([introducción](https://towardsdatascience.com/learning-from-pairwise-preferences-an-introduction-to-the-bradley-terry-model/)). Con presupuesto limitado, *ordenar activamente* (quicksort sobre el comparador) es una estrategia de aprendizaje activo simple y competitiva ([Just Sort It!](https://arxiv.org/pdf/1502.05556) · [Ann. Statist. 2019](https://projecteuclid.org/journals/annals-of-statistics/volume-47/issue-6/Active-ranking-from-pairwise-comparisons-and-when-parametric-assumptions-do/10.1214/18-AOS1772.pdf)).

`EV` **Cuándo destilar y cuándo escalar a humano.** *Trust or Escalate* (ICLR 2025): evaluación selectiva en cascada con **garantía probable** de acuerdo humano — >80% de acuerdo con ~80% de cobertura usando incluso Mistral-7B, mientras GPT-4 solo casi nunca llega al 80% ([arXiv 2407.18370](https://arxiv.org/pdf/2407.18370)). SCOPE aplica control conforme del riesgo al juicio pareado ([arXiv 2602.13110](https://arxiv.org/pdf/2602.13110)). Destilar el juicio a un modelo pequeño es práctica establecida ([PAD, ACL 2025](https://aclanthology.org/2025.findings-acl.822.pdf) · [RM-Distiller](https://arxiv.org/html/2601.14032)).

`LEC` **Nuestras etiquetas no son escasas, están mal contadas.** 255 escaleras × C(10,2) = **11.475 comparaciones pareadas** del entrenador, agrupadas en 255 "queries": un dataset de *learning-to-rank* pequeño pero perfectamente trabajable. Y hay algo que **no hemos medido y deberíamos medir primero**: su autoconsistencia. Si al reordenar a ciegas 10 peldaños suyos obtiene ρ≈0,85 consigo mismo, nuestro 0,80 ya está en el techo y seguir optimizando es ruido. Sin ese suelo no sabemos si falta señal o sobra ambición.

---

## 4. Recomendación: **(c) híbrido**, y este exactamente

No es un empate diplomático — las otras dos tienen un fallo identificable:

| Opción | Por qué la descarto como plan principal | Riesgo |
|---|---|---|
| (a) Pulir la analítica | Techo **de cobertura**, no de precisión: 60/255 escaleras no son medibles y el parser entiende el 14,5%. Y §1.4 muestra que el signo del efecto cambia entre deportes, así que dos variables globales no ordenarán bien natación Z6 *y* ciclismo Z5. TrainerRoad recorrió este camino y lo abandonó por ML. | Semanas para pasar de 0,64 a 0,70 sobre el 64% de los datos. |
| (b) LLM holístico puro | Los peldaños contiguos son **casi idénticos** (`r=2'` vs `r=1'50"`): es el régimen exacto donde el juez empata y donde el sesgo de posición muerde más, y exige comparación numérica fina — su punto débil. No es auditable: el coach no puede discutir con un veredicto sin razones. | Métrica que parece funcionar, se degrada en silencio al cambiar de modelo y no se puede defender ante el coach. |

**Capa 0 — Normalizador LLM (la que haría YA).** Texto libre → esquema canónico validado (series, reps, distancia/duración, recuperación y su tipo, zona, estilo, material, contexto tipo "cuesta 5%"/"puerto"), con reintento sobre fallo de validación. *Respaldo*: patrón estándar de extracción estructurada, ya en producto (§2). *Puerta*: ≥95% de exactitud campo a campo sobre un gold set de ~150 prescripciones y **cobertura 255/255**.

**Capa 1 — Rasgos deterministas.** Densidad y continuidad actuales + volumen en zona + ratio trabajo:descanso + bloque continuo más largo + nº de repeticiones + tipo de recuperación (activa/pasiva) + proxy de depleción tipo W′bal donde haya potencia/ritmo. Baratos, auditables, explicables al coach.

**Capa 2 — Juez pareado LLM, sólo donde hace falta.** Prompt **pairwise** (no pointwise, §3) sobre el texto completo de las dos sesiones, con la pregunta del coach ("¿cuál pide más al atleta?"), **3 permutaciones de orden** y salida A/B/empate. Se invoca sólo en los pares donde la Capa 1 está indecisa o discrepa; coste acotado con PRP-Sliding-K.

**Capa 3 — Ranker ajustado al coach.** Modelo pareado (Bradley–Terry / logística sobre Δrasgos + el veredicto del LLM **como un rasgo más**), entrenado con los 11.475 pares, con **CV agrupada por celda** y monotonía impuesta donde el signo es conocido. La salida es el escalar `dureza` con la contribución de cada rasgo visible. Es la destilación de §3 aplicada: el LLM aporta la mirada global, los datos del coach fijan la escala.

**Capa 4 — Bucle con el entrenador.** Los pares con probabilidad cercana a 0,5 se le muestran como A/B en la UI; cada respuesta es una etiqueta nueva. Es aprendizaje activo (*Just Sort It*) + evaluación selectiva con escalado a humano (*Trust or Escalate*) **y** una función de producto alineada con "autoría directa del entrenador": no es deuda, es la feature.

### Orden de ejecución y puertas

1. **Medir el suelo de ruido**: que el entrenador reordene a ciegas 15 escaleras ya ordenadas por él y calcular su ρ consigo mismo. **Ese número es el techo real.** Sin él, cualquier objetivo de ρ es inventado.
2. Capa 0 → puerta: 255/255 medibles, ≥95% campo a campo.
3. Re-correr `hardness-validate.ts` con cobertura completa: es probable que ρ suba solo, porque hoy se evalúa sobre las escaleras más fáciles de parsear.
4. Capa 3 con sólo rasgos de Capa 1 (aún sin LLM): mide cuánto da el ranker aprendido frente al 50/50 hecho a mano. Es barato y puede que ya baste.
5. Capa 2 sólo si el paso 4 se estanca por debajo del suelo de ruido, midiendo con Kendall τ-b y Krippendorff α, no sólo Spearman.

### Riesgos del híbrido y cómo los acoto

- **Sobreajuste** con 255 grupos: ≤10 rasgos, regularización, CV agrupada por celda y por disciplina. Si no generaliza a una disciplina no vista, se sabrá.
- **Deriva del normalizador** al cambiar de modelo: el gold set de la Capa 0 es test de regresión permanente, no una validación de una vez.
- **Complejidad**: cuatro capas es más de lo que hay hoy. Mitigación: las capas 0, 1 y 3 son deterministas o baratas; la 2 (cara e inestable) es opcional y acotada.

---

## Las tres fuentes que más mueven la aguja

1. [TrainerRoad — Introducing Workout Levels](https://www.trainerroad.com/blog/introducing-workout-levels-a-new-way-to-understand-a-workouts-difficulty/) — el mismo problema (1–10 ordinal, dentro de zona, sensible a repetición/duración/recuperación), resuelto abandonando la fórmula analítica.
2. [Qin et al., *Pairwise Ranking Prompting* (NAACL 2024)](https://arxiv.org/abs/2306.17563) — si usamos LLM: pairwise, no pointwise, con las variantes de coste ya resueltas.
3. [Xert — Difficulty Score](https://www.baronbiosys.com/glossary/xert-difficulty-scoring/) + [W′ Balance Model (IJSPP 2021)](https://journals.humankinetics.com/view/journals/ijspp/16/11/article-p1561.xml) — el fundamento fisiológico de "densidad": no cuenta el tiempo en zona sino lo cerca del techo, y la recuperación se reconstituye exponencialmente.
