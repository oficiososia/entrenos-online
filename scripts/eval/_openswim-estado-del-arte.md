# OpenSwim y el estado del arte: qué hacen de verdad las apps que «generan» entrenos de natación

**Encargo**: *«esto lo debería gestionar el agente Swim Pro, que se debe comportar como la app OpenSwim […] para que se vuelva un entrenador más capaz de plantear entrenos más generales que luego se puedan adaptar a las personas, haciendo por ejemplo técnicas generales o más específicas en función del deportista»*

**Fecha**: 2026-08-20 · **Tipo**: investigación, cero cambios de código · **Fuentes**: todas con URL al final
> [!WARNING]
> **Su diagnóstico interno quedó refutado 40 minutos después de escribirse.** Este informe
> señala `enforceSingleSeriesPerBlock()` + `assembleSwimBlock()` como la causa de que los
> calentamientos salgan partidos. `5bb54a3` (2026-08-20, 20:15) demostró que **no lo era**:
> esa regla solo dispara sobre `role === "main"` y el ensamblador ya los descarta antes.
> **La causa era el prompt.** De paso corrigió dos cifras de aquí: no eran 27 piezas de una
> sola serie sino **34 de 34**, y la mediana de series no es 3 sino **2,5**.
>
> **Todo lo que este informe dice de los productos de fuera sigue en pie** —es una foto
> fechada del 2026-08-20 y así hay que leerla—, igual que el resto del diagnóstico interno:
> la carencia técnica sigue sin persistirse y `SwimGenParams` sigue sin `athlete_id`
> (recomprobado el 2026-08-24). *Nota añadida el 2026-08-24.*


---

## 0. Lo primero: qué es «OpenSwim» — y la respuesta corta no es la que esperas

Había que resolver esto antes que nada, porque hay **dos cosas distintas con el mismo nombre**:

| | Qué es | Sirve para lo que pides |
|---|---|---|
| **Shokz OpenSwim** | Unos **auriculares** de conducción ósea con reproductor MP3 para nadar (4 GB, IP68). Nada que ver. | No |
| **OpenSwim** (`openswim.fr` → `open-swim.com`) | Una **app francesa de entrenamientos de natación**, app oficial de la Federación Francesa de Natación (FFN). Es esta. | A medias — sigue leyendo |

**La app existe y es seria.** La fundaron dos ex-nadadores olímpicos, **Stephan Caron y Laurent Neuville**; nació del circuito de aguas abiertas *Open Swim Stars*; sus sesiones las firman tres entrenadores (Cédric, Christophe y Nicolas, ex-internacionales franceses); y **a principios de 2025 la FFN se asoció con ella** como aplicación oficial de sus nadadores federados.

### Pero aquí está el hallazgo incómodo

**OpenSwim no genera entrenos.** Lo dice su propia página de ayuda, no es una interpretación mía. Lo que tiene es:

1. **Un catálogo de más de 1.000 sesiones escritas a mano** por entrenadores certificados, y unos 60 programas de varias semanas.
2. **Filtros** sobre ese catálogo: por nivel, por estilo preferido, por duración, por distancia, por objetivo (resistencia / velocidad / técnica).
3. **Un editor manual** para que tú te escribas tu propia sesión serie a serie.
4. Un «entreno del día» que rota en la portada — **el criterio con el que se elige no está publicado**.

Su «personalización» es, literalmente, **filtrar un catálogo humano por el nivel que tú declaraste al registrarte**. En su versión de junio de 2025 la novedad estrella de esta parte fue: *«la sección de entrenos sugeridos ahora filtra según tu nivel y tu nado preferido»*. Eso es un filtro, no un entrenador.

Hay **una excepción que no he podido verificar**: en la versión 5.0.1 (mayo) anunciaron *«crea un plan de natación totalmente personalizado en torno a tus objetivos, nivel y preferencias, y míralo adaptarse a medida que mejoras»*, **solo en iOS**. La mecánica de eso no está documentada en ningún sitio público que haya encontrado: no sé si es generación real, si es un ensamblaje de sesiones del catálogo, o si es marketing. **Lo marco como desconocido.** Sin una cuenta iOS de pago no se puede comprobar.

### Qué creo que quiere decir él

Sospecho que lo que le gustó de OpenSwim no es *cómo* construye los entrenos, sino **cómo se siente usarla**: le pides algo con cuatro datos y te devuelve una sesión completa, bien escrita, con sus partes, sin interrogatorio. Esa sensación es real y es un buen objetivo.

Pero **el mecanismo que hay detrás es el contrario del que él pide**. OpenSwim tiene un catálogo fijo y te da la sesión que más se te parece. Él pide *«entrenos más generales que luego se puedan adaptar a las personas»* — eso es un molde que se instancia, no un catálogo que se filtra. **La app cuyo mecanismo sí hace eso es MySwimPro**, no OpenSwim.

Y hay una ironía que conviene decir en voz alta: **lo que hace fuerte a OpenSwim es exactamente lo que este proyecto ya tiene y ellos tuvieron que comprar** — un corpus de sesiones escritas por entrenadores de verdad. Aquí hay dos temporadas de un entrenador concreto. Eso no se compra.

---

## 1. Qué hace cada app cuando construye un entreno

### Tabla resumen

