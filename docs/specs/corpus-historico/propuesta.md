# El corpus histórico: planificar con lo que ya hiciste

> **Qué decide este documento.** El entrenador quiere pensar él la planificación
> —de lo general a lo particular— y que la máquina le traiga datos en vez de
> propuestas. Para eso, su histórico de TrainingPeaks tiene que dejar de ser un
> archivo muerto y convertirse en algo consultable: *«enséñame qué hice la
> última vez que estuve en esta situación»*.
>
> Sale de tres investigaciones (2026-08-22): el reconocimiento técnico de qué
> trae un export de TP y qué parsea el repo, el diseño del modelo del corpus, y
> el alta de atleta con su histórico.
>
> **Nada construido todavía.** Esto es el diseño y las decisiones pendientes.

## 1. El principio

**Lo general lo piensa el entrenador; lo particular puede ir semana a semana, y
ahí la IA ayuda.** El horizonte de materialización que ya está construido *es*
esa arquitectura: el plan largo vive como intención —suya— y la semana concreta
se materializa justo a tiempo, que es donde cabe la ayuda.

Lo que falta es la materia con la que decidir. Y no hay que inventarla: son sus
temporadas pasadas.

**Y una decisión de fondo: esto no es RAG.** Una planificación es una secuencia
con coordenadas, no prosa. Las preguntas que el entrenador quiere hacer —*«qué
puse en la semana 3 de base de un 70.3 con un atleta flojo de bici»*— son
consultas estructuradas. El RAG se queda con la doctrina en prosa, donde
funciona; el corpus va como datos consultables, que citan filas reales o no
contestan.

## 2. Lo que ordena el proyecto: el parser acierta el 14 %

Medido sobre 486 descripciones reales del propio histórico: **14 % parseadas,
69 % de pasos basura**. La causa está identificada y es tonta — el troceador
corta por `+` y `;`, y **el entrenador separa por espacio**.

Consecuencia: si el corpus se importara hoy, **el 86 % de sus entrenos entraría
como texto sin estructura**. Servirían para fecha y volumen; no para zonas, ni
peldaños, ni progresiones — justo lo que el corpus existe para poder consultar.

> **El arreglo del parser va ANTES que el corpus.** Es barato comparado con lo
> que desbloquea, y sin él el corpus nace medio ciego.

## 3. Los tres límites externos (TrainingPeaks)

Verificados hoy, no supuestos:

| Límite | Consecuencia |
|---|---|
| El export manual cubre **12 meses** | Varias descargas por atleta y periodo |
| **No hay export de roster** | Atleta por atleta, a mano |
| La **API de socios está cerrada** — y hoy TP ni acepta nuevos socios | No hay automatización posible a corto plazo |
| La **biblioteca de plantillas del coach no es exportable** | Sus plantillas se quedan fuera |

Con 10 atletas y 3 años, son ~30 descargas manuales. Es factible, pero es
trabajo del entrenador y conviene saberlo antes de comprometer el arco.

**Lo bueno**: el CSV trae el entreno **planificado y el completado en la misma
fila**. Es decir, en un solo fichero está *lo que mandó* y *lo que se hizo*.

## 4. La arquitectura

### Tablas propias, sin conexión a las vivas

El corpus va en tablas `corpus_*` **sin claves foráneas hacia las tablas del
plan vivo**. El argumento no es de gusto: este repo demuestra que «no toques
esto» no aguanta. Tres invariantes del documento canónico (F3, F6, G1) decían
exactamente eso y se violaban igual — J8, arreglado el 21-ago, era el motor
reescribiendo semanas ya vividas.

Con tablas separadas, que el motor pise el corpus deja de ser **cuestión de
disciplina** y pasa a ser **imposible**.

### El grano es el bloque

Sale de su propia doctrina: **la escalera es el mesociclo**. Un bloque completo
—con sus semanas y sesiones colgando— es la unidad que de verdad se compara
entre temporadas. Comparar semanas sueltas perdería lo que las hace
comparables: dónde estaban dentro del bloque.

### La identidad, aislada

Los atletas entran como **perfil anonimizado por temporada** —«N6 en nado, N4 en
bici, 8 h, 4 días, limitador bici»—, sin nombre y sin nada fisiológico. Y una
única tabla aparte enlaza perfil↔identidad real.

