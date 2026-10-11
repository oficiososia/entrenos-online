# Simplificación del constructor de sesiones — Propuesta de diseño

> ## ⚠️ AVISO 2026-08-21 — su «§9 Convenciones verificadas» ya no lo está
>
> Ese apartado se titula *«verificados contra el código actual (no inferidos)»*, y por
> eso es el que más papeletas tiene de que alguien lo copie sin comprobar. Tres de esos
> hechos son falsos hoy:
>
> | Lo que dice el §9 | Lo que hay |
> |---|---|
> | «`workout_blocks` **NO** tiene columna `name`; el nombre vive en `notes`» | `name` existe en `lib/database.types.ts`, y `save-block-actions.ts` la escribe |
> | «El `microcycle_id` se introduce como texto UUID libre en un `<Input>`» | Es un `<Select>` de semanas; `session-builder.tsx` dice que «el coach nunca lo ve» |
> | §8 decisión C: «`variation_index` se deja como está (siempre `1`)» | Es el índice de peldaño de la escalera, y lo lee el motor en varios sitios |
>
> Sigue siendo cierto lo demás que comprobamos: `structure` duplicado en
> `workout_blocks` y `workouts`, la cascada de duración de tres niveles, y el editor
> de texto libre del segmento.
>
> Para saber qué hay hoy en el dominio, el censo generado:
> [`biblioteca/INVENTARIO.md`](../biblioteca/INVENTARIO.md).


> Documento para decisión del entrenador. Describe el problema real en el código,
> qué hacen las herramientas líderes y cómo lo simplificamos en tres fases de
> riesgo creciente. Las **decisiones abiertas** están marcadas para que tú elijas.

---

## 1. Resumen para el entrenador

El constructor de sesiones funciona, pero tiene demasiadas capas conceptuales
que se pisan entre sí: "bloque", "segmento", "workout" y "sesión" significan
cosas distintas según dónde estés mirando. Crear o guardar un entreno exige
rellenar campos que, en la práctica, el entrenador no conoce en el momento de
escribir la serie. El resultado es fricción en el flujo diario.

La propuesta es tres pasos de menos a más riesgo: primero aliviar la UX sin
tocar la base de datos, luego limpiar los campos duplicados, y por último
decidir si unificamos el concepto de bloque y sesión en un único árbol. Nada
de esto rompe el motor de periodización D4.3 ni borra datos existentes.

---

## 2. El problema hoy — modelo de 3 capas

### 2.1 Las cuatro representaciones que conviven

| Entidad | Tabla / archivo | Qué es realmente | Rol ambiguo |
|---|---|---|---|
| **workout_block** | `workout_blocks` | Plantilla de bloque (metadatos, taxonomía, duración) | A veces es "bloque reutilizable", a veces es "sesión completa" guardada |
| **workout** | `workouts` | Variación concreta de un bloque (structure JSONB) | `variation_index` se usa como proxy de nivel sin documentación |
| **session_segment** | `session_segments` | Ranura dentro de una sesión (warmup/main/cooldown/transition/free) | Puede contener un workout o texto libre; la misma ranura hace dos cosas |
| **workout_assignment** | `workout_assignments` | Asignación de una sesión a un atleta + fecha | Depende de `microcycle_id` que hoy el coach pega a mano |

### 2.2 Fricciones concretas (verificadas en el código)

| Fricción | Dónde se ve | Impacto |
|---|---|---|
| **"Bloque" significa 3 cosas** | En la UI aparece como "Añadir bloque" (ranura), "bloque reutilizable" (workout_block) y "Sesión completa" (bloque largo) | Confusión conceptual al leer o editar |
| **No hay columna `name` en `workout_blocks`** | `save-block-actions.ts:252` — el nombre se guarda en `notes: name.trim()` | El campo que el coach llama "nombre" vive en una columna pensada para notas |
| **`target_duration_seconds` / `target_volume_meters` duplicados** | En `workout_blocks` Y en `session_segments` (via `SlotState`) Y en `workouts` | ¿Cuál es la fuente de verdad? El builder usa el override del segmento → workout → null (tres niveles de fallback, `session-builder.tsx:87-92`) |
| **`variation_index` como proxy de nivel no documentado** | `save-block-actions.ts:274` inserta `variation_index: 1` siempre; el campo existe pero su semántica no está definida en código ni en UI | Confusión a la hora de escalar o documentar variaciones por nivel |
| **`structure` JSONB duplicado** | El campo existe en `workout_blocks` Y en `workouts`; la action inserta el mismo JSON en ambas tablas (`save-block-actions.ts:253,276`) | Desincronización posible; no está claro cuál leer |
| **Asignar exige UUID de microciclo a mano** | `session-builder.tsx:660` — el comentario en el propio código lo dice: "se hace introduciendo manualmente el `microcycle_id`" | El coach tiene que copiar y pegar un UUID de la base de datos para asignar una sesión |
| **Guardar bloque exige 5 campos obligatorios** | `save-block-dialog.tsx` valida name + discipline + zone + objective + level antes de guardar | Crea fricción justo cuando el coach quiere guardar rápido para reutilizar más tarde |

---

## 3. Qué hacen las herramientas líderes

### 3.1 Las 6 primitivas convergentes

