# Diseno unificado: copiloto de individualizacion

> Revisado 2026-10-11: `foundation.md`, `revision-mockup.md`, `v2-fields.md`,
> `veracidad-datos.md` y `objetivos-v2-freetext.md` están archivados en
> [`../../_archivo/specs/copiloto-individualizacion/`](../../_archivo/specs/copiloto-individualizacion/).
> La migración de perfil v2 es `supabase/migrations/20260701090000_athlete_profile_v2.sql`
> (no `20260630_…`). `scripts/eval/profile-divergence.ts` y `lib/planning/plan-quality-score.ts`
> cayeron en `b4aa91a` (2026-08-21); `volume-adjust-card.tsx` y `load-adjust-card.tsx` nunca
> llegaron a existir. Lo construido de este diseño vive, entre otros, en
> `lib/periodization/zone-emphasis.ts`.

> Estado: **diseno consolidado**, listo para fases de implementacion.
> Fecha: 2026-06-30. Ancla: `foundation.md` (leer primero).
> Referencia de mockup: `mockup/index.html` (se crea en Fase 1).

> [!WARNING]
> **`npm run eval:macro-quality` ya no existe: el GATE de este documento apunta
> a un instrumento demolido.** La batería `scripts/eval/macro-quality-battery.ts`
> cayó el **2026-08-21** en `b4aa91a` (*«caen la batería vieja y los pipelines
> del wizard — 14.500 líneas, con luz verde del coach»*), y el alias de npm se
> retiró el **2026-08-29** en `c7b98fd`, cuando ya no quedaba fichero al que
> apuntar. Afecta al diagrama de §1 y a las siete líneas **Gate:** de §5: hoy
> **ninguna** de ellas se puede ejecutar.
>
> **No hay reemplazo decidido** — elegir el gate nuevo es decisión de producto,
> no de limpieza. Candidato *sin decidir*, anotado sólo para que quien retome
> esto no empiece de cero: `scripts/eval/build-plans-v2.ts` (viva y trackeada)
> corre los mismos 12 escenarios con los mismos gates, pero por el camino de
> producción; se lanza a mano, sin alias de npm — ver
> [`docs/specs/nucleo-rediseno/diff-baterias.md`](../nucleo-rediseno/diff-baterias.md).

---

## 1. Vision del proceso

El sistema produce hoy planes casi identicos para atletas y metodologias distintos. La distancia coseno entre dos perfiles cualitativamente diferentes es **0,013** porque el motor se alimenta solo de `(level_n, weekly_hours_target)`. Este documento describe como revertir eso.

La transformacion tiene dos mitades inseparables que se construyen en paralelo y se refuerzan:

**Motor de enfasis individualizado.** La periodizacion no se individualiza eligiendo "que zonas" por distancia. Todas las zonas (Z1-Z8) sirven para todas las distancias. Lo que se individualiza es el **enfasis**: el peso relativo de cada zona, de cada disciplina y de la rampa de carga, en funcion del perfil del atleta y del evento. El motor convierte senales fisiologicas y de contexto reales en pesos, no en categorias. La metodologia ancla el rango de los pesos; el perfil los mueve dentro de ese rango.

**Copiloto editor sin friccion.** El entrenador es el dueno del plan. Puede editar cada dato desde la tabla, por voz o texto, con dos modos que conviven: propuesta con preview para cambios de criterio, y edicion directa optimista para retoques numericos. Una sola superficie unifica voz, texto y command palette. Sin modales bloqueantes.

El diferenciador frente a TrainingPeaks, TrainerRoad e Intervals.icu no es "tener IA": es que la IA **explica por que este atleta lleva este enfasis** (rationale citado y reversible) y que el coach **mantiene el control fino** sin pelear con la herramienta. Ninguna plataforma lidera hoy da las dos cosas a la vez.

**Flujo de extremo a extremo:**

```
perfil rico del atleta
     |
     v
vector de enfasis (§2)
     |
     v
motor determinista modifica:
  seed-plan-volume-core.ts   <-- sesgo por limitador
  foto-fill-core.ts          <-- pesos de zona por fase
  plan-quality-score.ts      <-- zone_distribution_score nuevo
     |
     v
plan con rationale citado por decision
     |
     v
copiloto editor (§3): edita por tabla / voz / texto / Cmd+K
     |
     v
npm run eval:macro-quality    <-- gate entre fases
```

---

## 2. Motor de individualizacion

### 2.1 Vector de perfil rico

El motor v1 colapsa el atleta a dos numeros. El nuevo vector tiene **cinco senales accionables** que existen o se anaden con una sola migracion:

