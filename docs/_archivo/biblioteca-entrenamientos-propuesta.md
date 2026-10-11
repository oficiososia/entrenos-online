# Biblioteca de entrenamientos — Propuesta de rediseño

> ## ⚠️ AVISO 2026-08-21 — la visión se cumplió; el §1 describe una app de junio
>
> Los seis problemas del §1 fueron el motivo de escribir esto, y tres ya no existen: la
> sesión no tiene tres huecos fijos (`session_segments` es una lista ordenada con cinco
> tipos — calentamiento · principal · transición · vuelta a la calma · libre), el
> microciclo no se pega a mano (hay una cascada atleta → periodización → semana → fecha)
> y los bloques sí se reutilizan entre sesiones (`session_segments.workout_id`).
>
> Se conserva porque es la **visión de producto** del catálogo, no el estado. Para el
> estado: [`biblioteca/INVENTARIO.md`](../biblioteca/INVENTARIO.md).


> Documento para decisión del entrenador. Explica cómo queremos que funcione la
> biblioteca y deja marcadas las **decisiones abiertas** donde tú eliges la
> opción que veas mejor. No hay nada implementado todavía: esto es el plan.

---

## 1. El problema hoy

Ahora mismo crear entrenamientos es confuso porque hay **dos sitios distintos**
que hacen cosas parecidas y se pisan:

- **"Nueva pieza"** (`/library/new`): pestañas de Calentamiento, Bloque
  principal, Vuelta a la calma y "Sesión completa".
- **"Constructor de sesiones"** (`/sessions/new`): el sitio donde de verdad se
  arma una sesión, con tres huecos (calentamiento / principal / vuelta a la
  calma) y arrastrar-soltar.

Problemas concretos que esto causa:

1. **La pestaña "Sesión completa" no crea una sesión.** Por dentro guarda un
   bloque de texto, no una sesión real con sus partes. Es engañoso.
2. **La sesión es rígida:** solo permite 3 huecos fijos (calentamiento,
   principal, vuelta a la calma). No cabe una sesión con **dos bloques
   principales**, una **transición**, un **brick** (bici→carrera), series
   encadenadas, etc.
3. **Lo que montas con el editor visual de pasos no se guarda.** Hoy se pierde.
4. **Asignar a un atleta es incómodo:** hay que pegar a mano un código largo del
   microciclo. No hay un selector visual.
5. **No hay un catálogo de verdad.** Bloques, sesiones y plantillas viven en
   listas separadas, sin una forma única de buscar, previsualizar, duplicar,
   marcar favoritos o asignar rápido.
6. **No puedes reutilizar bloques entre sesiones.** Cada sesión se arma desde
   cero; no existe "guardar este bloque y volver a usarlo en otra sesión".

---

## 2. La visión

Un **único catálogo de entrenamientos** con dos piezas que se combinan, igual
que en TrainingPeaks / cualquier plataforma seria:

### Bloque
La unidad de construcción. Un calentamiento, una serie principal, una vuelta a
la calma, una transición… Tiene:
- Su **estructura** (ej. `4×8' Z4 r:2'`).
- **Disciplina, zona, objetivo, tags** (umbral, VO2max, técnica…).
- Opcionalmente, **progresión** (cómo escala según nivel del atleta y semana del
  mesociclo).

Los bloques viven en el catálogo y se **reutilizan** en muchas sesiones.

### Sesión
Una **lista ordenada y flexible de bloques** (los que quieras, en el orden que
quieras) + texto libre puntual cuando haga falta. Ya no hay 3 huecos fijos.

### Catálogo
Una sola pantalla para todo: buscar y filtrar (disciplina, tipo, zona, objetivo,
tags, duración), **previsualizar** la estructura, **duplicar**, marcar
**favoritos** y **asignar rápido** a un atleta. Tarjetas iguales para bloques y
sesiones.

---

## 3. Cómo sería tu flujo de trabajo

**Crear un bloque (rápido):**
> Escribes `4×8' Z4 umbral r:2'` o lo montas con el editor visual → le pones
> nombre, disciplina y tags → guardado. Ya está en el catálogo para reutilizar.

**Armar una sesión:**
> Arrastras bloques del catálogo a la sesión, en el orden que quieras (calienta,
> bloque 1, transición, bloque 2, vuelta a la calma…) → guardas. Cualquier parte
> que montes dentro de una sesión la puedes **"guardar como bloque"** para
> reutilizarla.

**Asignar:**
> Desde la tarjeta del catálogo o desde la sesión → eliges atleta y día con un
> selector visual (sin pegar códigos) → asignada.

---

## 4. Ejemplo (triatlón real)

Una sesión de "Brick largo" sería imposible hoy con 3 huecos fijos. Con N
bloques flexibles:

```
Sesión: "Brick Z3 prep. media distancia"
  1. Calentamiento bici — 15' progresivo            [bloque reutilizable]
  2. Bici principal — 3×12' Z3 r:4'                  [bloque reutilizable]
  3. Transición T2 — 2' cambio rápido               [bloque reutilizable]
  4. Carrera off-bike — 20' Z3 control de ritmo      [bloque reutilizable]
  5. Vuelta a la calma — 10' suave + estiramientos   [bloque reutilizable]
```

El mismo bloque "3×12' Z3 r:4'" lo puedes meter en otras sesiones sin volver a
crearlo.

