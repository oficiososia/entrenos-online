# Gym / fuerza en la periodización — v1: la pista de gym en la foto

> Estado: **propuesta para revisión**. Fecha: 2026-06-29.
> v1 = sesiones de fuerza por semana y fase en la foto (fila "GYM Nº ses"), fundamentado en la
> doctrina verificada. v2 = catálogo de ejercicios + sesiones concretas (series/reps/%1RM).

## 1. Estado actual (mapeado)

- **Existe pero MUERTO/vacío**: disciplina `gimnasio` (id 4) en DB; la fila "GYM Nº ses" ya se
  pinta en `components/periodization/periodization-foto.tsx:980-1013` leyendo
  `microcycle_plan_volume.plan_volume_by_discipline['gimnasio'].planned_sessions_count`;
  `athletes.includes_gym` (read/write/UI) **nunca se consume**; slot `muscular_force` en el
  week-planner nunca se propone.
- **Falta el cerebro**: `lib/periodization/seed-plan-volume-core.ts` tiene `DISCIPLINES` cableado a
  3 (natacion/ciclismo/carrera), sin gym; el motor nunca genera filas de gym.

Conclusión: la **pantalla y el flag están**; solo hay que rellenar la fila con sesiones/semana.

## 2. Doctrina (verificada — ver docs/metodologias/fuerza.md y memoria reference/gym-fuerza)

- La fuerza pesada (>=80% 1RM) **mejora economía y rendimiento de resistencia sin subir VO2max ni
  masa** (Llanos-Lagos 2024/2025; Vikmoen 2016; Luckin-Baldwin 2021).
- Al acercarse la competición **NO se baja la carga, se baja el volumen/frecuencia** (1 sesión
  pesada/semana mantiene la fuerza — Spiering 2021).
- Fases de fuerza (Bompa/Friel, marco doctrinal) mapeadas a las del plan, y **sesiones/semana**:

| Fase del plan (meta) | Fase de fuerza | Sesiones/sem (v1 por defecto) |
|---|---|---|
| base | Adaptación Anatómica → Fuerza Máxima | 3 |
| build | Fuerza Máxima → Conversión | 2 |
| peak | Potencia + mantenimiento | 1 |
| race / taper | Mantenimiento (carga alta, vol mínimo) | 1 |
| (transición) | AA / regeneración | 1 |

Las sesiones se modulan por tipo de microciclo (descarga reduce; reusar
`MICROCYCLE_TYPE_FACTORS` con criterio: en gym, una descarga puede quitar 1 sesión, no escalar
fraccionado). La fuerza es **transversal** (no depende de la metodología de zonas) → en v1 es un
**default determinista por meta-fase**, no por metodología.

## 3. Alcance v1

1. **Consumo de `includes_gym`**: solo se planifica gym si `athletes.includes_gym = true`.
2. **Sembrar la fila GYM**: que el motor de volumen (`seed-plan-volume-core` / `fillFotoGridCore`)
   genere filas en `microcycle_plan_volume` para la disciplina `gimnasio` con
   `planned_sessions_count` = sesiones/semana de la tabla §2 según la meta-fase del microciclo
   (vía `motorPhaseFromTrainingPhaseCode` / `phase-map`), modulado por tipo de micro. Eso rellena
   la fila "GYM Nº ses" que ya existe en la foto.
   - `planned_duration_s` del gym: opcional en v1 (una duración típica por sesión, p.ej. 45-60 min,
     o dejar null y mostrar solo nº sesiones). Decidir: v1 = solo nº sesiones (lo que muestra la
     fila); horas de gym = futuro.
3. **Editable a mano**: la celda de la fila GYM ya es editable (`upsertPlanVolume`), así que el
   coach puede ajustar sesiones por semana. Respetar overwrite/fill-empty como el resto.

## 4. Dónde vive la doctrina (sesiones/semana por fase)

Decisión (a confirmar con el mapeo del RAG/DB):
- **v1**: una constante determinista por meta-fase en el dominio (p.ej. en `discipline-volume.ts`
  o un módulo `strength-volume.ts`), reutilizada por el seed. Simple, transversal.
- **Futuro**: override por metodología/atleta en `methodology_phase_guidance` (una columna
  `gym_sessions_per_week`) o por preferencias del atleta.

## 5. Copiloto (v1.5, opcional)

Extender el copiloto para moldear el gym por voz: "más fuerza en base", "quita el gym en pico",
"sube a 3 sesiones en construcción" → ajusta `planned_sessions_count` de la disciplina gimnasio en
los microciclos de esa fase (vía una acción análoga a `upsertMicrocycleZoneTargets`, o reusando
`upsertPlanVolume`). No bloquea v1.

## 6. Fuera de v1 (v2+)

- Modelo de **estructura de fuerza** (series × reps × %1RM × descanso) — tabla nueva, distinta del
  modelo de zonas.
- **Catálogo** de entrenos de fuerza (seed por nivel) + que el motor proponga **sesiones concretas**.
- **TSS / carga** de fuerza integrada.
- Programación inteligente alrededor de los días duros de resistencia (interferencia).

## 7. RAG / metodología

La doctrina se guarda como `docs/metodologias/fuerza.md` (formato del resto de metodologías, con
citas/DOIs) y se **ingesta al RAG** para que el copiloto la pueda citar (`search_knowledge`).
Si el formato exige registrar la metodología en `training_methodologies`, se añade una entrada
"Fuerza para resistencia" (transversal, no de zonas). A confirmar con el mapeo de la ingesta.