| Campo | Tipo | Fuente | Confianza |
|---|---|---|---|
| `ftp_watts` / `css_s_per_100m` / `threshold_pace_s_km` por disciplina, con `tested_at` | `athlete_thresholds` (ya existe) | UI de fisiologia | ALTA -- Karsten 2021, doi:10.3389/fphys.2020.613151 |
| `performance_limiter` por disciplina: `vo2max` / `economy` / `strength` / `none` | campo nuevo en `athlete_profiles` | Declarado por coach (v1); inferible desde `athlete_levels` (v2) | ALTA para "el limitante es deporte-especifico"; BAJA para % optimo de reparto -- Joyner & Coyle 2008 |
| `target_ctl` | columna nueva en `athlete_goal_events` | Form de objetivo o alta conversacional | MODERADA -- sustituye el `x 1.15` hardcodeado |
| `years_training` (entero) | columna nueva en `athlete_profiles` | AthleteForm | HEURISTICA; sin RCT de anos exactos |
| `body_weight_kg` | columna nueva en `athlete_profiles` | AthleteForm | HEURISTICA (w/kg comparativo); no modifica zonas |

Campos reservados para **v2** (no se crean ahora, documentados en `v2-fields.md`):
- `durability_decoupling_pct` por disciplina: esperar protocolo estandarizado -- Maunder 2021.
- `recovery_speed` inferido de HRV/serie CTL-ATL: solo cuando entre feed de recuperacion; heterogeneidad alta (I2=94%, Granero-Gallegos 2020).
- Limitador inferido desde `athlete_performance_history`: requiere N >= 8 semanas de historico fiable.

### 2.2 Funcion de enfasis (pesos de zona)

Entrada: vector de perfil v1 + `methodology_zone_templates[metodologia][fase]` (ya existe).

```
emphasis_weights[disciplina][zona] =
  base_template[zona]                     // de methodology_zone_templates (determinista)
  x phase_sequence_factor[fase]           // piramide en base -> polarizar cerca de A; Filipas 2022 (ALTA)
  x recovery_factor[recovery_cycle_weeks] // descarga flexible 4-8 sem; Bell 2022 (MODERADA)
  x dial_modifier[dial_nombre]            // diales del coach (§2.5)
```

**Invariantes que no se violan nunca:**
- La suma de pesos de todas las zonas = 1 por disciplina por semana.
- El tope de sesiones HIT/semana de la metodologia no se supera (`methodology_zone_templates.max_hit_sessions`).
- Ningun dial puede llevar una zona a 0 (minimo 2% de presencia para no crear un "plan sin Z1").

**`phase_sequence_factor` concreto:**

| Fase | Metodologia | Factor Z1-Z2 | Factor Z4-Z5 | Fuente |
|---|---|---|---|---|
| base | polarizado | +15% | -10% | piramide -- Filipas 2022 |
| base | umbral | +5% | +5% | transicion gradual |
| build | polarizado | -5% | +15% | empieza a polarizar |
| peak | cualquiera | -10% Z2, +5% Z4, +15% Z5-Z6 | -- | la secuencia importa mas que la etiqueta |

### 2.3 Sesgo de volumen por limitador

En `seed-plan-volume-core.ts`, sustituir la distribucion uniforme por:

```typescript
// HEURISTICA: sin RCT de % optimo -- Joyner & Coyle 2008
const LIMITER_BONUS = 0.08; // 8 pp; ajustable por coach via dial

volume_bias[disciplina] =
  base_fraction[disciplina]
  + (performance_limiter === disciplina ? LIMITER_BONUS : 0)
  - (performance_limiter !== disciplina && performance_limiter !== 'none'
      ? LIMITER_BONUS / 2
      : 0);
```

Cuando el dial `limiter_emphasis` esta en +1, `LIMITER_BONUS` escala a 0.16. Ver §2.5.

### 2.4 Rampa de carga individual

Reemplaza `ctl_objetivo = ctl_actual * 1.15` y el `LOADING_PATTERN_BY_META` fijo:

```typescript
function computeRampRate(current_ctl: number, target_ctl: number, weeks: number): number {
  const raw = (target_ctl - current_ctl) / weeks;
  // Riesgo lesion salta sobre >30%/sem -- Nielsen 2014, doi:10.2519/jospt.2014.5164
  // ACWR NO usar como umbral mecanicista -- Impellizzeri 2020, doi:10.1123/ijspp.2019-0864
  const safe_weekly_increase = current_ctl * 0.30;
  return Math.min(raw, safe_weekly_increase);
}

// fallback conservador cuando target_ctl no esta configurado
const FALLBACK_RAMP = 1.10; // 10%, no 15%
```

La descarga es flexible cada 4-8 semanas segun `recovery_cycle_weeks` del atleta, no rigida 3:1 por calendario (Bell 2022, doi:10.3389/fspor.2022.1073223).

**Taper por metodologia.** `TAPER_INTENSITY` deja de ser constante:

```typescript
const TAPER_BY_METHODOLOGY: Record<string, TaperConfig> = {
  polarized: { volume_pct: 0.55, intensity_pct: 0.90 }, // mantiene intensidad -- Stoggl & Sperlich 2014
  threshold:  { volume_pct: 0.60, intensity_pct: 0.85 },
  pyramidal:  { volume_pct: 0.60, intensity_pct: 0.85 },
  friel:      { volume_pct: 0.50, intensity_pct: 0.90 }, // taper completo
};
```

