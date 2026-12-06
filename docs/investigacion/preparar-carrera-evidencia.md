# Preparar una carrera — brief de evidencia para un informe por reglas

**Fecha:** 2026-11-27 · **Para:** el informe de preparación de carrera que la app genera **por reglas**
(ningún número sale de una IA). **Público:** populares de medio maratón y maratón, y triatletas de
sprint a distancia Ironman.
**Se apoya en:** [`hidratacion-y-calor-evidencia.md`](hidratacion-y-calor-evidencia.md) (su §10 manda
sobre todo lo que sea líquido, sodio y calor) y en el borrador parado
[`docs/specs/nutricion/PROPUESTA.md`](../specs/nutricion/PROPUESTA.md).
**Decisiones del dueño que este documento respeta:** hidratación y sodio **en bandas**; hidratos por
hora **en gramos**.

---

## 0. Cómo leer este documento

### 0.1 Etiquetas

Las mismas que el brief de hidratación:

| Etiqueta | Significa |
|---|---|
| **DOCTRINA** | Lo dice una fuente **verificada** (posición de organismo o estudio primario). Es un insumo: el entrenador decide si la adopta. |
| **PROPUESTA** | Lo sugiere este documento y nadie lo ha aprobado. Los números van marcados **«a calibrar»**. |
| **RECOMENDACIÓN DE ENTRENADOR** | Cifra de un coach o de una herramienta comercial. **No está medida**; se cita para que se vea de dónde sale. |

> ⚠️ **Procedencia.** Esto es literatura externa, no el corpus del entrenador. Las decisiones de
> doctrina se **trasladan** al entrenador, no se contestan aquí.

### 0.2 Escala de certeza (estilo GRADE)

| Grado | Significa |
|---|---|
| **ALTA** | Meta-análisis o posición de varios organismos con evidencia convergente. |
| **MODERADA** | Varios ensayos que apuntan igual, o un meta-análisis con n pequeño. |
| **BAJA** | Un solo ensayo pequeño, observacional grande, o extrapolación desde otra población. |
| **MUY BAJA** | Opinión de entrenador, herramienta comercial, o un solo estudio con n < 10. |
| **AUSENTE** | Buscado y no encontrado. El número lo pone el entrenador. |

### 0.3 Estrategia de búsqueda (reproducible)

PubMed vía **E-utilities** (`esearch`/`esummary`/`efetch`) para verificar autor, año, revista, páginas
y DOI de **cada** cita, y para leer los resúmenes; **Europe PMC REST** (`fullTextXML`) para los textos
completos abiertos; webs de organismos (EFSA, DGE) y, para las cifras de entrenador, las páginas
originales.

Términos (en inglés): *carbohydrate intake during exercise guidelines; carbohydrate dose-response
performance; glucose fructose multiple transportable; gut training gastrointestinal symptoms;
carbohydrate loading glycogen supercompensation women; pre-race carbohydrate marathon; low FODMAP
athletes; low fibre diet; tapering meta-analysis endurance; marathon taper recreational; sleep
before competition athletes; jet lag athletes systematic review; heat acclimatisation consensus; hot
water immersion heat acclimation; marathon pacing sex; critical speed marathon; Riegel race time
prediction recreational; weather marathon performance WBGT; Ironman cycling pacing power; cycling
intensity subsequent running triathlon; run pacing triathlon; caffeine position stand; IOC supplements
consensus; EFSA caffeine safety; REDs consensus; ibuprofen ultramarathon; midlatitude weather
predictability limit.*

**Qué se leyó en texto completo y qué no.** Texto completo: Jeukendrup 2014, Morton 2026, Smyth &
Lawlor 2021, Vickers & Vertosick 2016, El Helou 2012, Racinais 2015 (consenso de calor), IOC 2018
(suplementos), DGE 2020 (web de la revista). **Todo lo demás, solo el resumen de PubMed**; cuando una
cifra sale del resumen, se dice.

**Ninguna cifra está reconstruida de memoria.** Lo que no se pudo anclar va marcado **⚠ NO
VERIFICADO**.

### 0.4 Conflicto de interés — mirarlo antes que los números

| Fuente | Vínculo |
|---|---|
| Jeukendrup 2014; Smith 2013 (dosis-respuesta de hidratos) | **Gatorade Sports Science Institute** (afiliación en el propio artículo) |
| Morton 2026 (subir el techo a 120 g/h); Hearris 2022 (120 g/h tolerado) | **Science in Sport** (consultoría, financiación y un autor empleado) |
| Rowlands 2015 (glucosa + fructosa) | Coautores de **Nestlé** e **Intertek** |
| ISSN 2021 (cafeína) | Varios autores en consejos de **Dymatize** y otras marcas; la ISSN recibe dinero de vendedores de cafeína |
| Bosquet 2007, Wang 2023, Smyth 2021, Vickers 2016, Deaner 2015, Grgic 2020, IOC 2018 | Sin conflicto comercial declarado |

**Patrón honesto:** las cifras **más altas** de hidratos por hora (90 → 120 g/h) vienen de grupos
financiados por quien vende geles. Eso no las invalida, pero pide tratarlas como **techo para
entrenados**, no como objetivo por defecto.

### 0.5 Población: el sesgo que lo cruza todo

- Casi todo lo cuantitativo sobre hidratos procede de **hombres entrenados, en laboratorio, en
  bici**. El pie de la figura de Jeukendrup 2014 lo dice: *«These recommendations are for well
  trained athletes. Aspiring athletes may need to adjust these recommendations downwards»*.
- Morton 2026 reconoce que su modelo sale de datos de **hombres** de nivel 2 a 5 y que las tasas
  absolutas **«are likely not applicable for female athletes»**.
- En 2026 la ACSM dedicó una sesión entera a la pregunta **«¿son las guías de nutrición demasiado de
  élite para los populares?»**, incluida la de hidratos en maratón (Aussieker 2026). **Solo se leyó el
  resumen**: no se sabe qué concluyeron.
- Lo que sí hay de populares es **observacional y grande** (maratón: 91.929 actuaciones en Deaner 2015,
  158.000 corredores en Smyth 2021) o **un ensayo de campo pequeño** (Hansen 2014, n = 28).

---

## 1. Hidratos durante la carrera

### 1.1 Las bandas por duración

**DOCTRINA (ACSM 2016, citada por Morton 2026):** «CHO intakes of **30–60 g/h** (for endurance
exercise ... lasting **1–2.5 h**) and **90 g/h**, the latter dose targeted to "ultraendurance" exercise
that is **>2.5 to 3 h** in duration».

**DOCTRINA (Jeukendrup 2014, resumen):** alrededor de **1 h**, «a mouth rinse or small amounts of
carbohydrate can result in a performance benefit»; una sola fuente de hidrato se oxida «up to
approximately **60 g/h**», recomendación para **2–3 h**; en ultrafondo, «approximately **90 g/h**», y a
esas tasas «must be a **multiple transportable** carbohydrates».

**DOCTRINA (Burke 2011, resumen):** ~1 h → pequeñas cantidades o enjuague; **30–60 g/h** para lo más
largo; **>2,5 h**, hasta **90 g/h**.

**Y la clave para nuestro público (Jeukendrup 2014, texto):** «Athletes who perform at absolute
intensities that are lower will have lower carbohydrate oxidation rates and the amounts ... should be
adjusted **(downwards)**». Y: «Carbohydrate intake advice is **independent of body weight** as well as
training status».

| Duración prevista de la prueba | Banda | Tipo de hidrato |
|---|---|---|
| < 45 min | **Nada** que recomendar | — |
| 45–75 min | **Pequeñas cantidades o enjuague**; sin objetivo en gramos | Cualquiera |
| 75 min – 2,5 h | **30–60 g/h** | Una sola fuente vale |
| > 2,5 h | **60–90 g/h** | **Glucosa + fructosa** por encima de ~60 g/h |

⚠️ **El corte de 45 min es de la ACSM 2016 y NO está verificado en primaria:** su texto completo no
se pudo leer (403). Jeukendrup y Burke dicen «~1 h» sin dar el corte. **Parámetro a calibrar.**

- **Certeza: ALTA** para la forma (más duración, más hidrato); **MODERADA** para las cifras exactas en
  populares (la población de origen es otra).
- **Revisión sistemática que la sostiene:** de **61 estudios (n = 679)**, el **82 %** mostró beneficio, y
  el beneficio **crece con la duración** (p = 0,0036). En pruebas de ~1 h, «the type and (or) amount of
  CHO ... appear **completely irrelevant**» (Stellingwerff & Cox 2014).

### 1.2 La dosis-respuesta: hay meseta

- **Smith 2013** (n = 51 ciclistas y triatletas, 2 h + contrarreloj de 20 km): mejoras estimadas de
  **1,0 / 2,0 / 3,0 / 4,0 / 4,7 %** a **9 / 19 / 31 / 48 / 78 g/h**, con «diminishing performance
  enhancement» por encima de **78 g/h**. Mezcla 1:1:1 glucosa-fructosa-maltodextrina. **Certeza:
  MODERADA** (un ensayo grande, multicentro, financiado por GSSI).
- **Leerlo bien:** la curva sube rápido y se aplana. **Pasar de 0 a 30 g/h compra más que pasar de 60 a
  90.** Para un popular que hoy toma 0, el primer paso es el que importa.

### 1.3 Una fuente o dos (glucosa:fructosa)

- **Rowlands 2015** (14 estudios, hombres, sobre todo bici, 2,5–3 h): frente a la misma cantidad de
  glucosa sola, la mezcla fructosa:glucosa **0,5–1,0:1** a **1,3–2,4 g/min** (78–144 g/h) mejoró la
  potencia media un **1–9 %**; a **≥1,7 g/min** la mejora fue mayor (4–9 %) que a 1,4–1,6 g/min (1–3 %).
  Ratio **0,8:1** a 1,5–1,8 g/min, el mejor. **Certeza: MODERADA.**
- **Traducción al motor:** por **debajo de ~60 g/h no hace falta** pedir mezcla (Jeukendrup 2014: una
  sola fuente llega a ~60 g/h). Por encima, sí.
- **El formato da igual a 120 g/h:** bebida, gel, gominola o mezcla oxidaron lo mismo (pico 1,56–1,66
  g/min; n = 9 hombres entrenados; Hearris 2022, **COI Science in Sport**).

### 1.4 El techo: 90 g/h es el consenso; 120 g/h, una propuesta de parte

- **Morton 2026** (revisión, **COI Science in Sport**): «the upper limit of CHO intake could increase
  from 90 to **120 g/h** (**at least for trained participants**)»; las ingestas de **120–200 g/h** que se
  ven en el pelotón «**not yet substantiated** by current scientific research».
- **Certeza de 120 g/h para un popular: MUY BAJA.** Ningún ensayo en populares.
- **PROPUESTA:** techo del motor **90 g/h**; **nunca** 120 g/h por defecto.

### 1.5 Carrera a pie frente a bici

- **Oxidan igual.** A ~60 % del VO₂máx durante 2 h, la oxidación de una bebida de glucosa:fructosa fue
  **1,25 vs 1,19 g/min** (carrera vs bici; n.s.; n = 8; Pfeiffer 2011). Los datos de bici **sí** se
  pueden trasladar a la carrera **en oxidación**.
- **Pero el estómago no.** Correr da **más síntomas** digestivos que pedalear (Costa 2017, citado en el
  brief de hidratación §7.4). En competición real, los maratonianos toman **35 ± 26 g/h** de media
  frente a **62–71 g/h** en Ironman (Pfeiffer 2012, n = 221).
- **El ensayo de campo que importa para el maratón popular** (Hansen 2014, Copenhague, n = 28 no
  élite, pareados por su 10 km): el grupo con plan (**~60 g/h** de maltodextrina+glucosa en gel, ~0,75 L
  de agua y 90 mg de cafeína por hora) corrió **3:38:31 vs 3:49:26** (**−10:55 min, −4,7 %**, p = 0,010,
  ES −0,43), **sin más síntomas**. **Certeza: BAJA** (un ensayo, n pequeño, la cafeína va dentro del
  paquete y no se puede separar).
  - ⚠️ Ese plan incluía **0,06 g de sodio/h y ~0,75 L/h**. **Esas cifras NO se copian**: chocan con el
    §10(c) del brief de hidratación. Del estudio se toma solo el hidrato.

### 1.6 Triatlón: más hidrato, mejor tiempo… y más náusea

- En Ironman, la tasa de hidrato **se correlacionó con el tiempo final** (r = −0,55 y −0,48) **y**
  con más náusea y flatulencia. Rango real **6–136 g/h**. Síntomas graves: **~31 %** en Ironman, 14 % en
  70.3, 4 % en maratón (Pfeiffer 2012). **Certeza: BAJA** (encuesta, correlación).
