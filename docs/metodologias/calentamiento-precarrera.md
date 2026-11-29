# Calentamiento PRECARRERA (día de competición) — brief de evidencia y tabla de reglas

**Fecha:** 2026-11-29 · **Para:** «Preparar carrera» (informe por reglas; ningún número sale de una IA).
**Ámbito:** el calentamiento **del día de la carrera**: 5K, 10K, media, maratón; triatlón sprint,
olímpico, 70.3 e Ironman (con nado con/sin neopreno). **No** es el calentamiento de entrenamiento.

**Se apoya en (y no repite):**
- La revisión 2026 del calentamiento de **entrenamiento**:
  [`docs/diseno/literatura-calentamiento-variantes.md`](../diseno/literatura-calentamiento-variantes.md)
  y su código `lib/library/warmup-doctrine.ts`. De ahí se heredan, sin volver a citarlos en detalle:
  eje = intensidad y no tamaño; para esfuerzos ≥20 min calentar no cambia el rendimiento
  (Barranco-Gil 2020; Zourdos 2017; Binnie 2012) y pasarse sí cuesta (Tramontin 2022; Tomaras &
  MacIntosh 2011); el *priming* es real pero pequeño (1-3 %: Burnley 2005, Ingham 2013, Alves 2023);
  la ventana térmica es de 8-20 min y hay que reactivar si pasan >15 min (Neiva 2017, McKenzie 2022);
  el nivel no modula (Wilson, Nunes & Blazevich 2025); Delphi de Boullosa et al. 2026; estirar en
  estático no previene lesiones.
- Los briefs hermanos de Preparar carrera:
  [`docs/investigacion/preparar-carrera-evidencia.md`](../investigacion/preparar-carrera-evidencia.md)
  (convenciones de etiquetas) y
  [`docs/investigacion/hidratacion-y-calor-evidencia.md`](../investigacion/hidratacion-y-calor-evidencia.md)
  (manda en todo lo que sea líquido y las bandas de calor/WBGT que ya usa la app).

> **Procedencia.** Esto es literatura externa, no el corpus del entrenador. Cada regla de la §7 es un
> **insumo**: el entrenador decide si la adopta y sus números son **parámetros configurables**, no
> constantes. **No es consejo médico.**

---

## 0. Cómo leer este documento

### 0.1 Etiquetas (las mismas de `preparar-carrera-evidencia.md`)

| Etiqueta | Significa |
|---|---|
| **DOCTRINA** | Lo dice una fuente verificada (consenso de organismo o estudio primario). |
| **PROPUESTA** | Lo sugiere este documento; nadie lo ha aprobado. Números marcados **«a calibrar»**. |
| **PRÁCTICA** | Lo hacen atletas/entrenadores (medido por encuesta) o es costumbre del deporte. **No** prueba que funcione. |
| **INFERENCIA** | Deducción mía a partir de un mecanismo o de otra población. Se dice de qué se infiere. |

### 0.2 Grado de la evidencia en la tabla (§7)

| Grado | Significa |
|---|---|
| **Fuerte** | Meta-análisis convergentes o consenso de organismo apoyado en ellos. |
| **Moderada** | Varios ensayos que apuntan igual en una población parecida. |
| **Baja** | Uno o dos ensayos pequeños (n ≤ 15), o extrapolación desde otra población/deporte. |
| **Consenso** | Recomendación de organismo o de revisión narrativa sin ensayo directo en ESTA situación. |
| **Ninguna** | Buscado y no encontrado. El número lo pone el entrenador (PROPUESTA). |

### 0.3 Estrategia de búsqueda (reproducible)

PubMed (búsqueda + metadatos y resúmenes de cada cita; PMID y DOI de ahí) y Europe PMC REST
(`fullTextXML`) para los textos abiertos. Términos (inglés): *warm-up running time trial 5 km;
warm-up marathon; warm-up 10 km running; high-intensity warm-up running; elapsed time after warm-up
cold environment; re-warm-up; passive heat maintenance transition; dry-land warm-up swimming;
warm-up open water swimming; warm-up triathlon; triathlon wetsuit cold water temperature limits;
wetsuit swimming performance triathletes; cold shock response habituation; triathlon swim deaths;
precooling meta-analysis; cooling vest warm-up 5-km; ice vest warm-up running heat; warm-up cycling
time trial heat; consensus training competing heat; warm-up glycogen endurance; warm-up training
status.* Reglamento de neopreno: web oficial de World Triathlon (FAQ).

**Leído en texto completo:** Racinais 2015 (consenso de calor) e IOC 2023 (Racinais 2023), sección
de calentamiento y preenfriamiento. **Todo lo demás, solo el resumen de PubMed**; las cifras salen del
resumen.

---

## 1. Pregunta (PICO) y población

- **P:** corredores y triatletas **populares** (de novato a avanzado de grupo de edad), con alguna
  referencia a élite cuando es lo único medido. Carrera en ruta y triatlón en aguas abiertas.
- **I:** calentamiento el día de la carrera (duración, intensidad, nº y longitud de esfuerzos a ritmo,
  cuándo terminarlo), estrategias para la espera en el cajón, preenfriamiento en calor.
- **C:** sin calentar / calentamiento estándar / espera pasiva.
- **O:** tiempo de carrera o contrarreloj; temperatura central como intermedio.