Así la consulta «este mismo atleta en temporadas anteriores» funciona, sin que
la identidad se filtre al resto del corpus ni a la capa de análisis. **El perfil
vale más que la identidad**: buscar «un atleta como este» *es* la consulta que
quiere hacer.

## 5. Las tres consultas y el premarcado

Las tres por igual, sobre una **coordenada de situación** que hace comparables
dos momentos (prueba, fase, semana dentro del bloque, perfil, limitador, días,
horas). Descarte duro: distancia distinta. El resto, gradiente con pesos **a
calibrar por el entrenador**.

**Premarcar recupera precedentes, no genera.** Y escalonado por confianza:

| Qué se propone | Cuándo |
|---|---|
| El tipo de semana | Siempre — es lo más robusto |
| El reparto de horas y zonas | Si hay perfil parecido |
| Los entrenos concretos | Solo con mapeo fiable al catálogo, y **reescalando al nivel del atleta actual — nunca copiando literal** |

Todo llega con su procedencia visible —*«esto sale de lo que hiciste con un
perfil parecido en marzo de 2024»*— y se acepta o rechaza. Es «propone, no
pisa» aplicado al histórico.

## 6. Qué desbloquea de la progresión adaptativa (R3)

**Corrección a lo que se dijo en la conversación**: importar el histórico **no
resuelve R3**. Desbloquea la grada **G1, y solo en parte**:

- Es **dosis, no intensidad** — el lector de CSV excluye a propósito las
  columnas de ejecución.
- Es **evidencia congelada** de un periodo sin plan nuestro detrás: **no puede
  alimentar el bucle vivo de adaptación**, que exige una semana real a la que
  aplicarse.
- **Nunca llega a G2**, que exige que el atleta registre en vivo.

Su valor real está en el **corpus** (qué funcionó históricamente) y en **rellenar
la ficha con evidencia** en vez de con los defaults silenciosos. Que no es poco:
hoy el motor asume ~44 valores en silencio porque la ficha está vacía.

**El estado real de la señal, re-verificado hoy**: `workout_assignments` ha
pasado de 8 a 2.724 filas — pero **siguen 0 completadas, 0 RPE, 0 sensación, 0
carga real**. El crecimiento es siembra del motor, no uso. De 28 atletas, 26 son
de prueba; de los 2 reales, 1 tiene cuenta.

## 7. Dos hallazgos técnicos que condicionan la construcción

1. **`workout_assignments.microcycle_id` es NOT NULL con clave foránea.** No se
   puede meter histórico ahí sin fabricar una jerarquía de planificación falsa.
   El histórico del atleta va en **tabla propia**.
2. **Todo dato importado choca con un CHECK de procedencia** — verificado en
   cuatro sitios (`workouts.source`, `athlete_field_history.updated_by_role`,
   `athlete_performance_history.source`, `athlete_injuries.source`). Hay que
   ampliarlos, y es mejor saberlo que descubrirlo a mitad.

**Infraestructura reutilizable ya en producción**: el lector de ZIP→CSV de
TrainingPeaks, y el patrón de importación con **pasada en seco + confirmación
numérica** de la biblioteca. Ninguno construido para esto, los dos aprovechables.

## 8. El orden

| | Paso | Por qué aquí |
|---|---|---|
| 1 | **Arreglar el parser** (troceo por espacio) | Sin esto el corpus nace ciego |
| 2 | **La prueba barata**: una temporada, un atleta | Valida el método antes de comprometer |
| 3 | Tablas del corpus + importador masivo | Con el método ya validado |
| 4 | El etiquetado (perfil + veredicto por temporada) | Es lo que convierte registro en doctrina |
| 5 | Las tres consultas | Lo que el entrenador usa al planificar |
| 6 | Premarcado y capa de análisis | Encima del corpus ya poblado |

**La prueba barata, en detalle**: coger **un CSV de una temporada**, reconstruir
la estructura —bloques, semanas, tipos, zonas— y enseñársela. Si dice «sí, esto
es lo que hice», el método está validado y se escala. Si dice «esto no se
parece», se ha gastado una tarde en vez de dos semanas.

