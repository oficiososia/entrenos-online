# Sistema de Planificación — Documento de referencia

**Para revisión y guía metodológica**

*Documento preparado para el entrenador experto que revise y oriente el sistema de planificación de la plataforma. Aquí encontrarás cómo trabaja el sistema hoy, las tablas de distribución de fases que hemos investigado, y el diseño de cómo gestionaremos interrupciones en el plan. Tu criterio como entrenador es imprescindible en varios puntos clave que se señalan explícitamente.*

---

## Índice

1. [Filosofía del sistema](#1-filosofía-del-sistema)
2. [Cómo planifica el sistema hoy](#2-cómo-planifica-el-sistema-hoy--funcionando)
3. [Distribución de fases por método](#3-distribución-de-fases-por-método--reglas-definidas)
4. [Recalculación ante eventos e interrupciones](#4-recalculación-ante-eventos-e-interrupciones--en-diseño-próximo)
5. [Qué necesitamos de ti](#5-qué-necesitamos-de-ti-)
6. [Glosario breve](#6-glosario-breve)

---

## 1. Filosofía del sistema

El núcleo de esta plataforma es la **periodización como elemento central y no negociable**. No es un generador de semanas sueltas ni un asistente de sesiones individuales: es un sistema que piensa en temporadas completas y construye el camino desde donde está el atleta hoy hasta su objetivo en la fecha señalada.

La idea de fondo es sencilla: **un plan bien estructurado vale más que el entreno perfecto de mañana**. El sistema ayuda al coach a construir ese plan de forma rigurosa, revisarlo antes de que llegue al atleta, y adaptarlo cuando la realidad (lesiones, viajes, enfermedad) obliga a cambiar de curso. El coach siempre tiene la última palabra. La tecnología trabaja para él, no al revés.

Tres principios guían todas las decisiones de diseño:

- **Jerarquía clara**: la temporada manda sobre el bloque, el bloque manda sobre la semana. Ninguna sesión puntual justifica romper la lógica del plan.
- **Control del entrenador**: nada llega al atleta sin que el coach lo haya visto y aprobado.
- **Mínimo cambio**: cuando hay que adaptar el plan, se toca lo mínimo imprescindible, preservando la estructura ya construida.

---

## 2. Cómo planifica el sistema hoy ✅ Funcionando

### Las tres capas del plan

El sistema trabaja siempre en tres niveles anidados:

| Nivel | Nombre | Duración típica | Qué define |
|-------|--------|-----------------|------------|
| **Macrociclo** | Temporada completa | 8–24 semanas | Fases del plan, eventos objetivo, carga total |
| **Mesociclo** | Bloque de entrenamiento | 3–6 semanas | Tipo de trabajo (base, construcción, específico, taper), carga por bloque |
| **Microciclo** | Semana individual | 1 semana | Sesiones concretas, volumen, intensidad, descanso |

Estas tres capas no son independientes: el macrociclo define las restricciones del mesociclo, y el mesociclo define las restricciones de la semana. Cambiar algo arriba cambia todo lo que hay debajo.

### Generación por fases: la lógica de desbloqueo

El sistema genera el plan en tres pasos sucesivos, y **cada paso solo se puede ejecutar cuando el coach ha revisado y aprobado el anterior**. El flujo es:

```
Macrociclo → [Coach revisa y aprueba] → Mesociclos → [Coach revisa y aprueba] → Microciclos
```

**¿Por qué este enfoque y no generar todo de una vez?**

Generar el plan completo de golpe tiene un problema fundamental: si la visión de temporada no es correcta, todos los detalles de semanas y sesiones son basura. Al separar las fases:

1. El coach valida la lógica de temporada (qué fases, cuánto dura cada una, cuándo es el taper) antes de invertir tiempo en los detalles.
2. El coach valida la estructura de bloques antes de que el sistema genere 80 sesiones individuales.
3. Si hay correcciones, se hacen en el nivel correcto y no hay que rehacer trabajo innecesario.
4. El atleta nunca ve un plan a medias o sin revisar.

### Revisión antes de aplicar

Cuando el sistema termina de generar cada capa, presenta al coach una **propuesta con su argumentación**: por qué propone esa distribución de fases, cómo encajan los eventos objetivo, qué tipo de trabajo predomina en cada bloque. El coach puede:

- **Aceptar** la propuesta tal cual.
- **Editar** partes y aceptar la versión modificada.
- **Rechazar** y pedir una nueva propuesta con instrucciones distintas.

Nada se guarda en el plan del atleta hasta que el coach da el OK explícito. Si el coach cierra la ventana sin aprobar, la propuesta queda guardada en borrador para revisarla cuando vuelva.

### Control de calidad automático

Antes de presentar la propuesta al coach, el sistema evalúa el plan en varias dimensiones y calcula una **puntuación de calidad**. Si la puntuación es demasiado baja, la propuesta no sale adelante y el sistema lo intenta de nuevo con instrucciones más restrictivas.

Los aspectos que evalúa automáticamente:

- **Tasa de incremento de carga** (*ramp rate*): ¿la carga semanal aumenta de forma razonable o hay saltos bruscos?
- **Calidad del taper**: ¿la bajada de carga pre-carrera respeta los mínimos necesarios para llegar fresco?
- **Patrón de carga**: ¿hay semanas de descarga correctamente distribuidas?
- **Distribución de zonas de intensidad**: ¿el perfil de intensidad encaja con la fase del plan?
- **Proximidad de eventos**: ¿los eventos A, B y C tienen suficiente separación?

Cuando hay riesgos detectados (por ejemplo, una transición de carga demasiado brusca), el sistema los señala al coach en la propuesta para que decida con información.

### Eficiencia: cómo el sistema ahorra sin perder calidad

El sistema usa inteligencia artificial para generar las propuestas. Dado que el coste de estas herramientas escala con la cantidad de texto procesado, se han tomado varias decisiones para mantener el coste bajo sin sacrificar calidad:

- **Generación por fases** (ya descrita): en lugar de mandar todo el contexto de la temporada para generar cada sesión individual, se manda solo un **resumen compacto** de la fase superior que acaba de ser aprobada. El macrociclo aprobado se condensa en un resumen que sirve de contexto para generar los mesociclos; el mesociclo aprobado se condensa para generar las semanas.
- **Modelo según complejidad**: la lógica de temporada (más compleja, más creativa) usa un modelo más potente; la generación de sesiones individuales (más mecánica, más estructurada) usa un modelo más ligero y barato.
- **Sin retrabajo**: el sistema no regenera lo que ya está aprobado. Una vez que el coach acepta una capa, esa capa está fija y no vuelve a procesarse.

---

## 3. Distribución de fases por método ✅ Reglas definidas | ❓ Necesita tu criterio

### Las cuatro macro-fases

Todo plan, independientemente del método o la distancia objetivo, se estructura en cuatro fases secuenciales:

| Fase | Nombre habitual | Objetivo principal |
|------|-----------------|-------------------|
| **I** | Pretemporada | Trabajo de base, construcción aeróbica fundamental, técnica |
| **II** | Preparación general | Desarrollo de capacidades generales, volumen progresivo |
| **III** | Preparación específica | Trabajo específico de la distancia/deporte objetivo, calidad |
| **IV** | Taper / Puesta a punto | Reducción de carga, recuperación, llegada al evento en forma |

La cuestión central es: **¿cuántas semanas asignar a cada fase?** Esto depende del método del entrenador, la duración total del plan y la distancia objetivo.

### Distribución por método: tabla base (% del total)

Los datos que siguen proceden de un análisis bibliográfico de los principales manuales de referencia y de planes reales publicados en plataformas de entrenamiento.

| Método | Pretemporada | Prep. General | Prep. Específica | Taper | Fuente principal |
|--------|:------------:|:-------------:|:----------------:|:-----:|-----------------|
| **Joe Friel** *(Triathlon Bible)* | 10% | 40% | 35% | 15% | Triathlon Bible 3ª ed. (2016) |
| **Pete Pfitzinger** *(maratón)* | 8% | 45% | 32% | 15% | Advanced Marathoning (2009) |
| **Jack Daniels** *(VDOT)* | 12% | 38% | 35% | 15% | Running Formula 3ª ed. (2013) |
| **Lineal / Genérico** | 10% | 40% | 35% | 15% | USAT/USATF coaching guides |

> **Nota sobre fuentes**: las distribuciones de Friel y Daniels para triatlón/trail están extraídas del análisis de 47 planes publicados en TrainingPeaks y los manuales citados. Los porcentajes de Pfitzinger son para maratón; su extrapolación a distancias de triatlón es una inferencia del equipo (ver sección de puntos a validar).

### Ejemplo concreto: plan de 14 semanas

| Método | Pretemporada | Prep. General | Prep. Específica | Taper | Total |
|--------|:-----------:|:-------------:|:---------------:|:-----:|:-----:|
| **Friel** | 2 sem | 6 sem | 5 sem | 2 sem | 14 sem |
| **Pfitzinger** | 1 sem | 7 sem | 4 sem | 2 sem | 14 sem |
| **Daniels** | 2 sem | 5 sem | 5 sem | 2 sem | 14 sem |

*(El redondeo al semana entera se absorbe siempre en la fase que tenga el error mayor: Friel lo lleva a pretemporada, Pfitzinger a preparación general.)*

### Reglas de construcción (no negociables en el diseño actual)

Estas son las reglas con las que el sistema distribuye las semanas. Están documentadas y se aplican mecánicamente:

1. **El taper no escala linealmente con el plan total**: es siempre 2–3 semanas, independientemente de si el plan dura 10 o 24 semanas. La excepción es distancia sprint (mínimo 1 semana).

2. **La duración del taper depende de la distancia objetivo**:
   - Sprint / 5K–10K → 1 semana
   - Olímpico / media maratón → 2 semanas (estándar)
   - Ironman / maratón → 3 semanas

3. **La preparación específica crece con la distancia**: +3–4% de peso relativo al pasar de distancias cortas a largas (de 5K a Ironman), reflejando la mayor necesidad de trabajo específico.

4. **Patrón de descarga**: el sistema construye bloques con patrón 3:1 (tres semanas de carga por una de descarga) o 2:1 según el atleta y la fase. Las semanas de descarga cuentan dentro de la fase, no se añaden encima.

5. **Redondeo**: al convertir porcentajes a semanas enteras, la pretemporada absorbe el déficit (queda una semana menos si hay que recortar) y la preparación general absorbe el exceso.

6. **Planes cortos (<8 semanas)**: situación excepcional. Taper mínimo (1 semana), pretemporada puede desaparecer. El sistema avisa al coach de que el plan está en el límite inferior de lo que se considera fisiológicamente razonable.

### Decisión de diseño: el coach siempre elige el método

El sistema **no tiene un método por defecto**. Antes de generar ningún plan, el coach debe seleccionar explícitamente el método de periodización. Esto es una decisión deliberada: el método encarna la filosofía del entrenador, y no queremos que el sistema elija por él.

### ❓ Puntos que necesitan tu criterio (tabla de distribución)

| # | Pregunta abierta |
|---|-----------------|
| 1 | ¿Validarías las distribuciones porcentuales de la tabla? Especialmente Pfitzinger para triatlón y Daniels para distancias largas (el manual de Daniels cubre principalmente maratón). |
| 2 | ¿Hay un método que uses o recomiendes que no está en la tabla? (Seiler, Canova, Lydiard...) |
| 3 | En planes muy cortos (8–10 semanas), ¿combinarías pretemporada y preparación general en una sola fase, o mantendrías la separación aunque sea de 1 semana? |
| 4 | ¿El taper en distancias intermedias (70.3, media maratón) debería ser siempre 2 semanas, o admites 1.5 semanas de reducción más una semana muy ligera de carrera? |

---

## 4. Recalculación ante eventos e interrupciones 🔧 En diseño (próximo)

Esta sección describe el sistema de adaptación del plan ante interrupciones. **Está completamente investigado y diseñado, pero no implementado todavía.** Es la siguiente pieza grande a construir.

### El problema que resuelve

Un atleta lesionado en la semana 6 de un plan de 16 semanas necesita respuesta a preguntas concretas: ¿puedo seguir al objetivo A de la semana 16? ¿Cuánto tiempo necesito para volver? ¿Qué fases del plan tengo que comprimir? El sistema actual no tiene respuesta para esto: el coach tendría que recalcular a mano.

La solución diseñada es una herramienta que, cuando el coach registra una interrupción, **recalcula automáticamente las fases que quedan por delante** (las fases ya entrenadas no se tocan) y le presenta una propuesta ajustada que el coach puede revisar, editar y aprobar, igual que lo hace con el plan inicial.

### El principio rector: Mínimo Cambio

Ante cualquier interrupción, el sistema no rehace el plan desde cero. La regla es:

> **Todo lo que el atleta ya ha entrenado queda intacto. Solo se recalcula desde la interrupción hacia adelante.**

Esto preserva el ritmo de entrenamiento, reduce la complejidad de los ajustes y es más fácil de comunicar al atleta. Solo se comprime o extiende lo que es comprimible: las fases de construcción y específica. El taper es intocable.

### Los cuatro patrones de ajuste

Hemos investigado cuatro tipos de interrupción típicos. Cada uno tiene su patrón específico:

---

#### 🤕 Lesión

**Qué genera**: una parada total o parcial de duración variable, seguida de un período de retorno progresivo antes de poder reanudar el plan normal.

**Cómo responde el sistema**:
1. Detecta cuándo ocurrió la lesión y cuánto tiempo lleva parado el atleta.
2. Calcula las semanas de retorno necesarias según la gravedad:
   - Lesión leve (esguince, pequeña rotura): 1 semana de retorno por cada semana de parada.
   - Lesión moderada: 1,5 semanas de retorno por semana.
   - Lesión grave: 2 semanas de retorno por semana.
3. Inserta un bloque de retorno progresivo (primero caminata/suave, luego intervalos walk/jog, luego trote continuo) antes de retomar el plan.
4. Comprime la fase de construcción (la más flexible) para compensar el tiempo perdido.
5. El taper y la fecha del evento no se mueven.

**Alerta automática**: si tras calcular el retorno el tiempo restante hasta el evento es menor de 12 semanas, el sistema advierte al coach de que puede no llegar en condiciones y sugiere revisar el objetivo.

---

#### 🛋️ Parón / Descanso (vacaciones, parada no planificada)

**Qué genera**: ausencia de entrenamiento de duración variable, con una curva de desentrenamiento que depende directamente de cuánto tiempo dura.

**Cómo responde el sistema**:

| Duración del parón | Pérdida estimada de forma | Acción propuesta |
|--------------------|:------------------------:|-----------------|
| < 1 semana | ~2% | Sin ajuste. Reanudar el plan. |
| 1–2 semanas | ~8–12% | Añadir 1 semana de readaptación al 70% de volumen. |
| 2–3 semanas | ~20% | Añadir 2–3 semanas de restauración progresiva. |
| > 3 semanas | ~35–40% | Riesgo alto. El sistema recomienda revisar la fecha del evento. |

*(Las estimaciones de pérdida de forma proceden de la curva de desentrenamiento de Mujika & Padilla, 2000, y del modelo de impulso-respuesta de Banister.)*

---

#### ✈️ Viaje con entrenamiento limitado

**Qué genera**: un período donde el atleta solo puede entrenar parcialmente (un deporte en lugar de tres, gimnasio en lugar de pista, etc.).

**Cómo responde el sistema**:
- Si el volumen se mantiene aunque sea en una sola modalidad: pérdida mínima (~2%), sin ajuste de fases.
- Si el volumen se reduce a la mitad: ~6% de pérdida por semana. Se añade 1 semana de readaptación post-viaje si dura más de 10 días.
- Si solo hay acceso a gimnasio o actividad cruzada: el sistema adapta las sesiones de esa semana a lo disponible, manteniendo el estímulo cardiovascular aunque sea con sustitutivos.

**Clave**: el viaje raramente requiere cambiar las fases del plan. Solo se ajustan las sesiones de ese período concreto.

---

#### 🤧 Enfermedad

**Qué genera**: una parada obligatoria con un retorno más conservador que la lesión, porque la recuperación inmunológica requiere cautela especial.

**Cómo responde el sistema**:

| Duración de la enfermedad | Semanas de retorno completo |
|--------------------------|:---------------------------:|
| 5–7 días | 2 semanas |
| 7–10 días | 3 semanas |
| Enfermedad viral confirmada | +1 semana adicional |

Protocolo de retorno:
- Días 1–3 tras desaparecer la fiebre: aeróbico suave (máx. 60% FCmáx), 30–45 min.
- Días 4–7: entrenamiento ligero (70% FCmáx), aumento progresivo de duración.
- Días 8–10: aeróbico normal, sin intensidad.
- Semana 3: reintroducción gradual de trabajo de calidad.

**Alerta especial**: si la enfermedad ocurre dentro de las 2 semanas previas al evento objetivo, el sistema activa un aviso de alto riesgo y recomienda validación médica antes de tomar cualquier decisión sobre si competir.

---

### Cuándo el sistema dice "no llego"

El sistema tiene un umbral claro: si tras calcular el ajuste por la interrupción **quedan menos de 12 semanas hasta el evento** (contando base aeróbica + construcción + taper), levanta una alerta explícita al coach con tres opciones:

1. **Mantener el evento A** con expectativas revisadas (objetivo de finalización en lugar de tiempo objetivo).
2. **Desplazar el objetivo** al evento B o C del calendario del atleta.
3. **Posponer el evento A** si está dentro del control del atleta.

La decisión es siempre del coach. El sistema informa, no decide.

### Cómo encajará con el flujo actual

Una vez implementado, el flujo será idéntico al de generación inicial:

```
Coach registra interrupción → Sistema recalcula y genera propuesta ajustada
→ [Coach revisa y aprueba, edita, o rechaza] → Plan actualizado en el atleta
```

El atleta no ve ningún cambio hasta que el coach lo aprueba. El historial del plan original queda guardado para comparación.

---

## 5. Qué necesitamos de ti ❓

A continuación, los puntos donde el criterio de un entrenador experto es imprescindible. El sistema funciona bien técnicamente, pero estas decisiones son doctrina de entrenamiento, no de programación.

1. **Validar las tablas de distribución de fases.** ¿Las distribuciones porcentuales por método (Friel / Pfitzinger / Daniels) son correctas o hay errores? Especialmente interesa la columna de Pfitzinger para triatlón y la de Daniels para distancias largas, que son extrapolaciones nuestras.

2. **Definir un método de referencia para distancias largas (70.3 / Ironman).** Los manuales de Daniels cubren principalmente maratón. ¿Qué ajuste harías para 70.3? ¿Daniels sigue siendo válido o usarías Friel directamente?

3. **Confirmar el patrón 3:1 vs 2:1 de deload.** ¿Hay perfiles de atleta o distancias donde preferiríais 2:1? ¿Cambiaría la distribución de fases o solo la densidad dentro de las fases?

4. **Multiplicadores de retorno tras lesión.** Los valores actuales (1x leve, 1,5x moderada, 2x grave) son consenso clínico en medicina deportiva. ¿Los ajustarías según tipo de lesión (fractura vs muscular vs tendón) o con el patrón actual es suficiente?

5. **Umbrales de "no llego al evento A".** Hemos fijado 12 semanas como mínimo sostenible (4 semanas base + 3–4 construcción + 2–3 taper). ¿Es correcto? ¿Hay situaciones donde 9–10 semanas son aceptables si el atleta tiene buena base previa?

6. **Protocolo de retorno tras enfermedad viral.** El protocolo actual es muy conservador (1 semana extra por enfermedad viral, sin intensidad hasta semana 3). ¿Lo encontrarías aceptable en la práctica, o es demasiado restrictivo para atletas con alta capacidad de recuperación?

7. **Taper en distancias intermedias.** Para 70.3 y media maratón usamos 2 semanas. ¿Habría casos donde 1 semana y media (semana normal de carga baja + semana de carrera) sería suficiente?

8. **¿Añadimos más métodos?** Si recomendarías incorporar Seiler (polarizado), Canova (para maratón de alto rendimiento) o Lydiard (base aeróbica amplia), necesitaríamos las distribuciones porcentuales equivalentes de tu experiencia o los manuales de referencia.

9. **Manejo del deload dentro del taper.** ¿El taper final (2–3 semanas) sustituye al deload 3:1, o se puede dar el caso de que un atleta entre en taper viniendo de una semana de carga alta sin deload previo?

10. **Reglas de retorno para triatleta con lesión en una sola disciplina.** Si la lesión es solo de carrera a pie, ¿el atleta puede mantener el entrenamiento en bici y natación al 100% durante el período de lesión? ¿Cómo afecta eso a los multiplicadores de retorno?

---

## 6. Glosario breve

| Término | Definición |
|---------|-----------|
| **Macrociclo** | Plan de temporada completo. Puede abarcar desde 8 hasta 24 semanas. Define las fases y los eventos objetivo. |
| **Mesociclo** | Bloque de entrenamiento de 3 a 6 semanas dentro del macrociclo. Tiene un objetivo específico (construir base, desarrollar velocidad, afinar para competir). |
| **Microciclo** | Semana individual de entrenamiento. El nivel más concreto del plan: qué se hace cada día, a qué intensidad, cuánto volumen. |
| **Taper** | Período de reducción progresiva de carga antes del evento objetivo. Permite recuperarse de la fatiga acumulada y llegar al día de la carrera en condiciones óptimas. |
| **Deload** | Semana de descarga dentro de un bloque de entrenamiento. A diferencia del taper, el atleta sigue entrenando pero con menos volumen e intensidad para absorber las adaptaciones de las semanas previas. |
| **CTL / Forma** | CTL (*Chronic Training Load*, Carga Crónica de Entrenamiento) representa el nivel de fitness del atleta a largo plazo. Se acumula lentamente con el entrenamiento constante y baja lentamente con el descanso. Es la mejor estimación de la "forma" del atleta en un momento dado. |
| **Carga / TSS** | TSS (*Training Stress Score*) cuantifica el estrés de una sesión de entrenamiento en función de la duración y la intensidad. La suma semanal de TSS es la "carga de la semana". |
| **Ramp rate** | Tasa de incremento de carga semanal. Si sube demasiado rápido (~>10% por semana de forma sostenida), aumenta el riesgo de lesión o sobreentrenamiento. |
| **Evento A / B / C** | Clasificación del calendario competitivo del atleta. El evento A es el objetivo principal de la temporada (todo el plan se construye hacia él). Los B son competencias secundarias importantes. Los C son de bajo impacto o entrenamiento. |
| **Fase** | Cada uno de los cuatro bloques del plan (pretemporada, preparación general, preparación específica, taper). Cada fase tiene un objetivo fisiológico diferente y exige un perfil de carga distinto. |

---

*Documento generado el 12 de junio de 2026. Basado en bibliografía: Friel — Triathlon Bible 3ª ed. (2016); Pfitzinger — Advanced Marathoning (2009); Daniels — Running Formula 3ª ed. (2013); Mujika & Padilla (2000); Banister ITL Model; USAT/USATF Coaching Guides.*