### 2.5 Capa de diales del coach

Un dial es un par `(nombre, valor en [-1, +1])` que el coach mueve en la UI del panel lateral. Modifica `dial_modifier` en la funcion de enfasis (§2.2) sin tocar la logica base.

| Dial | Efecto en pesos | Invariante que protege |
|---|---|---|
| `volume_vs_intensity` (+1 = mas volumen) | +peso Z1/Z2, -peso Z5/Z6 | tope HIT/semana se respeta |
| `long_base_vs_long_build` (+1 = base larga) | alarga `phase_sequence_factor` base | fase peak nunca < 2 semanas |
| `frontload_vs_backload` (+1 = front) | redistribuye el factor hacia primeras semanas | la semana de descarga programada no se desplaza |
| `limiter_emphasis` (+1 = maximo sesgo al limitador) | escala `limiter_bonus` de 0.08 a 0.16 | suma de fracciones disciplina = 1 |

El contrato de los diales es **aditivo sobre la heuristica base**: `weight_final = weight_base * (1 + dial * 0.20)`. El factor 0.20 es ajustable por el entrenador; limite duro = 0.40 para evitar planes degenerados.

Persistencia: tabla nueva `coach_dial_overrides(plan_id, dial_name, value, updated_at)`.

### 2.6 Zonas en el score de calidad

Gap critico (foundation §3, gap 2): hoy el score no mide distribucion de zonas y dos metodologias opuestas obtienen el mismo resultado.

**Nuevo componente `zone_distribution_score`:**

```typescript
function zoneDistributionScore(plan: Plan, profile: AthleteProfile): number {
  const actual   = computeActualZoneDistribution(plan);    // % tiempo real por zona
  const expected = emphasisWeights(profile, plan.phase);   // del motor §2.2
  const cosine   = cosineSimilarity(actual, expected);
  return cosine; // 0-1; penaliza desviacion del enfasis objetivo
}
```

**Score compuesto nuevo:**
```
total_score = 0.30 * zone_distribution + 0.25 * ramp_rate + 0.25 * taper + 0.20 * coverage
```

**Test de no-regresion comprometido:** la distancia coseno entre dos atletas con perfiles distintos (polarizado-limitador-ciclismo vs umbral-limitador-natacion, mismas horas) debe ser >= 0.15 en v1 y >= 0.30 en v2. Hoy es 0.013. Hay que re-baselinar la bateria `plan-quality-battery.ts` al introducir este componente.

```typescript
// scripts/eval/profile-divergence.ts
const perfilA = { methodology: "polarized", limiter: "bike", target_ctl: 80, years: 8 };
const perfilB = { methodology: "threshold", limiter: "swim", target_ctl: 50, years: 2 };
const distancia = 1 - cosineSimilarity(emphasisVector(perfilA), emphasisVector(perfilB));
assert(distancia >= 0.15, `Homogenizacion: distancia ${distancia} < 0.15`);
```

Este test entra al CI junto a `plan-quality-battery.ts`.

### 2.7 Rationale citado por decision

Reutiliza `lib/knowledge/citation.ts` ya existente. Cada decision de enfasis genera una frase:

```
"Z2 ponderada al +15% en base porque tu metodologia (polarizado) sigue
secuencia piramide -> polarizar [Filipas 2022, doi:10.1111/sms.14101].
El limitador bici anade +8pp de volumen en ciclismo [heuristica del entrenador]."
```

Marcadores de confianza en el rationale:
- `[evidencia solida]` -- confianza ALTA en foundation §2
- `[heuristica]` -- confianza BAJA/MODERADA o sin RCT

### 2.8 Modelo de datos y migracion

```sql
-- supabase/migrations/20260630_athlete_profile_v2.sql

ALTER TABLE athlete_profiles
  ADD COLUMN years_training              smallint,
  ADD COLUMN body_weight_kg              numeric(5,2),
  ADD COLUMN performance_limiter_swim    text CHECK (performance_limiter_swim IN ('vo2max','economy','strength','none')),
  ADD COLUMN performance_limiter_bike    text CHECK (performance_limiter_bike IN ('vo2max','economy','strength','none')),
  ADD COLUMN performance_limiter_run     text CHECK (performance_limiter_run  IN ('vo2max','economy','strength','none'));

ALTER TABLE athlete_goal_events
  ADD COLUMN target_ctl numeric(6,2);

-- Indice para consultar el umbral mas fresco sin full-scan
CREATE INDEX ON athlete_thresholds (athlete_id, discipline, tested_at DESC);

-- Diales del coach
CREATE TABLE coach_dial_overrides (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id     uuid NOT NULL REFERENCES periodization_plans(id) ON DELETE CASCADE,
  dial_name   text NOT NULL,
  value       numeric(4,3) NOT NULL CHECK (value BETWEEN -1 AND 1),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (plan_id, dial_name)
);
```