**El hueco central, dicho de entrada:** **no existe ningún ensayo de calentamiento precarrera en media
maratón, maratón, 70.3 ni Ironman.** Lo medido es 5 km o menos, nado de 100 m, triatlón sprint de
laboratorio (n=7) y contrarrelojes de 16 km. Todo lo que se diga de las pruebas largas es
extrapolación o propuesta y la tabla lo marca así.

---

## 2. Carrera a pie: lo que dice la literatura por distancia

### 2.1 5K (y por extensión 3-10K): el único tramo con ensayos directos

- **DOCTRINA — esfuerzos cortos a ritmo de carrera o algo más rápido mejoran el 5000 m, poco.**
  Alves et al. (2023), cruzado, n=13 corredores entrenados (VO2máx 62,7 ml/kg/min): calentamiento de
  500 m al 70 % + **3 × 250 m al 100 % de la velocidad del test de Cooper** frente a lo mismo con los
  250 m al 70 %. 5000 m: 1141,4 vs 1147,8 s (≈ **−6 s, −0,6 %**; g = 0,66); mejor reparto del ritmo y
  más salto CMJ; lactato post-calentamiento 3,5 vs 2,3 mmol/L. *Certeza: Baja* (un ensayo, n=13,
  hombres entrenados). Nota de ritmo: la velocidad del Cooper (12 min) es más rápida que la de 5K, así
  que «100 % Cooper» ≈ **algo más rápido que el ritmo de 5K** (INFERENCIA; el estudio no lo expresa en %
  del ritmo de 5K).
- **DOCTRINA — tras esfuerzos rápidos hace falta una pausa larga para que no resten.**
  González-Mohíno et al. (2018), n=11 bien entrenados: 9 × 20 s al 105 % vVO2máx (o 6 × 6 s en cuesta)
  frente a 7 min al 60 %: más tiempo hasta el agotamiento al 105 % vVO2máx (152,6 y 160,0 vs 144,8 s).
  Los autores concluyen que hizo falta una **transición de ~18 min** para no perjudicar el rendimiento.
  *Certeza: Baja* (prueba hasta el agotamiento, no contrarreloj). Encaja con la ventana 8-20 min ya
  heredada.

### 2.2 10K

- Sin ensayo propio de calentamiento precarrera en 10K (búsqueda *warm-up 10 km running performance*:
  244 resultados, ninguno pertinente). Es una prueba de ~30-60 min para populares: cae en la zona donde
  la revisión de entrenamiento ya dice que calentar mucho no aporta (≥20 min). **INFERENCIA:** aplicar la
  forma del 5K con menos esfuerzos. *Certeza: Muy baja/Ninguna.*

### 2.3 Media maratón y maratón

- **AUSENTE.** La búsqueda *warm-up marathon* (13 resultados) no da **ni un** ensayo de calentamiento; son
  lesiones, golpe de calor y epidemiología.
- Lo que sí hay es indirecto: (a) en esfuerzos ≥20 min el calentamiento no cambia el resultado y pasarse
  cuesta (heredado); (b) en el calor, el consenso del COI pide **acortar y suavizar el calentamiento
  «especialmente antes de pruebas prolongadas»** (§5). **INFERENCIA:** en maratón los primeros
  kilómetros a ritmo prudente hacen de calentamiento; el coste del calentamiento (calor almacenado,
  algo de glucógeno) no tiene contrapartida medida. **No** he encontrado cifras de cuánto glucógeno
  consume un calentamiento suave; no pongo ninguna.

### 2.4 La espera en el cajón (15-30 min, a veces más)

- **DOCTRINA — esperar 30 min en frío tras calentar cuesta ~4 %.** Spitz, Kenefick & Mitchell (2014):
  15 min de calentamiento y luego 5 o 30 min de reposo a 24 °C o a 5 °C, antes de 2,4 km de carrera
  (n=5) o 2 km de remo (n=5). Peor caso **30 min a 5 °C: −4,0 % (20 s)** frente a 5 min templado; la
  temperatura esofágica y de la piel, las más bajas. Los autores recomiendan cuadrar el calentamiento y
  conservar la temperatura con ropa. *Certeza: Baja* (n=10 mezclando deportes), pero es **el único
  estudio que mide exactamente el cajón frío**.
- **DOCTRINA — mantener el calor de forma pasiva + 5 min de activación en seco salva parte del efecto.**
  En natación (la transición típica dura ≥20 min): McGowan et al. (2016), n=16 juniors, 30 min de
  transición: sentado con chándal, la temperatura central cayó **0,64 °C**; con chaqueta calefactada +
  circuito de 5 min en seco, **−1,05 %** en 100 m libre; solo el circuito, **−0,68 %**. En élite
  (McGowan 2017, n=25): **−0,8 %**. **Pero** en braza (McGowan 2016, IJSPP, n=10) **no hubo efecto**.
  *Certeza: Moderada para nado sprint; Baja como extrapolación a carrera larga.*
- **CONSENSO — llamada a cámara larga.** Aggett et al. (2026, *Sports Med*, artículo de opinión para
  velocistas): la cámara de llamadas puede pasar de **50 min**; proponen aislamiento pasivo y un
  estímulo breve pliométrico o de aceleración **8-16 min antes de la salida**. Dicen expresamente que
  ningún estudio ha simulado esa situación. *Transferencia a fondo: baja.*
- **Rehacer el calentamiento** (re-warm-up): la revisión sistemática de González-Devesa et al. (2021,
  14 ECA) concluye que reactivar es mejor que el reposo pasivo, pero es **en descansos de deportes de
  equipo**. No transfiere directamente; sirve como dirección.

---

## 3. Triatlón: el nado