| | ¿Genera? | Partes de la sesión | Cómo decide el volumen | Técnica | Adaptación al nadador |
|---|---|---|---|---|---|
| **OpenSwim** | **No.** Catálogo + filtros + editor manual | 3: *échauffement · corps de séance · récupération* | La eligió el entrenador que escribió la sesión | «Técnica» es un valor del campo *nage*, junto a crol y estilos | Filtro por nivel y estilo preferido |
| **MySwimPro** | Sí, con moldes | Hasta 6: *Warm up · Drill Set · Pre-Set · Main Set · Post-Set · Cool Down* | Molde por nivel + un deslizador («Scaler») que reescala toda la sesión | Hay *Drill Set* como parte propia | **Misma estructura, tiempos de salida personales** (test + nivel) |
| **MyProCoach** (triatlón) | Planes prescritos | Sesión de plan | Por plan y semana | **Repertorio cerrado de 10 ejercicios nombrados** | Por plan, no por carencia detectada |
| **TrainerRoad** | Sí, dentro de sus planes de triatlón | 5: *warm up · drill · main set · kick · cool down* | Plantilla fija del plan | Dice traer «drills e instrucciones»; el repertorio no está publicado | Su «Adaptive Training» dice ajustar también las sesiones de nado |
| **Garmin / FORM / Swim.com** | Ver nota | — | — | — | — |

> **Corrección**: se planteó TrainerRoad como candidata a descartar por ser «solo ciclismo». **Es falso**: sus planes de triatlón sí traen sesiones de natación, con estructura de cinco partes, y su motor de adaptación las toca. Lo que sí es cierto es que el nado **se hace fuera de la app** (ellos no controlan la piscina) y que su página de natación es notablemente más pobre que las de bici y carrera.
>
> **Nota**: los detalles finos de Garmin Connect, FORM y Swim.com quedaron en una línea de investigación paralela que no cerró a tiempo. **No los doy por conocidos.**

### OpenSwim, en detalle

Al registrarte te pide: **nivel, estilo favorito, objetivos y dónde nadas**. Con eso filtra.

Su modelo de una serie (lo he sacado de su propia página de ayuda y del editor) es:

- **Obligatorio**: nage (estilo) · distancia · número de repeticiones · intensidad
- **Opcional**: tiempo de nado por repetición · descanso por repetición · material · descripción · recuperación de fin de serie
- Y un campo **«phase»** por serie — que es donde vive el calentamiento / cuerpo / recuperación

Su ejemplo publicado: *«4 × 100 m»* con cada 25 distinto, 2'30 por 100, 30" entre repeticiones y 1' más antes de la serie siguiente.

**Dos observaciones sobre ese modelo**, porque afectan a decisiones que aquí ya están tomadas:

1. **Meten «técnica» como si fuera un estilo** (crol / estilos / técnica). Eso es peor que lo de aquí, donde `mode` (nado / patada / brazada / técnica) es un eje aparte de `stroke`. No hay que copiarlo: nuestro modelo ya es más fino.
2. **Tienen «phase» por SERIE**, no por sesión. Eso sí es interesante, y es justo lo que aquí falta: el rol de la parte (`SWIM_SEGMENT_ROLES`) existe al generar pero **se pierde al ensamblar** en `Step[]`. Volveré a esto.

Su glosario, por cierto, es de nivel principiante: explica qué es crol, qué es «progresivo», qué es fartlek y qué es hipoxia. **No tienen taxonomía de ejercicios técnicos.** Es una app de consumo para nadadores populares, no una herramienta de entrenador.

### MySwimPro, en detalle — esta sí hace lo que él pide

MySwimPro divide la sesión en **grupos de series con nombre**: *Warm up · Drill Set · Pre-Set · Main Set · Post-Set · Cool Down*. Su propia guía da estas proporciones:

- **Warm-Up**: nado suave + drills o patada, **5–10 minutos**
- **Pre-Set**: corto, de habilidad, opcional
- **Main Set**: **15–25 minutos**
- **Cool Down**: **5–10 minutos**

Y aquí está el mecanismo que importa, el que responde literalmente a *«entrenos generales que luego se adaptan a las personas»*:

> **La misma sesión, con tiempos de salida distintos por persona.** Su ejemplo publicado: un nadador de élite hace *10 × 100 crol saliendo cada 1:10*; uno intermedio hace **ese mismo set** saliendo cada *2:00*. Misma estructura, mismas distancias — cambia el reloj.

Se apoya en un test de velocidad para fijar esos tiempos («Personalized Training Intervals», motor «DynamicSwim»), y se recalculan solos cuando mejoras.

Y encima tienen un **«Scaler»**: un deslizador que sube o baja la distancia total de la sesión, **reescalando todas las series a la vez y conservando la estructura**. Es exactamente «una sesión, N tamaños».

También afirman que en sus *Test Sets* «el calentamiento, el pre-set y la vuelta a la calma varían según tu nivel». Eso está en su documentación de soporte; **no he podido ver la app por dentro para comprobar cuánto varían**.

Tienen además funciones de «AI Coach» / generador de entrenos anunciadas en 2024. **No las he podido verificar**: la información pública es marketing de la propia empresa.

---

## 2. La técnica: lo que más te interesa

Resumen honesto: **de todo lo que he mirado, lo que ya tienes montado aquí es lo mejor.** No es autocomplacencia, es que el listón del mercado está bajo.

### Lo que hacen los demás

