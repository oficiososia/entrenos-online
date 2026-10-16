# Hidratación en entrenamiento y competición — brief de evidencia

**Fecha:** 2026-08-29 · **Para:** decidir si la app puede dar recomendaciones de hidratación
por sesión y para el día de la prueba, cruzadas con la previsión meteorológica.
**Naturaleza:** esto es un **gate**. La conclusión puede ser «no se puede», y en su parte
central **lo es**.

---

## 0. Cómo leer este documento

### 0.1 Las dos etiquetas del repo, y cómo se usan aquí

| Etiqueta | Significa | En este documento |
|---|---|---|
| **DOCTRINA** | Lo que dice el método, **con su fuente** | Aquí se reserva para **posiciones de organismo** y **hallazgos con fuente primaria verificada**. Ninguna es doctrina *del entrenador* todavía: son insumos para que él decida. |
| **PROPUESTA** | Lo que este documento sugiere y **nadie ha aprobado** | Todo lo que implica una decisión de producto. Los números van marcados **«a calibrar»**. |

> ⚠️ **Aviso de procedencia.** Esto es literatura externa, no el corpus del entrenador.
> Siguiendo la norma del proyecto ([[feedback-el-corpus-es-del-entrenador]]), las decisiones
> de doctrina que aparezcan aquí se **trasladan**, no se contestan.

### 0.2 Escala de certeza

| Grado | Significa |
|---|---|
| **CONSENSO SÓLIDO** | Posición de varios organismos + evidencia convergente. Aguanta. |
| **MODERADA** | Meta-análisis con n pequeño, o varios ensayos que apuntan igual. |
| **DISPUTADO** | La literatura está partida y **el diseño del estudio predice el resultado**. |
| **MITO POPULAR** | Circula mucho, y la fuente primaria no lo sostiene o no existe. |
| **AUSENTE** | Buscado y no encontrado. El criterio queda en manos del entrenador. |

### 0.3 Estrategia de búsqueda (reproducible)

PubMed vía **E-utilities** (`esearch`/`efetch`, registros en crudo — esquiva el muro de cookies),
**Europe PMC REST API**, PMC para textos completos abiertos, PDFs oficiales convertidos con
`pdftotext` (incluida **extracción por coordenadas** para tablas rotadas), y las webs de los
organismos. Términos en inglés: *sweating rate normative data athletes; sweat sodium
concentration variability; sweat rate prediction model validation; evaporative requirement heat
balance; exercise associated hyponatremia consensus; ad libitum versus programmed drinking
meta-analysis; blinded hypohydration; drinking fluid endurance cycling meta-analysis; heat
acclimation sweat rate meta-analysis; heat acclimation decay; WBGT thresholds outdoor sports
validation; thermal indices heat strain prediction athletes; glycerol sodium hyperhydration;
gut training gastric emptying exercise; exercise-associated muscle cramps electrolytes.*

**Ninguna cifra de este documento está reconstruida de memoria.** Lo que no se pudo anclar a
fuente primaria va marcado **⚠ NO VERIFICADO**, con la razón.

> 🔴 **Dos incidentes de método que conviene registrar.**
> **(1)** Una capa de resumen automático devolvió una **cita textual inventada** atribuida a
> Baker 2017. Al descargar el texto completo y buscar la cadena, **no existía**. Descartada.
> **(2)** En los PDF maquetados por LWW (MSSE) el glifo `>` se extrae como `9` y `<` como `G`.
> Sin corregirlo, «>50 % reduction» se lee como «950 % reduction». Todas las cifras de esas
> fuentes están cruzadas contra el registro de PubMed.
> **Lección: el riesgo de alucinación no está solo en el modelo; está en la cadena de
> extracción.**

### 0.4 Conflicto de interés — leerlo antes que los números

Este campo está **financiado en buena parte por la industria**, y los conflictos caen **en los
dos lados** del debate.

| Fuente | Vínculo declarado |
|---|---|
| Barnes 2019 · Baker 2016/2017/2020/2022 (datos normativos y parches) | **Gatorade Sports Science Institute** (PepsiCo) |
| Ranchordas 2017 (la única validación del «salty sweater» autopercibido) | 3 de 7 autores con afiliación **Precision Hydration** |
| James 2019 (defiende el 2 %) | Financiación previa de **PepsiCo** y del GSSI |
| Sage 2026 (defiende el 2 %) | Dos autores de **Precision Fuel and Hydration** |
| Armstrong 2025 (epidemiología EAH) | Casa: honorarios de **Gatorade**; el Korey Stringer Institute la tiene como socio |
| **Consenso EAH 2015** | *«We thank CrossFit, Inc for support of this consensus conference.»* |
| Jay 2024 (los mejores modelos de predicción) | Modelos **propietarios**, fórmulas no publicadas, acceso solo por calculadora comercial |
| Goulet 2011/2013/2017/2019, Hoffman, McCubbin | Sin COI comercial declarado |

**Observación honesta:** las fuentes con vínculo comercial tienden a concluir «la deshidratación
importa» y «mide tu sudor»; las sin vínculo, «bebe a la sed» y «no hace falta medir». Eso **no
demuestra sesgo**, pero es justo el patrón que obliga a no elegir bando por autoridad.

### 0.5 Poblaciones

Casi todo lo cuantitativo procede de **hombres entrenados, en laboratorio, en bici**. Los
meta-análisis clave suman **39, 82 y 122 sujetos**; los ensayos cegados, **10 y 11**.

---

## 1. Tasa de sudoración: qué la determina de verdad

### 1.1 La variable que manda es **E_req/E_max**, y la zona no la captura

**Afirmación:** el sudor lo fija el **requerimiento evaporativo para el balance térmico**
(`E_req = M − W ± (R + C + K)`) frente a lo que el ambiente puede evaporar (`E_max`). La
intensidad **relativa** — la zona — es casi inútil como predictor.

- **Evidencia principal:** 23 varones, **calorimetría directa de cuerpo entero**, 90 min,
  manipulando **por separado** la producción de calor metabólico (200/350/500 W) a temperatura
  fija y la temperatura del aire (30/35/40/45 °C) a calor fijo. E_req resultante 131–487 W;
  %VO₂max 15–55 %. **E_req explicó R² = 0,885 (no estacionario) y R² = 0,930 (estacionario)**, y
  añadir la intensidad relativa «marginally increased (**∼2 %**) the amount of total variability
  in WBSR described by E_req alone». Conclusión textual: «absolute WBSR during exercise is
  determined by E_req, **not by %**».
- **Certeza: ALTA.** Diseño factorial con la variable causal **medida**, no estimada.
- **Cita:** Gagnon D, Jay O, Kenny GP (2013). J Physiol 591(11):2925–2935.
  DOI 10.1113/jphysiol.2012.248823.

**Confirmación con el contraste que más nos importa** (forma física): 11 hombres en forma
(VO₂max 61,9 ± 6,0) vs 10 fuera de forma (40,4 ± 3,8). Con el E_req igualado (175 ± 5 vs
176 ± 9 W/m²), la sudoración **no difirió** (0,44 ± 0,02 vs 0,47 ± 0,02 mg/cm²/min, **P = 0,385**).
Al **60 % del VO₂max** — es decir, a *zona* igualada — difirió mucho (0,84 ± 0,05 vs
0,53 ± 0,03, **P < 0,001**), porque el E_req se separó a 291 ± 14 vs 190 ± 17 W/m².
→ Cramer MN, Bain AR, Jay O (2012). Exp Physiol 97(5):572–582. DOI 10.1113/expphysiol.2011.061374.

Y desde el lado de la fiabilidad: la pérdida de sudor correlaciona **r = 0,81** con la producción
de calor **absoluta** y con E_req (Peel 2022, §1.4).

> **🔴 Consecuencia directa para el motor.** La app razona en **zonas**, que son intensidad
> *relativa*. El sudor lo manda la potencia *absoluta*. Dos atletas «en Z3» pueden estar a
> 190 W y 290 W: **~60 % más de sudor**. Alimentar un estimador con la zona es alimentarlo con
> la variable equivocada — y está **cuantificado**: la zona aporta **~2 %** de varianza
> adicional sobre E_req.

### 1.2 La humedad: se suda **más** y se refrigera **menos** — medido a temperatura constante

**Afirmación:** subir la humedad a temperatura seca constante **no aumenta** el sudor evaporado
pero **sí aumenta** el sudor total. La diferencia gotea al suelo y se paga en el peso.

- **Evidencia (la prueba limpia):** a **35 °C constante**, con humedad relativa del 15/35/55/75 %,
  60 min de ciclismo. «ESL [sudor evaporado] was **not different** between 15 %, 35 %, and 55 %
  RH, but was lower in 75 % RH»; «In contrast, **TSL [sudor total] increased in each RH
  condition** (all p<0,001)». Eficiencia de sudoración: hombres **91,0 % → 86,1 % → 71,0 % →
  46,4 %**; mujeres 86,6 % → 79,9 % → 67,6 % → 44,3 %.
  → Harker K, Heenan LJ, Hugard S, Jay O, Cheuvront SN, Simmons GH (2026). J Appl Physiol.
  DOI 10.1152/japplphysiol.90043.2026.
- **Y el E_max cuantificado:** a **33 °C constante**, subiendo la presión de vapor de 1,6 a
  4,5 kPa, el E_max cayó de **309 ± 26 a 104 ± 14 W/m² (−66 %)** y la eficiencia de sudoración de
  0,50 ± 0,13 a 0,16 ± 0,04; la potencia autorregulada bajó de 260 a **222 ± 37 W**.
  → Bright FM, Clark B, Jay O, Périard JD (2025). Scand J Med Sci Sports 35(3):e70041.
  DOI 10.1111/sms.70041.
- **El umbral que reconcilia la literatura poblacional con la deportiva:** la humedad solo manda
  «when the E_req ... **exceeds ∼50 % of the E_max**»; por debajo, «differences in the
  E_req/E_max ratio only have a **modest effect**». En sedentarios ese umbral casi no se cruza —
  por eso la epidemiología poblacional «no ve» la humedad. **En un atleta entrenando siempre se
  cruza.**
  → Baldwin JW, Benmarhnia T, Ebi KL, Jay O, Lutsko NJ, Vanos JK (2023). *Humidity's Role in
  Heat-Related Health Outcomes: A Heated Debate.* Environ Health Perspect.
  DOI 10.1289/EHP11807.
- **Certeza: ALTA.** Tres diseños independientes que aíslan la humedad a temperatura constante.

### 1.3 Los rangos reales — y por qué la media no sirve para nadie

**Afirmación:** el rango entre atletas es de **0,16 a 5,73 L/h**: un factor de **36×**. Y
**normalizar por peso no lo arregla**.

- **Evidencia:** n = **1.303** atletas (272 juveniles, 1.031 adultos; 9–70 años), 2000–2017,
  parche absorbente estandarizado, tasa de cuerpo entero del cambio de masa **corregido por
  comida, bebida, orina y heces**.

| Subgrupo | Tasa de sudoración L/h — media ± DE (mín–máx) |
|---|---|
| **Global** | **1,13 ± 0,58 (0,16 – 5,73)** |
| Varones | 1,18 ± 0,59 (0,19 – 5,73) |
| Mujeres | 0,82 ± 0,43 (0,16 – 2,72) |
| Juveniles (<18 a) | 0,85 ± 0,35 (0,20 – 2,16) |
| Adultos (≥18 a) | 1,20 ± 0,61 (0,16 – 5,73) |

- **Y el hallazgo que casi nadie cita — el «efecto deporte» casi desaparece al ajustar.**
  ANOVA crudo vs ANCOVA ajustado por sexo, edad, masa corporal, temperatura, humedad, estación,
  intensidad y duración:

| Deporte | ANOVA crudo | **ANCOVA ajustado** |
|---|---|---|
| Fútbol americano | 1,51 ± 0,70 | **1,04 ± 0,04** |
| Resistencia | 1,28 ± 0,57 | **1,18 ± 0,04** |
| Baloncesto | 0,95 ± 0,42 | 0,93 ± 0,04 |
| Fútbol | 0,94 ± 0,38 | 1,02 ± 0,05 |
| Béisbol | 0,83 ± 0,34 | 0,82 ± 0,05 |

  El rango entre deportes se comprime de **0,68 a 0,36 L/h**, y el fútbol americano —el más alto
  en crudo— cae **por debajo** de resistencia. *(Aritmética mía sobre la tabla.)* El «efecto
  deporte» era en buena parte efecto de **ambiente, equipación y carga**.
- **Conclusión textual de los autores:** «there was **considerable overall inter-individual
  variation** in sweating; thus **reinforcing the need for individual testing in athletes
  regardless of sport**».
- **Limitación que ellos mismos declaran:** «may be due to the **inability to include absolute
  workload** as a factor in our analysis» — les faltaba justo la variable de §1.1.
- **Cita:** Barnes KA, Anderson ML, Stofan JR, Dalrymple KJ, Reimel AJ, Roberts TJ, Randell RK,
  Ungaro CT, **Baker LB** (2019). J Sports Sci 37(20):2356–2366.
  DOI 10.1080/02640414.2019.1633159. *(Ojo: el primer autor es **Barnes**, no Baker.)*

**Normalizar por kilo no cierra el abanico:** 15,3 ± 6,8 **(3,3 – 69,7) mL/kg/h** en la muestra
previa (n = 506) — el rango relativo pasa de ~22× a **~21×**. **La idea de «L/h por kilo de
atleta» muere aquí.**
→ Baker LB, Barnes KA, Anderson ML, Passe DH, Stofan JR (2016). J Sports Sci 34(4):358–368.
DOI 10.1080/02640414.2015.1055291.

**Y hay un mecanismo anatómico que ninguna variable observable captura:** «glandular size
(volume) can vary by as much as **fivefold** between individuals».
→ Baker LB (2017). *Sweating Rate and Sweat Sodium Concentration in Athletes: A Review of
Methodology and Intra/Interindividual Variability.* Sports Med 47(Suppl 1):111–128.
DOI 10.1007/s40279-017-0691-5. Rango típico: «**0.5 to approximately 2.0 L/h**», y «>3.0 L/h but
this is relatively rare (**approximately 2 % of athletes**)».

### 1.4 Las ecuaciones de predicción: existen, están mejor de lo esperado, y **aun así no sirven**

Esta es la sección que decide el veredicto (a). Hay una escalera clara de degradación.

**a) La ecuación clásica y su modo de fallo documentado**

- La original de Shapiro: `msw (g·m⁻²·h⁻¹) = 27,9 · E_req · (E_max)^−0,455`. «OSE was developed
  for a **limited set** of environments, exposures times, and clothing systems» y «Recent
  evidence shows that OSE often **overpredicts fluid needs**».
- **⚠ NO VERIFICADO:** el artículo original de Shapiro 1982 **no se pudo recuperar** (editor con
  autenticación). La ecuación y esas frases están **citadas textualmente dentro del abstract de
  Gonzalez 2009**, que sí se recuperó. La referencia (Eur J Appl Physiol Occup Physiol
  48(1):83–96, DOI 10.1007/BF00421168) se localizó en PubMed, pero **el artículo no se ha leído**.
- **Que la versión clásica SOBREPREDIJERA las necesidades de líquido importa: su modo de fallo
  empuja en la dirección peligrosa.**

**b) Las ecuaciones corregidas (USARIEM, 2009)**

- `OSEC: msw = 147 · exp(0,0012 · OSE)` y `PW: msw = 147 + 1,527·E_req − 0,87·E_max`.
- **101 voluntarios** (80 H, 21 M, >500 obs), 15–46 °C, presión de vapor 0,27–4,45 kPa,
  **viento 0,4–2,5 m/s**, tasas metabólicas hasta 450 W/m², 2–8 h; validación cruzada en 21 H y
  9 M (>200 obs). **58 % y 65 % más precisas** que la original, **SEE < 100 g·m⁻²·h⁻¹**.
- **Cita:** Gonzalez RR, Cheuvront SN, Montain SJ, Goodman DA, Blanchard LA, Berglund LG,
  Sawka MN (2009). J Appl Physiol 107(2):379–388. DOI 10.1152/japplphysiol.00089.2009.

**c) La crítica desde dentro del mismo grupo (2007)**

- «Sweat prediction equations are often **used outside their boundaries** to estimate fluid
  requirements and generate guidance.» 39 voluntarios, 15 ensayos. «Sweating rate variance
  accounted for by SHAP and SHAP36 was **always high (r² > 0.70)**», **pero** «SHAP errors were
  **>0.125 L/h** during 2 and 8 h of exercise».
- **La lección: un R² > 0,70 no equivale a una predicción utilizable.** El error superaba el
  umbral de indiferencia que ellos mismos habían fijado a priori.
- **Cita:** Cheuvront SN, Montain SJ, Goodman DA, Blanchard L, Sawka MN (2007). Eur J Appl
  Physiol 101(2):215–224. DOI 10.1007/s00421-007-0492-x.

**d) El estado del arte (2024) — y el número que cierra la discusión**

Modelos **propietarios**; las fórmulas **no están publicadas**.

| | Ensayos | Sesgo medio | **IC 95 % (el error del individuo)** | Varianza explicada |
|---|---|---|---|---|
| **Interior**, cicloergómetro | 112 (67 sujetos) | 0,01 L/h | +0,25 / −0,22 L/h | **92 %** |
| **Interior**, tapiz | 171 (67 sujetos) | 0,02 L/h | +0,33 / −0,29 L/h | **78 %** |
| **Exterior**, correr | 182 | 0,03 L/h | **+0,44 / −0,38 L/h** | **77 %** |
| **Exterior**, bici | 158 | 0,02 L/h | **+0,45 / −0,42 L/h** | **60 %** |

- **Léase con cuidado:** el «error medio de 0,02–0,03 L/h» es el **sesgo del grupo**. **El error
  del individuo es el IC del 95 %: ±0,38 a ±0,45 L/h** → **±33 %** *(aritmética mía)* sobre
  1,2 L/h. A quien el modelo le diga «1,2 L/h» puede estar entre **0,8 y 1,65**.
- **Y el dato demoledor para una app:** «Substituting measured environmental variables with
  **subjective assessments** of climatic characteristics **reduced the variation** in observed
  sweating described by the running model **by up to ∼25 %**».
