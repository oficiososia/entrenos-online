# Copiloto de la foto — dar forma a la distribución por voz/chat

> Estado: **propuesta para revisión**. Fecha: 2026-06-29.
> Decidido con el entrenador: actúa a **dos niveles (macrociclo + mesociclo)**; por voz y chat;
> antes y durante ver la foto; el copiloto **propone** y el coach **acepta**.

## 1. Objetivo

El entrenador conversa con un copiloto (voz/chat) para **dar forma a la distribución de
zonas/horas** de la periodización en lenguaje natural, y la foto se re-renderiza. Es el "copiloto
que asiste en cada fase" aplicado a la foto.

## 2. Dos niveles

- **Macrociclo (todo el plan)**: intención de alto nivel que afecta a **toda la progresión**.
  Ej. *"quiero periodización inversa"*, *"más volumen general en base"*, *"adelanta la intensidad"*.
- **Mesociclo (un bloque/fase)**: refinamiento de **un bloque**.
  Ej. *"en construcción prioriza umbral"*, *"sube el volumen de la base"*, *"baja Z5 en el pico"*.

En ambos: el copiloto interpreta → **reescribe los targets de zona por fase** (y/o las horas) →
re-renderiza la foto. Disponible **antes** (sobre la foto recién sembrada por la metodología) y
**durante** (iterando).

## 3. Qué entiende → qué transforma (ejemplos)

| Intención (NL) | Nivel | Transformación concreta |
|---|---|---|
| "Periodización inversa" | Macro | Invertir el **arco de intensidad**: las fases tempranas enfatizan zonas altas y las tardías bajan hacia la zona de competición (ver §6, doctrina a confirmar). |
| "Más volumen en base" | Meso (base) | Subir el % de Z1/Z2 (y/o las horas) de los microciclos de la fase base. |
| "Prioriza umbral en construcción" | Meso (build) | Subir % Z3/Z4 (sweet spot/umbral) en los microciclos de build, recortando proporcionalmente el resto. |
| "Baja la intensidad del pico" | Meso (peak) | Reducir % Z5-Z8 en peak, redistribuir a Z2/Z3. |
| "Quita una semana de descarga" / "alarga base 2 semanas" | Macro/estructura | (Futuro) toca estructura de mesociclos, no solo zonas. Fuera de v1. |

Regla dura: el copiloto **nunca rompe la suma 100%** por microciclo (renormaliza), y marca lo
tocado con `is_manual_override = true` (no se pisa al re-sembrar la metodología).

## 4. Qué reescribe (modelo de datos)

- **Principal**: `microcycle_zone_targets` (`microcycle_id, zone_code, target_pct, is_manual_override`).
  El copiloto hace `UPDATE target_pct` (renormalizado a 100) de los microciclos de la(s) fase(s)
  afectada(s), con `is_manual_override = true`.
- **Re-render**: `fillFotoGridCore(periodizationId, "overwrite", coachId)` recalcula
  `microcycle_zone_distribution` (sesiones) y `microcycle_plan_volume` (horas) desde los nuevos
  targets. (Ya existe y siembra horas tras el fix reciente.)
- **Macro estructural** (solo si la intención cambia el ORDEN de fases, p.ej. inversa-estructural):
  reordenar `mesocycles.order_index` + fechas y re-sembrar targets. Ver §6.

## 5. UX

- Vive en el **panel de copiloto** existente (`PlanningCopilotPanel`) de `/periodization/[id]`,
  con **voz** (`useVoiceRecorder`) + chat. Disponible también desde la pestaña **Foto**.
