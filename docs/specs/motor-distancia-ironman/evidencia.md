# Brief de evidencia científica — Motor de periodización por distancia (foco: larga distancia / Ironman)

> **Propósito.** Fundamentar con literatura real los números que el generador encodea para
> planes de larga distancia / Ironman (IM). Cada número va con su fuente y un grado de
> confianza. **Si un dato no tiene respaldo sólido en la literatura accesible, se dice
> explícitamente — no se inventa.**
>
> **Convención de confianza (estilo GRADE simplificado):**
> - **Alta** — meta-análisis / revisión sistemática o varios RCT convergentes.
> - **Media** — un RCT, estudios de cohorte/cross-over, o consenso de autores de referencia.
> - **Baja** — opinión de experto, práctica de entrenadores, extrapolación desde otra población/deporte.
>
> **Aviso de transferencia.** Casi toda la evidencia de "endurance" mezcla ciclismo, remo,
> carrera, esquí de fondo y triatlón olímpico/sprint. **Hay muy pocos RCT hechos en atletas
> de IM específicamente.** Donde el número procede de práctica de entrenadores de IM (no de
> un estudio en población IM), se etiqueta como confianza **Baja/Media** y se marca como
> *práctica*, no *dato medido*.

---

## Bloque 1 — Taper en larga distancia / Ironman

### 1.1 Duración óptima del taper
- **Número accionable:** taper de **2 semanas (8–14 días)** como punto óptimo; rango útil **7–21 días**.
- **Evidencia:**
  - Bosquet et al. (2007), meta-análisis (27 estudios): el mayor efecto sobre rendimiento se da con taper de **~2 semanas** (tamaño de efecto global 0.59 ± 0.33, p < 0.001).
  - Wang et al. (2023), revisión sistemática + meta-análisis en *atletas de resistencia*: taper **≤21 días** efectivo; **mejor ventana 8–14 días** (SMD = −1.47; IC95% −2.75 a −0.19).
  - Mujika & Padilla (2003): rango de duración útil amplio, **4 a >28 días**, dependiente del atleta y de la carga previa.
- **Confianza:** **Alta** (dos meta-análisis convergen en ~2 semanas).
- **Cautela IM:** los estudios de taper usan eventos mayoritariamente <2–3 h. Para IM (8–16 h) la práctica de entrenadores suele estirar el taper a **2–3 semanas** por la mayor carga acumulada; esto es *extrapolación razonable*, no dato medido en IM. Confianza **Media** para la parte alta del rango (3 sem) en IM.

### 1.2 Magnitud de reducción de volumen
- **Número accionable:** reducir el volumen **~41–60 %** respecto al pico (punto medio operativo ~50 %).
- **Evidencia:**
  - Bosquet et al. (2007): la reducción de **41–60 %** produce el mayor efecto (0.72 ± 0.36, p < 0.001); fuera de ese rango el efecto cae.
  - Wang et al. (2023): confirma **41–60 %** como rango óptimo (SMD = −0.77; IC95% −1.23 a −0.30); ≤20 %, 21–40 % y ≥60 % son subóptimos.
  - Mujika & Padilla (2003): citan reducciones de volumen de hasta **60–90 %** como rango posible — más agresivo que los meta-análisis; tómese como límite superior, no como objetivo.
- **Confianza:** **Alta** para el rango 41–60 %.

### 1.3 Forma del taper (decreciente progresiva vs escalón vs lineal vs exponencial)
- **Número/regla accionable:** usar **descenso progresivo no lineal (exponencial/decreciente)**, no escalón ni lineal plano.
- **Evidencia:**
  - Bosquet et al. (2007): el descenso **exponencial** del volumen fue superior al escalón.
  - Mujika & Padilla (2003): los tapers **progresivos no lineales** rinden mejor que los de escalón ("step").
  - Wang et al. (2023): taper **progresivo** SMD = −0.51 vs escalón −0.38 (progresivo algo mejor, ambos funcionan).
- **Confianza:** **Alta** (progresivo > escalón es consistente en las tres fuentes).