## 9. Lo que decide el entrenador

**Bloqueantes** (sin esto no se empieza):

1. **¿Los CSV están en su disco?** Si sí, la prueba barata empieza mañana.
2. **¿Qué anota por temporada?** El mínimo propuesto: perfil del atleta
   entonces (nivel por disciplina, días, horas, limitador) y el **veredicto**
   (¿salió bien? ¿hubo que frenar?). Sin el veredicto el corpus enseña qué hizo
   pero no qué funcionó.

**Importantes, no bloqueantes:**

3. **¿`planned_tss` entra o no?** Es carga planificada, no fisiología medida —
   pero está en el borde de la línea que él mismo trazó.
4. **Confidencialidad entre atletas.** Nada cubre hoy este caso: cuando el
   sistema diga «con un perfil parecido hiciste esto», enseña el plan de un
   atleta a través de otro. Son sus prescripciones, pero conviene decidirlo a
   propósito y dejarlo escrito.
5. **¿Consentimiento del atleta?** Existe una app del atleta; importar sus años
   de historial es una decisión que quizá deba conocer.
6. Los pesos de la función de parecido, y el corte de qué se lee del CSV.

## 10. El resumen de temporada — el producto real (2026-08-26)

**Decisión del entrenador que reencuadra el arco**: lo que hay que extraer de una
temporada histórica NO es cómo están escritos los entrenos — es **la idea de la
temporada**. Y el resultado se **guarda**, para que el siguiente agente lea el
resumen en vez de volver a masticar 600 filas.

> **Para qué sirve, en sus palabras**: *«recordar al entrenador de dónde viene el
> atleta y hacia dónde va, en base a los objetivos. Y si ayudamos con IA, que la
> IA coja contexto»*.

Dos lectores, un solo documento: **él**, para situarse antes de planificar; y el
**copiloto**, como contexto en vez de improvisar.

### Cómo se produce

Una **llamada a un modelo por API**, una vez por temporada, cuyo resultado se
persiste. No es un agente en conversación: es una tarea de producción.

- **Barato**: 10 atletas × 3 temporadas = 30 llamadas, una sola vez.
- **Y esquiva el cuello de botella del parser**: un modelo lee
  `3x(6x200Z6 r=20")` y lo entiende sin necesidad de trocearlo. El parser sigue
  haciendo falta para meter entrenos ESTRUCTURADOS en el catálogo, pero **no
  para interpretar una temporada**. El corpus puede arrancar sin esperar a ese
  arreglo.

### Las dos reglas que lo separan de una máquina de inventar

1. **Procedencia obligatoria.** Si el resumen dice «bloque de umbral de seis
   semanas», tiene que decir *qué semanas*. Sin cita es prosa que nadie puede
   auditar — y luego alimenta decisiones de entrenamiento.
2. **El veredicto del entrenador va encima.** El modelo propone la lectura; él
   la confirma o la corrige. Ahí el resumen deja de ser una interpretación y
   pasa a ser **su doctrina**.

### Qué reglas de lectura ya están validadas

Ver `scratchpad/B5` y `B6` (dos temporadas, validación ciega). Lo que el modelo
debe saber al leer una temporada:

- **La consolidación anuncia el cierre del bloque** — 7 de 7 casos: la sesión
  consolidada es la última de su familia y hay frontera en ≤2 semanas. Patrón:
  acumular → acumular → consolidar → cerrar.
- **Su notación cambia entre temporadas** — 7 de 12 marcadores léxicos de 24/25
  desaparecen en 25/26. Trabajar sobre el esqueleto del texto, nunca sobre sus
  etiquetas.
- **El esquema de fuerza declara la fase** — cambió 6 veces y las 6 caen en
  frontera de bloque.
- **Hay dos calendarios superpuestos** (el suyo y el del club de natación,
  nov→may): separarlos antes de interpretar, o la natación se lee como ruido.
- **Las competiciones pueden no tener fila**: se deducen por la forma —
  afinamiento, brick de víspera, y días de silencio después.
- **Nunca usar lo ejecutado** para detectar estructura: produce fronteras falsas
  (una bajada de 3 semanas resultó ser que el atleta dejó de subir archivos).