- **Citas:** Jay O, Périard JD, Hunt L, Ren H, Suh H, Gonzalez RR, Sawka MN (2024) *(interior)*
  J Appl Physiol 137(4):1014–1020. DOI 10.1152/japplphysiol.00829.2023 · Jay O, Périard JD,
  Clark B, Hunt L, Ren H, Suh H, Gonzalez RR, Sawka MN (2024) *(exterior)* J Appl Physiol
  136:1478–1487. DOI 10.1152/japplphysiol.00831.2023.

**e) La validación INDEPENDIENTE de esa calculadora (2025) — falla justo fuera de su dominio**

- 23 participantes (11 H, **12 M**), **calor seco (40 °C, 36 % HR)** y **calor húmedo (30 °C,
  81 % HR)**. «**SRC was found to underestimate fluid loss**»; sesgo de **0,296 ± 0,271 kg
  (0,268 ± 0,272 L/h)**, límites de acuerdo de −0,236 a +0,828 kg. **Infraestimación del ~22 %**
  *(aritmética mía)*.
- Los autores explican por qué: «the SRC has been validated in temperatures ranging from 23 °C
  to 40 °C and humidity levels between 14 % and 60 %. **Our conditions were therefore at the
  upper limits or outside these ranges**».
- **Cita:** Bandiera D, de Bardonnèche J, Margout-Jantac D, Dubois L, El Allaoui N, Rubio JSE,
  Aubin JC, Racinais S, Tessitore A, Pitsiladis Y (2025). Front Physiol.
  DOI 10.3389/fphys.2025.1717275.

> **🔴 El problema insalvable para una app:** el atleta **no ve** el límite del dominio, y el
> modelo **no avisa**. El verano de Madrid, Zaragoza o Sevilla está exactamente en las
> condiciones (>30 °C, humedad <30 %) donde el mejor modelo publicado se equivoca en un cuarto
> del volumen.

**f) Los modelos termofisiológicos clásicos, contra 780 exposiciones independientes**

- «Performance varied greatly with a **maximum R² value of 0.5**»; RMSE **4,9–10,4 g/min**
  (= **0,29–0,62 L/h**, *conversión mía*). «Even with optimized inputs, R² values were around
  0.5, meaning **only 50 % of the variance** ... was explained.» Y el fallo es **sistemático**:
  «underpredictions become larger at **higher metabolic rates**»; «this appears to be a
  **systematic limitation** rather than random noise».
- **Cita:** de Korver R, Kingma B, Havenith G, Kuklane K, Kenny GP, Meade RD, Frijns A (2025).
  Temperature. DOI 10.1080/23328940.2025.2508534.

**La escalera completa — el argumento del gate:**

| Contexto | Varianza explicada | **Sin explicar** |
|---|---|---|
| E_req **medido** por calorimetría directa, laboratorio | 88,5–93,0 % | 7–11 % |
| Modelo propietario, laboratorio | 92 % / 78 % | 8 % / 22 % |
| Modelo propietario, **exterior** | 77 % / 60 % | **23 % / 40 %** |
| Modelos termofisiológicos clásicos, datos independientes | ~50 % | **~50 %** |
| **Una app, con peso + zona + temperatura + humedad** | **más abajo aún** | — |

Cada paso que aleja el E_req de estar *medido* cuesta **10–20 puntos de varianza**. La app opera
**por debajo** del escalón más bajo: le faltan viento, radiación, ropa y potencia absoluta.

### 1.5 La variabilidad **dentro** del atleta: pequeña en laboratorio, **no tanto en campo**

Esta era la esperanza («medir una vez y ya»), y hay que matizarla.

- **En laboratorio, con protocolo controlado:** «From day-to-day, WBSR has been shown to vary by
  approximately **5–7 %**» (Baker 2017).
- **En campo, entrenando de verdad:** 13 atletas de resistencia, **una sesión por semana durante
  24 semanas**. «The variation in day-to-day sweat rate (**±7,9–11,7 %** from the individual's
  average)»; «estimations could differ by as much as **23,4 %** between the lowest compared to
  the highest sweat rate»; y la frase que cambia el protocolo: «**a single assessment may not
  accurately represent an individual's typical SR** even in similar environmental conditions».
  → Smith JW, Bello ML, Price FG (2021). Nutrients 13(6):1807. DOI 10.3390/nu13061807.
- **Fiabilidad inter-día formal:** «CVs for WBSL ranged between **6,0 ± 2,0 % and 33,5 ± 23,8 %**»;
  combinando cargas, **7,8 ± 1,8 %**.
  → Peel JS, McNarry MA, Heffernan SM, Nevola VR, Kilduff LP, Waldron M (2022). PLOS ONE
  17(12):e0278652. DOI 10.1371/journal.pone.0278652.
- **Umbral de significación práctica (Baker 2017):** un cambio **menor del ~5 %** entre dos tests
  es **ruido, no señal**.

> **El eje del veredicto, corregido.** Entre atletas la dispersión es de **36×**; dentro del
> atleta, **~8–12 % semana a semana en campo**. **Medir sigue ganando por goleada a estimar** —
> pero **una sola pesada no basta**.
>
> *(Aritmética mía, no publicada: con un CV de ~10 %, para un IC 95 % de ±10 % hacen falta
> ~4 sesiones; para ±5 %, ~15. **Ningún trabajo publicado prescribe un número mínimo.**)*

### 1.6 La pesada antes/después: el error real, con un ejemplo trabajado

**Afirmación:** el cambio de masa corporal **no es** el déficit de agua, y la diferencia puede ser
de **más de 3×**.

**El ejemplo trabajado de un maratoniano** (cifras textuales del artículo):

| Concepto | Valor |
|---|---|
| Lectura ingenua de la báscula | «a sweat loss of **4 litres** and dehydration equivalent to **4,3 %** of body mass» |
| − masa perdida por oxidación de sustratos | «about **550 g**» |
| + agua de oxidación generada | «about **420 ml**» |
| − pérdida por vía respiratoria | «about **400 ml**» |
| **= pérdida real de sudor** | «Sweat loss would therefore be about **3,47 litres**» |
| + agua liberada del glucógeno | «as much as a further **1200 ml**» |
| **= déficit hídrico EFECTIVO** | «the effective body water deficit would be **930 ml**» |

**La báscula sugiere 4,3 % de deshidratación; el déficit fisiológico real es ~1,3 % en un corredor
de 70 kg. Un factor de 3,2×.** *(Aritmética mía sobre las cifras del artículo.)*

- **Pérdida respiratoria:** de «0,2 ml·min⁻¹ at rest to about **3 ml·min⁻¹** during heavy
  exercise»; y — contraintuitivo — «the **ambient humidity** has a much greater effect on
  respiratory water losses than does the ambient temperature» (2,7 mL/min al 20 % de humedad vs
  0,8 mL/min al 80 %).
- **Agua de oxidación:** «1 g of carbohydrate ... 0,6 ml of water and ... 1 g of fat ... about
  1,13 ml».
- **⚠️ El término más grande de la corrección está EN DISPUTA.** La ratio de 3 g de agua por
  gramo de glucógeno viene de Olsson & Saltin 1970, pero el propio artículo recoge que «a
  subsequent study by Sherman et al. (1982) ... suggested that there was **no consistent
  association**» y que Richter et al. (1988) hallaron una **disminución** del agua muscular tras
  cargar glucógeno. De esa ratio dependen **1.200 de los 4.000 mL**.
- **Veredicto:** «Body mass change is **not always a reliable measure** of changes in hydration
  status»; «substantial loss of mass may occur **without an effective net negative fluid
  balance**».
- **Cita:** Maughan RJ, Shirreffs SM, Leiper JB (2007). J Sports Sci 25(7):797–804.
  DOI 10.1080/02640410600875143.
- **Contrapunto publicado:** hay una réplica formal que sostiene que el déficit efectivo es
  **mayor**: «our calculated effective body water loss is **substantially a greater loss** than
  originally supposed».
  → King RF, Cooke C, Carroll S, O'Hara J (2008). J Sports Sci 26(12):1361–1363.
  DOI 10.1080/02640410802192768. **La aritmética exacta sigue en disputa entre grupos.**

**Errores de método cuantificados** (Baker 2017): sudor atrapado en la ropa → **infraestimación
del 8–10 %**; orina no descontada → **sobreestimación del 16 % (calor) o 37 % (frío)**;
respiración + masa metabólica → **sobreestimación del 9 % (calor) o 20 % (frío)**.

> **En frío los errores se duplican.** El método de la pesada es **peor** justo en las condiciones
> donde uno pensaría que hidratarse importa menos.

**Y el aviso de campo que va con esto:** en Ironman se ha medido una pérdida de **−4,9 ± 1,7 %**
del peso **mientras el volumen plasmático y el sodio sérico SUBÍAN**. Conclusión textual: «Body
weight was **not an accurate 'absolute' surrogate of fluid balance** homeostasis during prolonged
endurance exercise.»
→ Hew-Butler T, et al. (2007), Ironman de Sudáfrica, n = 181. PMID 17414479.

### 1.7 Natación: **sí hay un dato**, y desmonta una cifra que circula

- **Evidencia:** 17 nadadores de nivel nacional, 2 sesiones de 105 min, aire a 36 °C y **agua a
  27,4 °C**. «Mean sweat-volume loss was **548 ± 243 ml**, and mean sweat rate was **0,31 ± 0,1
  L/hr**»; «Mean body-mass loss was 0,10 ± 0,50 kg, equivalent to **0,1 % ± 0,7 %
  dehydration**».
- **Certeza: MODERADA** (n = 17, una piscina, una temperatura de agua).
- **Cita:** Maughan RJ, Dargavel LA, Hares R, Shirreffs SM (2009). Int J Sport Nutr Exerc Metab
  19(6):598–606. DOI 10.1123/ijsnem.19.6.598.

> **⚠️ MITO POPULAR desmontado: «los nadadores sudan 0,9 L/h».** Se atribuye a Henkin SD,
> Sehl PL, Meyer F (2010), IJSPP 5(3):359–366, DOI 10.1123/ijspp.5.3.359. Es una cita mala **en
> dos sentidos**: (1) los sujetos **pedalearon en cámara caliente** (32 °C, 40 % HR, 30 min),
> **no nadaron**; y (2) la cifra es **volumen en litros**, no L/h — «The sweat volume, in
> **liters**, of swimmers (0,9 ± 0,3) was lower than that of runners (1,5 ± 0,2)».

*Esto mejora lo que el proyecto tenía registrado como «natación: cero evidencia». Hay un dato de
campo, y apunta a que el sudor en piscina es marginal.*

### 1.8 Sexo y edad: el efecto se disuelve al ajustar

- **Sexo — DISPUTADO, y los dos lados son del mismo grupo.** Barnes 2019, tras ANCOVA: varones
  **1,12 ± 0,02** vs mujeres **0,87 ± 0,04** L/h. Pero los autores avisan: «This finding is **in
  contrast to that of previous studies** (Baker et al., 2016), but **may be due to the inability
  to include absolute workload**». Jay 2024 (interior): «their values **did not differ** from
  those expected for males».
- **Edad — se disuelve:** «After accounting for covariates, the age group differences were **no
  longer significant**, suggesting that factors such as **body mass** ... may be more
  influential» (Barnes 2019).

---

## 2. Cuánto beber: las posiciones oficiales, y dónde discrepan

### 2.1 **DOCTRINA (ACSM 2007).** La posición vigente tiene 19 años y **se niega a dar un horario**

- **Estado:** verificado en el listado oficial de position stands del ACSM: sigue figurando con
  año **2007**, y **no existe ninguno posterior sobre hidratación**.
- **Lo que sí prescribe:**

| Momento | Cita textual |
|---|---|
| Prehidratación | «~**5–7 mL·kg⁻¹** ... at least **4 h** before the exercise task» |
| Si no orina / orina oscura | «another ~**3–5 mL·kg⁻¹** about **2 h** before» |
| Sodio previo | «beverages with sodium (**20–50 mEq·L⁻¹**)» |
| Durante | «customized fluid replacement programs that prevent excessive (**>2 % body weight reductions**) dehydration» |
| Composición de bebida | «~**20–30 meq·L⁻¹ sodium** ... ~2–5 meq·L⁻¹ potassium and ~5–10 % carbohydrate» *(atribuido por el ACSM al Institute of Medicine, no derivado por el ACSM)* |
| Hidratos | «~**30–60 g·h⁻¹**»; concentración «should **not exceed 8 %**» |
| Después | «~**1,5 L** of fluid for each kilogram of body weight lost» |

- **🔴 El punto que casi todo el mundo cita mal.** El ACSM 2007 **no prescribe un volumen por
  hora**. Dice literalmente: «**It is difficult to recommend a specific fluid and electrolyte
  replacement schedule**». Y la cifra de **0,4–0,8 L/h** que se le atribuye aparece como
  observación **descriptiva y explícitamente *ad libitum***: «A possible starting point suggested
  for marathon runners ... is they drink **ad libitum** from **0,4 to 0,8 L·h⁻¹**».
- Y manda individualizar **por pesada, no por test de sudor**: «**Individual sweat rates can be
  estimated by measuring body weight before and after exercise**».
- **Cita:** American College of Sports Medicine; Sawka MN, Burke LM, Eichner ER, Maughan RJ,
  Montain SJ, Stachenfeld NS (2007). Med Sci Sports Exerc 39(2):377–390.
  DOI 10.1249/mss.0b013e31802ca597.

**El contraste histórico, que es lo que de verdad cambió.** El position stand de 1996 decía
literalmente **«consume the maximal amount that can be tolerated»**. Ese es el consejo que murió.
→ Convertino VA, et al. (1996). Med Sci Sports Exerc 28(1):i–vii.

### 2.2 Las demás posiciones, con sus números

**AND / Dietitians of Canada / ACSM (2016):** antes, «**5–10 ml/kg** BW in the **2 to 4 hours**
before»; durante, «the total body fluid deficit is limited to **<2 % BW**» y «typically achieve
an intake of **0,4 to 0,8 L/h**»; sodio cuando hay «high sweat rates (**>1,2 L/h**)», sudor
salado, o ejercicio **>2 h**; después, «**125 %–150 %**». Sobre la sed: «usually a **good
indication of the need to drink** but **not that the athlete is dehydrated**».
→ Thomas DT, Erdman KA, Burke LM (2016). Med Sci Sports Exerc 48(3):543–568,
DOI 10.1249/MSS.0000000000000852 (y J Acad Nutr Diet 116(3):501–528, DOI 10.1016/j.jand.2015.12.006).

> ⚠️ **MITO POPULAR: «el ACSM recomienda 300–600 mg de sodio/hora».** Se buscó **la palabra
> "sodium" junto a "mg" en las 48 páginas del documento primario de 2016: cero resultados.**
> Esa cifra solo aparece en páginas comerciales. **Quien la atribuya al ACSM está citando mal.**

**COI/IOC (2010):** «drink sufficient fluid during exercise to **limit dehydration to less than
about 2 %** of body mass»; «Athletes should **not drink so much that they gain weight** during
exercise»; sodio «when exercise lasts more than about **2 hours**».
→ J Sports Sci 29(Suppl 1):S3–S4. DOI 10.1080/02640414.2011.619349.

**COI/IOC en calor (2023):** base diaria «**6 mL** of fluid per kg of body mass every 2–3 hour», o
«**2 L per day plus 1–2 L per hour of exercise plus 1 L for each 5 °C** increase above 21,5 °C»;
sodio «**0,5–0,7 g/L** ... when exercising **>1 hour**», hasta 1,5 g/L en propensos a calambres;
bebidas «**cool (10 °C–15 °C)**»; recuperación «**100 %–120 %**». Y el objetivo: «hydration should
**not aim to fully compensate** for the sweat loss ... but rather to **limit the level of
dehydration**», «**without increasing body weight** during the event».
→ Racinais S, Hosokawa Y, Akama T, et al. (2023). Br J Sports Med 57(1):8–25.
DOI 10.1136/bjsports-2022-105942.

**Sports Dietitians Australia (2020):** precarga de sodio «**20–40 mg/kg BM, with 10 ml/kg BM
fluid) 1–2 hr prior**»; glicerol «**1,2–1,4 g/kg fat-free mass** ... in the 90- to 180-min
pre-event, in conjunction with **25 ml/kg FFM fluid**»; bebidas frías «<22 °C», heladas «<10 °C».
→ McCubbin AJ, et al. (2020). Int J Sport Nutr Exerc Metab 30(1):83–98.
DOI 10.1123/ijsnem.2019-0300.

**ISSN — hallazgo negativo verificado:** **no existe un position stand del ISSN dedicado a
hidratación, sodio o electrolitos** (búsqueda por título en Europe PMC, 2022–2026: 10 resultados,
ninguno del tema). El que sí da números es el de ultramaratón: «Fluid volumes of **450–750
mL·h⁻¹** (~150–250 mL every 20 min) are recommended during racing» y sodio «**>575 mg·L⁻¹**». Y
acota la sed: «Drinking-to-thirst is an acknowledged means of maintaining hydration during
**short-duration exercise (<90 min)**, when environmental conditions are **cool**, and/or when
exercise intensity is **low**».
→ Tiller NB, Roberts JD, Beasley L, et al. (2019). J Int Soc Sports Nutr 16:50.
DOI 10.1186/s12970-019-0312-9.

### 2.3 **DOCTRINA (consenso de hiponatremia).** Rangos fijos **no**; guía cuantitativa **sí**

Esta distinción es la clave operativa de todo el informe.

- **Lo que prohíbe:** «Because fluid losses through sweat and urine are highly dynamic and
  variable across individuals ..., **recommending fixed ranges of fluid intake is not
  appropriate**. The most individualized hydration strategy ... is to **drink fluids when
  thirsty**.»
- **Lo que NO prohíbe — y es el hueco que la app puede ocupar:** «**Athletes who seek more
  quantitative guidance are encouraged to weigh themselves before and after training to assess
  their sweating rates and fluid replacement needs.**» Y: «The presence of weight gain is
  positive indicator that fluid intake has been in excess of fluid losses and **water overload is
  present**.»