Zwift, Garmin, TrainingPeaks, Intervals.icu y Xert convergen en el mismo
conjunto mínimo, con distinto nombre pero idéntico concepto:

| Primitiva | Qué hace | Equivalente en el Excel del coach |
|---|---|---|
| **Warmup** | Ramp-up progresivo desde baja intensidad | `15' progresivo Z1-Z3` |
| **SteadyState** | Esfuerzo constante sostenido | `20' Z3`, `30' umbral` |
| **Interval** | Alternancia trabajo/descanso N veces | `4x8' Z4 r=2' Z1` |
| **Ramp** | Progresión lineal entre dos intensidades | `10' ramp 50%→75%` |
| **Cooldown** | Ramp-down al final | `10' suave Z1` |
| **Repeat** | Grupo anidado que se repite N veces | `2x(3x200Z6 r=100Z1)` |

Todas las plataformas resuelven el **target de intensidad por atleta al ejecutar**,
no al crear la plantilla. La biblioteca guarda "Z4" o "% umbral", y el
dispositivo del atleta convierte eso a vatios o ritmo según su FTP/LTHR.

### 3.2 La entrada por texto: los ejemplos literales

**Intervals.icu** — sintaxis de texto plano, la más ágil:
```
Warmup
- 10m ramp 50%-75% 90rpm

Main Set 4x
- 8m 88-93% FTP 95rpm
- 2m Z1 85rpm

Cooldown
- 8m ramp 50%-40% 80rpm
```

**Zwift (.zwo)** — XML estructurado, pensado para automatizar:
```xml
<Warmup Duration="600" PowerLow="0.50" PowerHigh="0.75" Cadence="90"/>
<IntervalsT Repeat="4" OnDuration="480" OnPower="0.90"
            OffDuration="120" OffPower="0.50" Cadence="95"/>
<Cooldown Duration="480" PowerLow="0.50" PowerHigh="0.30"/>
```

El patrón común: **texto o XML, pero siempre con repeat explícito y target
abstracto**. Ninguno guarda "220 vatios para Juan" en la biblioteca; guardan
"90% FTP" y cada atleta lo resuelve a su número.

### 3.3 Dos filosofías de mercado

| Filosofía | Plataformas | En qué consiste |
|---|---|---|
| **Automatización IA** | TrainerRoad, TriDot, Garmin Coach AI | El sistema genera el plan completo; el coach apenas edita. La biblioteca es interna, no se gestiona a mano. |
| **Control manual + biblioteca** | TrainingPeaks, Today's Plan, Intervals.icu, Final Surge | El coach construye su biblioteca y arrastra workouts al calendario. La entrada rápida (texto o shortcuts) es la clave de velocidad. |

Entrenos-online está en la segunda filosofía, que es la correcta para un
entrenador con metodología propia.

### 3.4 La ventaja que ya tenemos y está escondida

**El parser del Excel del coach ya existe en `lib/workouts/parser.ts`.** Entiende
la notación real de Borja:

```
4x400Z4 r=100Z1        → 4 series de 400m en Z4 con 100m de recuperación Z1
10x4'Z4                → 10 series de 4 minutos en Z4
2x(3x200Z6 r=100Z1)    → bloques anidados con descanso entre series
```

Hoy ese parser se ejecuta en procesos de importación/migración (servidor), no
desde la UI del builder. El coach nunca lo ve. Esta es la pieza más valiosa del
sistema y la más infrautilizada.

---

## 4. El modelo objetivo

### 4.1 El campo de texto como entrada de primera clase

Hoy el builder te pide primero una disciplina, un nivel, empezar a arrastrar
workouts y solo al final puedes guardar. El modelo objetivo invierte el orden:

> El coach escribe `10' Z1 / 4x(3' Z4 r=1' Z1) / 5' Z1` en un campo de texto,
> y la app lo parsea al instante mostrando una vista previa estructurada:
>
> ```
> ─── Calentamiento ─────────────────────────────
>   10' en Z1
>
> ─── Bloque principal ──────────────────────────
>   Serie 1/4  ·  3' en Z4
>   Recupero   ·  1' en Z1
>   (× 4)
>
> ─── Vuelta a la calma ─────────────────────────
>   5' en Z1
>
>   Total estimado: 27 min
> ```

Si el parser reconoce todo, la vista previa es interactiva (puedes ajustar
tiempos en la propia vista). Si hay algo que no entiende, lo marca en rojo con
sugerencia de corrección. El drag-and-drop visual sigue disponible para quien
lo prefiera; el texto es una vía alternativa, no un reemplazo forzoso.

### 4.2 Unificación conceptual: bloque y sesión como el mismo árbol

Un **bloque** es una lista ordenada de steps (pasos). Una **sesión** es también
una lista ordenada de bloques. La diferencia es solo de escala: el bloque es la
unidad mínima reutilizable; la sesión es el contenedor que agrupa varios bloques
para un día.

```
Sesión "Brick Z3 prep. media"
  ├─ Bloque: Calentamiento bici (15' progresivo)
  ├─ Bloque: Bici principal (3×12' Z3 r:4')
  ├─ Bloque: Transición T2 (2' cambio rápido)
  ├─ Bloque: Carrera off-bike (20' Z3)
  └─ Bloque: Vuelta a la calma (10' suave)
```