### 3.1 Calentar en el agua cuando se permite

- **DOCTRINA (nula) — en sprint, calentar no mejoró ni el nado ni el total.** Binnie, Landers &
  Peeling (2012): n=7 amateurs moderadamente entrenados; 10 min de calentamiento solo nado, carrera +
  nado, o nada, antes de un triatlón sprint de laboratorio (750 m + ~20 km + 5 km). **Sin diferencias** en
  parciales ni total. *Certeza: Baja* (n=7, piscina, sin salida en masa; ya estaba en la revisión de
  entrenamiento).
- **PRÁCTICA — los triatletas calientan mucho más de lo que dicen sus entrenadores.** Quagliarotti et
  al. (2024), encuesta a 79 triatletas y 19 entrenadores de nivel nacional/internacional (Italia,
  Francia, España) antes de un olímpico: secuencia más común bici-carrera-nado, **90 (25) min**, frente a
  **62,5 (25) min** que sugieren los entrenadores; solo el **31,6 %** hace activación 20-10 min antes de la
  salida. Los autores lo leen como protocolos demasiado largos. *Es práctica, no eficacia.*
- **DOCTRINA (natación de piscina, transferencia parcial).** La revisión de alcance de
  Cuenca-Fernández et al. (2022, 42 estudios): lo habitual es **~1000 m en el agua a ≤60 % del VO2máx**
  seguidos de trabajo en seco para mantener temperatura en la transición (≥20 min); el seco solo
  optimiza el sprint **si va después** del agua; **no hay estudios de más de 100 m**. Es decir: para el
  nado de triatlón (750-3800 m) no hay ensayos.

### 3.2 Cuando no dejan entrar al agua: alternativas en seco

- **DOCTRINA (extrapolada):** el circuito de **5 min en seco** (con o sin prenda térmica) del grupo de
  McGowan atenuó la caída de temperatura y mejoró el 100 m (§2.4). Cuenca-Fernández 2022: la
  activación de alta resistencia en seco potencia la fuerza, pero el nado resistido submáximo parece
  mejor estímulo. **Ningún estudio** ha medido gomas o balanceos de brazos antes de un nado de triatlón.
  *Certeza: Baja/Consenso.*

### 3.3 Neopreno y agua fría

- **Reglamento (DOCTRINA de federación, verificar la edición vigente):** FAQ de World Triathlon para
  grupos de edad: hasta 1500 m, neopreno **prohibido ≥ 22 °C** y **obligatorio ≤ 15,9 °C**; desde
  1501 m (y para 60+ en todas las distancias), **prohibido ≥ 24,6 °C**, obligatorio ≤ 15,9 °C. El juez
  anuncia la temperatura oficial **1 h antes** de la salida. La página no dice la edición del reglamento:
  **comprobar el PDF oficial del año** antes de codificarlo.
- **DOCTRINA — por qué esos límites.** Saycell et al. (2018), n=11 triatletas delgados, 20 min de nado:
  sin neopreno a 14 °C solo 4/11 completaron y 2 acabaron hipotérmicos; a 16 °C, todos. Con neopreno a
  10 °C el **choque por frío** impidió completar a 4 de 7; a 12-14 °C, casi todos. De ahí los mínimos
  de **12 °C con neopreno y 16 °C sin** (cambio de reglas de enero de 2017).
- **DOCTRINA — en agua fría con neopreno la temperatura central aguanta al principio y luego depende de
  la persona.** Melau et al. (2019), n=20, 3800 m a 10 °C: la rectal se mantuvo los primeros
  **10-15 min**; nadie bajó más de 2 °C en los primeros 30 min; extrapolando, **47 %** bajaría más de
  2 °C si el nado pasara de 135 min.
- **DOCTRINA — el choque por frío pesa sobre todo en el PRIMER minuto y se habitúa con ~4 inmersiones
  (en días distintos).** Barwood et al. (2018): el primer minuto de inmersión es el periodo más peligroso
  y la ansiedad previa lo agrava. Meta-análisis de Barwood et al. (2024, 17 grupos): la respuesta se
  habitúa tras **~4 inmersiones** (FC −14 lpm; ventilación −21 L/min).
  **INFERENCIA para la regla:** entrar al agua unos minutos **antes** de la salida hace que ese primer
  minuto ocurra fuera de la salida en masa; **una sola** inmersión el día de carrera **no** habitúa: la
  habituación se entrena en las semanas previas. Ningún ensayo ha probado esto en triatlón.
- **DOCTRINA — el neopreno hace el nado más barato.** Tomikawa et al. (2008), n=13: vVO2máx **+5,4 %**;
  coste energético **−14,4 %** al 60 % y **−7,5 %** al 80 % de vVO2máx. Revisión narrativa de
  Quagliarotti et al. (2021, 17 estudios): mejoras de hasta el 11 %, variables según **nivel de nado** y
  modelo; muchos lo encuentran incómodo. Quagliarotti 2023 (n=11 experimentados): a igual ritmo, menos
  FC y menos esfuerzo percibido.
- **Contexto de seguridad (no consejo médico).** Harris et al. (2017), serie de casos en EE. UU.
  1985-2016: de las muertes súbitas y paradas cardiacas, **90 ocurrieron en el segmento de nado**; edad
  media 46,7 años; riesgo mucho mayor en hombres ≥60 años (18,6 por 100.000). El calentamiento en el
  agua **no** está probado como medida preventiva; la regla CT3 se formula por rendimiento y comodidad,
  y lo médico queda fuera de este documento.

---