- **La recomendación formal, con su grado:** «using the innate thirst mechanism to guide fluid
  consumption is a strategy that should limit drinking in excess» — **Grade 1C** = recomendación
  **fuerte** con evidencia de **baja** calidad.
- **Su lectura histórica, la frase más citable del corpus:** «this advice has fostered the
  **misconception that thirst is a poor guide** to fluid replacement and has **facilitated
  inadvertent overdrinking** and pathological dilutional EAH».
- **Honestidad del propio panel:** su Tabla 8 documenta **casos de EAH sintomática en atletas
  que bebían *ad libitum* o a la sed**. **La sed no es infalible.**
- **Y responsabiliza al emisor del consejo:** «Drinking advice distributed to participants by
  sponsors **should be reviewed by and approved by the event medical team**.»
- **La etiología es lo único con Grade 1A:** «The primary etiology and pathophysiological
  mechanism underlying EAH—**and all known fatalities**—is the **overconsumption of hypotonic
  fluids** relative to exchangeable sodium in likely combination with non-osmotic AVP secretion.»
- **Citas:** Hew-Butler T, Rosner MH, Fowkes-Godek S, Dugas JP, Hoffman MD, Lewis DP, Maughan RJ,
  Miller KC, Montain SJ, Rehrer NJ, Roberts WO, Rogers IR, Siegel AJ, Stuempfle KJ, Winger JM,
  Verbalis JG (2015). Clin J Sport Med 25(4):303–320. DOI 10.1097/JSM.0000000000000221 (versión
  gemela: Br J Sports Med 49:1432–1446, DOI 10.1136/bjsports-2015-095004) · Hew-Butler T, Loi V,
  Pani A, Rosner MH (2017). Front Med 4:21. DOI 10.3389/fmed.2017.00021.
- ⚠️ **COI del propio consenso:** «We thank **CrossFit, Inc** for support of this consensus
  conference.»

### 2.4 🔴 La discrepancia frontal entre organismos: **la sed sola NO es consenso**

- **La NATA dice lo contrario, y sin ambigüedad:** «consuming fluids according to **thirst alone
  does not maximize performance**»; «for competitive athletes striving to maximize performance,
  using a **'drink when thirsty' strategy may compromise performance**»; «in temperate and hot
  environments, performance is decreased when hypohydration is greater than **2 % body mass**».
- **Pero la misma NATA:** «**hyperhydration provides no performance benefits** during endurance
  activity and **increases the risk of EAH**»; «**If athletes do not know their individual sweat
  rates, drinking to thirst during activity most likely represents a safe strategy to prevent
  overdrinking**»; «individualized fluid-maintenance recommendations need to be considered.
  **Strength of Recommendation (SOR): A**».
- **Cita:** McDermott BP, Anderson SA, Armstrong LE, Casa DJ, Cheuvront SN, Cooper L, Kenney WL,
  O'Connor FG, Roberts WO (2017). J Athl Train 52(9):877–895. DOI 10.4085/1062-6050-52.9.02.

**El mapa completo hoy:**

| Organismo | Postura | Fuerza |
|---|---|---|
| **Consenso EAH 2015** | **Pro-sed explícito** | Grade 1C (fuerte, evidencia baja) |
| ACSM 2007 | Individualizado; techo del 2 %; *ad libitum* 0,4–0,8 L/h como punto de partida | Position stand |
| AND/DC/ACSM 2016 | Individualizado, 0,4–0,8 L/h; sed «buena indicación» pero no de deshidratación | Position statement |
| **COI 2023** | **Neutral declarado** | Consenso Delphi |
| SDA 2020 | **Advierte que la sed no garantiza** evitar la sobreingesta | Position statement |
| ISSN 2019 (ultra) | **Volumen pautado 450–750 mL/h**; sed solo <90 min / frío / baja intensidad | Position stand |
| **NATA 2017** | **Anti-sed para competición**, pero pro-sed **por defecto si no hay medida** | Position statement |

- **La línea de fractura no es cronológica: es de misión.** Los documentos centrados en
  **seguridad** (EAH) empujan hacia la sed; los centrados en **rendimiento** (NATA, ISSN) hacia el
  plan. COI y SDA se quedan en medio **a propósito**.
- **El COI lo dice explícitamente:** «while there is a **debate** regarding the need to follow a
  hydration plan versus drinking to thirst, the vast majority of elite athletes have a hydration
  strategy based on **personal experience**»; e «Irrespective of being thirst driven or
  preplanned, any hydration strategy needs to be **practised at training**».

> **Corrección a mi propio borrador.** Mi primera versión presentaba «beber a la sed» como
> consenso emergente. **No lo es.** Lo que es consenso es que murió el «bebe todo lo que puedas».
> Presentarlo como cerrado habría sido el mismo error que este proyecto ya cometió con las
> reglas de ritmo por calor.

### 2.5 Beber a la sed vs beber programado: **empate**, con la sed bebiendo la mitad

- **Evidencia:** meta-análisis de ensayos cruzados. 7 publicaciones, 8 estimaciones,
  **82 sujetos**, corriendo y en bici. **28 ± 6 °C**, 81 ± 12 % FCmáx, **96 ± 25 min**. Ingesta:
  programada **1.073 ± 247 mL/h** vs a la sed **505 ± 156 mL/h**. Masa: −1,0 ± 0,5 % vs
  **−2,1 ± 0,7 %**. La sed **mejoró** el rendimiento **0,98 ± 0,44 %** (IC 95 % 0,11–1,84), que
  los autores califican de «**likely trivial**».
- **Contraejemplo:** en 10 ciclistas de élite **aclimatados** a 31,6 °C sobre 30 km, la pauta
  ganó **5,1 ± 4,8 %** en el tercer bloque (P < 0,05).
  → Bardis CN, et al. (2017). Med Sci Sports Exerc 49:1244–1251.
- **Certeza: MODERADA.** n = 82; criterio de elegibilidad «exercise lasting **≥ 1 h**».
- **Cita:** Goulet EDB, Hoffman MD (2019). Sports Med 49(2):221–232.
  DOI 10.1007/s40279-018-01051-z.

### 2.6 El umbral del 2 %: **DISPUTADO**, y el diseño predice el resultado

**Lado A — «no importa hasta el 4 %»:**

- 5 artículos, 13 estimaciones, **39 sujetos**, bici, 26,0 ± 6,7 °C, 86 ± 34 min. Con
  deshidratación del 2,20 ± 1,0 %: **+0,06 ± 2,72 % (P = 0,94)**. Beber a la sed superó a beber
  por debajo en **+5,2 ± 4,6 % (P = 0,01)** y a beber por encima en +2,4 ± 5,0 % (**P = 0,40,
  n.s.**). → Goulet EDB (2011). BJSM 45(14):1149–1156. DOI 10.1136/bjsm.2010.077966.
- 15 artículos, 28 estimaciones, **122 sujetos**. Con contrarreloj la deshidratación **mejoró**
  0,09 ± 2,60 % (P = 0,9); con intensidad fijada **empeoró** 1,91 ± 1,53 % (P < 0,05). Textual:
  «The **2 % bodyweight loss rule has been established from findings of studies using NEV
  exercise protocols** and does not apply to out-of-doors exercise conditions.»
  → Goulet EDB (2013). BJSM 47(11):679–686. DOI 10.1136/bjsports-2012-090958.
- Ensayo **cegado con viento realista**: 10 ciclistas, contrarreloj de 25 km a **33 °C, 40 % HR,
  viento 32 km/h**, reinfusión salina. Solo la temperatura rectal difirió más allá del km 17;
  «performance, physiological and perceptual variables were **not different**». **Su aportación
  real no es el cegamiento sino el viento:** los estudios que sostienen las guías se hicieron «in
  relatively **windless** environments (ie, wind speed <12,9 km/h)».
  → Wall BA, Watson G, Peiffer JJ, Abbiss CR, Siegel R, Laursen PB (2015). BJSM 49(16):1077–1083.
  DOI 10.1136/bjsports-2013-092417.

**Lado B — «sí importa»:**

- «hypohydration of **>2 % body mass impairs endurance cycling performance, even when subjects
  are blinded**» — con la condición «**at least when no/little fluid is ingested**».
  → James LJ, Funnell MP, James RM, Mears SA (2019). Sports Med 49(Suppl 2):103–114.
  DOI 10.1007/s40279-019-01188-5.
- 11 ciclistas, **180 min a 90 % del LT1 a 32 °C / 50 % HR** + contrarreloj, 60 % vs 80 % de
  reposición **con el sodio sérico igualado a propósito**. La contrarreloj fue **8 ± 10 % más
  rápida** con el 80 % (**P = 0,02**), sin diferencias en S[Na⁺].
  → Sage SA, Smaira FI, Aldous JWF, Morris MG, **Blow A, Tye J**, Newell ML (2026). Eur J Appl
  Physiol 126(8):4295–4309. DOI 10.1007/s00421-026-06245-2.
  ⚠️ **COI: Precision Fuel and Hydration.** Y la DE del efecto (±10 %) supera al efecto (8 %):
  hubo atletas **más lentos** bebiendo más.

**Lo que explica la disputa — tres ejes:**

1. **Cegamiento por vía no oral.** Ambos bandos ciegan por **vía intravenosa** (Wall) o **sonda
   gástrica** (James). Las dos **eluden la boca** y anulan la señalización orofaríngea. Responden
   «¿importa el agua corporal?», **no** «¿importa beber?».
2. **Impuesta antes vs progresiva durante.** El corpus clásico deshidrata **antes** (sauna,
   diurético), lo que introduce incomodidad y falta de familiaridad. En deshidratación
   **progresiva**, el 2 % solo se alcanza cerca del final.
3. **Viento.** Sin viento realista la evaporación está artificialmente penalizada.

**Y el punto ciego que reconoce la propia SDA:** «these studies generally compare protocols
involving **complete fluid replacement to those where no or minimal fluid is provided** and
therefore **cannot establish a dose–response relationship**». **No existe curva dosis-respuesta.**

**Veredicto sobre el 2 %:**

- **CONSENSO SÓLIDO:** por encima del **3–5 %** el rendimiento aeróbico cae.
- **DISPUTADO:** que el 2 % sea un umbral con significado fisiológico.
- **CONSENSO EMERGENTE Y SÓLIDO:** el 2 % funciona como **techo de seguridad**, no como objetivo.
  Es cómo lo redactan el COI 2010 («**limit** dehydration to less than about 2 %») y el ACSM 2007
  («**prevent excessive**»). **Ambos lo formulan como techo, no como diana.**

### 2.7 Umbral de duración: **SÍ EXISTE, y hay números** (esto corrige mi borrador)

Mi primera versión marcó esto como AUSENTE. **Estaba mal:** hay un meta-análisis dedicado.

| Duración e intensidad | Efecto textual |
|---|---|
| **1 h, alta intensidad** | beber 0,15–0,34 mL/kg/min «is associated with **reductions** in ECP» |
| **>1 a ≤2 h, moderada** | «a gain in performance of **at least 2 %** ... at **0,15–0,20 mL/kg/min**» |
| **>2 h, moderada** | «consuming fluid **ad libitum** or at 0,14–0,27 mL/kg/min should improve performance by **at least 3 %**» |

- **Léase el primer renglón dos veces: por debajo de ~1 h a alta intensidad, beber no solo no
  ayuda — se asocia a REDUCCIONES.** Y a partir de 2 h el propio meta-análisis pone *ad libitum*
  **al mismo nivel** que la pauta.
- **Certeza: MODERADA** (meta-análisis, solo ciclismo).
- **Cita:** Holland JJ, Skinner TL, Irwin CG, Leveritt MD, Goulet EDB (2017). Sports Med
  47(11):2269–2284. DOI 10.1007/s40279-017-0739-6.

**Convergencia de tres fuentes independientes:**

- **ACSM 1996:** «During exercise lasting **less than 1 h**, there is **little evidence** of
  physiological or physical performance differences between consuming a carbohydrate-electrolyte
  drink and plain water.»
- **ISSN 2019:** la sed basta en «**<90 min**», frío, o baja intensidad.
- **Holland 2017:** el beneficio **empieza por encima de 1 h**.

> **Esto sí es accionable y de bajo riesgo: por debajo de ~60 minutos, la app no debe decir nada
> sobre hidratación.** No es una omisión: es lo que respalda la evidencia.

---

## 3. El riesgo de equivocarse en cada dirección

### 3.1 La hiponatremia en carrera popular está **medida**, y no es rara

- 766 inscritos en el maratón de Boston de 2002; **488 (64 %)** dieron muestra. **13 % con
  hiponatremia** (≤ 135 mmol/L), **0,6 % crítica** (≤ 120). Multivariante: ganancia de peso
  **OR 4,2** (IC 2,2–8,2); **> 4:00 h** vs < 3:30, **OR 7,4** (IC 2,9–23,1); extremos de IMC.
- **El desmentido dentro del mismo estudio:** «**female sex, composition of fluids ingested, and
  use of nonsteroidal antiinflammatory drugs were not**» asociados en multivariante — aunque el
  sexo femenino **sí** aparecía en univariante. **Repetir «las mujeres tienen más riesgo» citando
  a Almond es citar mal a Almond.**
- **Cita:** Almond CSD, Shin AY, Fortescue EB, Mannix RC, Wypij D, Binstadt BA, Duncan CN,
  Olson DP, Salerno AE, Newburger JW, Greenes DS (2005). N Engl J Med 352(15):1550–1556.
  DOI 10.1056/NEJMoa043901.

**Prevalencia en otros eventos** (Hew-Butler 2017, textual): «33 % of 10 rugby players ...,
**70 % of 30 elite junior rowers** during an extended training period, **11 % of 1.089 Ironman
triathletes** tested post-race, 6 % of 33 endurance cyclists, **67 % of 15 ultramarathon
runners** testing during the race, 5 % of 161 marathon and half-marathon runners tested pre-race,
and 8 % of 192 ... post-race».

**En maratón, con revisión sistemática:** «the prevalence of EAH in marathon runners ranges from
**<1 to 22 %**», con media **8,2 ± 7,9 %**.
→ Klingert M, Nikolaidis PT, Weiss K, Thuany M, Chlíbková D, Knechtle B (2022). J Clin Med
11:6775. DOI 10.3390/jcm11226775.

**Y la jerarquía que importa:** «Symptomatic EAH is **rare** and occurs with considerably less
frequency than asymptomatic EAH» (consenso 2015). La incidencia **clínica** (los que llegan al
puesto médico) fue de **21 corredores, 0,31 % de los inscritos ≈ 3,1 por 1.000** en el maratón de
Houston (Hew TD, Chorley JN, Cianca JC, Divine JG, 2003. Clin J Sport Med 13:41–47).

> ⚠️ **Y un aviso estadístico del propio consenso que casi nadie cita:** «up to **5 % of all
> athletes tested would fall outside of the normal range** for [Na+], with half of those
> (**2,5 %**) falling in the range of asymptomatic EAH values». Parte de la «EAH asintomática»
> **es simplemente el rango de referencia del laboratorio**.

### 3.2 La revisión de campo más reciente: **220 casos**, y el triatlón sale bien parado

- 1.516 títulos cribados, 345 textos revisados, **56 estudios de campo** con **220 casos** en
  siete actividades de 5 a 29,5 h. Textual:
  - «a **greater percentage, not the absolute number**, of women experienced EAH than men»;
  - «out of 220 reported cases, **none were asymptomatic when [Na+] was <130 mmol·L⁻¹**»;
  - «the absolute value of [Na+] is **not a reliable predictive index** of clinical severity»;
  - «**running or hiking resulted in far more EAH cases** ... **than cycling, swimming, and
    triathlon events**».
- **⚠️ COI:** Casa declara honorarios de Gatorade.
- **Cita:** Armstrong LE, McDermott BP, Young SL, Casa DJ (2025). Open Access J Sports Med
  16:159–177. DOI 10.2147/OAJSM.S556848.

### 3.3 Muertes: la comparación honesta, con la cifra **ahora verificada en primaria**

> **CORRECCIÓN a mi borrador anterior:** marqué «14 muertes» como no verificado. **Sí está en el
> documento primario.** Texto del consenso de 2015: «complications associated with EAH have led
> to **at least 14 athlete related deaths since 1981**».

- **Muertes por EAH:** ≥ **14** en todos los deportes del mundo desde 1981. Incluye «the deaths of
  **3 US high school football players** between 2008 and 2014» sobre «approximately 7,5 million
  American high school football player-years», y — relevante para nosotros — «a **25 year old
  male police officer** participating in a **19-km bicycle training ride**»: **muerte en
  entrenamiento, no en competición**.
  ⚠️ **Matiz epistémico obligatorio:** Hew-Butler 2017 enumera casos con la fórmula «EAH deaths
  have been **confirmed in the lay press**». El «≥14» del consenso es más sólido, pero su base
  documental es **mixta**.
- **Muertes por golpe de calor por esfuerzo (EHS):** «Between 1995 and 2019, **67 EHS deaths**
  were recorded in the USA, 48 in high school students, 14 in college athletes...» ⚠️ *(cifra
  secundaria: Périard 2022 citando a Kucera 2020; no fui a la fuente original.)* Y añaden: «this
  is likely an **underestimation**».
  → Périard JD, DeGroot D, Jay O (2022). Exp Physiol. DOI 10.1113/EP090686.
- **La comparación cabeza a cabeza en carrera popular:** 137.580 corredores, Tel Aviv, 2007–2013:
  «there were only **2 serious cardiac events** ... neither of which were fatal»; «there were
  **21 serious cases of heat stroke, including 2 that were fatal and 12 that were life
  threatening**»; «for every serious cardiac adverse event, there were **10 serious events
  related to heat stroke**». **No reportan ningún caso de EAH con riesgo vital en esa cohorte.**
  → Yankelson L, Sadeh B, Gershovitz L, et al. (2014). J Am Coll Cardiol 64:463–469.
  DOI 10.1016/j.jacc.2014.05.025.

**En volumen bruto de mortalidad deportiva, el calor gana con claridad.**