- El copiloto **PROPONE** primero: muestra un resumen del cambio ("inversa: base ahora arranca en
  Z4/Z5 y baja a Z2 en competición; afecta 4 fases") y un preview; el coach **acepta** o **descarta**.
- Al aceptar: aplica + re-renderiza la foto. Iterable (puede seguir ajustando).

## 6. Doctrina a confirmar — "periodización inversa"

Hay dos formas de implementarla; necesito que el entrenador elija:

- **Opción A — reponderar zonas (sin tocar el orden de fases)** [recomendada]:
  mantiene la secuencia base→build→peak→race, pero **invierte el énfasis de intensidad** de los
  targets: las fases tempranas reciben más % de zonas altas y las tardías se desplazan hacia la zona
  de competición. Menos destructivo, reversible.
- **Opción B — invertir la estructura (orden de fases + ratios)**:
  reordena los mesociclos (el bloque de tipo "race/alta intensidad" primero, base al final) y
  recalcula fechas. Más drástico, cambia el calendario de fases.

(El entrenador describió: *"empezar por zonas altas e ir bajando hasta zona de competición"* →
encaja con A; confirmar.)

## 7. Reutiliza vs nuevo (del mapeo)

**Reutiliza tal cual**: `PlanningCopilotPanel`, `/api/chat` + agente de planificación,
`useVoiceRecorder`, `fillFotoGridCore(mode:"overwrite")`, `fetchMicrocycleZoneTargets`,
patrón `generateObject` (salida estructurada).

**Nuevo**:
- Server action `upsertMicrocycleZoneTargets(periodizationId, updates[], reason)` en
  `app/(app)/periodization/[id]/foto-actions.ts` → UPDATE targets (renormaliza, `is_manual_override`)
  + `fillFotoGridCore` overwrite + revalidate.
- Helpers puros en `lib/periodization/foto-copilot-helpers.ts`:
  `rebalanceZoneTargets(targets, intent)`, `invertIntensityArc(targetsByPhase)`, renormalización.
- Tool del agente `shape_foto_distribution` en `lib/ai/tools.ts` (interpreta intención + nivel,
  propone los nuevos targets, no persiste hasta aceptar) + sección en `planning-agent-prompt.ts`.

## 8. Plan por fases (implementación, agentes Sonnet)

1. **Núcleo determinista (puro + testeado)**: helpers de transformación (reponderar, invertir arco,
   renormalizar) + tests. Sin IA, sin DB. (Sonnet)
2. **Persistencia**: server action `upsertMicrocycleZoneTargets` + re-render. (Sonnet)
3. **Tool del agente + prompt**: `shape_foto_distribution` (macro/meso) que llama a los helpers y
   propone; el coach acepta → action. (Sonnet)
4. **UX**: enganchar voz + el preview de propuesta en el panel/foto. (Sonnet)
5. **Verificación**: tsc/lint/tests + prueba del ejemplo "periodización inversa".

## 9. Fuera de v1

- Cambios estructurales por voz (añadir/quitar semanas, mover fases) — solo zonas/horas en v1.
- Consumo de `includes_gym`/`modality`/`min-max` por el motor (es la Fase 4 aparte).

## 10. Modelo de zonas — CUIDADO con "Zona 2" (fundamentado)

La app usa **8 zonas** (Z1..Z8). En la literatura de distribución de intensidad se usa el
**modelo de 3 zonas fisiológicas** (Z1 < VT1; Z2 entre VT1-VT2 = umbral/"gris"; Z3 > VT2). **"Z2"
significa cosas opuestas** en cada modelo:

- 3 zonas (investigación): Z2 = **media/umbral** (intensidad media-alta).
- App (Z1-Z8) y Coggan/Friel: Z2 = **aeróbico fácil**.

Mapeo funcional (criterio, límites no idénticos): 3z-Z1 ≈ app Z1-Z2 (fácil); 3z-Z2 ≈ app Z3-Z4
(tempo/umbral/"sweet spot"); 3z-Z3 ≈ app Z5+ (VO2max y arriba).

**Regla dura para el copiloto**: opera SIEMPRE en el modelo de la app. "Polarizado 80/20" = mucho
**Z1-Z2 fácil** + algo de **Z5+**, **poco Z3-Z4**. No meter trabajo de umbral creyendo que es "lo
alto del polarizado" (error clásico). `intensityScore` del helper ya usa Z1=1..Z8=8 (modelo app).

## 11. Catálogo de intenciones (fundamentado, ancla en el motor del app)

Fuente de verdad: `methodology_zone_templates` (perfil % por metodología×fase×zona) y
`methodology_phase_guidance` (quality_sessions_per_week, taper_strategy, deload %, restricciones).
El copiloto LEE los targets actuales, aplica la transformación y **respeta las restricciones de la
metodología activa**. No inventa números fuera de esas anclas.

| Intención | Nivel | Transformación (en zonas del app) | Evidencia / nota |
|---|---|---|---|
| "Periodización inversa" | Macro | `invertIntensityArc` (fases tempranas más intensas → desciende a competición) | Revisión sistemática (González-Ravé 2022): IGUAL de efectiva que la tradicional, ni mejor ni peor. RCT triatlón (Clemente-Suárez 2019) la valida. El copiloto la ofrece como opción equivalente con perfil de adaptación propio (RP mejora anaeróbico/VT; tradicional/bloques mejora contrarreloj), no como superior. |
| "Más polarizado" | Macro/meso | emphasize Z1-Z2 + Z5+, deemphasize Z3-Z4 | Alta (Seiler). Respeta tope de HIT/sem de la metodología. |
| "Más piramidal" | Macro/meso | escalonar Z1>Z2>Z3>Z4, mantener Z3-Z4 presentes | Alta (concepto). Común en base. |
| "Prioriza umbral / sweet spot" | Meso (build) | emphasize Z3-Z4 | Concepto de entrenador, evidencia débil. Avisar si la fase queda demasiado en Z3-Z4 sin intención. |
| "Más volumen en base" | Meso (base) | emphasize Z1-Z2 (y/o subir horas) | Consenso base aeróbica. |
| "Baja intensidad del pico" | Meso (peak) | deemphasize Z5+ | Criterio. |
| "Taper / afinar" | Peak/race | reduce VOLUMEN (horas) ~40-60%, MANTÉN % de intensidad | Alta (meta-análisis taper). **Toca volumen, no solo zonas** → usar plan_volume / factores de micro. |
| "Semana de descarga / deload" | Micro | reduce volumen ~30-50% en ese micro | Convención de entrenador (no cifra con RCT fuerte). |

Cautelas a codificar en el prompt: (a) natación tiene menos evidencia de TID — no transferir cifras
de ciclismo sin matiz; (b) no imponer 80/20 estricto a amateurs; (c) los % concretos vienen del
template del app, no de cifras científicas sin verificar. Notas de "taper/deload tocan volumen" →
en v1 el copiloto reescribe zonas; el ajuste de volumen (taper/deload) se apoya en el motor de
horas existente (microcycle_type / plan_volume), no en los targets de zona.