## 4. Pruebas largas de triatlón (70.3 e Ironman)

- **AUSENTE:** ningún ensayo de calentamiento antes de 70.3/Ironman.
- **Contexto medido:** Laursen et al. (2006), Ironman Western Australia (23 °C), n=10 bien entrenados:
  611 min de media, FC media **83 % de la máxima**, temperatura central media **38,1 °C**. Es una
  intensidad muy por debajo del umbral, donde el *priming* no tiene a qué contribuir (INFERENCIA desde la
  revisión de entrenamiento: ≥20 min, sin efecto).
- **INFERENCIA:** lo que sí importa en largo es **no** llegar al agua con frío acumulado (salidas por
  oleadas o *rolling start* con esperas largas, §2.4 y §3.3) ni con calor almacenado en días calurosos
  (§5).

---

## 5. Calor: preenfriar frente a calentar

- **DOCTRINA (Consenso del COI 2023, texto completo):** el calentamiento tiene efectos térmicos y no
  térmicos, así que **debe hacerse también en el calor**, pero **hay que bajar su duración y/o su
  intensidad para limitar la subida de temperatura central, sobre todo antes de pruebas prolongadas**,
  y se puede **usar enfriamiento (p. ej. chaleco de hielo) mientras se calienta**. Pide además sombra en
  las zonas de calentamiento y de espera. No da minutos ni umbrales.
- **DOCTRINA (Racinais 2015, consenso, texto completo):** el preenfriamiento puede beneficiar a pruebas
  sostenidas (medio fondo y fondo, ciclismo); avisa de que los estudios de laboratorio **probablemente
  sobrestiman** el efecto frente al exterior con viento y a menudo **no tienen en cuenta que hay que
  calentar**; enfriar las piernas baja la velocidad de contracción, así que habría que **re-calentar**; las
  prendas frías bajan la piel **sin bajar el músculo** y se pueden llevar durante el calentamiento.
- **Meta-análisis (todos en calor):**
  - Bongers et al. (2015, 28 estudios, >30 °C, solo hombres): preenfriar **+5,7 %** (ES 0,44); combinar
    técnicas, lo más eficaz.
  - Wegmann et al. (2012, 27 ECA): en calor **+6,6 %**, en templado **+1,4 %**; en los 4 estudios con
    deportistas de fondo y contrarreloj (lo más parecido a competir) **+3,7 %**; sprint, nada (−0,5 %).
  - Tyler, Sunderland & Cheung (2015, WBGT >26 °C): preenfriar d=0,73 en conjunto, **perjudica el sprint**
    (d=−0,26), ayuda al ejercicio prolongado.
  - Choo et al. (2018, 22 estudios): inmersión en agua fría g=0,53; **granizado/hielo ingerido sin efecto
    claro** (g=0,20, IC −0,07 a 0,46). **Controversia:** Wegmann sitúa las bebidas frías como lo mejor;
    Choo, con más estudios y criterios distintos, no lo confirma.
- **Ensayos donde el preenfriamiento va DENTRO del calentamiento (lo aplicable):**
  - Arngrímsson et al. (2004), n=17 corredores competitivos, 32 °C/50 %: chaleco de hielo durante 38 min
    de calentamiento → 5 km **13 s más rápidos**; arrancan con la esofágica 0,3 °C más baja y FC 11 lpm menos.
  - Randall, Ross & Maxwell (2015), n=8 bien entrenados, 32 °C: bolsas de hielo en los **muslos** durante
    30 min de calentamiento → 5 km 1407 vs 1492 s (**−85 s**); el chaleco no llegó a ser significativo.
  - Hunter, Hopkins & Casa (2006), campo, n=18 universitarias, 26-27 °C: chaleco 1 h antes de 4-5 km;
    10 min antes de salir, la central había subido **+0,29 °C con chaleco frente a +0,84 °C sin él**.
  - Uckert & Joch (2007), n=20, prueba incremental en calor: 20 min de calentamiento al 70 % FCmáx
    **empeoró** (26,9 min) frente a nada (30,3) y a chaleco en reposo (32,5). *Aviso:* hasta el
    agotamiento, no contrarreloj.
  - Al-Horani et al. (2018), n=9, 16,1 km de bici a 33 °C: preenfriar, calentar o ambos **no cambió** el
    tiempo (31,9 / 32,6 / 33,1 min, ns).
- **Nivel y preenfriamiento:** Wegmann 2012 encuentra más efecto en VO2máx alto (**+7,7 %** frente a
  **+3,8 %**). Es una comparación **entre estudios** → *Certeza: Baja*.
- **Síntesis:** en calor, **menos calentamiento + algo de frío encima** tiene evidencia moderada en carreras
  de ~5 km; en pruebas largas la dirección la da el consenso del COI, sin ensayo.

---

## 6. Nivel y ritmo objetivo: evidencia frente a práctica

| Afirmación | Qué hay | Certeza |
|---|---|---|
| Un novato debe calentar menos o más | **Nada directo.** Ningún ensayo compara niveles en precarrera. En entrenamiento, Wilson, Nunes & Blazevich 2025 no encuentran efecto del nivel (heredado). Fradkin et al. (2010, 32 estudios) no estratifica por nivel. | **Ninguna** |
| Lo que cambia con el nivel es **el ritmo objetivo relativo a su capacidad** | INFERENCIA: quien sale a «terminar» corre muy por debajo de su umbral; el *priming* (útil en esfuerzos cerca del VO2máx) no tiene a qué contribuir. | Inferencia |
| El neopreno beneficia distinto según el nivel de nado | Quagliarotti 2021 (narrativa): sí, según la habilidad nadando y el modelo. | Baja |
| El preenfriamiento rinde más en los más entrenados | Wegmann 2012, entre estudios. | Baja |
| Los avanzados calientan mucho (90 min en olímpico) | Quagliarotti 2024, encuesta. | Práctica, **no** eficacia |
| Los más rápidos necesitan esfuerzos a ritmo antes de 5-10K | Alves 2023 y González-Mohíno 2018 son en **entrenados**; nada en novatos. | Baja (solo entrenados) |