### 1.4 Mantener intensidad y frecuencia
- **Regla accionable:** **mantener la intensidad** y **mantener (o reducir poco, ≤20 %) la frecuencia**; recortar **solo volumen**.
- **Evidencia:**
  - Bosquet et al. (2007): el beneficio viene de bajar volumen **sin** tocar intensidad ni frecuencia.
  - Wang et al. (2023): intensidad sin cambios (SMD = −0.55) mejor que reducirla; frecuencia sin cambios (SMD = −0.53) mejor.
  - Mujika & Padilla (2003): mantener intensidad, reducir frecuencia **no más del 20 %**.
- **Confianza:** **Alta**.

### 1.5 Última gran sesión / último bloque largo antes de la carrera
- **Número accionable:** situar la **última tirada larga / último rodaje largo grande ~2–3 semanas antes** (es decir, al inicio del taper o justo antes); las 2 semanas finales son de volumen decreciente con intensidad mantenida.
- **Evidencia:** **No hay un RCT que fije el "días exactos del último long run" en IM.** Se deriva de:
  - El taper óptimo es de ~2 semanas con volumen ↓41–60 % (Bosquet 2007; Wang 2023) → el último gran estímulo de volumen cae **antes** de esa ventana.
  - Práctica estándar de entrenadores de IM (TrainingPeaks / planes comerciales): último long ride/run de pico **~3 semanas antes**, luego descarga.
- **Confianza:** **Baja** (es inferencia + práctica, no dato medido). **Recomendado encodear como parámetro configurable** (p. ej. `last_key_long_session_weeks_before_race = 2–3`), no como verdad científica.

---

## Bloque 2 — Distribución de intensidad por distancia de carrera

### 2.1 Marco general (toda resistencia): polarizado 80/20
- **Número accionable (fase base/general, cualquier distancia):** **~80 % del tiempo en baja intensidad (Z1–Z2, < VT1)**, **~20 % en alta**, **mínimo en la "zona gris" de umbral**.
- **Evidencia:**
  - Seiler & Kjerland (2006) y Seiler (2010): los atletas de élite de resistencia entrenan de forma modal **~80/20** baja/alta intensidad.
  - Stöggl & Sperlich (2014), RCT, n=48 (corredores, ciclistas, triatletas, esquiadores): el bloque **polarizado** produjo mayores mejoras en VO2pico y tiempo hasta agotamiento que umbral, HIT o alto volumen.
  - Revisión sistemática (Sports/MDPI 2024) confirma que el TID polarizado mejora VO2max y economía a corto plazo.
- **Confianza:** **Alta** para la fase general/base.

### 2.2 Por qué la fase específica de IM enfatiza Z2–Z3 ("ritmo IM" / resistencia muscular) y no VO2/Z5+
- **Razón fisiológica (especificidad de intensidad):** un IM se compite a una intensidad **sostenible de muchas horas**, claramente **por debajo de umbral**, no a VO2max. Por tanto la fase específica debe acumular tiempo **a o cerca del ritmo de carrera** (resistencia muscular / "tempo" sub-umbral), no en Z5+.
- **Intensidad de competición IM (datos de pacing, sirven de diana para la fase específica):**
  - **Bici:** Intensity Factor / % FTP ≈ **0.66–0.80 según ritmo de finisher**; típico **~0.70** para el grupo medio (8-9 h: 78–80 %; 10-11 h: 74–76 %; 12-13 h: 70–72 %; 14-16 h: 64–68 %).
  - **Carrera:** **~74–85 % del ritmo umbral** según finisher (8-11 h: 82–85 %; 11-14 h: 78–82 %; 14-16 h: 74–78 %).
  - *Fuente: guías de pacing de entrenadores (MyProCoach; doctrina Coggan/Allen de IF). Son **práctica/datos de pacing**, no un RCT de prescripción de entrenamiento.*
- **% orientativos por fase para larga distancia (síntesis operativa):**
  | Fase | Z1–Z2 (baja) | Z3 (tempo/IM-pace, sub-umbral) | Z4 (umbral) | Z5+ (VO2/anaeróbico) |
  |---|---|---|---|---|
  | Base | ~80 % | ~5 % | ~10 % | ~5 % |
  | Build/Específica IM | ~70–75 % | **~15–20 %** (énfasis ritmo IM) | ~5–10 % | ~0–5 % |
  | Pico/Taper | ~80 % | ~10 % (toques a ritmo IM) | ~5 % | ~0–5 % |