---

## 5. Decisiones abiertas — tú eliges

Estas son las preguntas donde tu criterio de entrenador manda. Marca la opción
que prefieras en cada una (o propón otra).

### Decisión A — ¿Copia o referencia al reutilizar un bloque?
Cuando metes el bloque "3×12' Z3" en cinco sesiones y luego lo editas:

- **A1 · Referencia viva:** editar el bloque cambia las cinco sesiones a la vez.
  Potente para mantener tu metodología, pero peligroso si no quieres tocar
  sesiones ya planificadas.
- **A2 · Copia al insertar:** cada sesión se queda con su copia; editar el bloque
  original no toca las sesiones ya armadas. Más seguro, menos "una verdad única".
- **A3 · Tú decides al guardar:** preguntar "¿enlazar o copiar?" cada vez. Más
  control, un clic más.

> _Recomendación técnica: A2 (copia) por defecto + opción de "enlazar" para los
> que quieran plantilla viva. Evita sustos en planes ya entregados._

### Decisión B — ¿Dónde vive la progresión?
La progresión (cómo escala el bloque por nivel/semana) hoy está en el bloque.

- **B1 · En el bloque:** el bloque "sabe" progresar; al asignarlo a la semana 3
  de un atleta N6, se calcula solo.
- **B2 · En la sesión/plantilla de plan:** la progresión la define el plan, no el
  bloque. El bloque es "tonto" y reutilizable en cualquier contexto.

> _Recomendación: mantener B1 (ya funciona así) y dejar que la sesión solo
> ordene bloques._

### Decisión C — ¿Tipos de bloque cerrados o libres?
- **C1 · Lista cerrada:** calentamiento / principal / transición / vuelta a la
  calma / fuerza / técnica. Ordenado y consistente.
- **C2 · Etiqueta libre:** tú nombras el tipo. Máxima flexibilidad, menos
  consistencia para filtrar.

> _Recomendación: C1 con una lista que cubra triatlón (incluida transición y
> fuerza), ampliable más adelante._

### Decisión D — ¿Cómo creas un bloque, sobre todo?
- **D1 · Texto rápido** que el sistema interpreta (`4×8' Z4 r:2'`). Muy ágil.
- **D2 · Editor visual** de pasos (añadir intervalo, repetición, descanso). Más
  claro y sin ambigüedad.
- **D3 · Ambos**, empezando por texto y pudiendo afinar en visual.

> _Recomendación: D3 — texto para velocidad, visual para precisar._

### Decisión E — ¿Migramos lo que ya tienes?
Hay bloques, sesiones y plantillas creados. ¿Los conservamos tal cual en el
catálogo nuevo, o partimos de limpio?

- **E1 · Migrar todo** al modelo nuevo (más trabajo, no pierdes nada).
- **E2 · Empezar de cero** y dejar lo viejo en "archivado".

> _Recomendación: E1, migrar — el contenido tiene valor._

---

## 6. Pensado para dos consumidores: el catálogo y la IA

La biblioteca no es solo para mirar: el **motor de planificación con IA** la usa
para rellenar los planes. Por eso el diseño tiene una regla de oro:

> **Todo entreno se guarda con metadatos estructurados.** Nunca solo texto libre.

Campos mínimos obligatorios en cada bloque/sesión:

- **Disciplina** (natación / bici / carrera)
- **Tipo** (calentamiento, principal, transición, vuelta a la calma, fuerza…)
- **Zona(s)** de intensidad
- **Objetivo / tags** (umbral, VO2max, técnica…)
- **Duración estimada** y, si aplica, **volumen** (metros)

Esto sirve a la vez para:

1. **Que se vea bien en la biblioteca** → todas las tarjetas muestran lo mismo
   (título, disciplina, duración, tags, preview de estructura). Sin huecos ni
   tarjetas "mudas".
2. **Que la IA trabaje bien con ellos** → cuando el plan genera un día objetivo
   (ej. *bici, Z4 umbral, ~60'*), la IA puede **encontrar/sugerir** el bloque
   que case por disciplina + zona + objetivo + nivel + duración, y **estimar su
   carga (TSS)**.

El texto que escriba el entrenador se interpreta y rellena esos campos; si falta
algo, se le pide antes de guardar. El texto libre queda solo como nota
descriptiva, nunca como única fuente de verdad.

---

## 7. Qué NO cambia

- El motor de periodización IA (macro→meso→micro) sigue igual; solo cambia *qué*
  se asigna a cada día (ahora sesiones bien construidas).
- Las zonas, disciplinas, niveles y objetivos del sistema se mantienen.
- La progresión por nivel/semana que ya existe se conserva.

---

## 8. Siguiente paso

Cuando marques tus opciones en la sección 5, lo convertimos en el diseño técnico
(modelo de datos, migraciones y pantallas) y empezamos a construir por fases:

1. **Catálogo unificado** (buscar / filtrar / previsualizar / duplicar).
2. **Bloques reutilizables** de 1ª clase (con la decisión A aplicada).
3. **Constructor de sesiones flexible** (N bloques ordenados).
4. **Asignar visual** (selector de atleta + día, sin pegar códigos).
5. **Migración** del contenido existente.

---

_Marca tus respuestas a las decisiones A–E y seguimos._