**Conclusión honesta:** el nivel entra en la regla **por el objetivo** (rendimiento frente a terminar) y
**por la distancia**, no porque haya ensayos que lo prueben. Es consenso/propuesta.

---

## 7. Tabla de reglas propuesta para el motor

**Convenciones.** «Ritmo C» = ritmo objetivo de carrera de ESA prueba. «Esfuerzos» = rectas o
aceleraciones con recuperación completa (andando o trotando). «Fin» = minutos entre el final del último
esfuerzo y la salida. Todos los números son **PROPUESTA, a calibrar** por el entrenador salvo que la
columna de evidencia diga otra cosa. Objetivo **R** = rendimiento (marca/puesto); **T** = terminar.

### 7.1 Carrera a pie

| Código | Prueba · objetivo | Recomendación | Fin | Evidencia | Grado |
|---|---|---|---|---|---|
| **CA1** | 5K · R | 10-15 min de trote suave (Z1-Z2) + movilidad dinámica + **3-5 esfuerzos de 20-40 s (≈100-250 m)** a ritmo C o **algo más rápido** (≈ ritmo de 3 km). Total 20-30 min. | **10-20 min** | Alves 2023; González-Mohíno 2018; ventana 8-20 min (heredada) | Baja |
| **CA2** | 10K · R | 10-15 min suaves + movilidad + **2-4 esfuerzos de 20-30 s** a ritmo C. Total 15-25 min. | 10-15 min | Extrapolación de CA1; ≥20 min sin efecto (heredado) | Baja / Consenso |
| **CA3** | Media · R | 5-10 min de trote muy suave + movilidad + **2-3 aceleraciones de 10-20 s** a ritmo C. Total ≤15 min. | ≤15 min | Ausente; ≥20 min sin efecto; COI 2023 «prolongadas» | Ninguna (propuesta) |
| **CA4** | Maratón · R o T | Movilidad + **5-10 min caminando o trotando muy suave**; aceleraciones opcionales (1-2 × 10-15 s a ritmo C). Los primeros 2-3 km, en el extremo prudente del ritmo C, hacen de calentamiento. | ≤15 min | Ausente | Ninguna (propuesta) |
| **CA5** | Cualquier distancia · T (novato) | Movilidad + **5-10 min caminando o trotando suave**; **sin esfuerzos**; salir conservador. | ≤15 min | Ninguna directa; inferencia por ritmo relativo (§6) | Ninguna (propuesta) |

### 7.2 Triatlón

| Código | Prueba · situación | Recomendación | Fin | Evidencia | Grado |
|---|---|---|---|---|---|
| **CT1** | Sprint / olímpico · R · agua permitida | **5-10 min de nado suave** + **3-4 × 15-30 s rápidos** (ensayar la salida y el ritmo de los primeros 200 m). Opcional: 5-10 min de trote antes del agua. **No** encadenar bici + carrera + nado de 60-90 min. | Lo más cerca posible de la salida; si sale del agua >10 min antes → CT2 | Binnie 2012 (sin efecto, n=7); Quagliarotti 2024 (práctica, demasiado largo); Cuenca-Fernández 2022 | Baja / Consenso |
| **CT2** | Cualquier distancia · **sin agua** (o salida del agua >10 min antes) | **5 min en seco**: balanceos y círculos de brazos, gomas de tirón si las tiene, 1-2 min de trote o *skipping*; abrigo encima hasta el último momento. | **≤10 min** | McGowan 2016 y 2017 (nado sprint, −0,7 a −1,05 %); McGowan 2016 braza (nulo) | Baja (extrapolada) |
| **CT3** | Cualquier distancia · **agua fría** (neopreno obligatorio, ≤15,9 °C) | Si dejan, **entrar 2-5 min** al agua antes de la salida y nadar suave, para pasar fuera de la salida el **primer minuto** de choque por frío. **No** hacer un calentamiento largo en el agua para luego esperar mojado. Capas secas hasta la salida. Habituarse al agua fría **en las semanas previas** (~4 baños), no el día de carrera. | 0-10 min | Barwood 2018 (primer minuto); Barwood 2024 (~4 inmersiones); Saycell 2018; Melau 2019 | Consenso / Inferencia |
| **CT4** | 70.3 / Ironman · R o T | **5-10 min de nado suave** si se permite (o CT2 en seco); **sin** esfuerzos rápidos, salvo avanzados que se juegan la posición en una salida en masa (entonces 2-3 × 15 s). Nada de carrera ni bici antes. | ≤10-15 min | Ausente; Laursen 2006 (intensidad 83 % FCmáx); ≥20 min sin efecto | Ninguna (propuesta) |
| **CT5** | Cualquier distancia · **salida por oleadas / *rolling start*** con espera larga | El calentamiento se hace **al final de la cola**; si la espera tras el agua pasa de 10-15 min, **CT2** justo antes de entrar al arco. | ≤10 min | Spitz 2014; McGowan 2016; Aggett 2026 (consenso) | Baja / Consenso |
| **CT6** | Cualquier distancia · neopreno permitido | **Ponerse el neopreno con tiempo** y, si se puede, unos minutos en el agua para ajustarlo; en calor, **no** llevarlo cerrado al sol mientras espera (cerrar en el último momento). | — | Práctica; inferencia térmica (§5) | Ninguna (práctica) |