**OpenSwim**: nada. «Técnica» es una casilla del campo estilo. Sin repertorio, sin nombres, sin criterio.

**MySwimPro**: tiene un *Drill Set* como parte con nombre propio de la sesión — pero su propia documentación **no explica en ningún sitio cómo se eligen los ejercicios** que van dentro, ni si cambian por nivel, ni si progresan. Toda su personalización documentada va a los **tiempos de salida**, no a la técnica. Es decir: la app que mejor resuelve «una sesión, muchas personas» **no ha resuelto la técnica en absoluto**.

**MyProCoach** (plataforma de planes de triatlón): **repertorio cerrado de 10 ejercicios**, nombrados: *Pull, Kick, Fists, Front Scull, Mid Scull, Doggy Paddle, Single Arm, Kick on Side, Breathe Every 3 or 5 Strokes, Open Water Sighting*. Los mete «en el calentamiento, la vuelta a la calma o entre esfuerzos». **No dicen cómo eligen cuál** — ni por nivel, ni por fase, ni por carencia. Es una lista, no un criterio.

**Phlex** (pulsera + análisis de brazada): mide cadencia, distancia por brazada, índice de brazada, número de brazadas. En su blog enseñan tres ejemplos de «esta métrica → este ejercicio» (patada floja → *Tombstone Kick*; braza descompensada → *Breaststroke Pull*; espalda lenta → *Tempo Trainer*). **Pero leyendo con cuidado, esos ejercicios son consejo editorial del artículo, no una prescripción que genere el producto.** El producto muestra gráficas; el humano interpreta. Lo marco como **no verificado** que Phlex prescriba nada automáticamente.

**Swim Smooth** — esta sí merece atención, aunque no es una app generadora sino una metodología (la usan British Triathlon y World Triathlon). Dos cosas suyas valen oro:

1. **Seis «tipos de nadador»**: *Arnie / Bambino / Kicktastic / Overglider / Swinger / Smooth*. Cada tipo trae sus defectos típicos y sus ejercicios. Es «técnica específica según el deportista» llevada al extremo: no clasificas el defecto, clasificas **a la persona**.
2. **Una jerarquía ordenada de corrección**, que es la idea más aprovechable de todo el informe:

   > **Respiración → Reducción de resistencia → Postura y alineación → Propulsión → Ritmo y coordinación**
   >
   > y el principio: *«no necesitas diez cosas en las que trabajar; necesitas la correcta»*.

   Es decir: **los defectos no son una lista plana, tienen un orden de ataque.** Si alguien no respira relajado, no tiene sentido tocarle el agarre — arreglas la respiración y las piernas suben solas. Ellos lo explican con el *Arnie*: contiene la respiración → el pecho se hunde → las piernas se arrastran. Atacar las piernas sería atacar el síntoma.

   **Y a la vez hay que ser escéptico**: en su propio artículo de balance a 20 años **no dan ni un número** — ni cuántos nadadores han clasificado, ni el reparto de tipos, ni resultados comparados. Admiten que se puede ser híbrido de dos tipos y que el tipo es «un punto de partida». Cómo se clasifica exactamente (¿vídeo? ¿cuestionario? ¿ojo del entrenador?) tampoco lo aclaran. **Es un marco de trabajo útil, no evidencia.**

### Lo que ya tienes aquí (y que ninguno tiene)

- **26 ejercicios** en repertorio cerrado, verificado en código para que el modelo no invente nombres.
- Organizados **por carencia**, no por estilo — 7 carencias: *agarre (codo caído) · respiración · patada · rolido de cadera · posición del cuerpo · deslizamiento · entrada de mano*. Cada una con su **síntoma** («qué se ve en el agua») y su **objetivo**.
- Cada ejercicio con: nombre exacto, sinónimos, focos, **cues**, material, modo, distancia típica de repetición, tope de zona, y el porqué.
- Un clasificador que lee **las palabras del entrenador tal cual** («se le cae el codo al respirar») y las mapea a la carencia, sin reformular.
- Una regla dura de que la técnica va en **Z1–Z2 y nunca Z3+**, con el razonamiento correcto escrito en el prompt: *«un ejercicio técnico a intensidad alta deja de corregir el gesto y pasa a reforzar el error bajo fatiga»*.

Eso es mejor que MyProCoach (que tiene lista pero no criterio) y muchísimo mejor que OpenSwim.

### Los tres agujeros reales

Aquí está lo que de verdad falta para responder a *«técnicas generales o más específicas en función del deportista»*:

**1. La carencia no se guarda en ningún sitio.** Lo he comprobado: la palabra `carencia` aparece **solo en `lib/ai/`**. No hay ni una columna en la base de datos, ni una migración, que guarde la carencia técnica de un nadador. Consecuencia práctica: el entrenador tiene que **volver a escribirla en el chat cada vez**, y no hay forma de progresar una carencia a lo largo de un mesociclo, porque el sistema no recuerda cuál era.

   > Ojo con un detalle: sí existe `athletes.performance_limiter_swim`, pero sus valores permitidos son `vo2max | economy | strength | none`. Eso es un limitador **fisiológico**, no una carencia técnica. No sirve para esto.