**Pero la mortalidad de ambos depende del tratamiento in situ, no de la bebida:** «Timely (less
than 30 minutes from the time of collapse) **CWI therapy was associated with a 0 % fatality rate
in more than 2000 EHS patients**» (NATA, Casa DJ et al. 2015, J Athl Train 50:986–1000,
DOI 10.4085/1062-6050-50.9.07); y en Falmouth «**454 EHS cases resulting in 100 % survival**»
(Stearns RL et al. 2024, J Athl Train 59:304–309).

**Y el error clínico más letal es confundirlos:** «EAH most commonly has **overlapping signs and
symptoms** with heat exhaustion and exertional heat stroke. **Failure in this regard is a
recognized cause of worsened morbidity and mortality**.»
→ Bennett BL, Hew-Butler T, Rosner MH, Myers T, Lipman GS (2020). Wilderness Environ Med
31:50–62. DOI 10.1016/j.wem.2019.11.003.

### 3.4 🔴 La asimetría que decide el diseño — y **no** es el recuento de cadáveres

> **Empujar a beber más no compra ninguna protección frente al golpe de calor, y sí crea riesgo
> real de hiponatremia.**

Los dos brazos, verificados:

- **Beber de más NO previene el EHS:** «Excessive fluid replacement that goes beyond thirst **has
  not been shown to decrease** the development of fatigue, muscle cramping or **exertional heat
  stroke**» (Hew-Butler 2017); y «may not prevent muscle cramps or exertional heatstroke and **in
  rare cases may even be associative**» (consenso 2015).
- **La deshidratación probablemente NO causa el EHS:** «the role of dehydration in many EHS cases
  is **unclear**. **Dehydration was not found to be a contributing factor in 83 % of military EHS
  cases**»; y «marked dehydration (~5 % body mass loss) has been reported in endurance runners
  competing in warm/humid climates **without ill effects**».
  → Lee JKW, Tan B, Ogden HB, Chapman S, Sawka MN (2022). Exp Physiol. DOI 10.1113/EP090149.
  Y Périard 2022: «traditional risk factors were **entirely absent from almost half the cases**».
- **Beber de más SÍ causa EAH, con el grado de evidencia máximo (1A).**
- **El caso que cierra el argumento:** un soldado murió en una **marcha de entrenamiento de
  50 km** con **las dos cosas a la vez**. El título del artículo es literal: *«high rates of
  fluid intake during exercise **caused rather than prevented** a fatal outcome»*.
  → Nolte HW, Hew-Butler T, Noakes TD, Duvenage CS (2015). Phys Sportsmed 43(1):93–98.
  DOI 10.1080/00913847.2015.1001714.

**Y una asimetría estructural que ordena todo el problema:** «The **higher rate of EHS incidence
in shorter races** stems from runners maintaining a **faster running speed and rate of metabolic
heat production**» (Périard 2022). **El EHS es enfermedad de carrera corta e intensa; la EAH, de
carrera larga y lenta (>4 h). Casi no se solapan en la misma persona.**

### 3.5 El contexto puede invertir la dirección del riesgo

- **En desierto, con líquido escaso, manda la deshidratación:** ultra de 250 km por etapas,
  128 corredores — «the cumulative incidence of **hypernatremia was 3 times greater than that of
  EAH**» (52,3 % vs 14,8 %). Sin muertes reportadas.
  → Krabak BJ, Lipman GS, Waite BL, Rundell SD (2017). Wilderness Environ Med 28:291–298.
  DOI 10.1016/j.wem.2017.05.008.
- **Y el consenso de calor no compra la doctrina de la sed sin condiciones:** «drinking to thirst
  often results in body water deficits that may **exceed 2–3 %** of body mass when sweat rates
  are high»; «drinking to thirst **may be appropriate in many settings, but not** in circumstances
  where severe dehydration is expected (e.g., an **Ironman triathlon**)». Aun así concluye:
  «**recreational athletes involved in prolonged exercise should be cautious not to overhydrate**».
  → Racinais S, Alonso JM, Coutts AJ, et al. (2015). Sports Med 45:925–938.
  DOI 10.1007/s40279-015-0343-6.

### 3.6 🔴 Hay una advertencia publicada dirigida **exactamente** a lo que haría una app

- **El estudio dedicado:** 141 webs analizadas. «fluid consumption during exercise should be based
  upon **thirst (7,3 % of 110)**» — solo el 7,3 % lo decía. «Comparison of website information
  from **medical or scientific sources** with that from other sources revealed **no
  differences**» — las webs «médicas» no eran mejores. «Prevalent **misinformation on the
  Internet** about hydration needs during exercise ... **fosters overhydration**.»
  → Hoffman MD, Bross TL III, Hamilton RT (2016). *Are we being drowned by overhydration advice
  on the Internet?* Phys Sportsmed 44:343–348. DOI 10.1080/00913847.2016.1222853.
- **Y el modo de fallo, textual, en la Tabla 7 del consenso** (41 casos de EAH sintomática con el
  motivo declarado): «Runners as a group are taught to **'push fluids'**»; «Athletes are
  instructed to **drink more than their thirst dictates**»; y un excursionista que bebió en exceso
  «because he believed that **drinking water copiously would decrease his risk of heat
  illness**». **Ese es exactamente el modo de fallo que una app puede inducir.**

### 3.7 La palanca que SÍ funcionó, y es de producto, no de fisiología

**Misma carrera, mismo grupo investigador: EAH del 18 % (1997) al 1,8 % (2004).** La intervención:
«A **prerace education program** on appropriate fluid intake was undertaken. **The number of
support stations was decreased to reduce the availability of fluid.**»
→ Speedy DB, et al. (1999) Med Sci Sports Exerc, y (2000) Clin J Sport Med. Ironman de Nueva
Zelanda. Corroborado por el consenso 2015 para un Ironman: «an education program ... coupled with
decreasing the number of fluid stations ... **reduced the incidence of EAH**».

> **Un factor 10 de reducción, conseguido con información y logística.** Es el precedente más
> relevante para lo que una app puede aportar de verdad.

---

## 4. Sodio y electrolitos

### 4.1 El rango entre atletas, y el techo de lo predecible

- **Rango verificado:** antebrazo **43,6 ± 18,2 (12,6 – 104,8) mmol/L**; cuerpo entero predicho
  **35,9 ± 10,4 (18,2 – 70,8)** (Baker 2016, n = 506). Factor **8,3×** en medida directa.
  Otro censo independiente (n = 696): rango **17–92 mmol/L**, factor 5,4×
  (Ranchordas M, et al. 2017, J Int Soc Sports Nutr 14:40, DOI 10.1186/s12970-017-0197-4).
- **Referencia canónica:** «Local sweat [Na+] typically ranges from approximately **10 to
  approximately 90 mmol/L**»; cuerpo entero **~10–70** (Baker 2017). ACSM 2007: «averages
  ~**35 mEq·L⁻¹** (range **10–70**)».
- Tasa de pérdida de sodio en resistencia: **51,7 ± 27,8 mmol/h** (Barnes 2019).
- **Certeza: CONSENSO SÓLIDO** para el rango.

> **Inferencia mía (masa molar del Na = 22,99 g/mol).** 51,7 mmol/h ≈ **1.190 mg de sodio/h** de
> media, DE ±640 mg/h → **±1 DE va de ~550 a ~1.830 mg/h**.

### 4.2 🔴 El techo de lo predecible: **17–23 % de la varianza**

- **Evidencia:** **1.944 pruebas de sudor**. «the models accounted for **17 %–23 % of the
  variation** in whole body sweat [Na+]»; «There were **no significant effects** of age group,
  race/ethnicity, relative humidity, exercise duration, pre-exercise urine specific gravity,
  exercise fluid balance, or **dietary or exercise sodium intake**»; los únicos supervivientes
  fueron «**energy expenditure and season of the year** (proxy for heat acclimatization)».
- **Certeza: ALTA** (n enorme, del propio grupo que vende la técnica).
- **Cita:** Baker LB, et al. (2022). J Appl Physiol. PMID 36227164.

> **Todos los factores medibles juntos explican el 17–23 %. El 77–83 % restante no lo explica
> nada observable.** Esto tumba de raíz cualquier modelo predictivo de sodio basado en
> características del atleta.

### 4.3 No es una constante del atleta: caduca con la aclimatación y depende del sudor

- **Depende de la tasa de sudoración:** «there is a **direct relation** between SR and final sweat
  [Na+]» (Baker 2017). **El sodio del sudor no es un número del atleta: es un número del atleta
  *a esa tasa de sudoración*.**
- **La aclimatación lo baja mucho:** «heat acclimation significantly reduced the y-intercepts of
  the sweat osmolality and sweat sodium relationships with sweat rate by ... **15 mmol/l**»
  (Buono MJ et al. 2007, J Appl Physiol 103:990–994) — a igual tasa de sudoración, ~35–40 % sobre
  una media de 40 mmol/L. ACSM 2007: «heat acclimatized individuals usually have lower sweat
  sodium concentrations (e.g., **>50 % reduction**) for any given sweating rate».
- **La dieta apenas lo mueve:** triplicar o dividir por tres la sal durante 3 días cambió el sodio
  del sudor solo «**10–11 % higher** than LNa and **10–12 % lower** than HNa».
  → McCubbin AJ, et al. (2019). Eur J Appl Physiol. PMID 31377851.
- **Consecuencia operativa: un test de sudor hecho en marzo no vale en julio.**

### 4.4 El error del parche es del tamaño de la decisión

- Sin corregir: «The 95 % LOA for raw regional sweat [Na+] was **±15–25 mmol/L** across all
  sites», con sesgo de 9–23 mmol/L. **Con** la ecuación de corrección: sesgo de 0–5 mmol/L pero
  «within a **95 % LOA of ±12–17 mmol/L**».
  → Baker LB, et al. (2020). Physiol Rep. PMC7399373.
- Y del mismo grupo: «Results suggest that **REG cannot be used as a direct surrogate** for WB
  sweating responses» (Baker LB, et al. 2018, J Appl Physiol. PMID 29420145).
- **Sobre una media de ~40 mmol/L, ±12–17 es ±30–40 %: el parche puede colocarte una categoría
  entera arriba o abajo.**

### 4.5 «Salty sweater»: **no es un constructo validado**

- **No hay definición consensuada.** «salty sweater» en PubMed devuelve **6 artículos**, ninguno
  con definición consensuada; la revisión metodológica de referencia (Baker 2017) **no usa el
  término ni una vez**.
- **El único umbral numérico publicado es ad hoc**, de un solo estudio: «salty sweaters (n = 10;
  **≥60 mmol/L**)», con typical 30–60 y low-salt <30. Y en ese mismo estudio: «Low-salt, typical
  and salty sweaters presented **similar sweat rates**», y — decisivo — «**even the saltiest
  sweaters did not develop exercise-associated hyponatremia or associated symptoms**». La única
  diferencia real fue 1,6 mmol/L de sodio sérico, todos dentro del rango normal.
  → Lara B, et al. (2017). Scand J Med Sci Sports. PMID 26661748.
- **La única validación de la autopercepción, y por qué no me fío:** correlaciones de
  **rs = 0,96 / 0,95 / 0,81 / 0,75** entre una pregunta de 4 opciones («¿cuánto sodio crees que
  pierdes?», anclada en «marcas blancas en la ropa» y «sudor que escuece en los ojos») y la
  medida (Ranchordas 2017, n = 696). **Tres problemas:**
  1. **No midió sudor de ejercicio:** usó **iontoforesis de pilocarpina en reposo**, y Baker 2017
     avisa que «the sweating response **differs significantly** between pharmacological and
     thermal and/or exercise-induced sweating». Y analizó por **conductividad**, el método que la
     propia tabla de Baker ordena como el que más sobreestima.
  2. **COI:** tres de siete autores con afiliación **Precision Hydration**, empresa que vende
     tests de sudor.
  3. **rs = 0,96 entre una escala ordinal de 4 puntos y una medida continua es implausiblemente
     alto, y nadie lo ha replicado.** Búsqueda `("sweat sodium" AND questionnaire AND valid*)`:
     **0 resultados**.
- **Grado: DISPUTADO / UN SOLO ESTUDIO CON CONFLICTO DE INTERÉS.** No es base para que una app
  convierta una respuesta de cuestionario en mg/h.
- *(Sí hay base biológica para el fenómeno extremo: menor expresión del canal CFTR en «salty
  sweaters» excepcionales, n = 6, sin vínculo heredable establecido.)*

### 4.6 Lo que la modelización dice sobre cuándo hace falta sodio

- **El hallazgo estructural:** «Sodium requirements were driven by **fluid replacement (% of
  losses)** and [Na+]sweat, with **minimal or no influence of other variables**.»
- **Y la conclusión que ahorra producto:** «Replacing sodium was **unnecessary in all realistic
  scenarios** modelled for a soccer match and elite marathon» → «Athletes can therefore choose
  sodium intake **according to taste preferences rather than physiological need**.»
- **Solo el ultra lo necesita:** «the 160 km ultramarathon required **≥47 % sodium replacement**
  when [Na+]sweat was **≥40 mmol/L** and **>80 % of fluid losses were replaced**»; y «Only when
  prolonged exercise is coupled with **aggressive fluid replacement (>80 %)** and whole body
  [Na+]sweat ≥40 mmol/L does **sweat composition testing** ... appear necessary».
- **Cita:** McCubbin AJ (2023). Eur J Sport Sci. PMID 35616504. Y la revisión abierta de 2025
  (*Sodium intake for athletes before, during and after exercise*, Performance Nutrition,
  DOI 10.1186/s44410-025-00011-9): «In most scenarios outside of ultra-endurance sports ...
  **sweat composition testing is unnecessary, and will not add value**»; y el aviso comercial:
  «Attempting to replace **100 % of sodium losses** (which some electrolyte supplement companies
  advocate) would result in an estimated post-match [Na+]plasma of **148 mmol·L⁻¹, above the
  clinical reference range**».

### 4.7 El ECA que probó el producto exacto — y salió al revés

- Doble ciego cruzado, 5 h a 30 °C, n = 9, reposición del **100 % de las pérdidas de sodio
  previamente medidas** vs placebo. «**No effect** of SODIUM was observed for ad libitum fluid
  intake or net fluid balance»; «**No effect** ... for heart rate, rectal temperature, thermal
  comfort, perceived exertion, or physiological strain index»; y **«Personalized sweat sodium
  replacement ... exacerbated the rise in plasma sodium concentration** compared to no sodium
  replacement».
- **Cita:** McCubbin AJ, Costa RJS (2024). Int J Sports Physiol Perform. PMID 37944507.

**Y en campo, en ultra:** «the incidence of hyponatremia among finishers was **6,6 %** and sodium
supplements were used by **93,9 %** of the runners»; «There was **no difference in rate of sodium
intake** in supplements between the hyponatremic and normonatremic finishers»; conclusión: «**a
low sodium intake in supplements has minimal responsibility** for development of hyponatremia
..., whereas **overhydration is the primary characteristic**».
→ Hoffman MD, Stuempfle KJ (2015). Med Sci Sports Exerc. PMID 25551404.
Y sin efecto sobre rendimiento en 266 corredores de 80 km (Lipman GS, et al. 2021. Sports Med
Open. PMID 33594588), ni sobre náuseas/vómitos en 376 salidas de 161 km (Hoffman & Stuempfle
2016. Res Sports Med 24(1):94–103. DOI 10.1080/15438627.2015.1126278).

### 4.8 Calambres: la causa por electrolitos es **mito popular** con un reducto disputado

- **Caso-control en ultra (n = 43):** «There were **no significant differences** between the two
  groups for pre-race or post-race body weight, per cent change in body weight, blood volume,
  plasma volume»; «There are **no clinically significant alterations** in serum electrolyte
  concentrations and there is **no alteration in hydration status** in runners with EAMC».
  → Schwellnus MP, et al. (2004). Br J Sports Med. PMID 15273192.
- **Multicéntrico, n = 350, 11 deportes:** «**no differences** in SRs ...; [Na+]sw ... occurred
  between crampers and noncrampers»; «EAMCs **may not be solely caused by fluid or electrolyte
  losses** in most athletes». *(Excepción posible: fútbol americano, AUC 0,65–0,72.)*
  → Miller KC, et al. (2020). Int J Sport Nutr Exerc Metab. PMID 32335535.
- **En laboratorio con dieta, hidratación y ambiente controlados (n = 30):** sin diferencias en
  ninguna variable; «Fluid and electrolyte losses may play a **more minor role** in EAMC genesis
  than previously thought». → Szymanski/Miller (2022). J Strength Cond Res. PMID 35482541.
- **Lo que SÍ predice:** «Significant risk factors for EAMC were a **past history of EAMC** (EAMC
  100 %, CON 48 %; p<0,001) and a **faster running time** for the first 28 km split».
  → Schwellnus MP, et al. (2011). Br J Sports Med. PMID 21402566.
- **Y la creencia popular, medida:** «**Two-thirds (66,4 %)** of study participants indicated that
  sodium supplements should be made available at ultramarathons, supported by beliefs that they
  prevent EAH (**65,5 %**) and muscle cramping (**59,1 %**)» (n = 1.152).
  → Hoffman MD, White DJ (2020). Appl Physiol Nutr Metab. PMID 31163112.

### 4.9 Veredicto parcial sobre sodio

**No, la app no puede dar mg/h.** La cadena se rompe en cinco eslabones, todos verificados:
(1) la autopercepción no está validada contra sudor de ejercicio y su único estudio tiene COI;
(2) aunque midieras, **17–23 %** de varianza explicada es el techo del campo;
(3) aunque midieras bien, **caduca con la aclimatación** (−15 a −22 mmol/L);
(4) aunque midieras con parche, **±12–17 mmol/L** de límites de acuerdo = ±30–40 %;
(5) y aunque acertaras, **no previene calambres, no previene hiponatremia, no mejora el
rendimiento**, y reponer el 100 % personalizado **empeoró** la natremia en el único ECA.

**Lo que sí existe son cifras de organismo por LITRO de bebida y condicionadas a la duración** —
COI 2023 «0,5–0,7 g/L cuando >1 h»; ACSM/IOM «20–30 mEq/L»; ISSN ultra «>575 mg/L» — con un techo
real de palatabilidad: «beverage palatability for most athletes **declines above** a sodium
concentration of ~**120 mg·100 mL⁻¹**» (1.200 mg/L).