### 7.3 Condiciones (modifican las filas anteriores; se aplican **encima**)

| Código | Condición | Modificación | Evidencia | Grado |
|---|---|---|---|---|
| **CX1** | **Calor** (umbral: la banda alta de calor/WBGT que ya usa la app; **a calibrar**) | **Reducir la duración ~a la mitad** (a calibrar) y quitar los bloques continuos de Z2; **mantener** 2-3 esfuerzos cortos (los efectos no térmicos). Calentar **a la sombra**. En pruebas largas (CA3, CA4, CT4), solo movilidad y trote muy corto. | COI 2023 (dirección, sin minutos); Uckert & Joch 2007; Racinais 2015 | Consenso (dirección) / Ninguna (la cifra) |
| **CX2** | **Calor** · preenfriamiento disponible | Durante el calentamiento: **chaleco de hielo** o **bolsas frías en muslos**; ropa fría/toallas; bebida fría o granizado si el atleta lo tolera (efecto incierto). Si se enfrían las **piernas**, añadir **2-3 aceleraciones** cortas al final para recuperar la contracción. | Bongers 2015; Wegmann 2012; Tyler 2015; Arngrímsson 2004; Randall 2015; Hunter 2006; Choo 2018 (granizado incierto); Racinais 2015 | **Moderada** (≤5 km) · Consenso (más largo) |
| **CX3** | **Frío + espera larga** en cajón (>15 min, aire frío) | Capas desechables o bolsa encima hasta el disparo; **reactivar 2-5 min** (*skipping*, trote en el sitio, 2-3 aceleraciones si hay sitio) en los **5-10 min** previos. Retrasar el final del calentamiento para que la espera sea la menor posible. | Spitz 2014 (−4,0 % con 30 min a 5 °C); McGowan 2016/2017; Aggett 2026; ventana heredada | Baja |
| **CX4** | **Espera larga templada** (>15 min) | Igual que CX3 sin las capas: reactivar 2-5 min en los 5-10 min previos. | Ventana 8-20 min y reactivar >15 min (heredado); González-Devesa 2021 (otro deporte) | Baja / Consenso |

**Orden de aplicación propuesto:** fila de la prueba (CA/CT) → condición térmica (CX1/CX2 o CX3) →
espera (CX3/CX4). Si chocan CX1 (acortar) y CX3/CX4 (reactivar), la reactivación de 2-5 min **sí** se
mantiene: es corta y no carga calor de forma relevante (INFERENCIA).

**Lo que el motor NO debe hacer:** decir que el calentamiento «previene lesiones» o «protege el corazón»;
prescribir estiramientos estáticos como parte obligatoria; dar consejo médico.

---

## 8. Frases listas para el informe (tono de la app, tuteando; solo con números verificados)

- «En un 5K, unas pocas rectas cortas a ritmo de carrera o algo más rápidas ayudan un poco (en un
  estudio con corredores entrenados, unos 6 s en 5 km; Alves et al., 2023). Termínalas entre 10 y 20
  minutos antes de la salida.»
- «En una maratón no hace falta calentar mucho: no hay estudios que muestren beneficio y en carreras
  largas los primeros kilómetros a ritmo prudente ya hacen de calentamiento.»
- «Si vas a esperar mucho en el cajón con frío, quédate con ropa de abrigo hasta el disparo: en un
  estudio, esperar 30 minutos a 5 °C tras calentar empeoró una carrera de 2,4 km un 4 % (Spitz et al.,
  2014).»
- «Con calor, calienta menos y a la sombra; si tienes chaleco de hielo o bolsas frías para los muslos,
  úsalos mientras calientas (Consenso del COI, Racinais et al., 2023; Randall et al., 2015).»
- «Si el agua está fría, entra unos minutos antes de la salida si te dejan: el primer minuto en el agua
  fría es el que más sobresalta la respiración (Barwood et al., 2018).»

---

## 9. Consenso frente a controversia

**De acuerdo:** (1) un calentamiento corto con algo de intensidad ayuda poco pero ayuda en pruebas cortas;
(2) pasarse de duración o intensidad no ayuda y en calor perjudica; (3) la temperatura ganada se pierde
en la espera, más con frío, y la ropa y una activación breve la salvan en parte; (4) en calor, preenfriar
mejora el rendimiento en el laboratorio de forma consistente.

**En discusión:** (1) cuánto del preenfriamiento sobrevive al exterior con viento (Racinais 2015 cree que
el laboratorio sobrestima); (2) bebida fría/granizado: Wegmann 2012 a favor, Choo 2018 sin efecto claro;
(3) chaleco frente a frío en muslos (Randall 2015 favorece los muslos, n=8); (4) si calentar sirve de algo
antes de un triatlón (Binnie 2012 dice que no, n=7; la práctica de élite hace 90 min).

## 10. Huecos y cautelas

- **Nada medido** en media, maratón, 70.3 ni Ironman. Las filas CA3, CA4 y CT4 son propuestas puras.
- El nado de triatlón no tiene ensayos de calentamiento con **salida en masa**, aguas abiertas ni
  distancias >100 m (Cuenca-Fernández 2022 lo confirma para natación).