Los campos `durability_decoupling_pct` y `recovery_speed` se documentan en `v2-fields.md` y no se crean en esta fase.

**Archivos afectados por el motor:**
- `lib/periodization/seed-plan-volume-core.ts` -- sesgo por limitador
- `lib/periodization/foto-fill-core.ts` -- pesos de zona por fase
- `lib/ai/planning-agent-prompt.ts` -- pasar vector rico al agente
- `scripts/eval/plan-quality-score.ts` -- zone_distribution_score
- `scripts/eval/integration.ts` -- re-baseline tras nuevo componente
- `scripts/eval/profile-divergence.ts` -- test nuevo de no-regresion
- `supabase/migrations/20260630_athlete_profile_v2.sql` -- migracion nueva

---

## 3. Copiloto editor

### 3.1 Dos modos que conviven

**Modo A -- Edicion directa optimista (bajo riesgo)**

Cuando el coach cambia un numero concreto sin alterar criterios de diseno. El contexto es inequivoco: clic en celda, un valor, Enter.

Ejemplos: subir la bici larga a 5h, cambiar 3h Z2 a 4h Z2, ajustar TSS de una sesion.

Implementacion: `useOptimistic` actualiza la UI antes de que el servidor responda. Si falla, rollback silencioso con toast discreto ("No se pudo guardar -- reintentando"). Sin modales. Sin confirmacion. El historial local permite Cmd+Z.

**Regla de clasificacion:** si el cambio afecta solo `planned_duration_s`, `tss_target` o `zone_distribution` de una sesion o microciclo, sin mover fases ni metodologia -> Modo A.

**Modo B -- Propuesta con preview (cambio de criterio)**

Cuando el coach pide algo que reponde zonas, redistribuye volumen entre fases, mueve porcentajes de metodologia o afecta multiples microciclos en cascada.

Ejemplos: "hazlo mas polarizado en build", "dale mas peso al umbral en peak", "reequilibra la foto para priorizar ciclismo".

Implementacion: el copiloto genera un preview estatico que muestra:
- Delta de ECO por fase (antes / despues, color rojo/verde)
- Distribucion de zonas afectadas (% anterior vs % propuesto, las que cambian > 2%)
- Numero de microciclos tocados
- Una linea de rationale citado: "Aumento Z4 en build siguiendo PYR->POL (Filipas 2022)"

El coach elige: **Aplicar**, **Aplicar a partir de esta semana**, o **Descartar**. Sin timer. Sin auto-aplicar.

**Regla de clasificacion:** si el cambio toca `methodology_zone_templates`, redistribuye volumen entre disciplinas o afecta > 1 microciclo con logica derivada -> Modo B.

**Comando mixto:** el copiloto aplica el tramo de Modo A inmediatamente y muestra la propuesta de Modo B sobre la tabla. Ejemplo: "sube la bici a 5h y hazlo mas polarizado" -> aplica las 5h (Modo A) -> muestra preview de polarizacion (Modo B, pendiente de aprobacion del coach).

### 3.2 Superficie unica: voz + texto + command palette

Hoy existen dos superficies inconexas (`PlanningCopilotPanel` solo texto, `PeriodizationVoiceDrawer` solo voz). Se fusionan en un panel unico.

**Arquitectura del panel unificado:**

```
+----------------------------------------------------------+
| [mic mantener] [campo de texto visible siempre] [Cmd+K]  |
|                                                          |
|  semana visible: Semana 7 -- Build 2 (sigue scroll)     |
|  --------------------------------------------------------|
|  [historial de cards / conversacion]                    |
+----------------------------------------------------------+
```

- **Push-to-talk:** boton fijo en el dock inferior, hotkey `Espacio` cuando el panel tiene foco. Al soltar, el audio va a `useVoiceRecorder` -> transcripcion -> misma pipeline que el texto. No hay drawer aparte; el resultado aparece como card en el mismo panel.
- **Campo de texto:** siempre visible, mismo handler que el chat existente (`/api/chat`). Reutiliza `PlanningCopilotPanel` sin reescribirlo.
- **Cmd+K command palette:** abre `command-palette.tsx` (ya existe) con comandos rapidos: "Rellenar foto", "Calcular volumen", "Ajustar carga esta semana", "Proponer bloque Z4". Cada uno despacha la tool del agente de planificacion correspondiente.
- **Semana contextual:** el panel escucha un `IntersectionObserver` en la tabla y actualiza `activeMicrocycleId` con la primera semana visible. "Ajusta esta semana" apunta siempre a lo que el coach esta mirando.

**Reducer de voz ampliado.** `applyStreamEvent` anade tres parsers para las tools que hoy son ciegas a la voz:

| Tool del agente | Card que renderiza | Modo |
|---|---|---|
| `shape_foto_distribution` | `FotoProposalCard` (ya existe) | B |
| `adjust_plan_volume` | `VolumeAdjustCard` (nueva) | B |
| `adjust_microcycle_load` | `LoadAdjustCard` (nueva) | A si `load_factor >= 0.7`; B si mas agresivo |