- **Comer justo antes de nadar es mala idea:** en 55 triatletas de medio Ironman, **«All individuals who
  had eaten within 30 min of the start vomited while swimming»** (Rehrer 1992, observacional).

### 1.7 Sexo

- En mujeres entrenadas, la oxidación de glucosa sola **toca techo a 60 g/h**: 0,50 g/min a 60 g/h y
  0,48 a 90 g/h (n = 8; Wallis 2007). Coincide con el techo de una sola fuente de los hombres.
- Las comparaciones directas hombre–mujer tienen **6–8 por grupo**; Morton 2026 no ve diferencias
  claras pero pide estudios mayores.
- **Veredicto:** **no hay base para una banda distinta por sexo.** Sí la hay para decir que la
  evidencia en mujeres es escasa. **Certeza: BAJA.**

### 1.8 Entrenar el estómago

- **2 semanas bastan para notar efecto:** correr **1 h al día a 60 % del VO₂máx tomando 90 g/h**
  redujo molestias totales, altas y bajas, y náusea, y bajó la malabsorción (H₂ espirado 13 → 6 ppm);
  la distancia del test subió de 11,7 a 12,3 km. El grupo placebo no cambió (n = 18; Miall 2018).
  Costa 2017 (mismo grupo): síntomas **−60 %** y distancia **+5,2 %**.
- **Más largo, cambia la oxidación:** 28 días con hidratos en cada entreno subieron la glucosa
  exógena oxidada de **54,6 a 63,6 g** en 100 min (n = 16; Cox 2010) — aunque el rendimiento final
  mejoró igual en los dos grupos.
- **Solo hay ~8 estudios** de entrenamiento del intestino en toda la literatura (Martinez 2023, en el
  brief de hidratación §7.3).
- **La DGE es más cauta:** «more research is needed on whether this is necessary, feasible, and
  tolerable», y desaconseja estrenar estrategias antes de una prueba importante (König 2020).
- **Certeza: MODERADA** para «reduce síntomas»; **BAJA** para «mejora el rendimiento».
- **Cuánto subir sobre lo ya tolerado y en cuántas semanas** (pc-reglas-1.5, 4-dic): en
  [`entrenar-el-intestino-y-tirada-larga.md`](entrenar-el-intestino-y-tirada-larga.md) §1–§2.
- **Cómo:** en las tiradas largas y sesiones a ritmo de carrera, con los **mismos productos** que se
  usarán, a la **tasa objetivo**, durante **≥ 2 semanas**. El IOC lo exige para cualquier ayuda: «should
  be thoroughly trialled in training or simulated competition before being used in competition»
  (Maughan 2018).

### 1.9 Lo que NO se dice sobre hidratos en carrera

- Un objetivo por **kilo de peso** (g/kg/h): la guía es **independiente del peso** (Jeukendrup 2014).
- **120 g/h** (ni más) como recomendación a un popular.
- Que el hidrato «se suma» al líquido: las soluciones concentradas **frenan** la absorción de agua
  (Jeukendrup 2014) y las hipertónicas se asocian a molestias graves (40 % vs 11 %, Rehrer 1992).
- Cualquier tasa **no ensayada** en entrenamiento.

---

## 2. Carga de hidratos y comida previa

### 2.1 ¿Quién se beneficia? Por duración

- **No en 60–90 min:** «Nor is there any benefit of increasing starting muscle glycogen content on
  moderate-intensity running or cycling lasting **60 to 90 minutes**»; en pruebas **>90 min** retrasa la
  fatiga ~20 % y en contrarreloj mejora **2–3 %** (Hawley 1997). **Certeza: MODERADA** (revisión
  clásica, ensayos pequeños).
- **DGE 2020:** «carbohydrate loading can be recommended for a competition duration of **more than 90
  minutes**».
- **Para nuestro público:** el medio maratón popular dura **1:30–2:30**; buena parte cae **por encima**
  de los 90 min. Por eso el corte va por **duración prevista**, no por distancia.

### 2.2 Cuánto y cuántos días

| Fuente | Dosis | Días | Nivel |
|---|---|---|---|
| DGE 2020 | **10–12 g/kg/día** | **36–48 h** | Posición de sociedad |
| DGE 2020 (alternativa) | 9–10 g/kg/día con entreno reducido | la semana previa | Posición de sociedad |
| Bussau 2002 | 10 g/kg/día en reposo | **1 día basta** (95 → 180 mmol/kg; igual a los 3 días) | n = 8 hombres |
| Jones 2026 | 6 vs 8 vs **10** g/kg/día | últimas 48 h, **entrenando** | n = 11; **10 > 8 ≈ 6**; solo más plenitud |
| Atkinson 2011 | **>7 g/kg** el día antes | 1 día | n = 257 populares (Londres); **más rápidos** y mantuvieron más el ritmo |

- **Certeza: MODERADA** para que 36–48 h a ~10 g/kg llenan el glucógeno; **BAJA** para el efecto en
  el tiempo de carrera de un popular (Atkinson es observacional; el carbo-cargador puede ser el más
  disciplinado).
- **Cuidado con la cantidad absoluta:** 10 g/kg en 70 kg son **700 g de hidrato al día**. Es mucha
  comida. La banda propuesta deja que el entrenador baje el suelo.

### 2.3 Mujeres: funciona si come lo suficiente

- Subir el **porcentaje** de hidrato sin subir la energía (58 → 74 %) **no** llenó el glucógeno en
  mujeres (Tarnopolsky 1995); subiéndolo **con energía extra** (~+34 %), sí (Tarnopolsky 2001).
- Con la **misma dosis por kilo de masa magra** (12 g/kg MLG × 3 días), **no hubo diferencia entre
  sexos** (James 2001).
- **Traducción:** la regla en **g/kg** vale para los dos sexos. Una carga que **no suba la energía** es
  la que falla — y eso enlaza con REDs (§5.3).

### 2.4 La comida del día de la prueba

- **DGE 2020:** «a carbohydrate-rich meal of **1–4 g/kg** body weight», **«2–3 hours before** a
  competition when exercise duration exceeds **60 minutes**».
- ⚠️ La horquilla «1–4 g/kg, **1–4 h antes**» que circula atribuida a la ACSM 2016 **no se pudo
  verificar** (texto completo inaccesible). Se usa la de la DGE.
  **Actualización 2-12-2026: verificada** en la reimpresión de Dietitians of Canada (ref. 3): «1-4 g/kg
  consumed 1-4 h before exercise», más de 60 min. La ampliación de la carga personalizada vive en
  [`carga-de-hidratos-personalizada.md`](carga-de-hidratos-personalizada.md).
- **Grasa, proteína y fibra, a la baja en esa comida:** en medio Ironman, quien vomitó o tuvo ganas
  había tomado **más grasa y proteína**, y **todos** los que tuvieron calambres intestinales habían comido
  **fibra** en la comida previa, frente al 10 % de los que no (Rehrer 1992, n = 55, observacional).
  Jeukendrup 2014 pide sólidos «low-fat, low-protein, and low-fiber». **Certeza: BAJA.**
- **No comer en los 30 min antes de nadar** (Rehrer 1992; §1.6).

### 2.5 Fibra y FODMAP los días previos

- **Dieta baja en fibra (<10 g/día) 4 días:** −0,4 a −0,6 kg de peso, menos deposiciones; tolerable
  para 18 de 19 (Foo 2022, n = 19 **no deportistas**). **Lo único medido es el peso**, no las molestias en
  carrera.
- **Baja en FODMAP 6 días** en corredores **con historia** de molestias: menos síntomas **diarios**
  (flatulencia, urgencia, diarrea), pero **sin diferencia durante el ejercicio** (n = 11; Lis 2018).
- **Certeza: BAJA/MUY BAJA.** Y una dieta baja en FODMAP es una **intervención dietética clínica**.
- **PROPUESTA:** solo si el atleta tiene **historia** de molestias: «comida previa baja en fibra» y
  «hablarlo con un dietista-nutricionista». La app **no** pauta FODMAP.

---

## 3. Afinamiento y días previos

### 3.1 Volumen, intensidad, frecuencia

- **Bosquet 2007** (meta-análisis, **27 estudios**, competidores, rendimiento de campo): lo óptimo es
  **2 semanas** (ES 0,59), con el volumen **reducido de forma exponencial un 41–60 %** (ES 0,72), **sin
  tocar intensidad** (ES 0,33) **ni frecuencia** (ES 0,35). **Certeza: ALTA.**
- **Wang 2023** (meta-análisis en **fondo**, 14 estudios): contrarreloj SMD −0,45; vale **41–60 %** de
  recorte, intensidad y frecuencia mantenidas, **≤ 7, 8–14 o 15–21 días**, progresivo o en escalón; y
  **mejor si antes hubo sobrecarga**. **Certeza: MODERADA.**
- **Mujika & Padilla 2003:** volumen **hasta −60/−90 %**, frecuencia **no más de −20 %**, duración de **4
  a más de 28 días**; **progresivo no lineal mejor que escalón**; mejora típica **~3 % (0,5–6 %)**.
- **Pero no a costa de pasarse antes:** quien llegó **sobreentrenado funcional** al afinamiento ganó
  menos y tuvo **70 %** de infecciones (frente a 10–20 %) (Aubry 2014, n = 33 triatletas).
- **Ya está en el repo:** `descarga-volumen-evidencia.md` usa el −41-60 % de Bosquet como **cota
  inferior** de la descarga. **Aquí es el afinamiento propiamente dicho**: mismo número, otro uso.

### 3.2 Duración por distancia — **no hay estudio que la separe**

- **En populares de maratón hay un dato grande:** en **>158.000** corredores, los afinamientos
  **estrictos** (bajar cada semana) rindieron más que los **relajados**, y **hasta 3 semanas** más que los
  cortos. Beneficio en tiempo **1,3–2,4 %** frente a un afinamiento relajado de 1 semana; **+5 min** para
  los estrictos de 3–4 semanas. Las **mujeres** ganaron más. **Solo el 31 %** hace afinamiento estricto
  (Smyth & Lawlor 2021). **Certeza: BAJA** — observacional, el corredor disciplinado puede serlo en todo.
- **Medio maratón:** el único ensayo (7 + 7 hombres, una semana, −85 % de volumen) **no** encontró
  diferencia de rendimiento (Child 2000). **Certeza: MUY BAJA.**
- **Triatlón por distancia: AUSENTE.** Lo que hay es un modelo de sistemas validado en triatletas
  (exponencial rápido **τ = 4–5 días** mejor que escalón; Banister 1999) y casos de élite.
- **PROPUESTA (a calibrar), extrapolada de Bosquet/Wang/Smyth — no es evidencia por distancia:**

| Prueba | Afinamiento por defecto | Rango configurable |
|---|---|---|
| Sprint / olímpico | 7 días | 5–10 |
| Medio maratón | 7–10 días | 7–14 |
| 70.3 | 10–14 días | 7–14 |
| Maratón | 14–21 días | 10–21 |
| Ironman | 14–21 días | 14–21 |

### 3.3 Sueño

- **El 64 %** de 283 deportistas de élite durmió **peor** alguna noche antes de una competición
  importante; el problema principal, **conciliar** (82 %); es **situacional**, no un trastorno (Juliff
  2015).
- Una noche **sin** dormir baja el rendimiento; el efecto de **dormir menos 1–3 noches** «remains
  unclear»; **«A one-size-fits-all approach ... (eg, 7–9 hours/night) is unlikely ideal»** (Walsh 2021,
  consenso de expertos).
- **Certeza: BAJA.** **PROPUESTA:** decir que dormir mal la víspera **es frecuente** y **no prescribir
  horas**.

### 3.4 Viaje y desfase horario

- **«Evidence for the successful management of jet lag in athletes was of low quality»**; para la
  fatiga del viaje, **ninguna** literatura (revisión sistemática, 22 artículos; Janse van Rensburg 2020).
- La luz es el estímulo más fuerte; la melatonina tiene problemas de dosis, horario y **estatus
  antidopaje** según país (Forbes-Robertson 2012).
- **Un número de días por huso horario: AUSENTE** en lo que se pudo verificar.
- **Melatonina y somníferos: fuera de alcance** (medicación; §5.2).

### 3.5 Aclimatarse al calor: cuántos días, y qué es realista para un popular

- **DOCTRINA (consenso, Racinais 2015):** «repeated exercise-heat exposures over **1–2 weeks**»; «Most
  adaptations ... develop within the **first week**»; «may require **6–10 days** to achieve near complete
  cardiovascular and sudomotor adaptations, and as such **2 weeks** to optimise aerobic performance»;
  «athletes should train for **at least 1 week and ideally 2 weeks** ... using a comparable degree of
  heat stress»; y «maintenance of the majority of benefits ... for **2–4 weeks**». Sesiones de ejemplo:
  **75–90 min/día**. **Certeza: ALTA.**
