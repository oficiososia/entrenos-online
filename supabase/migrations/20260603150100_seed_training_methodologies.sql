-- ============================================================
-- Seed: 6 training methodologies
-- Migration: 20260603150100_seed_training_methodologies
-- Depends on: 20260603150000_training_methodologies (schema)
-- ============================================================

-- ============================================================
-- 1. Insert methodologies (no BEGIN/COMMIT — runs in implicit tx)
-- ============================================================
insert into public.training_methodologies (
  code, name, display_order,
  description_short, description_long,
  when_to_use, when_not_to_use,
  coach_tips, athlete_explanation,
  evidence_summary, ai_system_instructions
)
values

-- ──────────────────────────────────────────────
-- 1. Polarizada 80/20
-- ──────────────────────────────────────────────
(
  'polarized_80_20',
  '80/20 Polarizada',
  1,
  $$Distribuye el 80 % del tiempo en intensidad baja y el 20 % en intensidad alta, minimizando la zona media.$$,
  $$La metodología polarizada, popularizada por el fisiólogo Stephen Seiler a partir de sus estudios con élites mundiales en deportes de resistencia, parte de una observación empírica: los atletas de alto rendimiento distribuyen su carga de entrenamiento de forma bimodal. Aproximadamente el 80 % del tiempo transcurre a intensidades bajas (Z1, debajo del primer umbral ventilatorio) y el 20 % restante a intensidades altas (Z4–Z5, cercanas o por encima del segundo umbral). La zona "media" —entre los dos umbrales— se minimiza deliberadamente porque combina el estrés metabólico de la alta intensidad sin el estímulo adaptativo máximo, generando acumulación de fatiga sin el retorno proporcional.

El principio biológico subyacente es la maximización de señalización mitocondrial (vía PGC-1α) a través de volumen aeróbico, complementada con adaptaciones neuromusculares y de alta potencia mediante los intervalos duros. Este doble estímulo permite acumular grandes volúmenes sin comprometer la calidad de las sesiones intensas.

Se diferencia del entrenamiento en umbral y del Sweet Spot en que evita el "gris" metabólico: las sesiones fáciles son realmente fáciles (conversacional, sin acumulación de lactato) y las sesiones duras son realmente duras (por encima del segundo umbral). El resultado es un atleta con excelente economía aeróbica base y alta capacidad de potencia pico.

En la práctica, el atleta nota que la mayoría de los días se siente descansado y la fatiga crónica es baja, lo que permite sostener el entrenamiento semana tras semana sin picos de sobreentrenamiento.$$,

  ARRAY[
    $$Atleta con experiencia mínima de 1-2 temporadas y base aeróbica establecida$$,
    $$Objetivo principal en eventos de larga duración (+2 h): fondos, triatlón, cicloturismo$$,
    $$Historial de sobreentrenamiento o periodos con fatiga crónica elevada$$,
    $$Temporada larga (+20 semanas) que permite construir base aeróbica sólida$$,
    $$Atleta que puede dedicar 10-15 h semanales de entrenamiento$$,
    $$Cuando los datos de HRV o CTL muestran recuperación insuficiente repetida$$
  ]::text[],

  ARRAY[
    $$Atleta principiante sin base aeróbica (riesgo de estancamiento sin trabajo de umbral)$$,
    $$Temporada corta (<12 semanas) donde se necesita ganancias rápidas de umbral$$,
    $$Objetivo principal en eventos de alta intensidad corta (<45 min)$$,
    $$Atleta con disponibilidad <6 h semanales (el volumen de Z1 pierde efecto)$$,
    $$Cuando el calendario tiene carreras importantes separadas por <3 semanas$$
  ]::text[],

  ARRAY[
    $$Verifica que las sesiones Z1 sean verdaderamente fáciles: ritmo conversacional, FC <75 % FCmax$$,
    $$Limita a 2 sesiones de calidad (Z4-Z5) por semana con mínimo 48 h de recovery entre ellas$$,
    $$Usa el largo semanal (>2 h) en Z1 puro; evita la tentación de subirlo a Z2-Z3$$,
    $$En fase base, los intervalos HIT pueden ser 5×4 min a Z5; en build, cambia a 3×10 min a Z4$$,
    $$Monitoriza la FC en reposo y HRV semanalmente para detectar acumulación de fatiga antes de que sea visible en rendimiento$$,
    $$En semanas de recuperación, elimina primero los intervalos HIT, no el volumen aeróbico$$
  ]::text[],

  $$Vas a entrenar fácil la mayoría de los días: paseos largos y rodajes tranquilos donde puedas hablar. Dos veces por semana harás series duras cortas. Así tu cuerpo construye el motor diesel que necesitas para resistir horas sin fatigarte, y al mismo tiempo entrena la máxima potencia. Lo bueno es que llegas fresco a cada sesión dura.$$,

  $$Seiler & Tønnessen (2009) y Stöggl & Sperlich (2014) documentaron en atletas élite y amateurs que la distribución polarizada produce mayores ganancias en VO2max, umbral de lactato y tiempo en prueba comparada con distribución en umbral o sweetspot en periodos de 9-12 semanas.$$,

  $$Eres el asistente de planificación de un entrenador de resistencia que usa la metodología POLARIZADA 80/20. Tus instrucciones son IMPERATIVAS.

DISTRIBUCIÓN OBJETIVO POR FASE:
- Base: 80 % Z1, 12 % Z2 (tolerado transitoriamente), 8 % Z3-Z5 combinado
- Build: 74 % Z1, 7 % Z2, 19 % Z4-Z5 (máximo 10 % Z5)
- Peak: 71 % Z1, 4 % Z2, 25 % Z4-Z5 (máximo 16 % Z5)
- Race: 78 % Z1, 3 % Z2, 19 % Z4-Z5

REGLAS NO NEGOCIABLES:
1. Máximo 2 sesiones de calidad (Z4 o Z5) por semana. Nunca 3.
2. Recovery mínimo entre sesiones de calidad: 48 horas. Si el atleta tiene una carrera, esa cuenta como sesión de calidad.
3. El volumen Z2 debe mantenerse bajo (<15 % en cualquier fase). Z2 es el "hoyo negro" de la polarizada: estrés sin retorno máximo.
4. El largo semanal (sesión más larga) siempre en Z1. Nunca con intervalos al final ("fartlek" final no permitido en largo).
5. En fase peak, los intervalos se acortan en duración pero mantienen intensidad (de 3×10 min Z4 a 4×5 min Z5).
6. Evitar acumular 3 o más días consecutivos de Z1 de alta duración (>90 min c/u) sin día de descanso o sesión corta.

CUANDO DISEÑES UNA SEMANA:
- Prioriza ubicar las 2 sesiones HIT los días martes y jueves (o con gap equivalente de 48 h).
- El largo aeróbico va en sábado o domingo, nunca el día después de HIT.
- Lunes y/o viernes: descanso activo o sesión muy corta (45-60 min Z1).
- Distribución TSS: 60 % del TSS semanal en la sesión larga + sesiones Z1, 40 % en sesiones HIT.

EVITAR:
- Sesiones en Z3 salvo recuperación de HIT (los últimos minutos bajan naturalmente a Z3).
- Subir el largo a Z2 "para ir más rápido". Si el atleta quiere ir más rápido, programa un HIT adicional la semana siguiente.
- Dos HIT el mismo día ("sesión doble intensa").$$
),

-- ──────────────────────────────────────────────
-- 2. Umbral / Sweet Spot
-- ──────────────────────────────────────────────
(
  'threshold_sweet_spot',
  'Umbral / Sweet Spot',
  2,
  $$Concentra el entrenamiento en la zona media-alta (88–95 % FTP) para maximizar ganancias de umbral con volumen moderado.$$,
  $$La metodología Sweet Spot, popularizada por Frank Overton y el entrenador Chris Carmichael, nació como respuesta práctica a la limitación de tiempo de los atletas amateur. Su principio central es que el rango de intensidad entre el 88 % y el 95 % del Umbral de Potencia Funcional (FTP) —denominado "sweet spot"— produce el mayor estímulo de adaptación aeróbica por unidad de tiempo de esfuerzo. A diferencia de la metodología polarizada, no evita la zona media: la convierte en el eje principal del entrenamiento.

El mecanismo fisiológico es la estimulación sostenida de las fibras tipo IIa y el sistema oxidativo muscular a intensidades que generan lactato pero en equilibrio dinámico, lo que obliga al organismo a mejorar la capacidad de remoción y reutilización del lactato. Los estudios de Laursen & Jenkins (2002) muestran que intensidades cercanas al segundo umbral ventilatorio son altamente eficaces para aumentar el umbral de lactato absoluto.

Se diferencia de la polarizada en que no polariza los estímulos: una mayor proporción de sesiones ocurren en zona media-alta, lo que produce ganancias más rápidas de FTP en atletas con tiempo limitado, pero con mayor riesgo de fatiga acumulada en temporadas largas. Se diferencia de la pirámide en que no sube a Z5 con la misma frecuencia.

Es especialmente popular en ciclismo de carretera aficionado y triatlón de media distancia, donde el rendimiento en esfuerzos de 20-60 minutos determina el resultado.$$,

  ARRAY[
    $$Atleta con disponibilidad de 6-10 h semanales (relación coste-beneficio óptima)$$,
    $$Objetivo en eventos de 1-4 h: gran fondo, triatlón 70.3, carretera amateurs$$,
    $$Temporada corta o media (10-18 semanas) donde se necesita mejorar FTP rápido$$,
    $$Atleta con buena recuperación y sin historial de lesiones por sobreuso$$,
    $$Cuando el atleta quiere ver progreso medible en FTP semana a semana$$,
    $$Fase previa a competición donde se necesita afilar rendimiento en umbral$$
  ]::text[],

  ARRAY[
    $$Atleta con fatiga crónica elevada o TSB (Training Stress Balance) muy negativo$$,
    $$Temporada ultra-larga (+25 semanas) donde la fatiga acumulada de Z2-Z3 puede ser excesiva$$,
    $$Pruebas de muy larga duración (+5 h) donde la economía aeróbica Z1 domina el rendimiento$$,
    $$Historial de sobreentrenamiento vinculado a exceso de intensidad media$$,
    $$Atleta principiante sin umbral aeróbico establecido (primero construir base)$$
  ]::text[],

  ARRAY[
    $$Define correctamente el FTP con un test de 20 min o ramp test antes de iniciar; un FTP incorrecto invalida toda la planificación Sweet Spot$$,
    $$Programa bloques Sweet Spot de 2-3 semanas de carga seguidos de 1 semana de recuperación (reducción 30-40 % TSS)$$,
    $$Las sesiones SS largas (3×20 min o 2×30 min) requieren al menos 1 día completo de recovery previo$$,
    $$Combina 1 sesión SS por semana con 1 sesión de recuperación activa Z1 y 1 sesión larga Z1-Z2$$,
    $$Monitoriza el "descoupling" (deriva de FC en esfuerzo constante): si supera 5 % en SS, el atleta necesita más base$$,
    $$No uses Sweet Spot en las 2 semanas previas a un evento importante; reduce a Z2 y añade activadores cortos$$
  ]::text[],

  $$La mayor parte del tiempo entrenas a una intensidad que es difícil pero sostenible: ni demasiado fácil ni demasiado duro. Esto se llama "sweet spot" porque es donde tu cuerpo mejora más rápido por hora invertida. Notarás que tu umbral sube de semana en semana si descansas bien entre sesiones intensas.$$,

  $$Laursen & Jenkins (2002, Sports Medicine) y estudios de Coggan & Allen (Training and Racing with a Power Meter) documentan que entrenamiento en umbral y cercano a él (88-95 % FTP) produce las mayores mejoras de umbral de lactato y potencia funcional en atletas con tiempo limitado a 6-12 semanas.$$,

  $$Eres el asistente de planificación de un entrenador de resistencia que usa la metodología SWEET SPOT / UMBRAL. Tus instrucciones son IMPERATIVAS.

DISTRIBUCIÓN OBJETIVO POR FASE:
- Base: 20 % Z1, 35 % Z2, 35 % Z3 (Sweet Spot), 8 % Z4, 2 % Z5
- Build: 20 % Z1, 30 % Z2, 25 % Z3, 15 % Z4, 10 % Z5
- Peak: 25 % Z1, 30 % Z2, 20 % Z3, 15 % Z4, 10 % Z5
- Race: 35 % Z1, 30 % Z2, 15 % Z3, 10 % Z4, 10 % Z5

REGLAS NO NEGOCIABLES:
1. Máximo 3 sesiones de calidad (Z3+) por semana en build; máximo 2 en peak y race.
2. Recovery mínimo entre sesiones de calidad: 48 horas. Una sesión corta de Z1 de 45 min no cuenta como "quality" pero sí como uso de tiempo de recuperación.
3. Las sesiones Sweet Spot (Z3) de larga duración (>45 min acumulados) requieren 1 día completo de descanso o sesión Z1 <60 min previo.
4. No programar dos sesiones de umbral (Z4) consecutivas nunca.
5. La semana de recuperación cada 3-4 semanas es OBLIGATORIA: reducir TSS 35-40 %, eliminar sesiones Z4-Z5.

CUANDO DISEÑES UNA SEMANA:
- Prioriza 1-2 sesiones Sweet Spot (Z3) de 60-90 min como núcleo de la semana.
- Añade 1 sesión de umbral (Z4) en fases build/peak: 4×8 min o 2×20 min.
- Largo aeróbico en Z1-Z2 (no puro Z1 como en polarizada, aquí Z2 es válida en el largo).
- Distribución TSS: 50 % del TSS en sesiones SS+umbral, 30 % en largo, 20 % en recuperación/activación.

EVITAR:
- Tres sesiones en Z4-Z5 en la misma semana: riesgo de sobreentrenamiento acumulado.
- Sesiones SS el día después del largo si el largo fue >2.5 h.
- Aumentar intensidad SS sin testear FTP cada 4-6 semanas (el FTP cambia y las zonas deben actualizarse).$$
),