**Edicion inline con delta de impacto.** Al editar una zona en la tabla (Modo A), si el delta supera el umbral (> 5% de ECO o > 3 zonas afectadas), la celda entra en estado "pendiente" con tooltip inline discreto: `Z4 12%->18% * ECO -3 * Confirmar [Enter] / Descartar [Esc]`. Bajo ese umbral, se guarda directamente sin interrupcion.

### 3.3 Tres casos de uso paso a paso

**Caso 1 -- "Sube la bici larga a 5h" (Modo A directo)**

1. Coach hace clic en la celda "Ciclismo largo, Semana 7".
2. Celda entra en modo edicion, muestra valor actual (4h).
3. Coach escribe "5h", pulsa Enter.
4. `useOptimistic` actualiza la UI al instante.
5. `upsertMicrocycleSession` se dispara en background.
6. Si el servidor confirma: tick discreto en la celda. Si falla: rollback silencioso + toast "No guardado".
7. Sin modales. Duracion percibida: < 1s.

**Caso 2 -- "Hazlo mas polarizado en build" (Modo B con preview)**

1. Coach escribe en el campo de texto del panel.
2. El agente invoca `shape_foto_distribution` con `strategy:"polarized"` y `phase:"build"`.
3. El panel muestra `FotoProposalCard`:
   - Distribucion antes (Z1 60% / Z4 15% / Z7 5%) -> despues (Z1 68% / Z4 10% / Z7 12%)
   - ECO build: 312 -> 308 (-4, color naranja con tooltip "dentro del rango aceptable")
   - Rationale: "Secuencia PYR->POL en build; Filipas 2022"
   - 3 botones: Aplicar / Aplicar desde semana 7 / Descartar
4. Coach pulsa "Aplicar desde semana 7".
5. El servidor persiste los cambios. La tabla refleja los nuevos valores.

**Caso 3 -- Comando por voz: "ajusta la carga de esta semana al 80%"**

1. Coach mantiene `Espacio` (push-to-talk) y dice la frase.
2. El panel lee `activeMicrocycleId` (semana actualmente visible: semana 9).
3. El agente invoca `adjust_microcycle_load` con `microcycle_id: 9`, `load_factor: 0.8`.
4. `load_factor` 0.8 es >= 0.7 -> Modo A. La tabla actualiza los TSS de semana 9 con `useOptimistic`. Confirmacion discreta.
5. Si el factor hubiera sido 0.5 (agresivo) -> Modo B: preview antes de aplicar.

### 3.4 Archivos afectados

| Fichero existente | Cambio |
|---|---|
| `components/periodization/planning-copilot-panel.tsx` | Micro push-to-talk + campo de texto siempre visible + listener `activeMicrocycleId` |
| `components/chat/chat-message.tsx` | Pasar `athleteZones` a `ProposalCard` (1 linea) |
| `components/layout/command-palette.tsx` | Anadir comandos de planificacion al registry |
| `app/(app)/periodization/[id]/page.tsx` | `IntersectionObserver` en rows de microciclo -> prop `activeMicrocycleId` al panel |
| `lib/ai/agent-tools.ts` | Sin cambios; las tres tools ya existen |
| `components/periodization/foto-proposal-card.tsx` | Anadir campo `rationale` (ya hay hueco en la card) |

Nuevos:
- `components/periodization/volume-adjust-card.tsx` -- Card Modo B para `adjust_plan_volume`
- `components/periodization/load-adjust-card.tsx` -- Card Modo B para `adjust_microcycle_load`

El voice drawer se depreca gradualmente: sus parsers se mueven al panel unificado y el drawer queda como alias que abre el panel.

---

## 4. UI/IA: pantallas y mockup

### 4.1 Arquitectura de informacion

La pantalla principal es una **hoja de periodizacion densa**, no un dashboard con graficos. Modelo mental: TrainingPeaks ATP + WKO Performance Manager fusionados.

**Layout principal (`/periodizacion/[id]`):**

```
+-------------------------------------- HEADER 40px sticky -----------------------------------------+
| Sara Gomez * Ironman Vitoria * Sem 8/23 * CTL 72->105 * Guardado hace 2s * [I] [...]              |
+-------------------------------------------+-------------------------------------------------------+
|                                           |                                                       |
|  TABLA FOTO (flex-grow, scroll horiz.)    |  PANEL INDIVID. 360px (visible si abierto)            |
|                                           |                                                       |
|  SEM | FASE  | TIPO | H.plan | H.real    |  (ver §4.2)                                           |
|      |       |      | NAT BIK RUN ses   |                                                       |
|  --- Z1% Z2% Z3% Z4% Z5% Z6% Z7% Z8% ---|                                                       |
|      TSS plan/real * ECO plan/real        |                                                       |
|                                           |                                                       |
+-------------------------------------------+-------------------------------------------------------+
|  DOCK COPILOTO 56px sticky bottom                                                                 |
|  [mic] [                    Escribe o dicta...                    ] [Enter] [Cmd+K]               |
+----------------------------------------------------------------------------------------------------+
```