- **Cuidado con la ley única:** las cifras del sudor, del pulso y de la temperatura **van a ritmos
  distintos** (Tyler 2016, McDonald 2025 y Daanen 2018, ya verificados en el brief de hidratación §6).
- **Opción pasiva medida:** **6 días** de baño a **40 °C, 40 min** justo después de correr 40 min en
  fresco bajaron la temperatura rectal **−0,27 °C** en reposo y mejoraron un 5 km a 33 °C un **4,9 %**
  (n = 17 hombres; Zurawlew 2016). Pero la revisión sistemática de 2025 (14 estudios, n = 194) concluye
  que **«it is not possible to draw definitive conclusions»** (Ahokas 2025). **Certeza: BAJA.**
- **Lo realista para un popular en España:**
  1. Si la prueba es en verano y entrena fuera, **ya se está aclimatando** — el consenso lo reconoce
     («training outdoors in the heat ... maintaining their regular training regimen»).
  2. Si la prueba es en calor y **él no entrena en calor** (invierno, prueba en otro clima), **10–14 días**
     de sesiones en las horas de calor, con la **última semana antes** de la prueba dentro de esa ventana
     de **2–4 semanas** de retención.
  3. El baño caliente **no lo propone el informe**: es un estrés cardiovascular real (ver §5.2). Lo
     decide el entrenador.

---

## 4. Ritmo y gestión de la carrera

### 4.1 Ritmo uniforme: lo que se sabe y lo que no

- **Narrativa, no ensayo:** en pruebas largas, lo eficiente es repartir el esfuerzo de forma **pareja**;
  y en ultrafondo (>4 h) los bien entrenados suelen hacer **ritmo positivo** (frenan) (Abbiss & Laursen
  2008). **Certeza: BAJA** (revisión narrativa).
- **El popular frena, y más el hombre:** en **91.929** actuaciones de 14 maratones, la segunda mitad
  fue de media **un 15,6 % más lenta en hombres y un 11,7 % en mujeres**; ellas tenían **1,46 veces** más
  probabilidad de mantener el ritmo (frenar <10 %) y **0,36 veces** la de hundirse (≥30 %). Más lento =
  más frenazo, sobre todo en hombres; la experiencia ayuda pero no borra la diferencia (Deaner 2015).
- Mayores, mujeres y rápidos **reparten mejor** (March 2011, n = 319, a <5 °C).
- **El dato de bolsillo para el motor:** quien hizo la **primera mitad por encima del 94 % de su
  velocidad crítica** tuvo más probabilidad de **frenar >25 %** en la segunda (Smyth & Muniz-Pumares
  2020, >25.000 populares).
- **¿Negativo?** **No hay ensayo en populares** que demuestre que la segunda mitad más rápida sea mejor
  que la uniforme. Friel pide en contrarreloj plana **+1–2 %** de potencia en la segunda mitad
  (**RECOMENDACIÓN DE ENTRENADOR**, vía resumen de entrevista, ⚠ fuente secundaria).
- **Medio maratón:** el ritmo de **élite** está estudiado (Hanley 2015); en **populares**, **AUSENTE** en
  lo buscado. Se extrapola del maratón.

### 4.2 Estimar el ritmo objetivo — y cuánto se equivoca

**(a) Riegel** — `T₂ = T₁ · (D₂/D₁)^k`.
- Riegel daba **k = 1,08** en élite y **1,05–1,06** en hombres populares de 40–70 años; el estándar de
  calculadora es **1,06** (todo según Vickers & Vertosick 2016; el original de Riegel 1981, *American
  Scientist*, **no se leyó** ⚠).
- **Validación en 2.303 populares:** Riegel **está bien calibrado hasta el medio maratón**, pero en
  maratón **«dramatically underestimated»**: **10 min o más demasiado rápido para la mitad de los
  corredores**. Error cuadrático medio **381** (Riegel) frente a **228** (modelo con una carrera previa +
  kilometraje + series/tempo) y **208** (dos carreras). Con k = 1,08 mejora poco; sigue sobrestimando la
  velocidad en ~75 % de los corredores (Vickers & Vertosick 2016). **Certeza: MODERADA.**
- **Cuánto es eso en minutos** *(aritmética mía, suponiendo que el ECM está en min²)*: **±19,5 min**
  de error típico con Riegel en maratón, **±15 min** con el mejor modelo. **La incertidumbre de un
  maratón popular predicho es de un cuarto de hora, como poco.**
- Las fórmulas de los modelos de Vickers están en su material suplementario (**no extraído aquí**).

**(b) Velocidad crítica (VC) desde el propio entrenamiento**
- La VC se puede calcular con las **mejores marcas de entreno en 400, 800 y 5.000 m** (pendiente
  distancia–tiempo; R ≈ 0,9999). Predice el maratón con **R = 0,695 y error 7,67 %** (Smyth &
  Muniz-Pumares 2020, >25.000 populares).
- **Fracción de VC a la que corrieron el maratón:** **84,8 % ± 13,6 %**; **93,0 %** quienes hicieron
  2:30 y **78,9 %** quienes hicieron 6:00.
- **Ojo:** eso es **lo que hicieron**, no lo óptimo; y la desviación (±13,6 %) es enorme. **Certeza:
  BAJA** como predictor individual.

**(c) Ritmo umbral:** convertir ritmo umbral en ritmo de maratón **no se encontró validado** en
populares. **AUSENTE.** No se usa.

### 4.3 Calor y ritmo — con su incertidumbre

- **Mantzios 2022** (1.258 carreras, 7.867 atletas, mejores marcas): lo óptimo es **7,5–15 °C de WBGT**
  (o 10–17,5 °C de aire); **por cada grado de WBGT fuera de ahí, el rendimiento baja un 0,3–0,4 %**.
  **Certeza: MODERADA** (observacional enorme, pero **élite**).
- **Ely 2007** (7 maratones, hasta 36 años): los mejores hombres, **1,7 % → 4,5 %** más lentos que el
  récord del circuito de WBGT 5–10 a 20–25 °C; y **«performance is more negatively affected for slower
  populations»**.
- **El Helou 2012** (1,79 millones de corredores): óptimo de **3,8 a 9,9 °C** de aire según nivel; por
  encima, más lentos **y más abandonos**.
- **Lo que no existe:** una tabla validada de ajuste por calor **para populares**. Ely dice que les
  afecta **más**, pero no cuánto. Las reglas populares exageran **2–6×** frente al único modelo validado
  (ya documentado en la memoria del proyecto, `reference_ajuste_ritmo_por_calor`).
- **Aclimatación, otra vez como parámetro aparte:** en ciclistas, la pérdida de potencia en calor pasó
  de **−15,8 % el día 1 a −3,6 % el día 14** (Racinais 2015, *MSSE*; verificado en el brief de
  hidratación).

### 4.4 Triatlón: la bici

**Lo que dicen los datos:**
- **Ironman:** la frecuencia cardiaca en bici y en carrera estuvo **cerca del primer umbral
  ventilatorio** (VT1) y **por debajo del segundo**; cuanto más se pasaban de VT1 en bici, **peor maratón**
  (r = 0,61) (Laursen 2005, n = 21). **Certeza: BAJA.**
- **Ironman:** la potencia **cae vuelta a vuelta** (239 → 203 W en tres vueltas de 60 km; n = 6; Abbiss
  2006). En 13 Ironman, la velocidad cayó en bici en 10 y en carrera en **11 de 11** (Angehrn 2016,
  top 100). El **ritmo positivo es la norma**.
- **Bici → carrera, corta:** el tiempo **combinado** fue mejor cuando la bici se hizo a la **máxima
  intensidad sostenible**, aunque la carrera saliera algo más lenta (n = 7; Suriano & Bishop 2010).
  **Choca** con la idea de «guardar para correr» — al menos en distancias cortas.
- **¿Constante o variable?** Contradictorio: constante mejor (Bernard 2007, n = 10), variable mejor
  (Suriano 2007, n = 8), variable cuesta más lactato al empezar a correr (Etxebarria 2014, n = 9).
- **La revisión sistemática lo zanja como «no se sabe»:** «it is **unclear** if manipulating pedalling
  cadence or intensity affects subsequent running performance» (Bini 2022, 39 estudios).
- **Élite con drafting (Cejuela 2024):** potencia normalizada **65 % de la potencia aeróbica máxima**.
  **No transfiere** a un popular sin drafting.

**Lo que dicen los entrenadores (% de FTP) — RECOMENDACIÓN DE ENTRENADOR, no evidencia:**

| Distancia | Best Bike Split (Cooper, 2026) | TrainingPeaks (Johnson, 2014) | Friel, grupos de edad ⚠ secundaria |
|---|---|---|---|
| Sprint | 95–105 % | — | 90–100 % |
| Olímpico | 85–95 % | — | 80–90 % |
| 70.3 | 75–85 % («la mayoría, en la parte baja») | — | 70–80 % |
| Ironman | 68–78 % | **IF 0,65–0,75** (profesionales 0,78–0,82, datos de Kona) | 60–70 % |

- **Las tres no coinciden.** El IF es **potencia normalizada / FTP**, no media. TrainingPeaks pide un
  índice de variabilidad **≤ 1,05**.
- La cifra de Friel viene de un artículo de Tri247 que **no se pudo abrir (403)**: solo la vimos en un
  resumen. **⚠ NO VERIFICADO.**
- **Certeza: MUY BAJA** para cualquier banda de % FTP. **El porcentaje lo elige el entrenador.**

### 4.5 Triatlón: la carrera después de la bici

- **El primer kilómetro, ~5 % más lento** que su ritmo de 10 km aislado, dio el **mejor 10 km total**;
  +5 % rápido o −10 % lento, peor (n = 10 muy entrenados, olímpico; Hausswirth 2010). **Certeza:
  BAJA.**
- En un Europeo, los élites **salieron 0,76 km/h más rápido** de lo que luego sostuvieron; los autores
  piden **«reduce their initial running speed»** (Le Meur 2011).
- **Ironman:** la carrera se frena en **todas** las carreras (Angehrn 2016); el pulso medio va cerca de
  VT1 (Laursen 2005).

---

## 5. Cafeína y lo que queda fuera

### 5.1 Cafeína

- **DOCTRINA (IOC 2018):** **3–6 mg/kg**, ~**60 min antes**; o dosis **bajas (<3 mg/kg, ~200 mg)** antes
  **y durante**, con hidrato. A **≥9 mg/kg** no mejora más y suben náusea, ansiedad, insomnio e
  inquietud. Hay casos **mortales** con gramos.
- **ISSN 2021 (con COI):** 3–6 mg/kg; mínima eficaz «may be as low as **2 mg/kg**»; momento habitual
  **60 min** antes; la respuesta varía entre personas (genética, hábito).
- **Paraguas de 21 meta-análisis:** mejora la resistencia aeróbica con evidencia **moderada**; **casi
  todo en hombres jóvenes** (Grgic 2020).
- **Certeza del efecto: ALTA.**
- **🔴 Y el choque que importa: la seguridad (EFSA 2015).** «Single doses of caffeine **up to 200 mg**
  ... do not raise safety concerns for the general healthy adult population», también «less than two
  hours prior to intense physical exercise»; **400 mg/día** en adultos; **200 mg/día** en embarazo y
  lactancia; **3 mg/kg/día** en niños y adolescentes.
  - **La banda ergogénica se sale de la de seguridad general:** 6 mg/kg en 70 kg son **420 mg** de una
    vez — **más del doble** de lo que la EFSA da por seguro en dosis única. Incluso 3 mg/kg en 80 kg
    (240 mg) la pasa.
- **PROPUESTA:** el informe **puede** mencionar la cafeína como opción **ya probada en entreno**, con un
  **techo de min(3 mg/kg, 200 mg)** por toma, y **nunca** para menores, embarazo o lactancia, ni para quien
  tenga una condición cardiaca o de ansiedad (eso lo decide un médico).

### 5.2 Fuera de alcance para alguien que no es sanitario