Cada bloque es reutilizable en otras sesiones. Esto ya está parcialmente en el
diseño actual (bloques guardados en `workout_blocks`), pero la representación
interna no lo refuerza limpiamente.

### 4.3 Target abstracto por atleta (ya existe en parte)

Las zonas Z1-Z8 del coach ya funcionan como target abstracto. La siguiente
iteración natural es que al **asignar** una sesión a un atleta, el sistema
resuelva "Z4 de bici para María → 280-310 vatios" basándose en su perfil, sin
que el coach tenga que especificar vatios en la plantilla.

---

## 5. Plan de migración por fases

### Fase 1 — Quick wins UX (sin tocar la base de datos)

Cambia la experiencia visible sin migrar ningún dato.

**Cambios:**

1. **Promover el campo de texto como entrada principal del builder.** El campo
   de texto libre que ya existe en cada segmento pasa a ser el primer campo que
   ve el coach, con un placeholder que muestra la notación soportada:
   `4x4'Z4 r=1'Z1` o `10' progresivo Z1-Z3`. El parser ya existe; solo falta
   conectarlo a la UI para mostrar la vista previa en tiempo real.

2. **Alias visual para el nombre.** Mientras `workout_blocks.notes` siga siendo
   el campo real del nombre, la UI lo etiqueta como "Nombre del bloque" en
   todos los formularios. Cuando en Fase 2 se migre a una columna propia, el
   cambio es transparente para el coach.

3. **Simplificar el diálogo de guardar bloque.** De los 5 campos obligatorios
   actuales (nombre, disciplina, zona, objetivo, nivel), solo disciplina y
   nombre son imprescindibles para guardarlo y que aparezca en la biblioteca.
   Los otros tres pasan a ser opcionales en la creación y se pueden completar
   después desde la ficha del bloque. No cambia ninguna columna; solo cambia
   qué validaciones son obligatorias en la UI.

4. **Selector visual para asignar.** El `microcycle_id` que hoy se pega a mano
   se reemplaza por un selector de atleta → mesociclo activo → semana. Los IDs
   se resuelven internamente; el coach solo ve nombres y fechas.

**Riesgo:** Bajo. No hay migraciones de base de datos. Solo cambios de UI y
servidor de rutas.

---

### Fase 2 — Consolidación de campos duplicados (migración DB pequeña)

Limpia la inconsistencia interna sin cambiar cómo usa la aplicación el coach.

**Cambios:**

1. **Añadir columna `name` en `workout_blocks`.** Una migración no destructiva
   crea la columna con el valor actual de `notes` como valor inicial para todas
   las filas. A partir de ahí, `notes` queda libre para notas reales del
   entrenador (no para el nombre). El código de `save-block-actions.ts` pasa a
   escribir en `name` en vez de `notes`.

2. **Definir source of truth único para `structure` JSONB.** El campo
   `structure` existe hoy en `workout_blocks` y en `workouts`. Se elige uno
   como autoridad (propuesta: `workouts.structure`) y el otro se depreca (queda
   null en nuevas filas; se elimina en el paso siguiente). La migración es
   aditiva: no borra nada hasta verificar que todo lee del sitio correcto.

3. **Eliminar `target_duration_seconds` redundante.** Los tres niveles de
   fallback del builder (`duration_seconds override > workout.target_duration_seconds > null`)
   se simplifican a uno solo. La duración vive en el workout; el segmento solo
   guarda un override si el coach lo cambia explícitamente.

**Riesgo:** Medio. Hay una migración de base de datos, pero es aditiva (add
column, backfill, switch reads). No cambia comportamiento visible.

---

### Fase 3 — Unificación conceptual bloque/sesión (cambio estructural)

Esta fase requiere una decisión de diseño tuya antes de empezar (ver sección 6).

**Lo que resuelve:**

- Clarifica que un bloque y una sesión son el mismo árbol de steps a distinta
  escala. Actualmente `workout_blocks` / `workouts` y `workout_sessions` /
  `session_segments` son árboles separados que se conectan con referencias. La
  propuesta unificada los trata como el mismo modelo.

- Reemplaza `variation_index` por un campo explícito de "variante" o lo
  elimina si decidimos que cada bloque es independiente.

**Riesgo:** Alto. Toca el esquema de tablas centrales. Requiere migración de
datos y revisión del motor de periodización. Solo tiene sentido hacerlo después
de que Fases 1 y 2 estén estables.

---

## 6. Decisiones abiertas para el entrenador

> Marca la opción que prefieras en cada decisión, o propón otra. Con tus
> respuestas convertimos esto en diseño técnico detallado.

---

> **[DECISIÓN A] — ¿El campo de texto reemplaza el drag-and-drop o lo complementa?**
>
> - **A1 · Texto como entrada principal, drag-drop como opción avanzada.**
>   El coach escribe; si quiere ajustar visualmente, puede hacerlo después.
>   Más rápido para el flujo diario. Requiere que el parser esté muy afinado.
>
> - **A2 · Ambos en paralelo desde el día uno.** El coach elige con qué empezar
>   (texto o visual) y puede alternar. Más trabajo de UX, pero no impone un
>   flujo único.
>
> - **A3 · Solo drag-drop, mejorado.** El campo de texto se queda como
>   importador secundario. El builder visual se simplifica (menos huecos fijos,
>   mejor flujo de guardado). Menor riesgo de cambio, pero no aprovecha el
>   parser que ya existe.
>
> _Recomendación técnica: A1. El parser ya funciona para la notación del Excel.
> Monetizar eso primero es el camino más corto al valor._