**2. El generador de natación es ciego al atleta.** `SwimGenParams` no tiene `athlete_id`. Ninguna de las herramientas de natación lo acepta — solo `level_n` (1..10), y cuando falta, **por defecto pone 5**. Es decir: **hoy el sistema adapta por NIVEL, no por PERSONA.** Dos nadadores de nivel 6 con defectos opuestos reciben exactamente lo mismo. Y todo lo que se sabe del atleta (CSS en `athlete_physiology.css_swim_s_per_100m`, notas del coach, historial, lesiones) no llega al generador de natación.

**3. La «técnica general» existe, pero por accidente.** Esto me ha sorprendido. En `technique-block.ts`, si el clasificador **no reconoce** la carencia, el bloque sale «TRANSVERSAL» (posición, agarre y rolido) con un aviso. O sea: **la técnica general ya está implementada — pero se dispara cuando el sistema falla al entender al entrenador, no cuando el entrenador la pide.** Justo lo que él quiere poder elegir a propósito, hoy solo ocurre como consecuencia de un fallo de lectura.

Y un cuarto, menor pero real: **el repertorio es casi todo de crol** (la cabecera del fichero dice «ejercicios canónicos de técnica de crol») y **ningún ejercicio tiene nivel ni dificultad**. No se puede decir «este ejercicio es para N2 y este para N8».

---

## 3. El calentamiento: tu queja tiene diagnóstico exacto

Tu queja es que salen **fragmentos de una sola serie** cuando quieres **bloques completos, llenos de series**. He encontrado la causa exacta y, de paso, resulta que **tu doctrina es más correcta que la de todas las apps**.

### Lo que dicen las apps (y por qué NO hay que copiarlas)

| Fuente | Calentamiento que propone |
|---|---|
| MySwimPro | 5–10 minutos: suave + drills o patada |
| AquaPlan (constructor de 4 fases) | **400–800 m**, de los cuales 200–400 suaves |
| FETRI (Federación Española de Triatlón) | **10–20 % del total**, entre **200 y 800 m** |

**Si importas cualquiera de esos números, le partes el calentamiento por la mitad.** Tu banda medida y elegida es **1.300–2.100 m con objetivo 1.600** — tu mediana real sobre 82 calentamientos de dos temporadas. Los 400–800 m de las apps son menos de la mitad de tu suelo.

### Lo que hacen los entrenadores de verdad (y aquí sí hay oro)

Cuando dejas de mirar apps y miras entrenadores, el cuadro cambia por completo.

**David Schreck** (NOVA of Virginia, seis veces entrenador de grupos de edad del año), en un artículo de *Swimming World*, publica sus calentamientos de competición por grupo de edad. Los transcribo porque son la mejor prueba que he encontrado de tu doctrina:

| Grupo | Calentamiento | Series | Total aprox. |
|---|---|---|---|
| **8–10 años** | 1×200 (50 crol / 50 espalda drill / 50 crol / 50 braza drill) · 4×75 (uno por estilo, orden IM: 25 patada / 25 drill / 25 nado) · 6×50 (impares transiciones IM, pares crol) · [2–3×25 sprint desde salida] | **3–4** | ~950 y |
| **11–12** | 1×300 (crol/mariposa/crol/espalda/crol/braza) · 4×75 (igual) · 8×50 (impares crol, pares elección) · [2–3×25 desde salida] | **3–4** | ~1.100 y |
| **13–14** | 400 (200 crol + 200 IM patada/nado) · 4×100 (uno por estilo, patada/drill/patada/nado) · 8×50 (impares crol descendiendo, pares elección) · 2–4×25 desde salida | **4** | ~1.300 y |
| **13–14 y 11–12 avanzados** | 4× orden IM · 1×100 P/D/P/D @1'40 · 1×75 N/P/N @1'20 · 1×50 progresivo @1'00 · 1×25 rápido @0'30 · [virajes y salidas] | **5** | — |

**Léelo dos veces**: el número de **series** sube con el nivel — 3 → 3–4 → 4 → 5 — y el volumen sube con él. **Es literalmente tu regla**: *«para un calentamiento grande, AÑADIR SERIES, nunca alargar una sola»*, medida en r=0,532 sobre tus datos, y aquí confirmada por un entrenador externo de prestigio que nunca ha visto tu histórico.

**Y hay algo aún mejor para tu pregunta sobre técnica.** Fíjate en lo que dice de los drills:

- **8–10 años**: *«normalmente les doy un ejercicio concreto, para que todos hagan lo mismo»* → **técnica GENERAL, impuesta**
- **11–12 años**: *«esto es igual que los de 8–10, pero a estos les dejo ELEGIR sus ejercicios»* → **técnica INDIVIDUALIZADA**

Es exactamente tu «técnica general o más específica según el deportista» — **y el eje que las separa es la madurez del nadador**. Un principiante necesita el mismo ejercicio para todos porque aún no sabe qué le falla; un nadador formado elige el suyo.

**Segundo ejemplo**, de *Commit Swimming* (software de entrenadores) publicado en *Swimming World*: un calentamiento de velocistas de **1.650 yardas ≈ 1.509 m** — dentro de tu banda 1.300–2.100 clavado. Estructura:

- **Fase 1, 600 y — «meterlos en el agua y soltarlos»**: `300 (50 crol/50 patada/50 espalda)` + `3×100 con tubo (25 patada mano guía / 25 scull frontal / 25 brazo recto / 25 final de brazada)`
- **Fase 2, 3 rondas de 300 y — velocidad**: `1×100 largo y potente` + `2×50 salida rápida de pared` + `2×75 desde salida a intensidad variada`