-- ──────────────────────────────────────────────
-- 3. Piramidal
-- ──────────────────────────────────────────────
(
  'pyramidal',
  'Piramidal',
  3,
  $$Construye una pirámide de intensidad: más horas en Z1, algo de Z2, menos Z3, poca Z4-Z5.$$,
  $$La distribución piramidal de la carga de entrenamiento describe la realidad empírica de la mayoría de los atletas de resistencia de nivel nacional e internacional cuando no siguen un programa estrictamente polarizado. Fue caracterizada por Neal et al. (2013) como patrón frecuente en atletas de élite y constituye el punto de equilibrio entre la polarización pura y el entrenamiento en umbral.

La pirámide implica que el mayor volumen se acumula en Z1, seguido de un volumen significativo en Z2 (a diferencia de la polarizada donde Z2 es mínima), un volumen moderado en Z3, y volúmenes decrecientes en Z4 y Z5. Esto produce un perfil de carga donde cada zona superior recibe menos tiempo que la inferior, formando literalmente una pirámide.

El principio fisiológico es pragmático: se acepta cierta cantidad de "zona media" como necesaria para atletas que compiten en eventos donde Z2-Z3 es la intensidad de carrera predominante (granfondos, triatlones de larga distancia, cicloturismo de montaña). No se penaliza Z2 con la misma rigidez que en la polarizada, reconociendo que para muchos atletas amateur es imposible mantener Z1 pura durante rodajes de grupo o terrenos ondulados.

Se diferencia de la polarizada en que acepta y gestiona Z2 como parte del sistema. Se diferencia del sweet spot en que no convierte Z3 en el eje principal, sino que la mantiene como zona de complemento. Es la metodología más flexible y adaptable a la vida real del atleta amateur.$$,

  ARRAY[
    $$Atleta amateur que entrena en grupo y no puede mantener Z1 estricta en todos los rodajes$$,
    $$Eventos de intensidad variada: cicloturismo de montaña, triatlón de larga distancia$$,
    $$Atleta que ya usa polarizada pero tiene dificultad crónica para mantener la disciplina Z1$$,
    $$Temporadas de 14-22 semanas con mezcla de objetivos a distintas distancias$$,
    $$Cuando el terreno de entrenamiento (montaña, ciudad) hace difícil mantener zonas puras$$,
    $$Transición de un atleta principiante que ha construido base y quiere añadir estructura$$
  ]::text[],

  ARRAY[
    $$Atleta de élite con tiempo ilimitado donde la polarizada pura produciría mejores resultados$$,
    $$Objetivo exclusivo en pruebas cortas de alta intensidad (<45 min) que requieren más Z4-Z5$$,
    $$Cuando el atleta ya usa piramidal y lleva 2+ temporadas sin progreso: cambiar a polarizada$$,
    $$Atleta con limitaciones de recuperación severas (trabajo nocturno, estrés elevado) donde Z2 adicional agrava la fatiga$$
  ]::text[],

  ARRAY[
    $$Establece límites superiores de FC por zona antes de empezar; la pirámide solo funciona si las zonas están bien calibradas$$,
    $$En rodajes de grupo, acepta Z2 pero activamente limita subidas a Z3+ no planificadas$$,
    $$Estructura 2 sesiones de calidad (Z4-Z5) semanales igual que la polarizada; la diferencia está en el resto de las sesiones, no en las HIT$$,
    $$El largo semanal puede ir a Z1-Z2 (a diferencia de la polarizada); ideal para simular condiciones de carrera$$,
    $$Usa semanas de acumulación de 3 semanas seguidas de 1 de recuperación, igual que en Sweet Spot$$,
    $$Monitoriza que Z2 no crezca descontroladamente: si supera el 40 % del total, la pirámide se aplana y pierde efecto$$
  ]::text[],

  $$Tu entrenamiento tiene forma de pirámide: muchas horas tranquilas, bastantes horas a ritmo moderado-alto, y pocas sesiones muy duras. Esto se parece más a lo que haces naturalmente cuando sales en grupo o en montaña. La clave es controlar que las horas duras no sean demasiadas y que las tranquilas sean realmente tranquilas.$$,

  $$Neal et al. (2013, Journal of Strength and Conditioning Research) describieron la distribución piramidal como el patrón más frecuente en atletas de élite y amateurs de alto nivel, con efectividad similar a la polarizada en periodos de 12 semanas para mejoras de VO2max y umbral.$$,

  $$Eres el asistente de planificación de un entrenador de resistencia que usa la metodología PIRAMIDAL. Tus instrucciones son IMPERATIVAS.

DISTRIBUCIÓN OBJETIVO POR FASE:
- Base: 48 % Z1, 32 % Z2, 10 % Z3, 7 % Z4, 3 % Z5
- Build: 42 % Z1, 28 % Z2, 14 % Z3, 10 % Z4, 6 % Z5
- Peak: 38 % Z1, 26 % Z2, 14 % Z3, 12 % Z4, 10 % Z5
- Race: 45 % Z1, 30 % Z2, 12 % Z3, 8 % Z4, 5 % Z5

REGLAS NO NEGOCIABLES:
1. Máximo 2 sesiones de calidad (Z4-Z5) por semana. La zona Z3 no cuenta como "calidad" aquí; es parte del volumen base de la pirámide.
2. Recovery mínimo entre sesiones Z4-Z5: 48 horas.
3. Z2 es bienvenida pero no puede dominar: si supera 40 % del total semanal, recortar sesiones Z2 y reemplazar con Z1.
4. Z3 debe distribuirse en al menos 2 sesiones distintas, no concentrada en una sola sesión muy larga.
5. Semana de recuperación cada 3-4 semanas obligatoria.

CUANDO DISEÑES UNA SEMANA:
- Prioriza un largo (Z1-Z2) como columna vertebral (2-3 h).
- Añade 1-2 sesiones Z2 de 60-90 min (rodajes grupales o terreno ondulado).
- Incluye 2 sesiones HIT (Z4-Z5) en martes/jueves o equivalente con 48 h gap.
- Intercala Z3 de forma natural en las sesiones Z2 si el terreno lo exige (subidas cortas).

EVITAR:
- Sesiones donde Z2 y Z3 se mezclan sin control (salida de grupo sin estructura): define un límite de FC para la sesión.
- Tres sesiones consecutivas sin recovery (<Z1, 45 min) entre ellas.
- Sesiones Z4 el día antes del largo semanal.$$
),

-- ──────────────────────────────────────────────
-- 4. Joe Friel (Training Bible)
-- ──────────────────────────────────────────────
(
  'friel',
  'Joe Friel (Training Bible)',
  4,
  $$Periodización por fases bien definidas (base, desarrollo, pico, competición) con énfasis en calidades físicas progresivas.$$,
  $$El sistema de Joe Friel, expuesto en "The Triathlete's Training Bible" (1998, revisado 2016) y "The Cyclist's Training Bible", es probablemente el marco de planificación más utilizado por entrenadores y atletas amateur en el mundo anglosajón. Su base es una periodización lineal-progresiva donde cada fase entrena "calidades" físicas distintas de forma secuencial y acumulativa.

Friel define cinco calidades físicas básicas (resistencia aeróbica, fuerza muscular, velocidad/economía, potencia aeróbica y capacidad anaeróbica) y las asigna a fases específicas del año. La fase Base 1 establece la resistencia aeróbica con predominio de Z2 (Friel usa un sistema de 7 zonas, aquí mapeado a 5). La fase Build introduce entrenamiento de umbral (Z3-Z4). La fase Peak pone énfasis en la especificidad de carrera y reducción de volumen con aumento relativo de intensidad.

A diferencia de la polarizada, Friel no penaliza Z2: su "Pace Endurance" training (la mayoría del volumen de base) ocurre en una zona equivalente a Z2 elevada. La diferencia respecto al Sweet Spot es que la estructura de fases es más rígida y formal, con transiciones claras entre objetivos de cada fase.

El sistema Friel incluye una semana de recuperación cada cuarta semana (ciclo 3:1), una periodización anual explícita con períodos de preparación, competición y transición, y la importancia de los "limiter workouts" —entrenamientos específicos que atacan las debilidades del atleta.$$,

  ARRAY[
    $$Atleta que valora estructura formal y planificación anual completa desde el primer día$$,
    $$Triatletas y ciclistas de fondistas que entrenan 3-4 disciplinas en paralelo$$,
    $$Temporadas largas (+20 semanas) con múltiples eventos objetivo$$,
    $$Atleta que prefiere entrenar con pulsómetro y ritmo cardíaco más que con potenciómetro$$,
    $$Entrenadores que trabajan con grupos heterogéneos y necesitan un marco pedagógico común$$,
    $$Atleta con debilidades específicas identificadas que quiere un sistema de "limiter training"$$
  ]::text[],

  ARRAY[
    $$Atleta que busca máxima eficiencia en tiempo limitado (< 7 h/semana): el volumen Z2 es alto$$,
    $$Cuando se ha documentado que el atleta no progresa con volumen elevado de Z2 en base$$,
    $$Atleta de sprint o pruebas muy cortas donde la fase base larga en Z2 no transfiere$$,
    $$Contextos sin capacidad de medir FC o ritmo con precisión (el sistema Friel depende de zonas calibradas)$$
  ]::text[],

  ARRAY[
    $$Usa el test de lactato o el test de campo de Friel (30 min máximo sostenido) para calibrar las 7 zonas originales antes de mapear a las 5 zonas del sistema$$,
    $$Respeta la progresión de fases: no saltes de Base a Peak directamente aunque el atleta se sienta listo$$,
    $$Las semanas de recuperación (semana 4 de cada mes) son tan importantes como las de carga: es donde se consolidan las adaptaciones$$,
    $$Identifica los "limiters" del atleta en la primera sesión: si el limitante es la potencia, aumenta Z4-Z5 antes; si es resistencia, extiende base$$,
    $$Los bloques de fuerza muscular (Friel recomienda trabajo de fuerza en gym en base) potencian la eficiencia energética$$,
    $$Documenta la progresión de TSS semana a semana: Friel sugiere incrementos <10 % semanal en semanas de carga$$
  ]::text[],

  $$Tu entrenamiento sigue un libro de referencia mundial: construyes tu motor aeróbico despacio al principio (muchas horas en ritmo cómodo), luego añades fuerza y velocidad en la mitad de la temporada, y finalmente afinas para estar en tu mejor forma justo en tu carrera objetivo. Cada fase tiene un propósito claro y diferente.$$,

  $$El sistema Friel está respaldado por décadas de aplicación práctica con atletas de todos los niveles; Friel (1998, 2016) integra la teoría de periodización de Matveyev con la fisiología del ejercicio moderna, siendo ampliamente citado en literatura de entrenamiento de resistencia amateur y utilizado como referencia por la mayoría de certificaciones USAT y Triathlon England.$$,

  $$Eres el asistente de planificación de un entrenador de resistencia que usa la metodología de JOE FRIEL (Training Bible). Tus instrucciones son IMPERATIVAS.

DISTRIBUCIÓN OBJETIVO POR FASE:
- Base: 20 % Z1, 60 % Z2 (Pace Endurance / Aerobic Threshold), 12 % Z3, 5 % Z4, 3 % Z5
- Build: 15 % Z1, 45 % Z2, 20 % Z3, 13 % Z4, 7 % Z5
- Peak: 15 % Z1, 40 % Z2, 20 % Z3, 15 % Z4, 10 % Z5
- Race: 30 % Z1, 45 % Z2, 15 % Z3, 7 % Z4, 3 % Z5

REGLAS NO NEGOCIABLES:
1. En fase base, Z2 domina. No introducir sesiones Z4-Z5 antes de la semana 4 de build.
2. Máximo 2 sesiones de calidad (Z4-Z5) por semana. En base, máximo 1 sesión en Z3.
3. Recovery mínimo entre sesiones Z4-Z5: 48 horas.
4. Ciclo de carga obligatorio: 3 semanas de carga + 1 semana de recuperación (reducir TSS 30-35 %).
5. Semana de pico (peak week) debe incluir al menos 1 sesión de ritmo de carrera específico.

CUANDO DISEÑES UNA SEMANA (BASE):
- 3-4 sesiones en Z2 de 60-120 min + 1 sesión larga Z1-Z2 (2-3 h).
- No más de 1 sesión en Z3 (tempo corto 20-30 min) si el atleta ya tiene base.
- Lunes: descanso o recuperación activa Z1.

CUANDO DISEÑES UNA SEMANA (BUILD/PEAK):
- 2 sesiones de calidad (umbral Z4 o potencia Z5) en martes/jueves.
- Largo semanal el fin de semana en Z1-Z2 con posible "brick" para triatletas.
- Z2 sigue dominando el tiempo total aunque ya no es el único foco.

EVITAR:
- Sesiones Z4 en fase base (son un error de sistema en la metodología Friel).
- Aumentar volumen de Z3-Z4 sin completar al menos 8 semanas de base en Z2.
- Sesiones de calidad el día después del largo semanal.$$
),