---

> **[DECISIÓN B] — ¿Arrancamos la Fase 3 (unificación bloque/sesión) después
> de Fase 2, o esperamos a validar en producción?**
>
> - **B1 · Avanzar las tres fases en secuencia.** Más cambio, más tiempo, pero
>   el modelo final queda limpio sin deuda técnica acumulada.
>
> - **B2 · Parar en Fase 2 y revisar.** Las Fases 1 y 2 ya resuelven el 80% de
>   la fricción. La Fase 3 solo se abre si hay una razón de peso (nueva
>   funcionalidad que la requiera).
>
> _Recomendación técnica: B2. Fase 3 es el cambio estructural más arriesgado;
> esperar a que las dos primeras estén en producción reduce el riesgo._

---

> **[DECISIÓN C] — ¿Qué hacemos con `variation_index`?**
>
> Hoy este campo existe en `workouts` pero siempre se inserta con valor `1`.
> Su intención original era representar variaciones del mismo bloque por nivel.
>
> - **C1 · Convertirlo en campo de nivel explícito.** "Este bloque está pensado
>   para atletas de nivel N3, N4 o N5" — un selector claro en la ficha del
>   bloque, que reemplaza el índice numérico sin semántica.
>
> - **C2 · Generar variaciones con IA.** El coach crea el bloque base; la IA
>   propone variantes adaptadas (más fácil, más difícil) que el coach aprueba.
>   Más potente, más trabajo de implementación.
>
> - **C3 · Eliminar el concepto.** Cada bloque es independiente. Si quieres una
>   variación más difícil, duplicas y ajustas. Simple y predecible.
>
> _Recomendación técnica: C1 a corto plazo, C2 en iteración posterior. C3 es
> válida si decides que la progresión la gestiona el plan, no el bloque._

---

> **[DECISIÓN D] — ¿Los 5 campos del diálogo de guardar bloque son todos
> necesarios en el momento de creación?**
>
> Los 5 actuales: nombre, disciplina, zona de intensidad, objetivo, nivel.
>
> - **D1 · Solo nombre + disciplina son obligatorios al crear.** Los otros tres
>   se pueden completar después desde la ficha del bloque. El coach guarda
>   rápido; luego refina.
>
> - **D2 · Mantener los 5 obligatorios.** La biblioteca necesita esos metadatos
>   para que la IA pueda encontrar el bloque correcto al generar un plan. Sin
>   zona y objetivo el bloque es "mudo" para el planificador.
>
> - **D3 · Obligatorios: nombre, disciplina, zona. Opcionales: objetivo, nivel.**
>   Punto intermedio: el planificador puede filtrar por disciplina y zona, que
>   son los dos criterios más usados.
>
> _Nota: la propuesta de biblioteca (doc `biblioteca-entrenamientos-propuesta.md`)
> ya estableció que los metadatos estructurados son importantes para la IA. D3 es
> el equilibrio razonable: no vacías el catálogo, pero reduces la fricción._

---

> **[DECISIÓN E] — ¿El parser de texto adopta la notación actual del Excel o
> pasamos a una sintaxis más legible tipo Intervals.icu?**
>
> La notación del Excel (`4x400Z4 r=100Z1`) funciona y el coach ya la conoce.
> La sintaxis de Intervals.icu (`Main Set 4x / - 400m Z4 / - 90s Z1`) es más
> legible para alguien que no la inventó, y se parece a lo que esperaría un
> futuro colaborador.
>
> - **E1 · Mantener la notación del Excel del coach.** Ya funciona. El parser
>   tiene ~70% de cobertura sobre las 2374 descripciones reales importadas. El
>   coach ya sabe escribirla.
>
> - **E2 · Migrar a una sintaxis más estándar (estilo Intervals.icu).** Más
>   legible, más fácil de enseñar a otro entrenador, más alineada con el
>   ecosistema. Pero requiere reescribir el parser y que el coach aprenda la
>   nueva forma.
>
> - **E3 · Soportar ambas.** El parser acepta las dos; la UI sugiere la más
>   legible pero acepta la del Excel. Más costoso de mantener.
>
> _Recomendación técnica: E1 a corto plazo. La notación del coach tiene el valor
> de ser la que ya usa en su flujo real. Se puede migrar a E2 más adelante si se
> incorporan nuevos entrenadores al equipo._

---

## 7. Qué NO cambia

- **El motor de periodización D4.3.** La estructura de fases (base, build,
  pico, taper, transición), el cálculo de volumen por disciplina y el score de
  calidad siguen exactamente igual. Las sesiones simplificadas se siguen
  asignando al mismo modelo de microciclos.

- **Los datos existentes.** Ninguna de las tres fases borra entrenamientos,
  bloques ni asignaciones. La Fase 1 no toca la DB. La Fase 2 es aditiva. La
  Fase 3 migrará los datos antes de deprecar tablas.

- **El calendario y las asignaciones.** La forma de ver el plan semanal del
  atleta no cambia. El selector visual de microciclo (Decisión A) es una mejora
  de UX, no un cambio de modelo.

