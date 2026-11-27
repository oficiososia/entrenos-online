# Nutrición — PROPUESTA (borrador parado, 27-nov-2026: censo y competidores; el diseño, pendiente)

Es un borrador: hay censo y competidores, falta la literatura y el diseño. No hay código, migraciones ni commit de código.

## Censo: lo que ya hay

- **Ninguna de las dos apps tiene nada de nutrición.** No hay tabla, pantalla ni prompt de IA sobre comida, geles o hidratos.
  - Los «kcal» que aparecen son las `calories` y los `kilojoules` del reloj. En Nexo salen en `app/(app)/actividades/[id]/page.tsx` y en `components/actividades/activity-card.tsx`.
  - En el entrenador, `components/periodization/resumen-de-la-semana.tsx` suma los kJ de bici.
- **Ya existe un brief de hidratación:** `docs/investigacion/hidratacion-y-calor-evidencia.md` (29-ago, unas 1.900 líneas, con citas). Su veredicto, en el §10:
  - nada de L/h ni de mg de sodio/h personalizados;
  - bandas baja / media / alta;
  - silencio por debajo de unos 60 min;
  - el protocolo de pesarse antes y después, repetido unas 4 veces;
  - la app nunca empuja a beber más.

  La tabla del §10(c) lista lo que no se puede decir nunca. Nadie cita todavía ese brief.
- **Piezas sobre las que encaja:**
  - **WBGT de Liljegren:** `lib/meteo/wbgt.ts`, espejo en las dos apps. En Nexo, además: `calor-del-dia.ts`, `sesion-al-aire-libre.ts` (heurística de interior o exterior), `tiempo-de-la-sesion.ts`, `tiempo-en-ruta.ts` y `ajuste-ritmo.ts`.
  - **Sesión planificada:** `workout_assignments.planned_duration_s` y `planned_tss`. El tiempo por parte y zona lo da `lib/library/tiempo-de-la-sesion.ts`.
  - **Lo que el atleta apunta tras la sesión:** `workout_assignments.athlete_rpe`, `athlete_feeling` y `athlete_feedback`, vía la RPC `athlete_log_assignment`. Es el sitio natural para «qué tomó y cómo le sentó»: un concepto, un sitio.
  - **Peso:** `athletes.body_weight_kg`. Su comentario en la base ya dice «flag RED-S».
  - **Carreras:** `carreras` y `athlete_goal_events` (la participación), en `20261014100000_carreras_compartidas.sql`. Los reglamentos tienen su propia propuesta en `docs/specs/reglamentos-carrera/propuesta.md`.
  - **Grupo:** `lib/grupo-social/privacidad.ts` ya excluye las `calories` de lo que se comparte. La nutrición no debería ir al grupo.
- **Lo legal:**
  - Los consentimientos viven en `consentimientos`; los textos, en `entrenos-atleta/lib/consentimientos/textos.ts`.
  - El texto de `salud` enumera sus datos uno a uno: lesiones, dolor, restricciones, peso, ciclo, notas, esfuerzo y sensaciones, y pulso. No incluye comida ni síntomas digestivos. Registrarlos obligaría a sacar una versión nueva del texto o un tipo nuevo de consentimiento.
  - Habría que actualizar también `docs/legal/evaluacion-de-impacto.md` y `docs/legal/registro-de-actividades.md`.

## Competidores (agente web, 27-nov; las URL están en su informe)

| Producto | Qué hace | Para el diseño |
|---|---|---|
| TrainingPeaks | Fueling Insights (jul-2025): kcal de grasa y de hidratos oxidados; solo bici, solo con potencia, modelo de San-Millán. Totales del día de MyFitnessPal. | Dice expresamente que es lo oxidado, no lo que hay que comer. |
| Supersapiens | Cerró en feb/mar-2024. | La glucosa continua no se sostuvo como negocio. |
| Precision Fuel & Hydration | Planner gratis (cuestionario). Test de sudor de 120–225 €. | Sin vista de entrenador y sin conexión con el plan. |
| Saturday | Plan hora a hora; conecta con TrainingPeaks e intervals.icu. 49,99 $/año, solo iOS. | — |
| Fuelin | Kcal y macros por el entreno; dietistas en plantilla (McCubbin). 139 $/año. | — |
| Hexis | Carb coding por semáforo; conecta con TrainingPeaks e intervals.icu; Coach Hub. Precio opaco. | — |
| intervals.icu | Campos `carbs_used` y `carbs_ingested`; desde feb-2026, macros en wellness. | Los usuarios se quejan de valores inflados. |

Lo que se repite:

- todos calculan los hidratos por sesión y por día a partir del entreno planificado y del hecho;
- el entrenador lo ve como un campo o un comentario, no como un panel propio;
- nadie pone un descargo médico visible; se apoyan en tener dietistas o en decir «no es una prescripción»;
- nadie tiene una API abierta de nutrición.

## Pendiente

- **La literatura** de hidratos por hora, periodización por g/kg, carga de hidratos, entrenar el intestino, RED-S y la fiabilidad de las estimaciones. El agente se paró antes de terminar.
- **El diseño por fases, el modelo de datos, los riesgos y las decisiones** (como mucho 4).