Es decir **5 series distintas**, con la intención escrita al lado de cada una. Y el comentario del entrenador es exactamente tu doctrina: *las primeras 600 yardas son «solo para meterlos en el agua y soltarlos», pero «tiene que haber un propósito detrás de cada largo»*.

### Respuesta directa: ¿cuántas partes, y de qué tamaño?

Juntando las tres fuentes —los entrenadores de fuera, y tu propio histórico— sale un cuadro coherente:

| Tamaño del calentamiento | Series | Metros por serie (mediana tuya) |
|---|---|---|
| menos de 800 m | 2 | ~240 |
| 800–1.399 m | 2 | ~600 |
| **1.400–1.999 m** (donde cae tu mediana de 1.600) | **2** | **~800** |
| 2.000–2.599 m | 4 | ~600 |
| 2.600 m o más | 3 | ~1.000 |

Y por encima de eso, **la activación es un eje aparte**: 0, 1 o 2 series (nunca 3), casi siempre **la última** (37 de 39, el 94,9 %), y la manda **la zona de lo que viene detrás** — Z4 lleva activación el 75 % de las veces, Z3 solo el 13 %.

La forma, en palabras: **soltar → técnica → aproximación → activación**. No las cuatro siempre; las que pida el tamaño y la zona del principal.

**Conclusión de esta sección**: `SOLTAR → TÉCNICA/DRILLS → ACTIVACIÓN ASCENDENTE`, que es lo que ya tienes escrito en `warmupGuidanceForLevel` y en `PAPELES_TRAMO` (*entrada · técnica · aproximación · activación*), es la forma que usan los entrenadores buenos. **No hay nada que aprender de las apps aquí. Tu doctrina ya es la correcta y está mejor fundamentada** — la tuya cita a McGowan 2016 (46 entrenadores de élite, banda 1.300–2.100); ninguna app cita nada.

Lo único que falta no es saber la forma. Es **dejar que el motor la emita**.

### Por qué salen fragmentos: la causa exacta

No es que falte doctrina. **La doctrina existe y es buena, pero está en el camino equivocado.**

En el generador de **sesión** completa (`swim-generator.ts`, prompt de sesión) está escrito esto, que es justo lo que quieres:

> *«CALENTAMIENTO — estructúralo como un coach (NUNCA lo despaches con un "400Z1" plano). Es un BLOQUE CON VARIAS SERIES dentro, no una pieza plana (su histórico real: mediana 2 series antes del main, 35% con 3+, hasta 9…): PROGRESIVO y con intención, en 2-3 fases encadenadas, emitidas como segmentos separados (warmup → drill → preset)…»*

**Pero `propose_swim_warmups` no pasa por ahí.** Pasa por el motor de **bloques**, cuyo prompt dice lo contrario, y con más fuerza:

> *«UNA SOLA SERIE POR PIEZA (regla DURA, el sistema la impone)»*
> *«Puedes emitir 1-2 segmentos SOLO si el propio rol lo implica…»*

Y no se queda en el prompt: **hay código que lo recorta**. `enforceSingleSeriesPerBlock()` y `assembleSwimBlock()` eliminan los segmentos que sobren. La doctrina buena sí llega a esa misma llamada, pero **solo como texto suelto en el campo `notes`** — y una sugerencia en las notas siempre pierde contra una regla dura en el prompt más un recorte en código.

**Y hay un matiz importante, porque la regla dura no está ahí por capricho.** Su motivo real, leyendo el prompt, es evitar que el modelo apile **dos versiones alternativas del mismo trabajo** («con palas / sin palas», «opción A / opción B») y deje al entrenador elegir — porque el motor las **suma** y sale dosis doble. Ese peligro es real.

Pero **la regla confunde dos cosas distintas**:

- apilar dos **alternativas** del mismo trabajo → mal, es dosis doble ✔ hay que seguir prohibiéndolo
- encadenar tres **series consecutivas** (soltar → técnica → activación) → **eso no es dosis doble, es un calentamiento**

La regla debería prohibir **alternativas**, no prohibir **series**. Esa es la corrección de una línea conceptual que desbloquea todo lo demás.

Dato de contexto que lo confirma: las **27 piezas de calentamiento de natación del catálogo tienen exactamente 1 segmento cada una**, y el calentamiento más grande del catálogo son **1.000 m** — cuando tu mediana real es **1.600 m**. El catálogo cubre 2 de las 20 casillas de tu matriz y no alcanza ninguna de las 43 sesiones con calentamiento ≥1.400 m.

---

## 4. Qué NO copiar, y por qué

**1. No copies los volúmenes de calentamiento de las apps.** 400–800 m (AquaPlan) o «10–20 % del total» (FETRI) te dejarían el calentamiento a menos de la mitad de tu banda medida. Tu argumento para la banda grande es bueno y la literatura no lo refuta: **entrenando, el calentamiento ES volumen útil** — los estudios que encuentran techo dañino miden calentamiento *antes de competir*, que es otra cosa.

**2. No copies el modelo de datos de OpenSwim.** Meter «técnica» como un valor del campo estilo es un empobrecimiento respecto a lo que ya tienes (`stroke` y `mode` separados). Su modelo es más pobre que el tuyo, no más rico.

