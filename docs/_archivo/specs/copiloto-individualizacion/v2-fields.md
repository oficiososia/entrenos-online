# Campos reservados para V2: copiloto de individualizacion

> Fecha: 2026-07-02. Fase 7 (cierre) de `plan-implementacion.md`.
> Este documento consolida TODOS los campos que el diseno (`diseno.md` §2.6,
> `foundation.md` P2, `parametros-y-variables.md`) ya reservaba para V2 pero
> nunca se habia escrito en un solo sitio, mas los gaps nuevos descubiertos al
> implementar la Fase 7 (columnas del coach + vista de varianza). Ninguno de
> estos campos se crea en V1: se documentan aqui para que la Fase 7 quede
> archivada sin perder el rationale de por que se difirieron.

---

## 1. `durability_decoupling_pct` (por disciplina)

**Que mediria:** % de decoupling cardiaco/potencia-pace en sesiones largas
(indicador de "durabilidad": resistencia a la fatiga en distancia larga).

**Por que no entra en V1:** no existe protocolo de test estandarizado
(Maunder 2021, doi:10.1007/s40279-021-01459-0: concepto solido y predictivo,
pero sin metodo de medicion unico entre plataformas). Confianza declarada:
**MODERADA** para el concepto, **BAJA** para "como medirlo hoy sin inventar
precision".

**Donde viviria:** `athlete_thresholds` o una tabla nueva
`athlete_durability_tests(athlete_id, discipline_id, decoupling_pct,
tested_at)`, siguiendo el mismo patron de frescura que los umbrales (aviso a
45 dias, D-G).

**Que desbloquearia:** el objetivo de periodo "Durabilidad" (ya existe en el
catalogo de 7, Fase 5) hoy solo PROGRAMA sesiones largas en fatiga
(`late_session_intensity_flag`); con este campo se podria ademas VALIDAR si
la durabilidad mejora sesion a sesion, cerrando el loop medir-programar que
`plan-implementacion.md` §4 (tabla V1/V2) marca explicitamente como pendiente
("Metrica de decoupling para durabilidad (medir, no solo programar)").

---

## 2. `recovery_speed` (inferido de HRV / serie CTL-ATL)

**Que mediria:** velocidad de recuperacion del atleta tras carga (senal
individual mas alla del `recovery_cycle_weeks` fijo que ya existe en V1).

**Por que no entra en V1:** evidencia de heterogeneidad alta (I²=94%,
Granero-Gallegos 2020): guiar por HRV mejora algo sobre plan fijo pero la
señal es ruidosa entre individuos. Confianza declarada: **BAJA-MODERADA**.

**Donde viviria:** requiere una fuente de HRV/sueño que hoy no esta integrada
(Strava no trae HRV); a falta de eso, se podria inferir de la SERIE
CTL-ATL-TSB real (no la proyectada de `coach-metrics.ts`) comparando la
velocidad de recuperacion de TSB tras picos de carga: pero eso exige
historial de TSS REAL dia a dia suficiente, no solo el plan.

**Que desbloquearia:** modular `recovery_cycle_weeks` (hoy fijo 4-8 semanas
por atleta, Bell 2022) de forma dinamica en vez de constante para todo el
plan.

---

## 3. Limitador inferido del historico (vs. declarado por el coach)

**Que mediria:** en vez de que el coach declare `performance_limiter_swim/
bike/run` a mano (V1, ya implementado), inferirlo de
`athlete_performance_history` (o la tabla equivalente de series temporales de
rendimiento por disciplina) comparando la progresion relativa de cada
disciplina.

**Por que no entra en V1:** requiere **N >= 8 semanas** de historico fiable
por disciplina (umbral ya fijado en `diseno.md` §2.6): hoy no hay garantia
de que un atleta nuevo en la plataforma tenga ese historial, y no existe la
tabla `athlete_performance_history` en el esquema actual (verificado: no esta
en `lib/database.types.ts`; es un nombre de tabla FUTURO usado en el diseno,
no una tabla real hoy).

**Donde viviria:** `athlete_performance_history(athlete_id, discipline_id,
week_start, metric, value)` (serie temporal) + una funcion pura
`inferLimiterFromHistory(...)` que compare pendientes de progresion entre
disciplinas y devuelva el mismo tipo `Discipline | "none"` que ya consume
`computeLimiterVolumeBonus` (D-A, `lib/periodization/discipline-volume.ts`) y
`computeLimiterZoneBias` (`lib/periodization/zone-emphasis.ts`): sin tocar la
formula del sesgo, solo la fuente del dato de entrada.