**Color de fase** (solo la celda de fase, no la fila completa):
- Base: `#1a3a52`
- Build: `#1a3a2a`
- Peak: `#3a2a1a`
- Taper/Race: `#2a1a1a`
- Descarga: borde izquierdo 3px `#888` en vez de fondo

**Celda editable:** click -> `<input>` inline con fondo `#0f1923`, borde `1px #4a9eff`, `font-variant-numeric: tabular-nums`. Enter confirma, Esc revierte. Sin modal.

**Microciclo activo:** borde izquierdo 3px `#4a9eff` + indicador discreto.

**Zonas Z1-Z8** como grupo colapsable (por defecto expandido en pantallas > 1600px). Valor = porcentaje de horas en esa zona esa semana. Coloreado diverging: verde oscuro (Z1/Z2), amarillo (Z3/Z4), naranja (Z5/Z6), rojo (Z7/Z8).

**Agrupacion de columnas:**
- Grupo 1: Planificacion (horas, sesiones por disciplina)
- Grupo 2: Zonas (colapsable)
- Grupo 3: Carga (TSS/ECO plan vs real)

Columnas sticky: semana + fase + tipo. Resto: scroll horizontal.

### 4.2 Panel de individualizacion

Drawer lateral derecho 360px. Abre con `I` o Cmd+K. No flota sobre la tabla, la empuja (layout flex-row).

Secciones:
1. **Perfil atleta:** nivel, anos de experiencia, limitador por disciplina, CTL actual/objetivo, rampa.
2. **Umbrales por disciplina:** CSS, FTP, VT2/pace umbral, con fecha del ultimo test. Aviso si el umbral tiene > 90 dias.
3. **Diales del coach:** cuatro sliders (§2.5). Cambio de dial genera propuesta de Modo B, no aplicacion directa.
4. **Rationale activo:** frase actual con citas inline del motor de individualizacion.

### 4.3 Indicadores de estado

| Estado | Indicador |
|---|---|
| Guardado local | Dot gris en header, desaparece en 3s |
| Sync con servidor | Dot azul animado -> check verde |
| Microciclo activo | Borde izquierdo 3px azul en fila de tabla |
| Copiloto procesando | Ondas en el dock, no spinner en tabla |
| Umbral desactualizado (> 90 dias) | Icono de aviso junto a la fecha de test |
| Propuesta pendiente | Badge numerico sobre icono del dock |

Ningun modal bloqueante. Los errores de guardado se muestran como toast bottom-right 4s.

### 4.4 Vista de varianza entre atletas

Ruta `/periodizacion/comparar?ids=a,b,c`. Tabla donde cada fila es un atleta y las columnas son las mismas que la foto individual, fijadas a la misma semana relativa (semana 1 de base, semana 1 de build, etc.).

Columnas destacadas: `enfasis_z2%`, `horas_run`, `CTL_obj`, `limitador`, `ramp_rate`. Color diverging por desviacion del grupo. Click en celda -> tooltip con rationale individual.

Esta vista es el diferenciador: ninguna plataforma permite ver lado a lado por que dos atletas llevan enfasis distinto, con el razonamiento expuesto.

### 4.5 Inventario de rutas

| Ruta | Descripcion |
|---|---|
| `/periodizacion` | Lista de planes con KPIs (CTL, semanas, disciplina) |
| `/periodizacion/[id]` | Pantalla principal: tabla foto + dock copiloto |
| `/periodizacion/[id]?panel=individ` | Idem + panel individualizacion abierto |
| `/periodizacion/[id]/atleta` | Perfil completo del atleta + historial de tests |
| `/periodizacion/comparar?ids=a,b,c` | Vista de varianza multi-atleta |
| `/periodizacion/nueva` | Alta conversacional (spec existente) |
| `/metodologias` | Visor de metodologias + filtros (ya existente) |

### 4.6 Mockup de referencia

El mockup HTML vive en `mockup/index.html`. Representa la pantalla `/periodizacion/[id]` de Sara Gomez, 23 semanas, semana 8 activa.

**Paleta:**
```
Fondo:       #0d1117
Superficie:  #161b22
Borde:       #21262d
Texto prim:  #e6edf3
Texto sec:   #8b949e
Azul acc:    #4a9eff
Verde acc:   #3fb950
Ambar warn:  #d29922
Rojo crit:   #f85149
```

**Tipografia:** `font-family: 'Inter', system-ui; font-variant-numeric: tabular-nums;` Tamano tabla: 12px, headers: 11px uppercase, KPIs: 14px bold.