**3. No copies la idea de «catálogo grande + filtro» como si fuera personalización.** Es lo que hace OpenSwim y es lo que él NO ha pedido. Mil sesiones filtradas por nivel siguen siendo mil sesiones fijas. Y aquí ya se aprendió esa lección por las malas: las tres piezas «Preparación natación GENERADA · 1500/2000/3000» se retiraron porque eran **un tramo continuo Z1 estirado**, y su patrón real es añadir series.

**4. Desconfía de los «tipos de nadador» como los de Swim Smooth.** La idea de ordenar los defectos es excelente (ver ideas de abajo). Pero clasificar a la persona en uno de seis cajones tiene dos problemas: ellos mismos admiten que se puede ser híbrido, y **en veinte años no han publicado ni un número** que respalde el sistema. Tú ya tienes algo mejor: **carencias**, que son observaciones concretas de lo que el entrenador ve en el agua, no arquetipos.

**5. No copies la plantilla rígida — el ejemplo de TrainerRoad es aleccionador.** Sus sesiones de natación siguen siempre la misma forma: *warm up / drill / main set / kick / cool down*. Suena razonable. Pero en su propio foro los usuarios se quejan de **los mismos 250 m de patada al final de todas las sesiones**: *«no le veía sentido a 250 de patada cada sesión»*, y otro prefiere la patada **antes** de las series de trabajo. Un nadador con experiencia zanja: *«los planes de natación de TrainerRoad no me parecen de los mejores»*.

Es exactamente el fallo que hay que evitar aquí: **una plantilla plausible aplicada idéntica a todo el mundo, todas las semanas**. La gente lo nota en pocas semanas. Tu histórico dice justo lo contrario — **dos sesiones seguidas NUNCA comparten calentamiento** (0 de 81), y lo que sí se repite es el **carril semanal** (el mismo día de la semana) durante 2–3 semanas antes de cambiar. Esa es la diferencia entre una plantilla y un entrenador.

**6. Y el punto de fondo — la advertencia con datos.** Hay un estudio revisado por pares directamente sobre esto: Puce et al. (2025, *Biology of Sport*) pidieron a **ChatGPT-4** que generase planes semanales para nadadores de fondo y velocistas, y los puntuaron **23 entrenadores y 36 nadadores** en escala de 1 a 5.

- Entrenadores: **3,6** (fondo) y **3,7** (velocistas) — tibio
- Nadadores: **2,8** y **3,1** — peor
- **El 65 % de los entrenadores** los daría por buenos con retoques menores; **solo el 27,8 % de los nadadores**. El **47,2 %** de los nadadores pedía cambios mayores y el **25 % los rechazaba de plano**.
- Los fallos no eran aleatorios: en zona suave (A1) iba bien; **en zonas medias metía repeticiones demasiado largas, demasiadas series y descansos insuficientes**, y se equivocaba en la frecuencia de las zonas duras.

Conclusión del estudio: *«ChatGPT-4 es útil para planes simples pero requiere supervisión humana para periodización compleja»*.

**Traducción a este proyecto**: un modelo suelto genera cosas **plausibles pero genéricas**, y falla exactamente en lo que distingue a un entrenador (dosis, descansos, estructura de las series medias). El listón aquí no es «que sea válido» — es **«que se parezca a lo que él escribiría»**. Por eso todo lo que ya está construido (repertorio cerrado verificado en código, invariantes medidas, doctrina con procedencia, la matriz sacada de su histórico) **es el activo, no el andamio**. Ninguna app de las que he mirado tiene nada parecido.

---

## 5. Cinco ideas, ordenadas por lo que aportan frente a lo que cuestan

### 1. Separar «no apiles alternativas» de «no encadenes series» — y el calentamiento sale entero
**Aporta: muchísimo. Cuesta: poco.**
Es tu queja original y tiene arreglo quirúrgico. La regla dura del motor de bloques prohíbe hoy las dos cosas a la vez, cuando solo una es peligrosa. Hay que dejar que un calentamiento emita sus **2–5 series consecutivas** (soltar → técnica → aproximación → activación), manteniendo intacta la prohibición de apilar «con palas / sin palas» como menú. El recorte en código (`enforceSingleSeriesPerBlock`) debería mirar si los segmentos son **alternativas** —que ya sabe detectar— y no simplemente contar cuántos hay. Y el número de series debería salir del tamaño pedido, no de un tope fijo: tu histórico da **mediana 2 series**, con un reparto que llega hasta 8 (`{1:12, 2:29, 3:24, 4:10, 5:3, 7:3, 8:1}` sobre 82 calentamientos) — o sea **la mitad de tus calentamientos llevan 3 series o más**.

> Aviso de dato: el prompt de sesión dice hoy *«mediana 2 series…, 35 % con 3+, hasta 9»*. Ese 35 % y ese 9 salen de la medición vieja **por islas**, que partía una serie en dos. Con la unidad corregida (series de verdad) la mediana 2 aguanta, pero el «3 o más» sube a ~50 % y el máximo baja a 8. Conviene actualizar esa frase cuando se toque.

### 2. Que la carencia técnica del nadador se guarde
**Aporta: mucho. Cuesta: poco-medio.**
Hoy la carencia solo existe dentro de una llamada de chat y se olvida. Hace falta un sitio donde viva pegada al atleta (con su fecha, y las palabras literales del entrenador, que es como ya se pasan al clasificador). En cuanto exista:
- deja de haber que reescribirla cada vez,
- se puede sostener **un día por semana durante un mesociclo** con la misma carencia — que es justo el ejemplo que él puso,
- y se puede ver el histórico de qué se le trabajó y cuándo.
Es el prerrequisito de casi todo lo demás. Ojo: **no reutilizar `performance_limiter_swim`** para esto — es un limitador fisiológico (`vo2max | economy | strength | none`), no una carencia técnica.