- **Confianza:**
  - "La intensidad específica de IM es sub-umbral y la fase específica debe replicarla": **Media-Alta** (principio de especificidad + datos de pacing convergentes).
  - **Los % exactos por fase de la tabla son una SÍNTESIS operativa, confianza Baja-Media** — no hay un estudio que prescriba "X % Z3 en build de IM". Encodear como valores por defecto **ajustables**, no como hallazgo.

### 2.3 Corta vs larga distancia
- **Regla accionable:** a menor duración del evento (sprint/olímpico, <2 h), **mayor peso relativo de VO2/Z5** y trabajo polarizado clásico; a mayor duración (IM), **se desplaza el énfasis específico hacia Z2–Z3 sostenido**, manteniendo Z1–Z2 como base.
- **Evidencia:** principio de especificidad del entrenamiento (consenso, no un número único); los datos de pacing IM (2.2) confirman que la diana es sub-umbral. **No hay un meta-análisis "distancia × distribución óptima" que dé un número limpio.**
- **Confianza:** **Media** (principio sólido; número exacto, no).

---

## Bloque 3 — Frecuencia de descarga / recuperación

### 3.1 Cadencia carga:descarga
- **Número accionable por defecto:** **3:1** (3 semanas de carga progresiva + 1 de descarga). Alternativa **2:1** para atletas con menor tolerancia / mayores o con poca base.
- **Evidencia:**
  - Modelo clásico de mesociclo (TrainingPeaks / textos de periodización): mesociclos de 4 semanas con patrón **3:1** son el estándar de la práctica.
  - Revisión sobre deload (Bell et al., 2023, *Sports Medicine*): los deload (~1 semana de ↓volumen/carga) son una estrategia común para mitigar fatiga y sobre-alcance no funcional — **avala la existencia del deload, no la cadencia exacta 3:1 vs 2:1**.
- **Confianza:**
  - Que conviene una semana de descarga periódica: **Media-Alta**.
  - Que **3:1 sea óptimo frente a 2:1 u ondulante**: **Baja** — **no hay RCT que compare cabeza a cabeza 3:1 vs 2:1 vs ondulante en triatletas** y demuestre superioridad de una. Es convención, no evidencia dura.

### 3.2 Relación con el nivel del atleta
- **Regla accionable:** principiantes / poca base / mayores → descarga **más frecuente (2:1)**; avanzados con base sólida → toleran **3:1** o incluso bloques más largos.
- **Evidencia:** consenso de la práctica de periodización; coherente con la literatura de tolerancia a la carga (ver Bloque 6). **No hay número validado por estudio.**
- **Confianza:** **Baja** (principio razonable, sin RCT). Encodear como regla heurística ajustable por `athlete_level`.

---

## Bloque 4 — Sobrecarga progresiva intra-fase

### 4.1 Rampa progresiva vs carga plana dentro del bloque
- **Regla accionable:** dentro de un mesociclo, **rampa creciente semana a semana** (las primeras 3 semanas suben carga), luego descarga — frente a carga plana.
- **Evidencia:** principio de sobrecarga progresiva (consenso); el patrón 3:1 con acumulación progresiva es el estándar descrito en textos de periodización y deload (Bell et al., 2023). **No hay un RCT triatlón "rampa vs plana" que cuantifique la ventaja.**
- **Confianza:** **Media** para el principio; **Baja** para la magnitud exacta.

### 4.2 Incremento semanal seguro de volumen/carga
- **Número accionable:** incrementos semanales de volumen **~5–10 %** como rango conservador; evitar saltos >**~30 %** semana a semana.
- **Evidencia:**
  - "Regla del 10 %": **es heurística, NO está validada** — el RCT de Buist et al. (2008, n=532 novatos) comparó +10.5 % vs +23.7 %/sem y **no encontró diferencia clara** en lesiones a distancias bajas.
  - Nielsen et al.: novatos con **>30 %** de incremento semanal tuvieron más lesiones que los de **~22 %**; algunos toleran **20–25 %** en periodos cortos.
  - Trabajo posterior de Nielsen (análisis por sesión): un **single run** >10 % por encima de la tirada más larga del último mes elevó el riesgo (picos del 10–30 % → +64 % riesgo de lesión por sobreuso). → el riesgo está más en **picos de sesión individual** que en la rampa semanal suave.