**Datos de ejemplo (semana 8, Build 1, Sara Gomez):**
- Horas plan: 11.5 | real: -- (semana en curso)
- Natacion: 2.0h / 3 ses | Bici: 4.5h / 3 ses | Carrera: 5.0h / 4 ses
- Z1: 18%, Z2: 44%, Z3: 8%, Z4: 16%, Z5: 10%, Z6: 3%, Z7: 1%, Z8: 0%
- TSS plan: 620 | ECO plan: 580 | Ratio carga: 1.21
- Rationale: "Filipas 2022: fase build -> aumentar Z2 Carrera (limitador). Ramp 3.1 CTL/sem dentro de tolerancia (3.5)."

**Comportamiento de celda editable:** click en `5.0` (horas RUN sem 8) -> `<input value="5.0">` inline, fondo `#0f1923`, borde `#4a9eff`. Escribir `5.5` + Enter -> optimistic update + toast "RUN +30min sem 8 | ECO plan: 580->601" 3s. Esc -> rollback sin animacion.

**Card de propuesta:** aparece tras dictar "dale mas carrera en build". Propuesta visual con delta ECO (+85), zonas afectadas, rango de semanas, 2 botones: Aplicar / Descartar. Ancho 480px, posicion `bottom: 64px; right: 16px`.

---

## 5. Plan de implementacion por fases

El bucle `npm run eval:macro-quality` es el **gate de calidad entre cada fase**: no se avanza sin que el score de correccion sea >= umbral y la diversidad vaya subiendo.

### Fase 1 -- Fundamentos del vector rico y migracion

**Objetivo:** anadir los cinco campos del vector v1 sin romper nada. El motor no cambia aun; los campos se capturan y persisten.

Tareas:
1. Aplicar migracion `20260630_athlete_profile_v2.sql` (§2.8).
2. Anadir los campos al `AthleteForm` y al `AthletePhysiologyCard`.
3. Crear o actualizar la pantalla `/periodizacion/[id]/atleta` con historial de tests y aviso de umbral desactualizado (> 90 dias).
4. Crear `scripts/eval/profile-divergence.ts` (§2.6) para tener baseline medido antes de tocar el motor.
5. Crear `mockup/index.html` con los datos de ejemplo de §4.6 (referencia visual antes de tocar componentes).

**Gate:** `npm run eval:macro-quality` debe pasar sin regresion respecto al baseline actual. `profile-divergence.ts` registra el baseline (esperado: 0.013).

**Objetivo de score:** correccion >= 90% (sin regresion), diversidad = baseline (aun no se ha tocado).

### Fase 2 -- Motor de enfasis: sesgo por limitador y taper por metodologia

**Objetivo:** romper la homogeneizacion de volumen y taper. Primera subida medible de diversidad.

Tareas:
1. Implementar `volume_bias` por limitador en `seed-plan-volume-core.ts` (§2.3).
2. Implementar `TAPER_BY_METHODOLOGY` en el calculo de taper (§2.4).
3. Sustituir `ctl_objetivo * 1.15` por `computeRampRate` con fallback conservador (§2.4).
4. Actualizar `lib/ai/planning-agent-prompt.ts` para incluir los nuevos campos del perfil en el contexto del agente.

**Gate:** `npm run eval:macro-quality`. Esperado: correccion >= 90%, diversidad > baseline (distancia coseno entre perfiles distintos > 0.05).

**Objetivo de score:** correccion >= 90%, diversidad subiendo.

### Fase 3 -- Pesos de zona por fase y score de distribucion

**Objetivo:** el score mide distribucion de zonas. La bateria puede evaluar por primera vez si el plan es correcto segun la metodologia.

Tareas:
1. Implementar `emphasis_weights` con `phase_sequence_factor` en `foto-fill-core.ts` (§2.2).
2. Anadir `zone_distribution_score` a `plan-quality-score.ts` con pesos 0.30/0.25/0.25/0.20 (§2.6).
3. Re-baselinar la bateria `plan-quality-battery.ts` con el nuevo componente. Documentar la diferencia.
4. Verificar que `profile-divergence.ts` supera el umbral de 0.15.
5. Anadir rationale citado en `lib/knowledge/citation.ts` para las decisiones de enfasis (§2.7).

**Gate:** `npm run eval:macro-quality`. Esperado: correccion >= 90% (con el nuevo componente), diversidad >= 0.15 (umbral de `profile-divergence.ts`).

**Objetivo de score:** correccion >= 90%, diversidad >= 0.15.

### Fase 4 -- Copiloto editor: superficie unificada y cards nuevas

**Objetivo:** cerrar los gaps de voz e inline identificados en foundation §3.

Tareas:
1. Unificar `PlanningCopilotPanel` y `PeriodizationVoiceDrawer`:
   - Anadir micro push-to-talk al panel.
   - `IntersectionObserver` en filas de microciclo -> `activeMicrocycleId`.