### 3. «Técnica general» como elección explícita, no como fallo de lectura
**Aporta: mucho. Cuesta: muy poco.**
El bloque transversal (posición, agarre, rolido) **ya está construido**. Solo está mal disparado: hoy sale cuando el sistema no entiende al entrenador. Hay que poder pedirlo a propósito — «hazme técnica general», «rota el repertorio», «aún no sé qué le falla» — y que el aviso de «no te he entendido» siga siendo un caso aparte del de «me has pedido general». Esto responde de forma directa y barata a la mitad de su frase: *«técnicas generales o más específicas en función del deportista»*.

Y con la idea 2 detrás, la regla puede ser la del entrenador de grupos de edad: **nadador nuevo o de nivel bajo → técnica general, la misma para todos; nadador formado o con carencia conocida → técnica específica.** Es el criterio de Schreck, con veinte años de aula detrás.

### 4. Poner al ATLETA en el generador de natación, no solo su nivel
**Aporta: mucho. Cuesta: medio.**
Hoy `SwimGenParams` no sabe a quién le está escribiendo: solo recibe `level_n`, y si falta, asume 5. **Nivel no es persona**: dos nadadores de N6 con defectos opuestos reciben lo mismo. Pasando el atleta se abren de golpe cosas que ya están en la base de datos y nadie usa en natación:
- su **CSS** (`css_swim_s_per_100m`), para poner tiempos de salida reales — que es exactamente el mecanismo de MySwimPro, la única pieza suya que merece copiarse;
- su carencia (idea 2), para que la técnica salga específica sin que el entrenador la repita;
- sus lesiones y su material disponible.
Sugerencia de orden: hacerlo **opcional**. Sin atleta, el agente sigue funcionando como hoy (sesión «general», por nivel). Con atleta, la instancia. Eso es literalmente *«entrenos más generales que luego se puedan adaptar a las personas»*, y encaja con lo que ya existe de propagación por niveles.

### 5. Ordenar las siete carencias por prioridad de ataque
**Aporta: medio-alto. Cuesta: muy poco.**
Es la mejor idea que he encontrado fuera, y es casi gratis. Hoy las 7 carencias son una lista plana. Swim Smooth las ordena por causa y efecto:

> **Respiración → resistencia/arrastre → postura y alineación → propulsión → ritmo y coordinación**

Sobre tu repertorio, el orden saldría más o menos así: *respiración* primero, luego *posición del cuerpo*, luego *rolido de cadera* y *entrada de mano*, luego *agarre* y *patada*, y *deslizamiento* al final. Con eso el agente puede hacer dos cosas que hoy no puede:
- si el entrenador nombra **dos** carencias (el código ya guarda `carencias_detected` en plural), **atacar la de más arriba** en vez de mezclarlas;
- y explicar el porqué en el *rationale*, que es lo que convierte una propuesta en una propuesta de entrenador: *«te trabajo la respiración antes que las piernas porque si aguanta el aire el pecho se hunde y las piernas se arrastran solas»*.

**Aviso**: el orden concreto es un **parámetro de doctrina**, no algo que deba fijar el agente. La jerarquía de Swim Smooth es un punto de partida razonable y con recorrido en triatlón, pero **no tiene datos publicados detrás** — hay que ponérsela delante al entrenador para que la confirme o la cambie, como se hizo con la banda de 1.300–2.100.

### Un apunte que no llega a idea, pero conviene anotar
El rol de la parte (`SWIM_SEGMENT_ROLES`: warmup, drill, preset, main, pull, kick, cooldown) **existe al generar y se pierde al ensamblar** en `Step[]`. OpenSwim, con un modelo mucho más pobre, sí guarda la «phase» en cada serie. Mientras el rol no se persista, cualquier cosa que quiera razonar después sobre «la parte técnica de esta sesión» tiene que volver a adivinarlo leyendo el texto. La columna `session_segments.swim_role` ya existe y está a NULL en las 61 filas.

---

## Fuentes

**La ambigüedad del nombre**
- Shokz OpenSwim (auriculares): https://shokz.com/pages/openswim
- OpenSwim, la app: https://open-swim.com/en/ · https://open-swim.com/fr/
- App Store: https://apps.apple.com/us/app/openswim-swimming-app/id1616903136
- Google Play: https://play.google.com/store/apps/details?id=fr.openswim.mobile
- Acuerdo con la Federación Francesa: https://www.ffnatation.fr/actualites/actu-grand-public/la-ffn-sassocie-openswim-la-nouvelle-application-officielle-des

**OpenSwim: cómo funciona de verdad**
- Crear un entreno (el editor, campos por serie): https://open-swim.com/en/creer-son-entrainement-sur-openswim/
- Entender las series y las fases: https://open-swim.com/fr/comprendre-series-entrainement-natation/
- FAQ (niveles, entreno del día, filtros): https://open-swim.com/en/faq/
- Versión de junio 2025 (los «entrenos sugeridos» = filtro): https://open-swim.com/fr/nouvelle-version-juin-25/
- Glosario (nivel principiante): https://openswim.fr/en/vocabulaire-en-natation-1/