---

## 5. El índice meteorológico correcto

> **Nota de continuidad.** Se apoya en lo que el proyecto **ya midió** el 2026-08-15. Aquí se
> **verifica la atribución** de los umbrales —donde este proyecto ya se quemó una vez— y se añade
> un hallazgo que **cambia una conclusión previa**.

### 5.1 🔴 El WBGT es el índice correcto para el estrés térmico y el **equivocado** para el líquido

**Este es el hallazgo más importante de la sección, y matiza lo ya decidido en el proyecto.**

- **A WBGT idéntico (27,8 °C), la sudoración difirió un 51 %.** Comparando calor seco (40 °C,
  19 % HR) con calor húmedo (30 °C, 77 % HR): «sweat rate (HD: **15,1 ± 4,4 g·min⁻¹**; WW:
  **10,0 ± 4,1 g·min⁻¹**, p < 0,001)», mientras que «equivalent 27,8 °C WBGT created
  **equivalent core temperature** despite differences in physiological strain».
  → Bartman NE, Vargas NT, Cavuoto LA, Hostler D, Pryor RR (2024). Temperature (Austin).
  PMID 39583902.
- **Conclusión:** **el WBGT sirve para predecir la temperatura central; no sirve para estimar el
  líquido.** Para eso hay que ir a **E_max y la eficiencia de sudoración** (§1.2). La eficiencia
  de sudoración es «**a critical determinant** of evaporative heat loss **and fluid
  requirements**» (Simmons GH, et al. 2026. J Appl Physiol. PMID 42632039).

### 5.2 Ningún índice predice bien el golpe de calor en atletas

- **En 4.938 atletas de élite, 80 carreras, 2019–2024** (autores del *Health and Science
  Department de World Athletics*): «the **mean radiant temperature** showed the strongest
  univariable association with EHS (**R² = 0,11**, p<0,001), while **WBGT association was weaker
  (R² = 0,04**, p = 0,018)»; «EHS frequency was **8/1000** on average and **16/1000** when the
  WBGT was above 28,0 °C»; y la conclusión: «**neither provided sufficient predictive accuracy**
  for heat-related risk in elite endurance athletes».
  → Bandiera D, Garrandes F, Kowalski J, Adami PE, Racinais S, Matzarakis A, Pitsiladis YP,
  Tessitore A, Bermon S (2026). Br J Sports Med 60(7):534–542. DOI 10.1136/bjsports-2025-110822.
- **Comparación head-to-head de siete índices sobre el mismo dataset** (982 exposiciones, 15–50 °C,
  20–80 % HR, radiación 0–800 W·m⁻², viento 0,2–3,5 m·s⁻¹): «**UTCI and WBGT had the highest
  predictive power**»; «**Ta, vapor pressure, and Twb** were shown to be the **worst** heat
  strain predictors»; «Indices not including **wind/radiation** ... struggled»; y el fallo
  específico: «**WBGT did not work appropriately in windy, hot-dry conditions**».
  → Havenith G, Smallcombe JW, Hodder S, Jay O, Foster J (2024). J Appl Physiol 137(2):312–328.
  DOI 10.1152/japplphysiol.00613.2023.

> **Ojo con la aparente contradicción:** la presión de vapor *sola* es mal predictor (Havenith),
> pero la humedad manda para el sudor (§1.2). **No se contradicen: lo que predice es el cociente
> E_req/E_max, no ninguna variable suelta.** E_max necesita también viento y radiación; E_req
> necesita temperatura seca, radiación e intensidad.

### 5.3 🔴 Los umbrales: la atribución correcta, y un error de origen que lo explica todo

**La cascada de colores blanco/verde/amarillo/rojo/negro NO es del ACSM. Es MILITAR de EE. UU.**

- El **ACSM 1996** (*Heat and cold illnesses during distance running*, MSSE 28(12):i–x) tiene
  **cuatro categorías SIN NOMBRE DE COLOR**: «Very high risk: WBGT **above 28 °C**; high risk:
  WBGT **23–28 °C**; Moderate risk: WBGT **18–23 °C**; Low risk: WBGT **below 18 °C**».
- Los colores vienen del **US Marine Corps** (finales de los 40 / principios de los 50), linaje
  documental **TB MED 507**: sin bandera <82 °F, verde 82–84,9, amarilla 85–87,9, roja 88–89,9,
  **negra ≥90 °F (= 32,2 °C)**.
- **El ACSM 2023 no es un position stand**, es un *Expert Consensus Statement* — y **se publicó
  dos veces**, idéntico: Curr Sports Med Rep **2021**;20(9):470–484 (PMID 34524191) y
  **2023**;22(4):134–149 (PMID 37036463). Su tabla usa **categorías regionales 1/2/3**, no
  colores, y para «actividad continua y **COMPETICIÓN**» manda «**Cancel exercise or
  competition**» ya en la banda **27,9–30,0 °C**.

**Los umbrales de las federaciones, con su dueño verificado:**

| Federación | Umbral superior | Documento |
|---|---|---|
| **World Athletics** | Danger **>30 °C**; Severe Warning 28–30; Warning 25–28; Caution 21–25; Almost Safe <21 | *Competition Medical Guidelines*, oct 2020, 2ª ed. **Sin disparador numérico de cancelación** |
| **World Triathlon** | Negra **>32,2**; Roja 30,1–32,2; **Naranja** 27,9–30,0; **Azul** 25,7–27,8; Verde <25,7 | Competition Rules 2026, §10.3. Atribuidos por ellos «based on recommendation from the **ACSM (2007)**» |
| FIFA | 32 | *(vía Oyama 2023)* |
| ITF | 32,2 | *(vía Oyama 2023)* |
| World Rugby | HIS 150 — **no usa WBGT** | *(vía Oyama 2023)* |

**🔴 Y aquí está el error de origen, verificado:** «The current upper threshold for triathlons,
WBGT 32,2 °C, was **initially recommended for 'Training and noncontinuous activity'**» ... «an
upper threshold of **27,9 °C** was recommended for '**Continuous Activity and Competition**'».

> **World Triathlon cogió la columna de ENTRENAMIENTO como techo de COMPETICIÓN.** Esto concuerda
> de forma independiente con la tabla del ACSM 2023, que manda cancelar competición ya en
> 27,9–30,0 °C — exactamente la banda que World Triathlon marca solo como naranja.

- **Y la crítica modelizada:** «The current upper thresholds for marathons, triathlons, and
  football are **potentially hazardous**»; propuesta: **triatlón de 32,2 a 23–26 °C**; maratón de
  28 a 24–27 °C.
  → Oyama T, Fujii M, Nakajima K, Takakura J, Hijioka Y (2023). Temperature (Austin)
  11(1):92–106. DOI 10.1080/23328940.2023.2210477.
- **Y la crítica empírica desde dentro de la propia federación** (coautor del *World Triathlon
  Medical Committee*): «Seventeen triathletes displayed a **TCORE > 40,0 °C and two > 41,0 °C**»;
  «TCORE may rise **>41 °C during a sprint triathlon held under Blue flag conditions (~26 °C
  WBGT)**, **questioning the suitability of sprint-distance triathlons as a safer alternative**».
  **Es decir: la mitigación que la propia regla 10.3 prescribe (bajar a Sprint) puede no
  funcionar.**
  → James C, ... Racinais S, Chalmers S, Migliorini S, Wu K, Pitsiladis Y (2025). Sports Med
  55(6):1515–1526. PMID 40146472.
- **Los datos de siniestralidad reales** (Twin Cities, 30 años): «rapid increase in the rate of
  unsuccessful marathoner starters **above a start WBGT of 13 °C**»; «an area-wide MCI at a start
  WBGT of **22 °C**»; «The **do not start WBGT** for Twin Cities Marathon is **20,5 °C**».
  → Roberts WO (2010). Med Sci Sports Exerc 42(2):226–232. PMID 19927037.

> **Del umbral más conservador (Roberts 20,5, con siniestralidad real) al más permisivo (World
> Triathlon 32,2) hay casi 12 °C para el mismo riesgo. No existe un umbral «correcto»:** es una
> decisión de riesgo y por tanto **doctrina del entrenador**
> ([[feedback-parametros-doctrina-configurables]]).

### 5.4 Ninguna tabla de banderas dice nada de hidratación

**Verificado documento a documento:**

- **World Triathlon**, 211 páginas: la §10.3 no menciona líquido; «aid station» solo aparece
  sobre basura y asistencia externa. **Cero requisitos de avituallamiento ligados a la banda.**
- **World Athletics 2020:** su Tabla 1 no menciona hidratación.
- **ACSM 2023, Tabla 7:** solo cualitativo — «Monitor fluid intake».
- **El único documento deportivo con cifras de volumen es el ACSM 1996:** «should be encouraged to
  replace their sweat losses or consume **150–300 ml every 15 minutes**»; y logística de carrera:
  «At each fluid station on the race course (**2–3 km apart**), provide 0,28–0,34 l of fluid per
  runner».

> **Derivar litros de una bandera de WBGT sería invención nuestra.** Y hay evidencia directa de
> que las tablas *deberían* modular la hidratación y no lo hacen (§5.1: 51 % de diferencia de
> sudor a WBGT idéntico).

### 5.5 Exactitud de **estimar** el WBGT en lugar de medirlo

- **Liljegren** (el patrón de facto, el que usa OSHA): «achieves an **accuracy of better than
  1 degree C**»; «has **no site-dependent parameters**». Validación independiente: «on average
  **0,2 °C warmer**» — **pero los componentes se compensan**: bulbo húmedo natural «a bias of
  0,7 °C», globo negro «with biases of −1,5° and −2,2 °C».
  → Liljegren JC, Carhart RA, Lawday P, Tschopp S, Sharp R (2008). J Occup Environ Hyg
  5(10):645–655. DOI 10.1080/15459620802310770.
- **🔴 La «fórmula australiana» NO es australiana.** El propio Bureau of Meteorology publica
  `WBGT = 0,567·Ta + 0,393·e + 3,94` y la atribuye textualmente a: «**American College of Sports
  Medicine**, *Prevention of thermal injuries during distance running* — Position Stand.
  Med J Aust 1984 Dec, 876» (referencia verificada: Med J Aust 141(12-13):876–9, PMID 6503801).
  **Llamarla «fórmula del BoM» es un error de atribución.**
  Y el BoM avisa: «The Bureau of Meteorology **does not have WBGT instruments** at any of its
  observation sites»; «The formula is likely to **overestimate** the WBGT in cloudy or windy
  conditions»; y para nuestro clima: «Under clear full sun and **low humidity** conditions the
  approximation **underestimates** the WBGT slightly». **El BoM no publica ninguna cifra de
  error** — cualquier «±X °C del BoM» no sale del BoM.