- Casi todo es **hombres jóvenes entrenados**; las mujeres apenas aparecen (lo señala Cuenca-Fernández
  2022) y los novatos no aparecen nunca.
- Los estudios de natación con chaqueta calefactada son de **sprint de 100 m**: transferirlos a 1,5-3,8 km
  es extrapolación.
- Los umbrales de calor (CX1) y de reglamento (neopreno) son **parámetros**: los primeros salen de las
  bandas ya documentadas en `hidratacion-y-calor-evidencia.md`; los segundos, del reglamento de World
  Triathlon del año (verificar la edición).

**Búsquedas que subirían la confianza:** (1) texto completo de Quagliarotti 2024 (qué hacen exactamente en
el agua y cuándo); (2) SPORTDiscus para tesis o informes de federaciones sobre calentamiento en maratón;
(3) estudios de *rolling start* y temperatura en triatlón de grupo de edad; (4) ensayos de preenfriamiento
en media maratón en campo; (5) texto completo de Aggett 2026 por las cifras de pérdida de temperatura
muscular por minuto de espera.

---

## 11. Referencias (vía PubMed; DOI verificado en cada una)

1. Aggett J, Pickering C, Cochrane Wilkie J, et al. (2026). Optimising pre-race physical preparation for sprint events at major championships under new rule changes and competition formats. *Sports Med* (online 13-oct-2026). PMID 42867623. https://doi.org/10.1007/s40279-026-02556-8
2. Al-Horani RA, Wingo JE, Ng J, et al. (2018). Precooling and warm-up effects on time trial cycling during heat stress. *Aerosp Med Hum Perform* 89(2):87-93. PMID 29463352. https://doi.org/10.3357/AMHP.4938.2018
3. Alves MDDJ, Knechtle B, Silva DDS, et al. (2023). Effects of high-intensity warm-up on 5000-meter performance time in trained long-distance runners. *J Sports Sci Med* 22(2):254-262. PMID 37293424. https://doi.org/10.52082/jssm.2023.254
4. Arngrímsson SA, Petitt DS, Stueck MG, et al. (2004). Cooling vest worn during active warm-up improves 5-km run performance in the heat. *J Appl Physiol* 96(5):1867-1874. PMID 14698992. https://doi.org/10.1152/japplphysiol.00979.2003
5. Barwood MJ, Corbett J, Massey H, et al. (2018). Acute anxiety predicts components of the cold shock response on cold water immersion. *Front Psychol* 9:510. PMID 29695988. https://doi.org/10.3389/fpsyg.2018.00510
6. Barwood MJ, Eglin C, Hills SP, et al. (2024). Habituation of the cold shock response: a systematic review and meta-analysis. *J Therm Biol* 119:103775. PMID 38211547. https://doi.org/10.1016/j.jtherbio.2023.103775
7. Binnie MJ, Landers G, Peeling P (2012). Effect of different warm-up procedures on subsequent swim and overall sprint distance triathlon performance. *J Strength Cond Res* 26(9):2438-2446. PMID 22067241. https://doi.org/10.1519/JSC.0b013e31823f29c6
8. Bongers CC, Thijssen DH, Veltmeijer MT, et al. (2015). Precooling and percooling (cooling during exercise) both improve performance in the heat: a meta-analytical review. *Br J Sports Med* 49(6):377-384. PMID 24747298. https://doi.org/10.1136/bjsports-2013-092928
9. Choo HC, Nosaka K, Peiffer JJ, et al. (2018). Ergogenic effects of precooling with cold water immersion and ice ingestion: a meta-analysis. *Eur J Sport Sci* 18(2):170-181. PMID 29173092. https://doi.org/10.1080/17461391.2017.1405077
10. Cuenca-Fernández F, Boullosa D, López-Belmonte Ó, et al. (2022). Swimming warm-up and beyond: dryland protocols and their related mechanisms — a scoping review. *Sports Med Open* 8(1):120. PMID 36153425. https://doi.org/10.1186/s40798-022-00514-y
11. Fradkin AJ, Zazryn TR, Smoliga JM (2010). Effects of warming-up on physical performance: a systematic review with meta-analysis. *J Strength Cond Res* 24(1):140-148. PMID 19996770. https://doi.org/10.1519/JSC.0b013e3181c643a0
12. González-Devesa D, Vaquera A, Suárez-Iglesias D, et al. (2021). The efficacy of re-warm-up practices during half-time: a systematic review. *Medicina (Kaunas)* 57(9):976. PMID 34577899. https://doi.org/10.3390/medicina57090976
13. González-Mohíno F, Martín R, Santos-García DJ, et al. (2018). Effects of high-intensity warm-ups on running performance. *Int J Sports Med* 39(6):426-432. PMID 29564844. https://doi.org/10.1055/s-0044-102132
14. Harris KM, Creswell LL, Haas TS, et al. (2017). Death and cardiac arrest in U.S. triathlon participants, 1985 to 2016: a case series. *Ann Intern Med* 167(8):529-535. PMID 28975231. https://doi.org/10.7326/M17-0847
15. Hunter I, Hopkins JT, Casa DJ (2006). Warming up with an ice vest: core body temperature before and after cross-country racing. *J Athl Train* 41(4):371-374. PMID 17273460. (Sin DOI en PubMed.)
16. Laursen PB, Suriano R, Quod MJ, et al. (2006). Core temperature and hydration status during an Ironman triathlon. *Br J Sports Med* 40(4):320-325. PMID 16556786. https://doi.org/10.1136/bjsm.2005.022426
17. McGowan CJ, Pyne DB, Thompson KG, Rattray B (2015). Warm-up strategies for sport and exercise: mechanisms and applications. *Sports Med* 45(11):1523-1546. PMID 26400696. https://doi.org/10.1007/s40279-015-0376-x
18. McGowan CJ, Thompson KG, Pyne DB, et al. (2016). Heated jackets and dryland-based activation exercises used as additional warm-ups during transition enhance sprint swimming performance. *J Sci Med Sport* 19(4):354-358. PMID 25987491. https://doi.org/10.1016/j.jsams.2015.04.012
19. McGowan CJ, Pyne DB, Thompson KG, Rattray B (2016). Evaluating warm-up strategies for elite sprint breaststroke swimming performance. *Int J Sports Physiol Perform* 11(7):975-978. PMID 26816389. https://doi.org/10.1123/ijspp.2015-0581
20. McGowan CJ, Pyne DB, Thompson KG, et al. (2017). Elite sprint swimming performance is enhanced by completion of additional warm-up activities. *J Sports Sci* 35(15):1493-1499. PMID 27631544. https://doi.org/10.1080/02640414.2016.1223329
21. Melau J, Mathiassen M, Stensrud T, et al. (2019). Core temperature in triathletes during swimming with wetsuit in 10 °C cold water. *Sports (Basel)* 7(6):130. PMID 31142055. https://doi.org/10.3390/sports7060130
22. Quagliarotti C, Cortesi M, Gatta G, et al. (2021). Wetsuit use during open water swimming. Does it "suit" everybody? A narrative review. *Int J Sports Physiol Perform* 16(9):1217-1224. PMID 34311439. https://doi.org/10.1123/ijspp.2020-0808
23. Quagliarotti C, Cortesi M, Coloretti V, et al. (2023). The effects of a wetsuit on biomechanical, physiological, and perceptual variables in experienced triathletes. *Int J Sports Physiol Perform* 18(2):171-179. PMID 36626910. https://doi.org/10.1123/ijspp.2022-0029
24. Quagliarotti C, Villanova S, Marciano A, et al. (2024). Warm-up in triathlon: do triathletes follow the scientific guidelines? *Int J Sports Physiol Perform* 19(12):1473-1479. PMID 39379017. https://doi.org/10.1123/ijspp.2024-0181
25. Racinais S, Alonso JM, Coutts AJ, et al. (2015). Consensus recommendations on training and competing in the heat. *Br J Sports Med* 49(18):1164-1173. PMID 26069301. https://doi.org/10.1136/bjsports-2015-094915
26. Racinais S, Hosokawa Y, Akama T, et al. (2023). IOC consensus statement on recommendations and regulations for sport events in the heat. *Br J Sports Med* 57(1):8-25. PMID 36150754. https://doi.org/10.1136/bjsports-2022-105942
27. Randall CA, Ross EZ, Maxwell NS (2015). Effect of practical precooling on neuromuscular function and 5-km time-trial performance in hot, humid conditions among well-trained male runners. *J Strength Cond Res* 29(7):1925-1936. PMID 26102259. https://doi.org/10.1519/JSC.0000000000000840
28. Saycell J, Lomax M, Massey H, Tipton M (2018). Scientific rationale for changing lower water temperature limits for triathlon racing to 12 °C with wetsuits and 16 °C without wetsuits. *Br J Sports Med* 52(11):702-708. PMID 29720479. https://doi.org/10.1136/bjsports-2017-098914
29. Spitz MG, Kenefick RW, Mitchell JB (2014). The effects of elapsed time after warm-up on subsequent exercise performance in a cold environment. *J Strength Cond Res* 28(5):1351-1357. PMID 24149749. https://doi.org/10.1519/JSC.0000000000000291
30. Tomikawa M, Shimoyama Y, Nomura T (2008). Factors related to the advantageous effects of wearing a wetsuit during swimming at different submaximal velocity in triathletes. *J Sci Med Sport* 11(4):417-423. PMID 17387042. https://doi.org/10.1016/j.jsams.2007.02.005
31. Tyler CJ, Sunderland C, Cheung SS (2015). The effect of cooling prior to and during exercise on exercise performance and capacity in the heat: a meta-analysis. *Br J Sports Med* 49(1):7-13. PMID 23945034. https://doi.org/10.1136/bjsports-2012-091739
32. Uckert S, Joch W (2007). Effects of warm-up and precooling on endurance performance in the heat. *Br J Sports Med* 41(6):380-384. PMID 17224434. https://doi.org/10.1136/bjsm.2006.032292
33. Wegmann M, Faude O, Poppendieck W, et al. (2012). Pre-cooling and sports performance: a meta-analytical review. *Sports Med* 42(7):545-564. PMID 22642829. https://doi.org/10.2165/11630550-000000000-00000
34. World Triathlon. *Frequently Asked Questions* (tabla de neopreno para grupos de edad). https://triathlon.org/faqs (consultado 29-nov-2026; la página no indica la edición del reglamento).

Heredadas de la revisión de entrenamiento y **no re-verificadas aquí**: Barranco-Gil 2020, Zourdos 2017,
Tramontin 2022, Tomaras & MacIntosh 2011, Burnley 2005, Ingham 2013, Neiva 2017, McKenzie 2022,
Wilson, Nunes & Blazevich 2025, Boullosa et al. 2026 (ver
`docs/diseno/literatura-calentamiento-variantes.md`).