| Tema | Por qué fuera | Qué dice el informe |
|---|---|---|
| Otros suplementos (nitrato, bicarbonato, creatina, beta-alanina…) | El IOC exige «a complete nutritional assessment» y «expert professional opinion» antes de usarlos; riesgo de **dopaje inadvertido** | Nada |
| **Antiinflamatorios** (ibuprofeno) en carrera | Ibuprofeno en 80 km: **52 % vs 34 %** de lesión renal aguda, **NNH 5,5** (Lipman 2017) | Nada; si sale el tema, «consúltalo con un médico» |
| Melatonina, somníferos | Medicación; estatus antidopaje variable | Nada |
| Dieta baja en FODMAP | Dieta clínica | «Háblalo con un dietista-nutricionista» |
| Baño caliente / sauna para aclimatarse | Estrés cardiovascular; evidencia baja | Nada; lo decide el entrenador |
| Hiperhidratación con glicerol o sodio | Ya vetada por el brief de hidratación §7.1 | Nada |

### 5.3 REDs (déficit energético relativo): solo bandera, nunca diagnóstico

- El consenso del IOC (Mountjoy 2023) define REDs como efectos de **salud y rendimiento** por **baja
  disponibilidad energética**, y crea una herramienta (**CAT2**) para **diagnóstico clínico** por
  gravedad. Entre sus indicadores principales están **la amenorrea primaria o la secundaria prolongada,
  las lesiones óseas por estrés de alto riesgo, la baja densidad ósea y la conducta alimentaria
  alterada** (enumeración según un estudio que la aplica, PMC13403914 — **el texto del consenso no se
  pudo leer** ⚠).
- **PROPUESTA:** si el atleta **apunta** algo de esa lista (o una pérdida de peso no buscada), el informe
  dice una sola cosa: **«Esto conviene hablarlo con un profesional sanitario»**. Ni cálculos de
  disponibilidad energética ni consejos de dieta.
- **Y la carga de hidratos no se vende como «comer más» genérico:** es **hidrato** dentro de la energía
  habitual o algo por encima. La prueba de Tarnopolsky 2001 enseña que **comer poco** es lo que la hace
  fallar.

---

## 6. Clima típico: ¿es legítimo hablar de calor meses antes?

### 6.1 La previsión no llega

- El límite práctico de previsión del tiempo de un día concreto en latitudes medias es **~10 días**
  («a skillful forecast lead time of midlatitude instantaneous weather is around 10 days»); y aunque
  el modelo y los datos fueran casi perfectos, el límite **existe** (Zhang 2019, *J Atmos Sci*).
- **Más allá de ~10 días, para un día concreto, la mejor estimación es la climatología.** Las
  predicciones extendidas (semanas 2–4) dan **probabilidades de anomalías semanales** con habilidad
  modesta — **no se evaluó aquí** (AUSENTE en este brief).

### 6.2 Pero hay decisiones que no pueden esperar a la previsión

- Aclimatarse pide **1–2 semanas** de exposición; el consenso incluso propone un **campamento
  preparatorio un mes antes** (Racinais 2015, Tabla 1). **Esa decisión se toma antes de que exista una
  previsión fiable.**
- **Veredicto:** **sí es legítimo** dar orientación de calor desde la climatología **para decisiones
  que necesitan antelación** (aclimatarse, elegir prenda, prever el plan de avituallamiento) y **no lo es**
  para fijar el ritmo o la hidratación de ese día. **Certeza: MODERADA** (es razonamiento sobre dos
  hechos verificados, no un estudio).

### 6.3 Cómo usarla bien

- **Percentiles, no medias:** lo que decide si aclimatarse es la **probabilidad de que haga calor**, no
  el día medio. *(PROPUESTA: percentil 90 del WBGT a la hora de salida, calculado sobre los años
  disponibles de esa fecha ± unos días.)*
- **Años recientes:** la OMM recalcula sus normales **cada diez años** (las vigentes son **1991–2020**);
  con el calentamiento, las de hace décadas infraestiman el calor actual. *(PROPUESTA: los últimos
  10–20 años.)*
- **WBGT y sus componentes**, nunca la temperatura sola (brief de hidratación §10(b)); y el WBGT
  estimado lleva **±2 °C al 95 %**.
- ⚠️ **Licencia de los datos:** la memoria del proyecto registra que **Open-Meteo gratuito es solo no
  comercial** (`project_meteorologia_en_la_app`). El histórico debe salir de una fuente con licencia
  compatible.

### 6.4 Qué decir antes y después del D-7

| Ventana | Fuente | Qué se dice | Qué NO |
|---|---|---|---|
| > 10 días | Climatología | «En esa fecha y lugar, en X de cada 10 años, el WBGT de la salida pasó de Y» + si conviene aclimatarse | Ritmo ajustado, litros, «hará calor» |
| D-10 a D-7 | Previsión, con su incertidumbre | La tendencia, como horquilla | Un número de ritmo cerrado |
| ≤ D-3 | Previsión | Ajuste de ritmo por WBGT (§4.3), banda de líquido del brief de hidratación | Litros/h, sodio/h |

---

## 7. Consenso vs controversia

| Afirmación | Grado | Quién |
|---|---|---|
| Más duración → más hidrato útil | **ALTA** | Stellingwerff 2014 (61 estudios), ACSM 2016, Jeukendrup 2014 |
| ~1 h: basta poco o enjuague | **MODERADA** | Jeukendrup 2014, Burke 2011, Stellingwerff 2014 |
| Una fuente se oxida hasta ~60 g/h; por encima, glucosa+fructosa | **MODERADA** | Jeukendrup 2014, Rowlands 2015 |
| Dosis-respuesta con meseta ~78 g/h | **MODERADA** | Smith 2013 (GSSI) |
| Techo de 90 g/h | **MODERADA** | ACSM 2016 |
| Techo de 120 g/h | **🔴 DISPUTADO / MUY BAJA en populares** | Morton 2026, Hearris 2022 (COI SiS) |
| Las cifras valen igual para populares | **🔴 DISPUTADO** | El propio Jeukendrup pide bajarlas; la ACSM 2026 lo discute |
| Entrenar el intestino reduce síntomas | **MODERADA** | Miall 2018, Costa 2017; la DGE pide más estudios |
| Cargar hidratos sirve >90 min, no en 60–90 | **MODERADA** | Hawley 1997, DGE 2020 |
| 36–48 h a ~10 g/kg llenan el glucógeno | **MODERADA** | DGE 2020, Bussau 2002, Jones 2026 |
| Las mujeres cargan si comen suficiente | **BAJA** | Tarnopolsky 2001, James 2001 |
| Afinar −41–60 % de volumen, intensidad y frecuencia intactas | **ALTA** | Bosquet 2007, Wang 2023 |
| Duración del afinamiento por distancia | **AUSENTE** | — |
| El popular de maratón frena; el hombre más | **ALTA** (observacional enorme) | Deaner 2015, March 2011 |
| Riegel infraestima el maratón popular | **MODERADA** | Vickers 2016 |
| −0,3–0,4 % por °C de WBGT sobre 15 | **MODERADA** (élite) | Mantzios 2022 |
| % de FTP por distancia de triatlón | **MUY BAJA** (opinión, discrepante) | BBS, TrainingPeaks, Friel |
| Bici más suave → mejor carrera | **🔴 DISPUTADO** | Suriano 2010 en contra; Laursen 2005 a favor en Ironman; Bini 2022 «unclear» |
| Cafeína 3–6 mg/kg mejora el fondo | **ALTA** | IOC 2018, Grgic 2020 |
| 3–6 mg/kg es seguro para cualquiera | **🔴 CHOCA con la EFSA** | EFSA 2015: 200 mg por toma |
| Climatología útil meses antes | **MODERADA** (razonamiento) | Zhang 2019 + Racinais 2015 |

---

## 8. Huecos y cautelas

1. **El salto élite → popular** está sin cerrar en hidratos, carga y calor. Lo que hay de populares es
   observacional (Atkinson, Deaner, Smyth, Vickers) o un único ensayo de campo (Hansen, n = 28).
2. **Sexo:** casi todo en hombres; en hidratos, grupos de 6–8 mujeres.
3. **Triatlón popular**, casi en blanco: afinamiento por distancia, % FTP, ritmo de carrera tras la bici
   en grupos de edad.
4. **Medio maratón popular:** sin estudios propios de ritmo ni de carga.
5. **No leído en texto completo y conviene leer:** ACSM 2016 (la tabla de hidratos), Riegel 1981, el
   consenso REDs 2023, el suplemento de Vickers 2016 (sus fórmulas), Aussieker 2026 (la sesión ACSM
   sobre populares), el artículo de Friel en Tri247.
6. **Las cifras de 120 g/h** vienen de grupos con COI comercial.
7. **Interacciones no estudiadas:** carga de hidratos + calor + entrenar el intestino a la vez.

---

## 9. Reglas para el motor

**Convenciones.** Cada regla: **entrada → salida**, con sus **parámetros** (nombre, configurable,
valor por defecto, grado). Todo parámetro es **del entrenador** y configurable (norma del proyecto:
`feedback_parametros_doctrina_configurables`). `T` = duración prevista de la prueba (o del segmento),
en minutos. `M` = masa corporal en kg (`athletes.body_weight_kg`).

### R1 · Hidratos por hora en carrera

**Entrada:** `T`, disciplina, `intestino_entrenado` (sí/no: ≥ `R2.dias_min_intestino` días de práctica a la
tasa objetivo, registrados).
**Salida:** banda en **g/h** y tipo de hidrato.

| Parámetro | Defecto | Grado |
|---|---|---|
| `R1.corte_nada_min` | 45 | BAJA (ACSM 2016 no verificada) |
| `R1.corte_poco_min` | 75 | MODERADA |
| `R1.corte_ultra_min` | 150 | MODERADA |
| `R1.banda_poco` | «pequeñas cantidades o enjuague», sin gramos | MODERADA |
| `R1.banda_media_gh` | 30–60 | MODERADA |
| `R1.banda_larga_gh` | 60–90 | MODERADA |
| `R1.techo_una_fuente_gh` | 60 (por encima → glucosa+fructosa) | MODERADA |
| `R1.techo_absoluto_gh` | 90 | MODERADA |
| `R1.techo_sin_intestino_gh` | 60 (si `intestino_entrenado` = no) | BAJA |
| `R1.carrera_a_pie_tope_inicial_gh` | 60 (maratón; Hansen 2014) | BAJA |
| `R1.ratio_fructosa_glucosa` | 0,8:1 (rango 0,5–1,0:1) | MODERADA |

Lógica: `T < corte_nada` → nada · `< corte_poco` → banda_poco · `≤ corte_ultra` → banda_media ·
`> corte_ultra` → banda_larga, recortada a `techo_sin_intestino` si no hay intestino entrenado. **No
depende de `M`. No depende del sexo.**

### R2 · Entrenar el intestino

**Entrada:** fecha de la prueba, banda de R1.
**Salida:** aviso de empezar a practicar la tasa objetivo, con los productos de carrera, en tiradas
largas y sesiones a ritmo de prueba.

| Parámetro | Defecto | Grado |
|---|---|---|
| `R2.dias_min_intestino` | 14 | MODERADA (Miall 2018, Costa 2017) |
| `R2.antelacion_aviso_dias` | 28 (14 de práctica + margen) | BAJA (PROPUESTA) |
| `R2.nada_nuevo_el_dia` | sí | ALTA (IOC 2018, DGE 2020) |

### R3 · Carga de hidratos

**Entrada:** `T`, `M`.
**Salida:** si `T > R3.umbral_min`: **g/día** = banda × `M`, durante `R3.horas` antes; si no, «comida
normal rica en hidratos, sin carga».

| Parámetro | Defecto | Grado |
|---|---|---|
| `R3.umbral_min` | 90 | MODERADA (Hawley 1997, DGE 2020) |
| `R3.banda_gkg_dia` | 8–10 (rango configurable 7–12) | MODERADA (DGE 10–12; Jones 2026 10 > 8; Atkinson >7) |
| `R3.horas` | 36–48 | MODERADA (DGE 2020; Bussau: 24 h ya basta) |
| `R3.aviso_energia` | «es hidrato dentro de la energía, no recortar el resto» | BAJA (Tarnopolsky 2001) |

### R4 · Comida previa

**Entrada:** hora de salida, `M`, disciplina, `historia_gi` (sí/no).
**Salida:** **g** de hidrato = banda × `M`, a tomar entre `R4.horas_min` y `R4.horas_max` antes; baja en
grasa, proteína y fibra.

| Parámetro | Defecto | Grado |
|---|---|---|
| `R4.banda_gkg` | 1–4 (sugerido 1–2 si `historia_gi`) | MODERADA (DGE 2020) |
| `R4.horas_min` / `R4.horas_max` | 2 / 3 | MODERADA (DGE 2020) |
| `R4.minutos_sin_comer_antes_de_nadar` | 30 | BAJA (Rehrer 1992) |
| `R4.baja_fibra_dia_previo` | solo si `historia_gi` | MUY BAJA (Foo 2022, Lis 2018) |

### R5 · Afinamiento