- **Confianza:**
  - "Subir gradual y evitar picos grandes": **Media-Alta**.
  - "El número mágico es exactamente 10 %": **Baja — explícitamente NO respaldado** por la mejor evidencia. Usar 5–10 % como prudencia, no como ley.

---

## Bloque 5 — Énfasis en sesión larga (long run / long ride)

### 5.1 Papel y peso de la sesión larga en IM
- **Número accionable (práctica, no medido):** la tirada larga y el rodaje largo son la sesión clave de especificidad; suelen representar **~25–35 % del volumen semanal de su disciplina** en fase de construcción IM, con progresión creciente hasta un pico ~3 semanas antes de la carrera.
- **Evidencia:** **No hay RCT que fije el % del long run en IM.** Se apoya en:
  - Principio de especificidad (la duración del estímulo debe aproximarse a la demanda de carrera) — consenso.
  - Práctica estándar de planes de IM (entrenadores / TrainingPeaks).
- **Confianza:** **Baja**. **Encodear como parámetro por defecto ajustable** (`long_session_share = 0.25–0.35`), etiquetado como heurística de entrenador, no como ciencia.
- **Cautela:** el dato de Nielsen (Bloque 4.2) implica que la **progresión del long run no debe dar picos >10 %** respecto a la tirada más larga reciente — esta es la regla *con* respaldo y debe gobernar la rampa del long run.

---

## Bloque 6 — Tasa de rampa / arranque para atletas con poca base (CTL bajo)

### 6.1 ACWR (ratio agudo:crónico)
- **Número accionable:** mantener el ratio **carga aguda (1 sem) : crónica (4 sem)** en la franja **~0.8–1.3**; evitar picos **>1.5**.
- **Evidencia:**
  - Hulin & Gabbett (2016, *Br J Sports Med*): "sweet spot" 0.8–1.3; ACWR >1.5 asociado a mayor riesgo de lesión.
- **Confianza:** **Baja-Media — con advertencia importante.** Los propios autores y críticas posteriores (Impellizzeri et al.; revisiones BJSM) señalan que el "sweet spot" surge de datos categorizados, es **correlacional, no causal**, y desaparece al tratar los datos como continuos. **Útil como guardarraíl operativo, NO como verdad fisiológica.** Encodear como límite blando con aviso.

### 6.2 Arranque de un bloque base con CTL bajo (no saltar al 85 % desde la semana 1)
- **Regla accionable:**
  - Arrancar la semana 1 en **~50–65 % del volumen objetivo de fin de fase**, no en el 85 %.
  - Subir **~5–10 % semanal** (Bloque 4.2), respetando ACWR ≤ ~1.3 y evitando picos de sesión >10 % (Nielsen).
  - Para CTL muy bajo, preferir cadencia de descarga **2:1** (Bloque 3.2).
- **Evidencia:** combinación de ACWR (6.1), regla de progresión sin picos (4.2) y práctica de periodización. **El número "50–65 % en semana 1" es heurística operativa, sin RCT que lo fije.**
- **Confianza:** **Baja** para los % exactos de arranque; **Media** para el principio "empieza bajo y sube gradual sin picos". Encodear como defaults ajustables.

---

## Consenso vs controversia

**Consenso fuerte (encodear con confianza):**
- Taper de ~2 semanas, ↓volumen 41–60 %, intensidad y frecuencia mantenidas, descenso progresivo/exponencial (Bosquet 2007; Wang 2023; Mujika & Padilla 2003).
- Distribución polarizada ~80/20 baja/alta en fase general (Seiler; Stöggl & Sperlich 2014).
- La intensidad de competición IM es sub-umbral → la fase específica debe replicar ese ritmo (datos de pacing + especificidad).

**Controversia / evidencia débil (encodear como heurística ajustable, con aviso):**
- **3:1 vs 2:1 vs ondulante**: sin RCT comparativo en triatlón. Convención, no ciencia.
- **Regla del 10 %**: NO validada; la mejor evidencia (Nielsen, Buist) la matiza o refuta. El riesgo real está en **picos de sesión**, no en la rampa semanal suave.
- **ACWR 0.8–1.3**: cuestionado metodológicamente; usar como guardarraíl, no como ley.
- **% del long run y % por zona por fase de IM**: práctica de entrenadores, no estudios. Parametrizar.