- **Las zonas Z1-Z8 del coach.** Son la referencia de intensidad en toda la
  plataforma. No se reemplaza ni se añade otra escala.

- **La biblioteca existente.** Los bloques, sesiones y plantillas que ya están
  creados permanecen en el catálogo. La Fase 2 solo añade columnas; no elimina
  filas ni cambia el contenido visible.

---

_Cuando marques tus respuestas a las decisiones A–E, lo convertimos en el
diseño técnico detallado (modelo de datos, migraciones, pantallas) y arrancamos
la Fase 1._

---

## 8. Decisiones tomadas (2026-06-19)

| ID | Decisión | Opción elegida |
|---|---|---|
| **A** | ¿Campo de texto reemplaza drag-drop o lo complementa? | **A2** — Ambos en paralelo desde el día uno. El coach elige con cuál empezar y puede alternar. |
| **B** | ¿Arrancamos Fase 3 (unificación bloque/sesión) tras Fase 2? | **B2** — Parar en Fase 2 y revisar. NO se hace Fase 3 en esta ronda. |
| **C** | ¿Qué hacemos con `variation_index`? | **Backlog** — `variation_index` se deja como está (siempre `1`). Las variantes por nivel se generarán con IA en una iteración posterior, fuera del alcance de F1/F2. |
| **D** | ¿Los 5 campos del diálogo son obligatorios al crear? | **D2** — Se mantienen los 5 campos obligatorios (nombre, disciplina, zona, objetivo, nivel). La IA del planificador necesita esos metadatos para encontrar el bloque correcto. |
| **E** | ¿El parser mantiene la notación del Excel o migra a Intervals.icu? | **E1** — Se reutiliza `lib/workouts/parser.ts` tal cual. No se migra a otra sintaxis. |

**Alcance de la ronda actual:** Fase 1 + Fase 2 únicamente.

---

## 9. Plan técnico de implementación — Fase 1 + Fase 2

### Convenciones verificadas antes de planificar

Los siguientes hechos fueron verificados contra el código actual (no inferidos):

- `workout_blocks` NO tiene columna `name`. El nombre vive en `notes` (`save-block-actions.ts:252`).
- `structure` JSONB se inserta en `workout_blocks` (`save-block-actions.ts:253`) Y en `workouts` (`save-block-actions.ts:276`) — duplicado confirmado.
- La cascada de duración en `session-builder.tsx:87-92` tiene exactamente 3 niveles: override del segmento → `workout.target_duration_seconds` → `null`.
- El `microcycle_id` se introduce como texto UUID libre en un `<Input>` (`session-builder.tsx:725-734`). El comentario en el propio código dice "se conectará a un selector visual en una iteración posterior".
- El parser `lib/workouts/parser.ts` NO importa nada server-only; puede usarse en cliente.
- `FreeTextEditor` ya existe en `session-segment-row.tsx:463` con `<Textarea>` y callbacks `onChangeText` / `onChangeDurationSeconds` / `onChangeVolumeMeters`.
- El modo `"free"` en `SlotState` ya existe en `session-builder-types.ts`. La pantalla ya tiene el toggle "Convertir a texto libre" / "Texto libre" (`session-segment-row.tsx:380-436`).
- `getLibraryBlocksRaw` lee `structure` de `workout_blocks` (línea 128 de `lib/library/queries.ts`). Los tests de `find-similar-blocks.test.ts` confirman explícitamente que leen de `workout_blocks.structure`, no de `workouts.structure`.
- `fetchCoachAthletes()` existe en `lib/periodization/queries.ts:740` y ya se carga en `app/(app)/sessions/new/page.tsx`. La periodización por atleta se obtiene con `fetchPeriodizationsByCoach()` o `fetchPeriodizationById()`.
- Las migraciones recientes usan CTEs con `returning id`, sub-queries para FKs, comentarios explicativos y nombres en formato `YYYYMMDDHHMMSS_descripcion.sql`.

---

### Fase 1 — UX sin tocar la base de datos

> Sin migraciones. Sin cambios de schema. Solo UI y lógica de cliente/servidor de rutas.

---

#### F1-T1 — Entrada por texto como modo en paralelo al drag-drop en cada segmento

**Qué cambia:**

El builder ya tiene dos modos por segmento: `"workout"` (drag-drop) y `"free"` (texto libre). El modo `"free"` ya muestra un `<Textarea>` con texto sin estructura (`FreeTextEditor`). La tarea conecta ese textarea al parser para que el texto del coach se parsee en vivo con la notación del Excel (`4x400Z4 r=100Z1`).

Hoy el toggle entre modos es unidireccional desde "vacío" (botón "Texto libre") o desde "workout" (botón "Convertir a texto libre"). La mejora: en el estado vacío (`isEmpty`), `SegmentEmptyState` mostrará dos botones lado a lado — "Arrastrar workout" y "Escribir notación" — sin imponer ninguno por defecto.

**Archivos a tocar:**

| Archivo | Cambio |
|---|---|
| `components/sessions/session-segment-row.tsx` | `SegmentEmptyState`: añadir botón "Escribir notación" junto al existente. `FreeTextEditor`: añadir prop `disciplineCode` y conectar `parseResult` en tiempo real (llamada a `parseWorkout` del parser en cada keystroke con `useMemo`/`useCallback`). |
| `components/sessions/session-builder-types.ts` | Añadir campo opcional `parse_result?: ParseResult` a `SlotState` para transportar el resultado parseado hacia arriba si se necesita en el payload. |
| `lib/workouts/parser.ts` | No se toca. Se importa directamente desde el componente (ya es safe para cliente). |