**Entrada:** distancia, fecha, volumen semanal habitual.
**Salida:** días de afinamiento, % de recorte de volumen, forma (progresiva), e intensidad y frecuencia
**mantenidas**.

| Parámetro | Defecto | Grado |
|---|---|---|
| `R5.recorte_volumen_pct` | 41–60 (defecto 50) | ALTA (Bosquet 2007, Wang 2023) |
| `R5.recorte_frecuencia_max_pct` | 20 | MODERADA (Mujika 2003) |
| `R5.mantener_intensidad` | sí | ALTA |
| `R5.forma` | progresiva/exponencial | MODERADA (Mujika 2003, Banister 1999) |
| `R5.dias_sprint_olimpico` | 7 (5–10) | **BAJA/AUSENTE** (extrapolado) |
| `R5.dias_medio_maraton` | 7–10 | **BAJA/AUSENTE** |
| `R5.dias_703` | 10–14 | **BAJA/AUSENTE** |
| `R5.dias_maraton` | 14–21 | BAJA (Smyth 2021) |
| `R5.dias_ironman` | 14–21 | **BAJA/AUSENTE** |

### R6 · Aclimatación al calor

**Entrada:** percentil de WBGT a la hora de salida según la climatología (R10), el histórico de WBGT de
las sesiones del atleta (`weather jsonb`), fecha.
**Salida:** si el percentil supera el umbral y el atleta **no** entrena en calor: aviso de **10–14 días**
de sesiones en calor, terminando dentro de la ventana de retención.

| Parámetro | Defecto | Grado |
|---|---|---|
| `R6.wbgt_umbral_aclimatar` | 20 °C (WBGT) | BAJA (PROPUESTA; arranque de penalización en Mantzios/Ely) |
| `R6.dias_min` / `R6.dias_ideal` | 7 / 14 | ALTA (Racinais 2015) |
| `R6.min_sesion` | 60–90 | MODERADA (Racinais 2015, Tabla 1) |
| `R6.retencion_dias` | 14–28 | MODERADA (Racinais 2015) |
| `R6.exposiciones_calor_ya_hechas` | contadas desde `weather jsonb` | — |

**Dos parámetros, no uno:** `R6` alimenta el ajuste de **ritmo** (R7); la necesidad de **líquido**
sigue en el brief de hidratación, que va en dirección contraria.

### R7 · Ritmo objetivo de carrera a pie

**Entrada:** marca reciente (distancia y tiempo, ≤ `R7.antiguedad_max_dias`), o mejores marcas de entreno
en 400/800/5.000 m, distancia objetivo, WBGT previsto (solo ≤ D-3).
**Salida:** **rango** de ritmo (nunca un número) y su anchura.

| Parámetro | Defecto | Grado |
|---|---|---|
| `R7.k_riegel` | 1,06 | MODERADA (Vickers 2016) |
| `R7.k_riegel_maraton` | 1,08 como extremo prudente | MODERADA |
| `R7.margen_maraton_min` | +10 min sobre Riegel como extremo lento por defecto; ±15 min de error típico | MODERADA (Vickers: ≥10 min en la mitad; ECM 228–381) |
| `R7.error_vc_pct` | ±7,7 | BAJA (Smyth 2020) |
| `R7.fraccion_vc_maraton` | interpolar 0,93 (150 min) → 0,79 (360 min) | BAJA (descriptivo, ±13,6 %) |
| `R7.antiguedad_max_dias` | 56 | MUY BAJA (PROPUESTA) |
| `R7.calor_pct_por_c_wbgt` | 0,3–0,4 por °C sobre 15 | MODERADA (Mantzios 2022, élite) |
| `R7.calor_wbgt_optimo_max` | 15 °C | MODERADA |

**Cómo se monta la salida:** Riegel (k = 1,06) da el extremo **rápido**; el lento es el mayor entre Riegel
con k = 1,08 y Riegel + `margen_maraton_min` (solo en maratón). Si hay VC, se cruza con su banda. Si
hay previsión ≤ D-3 y WBGT > 15, se aplica la penalización **al rango entero** y se avisa de que en
populares **puede ser mayor** (Ely 2007).

### R8 · Reparto del ritmo

**Entrada:** rango de R7, sexo (solo para el aviso), VC si existe.
**Salida:** «primera mitad **no más rápida** que el rango»; aviso si el plan de la primera mitad supera
`R8.umbral_vc`.

| Parámetro | Defecto | Grado |
|---|---|---|
| `R8.umbral_vc` | 0,94 de la VC | BAJA (Smyth 2020) |
| `R8.tolerancia_mitades_pct` | ±2 | MUY BAJA (PROPUESTA) |
| `R8.aviso_frenazo_hombres` | sí | ALTA como dato (Deaner 2015); el aviso es PROPUESTA |

### R9 · Triatlón: bici y transición

**Entrada:** distancia, FTP, duración prevista del segmento de bici.
**Salida:** **la banda de % FTP la elige el entrenador**; el motor la muestra como **potencia
normalizada**, con IV ≤ `R9.iv_max`, y el aviso del primer kilómetro.

| Parámetro | Defecto | Grado |
|---|---|---|
| `R9.pct_ftp_sprint` | **sin defecto** (referencias: 90–105) | MUY BAJA |
| `R9.pct_ftp_olimpico` | **sin defecto** (80–95) | MUY BAJA |
| `R9.pct_ftp_703` | **sin defecto** (70–85) | MUY BAJA |
| `R9.pct_ftp_ironman` | **sin defecto** (60–78; IF 0,65–0,75) | MUY BAJA |
| `R9.iv_max` | 1,05 | MUY BAJA (TrainingPeaks) |
| `R9.primer_km_mas_lento_pct` | 5 | BAJA (Hausswirth 2010, olímpico, muy entrenados) |

> **PROPUESTA:** que el motor **no rellene** los `pct_ftp` por su cuenta. Si el entrenador no los fija,
> el informe dice «el ritmo de bici lo marca tu entrenador» y no inventa.

### R10 · Clima típico y previsión

**Entrada:** lugar, fecha y hora de salida; años de histórico; días hasta la prueba.
**Salida:** según la ventana de §6.4.

| Parámetro | Defecto | Grado |
|---|---|---|
| `R10.horizonte_prevision_dias` | 7 (límite práctico ~10) | MODERADA (Zhang 2019) |
| `R10.dias_ajuste_ritmo` | 3 | MUY BAJA (PROPUESTA) |
| `R10.percentil_calor` | 90 | MUY BAJA (PROPUESTA) |
| `R10.ventana_fechas_dias` | ±7 | MUY BAJA (PROPUESTA) |
| `R10.anios_historico` | 10–20 (los más recientes) | BAJA (OMM recalcula cada 10 años) |
| `R10.indice` | WBGT de Liljegren y componentes | ALTA (brief de hidratación §10(b)) |

### R11 · Cafeína

**Entrada:** `M`, edad, `cafeina_probada_en_entreno`, banderas (embarazo/lactancia, condición
cardiaca o de ansiedad declarada).
**Salida:** si es adulto, sin banderas y ya probada: **opción** con techo `min(R11.mgkg_max × M,
R11.mg_max_toma)`, ~60 min antes o repartida en dosis bajas durante. Si no: nada.

| Parámetro | Defecto | Grado |
|---|---|---|
| `R11.mgkg_max` | 3 | ALTA en efecto; techo por seguridad (EFSA) |
| `R11.mg_max_toma` | 200 | ALTA (EFSA 2015) |
| `R11.minutos_antes` | 60 | MODERADA (IOC 2018, ISSN 2021) |
| `R11.edad_min` | 18 | ALTA (EFSA: 3 mg/kg/día en menores; criterio de no prescribir) |

### R12 · Banderas sanitarias

**Entrada:** lo que el atleta apunte: pérdida de reglas o reglas que desaparecen, fracturas por estrés,
pérdida de peso no buscada, conducta alimentaria preocupante.
**Salida:** una frase: **«Esto conviene hablarlo con un profesional sanitario.»** Sin más.

| Parámetro | Defecto | Grado |
|---|---|---|
| `R12.texto` | fijo | ALTA (IOC REDs 2023: el diagnóstico es clínico) |

### R13 · Después de meta (3-12-2026; brief corto en [`despues-de-meta-evidencia.md`](despues-de-meta-evidencia.md))

**Entrada:** si consta adulto; las raciones de la biblioteca (R3).
**Salida:** una línea general fija («la primera hora, algo con hidratos y bebe según la sed; con menos de
8 h hasta volver a entrenar, que no se te pase; si no, tus comidas de siempre») y dos ideas de la biblioteca,
sin cantidades. **Sin g/kg, sin proteína, sin cantidades de bebida.** A un menor, nada.

| Parámetro | Defecto | Grado |
|---|---|---|
| `R13.ventana_min` | 60 | BAJA (Ivy 1988 [110], Jentjens 2003 [112]) |
| `R13.horas_recarga_rapida` | 8 | MODERADA (Thomas 2016 [3, 109], Burke 2004 [114], Burke 2017 [113]) |
| `R13.ideas` | 2 | AUSENTE (PROPUESTA) |
| `R13.plantillas` | `despues_de_meta` de `raciones-de-hidratos.json` | AUSENTE (PROPUESTA) |

---

## 10. Lo que el informe nunca dice

**Hereda entera la tabla del §10(c) del brief de hidratación** (L/h personalizados, mg de sodio/h,
«adelántate a la sed», «el sodio previene calambres o hiponatremia», «salty sweater», % de
deshidratación, litros derivados de banderas de calor, «aclimatado» como un solo multiplicador, beber
en sesiones <60 min). Y añade:

| ❌ Nunca | Por qué |
|---|---|
| Hidratos en **g/kg/h** | La guía en carrera es **independiente del peso** (Jeukendrup 2014) |
| **120 g/h** o más, como recomendación | Solo en entrenados de laboratorio y con COI (Morton 2026, Hearris 2022) |
| Una tasa de hidrato **no ensayada** en entreno | IOC 2018, DGE 2020; riesgo GI |
| «Carga de hidratos» en pruebas **≤ 90 min** | Sin beneficio (Hawley 1997) |
| «Come lo que quieras, es carga» / recortar energía para «no engordar» | La carga falla con poca energía (Tarnopolsky 2001); bandera REDs |
| Pautas de dieta **baja en FODMAP** | Dieta clínica; evidencia n = 11 |
| Comer en los **30 min** previos a nadar | Rehrer 1992 |
| Un **ritmo objetivo único** (sin rango) | Error típico ±15–20 min en maratón popular (Vickers 2016) |
| Riegel «a pelo» para el maratón | Demasiado optimista en la mitad de los populares (≥10 min) |
| «Corre la segunda mitad más rápido» como regla probada | No hay ensayo en populares |
| Ritmo convertido desde el **ritmo umbral** | Sin validación encontrada |
| Ajuste de ritmo por calor **desde la climatología** | La previsión del día es la que vale (≤ D-3) |
| Ajustes por calor de las reglas de foro (punto de rocío, «Daniels 0,5 %/°F») | Exageran 2–6× (memoria `reference_ajuste_ritmo_por_calor`) |
| Un **% de FTP** como «lo que dice la ciencia» | Son opiniones de entrenador que no coinciden entre sí |
| «Rueda más suave en bici y correrás mejor» como hecho | Disputado (Suriano 2010; Bini 2022) |
| Días de afinamiento por distancia «según la evidencia» | No hay estudios por distancia |
| Horas de sueño prescritas | Walsh 2021: el «7–9 h» igual para todos no es ideal |
| Cafeína **por encima de 200 mg** por toma, a menores, en embarazo, o sin haberla probado | EFSA 2015 |
| Cualquier otro **suplemento**, **antiinflamatorio**, **melatonina** o medicación | Fuera de alcance; ibuprofeno con NNH 5,5 de lesión renal (Lipman 2017) |
| Baños calientes o sauna para aclimatarse | Estrés cardiovascular; evidencia baja; decisión del entrenador |
| Diagnósticos, cálculos de disponibilidad energética o «tienes REDs» | Diagnóstico clínico (IOC 2023) |
| «Hará calor el día X» con más de ~10 días | Límite de predecibilidad (Zhang 2019) |

---

## 11. Referencias

**Hidratos en carrera**

1. Jeukendrup A (2014). A step towards personalized sports nutrition: carbohydrate intake during
   exercise. *Sports Med* 44(Suppl 1):S25–S33. DOI 10.1007/s40279-014-0148-z. **(Texto completo.)**
2. Burke LM, Hawley JA, Wong SH, Jeukendrup AE (2011). Carbohydrates for training and competition.
   *J Sports Sci* 29(Suppl 1):S17–S27. DOI 10.1080/02640414.2011.585473.