-- ──────────────────────────────────────────────
-- 5. Bloques Issurin
-- ──────────────────────────────────────────────
(
  'block_issurin',
  'Por bloques (Issurin)',
  5,
  $$Concentra capacidades físicas en bloques de 2-4 semanas de alta especialización, seguidos de bloques de transmisión y realización.$$,
  $$La periodización por bloques, desarrollada sistemáticamente por Vladimir Issurin (Block Periodization, 2008, 2016) y con raíces en la escuela soviética de periodización, surge como respuesta a las limitaciones de la periodización lineal clásica en atletas de alto rendimiento que compiten múltiples veces al año. Su premisa fundamental es que desarrollar múltiples capacidades físicas simultáneamente produce interferencia entre adaptaciones, y que la concentración en pocas capacidades por bloque maximiza la supercompensación específica.

Un macrociclo tipo Issurin se compone de tres tipos de mesociclos encadenados:
- Bloque de Acumulación (3-6 semanas): desarrolla capacidades básicas como resistencia aeróbica y fuerza resistencia. Volumen muy alto, intensidad baja-media.
- Bloque de Transmutación (2-4 semanas): convierte las capacidades básicas en específicas del deporte. Volumen moderado, intensidad alta (Z4-Z5).
- Bloque de Realización (1-2 semanas): optimiza el rendimiento competitivo específico. Volumen bajo, intensidad máxima, simulaciones de carrera.

Este sistema es radicalmente diferente a la periodización ondulatoria porque NO intenta mantener todas las capacidades a la vez: acepta que algunas decaigan temporalmente mientras otras se desarrollan, contando con que el "residual de entrenamiento" (el tiempo que tarda una capacidad en degradarse) mantenga el nivel base.

Se diferencia de Friel en que los bloques son más cortos, más concentrados y con mayor especificidad por bloque.$$,

  ARRAY[
    $$Atleta avanzado con 3+ años de entrenamiento estructurado que ha agotado los beneficios de la periodización lineal$$,
    $$Calendario con múltiples picos de forma requeridos en el año (2-3 eventos objetivo A)$$,
    $$Atleta que responde bien a estímulos concentrados y tiene buena capacidad de recuperación$$,
    $$Cuando la periodización lineal produce estancamiento ("plateau") repetido después de 2+ temporadas$$,
    $$Atleta con tiempo para bloques de 10-12 h/semana en fase de acumulación$$,
    $$Contextos de periodización inversa de invierno (bloques de fuerza antes de resistencia)$$
  ]::text[],

  ARRAY[
    $$Atleta principiante o intermedio: necesita desarrollar múltiples capacidades base simultáneamente$$,
    $$Cuando el calendario tiene un solo evento objetivo al año (la lineal o polarizada es más eficiente)$$,
    $$Atleta con limitaciones de recuperación severas (los bloques de acumulación son muy exigentes)$$,
    $$Cuando no hay posibilidad de respetar los bloques mínimos de 3 semanas por interrupciones laborales o viajes$$,
    $$Atleta que no tolera bien la reducción temporal de una capacidad (ej. perder velocidad durante acumulación)$$
  ]::text[],

  ARRAY[
    $$Planifica el año comenzando desde los eventos objetivo A y trabajando hacia atrás: cada evento necesita un bloque de realización de 1-2 semanas$$,
    $$En el bloque de acumulación, el volumen debe ser el más alto del año: si el atleta no puede manejar 3 semanas de carga alta, acorta el bloque a 2 semanas$$,
    $$La transición entre bloques debe ser gradual: la última semana de acumulación baja el volumen 25 % antes de comenzar transmutación$$,
    $$Usa el concepto de "residual de entrenamiento" de Issurin: la resistencia aeróbica dura 25-35 días, la potencia anaeróbica solo 5-18 días; planifica según estos residuos$$,
    $$Documenta bien qué capacidades se trabajan en cada bloque y comunícalo al atleta para que entienda por qué "parece" que pierde velocidad en acumulación$$,
    $$Incluye 1 sesión de mantenimiento de la capacidad no-dominante por semana para evitar pérdida excesiva$$
  ]::text[],

  $$Cada mes aproximadamente vas a concentrarte en un tipo de esfuerzo diferente: un mes haces mucho volumen fácil para construir tu motor, el siguiente mes haces mucho trabajo intenso para convertir esa base en potencia, y la semana antes de tu carrera afinas todo para estar al 100 %. Es como construir una casa: primero los cimientos, luego las paredes, luego el acabado.$$,

  $$Issurin (2008, "Block Periodization", Ultimate Athlete Concepts; 2016, "Block Periodization 2") sintetiza décadas de investigación y práctica de la escuela soviética y post-soviética, documentando superioridad de la concentración de cargas sobre la distribución paralela en atletas de alto rendimiento, con estudios en deportes de resistencia, fuerza y combate.$$,

  $$Eres el asistente de planificación de un entrenador de resistencia que usa la metodología de BLOQUES (ISSURIN). Tus instrucciones son IMPERATIVAS.

DISTRIBUCIÓN OBJETIVO POR BLOQUE/FASE:
- Acumulación (Base): 45 % Z1, 35 % Z2, 10 % Z3, 7 % Z4, 3 % Z5 — VOLUMEN MÁXIMO
- Transmutación (Build): 30 % Z1, 25 % Z2, 15 % Z3, 20 % Z4, 10 % Z5 — INTENSIDAD ALTA
- Realización (Peak): 25 % Z1, 20 % Z2, 10 % Z3, 25 % Z4, 20 % Z5 — ESPECIFICIDAD MÁXIMA
- Race: 40 % Z1, 25 % Z2, 15 % Z3, 12 % Z4, 8 % Z5 — ACTIVACIÓN PRE-CARRERA

REGLAS NO NEGOCIABLES:
1. En acumulación: máximo 1 sesión de calidad (Z4-Z5) por semana. El foco es VOLUMEN.
2. En transmutación: máximo 2-3 sesiones de calidad por semana. El volumen baja 20-25 % vs acumulación.
3. En realización: máximo 2 sesiones de calidad muy cortas (activadores); foco en especificidad.
4. Recovery mínimo entre sesiones Z4-Z5: 48 horas en todos los bloques.
5. No mezclar objetivos de bloque: si estás en acumulación, no añadir sesiones de potencia anaeróbica "porque el atleta se siente bien".

CUANDO DISEÑES UNA SEMANA (ACUMULACIÓN):
- Prioriza volumen: 1 sesión larga (3-4 h Z1), 2-3 sesiones Z2 de 90 min, 1 sesión Z4 corta de mantenimiento.
- TSS objetivo: 500-800 (el más alto del año en este bloque).
- No reducir volumen salvo semana de recuperación programada.

CUANDO DISEÑES UNA SEMANA (TRANSMUTACIÓN):
- 2 sesiones de calidad: umbral largo (3×15 min Z4) + intervalos vo2max (5×4 min Z5).
- Volumen total reducido 20 % vs acumulación.
- 1 sesión larga Z1 (2-2.5 h máximo).

CUANDO DISEÑES UNA SEMANA (REALIZACIÓN):
- 1-2 activadores cortos (2×6 min Z4, o 3×2 min Z5).
- Rest dominante: 60-70 % del tiempo en Z1 muy suave.
- Simulación de ritmo de carrera 1 vez si el evento es <2 h.

EVITAR:
- Aumentar intensidad durante el bloque de acumulación aunque el atleta se "aburra" de ir suave.
- Pasar directamente de realización a acumulación sin semana de transición de 5-7 días.
- Sesiones Z5 largas (>20 min acumulados Z5) en la semana previa a un evento importante.$$
),