**Criterio de "hecho":**
- En un segmento vacío aparecen las dos opciones de entrada sin que ninguna sea obligatoria.
- Al escribir `4x4'Z4 r=1'Z1` en un segmento en modo `"free"`, el componente llama al parser y tiene el resultado disponible (aunque en F1-T1 solo lo almacena en estado; F1-T2 lo renderiza).
- El drag-drop sigue funcionando exactamente igual. No hay regresión en el modo `"workout"`.

**Riesgo:** Mínimo. El parser es puro (sin efectos secundarios, sin imports server-only). El cambio es aditivo en `SegmentEmptyState`.

---

#### F1-T2 — Vista previa estructurada en tiempo real del texto parseado

**Qué cambia:**

Cuando el segmento está en modo `"free"` y el coach ha escrito notación, se muestra debajo del textarea una vista previa de la estructura parseada. El resultado del parser (`ParseResult`) contiene `structure: WorkoutStructure | null` y `status: "parsed" | "partial" | "unparsed"`.

- Si `status === "parsed"`: se renderiza la estructura como lista de steps (warmup, intervalos con reps, cooldown) y el total estimado en minutos/metros.
- Si `status === "partial"`: se muestra lo que se pudo parsear, y el fragmento no reconocido (`unparsedRemainder`) se marca en rojo con borde destructivo.
- Si `status === "unparsed"`: borde rojo en el textarea y mensaje "Notación no reconocida".

La vista previa es de solo lectura en F1 (en iteraciones futuras puede ser interactiva).

**Archivos a tocar:**

| Archivo | Cambio |
|---|---|
| `components/sessions/session-segment-row.tsx` | En `FreeTextEditor`, añadir `<ParsePreview parseResult={parseResult} />` debajo del textarea. |
| `components/sessions/session-segment-row.tsx` (nuevo subcomponente) | `ParsePreview`: recibe `ParseResult` y renderiza steps + duración total estimada. Marca `unparsedRemainder` en rojo. Puede vivir en el mismo archivo como función interna. |
| `lib/workouts/structure.ts` | Solo lectura — verificar qué campos tiene `Step` y `WorkoutStructure` para renderizarlos correctamente. No se modifica. |

**Criterio de "hecho":**
- Con `4x4'Z4 r=1'Z1` el coach ve: "4 × 4 min Z4 / rec 1 min Z1 / Total ~20 min".
- Con texto no reconocido (`"salidas largas por montaña"`) el textarea tiene borde rojo y mensaje de error claro.
- Con `status === "partial"` la parte reconocida se muestra y el texto no reconocido aparece en rojo.

**Riesgo:** Bajo. Es renderizado puro a partir del `ParseResult`. No hay efectos secundarios ni escritura a DB.

---

#### F1-T3 — Selector visual de microciclo (reemplaza el UUID a mano)

**Qué cambia:**

En `AssignSheet` (`session-builder.tsx:662`), el campo `<Input>` de UUID libre (`session-builder.tsx:725-734`) se reemplaza por un flujo de tres pasos:

1. **Atleta** — ya existe el `<Select>` con la lista cargada desde `fetchCoachAthletes()`.
2. **Periodización activa** — al seleccionar atleta, se hace una llamada al servidor para obtener las periodizaciones del atleta con `fetchPeriodizationsByCoach()` (ya existe, filtra por RLS). Se muestra un `<Select>` con las periodizaciones del atleta.
3. **Semana (microciclo)** — al seleccionar periodización, se obtienen sus mesociclos y microciclos. Se muestra un `<Select>` con etiquetas legibles: `"Semana del 23 jun — 29 jun (Build)"`. El `microcycle_id` (UUID) se resuelve internamente y nunca lo ve el coach.

La llamada al servidor se hace desde el cliente con una Server Action o un endpoint API (a elegir en implementación, preferentemente Server Action por consistencia con el resto del builder). El `onSubmit` de `AssignSheet` ya recibe `microcycle_id: string` — la firma no cambia.

**Archivos a tocar:**

| Archivo | Cambio |
|---|---|
| `components/sessions/session-builder.tsx` | Reemplazar el bloque `<Input id="assign-microcycle">` (líneas 718-736) por el selector en cascada de 3 pasos. Añadir estado local `[periodizationId, setPeriodizationId]` y `[microcycles, setMicrocycles]`. |
| `app/(app)/sessions/new/page.tsx` | No cambia. Los atletas ya se cargan. Las periodizaciones se cargarán de forma lazy en el cliente al seleccionar atleta. |
| `lib/periodization/queries.ts` | Crear función `fetchPeriodizationsByAthleteId(athleteId: string)` que devuelva `Array<{ id: string; name: string; mesocycles: Array<{ id: string; phase_name: string; start_date: string; microcycles: Array<{ id: string; week_start: string }> }> }>`. Esta función se puede construir sobre la lógica existente de `fetchPeriodizationsByCoach` filtrando por `athlete_id`. Alternativamente puede ser una nueva Server Action en `app/(app)/sessions/`. |