3. Thomas DT, et al. (2016). American College of Sports Medicine Joint Position
   Statement. Nutrition and Athletic Performance. *Med Sci Sports Exerc* 48(3):543–568.
   DOI 10.1249/MSS.0000000000000852. **(No leído; cifras vía Morton 2026.)** **Actualización 2-12-2026:**
   leída la tabla 1 y el apartado del glucógeno en la reimpresión íntegra de Dietitians of Canada
   (<https://www.dietitians.ca/DietitiansOfCanada/media/Documents/Resources/noap-position-paper.pdf>):
   carga «36-48 h of 10-12 g/kg BW per 24 h» (>90 min); comida previa «1-4 g/kg consumed 1-4 h
   before» (>60 min); en carrera «< 45 min: Not needed». Ver `carga-de-hidratos-personalizada.md`.
4. Morton JP, Fell JM, Gonzalez JT, Hearris MA, Podlogar T, Pugh JN, Wallis GA (2026). From
   Metabolism to Medals: Contemporary Perspectives and Revisiting Carbohydrate Guidelines for Fueling
   Endurance Athletes during Exercise. *J Nutr* 156(5):101442. DOI 10.1016/j.tjnut.2026.101442.
   **(Texto completo; COI Science in Sport.)**
5. Stellingwerff T, Cox GR (2014). Systematic review: Carbohydrate supplementation on exercise
   performance or capacity of varying durations. *Appl Physiol Nutr Metab* 39(9):998–1011.
   DOI 10.1139/apnm-2014-0027.
6. Smith JW, Pascoe DD, Passe DH, et al. (2013). Curvilinear dose-response relationship of
   carbohydrate (0–120 g·h⁻¹) and performance. *Med Sci Sports Exerc* 45(2):336–341.
   DOI 10.1249/MSS.0b013e31827205d1.
7. Rowlands DS, Houltham S, Musa-Veloso K, Brown F, Paulionis L, Bailey D (2015). Fructose-Glucose
   Composite Carbohydrates and Endurance Performance: Critical Review and Future Perspectives. *Sports
   Med* 45(11):1561–1576. DOI 10.1007/s40279-015-0381-0.
8. Hearris MA, Pugh JN, Langan-Evans C, et al. (2022). ¹³C-glucose-fructose labeling reveals
   comparable exogenous CHO oxidation during exercise when consuming 120 g/h in fluid, gel, jelly chew,
   or coingestion. *J Appl Physiol* 132(6):1394–1406. DOI 10.1152/japplphysiol.00091.2022.
9. Podlogar T, Wallis GA (2022). New Horizons in Carbohydrate Research and Application for Endurance
   Athletes. *Sports Med* 52(Suppl 1):5–23. DOI 10.1007/s40279-022-01757-1.
10. Pfeiffer B, Stellingwerff T, Zaltas E, Hodgson AB, Jeukendrup AE (2011). Carbohydrate oxidation
    from a drink during running compared with cycling exercise. *Med Sci Sports Exerc* 43(2):327–334.
    DOI 10.1249/MSS.0b013e3181ebc488.
11. Pfeiffer B, Stellingwerff T, Hodgson AB, et al. (2012). Nutritional intake and gastrointestinal
    problems during competitive endurance events. *Med Sci Sports Exerc* 44(2):344–351.
    DOI 10.1249/MSS.0b013e31822dc809.
12. Hansen EA, Emanuelsen A, Gertsen RM, Sørensen SSR (2014). Improved marathon performance by
    in-race nutritional strategy intervention. *Int J Sport Nutr Exerc Metab* 24(6):645–655.
    DOI 10.1123/ijsnem.2013-0130.
13. Wallis GA, Yeo SE, Blannin AK, Jeukendrup AE (2007). Dose-response effects of ingested
    carbohydrate on exercise metabolism in women. *Med Sci Sports Exerc* 39(1):131–138.
    DOI 10.1249/01.mss.0000241645.28467.d3.
14. Burke LM, Jeukendrup AE, Jones AM, Mooses M (2019). Contemporary Nutrition Strategies to Optimize
    Performance in Distance Runners and Race Walkers. *Int J Sport Nutr Exerc Metab* 29(2):117–129.
    DOI 10.1123/ijsnem.2019-0004.
15. Aussieker T, Burke LM, Haudum J, et al. (2026). Summary of the 2026 PINES «10 Questions/10
    Experts» Session — Are Sports Nutrition Guidelines Too Elite Focused for Recreational Athletes?
    *Int J Sport Nutr Exerc Metab* (online). DOI 10.1123/ijsnem.2026-0168. **(Solo resumen.)**
16. Rehrer NJ, van Kemenade M, Meester W, Brouns F, Saris WH (1992). Gastrointestinal complaints in
    relation to dietary intake in triathletes. *Int J Sport Nutr* 2(1):48–59. DOI 10.1123/ijsn.2.1.48.

**Entrenar el intestino**

17. Jeukendrup AE (2017). Training the Gut for Athletes. *Sports Med* 47(Suppl 1):101–110.
    DOI 10.1007/s40279-017-0690-6.
18. Miall A, Khoo A, Rauch C, et al. (2018). Two weeks of repetitive gut-challenge reduce
    exercise-associated gastrointestinal symptoms and malabsorption. *Scand J Med Sci Sports*
    28(2):630–640. DOI 10.1111/sms.12912.
19. Costa RJS, et al. (2017). Gut-training: the impact of two weeks repetitive
    gut-challenge during exercise ... *Appl Physiol Nutr Metab* 42:547–557.
    DOI 10.1139/apnm-2016-0453.
20. Cox GR, Clark SA, Cox AJ, et al. (2010). Daily training with high carbohydrate availability
    increases exogenous carbohydrate oxidation during endurance cycling. *J Appl Physiol*
    109(1):126–134. DOI 10.1152/japplphysiol.00950.2009.
21. de Oliveira EP, Burini RC, Jeukendrup A (2014). Gastrointestinal complaints during exercise:
    prevalence, etiology, and nutritional recommendations. *Sports Med* 44(Suppl 1):S79–S85.
    DOI 10.1007/s40279-014-0153-2.

**Carga y comida previa**

22. König D, Braun H, Carlsohn A, et al. (2020). Position of the working group sports nutrition of
    the German Nutrition Society (DGE): carbohydrates in sports nutrition. *Dtsch Z Sportmed*
    71(7-8-9):185–191. DOI 10.5960/dzsm.2020.456. **(Leído en la web de la revista.)**
23. Hawley JA, Schabort EJ, Noakes TD, Dennis SC (1997). Carbohydrate-loading and exercise
    performance. An update. *Sports Med* 24(2):73–81. DOI 10.2165/00007256-199724020-00001.
24. Bussau VA, et al. (2002). Carbohydrate loading in human
    muscle: an improved 1 day protocol. *Eur J Appl Physiol* 87:290–295.
    DOI 10.1007/s00421-002-0621-5.
25. Jones RO, Areta JL, Bennett S, Pugh J, Louis JB (2026). Dose-Response of Dietary Carbohydrate
    Intake on Skeletal Muscle Glycogen, Gastrointestinal Comfort and Body Composition ... *Scand J Med
    Sci Sports* 36(6):e70312. DOI 10.1111/sms.70312.
26. Atkinson G, Taylor CE, Morgan N, Ormond LR, Wallis GA (2011). Pre-race dietary carbohydrate
    intake can independently influence sub-elite marathon running performance. *Int J Sports Med*
    32(8):611–617. DOI 10.1055/s-0031-1273739.
27. Tarnopolsky MA, Atkinson SA, Phillips SM, McDougall JD (1995). Carbohydrate loading and
    metabolism during exercise in men and women. *J Appl Physiol* 78(4):1360–1368.
    DOI 10.1152/jappl.1995.78.4.1360.
28. Tarnopolsky MA, Zawada C, Richmond LB, et al. (2001). Gender differences in carbohydrate loading
    are related to energy intake. *J Appl Physiol* 91(1):225–230. DOI 10.1152/jappl.2001.91.1.225.
29. James AP, Lorraine M, Cullen D, et al. (2001). Muscle glycogen supercompensation: absence of a
    gender-related difference. *Eur J Appl Physiol* 85(6):533–538. DOI 10.1007/s004210100499.
30. Lis DM, Stellingwerff T, Kitic CM, Fell JW, Ahuja KDK (2018). Low FODMAP: A Preliminary Strategy
    to Reduce Gastrointestinal Distress in Athletes. *Med Sci Sports Exerc* 50(1):116–123.
    DOI 10.1249/MSS.0000000000001419.
31. Foo WL, Harrison JD, Mhizha FT, et al. (2022). A Short-Term Low-Fiber Diet Reduces Body Mass in
    Healthy Young Men. *Int J Sport Nutr Exerc Metab* 32(4):256–264. DOI 10.1123/ijsnem.2021-0324.

**Afinamiento, sueño, viaje, calor**

32. Bosquet L, Montpetit J, Arvisais D, Mujika I (2007). Effects of tapering on performance: a
    meta-analysis. *Med Sci Sports Exerc* 39(8):1358–1365. DOI 10.1249/mss.0b013e31806010e0.
33. Wang Z, Wang YT, Gao W, Zhong Y (2023). Effects of tapering on performance in endurance
    athletes: A systematic review and meta-analysis. *PLoS One* 18(5):e0282838.
    DOI 10.1371/journal.pone.0282838.
34. Mujika I, Padilla S (2003). Scientific bases for precompetition tapering strategies. *Med Sci
    Sports Exerc* 35(7):1182–1187. DOI 10.1249/01.MSS.0000074448.73931.11.
35. Smyth B, Lawlor A (2021). Longer Disciplined Tapers Improve Marathon Performance for Recreational
    Runners. *Front Sports Act Living* 3:735220. DOI 10.3389/fspor.2021.735220. **(Texto completo.)**
36. Aubry A, Hausswirth C, Louis J, Coutts AJ, Le Meur Y (2014). Functional overreaching: the key to
    peak performance during the taper? *Med Sci Sports Exerc* 46(9):1769–1777.
    DOI 10.1249/MSS.0000000000000301.
37. Banister EW, Carter JB, Zarkadas PC (1999). Training theory and taper: validation in triathlon
    athletes. *Eur J Appl Physiol* 79(2):182–191. DOI 10.1007/s004210050493.
38. Child RB, Wilkinson DM, Fallowfield JL (2000). Effects of a training taper on tissue damage
    indices, serum antioxidant capacity and half-marathon running performance. *Int J Sports Med*
    21(5):325–331. DOI 10.1055/s-2000-3778.
39. Juliff LE, Halson SL, Peiffer JJ (2015). Understanding sleep disturbance in athletes prior to
    important competitions. *J Sci Med Sport* 18(1):13–18. DOI 10.1016/j.jsams.2014.02.007.
40. Walsh NP, Halson SL, Sargent C, et al. (2021). Sleep and the athlete: narrative review and 2021
    expert consensus recommendations. *Br J Sports Med* (online 3-nov-2020). DOI 10.1136/bjsports-2020-102025.
41. Janse van Rensburg DCC, Jansen van Rensburg A, Fowler P, et al. (2020). How to manage travel
    fatigue and jet lag in athletes? A systematic review of interventions. *Br J Sports Med*
    54(16):960–968. DOI 10.1136/bjsports-2019-101635.
42. Forbes-Robertson S, Dudley E, Vadgama P, et al. (2012). Circadian disruption and remedial
    interventions: effects and interventions for jet lag for athletic peak performance. *Sports Med*
    42(3):185–208. DOI 10.2165/11596850-000000000-00000.
43. Racinais S, Alonso JM, Coutts AJ, et al. (2015). Consensus recommendations on training and
    competing in the heat. *Br J Sports Med* 49(18):1164–1173. DOI 10.1136/bjsports-2015-094915.
    **(Texto completo.)**
44. Zurawlew MJ, Walsh NP, Fortes MB, Potter C (2016). Post-exercise hot water immersion induces heat
    acclimation and improves endurance exercise performance in the heat. *Scand J Med Sci Sports*
    26(7):745–754. DOI 10.1111/sms.12638.
45. Ahokas EK, Hennessy RS, Hanstock HG, Kyröläinen H, Ihalainen JK (2025). Effects of Post-Exercise
    Heat Exposure on Acute Recovery and Training-Induced Performance Adaptations: A Systematic Review.
    *Sports Med Open* 11:106. DOI 10.1186/s40798-025-00910-0.
46. Tyler 2016, McDonald 2025, Daanen 2018, Racinais 2015 (*MSSE*): verificados y citados en
    `hidratacion-y-calor-evidencia.md` §6.

**Ritmo y predicción**

47. Abbiss CR, Laursen PB (2008). Describing and understanding pacing strategies during athletic
    competition. *Sports Med* 38(3):239–252. DOI 10.2165/00007256-200838030-00004.
48. Deaner RO, Carter RE, Joyner MJ, Hunter SK (2015). Men are more likely than women to slow in the
    marathon. *Med Sci Sports Exerc* 47(3):607–616. DOI 10.1249/MSS.0000000000000432.
49. March DS, Vanderburgh PM, Titlebaum PJ, Hoops ML (2011). Age, sex, and finish time as
    determinants of pacing in the marathon. *J Strength Cond Res* 25(2):386–391.
    DOI 10.1519/JSC.0b013e3181bffd0f.
50. Vickers AJ, Vertosick EA (2016). An empirical study of race times in recreational endurance
    runners. *BMC Sports Sci Med Rehabil* 8:26. DOI 10.1186/s13102-016-0052-y. **(Texto completo.)**
51. Riegel PS (1981). Athletic records and human endurance. *American Scientist* 69(3):285–290.
    **⚠ No leído; sus exponentes, vía Vickers 2016.**
52. Smyth B, Muniz-Pumares D (2020). Calculation of Critical Speed from Raw Training Data in
    Recreational Marathon Runners. *Med Sci Sports Exerc* 52(12):2637–2645.
    DOI 10.1249/MSS.0000000000002412.
53. Mantzios K, Ioannou LG, Panagiotaki Z, et al. (2022). Effects of Weather Parameters on Endurance
    Running Performance: Discipline-specific Analysis of 1258 Races. *Med Sci Sports Exerc*
    54(1):153–161. DOI 10.1249/MSS.0000000000002769.
54. Ely MR, Cheuvront SN, Roberts WO, Montain SJ (2007). Impact of weather on marathon-running
    performance. *Med Sci Sports Exerc* 39(3):487–493. DOI 10.1249/mss.0b013e31802d3aba.
55. Ely MR, Martin DE, Cheuvront SN, Montain SJ (2008). Effect of ambient temperature on marathon
    pacing is dependent on runner ability. *Med Sci Sports Exerc* 40(9):1675–1680.
    DOI 10.1249/MSS.0b013e3181788da9.
56. El Helou N, Tafflet M, Berthelot G, et al. (2012). Impact of environmental parameters on marathon
    running performance. *PLoS One* 7(5):e37407. DOI 10.1371/journal.pone.0037407. **(Texto completo.)**
57. Hanley B (2015). Pacing profiles and pack running at the IAAF World Half Marathon Championships.
    *J Sports Sci* 33:1189–1195. DOI 10.1080/02640414.2014.988742.

**Triatlón**

58. Laursen PB, Knez WL, Shing CM, et al. (2005). Relationship between laboratory-measured variables
    and heart rate during an ultra-endurance triathlon. *J Sports Sci* 23(10):1111–1120.
    DOI 10.1080/02640410400023209.
59. Abbiss CR, Quod MJ, Martin DT, et al. (2006). Dynamic pacing strategies during the cycle phase of
    an Ironman triathlon. *Med Sci Sports Exerc* 38(4):726–734.
    DOI 10.1249/01.mss.0000210202.33070.55.
60. Angehrn N, Rüst CA, Nikolaidis PT, Rosemann T, Knechtle B (2016). Positive pacing in elite
    IRONMAN triathletes. *Chin J Physiol* 59(6):305–314. DOI 10.4077/CJP.2016.BAE418.
61. Suriano R, Bishop D (2010). Combined cycle and run performance is maximised when the cycle is
    completed at the highest sustainable intensity. *Eur J Appl Physiol* 110(4):753–760.
    DOI 10.1007/s00421-010-1547-y.
62. Suriano R, Vercruyssen F, Bishop D, Brisswalter J (2007). Variable power output during cycling
    improves subsequent treadmill run time to exhaustion. *J Sci Med Sport* 10(4):244–251.
    DOI 10.1016/j.jsams.2006.06.019.
63. Bernard T, Vercruyssen F, Mazure C, et al. (2007). Constant versus variable-intensity during
    cycling: effects on subsequent running performance. *Eur J Appl Physiol* 99(2):103–111.
    DOI 10.1007/s00421-006-0321-7.
64. Etxebarria N, Hunt J, Ingham S, Ferguson R (2014). Physiological assessment of isolated running
    does not directly replicate running capacity after triathlon-specific cycling. *J Sports Sci*
    32(3):229–238. DOI 10.1080/02640414.2013.819520.
65. Rico Bini R, Canal Jacques T, Hunter J, Figueiredo P (2022). Biomechanical and physiological
    implications to running after cycling and strategies to improve cycling to running transition: A
    systematic review. *J Sci Med Sport* 25(10):861–866. DOI 10.1016/j.jsams.2022.07.006.
66. Hausswirth C, Le Meur Y, Bieuzen F, Brisswalter J, Bernard T (2010). Pacing strategy during the
    initial phase of the run in triathlon: influence on overall performance. *Eur J Appl Physiol*
    108(6):1115–1123. DOI 10.1007/s00421-009-1322-0.
67. Le Meur Y, Bernard T, Dorel S, et al. (2011). Relationships between triathlon performance and
    pacing strategy during the run in an international competition. *Int J Sports Physiol Perform*
    6(2):183–194. DOI 10.1123/ijspp.6.2.183.
68. Wu SS, Peiffer JJ, Brisswalter J, Nosaka K, Abbiss CR (2014). Factors influencing pacing in
    triathlon. *Open Access J Sports Med* 5:223–234. DOI 10.2147/OAJSM.S44392.
69. Cejuela R, Arévalo-Chico H, Sellés-Pérez S (2024). Power Profile during Cycling in World Triathlon
    Series and Olympic Games. *J Sports Sci Med* 23(1):25–33. DOI 10.52082/jssm.2024.25.
70. **RECOMENDACIÓN DE ENTRENADOR:** Johnson AJ (2014, act. 2026). *Lessons from Kona: How to Nail an
    Ironman Bike.* TrainingPeaks.
    <https://www.trainingpeaks.com/blog/lessons-from-kona-how-to-nail-an-ironman-bike/> ·
    Cooper R (2026). *Triathlon Bike Pacing 101.* Best Bike Split.
    <https://www.bestbikesplit.com/blog/triathlon-bike-pacing-101> · Friel J, vía Tri247 (⚠ página
    no abierta): <https://www.tri247.com/triathlon-training/triathlon-bike-workouts-for-different-race-distances>

