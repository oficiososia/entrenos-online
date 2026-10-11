# Diseño: Plantilla del entrenador → Adaptador por modelo → Guardarraíles

> Origen: sesión 2026-07-31. El enfoque "el motor determinista decide todo y el
> LLM rellena huecos con esposas" no converge en calidad. Evidencia dura en
> `docs/_archivo/specs/eje2-contenido/ab-mini-vs-gpt5.md` y `ab-modelos-5.6.md` (A/B con
> gpt-5.6-sol): un modelo frontera comete LOS MISMOS errores que mini porque
> obedece un contrato equivocado. Este documento invierte la asignación de
> autoridad.

## 0. Tesis: las reglas no sobran — están a la altura equivocada

| Altura | Hoy | Evidencia del fallo | Debe ser |
|---|---|---|---|
| **Forma** (composición del entreno) | PROHIBIDA por schema: `superRefine` de `lib/ai/catalog-generators.ts` exige reps no-crecientes y tamaño no-decreciente → veta pirámides y compuestos | La escalera real del coach usa `4x(1000+2000+1000)`, pirámide `5000+4000+3000+2000+1000`; ambos modelos solo pudieron emitir `NxD` monótono | **Libertad del modelo** (gramática de compuestos permitida; la puntúa el juez, no la prohíbe el schema) |
| **Dosis** (cuánto por zona) | LIBRE en el camino genérico (los topes solo existen en el generador de natación) | sol emitió `1x2300 Z6 continuo` y `92x25`; el tope real del coach en Z6 nado es ~300m continuo | **Ley del código**: topes por zona×disciplina×nivel, SIEMPRE, post-generación |
| **Estructura** (qué semana, qué día, qué intención) | La decide el motor por heurística; el coach no tiene dónde declararla | No existe "martes = calidad carrera"; `session-scheduler.ts` adivina cada pasada | **Autoridad del entrenador**: plantilla + patrón de días declarativo |

Regla de oro del diseño: **el entrenador manda en la estructura, el código manda
en la dosis, el modelo manda en la forma.**

## 1. Las tres capas

### L1 — Plantilla del entrenador (sin IA)

Entidades nuevas, paralelas a las reales, SIN `athlete_id` y con tiempo
RELATIVO (el informe de viabilidad de plantillas detalla el porqué: fechas
absolutas y RLS encadenada a `athletes.coach_id` impiden reutilizar las tablas
actuales):

- `plan_templates` (owner = coach, nombre, metodología, distancia objetivo).
- `template_blocks` (fase, semanas relativas 1..N, patrón de carga, intención).
- `template_slots`: la celda mínima = `(week_offset, day_of_week 1-7 | null,
  disciplina, zona/intención, es_larga, familia_opcional, banda_de_dosis)`.
  `day_of_week` null = "que lo coloque el scheduler"; con valor = **fijado por
  el coach** (el display de días).
- `template_week_pattern` (opcional, azúcar de UI): "martes calidad carrera,
  jueves series bici, domingo largo" como valores por defecto de los slots.

UI: editor tipo la rejilla semanal existente (`microcycle-grid.tsx` /
`day-cell.tsx` ya son el patrón), en modo relativo. "Guardar plan como
plantilla" desde un plan real es el atajo de adopción (el remapeo fecha→offset
ya existe en `lib/periodization/duplicate-week.ts`).

**Con L1 sola la app ya es usable**: asignar plantilla → materialización
determinista con las piezas actuales (`instantiate` = hermano de
`orchestrate_macro_materialize`; reescalado por nivel/banda con
`resolveDisciplineLevels` + `seedPlanVolumeCore` + `resolveWithRule`). Cero IA
en el camino crítico.

### L2 — Adaptador por modelo (aquí SÍ entra la IA, con el contexto completo)

Un acto puntual: **"adaptar plantilla a atleta"**. Una llamada grande (o una
por mesociclo) con TODO el contexto:

- Entrada: plantilla completa + perfil (niveles por disciplina, umbrales,
  `available_days`, historial 28d, evento y fecha, notas/lesiones) + doctrina
  de la metodología (RAG citado).
- Salida (structured): plan materializado PROPUESTO — dosis concreta dentro de
  la banda de cada slot, sesión elegida (catálogo si la familia tiene
  peldaños / computada si es continua / generada si falta), reordenación
  cuando `available_days` choca con el patrón (propone y MARCA el conflicto,
  no lo esconde), y el porqué de cada desviación.
- **Propone, no pisa**: entra como propuesta con diff revisable (patrón
  `ai_plan_proposals`/`generated_status` ya existente). El coach acepta por
  bloque o por sesión.

Este es el lugar donde un modelo frontera rinde de verdad (entender el todo y
personalizar), no rellenando celdas sueltas. Coste estimado por adaptación:
céntimos con mini, ~$0.3-0.8 con sol — asumible como acto puntual y es el
A/B natural para decidir modelo con datos.

### L3 — Guardarraíles duros (código, post-modelo, siempre)

Validadores deterministas que se ejecutan sobre CUALQUIER salida (modelo o
humano) y que rechazan-y-regeneran la pieza concreta, nunca el plan entero:

1. Dosis máxima por zona×disciplina×nivel (generalizar los topes que natación
   ya tiene a bici/carrera).
2. Tope de bloque continuo por zona (Z6 nado ≤ tope por nivel; etc.).
3. Separación ≥48h entre duras, ≤1 dura/día, no 2 duras cruzadas
   (`session-scheduler.ts` ya lo sabe — pasa de heurística a validador).
4. Anti-duplicado semanal (en curso, F0).
5. Escalera: monotonicidad SOLO si la familia la declara; descarga baja un
   peldaño (en curso, F0).
6. Piscina: múltiplos y nadabilidad (ya existe en swim).

Y en sentido inverso: **eliminar** las reglas de forma del `superRefine`
(pirámides/compuestos dejan de estar prohibidos; la calidad de forma la juzga
el juez versionado, no el schema).

## 2. Qué cambia respecto a hoy (en una frase por motor)

- Motor A (foto): sigue siendo el materializador determinista, pero obedece el
  patrón de días del coach en vez de adivinarlo.
- Motor B (chat/generar semana): se convierte en el Adaptador (L2) — deja de
  seleccionar celda a celda sin contexto.
- Motor C (wizard fases legacy): se retira.
- Motor D (workout_variations): se retira o se convierte en caché del L2.
- Los 4 cursores de escalera → UN estado: el peldaño vive en el plan
  materializado y `athlete_family_progress` es la única memoria entre planes.

## 3. Camino de entrega

- **F0 (hoy, en paralelo)**: anti-duplicado + semilla, descarga/peldaño en ruta
  IA, harness + bug de duración de mesos. Sin esto, cualquier cosa nueva
  hereda la vergüenza.
- **F1 (esqueleto usable)**: tablas template + patrón de días + "guardar como
  plantilla" + instantiate determinista. App usable sin IA.
- **F2 (adaptador)**: la llamada grande con diff review. A/B mini vs sol AQUÍ,
  medido con `ai_usage` + juez.
- **F3 (contenido)**: contrato nuevo del generador (compuestos permitidos +
  topes por zona) → regenerar catálogo offline (candidato: sol, ~$100-180
  one-off) → decidir doctrina de escalera con el coach (iso-volumen vs +20%
  volumen/semana — pregunta abierta, cambia la redacción de todo el catálogo).

## 4. Decisiones abiertas (para el coach)

1. Doctrina de escalera: ¿iso-volumen (docs) o +20%/semana (su histórico R3)?
   ¿O por zona (iso en Z4-Z6, +volumen en Z1-Z2)?
2. ¿La adaptación puede mover una sesión de día si el patrón del coach choca
   con `available_days` del atleta, o solo avisar?
3. Granularidad del diff de adaptación: ¿aceptar por bloque o sesión a sesión?