**Criterio de "hecho":**
- El campo UUID desaparece de la UI. El coach nunca ve un UUID.
- Al seleccionar atleta → aparece selector de periodización. Al seleccionar periodización → aparece selector de semana con fechas legibles y nombre de fase.
- Al pulsar "Guardar y asignar" el `microcycle_id` correcto se envía al servidor.
- El flujo sigue funcionando si un atleta no tiene periodización activa (mensaje claro: "Este atleta no tiene periodización activa").

**Riesgo:** Bajo-medio. Requiere una llamada adicional al servidor desde el cliente (lazy load). Si la llamada falla, mostrar mensaje de error y degradar al campo UUID como fallback temporal.

**Nota sobre la decisión D:** No se tocan los 5 campos obligatorios de `save-block-dialog.tsx`. La validación de nombre, disciplina, zona, objetivo y nivel permanece exactamente igual.

---

### Fase 2 — Migración aditiva de DB

> Hay migraciones de base de datos. Todas son aditivas (add column / backfill). Nada se borra en esta fase. El orden es: add column → backfill → switch writes → switch reads → deprecar (en F3 o posterior).

---

#### F2-T1 — Columna `name` real en `workout_blocks`

**Contexto verificado:**

`save-block-actions.ts:252` inserta `notes: name.trim()`. `getLibraryBlocksRaw` (líneas 124-135) lee `notes` de `workout_blocks`. El coach llama a ese campo "nombre del bloque", pero vive en `notes`.

**Migración SQL:**

Nombre de archivo: `supabase/migrations/20260620120000_add_name_to_workout_blocks.sql`

```sql
-- Añade columna `name` a workout_blocks para que el nombre del bloque
-- tenga su propia columna en lugar de abusar de `notes`.
-- Migración aditiva: backfill inmediato desde notes; notas reales
-- quedan en notes a partir de ahora.
-- Compatibilidad: toda lectura actual que use `notes` como nombre sigue
-- funcionando hasta que el código pase a leer `name`.

alter table public.workout_blocks
  add column if not exists name text;

-- Backfill: filas existentes cuyo notes contiene el nombre del bloque.
update public.workout_blocks
  set name = notes
  where name is null and notes is not null;

-- Índice para búsqueda por nombre (opcional pero recomendado).
create index if not exists workout_blocks_name_idx
  on public.workout_blocks (name);
```

**Cambios de código tras la migración:**

| Archivo | Cambio |
|---|---|
| `app/(app)/library/save-block-actions.ts:252` | Cambiar `notes: name.trim()` → `name: name.trim(), notes: null`. A partir de aquí `notes` queda libre para notas reales. |
| `lib/library/queries.ts` (función `getLibraryBlocksRaw`) | Añadir `name` al `.select(...)` junto a `notes`. Actualizar el tipo de retorno para incluir `name: string \| null`. |
| Cualquier UI que muestre el nombre del bloque leyendo `notes` | Cambiar a leer `name ?? notes` (fallback para filas antiguas sin backfill). Buscar con grep: `\.notes` en componentes de biblioteca. |

**Orden seguro:**
1. Aplicar migración (add column + backfill).
2. Cambiar `save-block-actions.ts` para escribir en `name`.
3. Actualizar reads para leer `name` (con fallback `?? notes`).
4. `notes` queda disponible para notas reales del coach.

**Riesgo:** Bajo. La columna `notes` no desaparece. El backfill es inmediato y determinista. No hay ventana de datos inconsistentes.

---

#### F2-T2 — Source of truth único para `structure` JSONB

**Contexto verificado:**

La investigación de grep muestra que `workout_blocks.structure` es leída activamente por:
- `lib/library/queries.ts:128` — `getLibraryBlocksRaw` la selecciona.
- `app/(app)/library/admin/regenerate/actions.ts:95` — escribe propuesta en `workout_blocks.structure`.
- ~~`lib/library/structure-shape-migration.ts:75` — clasifica el shape de `workout_blocks.structure`.~~
  Borrado el 2026-08-29: la migración `blocks:` → `steps:` está consumada. Medido en la
  base ese día: **0 filas** en shape OLD en `workout_blocks` (502), `workouts` (3.416),
  `workout_variations` (40) y `ai_workout_proposals` (0); el único sitio donde queda el
  shape viejo es `_migrate_7c_backup` (41 filas), que es la copia de seguridad de la
  propia migración. El backfill lo cerró
  `supabase/migrations/20260608150000_backfill_workout_blocks_structure.sql`.
- `lib/library/find-similar-blocks.test.ts:414-453` — test que lee explícitamente de `workout_blocks.structure` y documenta que es la fuente.
- `supabase/migrations/20260608150000_backfill_workout_blocks_structure.sql` — ya hizo un backfill de `workouts.structure` → `workout_blocks.structure`.

**Conclusión de la investigación:** La fuente de verdad real en el código actual es `workout_blocks.structure`, no `workouts.structure`. La propuesta original del documento (sección 5, Fase 2) sugería elegir `workouts.structure` como autoridad, pero eso contradiría el código existente y los tests. **Corrección al diagnóstico original: la autoridad es `workout_blocks.structure`.**

**Plan revisado:**

La duplicación existe: `save-block-actions.ts` escribe en ambas. El plan no es cambiar la autoridad sino dejar de escribir el duplicado en `workouts.structure` para nuevas filas.