- **La versión simplificada, medida por terceros:** «sWBGT performs the **worst**, and its bias
  distribution peaks at an **overestimation of approximately 5 °C**», con la recomendación
  explícita «We recommend **discontinuing the use of sWBGT**» (Kong & Huber, GeoHealth 2024 /
  Earth's Future 2022).
- **La cifra honesta de referencia para cualquier estimación:** «can be accomplished with a
  **95 % confidence of ± 2 °C-WBGT**» (Bernard TE, Barrow CA. 2013. Industrial Health 51:79–85).
- **Y el suelo: incluso MEDIR tiene error, y con sesgo peligroso:** el mejor instrumento dio
  MAE 0,24 °C y el peor MAE 1,18 °C; y «instruments using the **psychrometric wet bulb**
  temperature ... tended to **underestimate** the WBGT, and the resulting values **more frequently
  fell into WBGT-based activity categories with fewer restrictions**».
  → Cooper E, Grundstein A, Rosen A, Miles J, Ko J, Curry P (2017). J Athl Train 52(12):1161–1167.
  DOI 10.4085/1062-6050-52.12.18.
- **La radiación domina:** «the WBGT **in the sun being 3,8 °C** (3,4–4,1 °C) warmer», creciendo
  «+0,5 °C at 25 °C, +2,9 °C at 29 °C, and **+5,1 °C at 34 °C**» (Clark & Konrad 2024,
  DOI 10.1175/JAMC-D-23-0078.1). **Y son justo las variables peor reticuladas:** de dato de malla
  a suelo, R² de 0,33 (viento) y 0,38 (radiación) frente a 0,86–0,94 (temperatura máxima)
  (Ahn Y, Tuholske C, Parks RM. 2024. GeoHealth 8(1):e2023GH000923).

---

## 6. Aclimatación: **sube** la necesidad de líquido y **baja** la de sodio, y no al mismo ritmo

### 6.1 El hallazgo contraintuitivo, y el más importante para el motor

**Afirmación:** aclimatarse **aumenta** la tasa de sudoración ~**163 mL/h**. La aclimatación
**no reduce** la necesidad de líquido: **la aumenta**.

- **Evidencia:** meta-regresiones bayesianas sobre **211 artículos** y **2.587 participantes**.
  Protocolos medios: 8 ± 4 exposiciones, 90 ± 36 min, 39,1 ± 4,8 °C, 2,78 ± 0,83 kPa:
  - **tasa de sudoración +163 mL/h [94, 226]** (modelo sobre 138 obs., n = 1.284, 113 artículos)
  - volumen plasmático **+5,6 % [3,8, 7,0]**
  - FC de reposo −5 lpm; **FC de fin de ejercicio −17 lpm [−19, −14]**
  - **Tcore de fin de ejercicio −0,43 °C [−0,48, −0,36]**
  - contrarreloj **+3,1 % [1,8, 4,5]**; tiempo hasta el agotamiento +49 % [35, 61]
  - **cada exposición adicional: +9 mL/h [1, 17]**
  - **cada +1 kPa de presión de vapor: +37 mL/h [4, 72]**
- **Certeza: ALTA.** La síntesis más grande del campo, **sin COI declarados**.
- **Cita:** McDonald P, Brown HA, Topham TH, Kelly MK, Jardine WT, Carr A, Sawka MN, Woodward AP,
  Clark B, Périard JD (2025). Compr Physiol 15(3):e70017. DOI 10.1002/cph4.70017.
  Predictor abierto:
  <https://www.canberra.edu.au/research/centres/uc-rise/research/environmental-physiology/exercise-heat-acclimation-predictor>

> **🔴 Aviso al motor — dos flechas en direcciones opuestas.** El proyecto ya tiene medido que el
> **ajuste de ritmo** por calor **se derrumba** con la aclimatación (Racinais 2015: −15,8 % el día
> 1 → −7,9 % el día 6 → −3,6 % el día 14). Pero la **necesidad de líquido sube** (+163 mL/h).
> **Un único flag «atleta aclimatado» aplicado a las dos cosas se equivoca en una.** Son **dos
> parámetros**, no uno.
>
> Calibración: **+163 mL/h sobre ~1,2 L/h es ~+13 %** — apenas el doble del umbral de
> significación práctica del 5 %, y **menos** que la variabilidad semana a semana del propio
> atleta en campo (7,9–11,7 %). Es real, pero **no es grande**.

### 6.2 El curso temporal — y una cifra del proyecto que **ahora SÍ está verificada**

> **CORRECCIÓN a mi borrador anterior:** marqué las cifras +5 %/+29 %/+33 % como no verificadas.
> **Están en el texto completo de Tyler 2016 y son correctas.**

- **96 artículos, 1.048 participantes.** Grupos: STHA (<7 días), MTHA (8–14), LTHA (15+).
  - Sudoración global: **+19 ± 21 %** (n = 234)
  - **STHA (≤7 d): +5 ± 11 %** (n = 101)
  - **MTHA (8–14 d): +29 ± 29 %** (n = 122)
  - **LTHA (≥15 d): +33 %** (n = **11** — muy pocos)
  - Volumen plasmático +4,3 ± 4,7 % (n = 209) · **Sodio del sudor −22 ± 16 mmol/L** (n = 92)
- **Su conclusión operativa, textual:** «HA protocols lasting less than 7 days ... are sufficient
  to induce adaptations in **core body temperature and heart rate** but protocols should last
  **at least 14 days** if **sweat response adaptations** are desired.»
- ⚠️ **Inconsistencia interna del propio artículo** (no mía): los métodos definen LTHA como «15+
  days» y los key points dicen «at least 14 days».
- **Cita:** Tyler CJ, Reeve T, Hodges GJ, Cheung SS (2016). Sports Med 46(11):1699–1724.
  DOI 10.1007/s40279-016-0538-5 (erratum 46(11):1771).
- **Y una advertencia metodológica de los propios autores en 2024:** «It is frequently suggested
  that most of the thermoregulatory adaptations during heat acclimation occur within a week, but
  this is an **oversimplification and a predictable artefact of the experimental designs used**.»
  → Tyler CJ, Notley SR (2024). Exp Physiol 109:1267–1273. DOI 10.1113/EP091536.

### 6.3 El sodio se adapta **antes** que el sudor — disociación medida

- **McDonald 2025:** «a change in sweat [Na+] of **−20,3 mmol·L⁻¹** (−27,6, −13,0; Pd > 99 %) was
  estimated, with a change of **0,0 mmol·L⁻¹** ... **per additional day** of exposure» — frente a
  +9 mL/h por día para el sudor. Conclusión de los autores: «This suggests that the **reduction in
  sweat [Na+] may occur more rapidly than the increase in WBSR**.»
  ⚠️ Con su propia salvedad: el modelo de sodio se basa en «16 observations (n = 132) across
  14 papers».
- **El ejemplo más claro de la disociación:** en 10 días, el sodio bajó de **54,49 ± 16,18 a
  36,22 ± 7,22 mM (−34 %, P<0,05)** mientras «Whole-body sweating rates increased by
  **approximately 6 % (P = 0,12)**» — es decir, **nada**.
  → Chinevere TD, et al. (2008). PMID 18408609.
- **Y es muy rápido:** «The response was **very rapid** and occurred following only **2
  consecutive days** of heat exposure». ⚠️ **n = 4.**
  → Buono MJ, et al. (2018). J Therm Biol 71:237–240. DOI 10.1016/j.jtherbio.2017.12.001.

### 6.4 Decay: lo cardiovascular se pierde rápido, **el sudor no sigue esa ley**

- **12 estudios revisados.** «Adaptations in end-exercise HR decreased by **2,3 %** ... for every
  day of HAD»; «For end-exercise Tc, the daily decrease was **2,6 %**»; «**The decay in SR was
  NOT related to the number of decay days**»; «HRA was **8–12 times faster** than HAD at inducing
  adaptations in HR and Tc»; y «protracted HA-regimens seem to induce **longer-lasting
  adaptations in SR**».
- ⚠️ **CORRECCIÓN de un dato que circula:** «Daanen incluyó 21 estudios y 428 participantes» es
  **FALSO** — «428» solo aparece dentro de un DOI de su bibliografía. Lo verificado es «**Twelve
  studies** met the criteria».
- **Cita:** Daanen HAM, Racinais S, Périard JD (2018). Sports Med 48(2):409–430.
  DOI 10.1007/s40279-017-0808-x.

### 6.5 ¿Existe un coeficiente que ajuste la INGESTA por aclimatación? — **NO EXISTE**

Hallazgo negativo firme, buscado activamente en cuatro sitios:

| Fuente | Comprobación | Resultado |
|---|---|---|
| Cheuvront, Sollanek, Baker 2020 (modelo H2Q™) | grep «acclimat» | **La palabra no aparece** |
| Gonzalez 2009 (ecuaciones USARIEM) | variables de entrada | «based on **metabolic rate, clothing, and environment**» — sin término de aclimatación |
| ACSM 2007 | estrategia | Deriva al peso pre/post, no a un coeficiente |
| TB MED 507 / tablas del ejército de EE. UU. | grep «acclim» | **Cero menciones** — las tablas son por WBGT y carga |

**Lo que sí existe es un mandato sin número.** NATA 2017, Recomendación 13, textual:
«Heat acclimatization **affects the fluid and electrolyte requirements**... Sweat losses increase
and sweat-electrolyte concentrations decrease... Electrolyte losses **may increase or decrease**
depending on the relative magnitude of each of these factors. Heat acclimatization **should be a
factor** in developing individualized fluid-replacement plans. **SOR: A**»

**Y el mejor sustituto disponible, descriptivo:** «Training and heat acclimatization can increase
sweat rate by **10 to 20 percent or 200 to 300 ml per hour**» (Institute of Medicine, *Nutritional
Needs in Hot Environments*, National Academies Press, 1993, cap. «Water Requirements During
Exercise in the Heat»). Compatible con los +163 mL/h de McDonald 2025.

> **Cualquier «aclimatado → ×N» en el motor sería invención nuestra:** parámetro de doctrina
> marcado como tal, nunca «respaldado por la literatura».

---

## 7. Día de competición

### 7.1 Hiperhidratación: aumenta el agua, **no** el rendimiento de forma fiable

- **La revisión de referencia: 38 estudios, 403 participantes** (n = 361 hombres), 22 evaluaron
  rendimiento o capacidad:
  - contrarreloj: **solo 2 estudios** mejoraron (rango 5,7–11,4 %)
  - trabajo total: 3 estudios (4–5 %)
  - **capacidad** (tiempo hasta el agotamiento): 5 estudios (14,3–26,2 %)
  - FC media: 9 estudios (−3 a −11 lpm) · Tcore: 8 estudios (−0,1 a −0,8 °C)
  - volumen plasmático: 10 estudios (+3,5 a +12,6 %)
  - **síntomas gastrointestinales reportados en 26 de los 38 estudios**
  - Conclusión matizada: «Pre-exercise hyperhydration **may improve exercise capacity** during
    **constant work rate** exercise» — no de forma consistente el rendimiento en contrarreloj.
  → Jardine WT, et al. (2023). Sports Med 53(11):2111–2134. DOI 10.1007/s40279-023-01885-2.
- **La disociación medida en carrera real** (medio maratón, n = 13, glicerol 1,2 g/kg + NaCl
  7,5 g/L): «HYP **increased fluid retention** ... by **1189 mL** ... and **plasma volume by
  9,0 %**. **However, there were no statistically significant differences in exercise
  performance**, gastrointestinal symptoms, gastrointestinal temperature, and heart rate.»
  → Jardine WT, et al. (2025). Int J Sports Physiol Perform 20:770–778. DOI 10.1123/ijspp.2024-0268.
- **Contraejemplo positivo** (ciclistas mujeres, 34 °C / 60 % HR, NaCl 7,5 g/L): «TT performance
  **improved** with sodium versus placebo (**−1,55 [−2,46, −0,64] min**; p = 0,001)».
  → Convit L, et al. (2025). Int J Sport Nutr Exerc Metab 35:99–111. DOI 10.1123/ijsnem.2024-0125.
- **El protocolo de glicerol de referencia:** «endurance athletes intending to hyperhydrate with
  glycerol should ingest **glycerol 1,2 g/kg BW in 26 mL/kg BW of fluid over a period of 60
  minutes, 30 minutes prior to exercise**»; «**Side effects from glycerol ingestion are rare**».
  Nótese que su conclusión es sobre **estado de hidratación**, no rendimiento.
  → van Rosendal SP, Osborne MA, Fassett RG, Coombes JS (2010). Sports Med 40(2):113–129.
  DOI 10.2165/11530760-000000000-00000.
- **Estatus del glicerol en la AMA/WADA — verificado en documentos originales:** **PROHIBIDO desde
  2010** («The status of glycerol (oral and intravenous) as a plasma expander was clarified and is
  now included as another example», Lista Prohibida 2010, S5) y **RETIRADO el 1 de enero de 2018**
  («In 2018, glycerol will **no longer be prohibited** after being removed from the S5 Diuretics
  and Masking Agents category»). **Hoy es legal.**
- **El riesgo, con grado A:** «if hyperhydration reduces blood sodium concentrations, it can lead
  to **EAH. SOR: A**» (NATA 2017). Y la NATA lo desaconseja de plano: «**hyperhydration provides
  no performance benefits** during endurance activity».
- **Certeza: DISPUTADO.** SDA lo ofrece con condiciones; NATA lo desaconseja.

### 7.2 ⛔ Entrenar deshidratado a propósito: **sin evidencia de beneficio**

Hallazgo negativo firme. **La revisión que lo buscó explícitamente:** «It is legitimate to ask
whether dehydration is a valuable stressor in stimulating adaptation *per se*. **The present
review did not identify such evidence.**»
→ Akerman AP, Tipton M, Minson CT, Cotter JD (2016). Temperature 3:412–436.

| Estudio | n | Resultado |
|---|---|---|
| Neal 2016, Front Physiol | 8 | «permissive dehydration ... **does not affect** the acquisition and decay of HA, or endurance performance» |
| Neal 2016, SJMSS | 10 | umbral de lactato mejoró «but **TT performance was not affected**» |
| Schleh 2018, J Therm Biol | 13 | la tasa de sudoración subió más, pero el rendimiento «was **not impaired nor improved**» |
| Haroutounian 2021, Nutrients | 14 | «**does not amplify** improvements in VO₂max or time-trial performance» |
| Garrett 2014 (el único a favor) | 9 | «**some of which were more pronounced** after fluid-regulatory strain» |

**4 ensayos en contra, 1 a favor con n = 9. No hay base para prescribir deshidratación
deliberada.**

### 7.3 Lo que SÍ funciona: entrenar el estómago

- **Con hidratos:** 2 semanas de alimentación repetida — «Gastrointestinal symptoms reduced ... on
  **CHO-S (60 %; p = 0,008)** and **CHO-F (63 %; p = 0,046)**»; «Distance test improved on CHO-S
  (**5,2 %**) and CHO-F (**4,3 %**)».
  → Costa RJS, et al. (2017). Appl Physiol Nutr Metab 42:547–557. DOI 10.1139/apnm-2016-0453.
- **Con líquido, y el matiz que importa:** seis carreras de 90 min — «Subjects consumed more ...
  during runs 2–6 (**1247 ± 162 ml**), than during run 1 (**508 ± 476 ml**)»; «Stomach comfort
  **improved**»; **pero** «**Gastric emptying rate was not different** between runs 2 and 6
  (12,0 ± 1,9 vs 12,3 ± 2,3 ml/min)». Conclusión: «repeated sessions of drinking ... **improves
  stomach comfort, however, gastric emptying rate does not change**».
  → Lambert GP, et al. (2008). Int J Sports Med 29:878–882.
- **Traducción práctica:** entrenar bebiendo **no aumenta la capacidad del estómago; aumenta la
  tolerancia subjetiva**, que es el limitante real en carrera.
- **Y solo hay 8 estudios en toda la literatura** de gut training, uno de ellos con líquido
  (Martinez IG, Mika AS, Biesiekierski JR, Costa RJS. 2023. Sports Med 53:1175–1200).

### 7.4 El techo de vaciado gástrico: **no existe una cifra consensuada**

Lo que hay son tasas por protocolo, no un límite. **Cualquier «máximo 1.000 mL/h» que circule es
síntesis, no medición.**

| Estudio | mL/h *(conversión mía)* |
|---|---|
| Houmard 1991, 1 h a 75 % VO₂max | ≈492–558 |
| Rehrer 1992, 80 min a 70 % VO₂max | ≈943 (agua) |
| Mitchell & Voss 1991, 2 h a 70 % VO₂max | ≈1.134 |
| Lambert 1996, 85 min a 60 % VO₂max | ≈1.182 |

- **La cifra alta que circula (2,4 L/h) tiene dos salvedades que la invalidan para nuestro uso:**
  el protocolo fue por **sonda nasogástrica**, no bebiendo, y los datos originales son **en
  reposo**.
- **Umbral de intensidad:** «Only when exercise intensity exceeds **80 % VO₂ max** is gastric
  emptying delayed» (Gisolfi CV, 2000. News Physiol Sci 15:114–119).
- **El cuello de botella NO es el intestino:** «it is **unlikely that intestinal absorption serves
  as a limiting factor** in fluid or nutrient provision during mild to heavy exercise».
- **Correr vs pedalear — vaciado gástrico: NO difiere.** «No differences were found between CYW,
  CYC, RW, RC, and SC for volume of drink emptied»; «recommendations concerning GE are
  **reciprocal** between running and cycling» (Houmard JA, et al. 1991. Med Sci Sports Exerc
  23:320–325). **Pero los síntomas SÍ:** «running repeatedly shown to promote **greater incidence
  and severity** of gastrointestinal symptoms compared to other exercise modes (eg, cycling)»
  (Costa RJS, et al. 2017. Aliment Pharmacol Ther 46:246–265).

### 7.5 🔴 Las molestias GI **no** vienen de beber mucho — vienen de beber concentrado y de deshidratarse

Esto invierte una premisa popular:

- «**GI complaints were not associated with larger drink intakes.** In contrast, **dehydration
  above a certain limit appears to increase the frequency of GI disorders**. In the marathon,
  **80 % of the runners who lost greater than 4 % BW had GI problems**.»
  → Rehrer NJ, et al. (1989). Int J Sports Med 10(Suppl 1):S22–S25.
- **Lo que sí se asocia es la CONCENTRACIÓN:** «**Forty percent** of those who drank a
  **hypertonic** beverage and only **11 %** of those who drank an iso- or hypotonic beverage had
  severe complaints» (n = 55 triatletas de medio Ironman).
  → Rehrer NJ, et al. (1992). Int J Sport Nutr 2:48–59.
- Y en el intestino el salto es brusco: el flujo de agua cae de 6,9 (8 % CES) a **1,8**
  (9 % CES) mL·cm⁻¹·h⁻¹ (Ryan, et al. 1998. J Appl Physiol 84:1581–1588).
- **Prevalencia en triatlón largo:** «Prevalence of serious GI symptoms was **highest during the
  IM races (~31 %**) compared with IM 70.3 (**14 %**), CYCLE (4 %), MARATHON (4 %)»
  (Pfeiffer B, et al. 2012, n = 221).

### 7.6 Triatlón de larga distancia: datos de campo

**Las tasas reales de ingesta están todas por debajo de lo que se prescribe:**

| Prueba | n | Ingesta mediana |
|---|---|---|
| IM Nueva Zelanda (Speedy 2001) | 18 | **716 mL/h** (bici 889 / carrera 632) |
| IM Suiza (Meyer/Knechtle 2012) | 15 | **790 mL/h** |
| IM Vitoria-Gasteiz (López de Lara 2022) | 94 | **900 mL/h** — «No athlete consumed <400 ml/h, nor **>1.500 ml/h**» |

Speedy lo dice con todas las letras: «Fluid intakes during this event are **more modest than that
recommended** for shorter duration exercise.» Y las pérdidas calculadas fueron mayores que la
ingesta (bici 808, carrera 1.021 mL/h).

**Y la paradoja verificada, que destruye la ecuación «menos peso = peor»:**

- «the change in body mass **correlated positively with race time (r = 0,64; P < 0,001)**»;
  «greater reductions in body mass and higher post-competition core temperatures were present in
  **faster** triathletes».
  → Del Coso J, et al. (2014). J Sports Sci 32:1680–1687. Medio Ironman a 29 ± 3 °C, n = 34.
- Corroborado en Ironman completo: «**faster triathletes lost more weight**» (Wharam 2006).

**Incidencia de EAH en triatlón largo — y la tendencia temporal es el dato:**

| Prueba | n | <135 mmol/L |
|---|---|---|
| IM Hawaii 1984 | 64 | **27 %** |
| **IM Nueva Zelanda 1997** | 330 | **18 %** (11 casos <130) |
| IM Frankfurt 2005–13 | 1.089 | **10,6 %** (1,6 % <130; 0,3 % <120) |
| **IM Nueva Zelanda 2004** | 330 | **1,8 %** ← tras la intervención educativa |
| IM Vitoria-Gasteiz 2022 | 94 | **1 %** |

**Qué predice la EAH: el peso, no el sodio ingerido.** «Postrace plasma sodium concentrations were
**inversely related to changes in body weight** (P = 0,0001)»; y entre los 11 casos graves,
«**eight (73 %)** of these athletes either **maintained or gained weight** during the race»
(Speedy 1999). Y los hiponatrémicos hospitalizados «lost **less** weight during the race than
controls (median −0,5 % vs. −3,9 %, p = 0,002)» y «**without evidence for large sodium losses**»
(Speedy 2000).

**Datos de campo españoles:** Gran Trail de Peñalara (114 km, 36 finalistas) e Ironman de
Vitoria-Gasteiz (94). Ingesta 800 y 900 mL/h. **56 % y 61 % perdieron >3 %** del peso (máximo
5,2 %; **ningún sujeto ganó peso**). Hiponatremia: 1/36 y 1/94, ambos 134 mmol/L. Conclusión:
«Recommending that athletes' fluid intake ... be a function of their **thirst** almost entirely
prevented development of hyponatremia, without induction of clinically significant
hypernatremia.»
→ López de Lara D, et al. (2022). Front Nutr. DOI 10.3389/fnut.2021.781229.
⚠️ **Corrección de un error que circula:** el Ironman de Vitoria-Gasteiz **no es un 70.3**; el
propio artículo dice «3.800 m swim, a 180 km cycling race, and a 42,2 km race on foot».

### 7.7 Lo que **sí** cambia el día de la prueba

El cambio real no es fisiológico sino **logístico**: en competición el atleta **no elige cuándo
bebe**. Por eso la SDA insiste en «fluid availability and **opportunities to drink**, to prevent
significant **under- or overconsumption**». Y el COI añade el punto de método: «any hydration
strategy needs to be **practised at training**».

---

## 8. Consenso vs controversia — el mapa en una tabla

| Afirmación | Grado | Quién la sostiene |
|---|---|---|
| El «bebe todo lo que puedas» está abandonado (murió entre 1996 y 2007) | **CONSENSO SÓLIDO** | Todos los organismos |
| Hay que empezar euhidratado | **CONSENSO SÓLIDO** | ACSM 2007, COI 2010/2023, Racinais 2015, SDA 2020 |
| **No ganar peso durante el ejercicio** | **CONSENSO SÓLIDO** | COI 2010, COI 2023, EAH 2015 |
| La sobreingesta de fluidos hipotónicos es la causa de la EAH y de todas sus muertes | **CONSENSO SÓLIDO (Grade 1A)** | Consenso EAH 2015 |
| El sodio bebido no gobierna la natremia; el volumen sí | **CONSENSO SÓLIDO** | Hew-Butler 2015/2017 |
| **Recomendar rangos fijos de ingesta no es apropiado** | **CONSENSO SÓLIDO** | Consenso EAH |
| **Pero SÍ se recomienda pesarse para guía cuantitativa** | **CONSENSO SÓLIDO** | Consenso EAH + ACSM 2007 + NATA 2017 (SOR: A) |
| La variabilidad entre individuos obliga a individualizar | **CONSENSO SÓLIDO** | ACSM 2007, Barnes 2019, NATA 2017 |
| Deshidratación >3–5 %: deteriora el rendimiento | **CONSENSO SÓLIDO** | Todos |
| El 2 % como **techo de seguridad** | **CONSENSO SÓLIDO** | ACSM 2007 («prevent excessive»), COI 2010 («limit») |
| E_req manda; la intensidad relativa aporta ~2 % | **ALTA** | Gagnon 2013, Cramer 2012, Peel 2022 |
| Con humedad se suda **más** y se refrigera **igual o menos** | **ALTA** | Harker 2026, Bright 2025, Baldwin 2023 |
| **A igual WBGT, el sudor puede diferir un 51 %** | **MODERADA** | Bartman 2024 |
| La aclimatación **aumenta** el sudor (+163 mL/h) y **baja** el sodio (−20/−22 mmol/L) | **ALTA** | McDonald 2025 (211 art.), Tyler 2016 (96 art.) |
| El sodio del sudor se adapta **antes** que la tasa de sudoración | **MODERADA** | McDonald 2025, Chinevere 2008 |
| **Por debajo de ~1 h a alta intensidad, beber no ayuda (y puede perjudicar)** | **MODERADA** | Holland 2017; ACSM 1996; ISSN 2019 |
| Beber a la sed ≈ beber programado en 1–2 h | **MODERADA** | Goulet & Hoffman 2019 (n=82) |
| Nadando se suda ~0,31 L/h | **MODERADA** | Maughan 2009 (n=17) |
| Las molestias GI vienen de la **concentración** y de la **deshidratación**, no de beber mucho | **MODERADA** | Rehrer 1989, Rehrer 1992 |
| Educación + menos avituallamientos redujo la EAH de 18 % a 1,8 % | **MODERADA** | Speedy 1999/2000; ratificado por el consenso |
| **El 2 % como umbral de RENDIMIENTO** | **🔴 DISPUTADO** | A favor: James 2019, Sage 2026 (COI). En contra: Goulet 2011/2013, Wall 2015 |
| **¿Basta la sed sola?** | **🔴 DISPUTADO ENTRE ORGANISMOS** | Pro: EAH 2015 (1C). Anti: NATA 2017, ISSN 2019. Neutral declarado: COI 2023, SDA 2020 |
| Hiperhidratación pre-competición | **🔴 DISPUTADO** | SDA la ofrece; NATA la desaconseja; solo 2/22 estudios mejoraron la contrarreloj |
| ¿La deshidratación causa el golpe de calor? | **🔴 DISPUTADO, evidencia en contra** | «not a contributing factor in **83 %** of military EHS cases» |
| Los umbrales de WBGT de las federaciones son seguros | **🔴 DISPUTADO** | Oyama 2023 y James 2025 (del propio comité médico de World Triathlon) |
| Autopercepción del «salty sweater» validada | **🔴 UN SOLO ESTUDIO CON COI** | Ranchordas 2017, no replicado |
| Existe curva dosis-respuesta déficit→rendimiento | **AUSENTE** | Reconocido por la propia SDA 2020 |
| Se puede estimar el sudor con peso+zona+temperatura+humedad | **AUSENTE / refutado** | Jay 2024 (±0,4 L/h con MÁS datos); de Korver 2025 (R²≈0,5) |
| Coeficiente que ajuste la ingesta por aclimatación | **AUSENTE** | Buscado en 4 fuentes; NATA lo exige sin darlo |
| Techo consensuado de vaciado gástrico en mL/h | **AUSENTE** | Solo tasas por protocolo |
| «Salty sweater» con umbral validado | **MITO POPULAR** | El único corte (≥60 mmol/L) es de un solo estudio, y ahí no hubo consecuencia clínica |
| Suplementar sodio previene la hiponatremia | **MITO POPULAR** | Grade 1C explícito en contra; Hoffman 2015 |
| Los electrolitos previenen los calambres | **MITO POPULAR** | Schwellnus 2004; Miller 2020 (n=350); Miller 2022 |
| «El ACSM recomienda 300–600 mg de sodio/h» | **MITO POPULAR** | **Verificado ausente** del documento primario de 2016 |
| «Los nadadores sudan 0,9 L/h» | **MITO POPULAR** | Henkin 2010 midió **pedaleando**, y en litros |
| «La cascada blanco/verde/amarillo/rojo/negro es del ACSM» | **MITO POPULAR** | Es del **US Marine Corps** / TB MED 507 |
| «La fórmula simplificada de WBGT es australiana» | **MITO POPULAR** | El propio BoM la atribuye al **ACSM 1984** |

---

## 9. Huecos y cautelas

1. **El campo es pequeño.** Los meta-análisis del 2 % suman 39 y 122 sujetos; el de sed vs
   programado, 82; los ensayos cegados, 10 y 11; el ECA de sodio personalizado, 9.
2. **Sesgo de sexo.** Casi toda la evidencia mecanicista es en **hombres** (Jardine 2023: 361 de
   403 participantes). El propio efecto del sexo sobre la sudoración está disputado dentro del
   mismo grupo de autores.
3. **Élite vs popular.** Los normativos son de atletas testados por una marca; los de campo, de
   populares.
4. **Entrenamiento vs competición.** Casi toda la epidemiología de daño viene de **competición** —
   con dos excepciones importantes, las dos de EAH: el policía en una salida de 19 km y el soldado
   en la marcha de 50 km.
5. **No existe curva dosis-respuesta** déficit→rendimiento, por diseño del corpus.
6. **Los mejores modelos de predicción son propietarios**; sus fórmulas no están publicadas.
7. **⚠ No recuperados:** el original de Shapiro 1982; el texto completo de Gonzalez 2009 y
   Cheuvront 2007 (solo abstract); la media±DE y el rango de **concentración** de sodio en
   Barnes 2019 (403 en el editor — se usa Baker 2016, que sí está verificado); el mapeo
   color→banda de la tabla de World Athletics (los colores son gráficos sin capa de texto).
8. **⚠ Cifra secundaria:** las 67 muertes por EHS (1995–2019) proceden de Périard 2022 citando a
   Kucera 2020; no se fue a la fuente original.
9. **Nadie ha comparado punto de rocío vs HR vs presión de vapor como predictores de la TASA DE
   SUDORACIÓN en atletas sobre el mismo dataset.** Ese hueco parece real.
10. **No existe el equivalente triatlético de la curva de Roberts** (bajas por 1.000 estratificadas
    por WBGT).

---

## 10. VEREDICTO OPERATIVO

### (a) ¿Podemos dar litros/hora numéricos con lo que la app sabe? — **NO, no personalizados**

**La respuesta del gate es negativa**, con seis razones verificadas:

1. **La variable causal no es la zona.** El sudor lo manda E_req; la intensidad **relativa** aporta
   solo **~2 %** de varianza adicional (Gagnon 2013, R² = 0,93 con E_req medido).
2. **El mejor modelo publicado, con muchos más datos que los nuestros, deja ±0,38–0,45 L/h de
   IC 95 % al aire libre** — **±33 %** (Jay 2024). Y sustituir las variables ambientales medidas
   por apreciaciones subjetivas le quita **hasta un 25 %** de varianza explicada.
3. **Fuera de su dominio se rompe:** infraestimó un **22 %** a 40 °C seco y a 30 °C con 81 % de
   humedad (Bandiera 2025). **El verano español está justo ahí, y ni el atleta ni el modelo saben
   que están fuera.**
4. **Los modelos termofisiológicos clásicos explican ~50 %** contra 780 exposiciones
   independientes, con **infraestimación sistemática a intensidades altas** (de Korver 2025).
5. **La dispersión entre individuos es de 36×** (0,16–5,73 L/h), y **normalizar por peso no la
   cierra** (3,3–69,7 mL/kg/h).
6. **El consenso vigente lo prohíbe por escrito:** «recommending fixed ranges of fluid intake is
   **not appropriate**».

**Lo que SÍ se puede hacer, y está respaldado:**

- **Bandas, no cifras.** Es lo que recomienda el propio Baker 2017: «categorizing athletes' sweat
  water and Na+ losses using a **low, moderate, and high** categorical scheme». La anchura mínima
  debería ser al menos el IC del modelo (±0,4 L/h) → **~3 bandas** en el rango 0,5–2,0 L/h.
- **Citar el punto de partida de un organismo, atribuido y como punto de partida.** «El ACSM
  observa que los maratonianos beben *ad libitum* entre **0,4 y 0,8 L/h**» es defendible.
- **Condicionar por duración**, lo mejor respaldado y lo más barato: **<60 min → no decir nada**
  (Holland 2017: puede incluso perjudicar).
- **Anclajes empíricos que sí me creo:** la sed entrega **~505 mL/h** a 28 °C en laboratorio
  (Goulet & Hoffman 2019); en Ironman real, la mediana es **716–900 mL/h** y **nadie pasó de
  1.500** (Speedy 2001; López de Lara 2022).

### (b) ¿Qué variable meteorológica pedimos a la API? — **WBGT, y sus componentes por separado**

- **Pedir:** temperatura del aire, **humedad** (o presión de vapor / bulbo húmedo), **radiación**
  (las tres componentes) y **viento**. Con eso se calcula el WBGT.
- **🔴 Pero con un matiz nuevo que corrige la premisa de partida: el WBGT es el índice correcto
  para el ESTRÉS TÉRMICO y el equivocado para el LÍQUIDO.** A WBGT idéntico (27,8 °C) la
  sudoración difirió un **51 %** entre seco y húmedo, con la misma temperatura central
  (Bartman 2024). Si algún día se quiere estimar líquido, la magnitud es **E_max / eficiencia de
  sudoración**, no el WBGT.
- **Y el WBGT tiene un fallo conocido en nuestro clima:** «WBGT did **not work appropriately in
  windy, hot-dry conditions**» (Havenith 2024). Meseta española en verano = viento + seco.
- **No como métrica de decisión:** temperatura seca sola, sensación térmica, índice de calor.
- **Punto de rocío: NO.** Ya desmentido en este repo.
- **Si se estima el WBGT en vez de medirlo:** usar **Liljegren** (el de OSHA), **nunca la
  simplificada** («We recommend **discontinuing the use of sWBGT**»), y asumir **±2 °C al 95 %**.
- **La presión de vapor tiene ahora coeficiente publicado:** **+37 mL/h de sudor por cada +1 kPa**
  (McDonald 2025).

### (c) ¿Qué NO debemos decir nunca?

| ❌ Prohibido | Por qué |
|---|---|
| Un **L/h personalizado** para una sesión | Contradice al consenso EAH; el mejor modelo falla ±33 % con más datos de los que tenemos |
| **mg de sodio/hora** personalizados | 17–23 % de varianza explicada es el techo del campo; y el ECA que lo probó **empeoró** la natremia |
| «**Bebe todo lo que puedas**» / «adelántate a la sed» | El consenso lo señala como causa de sobreingesta inadvertida, con 41 casos documentados |
| «**El sodio te protege de la hiponatremia**» | Grade 1C explícito en contra |
| «**Los electrolitos previenen los calambres**» | Refutado en caso-control, en n=350 y en laboratorio |
| «Eres **salty sweater**, toma X mg más» | Un solo estudio, con COI, sin replicar, medido en reposo con pilocarpina |
| Recomendar beber en sesiones **<60 min** | Holland 2017: a alta intensidad se asocia a **reducciones** |
| Presentar «**bebe a la sed**» como consenso cerrado | La NATA 2017 dice lo contrario; el COI 2023 se declara neutral |
| «**Hidratarse previene el golpe de calor**» | «not a contributing factor in **83 %** de los casos militares»; y hay una muerte donde beber mucho **causó** el desenlace |
| Derivar litros de una **bandera de WBGT** | Ninguna tabla de banderas prescribe volumen — verificado en las 211 páginas de World Triathlon |
| Atribuir al **ACSM** la cascada de colores | Es del **US Marine Corps** / TB MED 507 |
| Atribuir al **ACSM** los «300–600 mg/h» | **Verificado ausente** del documento primario |
| Decir «los nadadores sudan 0,9 L/h» | Ese estudio midió **pedaleando**, y en litros |
| Mostrar un «% de deshidratación» sacado de la báscula | Sobreestima el déficit efectivo **hasta 3,2×** |
| Tratar «aclimatado» como **un solo** multiplicador | El ritmo baja su penalización y el sudor **sube**: dos parámetros |

**Y una regla de dirección:** ante la duda, **la app no empuja a beber más**. La asimetría no es el
recuento de cadáveres (ahí gana el calor): es que **beber de más no compra protección frente al
golpe de calor y sí crea riesgo real de hiponatremia**.

### (d) ¿Qué tendría que medir el atleta para pasar de genérico a suyo?

**Pesadas — pero MÁS DE UNA.** Es la corrección más importante respecto a la intuición inicial:

> Entre atletas la dispersión es de **36×**. Dentro del atleta, **en campo**, es de
> **±7,9–11,7 %** semana a semana, con hasta **23,4 %** entre su sesión más baja y la más alta —
> y «**a single assessment may not accurately represent an individual's typical SR**»
> (Smith 2021).

Y es lo que **tres organismos mandan hacer**: el ACSM 2007 («Individual sweat rates can be
estimated by measuring body weight before and after exercise»), el consenso EAH («Athletes who
seek more quantitative guidance are **encouraged to weigh themselves** before and after
training») y la NATA 2017 («every individual should know his or her **personal sweat rate**»,
SOR: A).

**PROPUESTA (a calibrar) — el protocolo mínimo:**

1. **Peso antes y después**, misma báscula, desnudo o con ropa seca idéntica, **secándose el
   sudor**. *(Sin esto, el sudor atrapado infraestima un 8–10 %.)*
2. **Volumen bebido** durante la sesión.
3. **Si orinó, apuntarlo.** *(Sin corregir, sobreestima un 16 % en calor y un 37 % en frío.)*
4. Anotar **duración, WBGT y disciplina**: la cifra solo vale para condiciones parecidas.
5. **Repetir ~4 veces** en condiciones distintas (fresco / calor seco / calor húmedo).
   *(Aritmética mía sobre el CV de Smith 2021: ~4 sesiones para un IC 95 % de ±10 %; ~15 para
   ±5 %. **Ningún trabajo publicado prescribe un número mínimo** — es inferencia, no doctrina.)*
6. **Repetir en verano lo medido en invierno**: la aclimatación cambia el sudor (+163 mL/h) y el
   sodio (−20/−22 mmol/L), y la estación es uno de los dos únicos predictores que sobreviven en
   Baker 2022.
7. **Ignorar diferencias menores del ~5 %**: es ruido (Baker 2017).

Fórmula: `tasa de sudoración (L/h) = (peso_antes − peso_después + bebido − orinado) / horas`.

> ⚠️ **Tres avisos que van en el código, no en la documentación.**
> **(1)** Lo que se obtiene es una **tasa de sudoración**, no una **prescripción de bebida**.
> Sudar 1,4 L/h **no** implica beber 1,4 L/h — el COI es explícito: «hydration should **not aim
> to fully compensate**».
> **(2)** La báscula **sobreestima** el sudor (~15 %) y el déficit hídrico efectivo **hasta
> 3,2×**. **No mostrar nunca un «% de deshidratación».**
> **(3)** La señal de alarma **no** es perder peso: es **ganarlo**. «The presence of weight gain
> is positive indicator that ... **water overload is present**» (consenso EAH). En Ironman, el
> 73 % de los casos graves **mantuvo o ganó** peso; y el 56–61 % de los finalistas españoles
> perdió >3 % sin incidente.

### (e) Lo que la app **sí** puede hacer hoy, sin inventarse nada

**PROPUESTA (a calibrar), por relación valor/riesgo:**

1. **Silencio por debajo de ~60 min.** Respaldado, gratis, y elimina la mayor parte del riesgo.
2. **La palanca con precedente medido: educación + expectativa de avituallamiento.** Es lo que
   llevó la EAH de un Ironman **del 18 % al 1,8 %**. Es lo más parecido a un resultado clínico
   que una app puede replicar.
3. **Mostrar el WBGT y su bandera**, con **el dueño correcto de la tabla en pantalla** y sin
   acción de cancelación. *(Coherente con la decisión del coach del 2026-08-15.)*
4. **Avisar del primer día caluroso del año** (Racinais 2015). Gratis y respaldado.
5. **Calcular la aclimatación real del atleta** desde el histórico de WBGT (el proyecto ya guarda
   `weather jsonb` por actividad) y usarla para el **ajuste de ritmo** — con parámetro
   **separado** del de hidratación, porque van en direcciones opuestas.
6. **Avisar de la deriva cardíaca** en calor, en vez de tocar el objetivo cuando el atleta va por
   potencia o por pulso.
7. **Ofrecer el protocolo de pesada** como tarea puntual y acumulativa, con banda de confianza que
   se estreche con cada repetición, y **recordar repetirlo al cambiar de estación**.
8. **Clasificar en 3 bandas** (baja / media / alta) en vez de dar cifras.
9. **El día de la prueba: cruzar avituallamientos con WBGT previsto** y señalar tramos largos sin
   puesto. Logística, no fisiología.
10. **Sodio: solo en el cuadrante estrecho** — sesión larga **y** reposición >70–80 % del líquido.
    Fuera de ahí, la frase honesta es la de McCubbin: «Athletes can therefore choose sodium intake
    **according to taste preferences rather than physiological need**».
11. **Natación: nada.** El dato disponible (0,31 L/h) apunta a que el sudor en piscina es marginal.

---

## 11. Referencias

**Posiciones de organismo y consensos**

1. ACSM; Sawka MN, Burke LM, Eichner ER, Maughan RJ, Montain SJ, Stachenfeld NS (2007). *ACSM
   position stand. Exercise and fluid replacement.* Med Sci Sports Exerc 39(2):377–390.
   DOI 10.1249/mss.0b013e31802ca597. **(Vigente; verificado en acsm.org.)**
2. Convertino VA, et al. (1996). *ACSM position stand. Exercise and fluid replacement.* Med Sci
   Sports Exerc 28(1):i–vii.
3. American College of Sports Medicine (1996). *Heat and cold illnesses during distance running.*
   Med Sci Sports Exerc 28(12):i–x. PMID 8970149.
4. Roberts WO, Armstrong LE, Sawka MN, Yeargin SW, Heled Y, O'Connor FG (2023). *ACSM Expert
   Consensus Statement on Exertional Heat Illness.* Curr Sports Med Rep 22(4):134–149.
   PMID 37036463. **(Sustituye al position stand de 2007. Publicado idéntico también en
   2021;20(9):470–484, PMID 34524191.)**
5. Thomas DT, Erdman KA, Burke LM (2016). *Nutrition and Athletic Performance.* Med Sci Sports
   Exerc 48(3):543–568. DOI 10.1249/MSS.0000000000000852.
6. IOC consensus statement on sports nutrition 2010. J Sports Sci 29(Suppl 1):S3–S4.
   DOI 10.1080/02640414.2011.619349.
7. Racinais S, Hosokawa Y, Akama T, et al. (2023). *IOC consensus statement on recommendations and
   regulations for sport events in the heat.* Br J Sports Med 57(1):8–25.
   DOI 10.1136/bjsports-2022-105942.
8. Racinais S, Alonso JM, Coutts AJ, et al. (2015). *Consensus recommendations on training and
   competing in the heat.* Br J Sports Med 49(18):1164–1173. DOI 10.1136/bjsports-2015-094915;
   y Sports Med 45:925–938, DOI 10.1007/s40279-015-0343-6.
9. McCubbin AJ, et al. (2020). *Sports Dietitians Australia Position Statement: Nutrition for
   Exercise in Hot Environments.* Int J Sport Nutr Exerc Metab 30(1):83–98.
   DOI 10.1123/ijsnem.2019-0300.
10. McDermott BP, Anderson SA, Armstrong LE, Casa DJ, Cheuvront SN, Cooper L, Kenney WL,
    O'Connor FG, Roberts WO (2017). *NATA Position Statement: Fluid Replacement for the Physically
    Active.* J Athl Train 52(9):877–895. DOI 10.4085/1062-6050-52.9.02.
11. Casa DJ, et al. (2015). *NATA Position Statement: Exertional Heat Illnesses.* J Athl Train
    50:986–1000. DOI 10.4085/1062-6050-50.9.07.
12. Tiller NB, Roberts JD, Beasley L, et al. (2019). *ISSN Position Stand: nutritional
    considerations for single-stage ultra-marathon.* J Int Soc Sports Nutr 16:50.
    DOI 10.1186/s12970-019-0312-9.
13. Hew-Butler T, Rosner MH, Fowkes-Godek S, et al. (2015). *Statement of the Third International
    Exercise-Associated Hyponatremia Consensus Development Conference.* Clin J Sport Med
    25(4):303–320. DOI 10.1097/JSM.0000000000000221 (y Br J Sports Med 49:1432–1446,
    DOI 10.1136/bjsports-2015-095004).
14. Hew-Butler T, Loi V, Pani A, Rosner MH (2017). *Exercise-Associated Hyponatremia: 2017
    Update.* Front Med 4:21. DOI 10.3389/fmed.2017.00021.
15. Institute of Medicine (US) Committee on Military Nutrition Research; Marriott BM, ed. (1993).
    *Nutritional Needs in Hot Environments.* National Academies Press.

**Tasa de sudoración: determinantes, rangos, biofísica y predicción**

16. Gagnon D, Jay O, Kenny GP (2013). J Physiol 591(11):2925–2935. DOI 10.1113/jphysiol.2012.248823.
17. Cramer MN, Bain AR, Jay O (2012). Exp Physiol 97(5):572–582. DOI 10.1113/expphysiol.2011.061374.
18. Harker K, Heenan LJ, Hugard S, Jay O, Cheuvront SN, Simmons GH (2026). J Appl Physiol.
    DOI 10.1152/japplphysiol.90043.2026.
19. Bright FM, Clark B, Jay O, Périard JD (2025). Scand J Med Sci Sports 35(3):e70041.
    DOI 10.1111/sms.70041.
20. Baldwin JW, Benmarhnia T, Ebi KL, Jay O, Lutsko NJ, Vanos JK (2023). *Humidity's Role in
    Heat-Related Health Outcomes: A Heated Debate.* Environ Health Perspect. DOI 10.1289/EHP11807.
21. Simmons GH, Heenan LJ, Hugard S, Smith BJ, Lucernoni KM, Jay O, Cheuvront SN, Harker K (2026).
    J Appl Physiol. PMID 42632039.
22. Barnes KA, Anderson ML, Stofan JR, Dalrymple KJ, Reimel AJ, Roberts TJ, Randell RK, Ungaro CT,
    Baker LB (2019). J Sports Sci 37(20):2356–2366. DOI 10.1080/02640414.2019.1633159.
23. Baker LB, Barnes KA, Anderson ML, Passe DH, Stofan JR (2016). J Sports Sci 34(4):358–368.
    DOI 10.1080/02640414.2015.1055291.
24. Baker LB (2017). Sports Med 47(Suppl 1):111–128. DOI 10.1007/s40279-017-0691-5.
25. Gonzalez RR, Cheuvront SN, Montain SJ, Goodman DA, Blanchard LA, Berglund LG, Sawka MN (2009).
    J Appl Physiol 107(2):379–388. DOI 10.1152/japplphysiol.00089.2009.
26. Shapiro Y, Pandolf KB, Goldman RF (1982). Eur J Appl Physiol Occup Physiol 48(1):83–96.
    DOI 10.1007/BF00421168. **⚠ Original NO recuperado.**
27. Cheuvront SN, Montain SJ, Goodman DA, Blanchard L, Sawka MN (2007). Eur J Appl Physiol
    101(2):215–224. DOI 10.1007/s00421-007-0492-x.
28. Jay O, Périard JD, Hunt L, Ren H, Suh H, Gonzalez RR, Sawka MN (2024) *(interior)*. J Appl
    Physiol 137(4):1014–1020. DOI 10.1152/japplphysiol.00829.2023.
29. Jay O, Périard JD, Clark B, Hunt L, Ren H, Suh H, Gonzalez RR, Sawka MN (2024) *(exterior)*.
    J Appl Physiol 136:1478–1487. DOI 10.1152/japplphysiol.00831.2023.
30. Bandiera D, de Bardonnèche J, Margout-Jantac D, et al. (2025). Front Physiol.
    DOI 10.3389/fphys.2025.1717275.
31. de Korver R, Kingma B, Havenith G, Kuklane K, Kenny GP, Meade RD, Frijns A (2025). Temperature.
    DOI 10.1080/23328940.2025.2508534.
32. Smith JW, Bello ML, Price FG (2021). Nutrients 13(6):1807. DOI 10.3390/nu13061807.
33. Peel JS, McNarry MA, Heffernan SM, Nevola VR, Kilduff LP, Waldron M (2022). PLOS ONE
    17(12):e0278652. DOI 10.1371/journal.pone.0278652.
34. Maughan RJ, Shirreffs SM, Leiper JB (2007). J Sports Sci 25(7):797–804.
    DOI 10.1080/02640410600875143.
35. King RF, Cooke C, Carroll S, O'Hara J (2008). J Sports Sci 26(12):1361–1363.
    DOI 10.1080/02640410802192768.
36. Maughan RJ, Dargavel LA, Hares R, Shirreffs SM (2009). Int J Sport Nutr Exerc Metab
    19(6):598–606. DOI 10.1123/ijsnem.19.6.598.
37. Henkin SD, Sehl PL, Meyer F (2010). Int J Sports Physiol Perform 5(3):359–366.
    DOI 10.1123/ijspp.5.3.359. **(Citado solo para desmentir su mala cita.)**

**Deshidratación, rendimiento y estrategia de bebida**

38. Goulet EDB (2011). Br J Sports Med 45(14):1149–1156. DOI 10.1136/bjsm.2010.077966.
39. Goulet EDB (2013). Br J Sports Med 47(11):679–686. DOI 10.1136/bjsports-2012-090958.
40. Goulet EDB, Hoffman MD (2019). Sports Med 49(2):221–232. DOI 10.1007/s40279-018-01051-z.
41. Holland JJ, Skinner TL, Irwin CG, Leveritt MD, Goulet EDB (2017). Sports Med 47(11):2269–2284.
    DOI 10.1007/s40279-017-0739-6.
42. Wall BA, Watson G, Peiffer JJ, Abbiss CR, Siegel R, Laursen PB (2015). Br J Sports Med
    49(16):1077–1083. DOI 10.1136/bjsports-2013-092417.
43. James LJ, Funnell MP, James RM, Mears SA (2019). Sports Med 49(Suppl 2):103–114.
    DOI 10.1007/s40279-019-01188-5.
44. Sage SA, Smaira FI, Aldous JWF, Morris MG, Blow A, Tye J, Newell ML (2026). Eur J Appl Physiol
    126(8):4295–4309. DOI 10.1007/s00421-026-06245-2. **(COI: Precision Fuel and Hydration.)**
45. Bardis CN, et al. (2017). Med Sci Sports Exerc 49:1244–1251.

**Hiponatremia, golpe de calor y epidemiología**

46. Almond CSD, Shin AY, Fortescue EB, et al. (2005). N Engl J Med 352(15):1550–1556.
    DOI 10.1056/NEJMoa043901.
47. Armstrong LE, McDermott BP, Young SL, Casa DJ (2025). Open Access J Sports Med 16:159–177.
    DOI 10.2147/OAJSM.S556848. **(COI: honorarios de Gatorade.)**
48. Klingert M, Nikolaidis PT, Weiss K, Thuany M, Chlíbková D, Knechtle B (2022). J Clin Med
    11:6775. DOI 10.3390/jcm11226775.
49. Yankelson L, Sadeh B, Gershovitz L, et al. (2014). J Am Coll Cardiol 64:463–469.
    DOI 10.1016/j.jacc.2014.05.025.
50. Périard JD, DeGroot D, Jay O (2022). Exp Physiol. DOI 10.1113/EP090686.
51. Lee JKW, Tan B, Ogden HB, Chapman S, Sawka MN (2022). Exp Physiol. DOI 10.1113/EP090149.
52. Nolte HW, Hew-Butler T, Noakes TD, Duvenage CS (2015). Phys Sportsmed 43(1):93–98.
    DOI 10.1080/00913847.2015.1001714.
53. Krabak BJ, Lipman GS, Waite BL, Rundell SD (2017). Wilderness Environ Med 28:291–298.
    DOI 10.1016/j.wem.2017.05.008.
54. Bennett BL, Hew-Butler T, Rosner MH, Myers T, Lipman GS (2020). Wilderness Environ Med
    31:50–62. DOI 10.1016/j.wem.2019.11.003.
55. Hoffman MD, Bross TL III, Hamilton RT (2016). *Are we being drowned by overhydration advice on
    the Internet?* Phys Sportsmed 44:343–348. DOI 10.1080/00913847.2016.1222853.
56. Speedy DB, et al. (1999). Med Sci Sports Exerc. PMID 10378907; y (2000) Clin J Sport Med.
    PMID 10695851 / 11086754; y (2001) PMID 11176145.
57. Hew-Butler T, et al. (2007). PMID 17414479. **(Ironman Sudáfrica, n = 181.)**
58. Del Coso J, et al. (2014). J Sports Sci 32:1680–1687. PMID 24825571.
59. Danz M, et al. (2016). N Engl J Med 374(10):997–998. DOI 10.1056/NEJMc1510409.
60. López de Lara D, et al. (2022). Front Nutr. DOI 10.3389/fnut.2021.781229.
61. Stearns RL, et al. (2024). J Athl Train 59:304–309. DOI 10.4085/1062-6050-0065.23.

**Sodio, electrolitos y calambres**

62. Baker LB, et al. (2022). J Appl Physiol. PMID 36227164. **(n = 1.944; 17–23 % de varianza.)**
63. Baker LB, et al. (2018). J Appl Physiol. PMID 29420145; y (2020) Physiol Rep. PMC7399373.
64. Ranchordas M, et al. (2017). J Int Soc Sports Nutr 14:40. DOI 10.1186/s12970-017-0197-4.
    **(COI: 3/7 autores de Precision Hydration.)**
65. Lara B, et al. (2017). Scand J Med Sci Sports. PMID 26661748.
66. Buono MJ, et al. (2007). J Appl Physiol 103:990–994. PMID 17600161; y (2018) J Therm Biol
    71:237–240. DOI 10.1016/j.jtherbio.2017.12.001.
67. Chinevere TD, et al. (2008). PMID 18408609.
68. McCubbin AJ, et al. (2019). Eur J Appl Physiol. PMID 31377851.
69. McCubbin AJ (2023). Eur J Sport Sci. PMID 35616504; y (2025) *Sodium intake for athletes...*
    Performance Nutrition. DOI 10.1186/s44410-025-00011-9.
70. McCubbin AJ, Costa RJS (2024). Int J Sports Physiol Perform. PMID 37944507.
71. Hoffman MD, Stuempfle KJ (2015). Med Sci Sports Exerc. PMID 25551404; (2016) J Strength Cond
    Res. PMID 26907835; (2016) Res Sports Med 24(1):94–103. DOI 10.1080/15438627.2015.1126278.
72. Lipman GS, et al. (2021). Sports Med Open. PMID 33594588.
73. Schwellnus MP, et al. (2004). Br J Sports Med. PMID 15273192; y (2011) PMID 21402566.
74. Miller KC, et al. (2020). Int J Sport Nutr Exerc Metab. PMID 32335535; y Szymanski/Miller
    (2022) J Strength Cond Res. PMID 35482541.
75. Hoffman MD, White DJ (2020). Appl Physiol Nutr Metab. PMID 31163112.

**Calor, aclimatación, competición**

76. McDonald P, Brown HA, Topham TH, Kelly MK, Jardine WT, Carr A, Sawka MN, Woodward AP, Clark B,
    Périard JD (2025). Compr Physiol 15(3):e70017. DOI 10.1002/cph4.70017.
77. Tyler CJ, Reeve T, Hodges GJ, Cheung SS (2016). Sports Med 46(11):1699–1724.
    DOI 10.1007/s40279-016-0538-5 (erratum 46(11):1771).
78. Tyler CJ, Notley SR (2024). Exp Physiol 109:1267–1273. DOI 10.1113/EP091536.
79. Daanen HAM, Racinais S, Périard JD (2018). Sports Med 48(2):409–430.
    DOI 10.1007/s40279-017-0808-x.
80. Akerman AP, Tipton M, Minson CT, Cotter JD (2016). Temperature 3:412–436.
81. Jardine WT, et al. (2023). Sports Med 53(11):2111–2134. DOI 10.1007/s40279-023-01885-2;
    y (2025) Int J Sports Physiol Perform 20:770–778. DOI 10.1123/ijspp.2024-0268.
82. Convit L, et al. (2025). Int J Sport Nutr Exerc Metab 35:99–111. DOI 10.1123/ijsnem.2024-0125.
83. van Rosendal SP, Osborne MA, Fassett RG, Coombes JS (2010). Sports Med 40(2):113–129.
    DOI 10.2165/11530760-000000000-00000.
84. Costa RJS, et al. (2017). Appl Physiol Nutr Metab 42:547–557. DOI 10.1139/apnm-2016-0453.
85. Lambert GP, et al. (2008). Int J Sports Med 29:878–882.
86. Houmard JA, et al. (1991). Med Sci Sports Exerc 23:320–325. PMID 2020270.
87. Rehrer NJ, et al. (1989). Int J Sports Med 10(Suppl 1):S22–S25; y (1992) Int J Sport Nutr
    2:48–59.
88. Gisolfi CV (2000). News Physiol Sci 15:114–119.

**Índices térmicos y umbrales**

89. Havenith G, Smallcombe JW, Hodder S, Jay O, Foster J (2024). J Appl Physiol 137(2):312–328.
    DOI 10.1152/japplphysiol.00613.2023.
90. Bandiera D, Garrandes F, Kowalski J, Adami PE, Racinais S, Matzarakis A, Pitsiladis YP,
    Tessitore A, Bermon S (2026). Br J Sports Med 60(7):534–542. DOI 10.1136/bjsports-2025-110822.
91. Bartman NE, Vargas NT, Cavuoto LA, Hostler D, Pryor RR (2024). Temperature (Austin).
    PMID 39583902.
92. Oyama T, Fujii M, Nakajima K, Takakura J, Hijioka Y (2023). Temperature (Austin) 11(1):92–106.
    DOI 10.1080/23328940.2023.2210477.
93. James C, ... Racinais S, Chalmers S, Migliorini S, Wu K, Pitsiladis Y (2025). Sports Med
    55(6):1515–1526. PMID 40146472.
94. Roberts WO (2010). Med Sci Sports Exerc 42(2):226–232. PMID 19927037.
95. Liljegren JC, Carhart RA, Lawday P, Tschopp S, Sharp R (2008). J Occup Environ Hyg
    5(10):645–655. DOI 10.1080/15459620802310770.
96. Bernard TE, Barrow CA (2013). Industrial Health 51:79–85.
97. Cooper E, Grundstein A, Rosen A, Miles J, Ko J, Curry P (2017). J Athl Train 52(12):1161–1167.
    DOI 10.4085/1062-6050-52.12.18.
98. Ahn Y, Tuholske C, Parks RM (2024). GeoHealth 8(1):e2023GH000923.
99. **World Triathlon Competition Rules 2026**, §10.3 (enmiendas de 13-dic-2025 y 31-mar/29-abr-2026).
100. **World Athletics**, *Competition Medical Guidelines for World Athletics Series Events*,
     2ª ed., octubre 2020.

---

## 12. Qué subiría la confianza si se quiere profundizar

1. **Concentración de sodio de Barnes 2019** (media, DE y rango) — el texto completo está tras un
   403; hoy se usa Baker 2016 como sustituto verificado.
2. **El original de Shapiro 1982**, para cerrar la única ecuación citada de segunda mano.
3. **Fuente primaria de las 67 muertes por EHS** (Kucera 2020), hoy citada de segunda mano.
4. **Triatlón de media distancia** — el formato más común entre los atletas del entrenador. La
   evidencia recuperada es de Ironman completo y de ultra.
5. **Estudios en mujeres**: casi toda la evidencia mecanicista es en hombres (Jardine 2023: 361 de
   403).
6. **Un estudio que compare punto de rocío / HR / presión de vapor como predictores de la TASA DE
   SUDORACIÓN sobre el mismo dataset de atletas.** Ese hueco parece real y es justo el que la app
   necesitaría.
7. **El equivalente triatlético de la curva de Roberts**: bajas por 1.000 estratificadas por WBGT.

---

> **Nada de este documento es DOCTRINA del entrenador todavía.** Son insumos verificados para que
> él decida. Las cinco decisiones que le corresponden a él y no a mí:
> **(1)** si la app muestra banderas de WBGT y con qué umbrales (hay casi **12 °C** entre el más
> conservador con siniestralidad real y el más permisivo de federación);
> **(2)** si el mensaje por defecto es «bebe a la sed» — que respalda el consenso de seguridad
> pero **contradice** a la NATA;
> **(3)** si se ofrece el protocolo de pesada, a quién, y con cuántas repeticiones antes de
> mostrar un número;
> **(4)** el umbral de duración por debajo del cual la app calla (la evidencia sugiere ~60 min);
> **(5)** si el aviso de sobrehidratación (ganancia de peso) se muestra, y con qué palabras —
> es el único mensaje de este informe con un precedente de reducción de daño medido (18 % → 1,8 %).