-- ──────────────────────────────────────────────
-- 6. Lineal Matveyev
-- ──────────────────────────────────────────────
(
  'linear_matveyev',
  'Lineal clásica (Matveyev)',
  6,
  $$Progresión clásica de alto volumen a alta intensidad a lo largo de toda la temporada, con reducción gradual hacia la competición.$$,
  $$La periodización lineal clásica, sistematizada por el científico soviético Lev Matveyev en los años 60 y publicada en "Fundamentals of Sports Training" (1977), es el modelo original a partir del cual derivan prácticamente todos los sistemas de periodización modernos. Su principio es simple y poderoso: al comienzo de la temporada se maximiza el volumen a intensidades bajas para construir la base fisiológica; progresivamente el volumen baja mientras la intensidad sube, culminando en el pico de forma en la competición principal.

Matveyev identificó tres períodos fundamentales: preparatorio general (alto volumen, baja intensidad), preparatorio especial (volumen medio, intensidad media-alta) y competición (bajo volumen, alta intensidad específica). Esta progresión respeta los principios de supercompensación y especificidad progresiva.

El modelo ha sido criticado por su rigidez (un solo pico de forma al año, dificultad para múltiples competiciones) y por la duración excesiva de las fases de baja intensidad para atletas ya entrenados. Sin embargo, para atletas que construyen forma desde cero cada temporada —especialmente en ciclismo recreativo, atletismo amateur o deportes de temporada única— sigue siendo un modelo eficaz y fácil de comunicar.

Se diferencia de los bloques Issurin en que el volumen e intensidad cambian gradualmente en toda la temporada, no por bloques concentrados. Se diferencia de la polarizada en que la fase de base incluye más Z2 que Z1 pura.$$,

  ARRAY[
    $$Atleta con un único evento objetivo grande al año (gran fondo, maratón, Ironman)$$,
    $$Principiante avanzado o intermedio que necesita un marco claro y progresivo$$,
    $$Deporte de temporada única con off-season definido (ciclismo de carretera, atletismo pista)$$,
    $$Atleta que viene de un descanso largo (>6 semanas) y necesita reconstruir desde cero$$,
    $$Cuando la sencillez y predictibilidad del plan son prioritarias (atletismo con entrenador novel)$$,
    $$Temporadas de 20-30 semanas donde hay tiempo suficiente para la progresión gradual$$
  ]::text[],

  ARRAY[
    $$Atleta con múltiples eventos objetivo distribuidos en el año: la lineal solo produce un pico de forma$$,
    $$Atleta de alto rendimiento que ya optimizó la lineal 3+ temporadas: necesita variación de estímulo$$,
    $$Calendario con competición importante antes de la semana 12: la lineal necesita más tiempo de base$$,
    $$Atleta que se aburre con la monotonía del volumen alto en base (riesgo de abandono del plan)$$
  ]::text[],

  ARRAY[
    $$Comunica al atleta al inicio de temporada que las primeras 8 semanas "parecerán lentas" pero son la inversión que paga en la competición$$,
    $$Usa la regla del 10 % de Matveyev: no aumentes el volumen semanal más de un 10 % respecto a la semana anterior$$,
    $$La transición de base a build debe ser gradual: primero reduce volumen 15 %, luego añade intensidad$$,
    $$Incluye pruebas de control cada 4-6 semanas (test de 20 min, contrarreloj 10 km) para verificar que la progresión está funcionando$$,
    $$El período de tapering (reducción pre-competición) debe durar 2-3 semanas: recortar volumen 40 % manteniendo algunos estímulos de intensidad$$,
    $$Planifica 1-2 competiciones de preparación ("B races") en las semanas 14-16 para testar el estado de forma$$
  ]::text[],

  $$Sigues el método clásico más probado de la historia del deporte: empiezas la temporada haciendo mucho volumen tranquilo para construir tu motor, luego poco a poco vas añadiendo más intensidad y reduciendo las horas totales, y llegas a tu carrera en el mejor momento. Es una progresión natural que tu cuerpo entiende bien.$$,

  $$Matveyev (1977, "Fundamentals of Sports Training", Fizkultura i Sport, Moscú) estableció el modelo de periodización lineal que durante décadas fue el estándar en el deporte soviético y olímpico, documentando los principios de supercompensación y especificidad progresiva que siguen siendo válidos en deportes de temporada única con atletas en construcción de base.$$,

  $$Eres el asistente de planificación de un entrenador de resistencia que usa la metodología LINEAL CLÁSICA (MATVEYEV). Tus instrucciones son IMPERATIVAS.

DISTRIBUCIÓN OBJETIVO POR FASE:
- Base: 65 % Z1, 25 % Z2, 6 % Z3, 3 % Z4, 1 % Z5 — VOLUMEN MÁXIMO, INTENSIDAD MÍNIMA
- Build: 55 % Z1, 20 % Z2, 13 % Z3, 8 % Z4, 4 % Z5 — TRANSICIÓN GRADUAL
- Peak: 50 % Z1, 17 % Z2, 10 % Z3, 13 % Z4, 10 % Z5 — INTENSIDAD SUBE, VOLUMEN BAJA
- Race: 55 % Z1, 15 % Z2, 8 % Z3, 8 % Z4, 14 % Z5 — ESPECÍFICO + ACTIVADORES

REGLAS NO NEGOCIABLES:
1. En base: máximo 1 sesión en Z3 por semana y cero sesiones Z4-Z5 hasta semana 6.
2. En build: máximo 2 sesiones de calidad (Z3-Z4) por semana. Introducir Z5 solo a partir de semana 4 de build.
3. Recovery mínimo entre sesiones Z4-Z5: 48 horas en todas las fases.
4. Regla del 10 %: incremento de volumen semanal nunca superior al 10 % en fases de carga.
5. Tapering obligatorio: semanas -3 y -2 antes del evento objetivo, reducir TSS 40 % y 25 % respectivamente.

CUANDO DISEÑES UNA SEMANA (BASE):
- Sesiones largas dominantes: 3-5 sesiones de 60-150 min en Z1 puro.
- 1 sesión ligeramente más dura (Z2 elevado o Z3 corto 20 min) como "estímulo de umbral básico".
- Ninguna sesión con intervalos Z4-Z5 hasta semana 7 de base como mínimo.
- TSS objetivo elevado: 500-750 semanal.

CUANDO DISEÑES UNA SEMANA (BUILD):
- Introduce intervalos de umbral progresivamente: semana 1 = 2×15 min Z3; semana 3 = 2×20 min Z4.
- Volumen total baja 15-20 % respecto a pico de base.
- Mantén 1 sesión larga semanal pero acortarla a 2-2.5 h.

CUANDO DISEÑES UNA SEMANA (PEAK):
- 2 sesiones de calidad de alta intensidad (Z4-Z5): intervalos cortos y potentes.
- Volumen total en su mínimo: 60-70 % del máximo de base.
- 1 sesión de ritmo de carrera específico (simulación de condiciones del evento).

EVITAR:
- Introducir series Z4-Z5 antes de completar al menos 6 semanas de base.
- Aumentar volumen Y intensidad simultáneamente en la misma semana.
- Semanas de carga sin la correspondiente semana de recuperación cada 3-4 semanas.
- En tapering, eliminar toda la intensidad: mantener 1-2 activadores cortos por semana.$$
)
on conflict (code) do nothing;


-- ============================================================
-- 2. Zone templates (6 methodologies × 4 phases × 5 zones = 120 rows)
-- ============================================================
insert into public.methodology_zone_templates (methodology_id, phase_code, zone_code, target_pct)
values
  -- ── Polarizada 80/20 ──────────────────────────────────────
  ((select id from public.training_methodologies where code='polarized_80_20'), 'base',  'Z1', 72.00),
  ((select id from public.training_methodologies where code='polarized_80_20'), 'base',  'Z2', 12.00),
  ((select id from public.training_methodologies where code='polarized_80_20'), 'base',  'Z3',  6.00),
  ((select id from public.training_methodologies where code='polarized_80_20'), 'base',  'Z4',  4.00),
  ((select id from public.training_methodologies where code='polarized_80_20'), 'base',  'Z5',  6.00),

  ((select id from public.training_methodologies where code='polarized_80_20'), 'build', 'Z1', 67.00),
  ((select id from public.training_methodologies where code='polarized_80_20'), 'build', 'Z2',  7.00),
  ((select id from public.training_methodologies where code='polarized_80_20'), 'build', 'Z3',  6.00),
  ((select id from public.training_methodologies where code='polarized_80_20'), 'build', 'Z4', 10.00),
  ((select id from public.training_methodologies where code='polarized_80_20'), 'build', 'Z5', 10.00),

  ((select id from public.training_methodologies where code='polarized_80_20'), 'peak',  'Z1', 67.00),
  ((select id from public.training_methodologies where code='polarized_80_20'), 'peak',  'Z2',  4.00),
  ((select id from public.training_methodologies where code='polarized_80_20'), 'peak',  'Z3',  4.00),
  ((select id from public.training_methodologies where code='polarized_80_20'), 'peak',  'Z4',  9.00),
  ((select id from public.training_methodologies where code='polarized_80_20'), 'peak',  'Z5', 16.00),

  ((select id from public.training_methodologies where code='polarized_80_20'), 'race',  'Z1', 75.00),
  ((select id from public.training_methodologies where code='polarized_80_20'), 'race',  'Z2',  3.00),
  ((select id from public.training_methodologies where code='polarized_80_20'), 'race',  'Z3',  2.00),
  ((select id from public.training_methodologies where code='polarized_80_20'), 'race',  'Z4',  6.00),
  ((select id from public.training_methodologies where code='polarized_80_20'), 'race',  'Z5', 14.00),

  -- ── Sweet Spot / Umbral ──────────────────────────────────
  ((select id from public.training_methodologies where code='threshold_sweet_spot'), 'base',  'Z1', 20.00),
  ((select id from public.training_methodologies where code='threshold_sweet_spot'), 'base',  'Z2', 35.00),
  ((select id from public.training_methodologies where code='threshold_sweet_spot'), 'base',  'Z3', 35.00),
  ((select id from public.training_methodologies where code='threshold_sweet_spot'), 'base',  'Z4',  8.00),
  ((select id from public.training_methodologies where code='threshold_sweet_spot'), 'base',  'Z5',  2.00),

  ((select id from public.training_methodologies where code='threshold_sweet_spot'), 'build', 'Z1', 20.00),
  ((select id from public.training_methodologies where code='threshold_sweet_spot'), 'build', 'Z2', 30.00),
  ((select id from public.training_methodologies where code='threshold_sweet_spot'), 'build', 'Z3', 25.00),
  ((select id from public.training_methodologies where code='threshold_sweet_spot'), 'build', 'Z4', 15.00),
  ((select id from public.training_methodologies where code='threshold_sweet_spot'), 'build', 'Z5', 10.00),

  ((select id from public.training_methodologies where code='threshold_sweet_spot'), 'peak',  'Z1', 25.00),
  ((select id from public.training_methodologies where code='threshold_sweet_spot'), 'peak',  'Z2', 30.00),
  ((select id from public.training_methodologies where code='threshold_sweet_spot'), 'peak',  'Z3', 20.00),
  ((select id from public.training_methodologies where code='threshold_sweet_spot'), 'peak',  'Z4', 15.00),
  ((select id from public.training_methodologies where code='threshold_sweet_spot'), 'peak',  'Z5', 10.00),

  ((select id from public.training_methodologies where code='threshold_sweet_spot'), 'race',  'Z1', 35.00),
  ((select id from public.training_methodologies where code='threshold_sweet_spot'), 'race',  'Z2', 30.00),
  ((select id from public.training_methodologies where code='threshold_sweet_spot'), 'race',  'Z3', 15.00),
  ((select id from public.training_methodologies where code='threshold_sweet_spot'), 'race',  'Z4', 10.00),
  ((select id from public.training_methodologies where code='threshold_sweet_spot'), 'race',  'Z5', 10.00),

  -- ── Piramidal ────────────────────────────────────────────
  ((select id from public.training_methodologies where code='pyramidal'), 'base',  'Z1', 48.00),
  ((select id from public.training_methodologies where code='pyramidal'), 'base',  'Z2', 32.00),
  ((select id from public.training_methodologies where code='pyramidal'), 'base',  'Z3', 10.00),
  ((select id from public.training_methodologies where code='pyramidal'), 'base',  'Z4',  7.00),
  ((select id from public.training_methodologies where code='pyramidal'), 'base',  'Z5',  3.00),

  ((select id from public.training_methodologies where code='pyramidal'), 'build', 'Z1', 42.00),
  ((select id from public.training_methodologies where code='pyramidal'), 'build', 'Z2', 28.00),
  ((select id from public.training_methodologies where code='pyramidal'), 'build', 'Z3', 14.00),
  ((select id from public.training_methodologies where code='pyramidal'), 'build', 'Z4', 10.00),
  ((select id from public.training_methodologies where code='pyramidal'), 'build', 'Z5',  6.00),

  ((select id from public.training_methodologies where code='pyramidal'), 'peak',  'Z1', 38.00),
  ((select id from public.training_methodologies where code='pyramidal'), 'peak',  'Z2', 26.00),
  ((select id from public.training_methodologies where code='pyramidal'), 'peak',  'Z3', 14.00),
  ((select id from public.training_methodologies where code='pyramidal'), 'peak',  'Z4', 12.00),
  ((select id from public.training_methodologies where code='pyramidal'), 'peak',  'Z5', 10.00),

  ((select id from public.training_methodologies where code='pyramidal'), 'race',  'Z1', 45.00),
  ((select id from public.training_methodologies where code='pyramidal'), 'race',  'Z2', 30.00),
  ((select id from public.training_methodologies where code='pyramidal'), 'race',  'Z3', 12.00),
  ((select id from public.training_methodologies where code='pyramidal'), 'race',  'Z4',  8.00),
  ((select id from public.training_methodologies where code='pyramidal'), 'race',  'Z5',  5.00),

  -- ── Joe Friel ────────────────────────────────────────────
  ((select id from public.training_methodologies where code='friel'), 'base',  'Z1', 20.00),
  ((select id from public.training_methodologies where code='friel'), 'base',  'Z2', 60.00),
  ((select id from public.training_methodologies where code='friel'), 'base',  'Z3', 12.00),
  ((select id from public.training_methodologies where code='friel'), 'base',  'Z4',  5.00),
  ((select id from public.training_methodologies where code='friel'), 'base',  'Z5',  3.00),

  ((select id from public.training_methodologies where code='friel'), 'build', 'Z1', 15.00),
  ((select id from public.training_methodologies where code='friel'), 'build', 'Z2', 45.00),
  ((select id from public.training_methodologies where code='friel'), 'build', 'Z3', 20.00),
  ((select id from public.training_methodologies where code='friel'), 'build', 'Z4', 13.00),
  ((select id from public.training_methodologies where code='friel'), 'build', 'Z5',  7.00),

  ((select id from public.training_methodologies where code='friel'), 'peak',  'Z1', 15.00),
  ((select id from public.training_methodologies where code='friel'), 'peak',  'Z2', 40.00),
  ((select id from public.training_methodologies where code='friel'), 'peak',  'Z3', 20.00),
  ((select id from public.training_methodologies where code='friel'), 'peak',  'Z4', 15.00),
  ((select id from public.training_methodologies where code='friel'), 'peak',  'Z5', 10.00),

  ((select id from public.training_methodologies where code='friel'), 'race',  'Z1', 30.00),
  ((select id from public.training_methodologies where code='friel'), 'race',  'Z2', 45.00),
  ((select id from public.training_methodologies where code='friel'), 'race',  'Z3', 15.00),
  ((select id from public.training_methodologies where code='friel'), 'race',  'Z4',  7.00),
  ((select id from public.training_methodologies where code='friel'), 'race',  'Z5',  3.00),

  -- ── Bloques Issurin ──────────────────────────────────────
  ((select id from public.training_methodologies where code='block_issurin'), 'base',  'Z1', 45.00),
  ((select id from public.training_methodologies where code='block_issurin'), 'base',  'Z2', 35.00),
  ((select id from public.training_methodologies where code='block_issurin'), 'base',  'Z3', 10.00),
  ((select id from public.training_methodologies where code='block_issurin'), 'base',  'Z4',  7.00),
  ((select id from public.training_methodologies where code='block_issurin'), 'base',  'Z5',  3.00),

  ((select id from public.training_methodologies where code='block_issurin'), 'build', 'Z1', 30.00),
  ((select id from public.training_methodologies where code='block_issurin'), 'build', 'Z2', 25.00),
  ((select id from public.training_methodologies where code='block_issurin'), 'build', 'Z3', 15.00),
  ((select id from public.training_methodologies where code='block_issurin'), 'build', 'Z4', 20.00),
  ((select id from public.training_methodologies where code='block_issurin'), 'build', 'Z5', 10.00),

  ((select id from public.training_methodologies where code='block_issurin'), 'peak',  'Z1', 25.00),
  ((select id from public.training_methodologies where code='block_issurin'), 'peak',  'Z2', 20.00),
  ((select id from public.training_methodologies where code='block_issurin'), 'peak',  'Z3', 10.00),
  ((select id from public.training_methodologies where code='block_issurin'), 'peak',  'Z4', 25.00),
  ((select id from public.training_methodologies where code='block_issurin'), 'peak',  'Z5', 20.00),

  ((select id from public.training_methodologies where code='block_issurin'), 'race',  'Z1', 40.00),
  ((select id from public.training_methodologies where code='block_issurin'), 'race',  'Z2', 25.00),
  ((select id from public.training_methodologies where code='block_issurin'), 'race',  'Z3', 15.00),
  ((select id from public.training_methodologies where code='block_issurin'), 'race',  'Z4', 12.00),
  ((select id from public.training_methodologies where code='block_issurin'), 'race',  'Z5',  8.00),

  -- ── Lineal Matveyev ──────────────────────────────────────
  ((select id from public.training_methodologies where code='linear_matveyev'), 'base',  'Z1', 65.00),
  ((select id from public.training_methodologies where code='linear_matveyev'), 'base',  'Z2', 25.00),
  ((select id from public.training_methodologies where code='linear_matveyev'), 'base',  'Z3',  6.00),
  ((select id from public.training_methodologies where code='linear_matveyev'), 'base',  'Z4',  3.00),
  ((select id from public.training_methodologies where code='linear_matveyev'), 'base',  'Z5',  1.00),

  ((select id from public.training_methodologies where code='linear_matveyev'), 'build', 'Z1', 55.00),
  ((select id from public.training_methodologies where code='linear_matveyev'), 'build', 'Z2', 20.00),
  ((select id from public.training_methodologies where code='linear_matveyev'), 'build', 'Z3', 13.00),
  ((select id from public.training_methodologies where code='linear_matveyev'), 'build', 'Z4',  8.00),
  ((select id from public.training_methodologies where code='linear_matveyev'), 'build', 'Z5',  4.00),

  ((select id from public.training_methodologies where code='linear_matveyev'), 'peak',  'Z1', 50.00),
  ((select id from public.training_methodologies where code='linear_matveyev'), 'peak',  'Z2', 17.00),
  ((select id from public.training_methodologies where code='linear_matveyev'), 'peak',  'Z3', 10.00),
  ((select id from public.training_methodologies where code='linear_matveyev'), 'peak',  'Z4', 13.00),
  ((select id from public.training_methodologies where code='linear_matveyev'), 'peak',  'Z5', 10.00),

  ((select id from public.training_methodologies where code='linear_matveyev'), 'race',  'Z1', 55.00),
  ((select id from public.training_methodologies where code='linear_matveyev'), 'race',  'Z2', 15.00),
  ((select id from public.training_methodologies where code='linear_matveyev'), 'race',  'Z3',  8.00),
  ((select id from public.training_methodologies where code='linear_matveyev'), 'race',  'Z4',  8.00),
  ((select id from public.training_methodologies where code='linear_matveyev'), 'race',  'Z5', 14.00)