**Cafeína, suplementos, salud**

71. Maughan RJ, Burke LM, Dvorak J, et al. (2018). IOC consensus statement: dietary supplements and
    the high-performance athlete. *Br J Sports Med* 52(7):439–455. DOI 10.1136/bjsports-2018-099027.
    **(Texto completo.)**
72. Guest NS, VanDusseldorp TA, Nelson MT, et al. (2021). International society of sports nutrition
    position stand: caffeine and exercise performance. *J Int Soc Sports Nutr* 18(1):1.
    DOI 10.1186/s12970-020-00383-4. **(COI declarado.)**
73. Grgic J, Grgic I, Pickering C, et al. (2020). Wake up and smell the coffee: caffeine
    supplementation and exercise performance — an umbrella review of 21 published meta-analyses. *Br J
    Sports Med* 54(11):681–688. DOI 10.1136/bjsports-2018-100278.
74. EFSA Panel on Dietetic Products, Nutrition and Allergies (2015). Scientific Opinion on the safety
    of caffeine. *EFSA Journal* 13(5):4102. DOI 10.2903/j.efsa.2015.4102. Cifras leídas en
    <https://www.efsa.europa.eu/en/topics/topic/caffeine>.
75. Mountjoy M, et al. (2023). 2023 International Olympic Committee's (IOC)
    consensus statement on Relative Energy Deficiency in Sport (REDs). *Br J Sports Med*
    57:1073–1097. DOI 10.1136/bjsports-2023-106994. **(Solo resumen.)**
76. Lipman GS, Shea K, Christensen M, et al. (2017). Ibuprofen versus placebo effect on acute kidney
    injury in ultramarathons: a randomised controlled trial. *Emerg Med J* 34(10):637–642.
    DOI 10.1136/emermed-2016-206353.

**Clima**

77. Zhang F, Sun YQ, Magnusson L, et al. (2019). What Is the Predictability Limit of Midlatitude
    Weather? *J Atmos Sci* 76(4):1077–1091. DOI 10.1175/JAS-D-18-0269.1. **(Cifra del resumen, vía
    búsqueda.)**
78. WMO (2017). *WMO Guidelines on the Calculation of Climate Normals* (WMO-No. 1203).
    **(Vía documentos secundarios de NOAA; no leído.)**

**Ritmo por desnivel** (añadido el 29-11-2026 para la regla RD, `docs/specs/preparar-carrera/RITMO-POR-DESNIVEL.md`)

79. Minetti AE, Moia C, Roi GS, Susta D, Ferretti G (2002). Energy cost of walking and running at
    extreme uphill and downhill slopes. *J Appl Physiol* 93(3):1039–1046.
    DOI 10.1152/japplphysiol.01177.2001. **(Resumen leído en PubMed: coste de carrera 3,40 J·kg⁻¹·m⁻¹
    en llano, mínimo 1,73 a −0,20, 18,93 a +0,45; avisa de que en bajada su velocidad máxima
    estimada supera la de las competiciones. El polinomio de 5.º grado, vía 80.)**
80. Jaén-Carrillo D, Pattis D (2026). A Physics-Based Digital Twin for Trail Running Race Performance
    Prediction: A Proof-of-Concept Study. *Sensors* 26(12):3731. DOI 10.3390/s26123731. **(Texto
    completo, PMC13307530: reproduce el polinomio de Minetti, C(i) = 155,4i⁵ − 30,4i⁴ − 43,3i³ +
    46,3i² + 19,5i + 3,6, y su uso como factor de ritmo C(i)/C(0) por tramos; un atleta, trail.)**

**Ritmo por viento** (añadido el 01-12-2026 para la regla RD con viento, `docs/specs/preparar-carrera/RITMO-POR-DESNIVEL.md` §7)

81. Léger L, Mercier D (1984). Gross energy cost of horizontal treadmill and track running.
    *Sports Med* 1(4):270–277. DOI 10.2165/00007256-198401040-00003. **(Resumen leído: en pista,
    VO₂ (ml·kg⁻¹·min⁻¹) = 2,209 + 3,163·v + 0,000525542·v³, v en km/h; el término v³ es la
    resistencia del aire predicha por Pugh 1970. Pasado a metro con 20,1 J/ml: 8,2·10⁻³
    J·kg⁻¹·m⁻¹·(m/s)⁻², cuenta nuestra.)**
82. Pugh LGCE (1970). Oxygen intake in track and treadmill running with observations on the effect of
    air resistance. *J Physiol* 207(3):823–835. **(Vía 81 y 85; no leído; DOI sin verificar.)**
83. Davies CTM (1980). Effects of wind assistance and resistance on the forward motion of a runner.
    *J Appl Physiol* 48(4):702–709. DOI 10.1152/jappl.1980.48.4.702. **(Resumen leído: túnel de
    viento, n = 3, vientos de 1,5 a 15 m/s; eficiencia aparente ~+0,35 de cara y ~−1,2 a favor:
    el empuje de un viento a favor devuelve ~0,29 de lo que costaría de cara, cuenta nuestra; 2 % del
    gasto contra el aire a 5 m/s en calma.)**
84. Yamashita et al. (2024). *J Appl Physiol* 137:554–568. DOI 10.1152/japplphysiol.00159.2024.
    **(Resumen leído: n = 14, túnel con menos turbulencia; el aire de correr a 21,5 km/h sube el VO₂
    un 2,2 % (Pugh daba 7,5 %); a favor, −3,1 % frente a +2,2 % de cara: contradice la asimetría de
    83; por debajo de 4 m/s, dentro de la variabilidad.)**
85. Kipp S, Kram R, Hoogkamer W (2019). Extrapolating metabolic savings in running: implications for
    performance predictions. *Front Physiol* 10:79. DOI 10.3389/fphys.2019.00079. **(Texto completo:
    ec. 2, VO₂ = 0,02724v³ + 1,5355v² + 1,5354v + 15,661; un 1 % de economía da 1,17 % de velocidad a
    2,60 m/s y 0,65 % a 5,72 m/s; el VO₂ neto por distancia, casi constante de 2,2 a 5,6 m/s. Apoya
    «tiempo ∝ energía por metro» como aproximación de primer orden.)**