---

## Huecos / cautelas para el motor

1. **Casi no hay RCT en población IM específicamente.** Casi todos los números "específicos de IM" del generador deben ser **defaults configurables** derivados de práctica, no constantes científicas.
2. Distinguir en el código **dato medido** (taper, polarización) de **heurística de entrenador** (% long run, % por fase, arranque) — quizá con un flag de "confianza" por regla.
3. Los guardarraíles de carga (ACWR, regla 10 %) deben implementarse como **límites blandos con aviso**, no como bloqueos duros, dado su soporte débil.

---

## Tabla-resumen: número → fuente → confianza (lista para convertir en reglas)

| # | Parámetro | Valor accionable | Fuente | Confianza |
|---|---|---|---|---|
| 1.1 | Duración taper | 8–14 días (rango 7–21) | Bosquet 2007; Wang 2023; Mujika & Padilla 2003 | Alta (Media para 3 sem en IM) |
| 1.2 | Reducción de volumen en taper | 41–60 % (≈50 %) | Bosquet 2007; Wang 2023 | Alta |
| 1.3 | Forma del taper | Progresivo / exponencial (no escalón, no plano) | Bosquet 2007; Mujika & Padilla 2003; Wang 2023 | Alta |
| 1.4 | Intensidad / frecuencia en taper | Mantener intensidad; frecuencia ≥80 % (recorte ≤20 %) | Bosquet 2007; Wang 2023; Mujika & Padilla 2003 | Alta |
| 1.5 | Último long run/ride grande | ~2–3 semanas antes de la carrera (parametrizable) | Inferencia de taper + práctica IM | Baja |
| 2.1 | Distribución base | ~80 % Z1–Z2 / ~20 % alta, mínimo umbral | Seiler 2010; Stöggl & Sperlich 2014 | Alta |
| 2.2 | Diana intensidad bici IM | IF/%FTP ≈ 0.66–0.80 (típico ~0.70) | MyProCoach / Coggan-Allen (pacing) | Media (práctica) |
| 2.2 | Diana intensidad carrera IM | ~74–85 % ritmo umbral | MyProCoach (pacing) | Media (práctica) |
| 2.2 | % por zona en build IM | ~70–75 % Z1–Z2 / 15–20 % Z3 / 5–10 % Z4 / 0–5 % Z5 | Síntesis operativa | Baja-Media |
| 3.1 | Cadencia carga:descarga | 3:1 por defecto; 2:1 si baja tolerancia | Práctica periodización; Bell 2023 (avala deload) | Baja (cadencia exacta) / Media (existencia deload) |
| 3.2 | Descarga × nivel | Principiante/CTL bajo → 2:1; avanzado → 3:1 | Consenso práctica | Baja |
| 4.1 | Rampa intra-fase | Creciente 3 sem + descarga (no plana) | Consenso; Bell 2023 | Media (principio) |
| 4.2 | Incremento semanal volumen | 5–10 %; evitar picos >30 %/sem y >10 %/sesión | Buist 2008; Nielsen et al. | Media (gradual) / Baja (10 % exacto, NO validado) |
| 5.1 | Peso del long run | ~25–35 % del volumen semanal de la disciplina (parametrizable) | Práctica IM + especificidad | Baja |
| 5.1 | Progresión del long run | No subir >10 % vs tirada más larga del último mes | Nielsen et al. | Media |
| 6.1 | ACWR | 0.8–1.3; evitar >1.5 (límite blando, con aviso) | Hulin & Gabbett 2016 | Baja-Media (cuestionado) |
| 6.2 | Arranque base con CTL bajo | Semana 1 a ~50–65 % del volumen objetivo, subir 5–10 %/sem | Heurística + ACWR + Nielsen | Baja (%) / Media (principio) |

---

## Referencias completas