on conflict (methodology_id, phase_code, zone_code) do nothing;


-- ============================================================
-- 3. Phase guidance (6 methodologies × 4 phases = 24 rows)
-- ============================================================
insert into public.methodology_phase_guidance (
  methodology_id, phase_code,
  phase_focus, ai_guidance,
  weekly_pattern, warnings,
  tss_weekly_min, tss_weekly_max
)
values

  -- ── Polarizada 80/20 ─ BASE ───────────────────────────────
  (
    (select id from public.training_methodologies where code='polarized_80_20'),
    'base',
    $$Construir la base aeróbica con volumen elevado en Z1 e introducir los primeros intervalos de alta intensidad cortos.$$,
    $$FASE BASE — POLARIZADA 80/20. El objetivo central es la acumulación de volumen aeróbico de calidad en Z1 (<75 % FCmax). La distribución objetivo es 80 % Z1-Z2 / 20 % Z4-Z5. Minimiza Z3 a menos del 6 % del total.

SESIONES CLAVE QUE NO PUEDEN FALTAR:
1. Largo aeróbico semanal: 2.5-3 h en Z1 puro (sábado o domingo). Sin finalizar con series.
2. Sesión HIT 1: 5-6 × 4 min en Z5 con recuperación 3-4 min Z1. Martes.
3. Sesión HIT 2: 4 × 8 min en Z4 con recuperación 4 min Z1. Jueves.
4. Sesiones de relleno: Z1 60-90 min sin estructura (lunes, miércoles, viernes).

DISTRIBUCIÓN TSS: largo 90-110 TSS; HIT1 60-80 TSS; HIT2 60-75 TSS; relleno 30-40 TSS c/u.
TOTAL OBJETIVO: 300-450 TSS semanal.

En las primeras 3 semanas, limita a 1 sola sesión HIT (elimina HIT2). Introduce la segunda HIT en semana 4 si el atleta mantiene HRV estable.$$,
    $$L:off | M:Z5 5×4min+Z1 60min | X:Z1 90min | J:Z4 4×8min+Z1 45min | V:Z1 60min | S:Z1 long 2.5h | D:Z1 75min$$,
    ARRAY[
      $$No programar dos sesiones Z4-Z5 con menos de 48 h de recovery entre ellas$$,
      $$El largo en Z1 no puede terminar con series; si el atleta quiere más intensidad, añadir una sesión HIT separada$$,
      $$Si HRV cae >10 % respecto a la media de 7 días, eliminar la sesión HIT de esa semana$$
    ]::text[],
    300, 450
  ),

  -- ── Polarizada 80/20 ─ BUILD ──────────────────────────────
  (
    (select id from public.training_methodologies where code='polarized_80_20'),
    'build',
    $$Aumentar la capacidad de trabajo en alta intensidad manteniendo la base aeróbica; transición de Z5 corto a Z4 largo.$$,
    $$FASE BUILD — POLARIZADA 80/20. El foco se desplaza hacia intervalos más largos en Z4 (umbral) y mayor densidad de los HIT. La distribución sube a 74 % Z1 / 19 % Z4-Z5 / 7 % Z2.

SESIONES CLAVE QUE NO PUEDEN FALTAR:
1. Largo aeróbico: 2.5-3.5 h en Z1 (fin de semana).
2. Sesión HIT de umbral: 3 × 10-12 min en Z4, recuperación 5 min Z1. Martes.
3. Sesión HIT de potencia: 6 × 3 min en Z5, recuperación 3 min Z1. Jueves.
4. Sesiones de relleno Z1: 60-75 min.

DISTRIBUCIÓN TSS: largo 110-140 TSS; HIT umbral 90-110 TSS; HIT potencia 70-90 TSS; relleno 35-45 TSS.
TOTAL OBJETIVO: 450-600 TSS semanal.

Progresión de volume: aumentar TSS máximo 5 % semanal en semanas de carga; semana 4 de cada mes: reducir 30 %.$$,
    $$L:off | M:Z4 3×10min+Z1 50min | X:Z1 75min | J:Z5 6×3min+Z1 50min | V:Z1 60min | S:Z1 long 3h | D:Z1 75min$$,
    ARRAY[
      $$No agendar las dos sesiones HIT con menos de 48 h; si la semana tiene carrera B, eliminar uno de los HIT$$,
      $$Larga aeróbica el día siguiente a HIT compromete la adaptación: mantener al menos 1 día Z1 corto entre HIT y largo$$,
      $$Si el rendimiento en intervalos Z4 baja >5 % respecto a la sesión anterior, postponer la sesión HIT 24 h$$
    ]::text[],
    450, 600
  ),

  -- ── Polarizada 80/20 ─ PEAK ───────────────────────────────
  (
    (select id from public.training_methodologies where code='polarized_80_20'),
    'peak',
    $$Afinar la forma competitiva: acortar duración de intervalos, aumentar intensidad relativa, reducir volumen total.$$,
    $$FASE PEAK — POLARIZADA 80/20. Reducción de volumen total (10-15 %) con aumento de la fracción Z4-Z5 al 25 %. Los intervalos se vuelven más cortos y rápidos.

SESIONES CLAVE QUE NO PUEDEN FALTAR:
1. Largo aeróbico más corto: 2-2.5 h en Z1.
2. Sesión HIT de potencia pico: 8-10 × 1-1.5 min en Z5+ con recuperación completa (3-4 min). Martes.
3. Sesión de ritmo de carrera: 20-30 min a intensidad de competición (Z4-Z5 según duración del evento). Jueves.
4. Activadores cortos: 2 sesiones Z1 de 45-60 min.

DISTRIBUCIÓN TSS: largo 90-110 TSS; HIT potencia 75-90 TSS; ritmo carrera 80-100 TSS.
TOTAL OBJETIVO: 500-650 TSS semanal (semana carga); 300-400 en semana precarrera.

Última semana antes del evento: reducir al 50 % del TSS pico, mantener solo 2 activadores cortos.$$,
    $$L:off | M:Z5 8×1.5min+Z1 45min | X:Z1 45min | J:ritmo carrera 25min+Z1 30min | V:off | S:Z1 2h | D:Z1 60min$$,
    ARRAY[
      $$No realizar sesión HIT intensa dentro de los 4 días previos al evento objetivo$$,
      $$Evitar el largo semanal >2.5 h en peak; el objetivo es agudeza, no volumen$$,
      $$Si el atleta se siente fatigado en la primera semana de peak, extender la recuperación 1 semana antes de entrar en modo agudo$$
    ]::text[],
    500, 650
  ),

  -- ── Polarizada 80/20 ─ RACE ───────────────────────────────
  (
    (select id from public.training_methodologies where code='polarized_80_20'),
    'race',
    $$Semana de competición: activación neuromuscular, descanso prioritario, preparación mental y logística.$$,
    $$FASE RACE — POLARIZADA 80/20. Semana de competición. TSS total bajo (200-350), foco en calidad de activación y frescura.

SESIONES CLAVE:
1. Activador 1 (lunes o martes según día de carrera): 45-60 min Z1 con 4-6 × 30 seg a Z5 máximo, recuperación completa. Mantiene la activación neuromuscular sin fatiga.
2. Sesión Z1 tranquila 2-3 días antes de carrera: 45 min muy suave, confirmar sensaciones.
3. Día previo a carrera: 20-30 min Z1 muy suave o descanso.

DISTRIBUCIÓN TSS: activador 40-55 TSS; sesiones Z1 20-30 TSS c/u; carrera: no contar en planificación.

NO programar sesiones largas ni HIT en la semana de carrera salvo el activador inicial. Priorizar sueño y nutrición sobre entrenamiento.$$,
    $$L:Z1 45min+6×30seg Z5 | M:off | X:Z1 40min | J:off | V:Z1 25min suave | S:CARRERA | D:off$$,
    ARRAY[
      $$No realizar el activador con menos de 36 h antes del evento; la fatiga aguda no se disipa en menos tiempo$$,
      $$Evitar sesiones nuevas o inusuales la semana de carrera: solo patrones conocidos por el atleta$$,
      $$Si el evento es multi-día (stage race), aplicar este patrón solo en el primer día; los siguientes dependen de recuperación$$
    ]::text[],
    200, 350
  ),

  -- ── Sweet Spot ─ BASE ─────────────────────────────────────
  (
    (select id from public.training_methodologies where code='threshold_sweet_spot'),
    'base',
    $$Construir la tolerancia al Sweet Spot (88-95 % FTP) con progresión de volumen sostenido en Z2-Z3.$$,
    $$FASE BASE — SWEET SPOT. El eje de la semana son 2 sesiones Sweet Spot (Z3) que acumulan 60-90 minutos en esa zona. Se complementa con sesiones de base aeróbica Z1-Z2.

SESIONES CLAVE QUE NO PUEDEN FALTAR:
1. Sesión SS principal: 3 × 15 min Z3, recuperación 5 min Z1. Miércoles.
2. Sesión SS secundaria: 2 × 20 min Z3, recuperación 7 min Z1. Sábado.
3. Largo aeróbico Z1-Z2: 2-2.5 h. Domingo.
4. Recuperación activa Z1: 45-60 min. Lunes y viernes.

DISTRIBUCIÓN TSS: SS principal 70-90 TSS; SS secundaria 80-100 TSS; largo 100-120 TSS; recovery 25-35 TSS.
TOTAL OBJETIVO: 450-650 TSS semanal.

Ciclo 3:1 (3 semanas carga + 1 recovery). En semana de recovery, eliminar SS secundaria y acortar SS principal a 2×10 min.$$,
    $$L:Z1 45min | M:Z2 75min | X:SS 3×15min+Z1 30min | J:Z1 60min | V:Z1 45min | S:SS 2×20min+Z1 20min | D:Z1-Z2 2h$$,
    ARRAY[
      $$No programar sesión SS el día después del largo si el largo fue >2.5 h$$,
      $$Verificar que el FTP está actualizado antes de cada bloque de 4 semanas; zonas incorrectas invalidan el estímulo$$,
      $$Si el "descoupling" (deriva FC en SS) supera 5 %, el atleta necesita más semanas de base Z1 antes de continuar$$
    ]::text[],
    450, 650
  ),

  -- ── Sweet Spot ─ BUILD ────────────────────────────────────
  (
    (select id from public.training_methodologies where code='threshold_sweet_spot'),
    'build',
    $$Progresar de Sweet Spot a entrenamiento de umbral (Z4) e introducir intervalos VO2max (Z5) con moderación.$$,
    $$FASE BUILD — SWEET SPOT. Transición de Z3 dominante a combinación Z3+Z4. Se introducen intervalos cortos Z5.

SESIONES CLAVE QUE NO PUEDEN FALTAR:
1. Sesión de umbral: 2 × 20 min Z4 o 4 × 8 min Z4, recuperación 5-8 min. Martes.
2. Sesión Sweet Spot larga: 1 × 40 min Z3 o 2 × 20 min Z3. Jueves.
3. Sesión VO2max opcional (semanas de mayor carga): 5 × 4 min Z5, recuperación 4 min. Puede reemplazar SS.
4. Largo aeróbico Z1-Z2: 2-2.5 h. Fin de semana.

DISTRIBUCIÓN TSS: umbral 90-120 TSS; SS 80-100 TSS; largo 100-130 TSS; recovery 25-35 TSS.
TOTAL OBJETIVO: 500-700 TSS semanal.

Progresión: semana 1-2 build con Z4; semana 3 introduce Z5 sustituyendo SS secundaria; semana 4 recuperación obligatoria.$$,
    $$L:off | M:Z4 2×20min+Z1 30min | X:Z1 60min | J:SS 2×20min+Z1 20min | V:Z1 45min | S:Z1-Z2 2.5h | D:Z1 75min$$,
    ARRAY[
      $$Nunca programar sesión Z4 el día después de sesión Z5; la fatiga neuromuscular de Z5 compromete la calidad del umbral$$,
      $$Tres sesiones de calidad en la misma semana (Z4+Z5+SS largo) requieren verificar TSB: no programar si TSB < -30$$,
      $$No aumentar duración de los intervalos Z4 más de 20 % respecto a la semana anterior$$
    ]::text[],
    500, 700
  ),

  -- ── Sweet Spot ─ PEAK ─────────────────────────────────────
  (
    (select id from public.training_methodologies where code='threshold_sweet_spot'),
    'peak',
    $$Reducir volumen, mantener estímulos de calidad y especificar al ritmo de competición.$$,
    $$FASE PEAK — SWEET SPOT. Volumen total baja 15-20 %. Se mantiene el estímulo de calidad pero con sesiones más cortas y específicas al evento.

SESIONES CLAVE QUE NO PUEDEN FALTAR:
1. Sesión de ritmo de carrera: simulación de esfuerzo específico (ej. 2 × 15 min al ritmo del evento). Martes.
2. Sesión activadora Z4-Z5 corta: 4 × 4 min Z5 o 3 × 8 min Z4. Jueves.
3. Largo reducido Z1-Z2: 1.5-2 h.
4. Recuperación activa Z1: 45 min lunes y viernes.

DISTRIBUCIÓN TSS: ritmo carrera 80-100 TSS; activadora 60-80 TSS; largo 80-100 TSS.
TOTAL OBJETIVO: 350-500 TSS semanal.

Semana -1 al evento: reducir 40 % del TSS peak, solo activadores cortos de 45 min con algunos minutos en Z4.$$,
    $$L:Z1 45min | M:ritmo-carrera 2×15min+Z1 25min | X:Z1 45min | J:Z5 4×4min+Z1 30min | V:off | S:Z1-Z2 1.75h | D:Z1 60min$$,
    ARRAY[
      $$No realizar sesión larga >2 h en las 2 semanas previas al evento objetivo$$,
      $$Evitar introducir nuevos tipos de intervalos en peak; solo patrones conocidos y probados$$,
      $$Si el atleta reporta piernas pesadas en peak, alargar recovery 1-2 días antes de volver a calidad$$
    ]::text[],
    350, 500
  ),

  -- ── Sweet Spot ─ RACE ─────────────────────────────────────
  (
    (select id from public.training_methodologies where code='threshold_sweet_spot'),
    'race',
    $$Semana de evento: activación mínima, descanso máximo, confirmación de sensaciones.$$,
    $$FASE RACE — SWEET SPOT. TSS muy reducido (200-350). El atleta llega descansado al evento.

SESIONES CLAVE:
1. Activador 2-3 días antes: 45 min Z1 + 4 × 1 min Z4-Z5, recuperación completa.
2. Día previo: 20-30 min Z1 suave o descanso total.
3. Post-evento (si hay más carreras en 2 semanas): 1-2 sesiones Z1 de 45-60 min para recuperación activa.

DISTRIBUCIÓN TSS: activador 40-55 TSS; sesiones Z1 20-30 TSS; carrera no contabilizada.

No introducir sesiones SS ni umbral en semana de carrera. La carga de calidad se hizo en peak.$$,
    $$L:Z1 45min+activación | M:off | X:Z1 30min suave | J:off | V:Z1 20min muy suave | S:CARRERA | D:off/recovery$$,
    ARRAY[
      $$No realizar sesión SS o umbral dentro de los 5 días previos al evento$$,
      $$Si el atleta compite el sábado, el activador debe hacerse el miércoles como máximo$$
    ]::text[],
    200, 350
  ),

  -- ── Piramidal ─ BASE ──────────────────────────────────────
  (
    (select id from public.training_methodologies where code='pyramidal'),
    'base',
    $$Construir la base aeróbica con distribución piramidal: predominio Z1 pero con Z2 presente y algo de Z3.$$,
    $$FASE BASE — PIRAMIDAL. Distribución objetivo 48 % Z1 / 32 % Z2 / 10 % Z3 / 7 % Z4 / 3 % Z5. Más flexible que la polarizada al aceptar Z2 como zona de trabajo base.

SESIONES CLAVE QUE NO PUEDEN FALTAR:
1. Largo semanal Z1-Z2: 2.5-3 h. Fin de semana. Puede incluir terrain ondulado que lleve naturalmente a Z2.
2. Sesión grupal o Z2: 60-90 min a ritmo moderado estable. Miércoles.
3. Sesión de calidad Z4-Z5: 1 sesión semanal. Ej. 4 × 6 min Z4 + Z1 de vuelta. Martes o jueves.
4. Sesiones de relleno Z1: lunes, viernes (45-60 min).
5. Z3 puede aparecer naturalmente en subidas cortas durante Z2.

DISTRIBUCIÓN TSS: largo 100-130 TSS; Z2 60-80 TSS; Z4 65-80 TSS; relleno 30-40 TSS c/u.
TOTAL OBJETIVO: 350-500 TSS semanal.

Ciclo 3:1. La semana de recovery elimina la sesión Z4 y acorta el largo a 1.5 h.$$,
    $$L:Z1 45min | M:Z4 4×6min+Z1 45min | X:Z2 90min | J:Z1 60min | V:Z1 45min | S:Z1-Z2 2.5h | D:Z1 70min$$,
    ARRAY[
      $$Controlar que Z2 no suba del 40 % total; si el terreno o el grupo empuja a eso, añadir más Z1 en sesiones solitarias$$,
      $$No programar Z4 el día después del largo si el largo superó 2.5 h$$,
      $$Las sesiones de grupo con intensidad no controlada pueden acumular más Z3-Z4 de lo planificado; usar FC como límite superior$$
    ]::text[],
    350, 500
  ),

  -- ── Piramidal ─ BUILD ─────────────────────────────────────
  (
    (select id from public.training_methodologies where code='pyramidal'),
    'build',
    $$Aumentar la fracción de calidad (Z4-Z5) manteniendo la base piramidal y añadiendo algo más de Z3 estructurada.$$,
    $$FASE BUILD — PIRAMIDAL. Distribución 42 % Z1 / 28 % Z2 / 14 % Z3 / 10 % Z4 / 6 % Z5. Dos sesiones de calidad semanales con incremento de Z3 planificada.

SESIONES CLAVE QUE NO PUEDEN FALTAR:
1. Sesión HIT principal: 5 × 5 min Z4 o 3 × 10 min Z4, recuperación 4-5 min Z1. Martes.
2. Sesión Z5 corta: 6 × 2.5 min Z5, recuperación 3 min. Jueves.
3. Sesión Z3 estructurada: 2 × 20 min Z3, recuperación 8 min. Miércoles o sábado.
4. Largo Z1-Z2: 2-2.5 h. Fin de semana.

DISTRIBUCIÓN TSS: HIT 85-110 TSS; Z5 70-85 TSS; Z3 75-90 TSS; largo 100-120 TSS.
TOTAL OBJETIVO: 420-600 TSS semanal.

Progresión de 3 semanas: semana 1 (HIT + Z3), semana 2 (HIT + Z5), semana 3 (los dos + largo más largo); semana 4: recovery.$$,
    $$L:off | M:Z4 5×5min+Z1 45min | X:Z3 2×20min+Z1 20min | J:Z5 6×2.5min+Z1 40min | V:Z1 60min | S:Z1-Z2 2h | D:Z1 75min$$,
    ARRAY[
      $$No programar Z4 y Z5 en días consecutivos nunca; mínimo 48 h de recovery entre sesiones de calidad$$,
      $$Si la sesión Z3 se planifica el día antes del largo, reducirla al 50 % (1×20 min en lugar de 2×20)$$,
      $$Vigilar acumulación de Z3 no planificada en sesiones Z2 de grupo: puede elevar TSS real vs planificado$$
    ]::text[],
    420, 600
  ),

  -- ── Piramidal ─ PEAK ──────────────────────────────────────
  (
    (select id from public.training_methodologies where code='pyramidal'),
    'peak',
    $$Afinar la forma específica del evento con reducción de volumen y mantenimiento de intensidad alta.$$,
    $$FASE PEAK — PIRAMIDAL. Distribución 38 % Z1 / 26 % Z2 / 14 % Z3 / 12 % Z4 / 10 % Z5. Volumen baja 15 %, intensidad relativa sube.

SESIONES CLAVE QUE NO PUEDEN FALTAR:
1. Simulación de carrera: 30-40 min al ritmo del evento objetivo. Martes.
2. Sesión de potencia corta: 8 × 1.5 min Z5, recuperación 2.5 min. Jueves.
3. Z3 mantenimiento: 1 × 25 min Z3. Puede hacerse dentro del largo.
4. Largo reducido Z1-Z2: 1.5-2 h.

DISTRIBUCIÓN TSS: simulación 85-100 TSS; potencia 70-85 TSS; largo 80-100 TSS.
TOTAL OBJETIVO: 380-500 TSS semanal.

Última semana antes del evento: reducir 40 %, solo 1 activador corto y sesiones Z1.$$,
    $$L:Z1 45min | M:simulación-carrera 35min+Z1 25min | X:Z1 50min | J:Z5 8×1.5min+Z1 35min | V:off | S:Z1-Z2 1.75h | D:Z1 60min$$,
    ARRAY[
      $$No realizar simulación de carrera con más de 5 días de separación del evento (pierde especificidad)$$,
      $$Evitar sesiones de grupo intensas en peak; el riesgo de sobrepasar intensidad planificada es alto$$,
      $$Si el atleta llega fatigado a peak, priorizar recovery 3-5 días antes de introducir los activadores$$
    ]::text[],
    380, 500
  ),

  -- ── Piramidal ─ RACE ──────────────────────────────────────
  (
    (select id from public.training_methodologies where code='pyramidal'),
    'race',
    $$Semana de carrera: activación neuromuscular suave y recuperación prioritaria.$$,
    $$FASE RACE — PIRAMIDAL. TSS total 200-300. Activación y descanso.

SESIONES CLAVE:
1. Activador: 50 min Z1 + 5 × 30 seg Z5, recuperación 2 min. 2-3 días antes de carrera.
2. Sesión Z1 tranquila: 35-40 min. Día previo a carrera.
3. Post-carrera: si el siguiente objetivo está en <2 semanas, 1-2 sesiones Z1 recovery 45 min.

No superar 250 TSS en la semana de carrera salvo que sea una etapa de múltiples días.$$,
    $$L:Z1 50min+5×30seg Z5 | M:off | X:Z1 35min | J:off | V:Z1 30min muy suave | S:CARRERA | D:off$$,
    ARRAY[
      $$No entrenar en Z3+ dentro de los 4 días previos al evento piramidal de duración media (2-4 h)$$,
      $$Vigilar que el atleta no haga "pruebas de forma" espontáneas en los últimos días; comunicar el plan por escrito$$
    ]::text[],
    200, 300
  ),

  -- ── Friel ─ BASE ──────────────────────────────────────────
  (
    (select id from public.training_methodologies where code='friel'),
    'base',
    $$Desarrollar la resistencia aeróbica fundamental con predominio de Z2 (Pace Endurance) y trabajo de fuerza muscular.$$,
    $$FASE BASE — FRIEL. Distribución objetivo 20 % Z1 / 60 % Z2 / 12 % Z3 / 5 % Z4 / 3 % Z5. Z2 es el eje total de la fase.

SESIONES CLAVE QUE NO PUEDEN FALTAR:
1. Largo aeróbico Z1-Z2: 2.5-3.5 h. Domingo. Puede incluir trechos a Z2 alto.
2. Sesión de resistencia aeróbica Z2: 90-120 min a ritmo "de conversar fácil pero constante". Miércoles.
3. Sesión de fuerza muscular en bici: 3 × 10 min en Z2 con cadencia baja (50-60 rpm) en subida. Martes.
4. Sesión de recuperación activa Z1: 45 min. Lunes y viernes.
5. Opcionalmente: 20-30 min de tempo Z3 al final de una sesión Z2 en semanas 3-4.

DISTRIBUCIÓN TSS: largo 120-150 TSS; Z2 80-100 TSS; fuerza 70-85 TSS; recovery 25-30 TSS c/u.
TOTAL OBJETIVO: 400-550 TSS semanal.

Friel enfatiza que en base NO se hacen intervalos Z4-Z5. Si el atleta insiste, explicar que construir el motor oxidativo requiere tiempo y que la urgencia daña el proceso.$$,
    $$L:Z1 45min | M:fuerza-Z2 3×10min baja-cadencia | X:Z2 100min | J:Z2 75min | V:Z1 45min | S:Z2 90min | D:Z1-Z2 long 3h$$,
    ARRAY[
      $$No programar sesiones Z4-Z5 en fase base Friel hasta completar mínimo 8 semanas; es un error de sistema$$,
      $$Si el atleta hace sesiones de grupo, recordar que las subidas pueden elevar involuntariamente a Z3-Z4; limitar con FC$$,
      $$La sesión de fuerza muscular (baja cadencia en subida) puede producir DOMS en las primeras semanas; iniciar con 2×8 min$$
    ]::text[],
    400, 550
  ),

  -- ── Friel ─ BUILD ─────────────────────────────────────────
  (
    (select id from public.training_methodologies where code='friel'),
    'build',
    $$Desarrollar la potencia aeróbica y capacidad muscular con introducción progresiva de intervalos de umbral.$$,
    $$FASE BUILD — FRIEL. Distribución 15 % Z1 / 45 % Z2 / 20 % Z3 / 13 % Z4 / 7 % Z5. Z2 sigue siendo dominante pero se añaden Z3 y Z4.

SESIONES CLAVE QUE NO PUEDEN FALTAR:
1. Sesión de umbral Z4: 2 × 15-20 min Z4, recuperación 8-10 min. Martes.
2. Sesión de tempo Z3: 30-40 min continuos Z3. Jueves.
3. Largo aeróbico Z1-Z2: 2.5-3 h. Domingo.
4. Sesión Z5 opcional (Build avanzado): 5 × 3 min Z5, recuperación 3 min. Reemplaza tempo en semanas de intensificación.
5. Sesión Z2 moderada: 75-90 min. Miércoles.

DISTRIBUCIÓN TSS: umbral 90-120 TSS; tempo 70-90 TSS; largo 120-150 TSS; Z2 70-85 TSS.
TOTAL OBJETIVO: 500-650 TSS semanal.

Ciclo 3:1 obligatorio. Friel especifica semana de recovery: eliminar Z4, acortar largo a 1.5 h, mantener Z2.$$,
    $$L:off | M:Z4 2×20min+Z1 30min | X:Z2 90min | J:Z3 tempo 35min+Z1 20min | V:Z1 45min | S:Z2 90min | D:Z1-Z2 long 2.5h$$,
    ARRAY[
      $$No introducir Z5 antes de completar al menos 3 semanas de build con Z4 consolidado$$,
      $$La sesión de umbral Z4 requiere mínimo 1 día de recovery previo (Z1 ligero o descanso)$$,
      $$Si la FC en sesión Z4 es 5 bpm más alta que en semanas anteriores al mismo vatio, señal de fatiga acumulada$$
    ]::text[],
    500, 650
  ),

  -- ── Friel ─ PEAK ──────────────────────────────────────────
  (
    (select id from public.training_methodologies where code='friel'),
    'peak',
    $$Especificidad máxima al evento: intensidades de carrera, reducción de volumen, simulaciones.$$,
    $$FASE PEAK — FRIEL. Distribución 15 % Z1 / 40 % Z2 / 20 % Z3 / 15 % Z4 / 10 % Z5. Volumen baja, intensidad específica sube.

SESIONES CLAVE QUE NO PUEDEN FALTAR:
1. Sesión de "limiter training" (la debilidad del atleta): si el limitante es potencia → Z5 repeticiones; si es umbral → Z4 largo.
2. Simulación de carrera: reproducir condiciones del evento (duración, perfil, intensidad media).
3. Sesión de velocidad-economía: trabajo técnico + 8 × 30 seg máximo para mantener agudeza neuromuscular.
4. Largo reducido Z2: 1.5-2 h.

DISTRIBUCIÓN TSS: limiter 80-100 TSS; simulación 90-110 TSS; velocidad 50-70 TSS; largo 80-100 TSS.
TOTAL OBJETIVO: 350-500 TSS semanal.

Friel específica que en peak no se intenta ganar fitness; solo se afila lo existente.$$,
    $$L:Z1 45min | M:limiter-training 60min | X:Z1 40min | J:simulación-carrera | V:velocidad-economía | S:Z2 1.75h | D:Z1 55min$$,
    ARRAY[
      $$No intentar nuevas adaptaciones en peak: si se descubre un limiter nuevo, dejarlo para la siguiente temporada$$,
      $$La simulación de carrera en peak no debe exceder el 80 % de la duración del evento real$$,
      $$Atletas con historial de sobreentrenamiento deben hacer peak más conservador: 2 semanas en lugar de 3$$
    ]::text[],
    350, 500
  ),

  -- ── Friel ─ RACE ──────────────────────────────────────────
  (
    (select id from public.training_methodologies where code='friel'),
    'race',
    $$Semana de competición según el sistema Friel: activación + descanso + preparación específica.$$,
    $$FASE RACE — FRIEL. TSS 200-280. Friel es muy específico sobre la semana de carrera.

SESIONES CLAVE (Friel protocol):
1. 5-6 días antes de carrera: sesión de activación de 60 min con 3-4 series cortas a Z4 (2-3 min c/u).
2. 2-3 días antes: sesión Z1 corta (30-40 min) con repaso mental del recorrido.
3. Día previo: 20-30 min Z1 muy suave o descanso total (preferible para eventos >3 h).

Post-carrera: 3-5 días Z1 muy suave antes de retomar entrenamiento estructurado.

Friel diferencia entre "A races" (este protocolo completo) y "B races" (solo 2 días recovery pre-carrera).$$,
    $$L:activación Z4 3×3min+Z1 45min | M:off | X:Z1 35min mental-prep | J:off | V:Z1 25min o descanso | S:CARRERA-A | D:Z1 recovery$$,
    ARRAY[
      $$Friel recomienda no cambiar el equipamiento (zapatillas, pedales, posición) en los 10 días previos a una A Race$$,
      $$Si el atleta tiene más de 2 A Races en el año, el segundo ciclo peak-race debe ser más corto (2 semanas vs 3)$$
    ]::text[],
    200, 280
  ),

  -- ── Bloques Issurin ─ BASE (Acumulación) ─────────────────
  (
    (select id from public.training_methodologies where code='block_issurin'),
    'base',
    $$Bloque de Acumulación: máximo volumen aeróbico para construir la base de resistencia y fuerza resistencia.$$,
    $$FASE ACUMULACIÓN (BASE) — BLOQUES ISSURIN. El objetivo único de este bloque es acumular el mayor volumen de calidad posible. Distribución: 45 % Z1 / 35 % Z2 / 10 % Z3 / 7 % Z4 / 3 % Z5.

SESIONES CLAVE QUE NO PUEDEN FALTAR:
1. Sesión larga 1 (lunes o martes): 3-4 h en Z1-Z2. La sesión más larga del año.
2. Sesión larga 2 (fin de semana): 2.5-3 h Z1-Z2.
3. Sesión Z2 media: 90-120 min estable. 2 veces por semana.
4. Sesión de mantenimiento de potencia (1 vez/semana SOLO): 3 × 5 min Z4, recuperación 5 min. Evitar perder la capacidad de alta intensidad.
5. Recovery activo Z1: 45-60 min entre sesiones largas.

DISTRIBUCIÓN TSS: larga 1: 160-200 TSS; larga 2: 130-160 TSS; Z2 media: 80-100 TSS; Z4 mantenimiento: 60-75 TSS.
TOTAL OBJETIVO: 500-800 TSS semanal (el TSS más alto del año en este bloque).

Duración típica del bloque: 3-4 semanas. La última semana reduce 25 % como transición a Transmutación.$$,
    $$L:Z1-Z2 long1 3.5h | M:Z1 45min | X:Z2 100min | J:Z4 3×5min+Z1 50min | V:Z1 45min | S:Z2 90min | D:Z1-Z2 long2 2.5h$$,
    ARRAY[
      $$No añadir sesiones Z4-Z5 adicionales aunque el atleta se sienta "bien": el objetivo del bloque es volumen, no intensidad$$,
      $$El TSS muy elevado de acumulación requiere monitorización diaria de HRV; si cae 3 días seguidos, añadir día de descanso completo$$,
      $$No saltar directamente de acumulación a realización sin el bloque de transmutación$$
    ]::text[],
    500, 800
  ),

  -- ── Bloques Issurin ─ BUILD (Transmutación) ───────────────
  (
    (select id from public.training_methodologies where code='block_issurin'),
    'build',
    $$Bloque de Transmutación: convertir la base acumulada en potencia específica con intensidad alta concentrada.$$,
    $$FASE TRANSMUTACIÓN (BUILD) — BLOQUES ISSURIN. Volumen baja 20-25 % respecto a acumulación. Intensidad sube significativamente. Distribución: 30 % Z1 / 25 % Z2 / 15 % Z3 / 20 % Z4 / 10 % Z5.

SESIONES CLAVE QUE NO PUEDEN FALTAR:
1. Sesión de umbral principal: 3 × 12-15 min Z4, recuperación 5-7 min. Martes.
2. Sesión VO2max: 5 × 4-5 min Z5, recuperación 4 min. Jueves.
3. Sesión Z3 (tempo): 2 × 20 min Z3. Miércoles o sábado.
4. Largo aeróbico reducido: 2-2.5 h Z1-Z2 (máximo). Fin de semana.
5. Recovery activo Z1: 45-60 min. Días de recuperación.

DISTRIBUCIÓN TSS: umbral 100-130 TSS; VO2max 85-110 TSS; tempo 75-90 TSS; largo 100-120 TSS.
TOTAL OBJETIVO: 450-700 TSS semanal.

Duración típica del bloque: 3 semanas. Issurin específica que la capacidad aeróbica acumulada sostiene las sesiones intensas del bloque.$$,
    $$L:Z1 50min | M:Z4 3×12min+Z1 40min | X:Z3 2×20min+Z1 20min | J:Z5 5×4min+Z1 45min | V:Z1 45min | S:Z1-Z2 2h | D:Z1 60min$$,
    ARRAY[
      $$No prolongar el bloque de transmutación más de 4 semanas; la concentración de intensidad se vuelve contraproducente$$,
      $$Si se pierde >10 % de rendimiento en umbral entre semana 1 y 3 de transmutación, acortar el bloque y pasar a realización$$,
      $$El atleta puede sentir fatiga elevada en la primera semana de transmutación; es normal por el cambio de estímulo; no confundir con sobreentrenamiento$$
    ]::text[],
    450, 700
  ),

  -- ── Bloques Issurin ─ PEAK (Realización) ─────────────────
  (
    (select id from public.training_methodologies where code='block_issurin'),
    'peak',
    $$Bloque de Realización: optimizar el rendimiento competitivo específico con volumen mínimo e intensidad máxima específica.$$,
    $$FASE REALIZACIÓN (PEAK) — BLOQUES ISSURIN. El bloque más corto (1-2 semanas). Volumen mínimo. Distribución: 25 % Z1 / 20 % Z2 / 10 % Z3 / 25 % Z4 / 20 % Z5.

SESIONES CLAVE QUE NO PUEDEN FALTAR:
1. Simulación de competición: esfuerzo específico a ritmo de carrera 1 vez. Martes (5-6 días antes del evento).
2. Activador de potencia: 4-5 × 2 min Z5, recuperación completa 4 min. Jueves (3-4 días antes del evento).
3. Sesiones Z1 de activación: 45-60 min muy suave. Lunes, miércoles.
4. Día previo a carrera: 20-30 min Z1 o descanso.

DISTRIBUCIÓN TSS: simulación 80-100 TSS; activador 60-75 TSS; Z1 20-30 TSS c/u.
TOTAL OBJETIVO: 300-500 TSS semanal.

Issurin especifica que el atleta debe entrar a carrera con 2-3 días de "supercompensación" activa; no descanso total sino actividad ligera.$$,
    $$L:Z1 50min | M:simulación-carrera ritmo-específico | X:Z1 40min | J:Z5 4×2min+Z1 35min | V:Z1 20min suave | S:CARRERA | D:off$$,
    ARRAY[
      $$La simulación de carrera en realización no debe durar más del 60 % del tiempo del evento real$$,
      $$No acumular fatiga en los 3 días previos al evento; cualquier sensación de piernas cargadas debe tratarse con masaje y Z1 muy suave$$,
      $$Si el atleta llega fatigado al bloque de realización, alargar el recovery de transmutación 3-4 días antes de iniciar$$
    ]::text[],
    300, 500
  ),

  -- ── Bloques Issurin ─ RACE ────────────────────────────────
  (
    (select id from public.training_methodologies where code='block_issurin'),
    'race',
    $$Semana de evento objetivo: activación final y gestión de energía pre-carrera.$$,
    $$FASE RACE — BLOQUES ISSURIN. Si la realización fue de 2 semanas, esta fase es la segunda semana de realización llevada a la competición. TSS 200-400.

SESIONES:
1. Activador final: 50 min Z1 + 3 × 1.5 min Z5, recuperación completa. 3 días antes de carrera.
2. Movilidad y Z1 suave: 30 min. 2 días antes.
3. Descanso o 20 min Z1: día previo.

Post-carrera en calendarios con múltiples eventos: 5-7 días de recovery Z1 antes de reiniciar el ciclo con un nuevo bloque de acumulación (más corto, 2 semanas).$$,
    $$L:Z1 50min+3×1.5min Z5 | M:off | X:Z1 30min movilidad | J:off | V:Z1 20min o descanso | S:CARRERA | D:Z1 recovery$$,
    ARRAY[
      $$En calendarios con múltiples eventos Issurin, el segundo ciclo de acumulación puede ser más corto (2 semanas) si la base del primer ciclo fue sólida$$,
      $$No realizar el activador final con menos de 60 h antes del evento$$
    ]::text[],
    200, 400
  ),

  -- ── Lineal Matveyev ─ BASE ────────────────────────────────
  (
    (select id from public.training_methodologies where code='linear_matveyev'),
    'base',
    $$Período preparatorio general: construir el mayor volumen aeróbico de la temporada con intensidad mínima.$$,
    $$FASE BASE (PREPARATORIO GENERAL) — LINEAL MATVEYEV. Distribución: 65 % Z1 / 25 % Z2 / 6 % Z3 / 3 % Z4 / 1 % Z5. Volumen es el número uno. Intensidad casi ausente.

SESIONES CLAVE QUE NO PUEDEN FALTAR:
1. Largo principal: 3-4 h en Z1. Fin de semana. La sesión más larga del año.
2. Sesiones aeróbicas largas: 3-4 sesiones de 90-150 min en Z1 durante la semana.
3. Sesión Z2 única: 60-90 min. Puede ser una salida de grupo controlada. 1 vez/semana.
4. Única sesión de "estímulo" Z3 (semanas 5+): 20-25 min a tempo. Para evitar pérdida total de umbral.
5. Recovery activo Z1: 45 min días de descanso activo.

DISTRIBUCIÓN TSS: largo 150-200 TSS; Z1 largas 60-80 TSS c/u; Z2 65-80 TSS; Z3 ocasional 40-50 TSS.
TOTAL OBJETIVO: 500-750 TSS semanal.

IMPORTANTE: No introducir Z4-Z5 hasta semana 7 de base como mínimo. Matveyev es explícito: la base aeróbica necesita tiempo sin ser interrumpida por estímulos de alta intensidad.$$,
    $$L:Z1 90min | M:Z1 120min | X:Z2 90min | J:Z1 75min | V:Z1 60min | S:Z1 long 3.5h | D:Z1 90min$$,
    ARRAY[
      $$No introducir series Z4-Z5 antes de completar 6-8 semanas de base; viola el principio de progresión gradual de Matveyev$$,
      $$El atleta puede sentir que "no progresa" en las primeras semanas; recordar que las adaptaciones aeróbicas toman 4-8 semanas en hacerse visibles$$,
      $$Aumentar volumen semanal máximo 10 % respecto a la semana anterior; incrementos mayores aumentan riesgo de sobreentrenamiento$$
    ]::text[],
    500, 750
  ),

  -- ── Lineal Matveyev ─ BUILD ───────────────────────────────
  (
    (select id from public.training_methodologies where code='linear_matveyev'),
    'build',
    $$Período preparatorio especial: reducción gradual del volumen con aumento progresivo de la intensidad específica.$$,
    $$FASE BUILD (PREPARATORIO ESPECIAL) — LINEAL MATVEYEV. Distribución: 55 % Z1 / 20 % Z2 / 13 % Z3 / 8 % Z4 / 4 % Z5. Transición lineal y gradual desde la base.

SESIONES CLAVE QUE NO PUEDEN FALTAR:
1. Sesión de umbral progresiva: empieza en semana 1 build con 2 × 12 min Z4; semana 3: 2 × 20 min Z4.
2. Sesión tempo Z3: 2 × 20 min Z3 o 35 min continuo. 1-2 veces/semana.
3. Largo aeróbico Z1-Z2: 2.5-3 h (reducción del 25 % respecto a base). Fin de semana.
4. Sesión Z5 (semana 3+ de build): 4 × 4 min Z5. Introducir solo cuando Z4 ya está consolidado.
5. Sesiones Z1 de soporte: 60-90 min.

DISTRIBUCIÓN TSS: umbral 90-120 TSS; tempo 70-90 TSS; largo 100-130 TSS; Z1 soporte 50-65 TSS.
TOTAL OBJETIVO: 550-700 TSS semanal.

Ciclo 3:1. Progresión lineal: cada semana de carga añade 1-2 min a los intervalos de umbral.$$,
    $$L:Z1 75min | M:Z4 2×15min+Z1 35min | X:Z3 tempo 30min+Z1 30min | J:Z1 75min | V:Z1 50min | S:Z1-Z2 2.5h | D:Z1 75min$$,
    ARRAY[
      $$No aumentar volumen e intensidad simultáneamente en la misma semana; si suben los intervalos, mantener volumen total$$,
      $$La progresión lineal debe ser visible: si el atleta no puede mantener el ritmo Z4 de semanas anteriores, frenar la progresión$$,
      $$La sesión Z5 solo entra cuando Z4 (2×20 min) se puede completar cómodamente 2 semanas seguidas$$
    ]::text[],
    550, 700
  ),

  -- ── Lineal Matveyev ─ PEAK ────────────────────────────────
  (
    (select id from public.training_methodologies where code='linear_matveyev'),
    'peak',
    $$Período competitivo: volumen en su mínimo, intensidad específica al evento en su máximo, tapering incluido.$$,
    $$FASE PEAK — LINEAL MATVEYEV. Distribución: 50 % Z1 / 17 % Z2 / 10 % Z3 / 13 % Z4 / 10 % Z5. Punto de máxima intensidad relativa de toda la temporada.

SESIONES CLAVE QUE NO PUEDEN FALTAR:
1. Simulación de competición: 45-60 min al ritmo específico del evento. Martes semana -2 del evento.
2. Intervalos de alta intensidad: 4 × 6 min Z4 + 4 × 2 min Z5. Jueves semana -2.
3. Test de control (opcional semana -3): contrarreloj 20 min para confirmar el nivel de forma.
4. Sesión de ritmo de carrera corta: 20-25 min. Martes semana -1.
5. Tapering: semanas -2 y -1 reducen TSS 40 % y 25 % respectivamente.

DISTRIBUCIÓN TSS: simulación 90-110 TSS; intervalos 80-100 TSS; largo reducido 70-90 TSS.
TOTAL OBJETIVO: 350-500 TSS semanal semana -3; 200-350 semana -2; 150-250 semana -1.$$,
    $$L:Z1 55min | M:simulación-carrera 50min | X:Z1 45min | J:Z4+Z5 intervalos | V:off | S:Z1-Z2 1.75h | D:Z1 55min$$,
    ARRAY[
      $$No añadir volumen en peak pensando que "todavía queda tiempo"; el pico de forma ya está activado por las fases anteriores$$,
      $$El tapering debe incluir algunos estímulos de intensidad (no eliminar todo): sin ellos el atleta puede sentirse "plano" en carrera$$,
      $$Si el test de control de semana -3 muestra peor rendimiento que esperado, NO intensificar peak; revisar si la base fue suficiente para la próxima temporada$$
    ]::text[],
    350, 500
  ),

  -- ── Lineal Matveyev ─ RACE ────────────────────────────────
  (
    (select id from public.training_methodologies where code='linear_matveyev'),
    'race',
    $$Semana de competición principal: descanso activo, activación final, ejecución del plan de carrera.$$,
    $$FASE RACE — LINEAL MATVEYEV. TSS 150-300. Esta es la culminación de toda la temporada lineal.

SESIONES CLAVE (Matveyev protocol):
1. Activador 3-4 días antes: 50-60 min Z1 + 5 × 1 min Z4-Z5, recuperación completa. Confirma las sensaciones sin fatiga.
2. Descanso activo: 30 min Z1 muy suave o movilidad. 2 días antes.
3. Día previo: descanso total o 20 min Z1.

Post-carrera: Matveyev especifica un período de transición de 2-4 semanas de recuperación activa antes de iniciar la siguiente temporada.

Para el próximo ciclo anual: el volumen de base de la próxima temporada debe ser ligeramente mayor que el actual si el atleta quiere progresar.$$,
    $$L:Z1 55min+5×1min Z4 | M:off | X:Z1 30min movilidad | J:off | V:Z1 20min o descanso | S:CARRERA | D:inicio-transición Z1$$,
    ARRAY[
      $$En la metodología lineal clásica, la semana de carrera cierra el ciclo anual; no planificar más carreras A sin un nuevo ciclo completo$$,
      $$Matveyev recomienda el período de transición post-carrera (2-4 semanas) como parte del modelo; omitirlo reduce los beneficios del próximo ciclo$$
    ]::text[],
    150, 300
  )

on conflict (methodology_id, phase_code) do nothing;

-- end seed
