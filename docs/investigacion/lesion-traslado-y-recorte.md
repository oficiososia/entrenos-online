# Lesión: trasladar una sesión de bici a carrera (y al revés) y recortar series a un tope de tiempo — brief de evidencia

**Fecha:** 2026-11-02 · **Para:** las reglas de adaptación de sesiones por lesión
(`lib/athletes/lesiones/`: `adaptar.ts`, `carga-por-etapa.ts`, `tipo-de-sesion.ts`;
`lib/workouts/trasladar-sesion.ts`).

**Dos preguntas:**

- **P1 — Equivalencia entre disciplinas.** Si el atleta no puede montar (p. ej. fractura de
  clavícula sin rodillo), la app pasa la bici a carrera; si no puede correr, la carrera a bici.
  Hoy: rodajes suaves de bici → carrera a **×0,5 del tiempo**; sesiones de SERIES/SPRINT → **1:1
  por tiempo manteniendo la zona** (p. ej. «2x(6x10" ALL OUT)» de 86′ en bici → 86′ corriendo;
  «20'Z1 3x10'Z3/3'Z1 10'Z1» de 59′ → 59′ corriendo). ¿Es defendible?
- **P2 — Recortar una sesión de series a un tope de tiempo** (la etapa de la lesión limita la
  duración, p. ej. 30′). ¿Opción A, mantener duración e intensidad del trozo y quitar
  repeticiones (3x1'Z5 → 2x1'Z5), u opción B, mantener las repeticiones y acortar el trozo
  (3x1'Z5 → 3x40"Z5)?

> **Relación con otros documentos de la casa (no se repiten, se citan):**
> - [`../metodologias/cejuela.md`](../metodologias/cejuela.md) §ECO ya recoge la fórmula y el
>   factor de disciplina (natación 0,75, ciclismo 0,50, carrera 1). Aquí se verificó **en la
>   fuente primaria** (Cejuela & Esteve-Lanao 2011, tablas 2 y 3) y se añade su matiz.
> - [`descarga-volumen-evidencia.md`](descarga-volumen-evidencia.md) y
>   [`../metodologias/monitorizacion-carga-dia-a-dia.md`](../metodologias/monitorizacion-carga-dia-a-dia.md):
>   la regla del 10 % semanal tiene respaldo débil (Nielsen 2014). Aquí se añade el estudio que
>   la desplaza **de la semana a la sesión** (Frandsen 2025).

Estado: investigación cerrada 2026-11-02. **No modifica código.** Las reglas de §5 son propuestas
**a validar por el entrenador**; los factores son parámetros de doctrina, no constantes.

---

## 0. Cómo leer este documento

| Grado | Significa |
|---|---|
| **MODERADA** | Ensayo controlado de n razonable, cohorte grande, o convergencia de varios protocolos. |
| **BAJA** | Observacional, n pequeño, agudo (sin adaptación medida), revisión narrativa, o dato de segunda mano. |
| **MUY BAJA** | Revisión de alcance con nivel IV, un solo ensayo minúsculo, o extrapolación desde otra población. |
| **OPINIÓN DE EXPERTO** | Propuesta de un autor sin ensayo detrás. |
| **INFERENCIA** | Razonamiento mío a partir de lo anterior. Lo marco siempre. |

**Lo que NO existe (dicho claro):** no he encontrado **ningún estudio que valide una equivalencia
de carga bici↔carrera para sesiones de series o sprint**, ni ningún estudio que compare
directamente «quitar repeticiones» frente a «acortar el trozo» para cumplir un tope de tiempo.
Tampoco una validación revisada por pares de la equivalencia entre TSS de bici y rTSS de carrera.
Todo lo que sigue se construye con piezas indirectas, y así se marca.

---

## 1. P1 — Qué dice la literatura sobre equiparar bici y carrera

### 1.1 La moneda de la casa (ECO) ya dice 1 min de carrera = 2 min de bici, **también en series**

- **Afirmación:** en la escala ECO, la carga se expresa en relación con la carrera (= 1). La
  carga de natación se multiplica por **0,75** y la de bici por **0,5**. El factor es por
  disciplina y se aplica **después** del valor de zona: no distingue entre rodaje y series.
  Los autores añaden que, para quien entrena siempre solo (sin ir a rueda), el factor de bici
  subiría a **0,58-0,60**. En rodillo, el 80 % del tiempo de exterior bastaría.
- **Evidencia:** es una **propuesta de los autores**. Sale de una comparación analógica con 4
  criterios puntuados de 1 a 4: dificultad técnica, **dolor muscular tardío** (bici 1/4,
  carrera 4/4), densidad típica y coste energético. No es un ensayo. Se ha usado después en
  estudios descriptivos (Esteve-Lanao et al. 2017, Ironman frente a maratón), sin validarlo.
- **Certeza:** **OPINIÓN DE EXPERTO** (baja). Es, eso sí, la doctrina que el entrenador prioriza.
- **Cita:** Cejuela-Anta R, Esteve-Lanao J (2011). Training load quantification in triathlon.
  *J Hum Sport Exerc* 6(2):218-232. https://www.redalyc.org/pdf/3010/301023466003.pdf
  (tablas 2 y 3, págs. 226-227, leídas en el PDF).

**Consecuencia para la app (INFERENCIA, pero aritmética):** la regla actual **se contradice a sí
misma**. ×0,5 en rodajes es exactamente la equivalencia ECO. Pero 1:1 en series **duplica las
ECO**: 59′ de bici a Z3 (factor 0,5) pasan a 59′ de carrera a Z3 (factor 1), es decir, el doble
de carga en la moneda del propio entrenador. Y eso justo en la sesión de más impacto y en un
atleta lesionado.

### 1.2 Bici y carrera no son fisiológicamente intercambiables

- **Afirmación:** la frecuencia cardíaca difiere entre bici y carrera a intensidad máxima y
  submáxima. La eficiencia delta es mayor en carrera. En triatletas, el VO2max suele ser similar
  en cicloergómetro y en cinta. **La fatiga central y la pérdida de fuerza máxima tras ejercicio
  prolongado son mayores en carrera.** Hay más transferencia de la carrera a la bici que al revés.
- **Evidencia:** revisión narrativa de la literatura en triatletas, corredores y ciclistas.
- **Certeza:** **MODERADA** para las diferencias fisiológicas (convergen muchos estudios) y
  **BAJA** para la asimetría de transferencia.
- **Cita:** Millet GP, Vleck VE, Bentley DJ (2009). Physiological differences between cycling and
  running: lessons from triathletes. *Sports Med* 39(3):179-206.
  https://doi.org/10.2165/00007256-200939030-00002

**Consecuencia:** la «zona» de un deporte no vale en el otro. Hay que traducirla con los umbrales
**propios de carrera** del atleta (pulso o ritmo de carrera), nunca con el pulso de bici.

- **Afirmación:** la cinética del VO2 en escalones de reposo a ejercicio fue similar entre carrera
  y bici, **salvo el componente lento**, que fue mayor en bici a 50 % y 75 % Δ (334 ± 183 y
  430 ± 159 ml/min en bici frente a 205 ± 84 y 302 ± 154 ml/min en carrera). Los autores lo
  atribuyen a mayor tensión intramuscular en bici y a un **mayor componente excéntrico en
  carrera**.
- **Evidencia:** experimental de laboratorio, **n = 7**.
- **Certeza:** **BAJA**.
- **Cita:** Carter H, Jones AM, Barstow TJ, Burnley M, Williams CA, Doust JH (2000). Oxygen uptake
  kinetics in treadmill running and cycle ergometry: a comparison. *J Appl Physiol*
  89(3):899-907. https://doi.org/10.1152/jappl.2000.89.3.899

**Consecuencia (INFERENCIA):** la duración de los trozos de series se puede **conservar** al cambiar
de disciplina, porque el VO2 tarda lo mismo en subir. Lo que hay que ajustar es el **total**.

### 1.3 Sustituir carrera por bici mantiene la forma aeróbica a corto plazo, sin ser equivalente

- **Afirmación:** en un metaanálisis de **7 ECA** (1974-2003, **n ≈ 143**, 4-10 semanas), no
  hubo diferencias significativas entre entrenar solo carrera y solo bici:
  - VO2max en cinta: g = −0,32 (IC 95 % −0,76 a 0,13).
  - VO2max en cicloergómetro: g = −0,34 (IC −0,79 a 0,11).
  - Rendimiento en pista: g = 0,02 (IC −0,62 a 0,66).

  Los autores **no** concluyen que sean intercambiables. Avisan de que la base es pequeña y
  antigua, y de que varios estudios tienen alto riesgo de sesgo. En dos ensayos hubo bajas por
  lesión musculoesquelética.
- **Evidencia:** revisión sistemática y metaanálisis (RoB 2).
- **Certeza:** **BAJA** (imprecisión, estudios antiguos, riesgo de sesgo).
- **Cita:** Menges T, Dindorf C, Dully J, Fröhlich M (2026). Cross-training between running and
  cycling: effects on VO2max and running performance — a systematic review and meta-analysis.
  *Front Sports Act Living* 8. https://doi.org/10.3389/fspor.2026.1843803

- **Afirmación:** en corredoras universitarias (**n = 11**, 5 semanas, 75-80 % FCmáx), sustituir
  el 50 % del volumen de carrera por bici hizo perder 3,4 % (22 s) en 3.000 m, frente a 1,4 %
  (9 s) en el grupo que solo corría. Según el metaanálisis anterior, el tiempo de bici se fijó a
  **2:1** respecto al de carrera sustituido. Los autores concluyen que la bici «mantuvo
  adecuadamente» el rendimiento aeróbico.
- **Evidencia:** ECA, n minúsculo, alto riesgo de sesgo por datos perdidos (según Menges 2026).
- **Certeza:** **MUY BAJA**.
- **Cita:** White LJ, Dressendorfer RH, Muller SM, Ferguson MA (2003). Effectiveness of cycle
  cross-training between competitive seasons in female distance runners. *J Strength Cond Res*
  17(2):319-323. (DOI no recuperado; registro: https://sponet.de/sponet/Record/4008330?lng=en)
- **Nota de procedencia:** el resumen dice que la bici era el «50 % del volumen». La proporción
  2:1 en tiempo viene de la tabla de Menges 2026. No he leído el texto completo.

- **Afirmación:** el entrenamiento cruzado transfiere algo de VO2max entre disciplinas. La carrera
  es la que más transfiere y la natación la que menos. **Nunca supera al entrenamiento específico.**
  Es útil como suplemento durante la rehabilitación de una lesión.
- **Certeza:** **BAJA** (revisión narrativa antigua; solo leí el resumen).
- **Cita:** Tanaka H (1994). Effects of cross-training: transfer of training effects on VO2max
  between cycling, running and swimming. *Sports Med* 18(5):330-339.
  https://doi.org/10.2165/00007256-199418050-00005

### 1.4 El riesgo no está en la carga fisiológica, sino en el pico de carrera de UNA sesión

- **Afirmación:** en **5.205** corredores seguidos 18 meses (588.071 sesiones, 1.311 lesiones por
  sobreuso), el riesgo de lesión por sobreuso subió cuando la distancia **de una sola sesión**
  superaba la sesión más larga de los **30 días previos**:

  | Pico de la sesión | HR (IC 95 %) |
  |---|---|
  | >10-30 % | 1,64 (1,31-2,05) |
  | >30-100 % | 1,52 (1,16-2,00) |
  | >100 % | 2,28 (1,50-3,48) |

  Ni el ratio agudo:crónico ni el cambio semana a semana se asociaron a más riesgo. No se analizó
  el ritmo ni el tipo de sesión.
- **Evidencia:** cohorte prospectiva, lesiones autodeclaradas, observacional. Los autores piden
  ensayos antes de usar el umbral del 10 % como regla preventiva.
- **Certeza:** **MODERADA** para la asociación y **BAJA** como regla causal.
- **Cita:** Frandsen JSB, Hulme A, Parner ET, et al. (2025). How much running is too much?
  Identifying high-risk running sessions in a 5200-person cohort study. *Br J Sports Med*
  59(17):e109380. https://doi.org/10.1136/bjsports-2024-109380

- **Afirmación previa y más débil:** en 874 corredores noveles, progresar el volumen semanal más de
  un 30 % se asoció a más lesiones «de distancia» (HR 1,59; IC 0,96-2,66; **no significativo**).
- **Cita:** Nielsen RØ, Parner ET, Nohr EA, et al. (2014). Excessive progression in weekly running
  distance and risk of running-related injuries. *J Orthop Sports Phys Ther* 44(10):739-747.
  https://doi.org/10.2519/jospt.2014.5164 — **Certeza: BAJA.**

**Consecuencia (INFERENCIA):** el caso peor de la regla actual es un ciclista lesionado que corre
poco y recibe 86′ de carrera porque la bici duraba 86′. Ese pico de sesión cae en la categoría
de más riesgo (>100 %) con independencia del factor de conversión. **El tope por sesión de carrera
debe mandar sobre la equivalencia.** Ojo: Frandsen mide **distancia**. Usar tiempo es un
sustituto razonable, pero no es lo medido.

### 1.5 Sprints «ALL OUT»: lo que es sano en bici no lo es corriendo

- **Afirmación:** las fuerzas de impacto en el miembro inferior **aumentan con la velocidad de
  carrera**. Para acumular volumen de series con menos riesgo se recomiendan intensidades algo más
  lentas (entre la máxima fase estable de lactato y vVO2max) y superficies blandas. La modalidad
  (bici o carrera), el patrón de carrera y el terreno tienen «implicaciones directas» en el riesgo
  de lesión, y se eligen con un análisis riesgo/beneficio. En su tabla 3, los formatos de sprint
  se estiman con riesgo traumático **de isquiotibiales** alto (estimación de los autores).
- **Certeza:** **BAJA / OPINIÓN DE EXPERTO** (revisión narrativa; la tabla de riesgo es estimada).
- **Cita:** Buchheit M, Laursen PB (2013). High-intensity interval training, solutions to the
  programming puzzle. Part II: anaerobic energy, neuromuscular load and practical applications.
  *Sports Med* 43:927-954. https://doi.org/10.1007/s40279-013-0066-5

**Consecuencia (INFERENCIA):** «2x(6x10" ALL OUT)» en bici es un estímulo neuromuscular y
anaeróbico casi sin componente excéntrico. Copiarlo como 12 esprints máximos a pie convierte una
sesión de bajo riesgo musculoesquelético en una de las de más riesgo de isquiotibiales que existen.
Peor aún en un atleta que viene de no correr. No hay ensayo que lo pruebe en este contexto, pero
todas las piezas apuntan en la misma dirección.

### 1.6 Dirección carrera → bici

- Según la ECO, **1 min de carrera = 2 min de bici** (o 1,7 min si entrena solo, factor 0,58-0,60).
  White 2003 usó **2:1** en tiempo. Las dos fuentes concuerdan; ambas son débiles.
- La transferencia de la bici a la carrera es **menor** que al revés (Millet 2009; Tanaka 1994).
  La bici mantiene el motor aeróbico a corto plazo (Menges 2026), pero **no** el acondicionamiento
  musculoesquelético para correr. La vuelta a correr hay que rampearla igual (§1.4).
- **No encontrado:** ningún estudio que diga si una sesión de series de carrera debe pasar a bici
  con el doble de tiempo **en zona alta**. Es INFERENCIA que lo prudente es doblar la parte aeróbica
  y no tanto la de calidad (ver §5.1).

---

## 2. P2 — Qué dice la literatura sobre recortar series

### 2.1 Acortar el trozo, a igual recuperación, hunde el tiempo cerca del VO2max

- **Afirmación:** en **8 triatletas** (VO2max 71,1 ± 3,9 ml/kg/min), tres sesiones intermitentes al
  100 %/50 % de vVO2max, con el mismo tiempo total a vVO2max, dieron este tiempo por encima del
  90 % del VO2max:

  | Formato | Tiempo >90 % VO2max |
  |---|---|
  | **30 s-30 s** | **149 ± 33 s** |
  | **60 s-30 s** | **531 ± 187 s** |
  | ½Tlim-½Tlim | 487 ± 176 s |

  Las diferencias de 30 s-30 s con los otros dos fueron p < 0,001. El VO2 pico y la FC pico también
  fueron menores en 30 s-30 s.
- **Evidencia:** cruzado agudo, n = 8. Mide respuesta aguda, no adaptación. Es carrera en pista y
  en triatletas, la población objetivo.
- **Certeza:** **MODERADA** para la respuesta aguda; **BAJA** para extrapolar a adaptaciones.
- **Cita:** Millet GP, Candau R, Fattori P, Bignet F, Varray A (2003). VO2 responses to different
  intermittent runs at velocity associated with VO2max. *Can J Appl Physiol* 28(3):410-423.
  https://doi.org/10.1139/h03-030

**Consecuencia:** es la prueba más directa a favor de la **opción A**. Al pasar de 60 s a 30 s de
trabajo con la misma pausa, el tiempo útil a >90 % VO2max cayó a menos de un tercio. Acortar
3x1' a 3x40" sin tocar la pausa va en esa dirección: más pausa por cada segundo de trabajo y
menos tiempo arriba.

### 2.2 Los trozos cortos solo funcionan si la pausa también es corta y activa

- **Afirmación:** para aumentar el tiempo cerca del VO2max, la revisión recomienda trabajo al
  90-105 % vVO2max y pausa entre el 50 % vVO2max y la velocidad de umbral de lactato, con
  **trabajo y pausa de 15 a 30 s**. Lo intermitente supera a lo continuo. Los propios autores
  piden más experimentación antes de dar recomendaciones firmes.
- **Certeza:** **BAJA** (revisión narrativa; solo leí el resumen).
- **Cita:** Midgley AW, McNaughton LR (2006). Time at or near VO2max during continuous and
  intermittent running: a review with special reference to considerations for the optimisation
  of training protocols to elicit the longest time at or near VO2max. *J Sports Med Phys Fitness*
  46(1):1-14. PMID 16596093.

**Consecuencia (INFERENCIA):** si alguna vez hay que acortar el trozo (opción B), solo tiene sentido
**acortando la pausa en la misma proporción**, para conservar la relación trabajo:pausa. Con la
pausa intacta, el estímulo se diluye (§2.1).

### 2.3 Lo que cuenta es el tiempo acumulado a la intensidad

- **Afirmación:** en **35** ciclistas recreativos entrenados (7 semanas, 2 sesiones de series por
  semana, cada grupo a su máxima intensidad tolerable), estas fueron las mejoras de VO2pico
  (media, IC 95 %):

  | Grupo | Mejora de VO2pico |
  |---|---|
  | **4x8'** (~90 % FCpico) | **11,4 %** (8,0-14,9) |
  | 4x16' | 5,6 % (2,1-9,1) |
  | 4x4' | 5,5 % (2,0-9,0) |
  | Solo baja intensidad | 4,2 % (0,4-8,0) |

  4x8' fue superior a todos los demás grupos (p < 0,02). Los autores concluyen que **intensidad y
  duración acumulada interactúan**: 32′ al ~90 % rindieron más que 16′ al ~95 %.
- **Certeza:** **MODERADA** (ECA, n razonable, ciclistas recreativos).
- **Cita:** Seiler S, Jøranson K, Olesen BV, Hetlelid KJ (2013). Adaptations to aerobic interval
  training: interactive effects of exercise intensity and total work duration. *Scand J Med Sci
  Sports* 23(1):74-83. https://doi.org/10.1111/j.1600-0838.2011.01351.x

**Consecuencia (INFERENCIA):** con un tope, las dos opciones quitan el mismo tiempo en Z5
(3x1' → 2x1' quita 60 s; 3x1' → 3x40" también quita 60 s). Lo que las diferencia es **la calidad
de cada segundo** (§2.1) y cuánto tiempo de pausa se ahorra. La A elimina además una pausa entera,
así que, para un mismo tope, **deja más Z5 dentro**.

### 2.4 Más arrancadas = más carga neuromuscular por minuto de calidad

- **Afirmación:** las fases de aceleración aumentan las demandas metabólicas y de fuerza muscular,
  y los formatos cortos repetidos (más arrancadas y frenadas) cargan más el sistema neuromuscular.
- **Certeza:** **BAJA** (revisión narrativa; casi todo en deportes de equipo).
- **Cita:** Buchheit & Laursen 2013, Parte II (ver §1.5).

**Consecuencia (INFERENCIA):** a igual tiempo en Z5, la opción B mete **más arrancadas por minuto de
calidad** (3 en lugar de 2). En un tejido en recuperación, eso suma en contra de B.

### 2.5 Volver a correr: primero el volumen, la velocidad lo último

- **Afirmación:** una revisión de alcance de **50 fuentes** (39 revisiones o comentarios clínicos,
  2 ECA, 3 cohortes retrospectivas…) concluye, con **nivel IV**, que la vuelta a correr tras una
  lesión ósea por estrés de tibia es individual y graduada. Suele empezar por **andar-correr**, y
  **la distancia progresa antes que la velocidad y la intensidad**. Los síntomas son el criterio
  clave. La regla del 10 % «no es generalizable».
- **Certeza:** **MUY BAJA** (nivel IV; solo lesión ósea de tibia, extrapolada a otras lesiones).
- **Cita:** George ERM, Sheerin KR, Reid D (2024). Criteria and guidelines for returning to running
  following a tibial bone stress injury: a scoping review. *Sports Med* 54(9):2247-2265.
  https://doi.org/10.1007/s40279-024-02051-y

**Consecuencia:** a la pregunta de qué se manipula primero en los programas graduados, la
respuesta (de consenso, débil) es: **duración/volumen primero, intensidad al final**. Por tanto, en
una etapa de lesión que **limita la duración**, la intensidad alta tampoco debería estar abierta
aún. Si la etapa ya permite Z5 y solo limita el tiempo, el recorte debe preservar la calidad de
cada repetición y no multiplicar las arrancadas: **opción A**.

---

## 3. Consenso y controversia

- **Hay consenso** (de fuentes débiles pero convergentes) en tres cosas:
  1. La bici pesa menos que la carrera por minuto en estrés musculoesquelético: ECO 0,5, DOMS 1/4
     frente a 4/4, más fatiga central en carrera, mayor componente excéntrico en carrera.
  2. La transferencia de la bici a la carrera es parcial.
  3. En la vuelta a correr, el volumen va antes que la velocidad.
- **Hay controversia** en dos cosas:
  1. Si la sustitución bici↔carrera es neutra para el rendimiento. Menges 2026 no ve diferencias,
     pero White 2003 ve una pérdida mayor en 3.000 m con bici; las dos son débiles.
  2. Si el riesgo se rige por la semana o por la sesión. Frandsen 2025 apunta a la sesión; Nielsen
     2014 a la semana, sin significación.
- **No hay evidencia** de que un factor distinto para series y para rodajes tenga base. Ninguna
  fuente lo propone; la ECO aplica el mismo factor a todo.

## 4. Huecos y cautelas

- La equivalencia ECO bici↔carrera es una propuesta razonada, **no un factor medido**. TSS↔rTSS
  tampoco está validado (no encontrado).
- Ningún estudio compara A y B para cumplir un tope de tiempo. §2 se apoya en respuestas agudas
  (Millet 2003, n = 8) y en un ECA de bici (Seiler 2013).
- Frandsen 2025 mide distancia y no separa series de rodajes. Medido en adultos recreativos, no en
  triatletas de élite.
- **Clavícula:** no he buscado literatura sobre correr con fractura de clavícula (dolor por el
  braceo o por el impacto). Es decisión clínica, fuera de este brief.
- Transferencia entre poblaciones: casi todo está medido en recreativos o entrenados, no en élite.

---

## 5. Reglas propuestas (parámetros configurables, a validar por el entrenador)

### 5.1 P1 — Traslado entre disciplinas

**Bici → carrera:**

1. **Un único factor para todo tipo de sesión:** `t_carrera = t_bici × 0,5`. Es el factor ECO del
   entrenador; con atleta que entrena solo, el parámetro admite hasta 0,6. **Se elimina el 1:1 de
   las series**, que duplica las ECO.
2. **Tope de seguridad que manda sobre el factor:**
   `t_carrera ≤ 1,10 × la sesión de carrera más larga de los últimos 30 días`.
   Si no hay carrera reciente, sirve el tope de la etapa de lesión o el de vuelta a correr.
   [Frandsen 2025, MODERADA como asociación]
3. **Zonas traducidas con los umbrales de carrera**, no con el pulso de bici. [Millet 2009]
4. **Series aeróbicas (Z3-Z5):** se conserva la duración del trozo y la zona, se escala la parte
   suave al factor y se **quitan repeticiones enteras** hasta encajar en el total (la misma lógica
   que en P2). Ejemplo: «20'Z1 3x10'Z3/3'Z1 10'Z1» (59′) → ~30′ de carrera:
   «10'Z1 2x7'Z3/2'Z1 4'Z1». [INFERENCIA]
5. **Sprints máximos de bici (ALL OUT, ≤30"):** no se copian como esprints a pie. Se convierten en
   **progresivos o cuestas cortas submáximas** (~10-15", sin llegar al máximo, recuperación
   completa) o se eliminan, según la etapa de la lesión. El cuerpo de la sesión pasa a carrera
   suave al factor 0,5 y con el tope. Ejemplo: «2x(6x10" ALL OUT)» (86′) → ≤43′ y ≤ tope:
   carrera Z1-Z2 con 6-8 progresivos de 10-15". [§1.5, BAJA/INFERENCIA]

**Carrera → bici:**

6. **Parte suave:** `t_bici = t_carrera × 2` (1,7 si entrena solo), con el límite práctico de
   duración que decida el entrenador. [ECO; White 2003]
7. **Parte de calidad:** se conservan el trozo y la zona (umbrales de bici), con ×1 a ×1,5 de
   tiempo en zona, **no ×2**. [INFERENCIA: no hay dato. La bici no limita por impacto, pero doblar
   la calidad no tiene respaldo.]

### 5.2 P2 — Recorte a un tope de tiempo

Orden de recorte:

1. Primero, la parte suave (calentamiento y vuelta a la calma) hasta su suelo.
2. Después, **repeticiones enteras con su pausa** (opción A).
3. Solo si queda una repetición y aún no cabe, se acorta el trozo **y la pausa en la misma
   proporción**, manteniendo trabajo:pausa. En Z5 no se baja de ~1' por trozo salvo que el
   formato original ya fuera corto (≤30" con pausa corta).

[Millet 2003 MODERADA aguda; Seiler 2013 MODERADA; Midgley 2006 BAJA]

**Puerta de etapa:** si la etapa de la lesión aún restringe la duración porque está en la fase
temprana de vuelta a correr (andar-correr), **Z4-Z5 se convierten en Z1-Z2**, porque la intensidad
se reintroduce la última. [George 2024, MUY BAJA, pero es el único consenso disponible]

---

## 6. Búsquedas que subirían la confianza

- Texto completo de Buchheit & Laursen 2013 **Parte I**, para el tiempo hasta el VO2max dentro de
  un trozo y su dependencia de la duración: https://doi.org/10.1007/s40279-013-0029-x
- Texto completo de White 2003, para confirmar la proporción 2:1 y el diseño.
- Validaciones de sRPE o TRIMP entre modalidades en triatletas (p. ej. trabajos de Mujika o
  Wallace sobre cuantificación de carga): no recuperadas aquí.
- Literatura de vuelta a correr tras lesión de isquiotibiales o de Aquiles (progresión de
  velocidad) y de carrera en agua profunda como puente.

## Referencias

1. Buchheit M, Laursen PB (2013). High-intensity interval training, solutions to the programming puzzle. Part II. *Sports Med* 43:927-954. https://doi.org/10.1007/s40279-013-0066-5
2. Carter H, Jones AM, Barstow TJ, Burnley M, Williams CA, Doust JH (2000). Oxygen uptake kinetics in treadmill running and cycle ergometry: a comparison. *J Appl Physiol* 89(3):899-907. https://doi.org/10.1152/jappl.2000.89.3.899
3. Cejuela-Anta R, Esteve-Lanao J (2011). Training load quantification in triathlon. *J Hum Sport Exerc* 6(2):218-232. https://www.redalyc.org/pdf/3010/301023466003.pdf
4. Frandsen JSB, Hulme A, Parner ET, et al. (2025). How much running is too much? *Br J Sports Med* 59(17):e109380. https://doi.org/10.1136/bjsports-2024-109380
5. George ERM, Sheerin KR, Reid D (2024). Criteria and guidelines for returning to running following a tibial bone stress injury: a scoping review. *Sports Med* 54(9):2247-2265. https://doi.org/10.1007/s40279-024-02051-y
6. Menges T, Dindorf C, Dully J, Fröhlich M (2026). Cross-training between running and cycling: a systematic review and meta-analysis. *Front Sports Act Living* 8. https://doi.org/10.3389/fspor.2026.1843803
7. Midgley AW, McNaughton LR (2006). Time at or near VO2max during continuous and intermittent running. *J Sports Med Phys Fitness* 46(1):1-14. PMID 16596093.
8. Millet GP, Candau R, Fattori P, Bignet F, Varray A (2003). VO2 responses to different intermittent runs at velocity associated with VO2max. *Can J Appl Physiol* 28(3):410-423. https://doi.org/10.1139/h03-030
9. Millet GP, Vleck VE, Bentley DJ (2009). Physiological differences between cycling and running: lessons from triathletes. *Sports Med* 39(3):179-206. https://doi.org/10.2165/00007256-200939030-00002
10. Nielsen RØ, Parner ET, Nohr EA, Sørensen H, Lind M, Rasmussen S (2014). Excessive progression in weekly running distance and risk of running-related injuries. *J Orthop Sports Phys Ther* 44(10):739-747. https://doi.org/10.2519/jospt.2014.5164
11. Seiler S, Jøranson K, Olesen BV, Hetlelid KJ (2013). Adaptations to aerobic interval training: interactive effects of exercise intensity and total work duration. *Scand J Med Sci Sports* 23(1):74-83. https://doi.org/10.1111/j.1600-0838.2011.01351.x
12. Tanaka H (1994). Effects of cross-training: transfer of training effects on VO2max between cycling, running and swimming. *Sports Med* 18(5):330-339. https://doi.org/10.2165/00007256-199418050-00005
13. White LJ, Dressendorfer RH, Muller SM, Ferguson MA (2003). Effectiveness of cycle cross-training between competitive seasons in female distance runners. *J Strength Cond Res* 17(2):319-323.