**Migración SQL:**

No se requiere migración de schema en este punto (ambas columnas ya existen). El cambio es solo de código.

| Archivo | Cambio |
|---|---|
| `app/(app)/library/save-block-actions.ts:276` | Eliminar `structure: structure as unknown as ...` del insert en `workouts`. La fila en `workouts` tendrá `structure = null` para bloques nuevos. |
| `lib/library/queries.ts` | Verificar que toda lectura de `structure` usa `workout_blocks.structure` (ya confirmado). No cambiar. |
| `app/(app)/library/admin/regenerate/actions.ts` | No cambiar — ya escribe en `workout_blocks.structure`. |

**Nota:** Si en el futuro se quiere deprecar `workouts.structure`, se puede hacer en una migración separada con `alter table workouts drop column structure` una vez confirmado que cero lecturas la usan. Eso queda fuera del alcance de F2.

**Riesgo:** Bajo. Las filas existentes en `workouts.structure` no se tocan. Los nuevos bloques tendrán `workouts.structure = null`, que es consistente con lo que la migración `20260608150000` ya estableció como estado "vacío por defecto".

---

#### F2-T3 — Simplificar la cascada de `target_duration_seconds`

**Contexto verificado:**

La cascada de 3 niveles está en `session-builder.tsx:87-92`:

```ts
function effectiveDuration(item: SegmentItem): number | null {
  if (item.state.duration_seconds != null) return item.state.duration_seconds
  if (item.state.workout?.target_duration_seconds != null)
    return item.state.workout.target_duration_seconds
  return null
}
```

Y en `buildPayloadSegments` (líneas ~334-335):
```ts
duration_seconds: s.duration_seconds ?? s.workout.target_duration_seconds,
volume_meters: s.volume_meters ?? s.workout.target_volume_meters,
```

Los tres niveles de almacenamiento son:
1. `workout_blocks.target_duration_seconds` — duración maestra del bloque.
2. `workouts.target_duration_seconds` — viene de `workout_blocks!inner(target_duration_seconds)` en el query de `save-block-actions.ts:163`.
3. `session_segments.duration_seconds` — override por segmento.

**Plan:**

Este cambio es principalmente de código, no de schema. La semántica correcta ya está casi implementada: `session_segments.duration_seconds` es el override, y `workout.target_duration_seconds` viene del bloque. No hay columna redundante a deprecar en F2; la simplificación es conceptual.

La tarea concreta: eliminar el nivel intermedio donde el builder propaga `target_duration_seconds` del workout al estado del segmento como si fuera un override explícito. Solo hay dos niveles reales: duración del workout (del catálogo) y override del coach (en el segmento). La función `effectiveDuration` puede quedar igual — es semánticamente correcta. Lo que se simplifica es la documentación del contrato en `session-builder-types.ts` y asegurarse de que el payload no escriba `duration_seconds` en `session_segments` a menos que el coach lo haya cambiado explícitamente.

| Archivo | Cambio |
|---|---|
| `components/sessions/session-builder-types.ts` | Añadir comentario JSDoc a `SlotState.duration_seconds` que documente: "override explícito del coach; null = usar la duración del workout del catálogo". |
| `components/sessions/session-builder.tsx` | En `buildPayloadSegments`: cambiar `duration_seconds: s.duration_seconds ?? s.workout.target_duration_seconds` por `duration_seconds: s.duration_seconds ?? null` para no propagar la duración del workout como si fuera un override. El segmento en DB tendrá `null`; la UI la resolverá leyendo del workout al renderizar. |

**Riesgo:** Bajo-medio. Cambiar el payload puede afectar cómo se muestra la duración en vistas de calendario/detalle. Verificar que las vistas que muestran duración de segmento hacen el mismo fallback (segmento → workout → null) antes de aplicar.

---

### Orden de verificación (sin commit todavía)

Después de cada tarea de F1 o F2, verificar en este orden:

1. **TypeScript limpio:** `npx tsc --noEmit` — sin errores de tipo.
2. **Tests en verde:** `npm test` — sin tests rotos. Los tests de `lib/library/find-similar-blocks.test.ts` son especialmente críticos para F2-T2.
3. **Verificación contra DB real** (solo F2): usar Supabase MCP para confirmar que la migración se aplicó correctamente y que las filas tienen los valores esperados antes de cambiar el código de lectura.

---

### Tabla resumen de archivos por fase

| Archivo | F1-T1 | F1-T2 | F1-T3 | F2-T1 | F2-T2 | F2-T3 |
|---|---|---|---|---|---|---|
| `components/sessions/session-builder.tsx` | | | ✓ | | | ✓ |
| `components/sessions/session-builder-types.ts` | ✓ | | | | | ✓ |
| `components/sessions/session-segment-row.tsx` | ✓ | ✓ | | | | |
| `lib/workouts/parser.ts` | Solo import | | | | | |
| `lib/workouts/structure.ts` | | Solo lectura | | | | |
| `lib/periodization/queries.ts` | | | ✓ | | | |
| `app/(app)/library/save-block-actions.ts` | | | | ✓ | ✓ | |
| `lib/library/queries.ts` | | | | ✓ | | |
| `supabase/migrations/20260620120000_*.sql` | | | | ✓ | | |