2. Anadir tres parsers al reducer `applyStreamEvent`: `shape_foto_distribution`, `adjust_plan_volume`, `adjust_microcycle_load` (§3.2).
3. Crear `VolumeAdjustCard` y `LoadAdjustCard`.
4. Anadir `athleteZones` a `ProposalCard` desde `chat-message.tsx`.
5. Implementar delta de impacto en edicion inline de zona (§3.2).
6. Anadir comandos de planificacion al registry de `command-palette.tsx`.
7. Deprecar el voice drawer como alias del panel unificado.

**Gate:** `npm run eval:macro-quality` sin regresion. Ademas, verificacion manual del mockup contra los tres casos de uso de §3.3.

**Objetivo de score:** correccion >= 90%, diversidad >= 0.15, los tres casos pasan a mano.

### Fase 5 -- Diales del coach y panel de individualizacion

**Objetivo:** el coach puede modificar los pesos a traves de diales; el panel de individualizacion esta completo.

Tareas:
1. Crear tabla `coach_dial_overrides` (incluida en la migracion de Fase 1).
2. Implementar `dial_modifier` en la funcion de enfasis (§2.2) y los cuatro diales (§2.5).
3. Construir el panel lateral de individualizacion (§4.2) con los cuatro sliders.
4. Verificar que cambio de dial genera propuesta de Modo B, no aplicacion directa.
5. Implementar aviso de umbral desactualizado (> 90 dias) en el panel.

**Gate:** `npm run eval:macro-quality`. Esperado: diversidad >= 0.30 (objetivo v2 del `profile-divergence.ts`).

**Objetivo de score:** correccion >= 90%, diversidad >= 0.30.

### Fase 6 -- Vista de varianza multi-atleta y cierre de v1

**Objetivo:** materializar el diferenciador de producto descrito en §4.4.

Tareas:
1. Crear ruta `/periodizacion/comparar?ids=a,b,c`.
2. Tabla comparativa con las columnas de §4.4 y color diverging.
3. Tooltip con rationale individual por celda.
4. Documentar v2-fields.md con los campos reservados (durabilidad, recovery_speed).
5. Archivar la spec en engram con `sdd-archive`.

**Gate:** `npm run eval:macro-quality`. Todos los umbrales anteriores mantenidos.

---

## 6. Decisiones abiertas con recomendacion

Las seis decisiones de foundation §5, con la recomendacion de diseno para cada una.

**D1: Set minimo de campos nuevos del atleta para v1**

Recomendacion: los cinco del vector v1 (§2.1) son el minimo suficiente para romper la homogeneizacion. Capturar en Fase 1. Los campos de v2 (durabilidad, recovery_speed) no se crean hasta tener un protocolo de test propio o N >= 8 semanas de historico fiable.

Justificacion: anadir campos sin motor que los consuma es ruido. El vector v1 tiene motor desde Fase 2.

**D2: Como se captura el limitador**

Recomendacion: declarado por el coach en v1, con confirmacion opcional del sistema si `athlete_levels` muestra una brecha clara entre disciplinas. No inferir automaticamente en v1 porque el historico puede ser corto o sesgado.

Justificacion: el coach conoce el contexto (lesion reciente, transicion, multideporte). La inferencia automatica es mas util cuando hay >= 8 semanas de historico limpio (v2).

**D3: Periodizacion inversa: reponderar zonas (Opcion A) vs reordenar fases (Opcion B)**

Recomendacion: Opcion A (reponderar zonas) como doctrina del motor. La Opcion B (reordenar fases) es destructiva y dificil de deshacer. El `copiloto-foto/spec.md` ya lo recomienda; confirmar como canon.

Justificacion: la reversibilidad es el principio rector del copiloto. Un cambio de pesos se puede aplicar parcialmente (desde esta semana) o descartar. Un reordenamiento de fases necesita recalcular todo el macro.

**D4: La distribucion de zonas entra en `plan-quality-score.ts` ya en v1**

Recomendacion: si, en Fase 3, con re-baseline documentado de la bateria. Es la palanca que rompe la homogeneizacion y hace que el bucle juez-entrenador sea util. Sin ella, el score no distingue metodologias.

Justificacion: el riesgo de romper el baseline es gestionable (re-correr y documentar). El riesgo de no meterlo es que Fases 2-5 se desarrollen sin poder medir el resultado.

**D5: Una sola superficie voz+texto o dos**

Recomendacion: fusionar en una sola superficie: el panel gana micro push-to-talk y el voice drawer queda como alias. No mantener dos codepaths separados a largo plazo.

Justificacion: dos superficies con comportamiento diferente confunden al coach ("por que el copiloto de texto entiende X pero el de voz no?"). La unificacion cierra todos los gaps de foundation §3 de una vez.

**D6: Alcance de la rampa individual en v1**

Recomendacion: en v1, solo sustituir el `x 1.15` por `computeRampRate(current_ctl, target_ctl, weeks)` con el cap de 30%/semana. No derivar tolerancia del historico de carga aun.

Justificacion: derivar tolerancia del historico requiere N >= 6 semanas de carga limpia y logica adicional. El `target_ctl` en el form ya es suficiente para personalizar la rampa sin ese historico.