**Que desbloquearia:** que el limitador se auto-actualice en vez de depender
de que el coach lo revise a mano; hoy (V1) el coach declara el limitador y
eso ya mueve volumen (D-A) y zonas (P1.3) correctamente: este campo solo
mejoraria la FUENTE del dato, no la logica que ya existe y esta gateada.

---

## 4. Gap descubierto en Fase 7: `athletes.current_atl` no existe

**Que es:** al implementar la fila "TSB / forma proyectada" de la foto
(`lib/periodization/coach-metrics.ts`, `projectWeeklyPmc`), la proyeccion
necesita un ANCLA de ATL ademas de CTL. Hoy solo existe `athletes.current_ctl`
(persistido por `lib/orchestrator/resolve-athlete-ctl.ts`); no hay
`athletes.current_atl` ni `athletes.current_tsb`.

**Heuristica aplicada en V1 (Fase 7):** `startAtl = startCtl` cuando no hay
dato (TSB=0 al arrancar la proyeccion: "ni fresco ni fatigado"). Es una
aproximacion de arranque neutra, NO una medicion. Documentado inline en
`projectWeeklyPmc` (`lib/periodization/coach-metrics.ts`).

**Que se necesitaria para V2:** persistir `current_atl` junto a `current_ctl`
en `resolveAthleteCtl` (mismo query a `strava_activities`, ya calcula ambos
via `computePMC` internamente: hoy solo el CTL final se guarda). Columna
nueva `athletes.current_atl numeric` + migracion. Con esto la fila TSB
proyectada de la foto arrancaria desde el estado REAL de fatiga del atleta en
vez de la aproximacion neutra.

---

## 5. Gap descubierto en Fase 7: sesion individual discreta en el plan agregado

**Que es:** las filas "Tirada larga (h)" y "Rodaje largo (h)" (P1.2 de
`revision-mockup.md`) piden la duracion de la sesion MAS LARGA de la semana.
Hoy la foto solo tiene horas TOTALES por disciplina y semana
(`microcycle_plan_volume.planned_duration_s`): no hay una tabla de sesiones
discretas PLANEADAS (el calendario real de `workout_assignments` si tiene
sesiones individuales, pero eso es post-siembra semana a semana, no la vista
agregada de la foto de 20+ semanas).

**Heuristica aplicada en V1 (Fase 7):** `estimateLongSessionHours` en
`lib/periodization/coach-metrics.ts` asume que la sesion larga es un
**30% fijo** (rango citado 25-35%, `docs/specs/motor-distancia-ironman/
evidencia.md` bloque 5.1) del total semanal de esa disciplina. Confianza
declarada en la fuente: **BAJA** ("no hay RCT que fije el %; practica
estandar de planes de IM"). No es un dato medido, es una fraccion del total.

**Que se necesitaria para V2:** un modelo de sesion discreta en la foto
agregada (no solo en el calendario semana-actual) que reparta las horas
totales de una disciplina entre N sesiones con una session mas larga
explicita, coherente con el patron 3:1 y el tipo de microciclo. Esto es un
cambio de modelo de datos mas grande (afecta a como se siembra
`microcycle_plan_volume`, no solo a como se lee), por eso se declara aqui
como V2 y no se improvisa en Fase 7.

---

## 6. Resumen (tabla)

| Campo | Bloqueado por | V1 tiene un stand-in |
|---|---|---|
| `durability_decoupling_pct` | Sin protocolo de test estandarizado (Maunder 2021) | No: objetivo "Durabilidad" solo programa, no mide |
| `recovery_speed` | Heterogeneidad alta (I²=94%), sin fuente HRV integrada | No: `recovery_cycle_weeks` fijo por atleta |
| Limitador inferido del historico | Requiere N>=8 sem + tabla `athlete_performance_history` (no existe hoy) | Si: limitador DECLARADO por el coach (V1, ya implementado) |
| `athletes.current_atl` | No persistido (solo `current_ctl`) | Si: `startAtl = startCtl` (heuristica neutra) en `coach-metrics.ts` |
| Sesion discreta en la foto agregada | Cambio de modelo de datos (siembra, no solo lectura) | Si: heuristica 30% del total semanal en `estimateLongSessionHours` |