**MySwimPro**
- Estructura de una sesión guiada: https://support.myswimpro.com/en/articles/6350436-understanding-a-myswimpro-guided-workout
- Personalizar entrenos (el «Scaler»): https://support.myswimpro.com/en/articles/6350446-personalizing-myswimpro-workouts
- Tiempos de salida personalizados: https://support.myswimpro.com/en/articles/6350457-setting-up-personalized-intervals
- Motor «DynamicSwim»: https://blog.myswimpro.com/2018/07/24/personal-swim-coaching-algorithm/
- Cómo estructurar una sesión (proporciones): https://blog.myswimpro.com/2025/08/12/how-to-structure-the-perfect-swim-workout-and-stop-swimming-mindlessly/
- Test sets que varían por nivel: https://blog.myswimpro.com/2023/01/02/try-it-now-new-swimming-test-sets-in-the-myswimpro-app/

**TrainerRoad (la candidata que casi descarto por error)**
- Planes de triatlón, lo que promete del nado: https://www.trainerroad.com/triathlon-training-plans
- Foro, las quejas por los 250 de patada en todas las sesiones: https://www.trainerroad.com/forum/t/triathlon-plans-the-swims/10393
- *(Sus dos páginas de soporte más relevantes — «Swim Drills and RPE Table» y la de adaptación de nado — devuelven **403** a un lector automático. El repertorio de ejercicios de TrainerRoad queda como **no verificado**.)*

**Técnica y ejercicios**
- MyProCoach, los 10 ejercicios cerrados: https://support.myprocoach.net/hc/en-us/articles/360023124211-Swim-Drills
- Swim Smooth, metodología y jerarquía de corrección: https://www.swimsmooth.com/method
- Swim Smooth, los seis tipos, 20 años después (sin datos): https://blog.swimsmooth.com/p/swim-types-nearly-20-years-on
- Swim Smooth, defectos y correcciones por tipo (entrevista a Paul Newsome): https://scientifictriathlon.com/tts188/
- Phlex, métricas de brazada: https://www.phlexswim.com/blog/avoid-injury

**Calentamiento**
- Michael J. Stott, «Age Group Warm-Ups» con los calentamientos de David Schreck (*Swimming World*): https://www.swimmingworldmagazine.com/news/wp-content/uploads/2016/11/39-age-group-warm-ups-803.pdf
- Commit Swimming, «Sprinter's Warm Up» (1.650 y en 5 series): https://www.swimmingworldmagazine.com/news/commit-swimming-set-of-the-week-sprinters-warm-up/
- AquaPlan, método de 4 fases y constructor: https://www.aquaplan.fit/blog/four-phase-swim-workout-method
- FETRI, cinco sesiones de ejemplo con reparto por porcentajes: https://triatlon.org/blog/planes-de-entrenamiento-en-natacion-5-ejemplos-de-sesiones/

**La advertencia con datos**
- Puce L, Żmijewski P, Cotellessa F, Schenone C, Ceylan HI, Bragazzi NL, Trompetto C. «The role of artificial intelligence in sports training: opportunities, challenges and future applications for competitive swimming». *Biology of Sport* 2025;43:355–367. doi:10.5114/biolsport.2026.152352 — https://pmc.ncbi.nlm.nih.gov/articles/PMC12884889/

**No verificado / no accesible**
- El «plan personalizado» de OpenSwim (solo iOS, v5.0.1): anunciado, mecánica no publicada.
- Las funciones de «AI Coach» de MySwimPro: solo material promocional de la propia empresa.
- Triathlete, «Pick The Swim Drill For Your Weakness»: tras muro de pago (Outside Online).
- Cómo clasifica exactamente Swim Smooth a un nadador en uno de sus seis tipos.
- El repertorio de ejercicios de TrainerRoad y el detalle de cómo su «Adaptive Training» toca el nado: sus páginas de soporte devuelven 403.
- Garmin Connect / Garmin Coach, FORM, Swim.com y Commit Swimming (más allá del calentamiento de velocistas citado): quedaron fuera del alcance que dio tiempo a cerrar.

**Un error propio, y por qué lo dejo escrito**
Di por bueno de entrada que TrainerRoad «no hace natación» — es lo que uno asume de una plataforma conocida por el ciclismo indoor, y era una de las candidatas planteadas. **Al ir a verificarlo antes de cerrar, resultó falso**: sus planes de triatlón traen sesiones de nado estructuradas en cinco partes. Lo anoto porque la lección vale más que el dato: en este informe hay varias afirmaciones sobre lo que una app «no hace», y esa clase de afirmación es justo la que más fácil se cuela sin comprobar.

**Contexto interno consultado (solo lectura)**
- `lib/ai/swim/technique-drills.ts` — 26 ejercicios, 7 carencias
- `lib/ai/swim/technique-block.ts` — el bloque transversal como fallback
- `lib/ai/swim-generator.ts` — doctrina de calentamiento en la ruta de sesión; `SWIM_BLOCK_SYSTEM` y `enforceSingleSeriesPerBlock()` en la de bloque
- `lib/ai/swim/warmup-proposals.ts` — enruta al motor de bloques
- `lib/library/warmup-doctrine.ts` — banda 1.300–2.100/1.600, los dos ejes y la etiqueta
- `lib/workouts/structure.ts` — el tipo `Step`