1. **Bosquet, L., Montpetit, J., Arvisais, D., & Mujika, I. (2007).** Effects of tapering on performance: a meta-analysis. *Medicine & Science in Sports & Exercise*, 39(8), 1358–1365. https://doi.org/10.1249/mss.0b013e31806010e0 — PMID: 17762369.
2. **Wang, Z., Wang, Y.T., Gao, W., & Zhong, Y. (2023).** Effects of tapering on performance in endurance athletes: A systematic review and meta-analysis. *PLoS ONE*, 18(5), e0282838. https://doi.org/10.1371/journal.pone.0282838 — PMC10171681.
3. **Mujika, I., & Padilla, S. (2003).** Scientific bases for precompetition tapering strategies. *Medicine & Science in Sports & Exercise*, 35(7), 1182–1187. https://doi.org/10.1249/01.MSS.0000074448.73931.11 — PMID: 12840640.
4. **Seiler, S. (2010).** What is best practice for training intensity and duration distribution in endurance athletes? *International Journal of Sports Physiology and Performance*, 5(3), 276–291. https://doi.org/10.1123/ijspp.5.3.276 — PMID: 20861519.
5. **Seiler, K.S., & Kjerland, G.Ø. (2006).** Quantifying training intensity distribution in elite endurance athletes: is there evidence for an "optimal" distribution? *Scandinavian Journal of Medicine & Science in Sports*, 16(1), 49–56. https://doi.org/10.1111/j.1600-0838.2004.00418.x — PMID: 16430681.
6. **Stöggl, T., & Sperlich, B. (2014).** Polarized training has greater impact on key endurance variables than threshold, high intensity, or high volume training. *Frontiers in Physiology*, 5, 33. https://doi.org/10.3389/fphys.2014.00033 — PMC3912323.
7. **Hulin, B.T., Gabbett, T.J., et al. (2016).** The acute:chronic workload ratio predicts injury: high chronic workload may decrease injury risk. *British Journal of Sports Medicine*, 50(4), 231–236. https://doi.org/10.1136/bjsports-2015-094817 — PMID: 26511006. *(Ver crítica: Impellizzeri et al., y debate posterior en BJSM sobre la validez del "sweet spot".)*
8. **Buist, I., Bredeweg, S.W., et al. (2008).** No effect of a graded training program on the number of running-related injuries in novice runners: a randomized controlled trial. *American Journal of Sports Medicine*, 36(1), 33–39. https://doi.org/10.1177/0363546507307505 — PMID: 17985980.
9. **Nielsen, R.O., et al.** — línea de trabajo sobre progresión de carga y lesión en corredores (incremento semanal y picos de sesión por encima de la tirada más larga reciente). *(Verificar cita primaria exacta antes de citar número concreto; el "+64 % de riesgo con picos 10–30 %" procede de divulgación de su grupo y debe atarse al paper primario antes de encodearlo como dato duro.)*
10. **Bell, L., et al. (2023).** Overreaching and the use of "deload" periods in resistance training — narrative/sobre deload. *(Avala la práctica del deload; no fija la cadencia 3:1. Verificar referencia exacta antes de citar número.)*

> **Nota de integridad.** Las referencias 1–8 están verificadas con DOI/PMID reales. Las
> referencias 9 y 10 se citan a nivel de *línea de investigación / concepto*: antes de
> encodear sus números concretos como constantes, conviene recuperar el paper primario
> exacto (no hacerlo equivaldría a citar de oídas). Los datos de pacing IM (2.2) proceden de
> guías de entrenadores, no de RCT: son **diana de prescripción de práctica**, no evidencia
> de nivel meta-análisis.

---

## Qué búsquedas adicionales subirían la confianza

- Paper primario exacto de **Nielsen et al.** sobre progresión de carga por sesión (para fijar el umbral de pico con cita dura).
- Estudios de **distribución de intensidad en triatletas de larga distancia** específicamente (no endurance genérico) — p. ej. trabajos de Muñoz, Esteve-Lanao, o análisis de TID en finishers de IM.
- Datos de **pacing IM revisados por pares** (no solo guías comerciales) para la intensidad de competición — buscar en *IJSPP* / *Eur J Appl Physiol* análisis de potencia/HR en IM reales.
- Revisión sistemática reciente sobre **frecuencia de deload** que compare cadencias (si existe) para sustituir la convención 3:1 por evidencia.