86. WMO (2018). *Guide to Meteorological Instruments and Methods of Observation* (WMO-No. 8), cap. 5:
    viento a 10 m y perfil logarítmico; rugosidades de Davenport–Wieringa en el anexo. **(Leído el
    capítulo: U(1 m)/U(10 m) en abierto = 0,60 con z0 = 0,03 m, 0,47 con 0,1, 0,33 con 0,25, cuenta
    nuestra.)**
87. Nikolaidis et al. (2019). The role of
    environmental conditions on marathon running performance in men competing in Boston Marathon from
    1897 to 2018. *Int J Environ Res Public Health* 16(4):614. DOI 10.3390/ijerph16040614.
    **(Para el orden de magnitud: +19 s por km/h de viento diario, todas las direcciones mezcladas.)**

**Carga personalizada** (añadido el 02-12-2026 para `carga-de-hidratos-personalizada.md`)

88. Sherman WM, Costill DL, Fink WJ, Miller JM (1981). Effect of exercise-diet manipulation on muscle
    glycogen and its subsequent utilization during performance. *Int J Sports Med* 2(2):114–118.
    DOI 10.1055/s-2008-1034594. **(Resumen: 207, 203 y 159 mmol/kg; sin cambio en 20,9 km.)**
89. Fairchild TJ, Fletcher S, Steele P, Goodman C, Dawson B, Fournier PA (2002). Rapid carbohydrate
    loading after a short bout of near maximal-intensity exercise. *Med Sci Sports Exerc*
    34(6):980–986. DOI 10.1097/00005768-200206000-00012. **(Resumen: n = 7; 109 → 198 mmol/kg en 24 h.)**
90. Jones RO, Areta JL, Fortis HO, Pugh J, Louis JB (2026). Dietary Carbohydrate Intake and Skeletal
    Muscle Glycogen: A Systematic Review and Meta-Analysis to Determine Optimal Carbohydrate Loading
    Strategies. *Scand J Med Sci Sports* 36(10):e70379. DOI 10.1111/sms.70379. **(Texto completo,
    PMC13633599: 63 ensayos, n = 641; +191,9 mmol/kg MS, I² = 94 %; > 8 g/kg 36–48 h; 74 mujeres.)**
91. McLay RT, Thomson CD, Williams SM, Rehrer NJ (2007). Carbohydrate loading and female endurance
    athletes: effect of menstrual-cycle phase. *Int J Sport Nutr Exerc Metab* 17(2):189–205.
    DOI 10.1123/ijsnem.17.2.189. **(Resumen: n = 9; 8,4 frente a 5,2 g/kg isoenergético.)**
92. Walker JL, Heigenhauser GJ, Hultman E, Spriet LL (2000). Dietary carbohydrate, muscle glycogen
    content, and endurance performance in well-trained women. *J Appl Physiol* 88(6):2151–2158.
    DOI 10.1152/jappl.2000.88.6.2151. **(Resumen: n = 6, fase lútea; +13 %.)**
93. Wismann J, Willoughby D (2006). Gender differences in carbohydrate metabolism and carbohydrate
    loading. *J Int Soc Sports Nutr* 3(1):28–34. DOI 10.1186/1550-2783-3-1-28. **(Revisión narrativa;
    solo resumen.)**
94. Moore DR, Sygo J, Morton JP (2022). Fuelling the female athlete: Carbohydrate and protein
    recommendations. *Eur J Sport Sci* 22(5):684–696. DOI 10.1080/17461391.2021.1922508. **(Resumen.)**
95. Williams C, Brewer J, Walker M (1992). The effect of a high carbohydrate diet on running performance
    during a 30-km treadmill time trial. *Eur J Appl Physiol Occup Physiol* 65(1):18–24.
    DOI 10.1007/BF01466269. **(Resumen, truncado: n = 18; 566 y 452 g/día.)**
96. Shiose K, Yamada Y, Motonaga K, Sagayama H, Higaki Y, Tanaka H, et al. (2016). Segmental
    extracellular and intracellular water distribution and muscle glycogen after 72-h carbohydrate
    loading using spectroscopic techniques. *J Appl Physiol* 121(1):205–211.
    DOI 10.1152/japplphysiol.00126.2016. **(Resumen: n = 8; agua corporal 39,3 → 40,2 kg.)**
97. Kojima C, Namma-Motonaga K, Kamei A, Takahashi Y, Ishibashi A, Takahashi H (2025). Dynamics of
    muscle glycogen increase in brachial and thigh muscles with carbohydrate loading. *Eur J Appl
    Physiol* 125(8):2257–2265. DOI 10.1007/s00421-025-05777-3. **(Resumen: n = 11; sube el peso a 72 h.)**
98. Fernández-Elías VE, Ortega JF, Nelson RK, Mora-Rodriguez R (2015). Relationship between muscle
    water and glycogen recovery after prolonged exercise in the heat in humans. *Eur J Appl Physiol*
    115(9):1919–1926. DOI 10.1007/s00421-015-3175-z. **(Resumen: ≥ 3 g de agua por g de glucógeno.)**
99. Kreitzman SN, Coxon AY, Szaz KF (1992). Glycogen storage: illusions of easy weight loss, excessive
    weight regain, and distortions in estimates of body composition. *Am J Clin Nutr* 56(1
    Suppl):292S–293S. DOI 10.1093/ajcn/56.1.292S. **(Resumen.)**
100. Sherman WM, Peden MC, Wright DA (1991). Carbohydrate feedings 1 h before exercise improves cycling
     performance. *Am J Clin Nutr* 54(5):866–870. DOI 10.1093/ajcn/54.5.866. **(Resumen.)**
101. Sherman WM, Brodowicz G, Wright DA, Allen WK, Simonsen J, Dernbach A (1989). Effects of 4 h
     preexercise carbohydrate feedings on cycling performance. *Med Sci Sports Exerc* 21(5):598–604.
     PMID 2691821 (DOI no registrado en PubMed). **(Resumen: 312 g, +15 %.)**
102. Jeukendrup AE, Killer SC (2010). The myths surrounding pre-exercise carbohydrate feeding. *Ann Nutr
     Metab* 57(Suppl 2):18–25. DOI 10.1159/000322698. **(Resumen.)**
103. Rothschild JA, Kilding AE, Plews DJ (2020). What Should I Eat before Exercise? Pre-Exercise
     Nutrition and the Response to Endurance Exercise: Current Prospective and Future Directions.
     *Nutrients* 12(11):3473. DOI 10.3390/nu12113473. **(Resumen.)**
104. Fortis HO, Whitehead AE, Cronin CJ, Johnson KO, Shepherd SO, Hackney AC, et al. (2026). From
     Intention to Execution: Pre-Race Nutrition Behaviours, Influences, and Performance Outcomes in
     Female Endurance Athletes at the IRONMAN World Championships. *Eur J Sport Sci* 26(7):e70193.
     DOI 10.1002/ejsc.70193. **(Texto completo, PMC13256053: 26 % cumple; 6,4 g/kg; fibra–molestias
     r = 0,85.)**
105. Chen Y, Zhao X, Li X, Wen W, Zhang J, Lu Z, et al. (2025). Nutritional status and practices among
     Chinese marathon runners: data from the China marathon nutrition survey (CMNS). *J Int Soc Sports
     Nutr* 22(1):2533504. DOI 10.1080/15502783.2025.2533504. **(Resumen: n = 5.668; 57,2 % dice cargar.)**
106. Rapoport BI (2010). Metabolic factors limiting performance in marathon runners. *PLoS Comput Biol*
     6(10):e1000960. DOI 10.1371/journal.pcbi.1000960. **(Texto completo; modelo, sin validar.)**
107. Burke LM, Millet G, Tarnopolsky MA (2007). Nutrition for distance events. *J Sports Sci* 25(Suppl
     1):S29–S38. DOI 10.1080/02640410701607239. **(Resumen.)**
108. BEDCA — Base de Datos Española de Composición de Alimentos (AESAN; Ministerio de Ciencia e
     Innovación). <https://www.bedca.net/>. Consultada el 02-12-2026 por su servicio de consultas
     (`bdpub/procquery.php`); identificadores y tablas de origen en `carga-de-hidratos-personalizada.md`
     §7.5. **Aviso:** «Arroz, hervido» (2661, 1991) y «Lenteja, hervida» (2200) traen valores de seco.

**Después de meta (R13; brief corto en [`despues-de-meta-evidencia.md`](despues-de-meta-evidencia.md), 3-12-2026)**

109. Thomas DT, Erdman KA, Burke LM (2016). Position of the Academy of Nutrition and Dietetics, Dietitians
     of Canada, and the American College of Sports Medicine: Nutrition and Athletic Performance. *J Acad
     Nutr Diet* 116(3):501–528. PMID 26920240. DOI 10.1016/j.jand.2015.12.006. (La misma posición que [3].)
110. Ivy JL, Katz AL, Cutler CL, Sherman WM, Coyle EF (1988). Muscle glycogen synthesis after exercise:
     effect of time of carbohydrate ingestion. *J Appl Physiol* 64(4):1480–1485. PMID 3132449.
     DOI 10.1152/jappl.1988.64.4.1480.
111. Parkin JA, Carey MF, Martin IK, Stojanovska L, Febbraio MA (1997). Muscle glycogen storage following
     prolonged exercise: effect of timing of ingestion of high glycemic index food. *Med Sci Sports Exerc*
     29(2):220–224. PMID 9044226. DOI 10.1097/00005768-199702000-00009.
112. Jentjens R, Jeukendrup A (2003). Determinants of post-exercise glycogen synthesis during short-term
     recovery. *Sports Med* 33(2):117–144. PMID 12617691. DOI 10.2165/00007256-200333020-00004.
113. Burke LM, van Loon LJC, Hawley JA (2017). Postexercise muscle glycogen resynthesis in humans. *J Appl
     Physiol* 122(5):1055–1067. PMID 27789774. DOI 10.1152/japplphysiol.00860.2016.
114. Burke LM, Kiens B, Ivy JL (2004). Carbohydrates and fat for training and recovery. *J Sports Sci*
     22(1):15–30. PMID 14971430. DOI 10.1080/0264041031000140527.
115. Hew-Butler T, Rosner MH, Fowkes-Godek S, et al. (2015). Statement of the Third International
     Exercise-Associated Hyponatremia Consensus Development Conference, Carlsbad, California, 2015. *Clin J
     Sport Med* 25(4):303–320. PMID 26102445. DOI 10.1097/JSM.0000000000000221.
116. Almond CSD, Shin AY, Fortescue EB, et al. (2005). Hyponatremia among runners in the Boston Marathon.
     *N Engl J Med* 352(15):1550–1556. PMID 15829535. DOI 10.1056/NEJMoa043901.
117. Shirreffs SM, Taylor AJ, Leiper JB, Maughan RJ (1996). Post-exercise rehydration in man: effects of
     volume consumed and drink sodium content. *Med Sci Sports Exerc* 28(10):1260–1271. PMID 8897383.
     DOI 10.1097/00005768-199610000-00009.
118. Cox GR, Desbrow B, Montgomery PG, et al. (2002). Effect of different protocols of caffeine intake on
     metabolism and endurance performance. *J Appl Physiol* 93(3):990–999. PMID 12183495.
     DOI 10.1152/japplphysiol.00249.2002. (TM: la cafeína de las tomas, 6-dic.)
119. Talanian JL, Spriet LL (2016). Low and moderate doses of caffeine late in exercise improve performance
     in trained cyclists. *Appl Physiol Nutr Metab* 41(8):850–855. PMID 27426699.
     DOI 10.1139/apnm-2016-0053. (TM: la cafeína de las tomas, 6-dic.)
120. Moseley L, Lancaster GI, Jeukendrup AE (2003). Effects of timing of pre-exercise ingestion of
     carbohydrate on subsequent metabolism and cycling performance. *Eur J Appl Physiol* 88(4–5):453–458.
     PMID 12527977. DOI 10.1007/s00421-002-0728-8. (TM: la toma previa, 6-dic.)

---

## 12. Qué subiría la confianza

1. Leer la **tabla de la ACSM 2016** (y su corte de 45 min) en texto completo.
2. Leer la sesión **ACSM 2026 sobre populares** (Aussieker 2026): es exactamente nuestra pregunta.
3. Extraer las **fórmulas del suplemento de Vickers 2016** y probarlas contra marcas reales del corpus
   (el proyecto tiene carreras en `carreras` y `athlete_goal_events`).
4. Buscar ensayos de **afinamiento en triatletas por distancia** y **ritmo de carrera tras la bici en
   grupos de edad** (huecos del §8).
5. Verificar el texto del **consenso REDs 2023** y su CAT2 en primaria.
6. Medir en el propio corpus: cuántos atletas del entrenador tienen **marcas de 400/800/5.000 m** para
   calcular la VC, y cuánto se equivocaría R7 con sus maratones pasados.
