# Autoría directa del entrenador — "un TrainingPeaks a lo bestia"

> [!NOTE]
> **El arco que este esbozo anunciaba arrancó y lleva un mes de obra** (todo
> `docs/specs/autoria-directa-entrenador/`, más la rejilla de la celda y el copiloto de
> biblioteca). Su condición de arranque —«cuando cerremos el arco actual»— ya se cumplió.
>
> **El norte que fija NO ha caducado y por eso el documento se queda**: que el entrenador
> tarde lo mínimo en crear una planificación y asignar entrenos, con la IA de copiloto y no
> de único camino. Eso sigue siendo el objetivo de fondo. Lo que caduca de aquí es la lista
> de paridad con TrainingPeaks, que hay que contrastar contra la app de hoy antes de usarla.
> *Anotado el 2026-08-24.*

> Estado: **ESBOZO / SIGUIENTE OBJETIVO GRANDE** (anotado 2026-07-17). Se diseña en detalle y
> se arranca cuando cerremos el arco actual (entrenos complejos + evidencia).
> Memoria: `project_autoria_directa_tp`, refina `product/north-star`.

## El cambio de paradigma

Hasta ahora hemos priorizado que **la IA (agentes) genere todo**: planes, mesociclos, entrenos.
El siguiente salto es el **opuesto complementario**: que el **ENTRENADOR conduzca directamente
desde la interfaz** — que pueda crear y editar entrenos y planificaciones (macrociclos,
mesociclos, microciclos) **él mismo**, de la forma más **sencilla, rápida, dirigible e
intuitiva** posible. La IA deja de ser el único camino y pasa a ser **copiloto/asistente**.

## El norte (la métrica que manda)

**Que el entrenador tarde el MÍNIMO tiempo posible en (a) crear una planificación y (b) asignar
entrenos a esa planificación.** Todo lo demás se subordina a eso: menos fricción, máxima
capacidad de dirigir, máxima intuición. Referencia de producto: **TrainingPeaks** — igualarlo
"a lo bestia" y que además se pueda **consultar CUALQUIER información de la app** sin fricción.

## Qué implica (paridad TrainingPeaks)

- **Autoría directa de la estructura**: crear/editar macro, meso y micro a mano, rápido, sin
  depender del copiloto (el copiloto ayuda, no es obligatorio).
- **Asignar entrenos a días muy rápido**: arrastrar/soltar, quick-add, duplicar, repetir semana,
  plantillas, atajos de teclado — el calendario como centro de gravedad.
- **Consultar cualquier dato sin fricción**: búsqueda global, navegación fluida, datos del
  atleta (umbrales, carga, historial) siempre a mano, saltar entre atleta ↔ plan ↔ biblioteca
  sin perder el hilo.
- **Baja fricción de punta a punta**: menos clics, menos diálogos, edición en línea, defaults
  inteligentes, deshacer fácil.

## Relación con lo ya construido (no partimos de cero)

Ya existe base que esto ESCALA a una autoría directa completa y pulida:
- Plan editable (~80% ya existía) + foto editable a mano (el motor no pisa lo editado).
- Celda de la foto, calendario por día, modos de bloque.
- Catálogo/biblioteca + bloques como piezas + familias + propagación.
- Copiloto (dual planificación/biblioteca), voz, RAG citado.
- Investigación previa: `research_trainingpeaks_comparison` (UX, modelo de datos, gaps),
  `reference_trainingpeaks_atp_periodization`, `project_diales_modos_plan_editable`.

## A esbozar cuando arranquemos (no ahora)

- Inventario de fricción actual: cronometrar los caminos "crear plan" y "asignar entreno" hoy.
- Mapa de superficies TrainingPeaks-like: calendario, quick-add, drag&drop, plantillas de
  semana, biblioteca a un clic, búsqueda global.
- Dónde la IA es asistente opcional (sugerir, autocompletar) vs. dónde el entrenador va directo.
- Métrica objetivo: tiempo-a-plan y tiempo-a-asignación medibles antes/después.

**Este documento es un ESBOZO**: fija la dirección y la métrica-norte para no perderlas. El
diseño detallado y el plan por fases se hacen al cerrar el arco de entrenos complejos.
