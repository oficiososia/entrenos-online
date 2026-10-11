# Bucle de mejora continua del motor de periodización — Rúbrica v2

> **Cambio v1 → v2 (2026-07-13): DOS EJES DE CALIDAD.** La calidad de la
> **PERIODIZACIÓN (estructura)** se mide **SIN el contenido de los entrenos**. La
> calidad del **CONTENIDO** (el entreno real, resuelto del catálogo o GENERADO) es
> un eje **SEPARADO**, medido por el **EXPERTO** — es el ÚLTIMO paso (el agente de
> microciclos), no parte de la nota de periodización.
>
> **Motivo**: v1 conflaba ambos en D4 (contenido entrenable) y D8 (variedad), y por
> eso el score quedó 3 iteraciones clavado en ~89-90 "por el catálogo" —
> castigando la ESTRUCTURA (que es excelente: 0 P0/P1) por lo que le falta al
> CONTENIDO. Separarlos desbloquea el techo y ataca el contenido donde vive
> (generación + experto). Ver `project_dos_ejes_calidad` / `docs/specs/planificacion-3-capas`.
>
> Contrato entre ejes = la **COORDENADA** (disciplina, zona, objetivo, nivel, día):
> el eje 1 la EMITE; el eje 2 la RESUELVE-o-GENERA.
>
> **GOAL (eje 1, estructura)**: ≥ **92/100** con **0 P0/P1** en **2 iteraciones
> consecutivas**. **GOAL (eje 2, contenido)**: track propio del experto — NO bloquea
> el eje 1. Rúbrica VERSIONADA: los scores v2 **no** son comparables con v1.

## Protocolo de cada iteración

1. **GENERAR** — batería (12 escenarios) end-to-end contra BD dev (`scripts/eval/build-plans.ts`, determinista).
2. **MEDIR** — gates automáticos por plan (JSON versionado).
3. **JUZGAR ESTRUCTURA (eje 1)** — juez del bucle con la rúbrica de abajo + IDs + gates + SQL. Score con evidencia citada.
4. **[aparte] MEDIR CONTENIDO (eje 2)** — el experto puntúa los entrenos reales asignados. No entra en la nota de periodización.
5. **TRIAR** — dedupe contra backlog; P0 → P2 (por eje).
6. **ARREGLAR** — motor / datos / migraciones / docs / UI; un test por fix.
7. **VERIFICAR** — re-sembrar, confirmar en BD, suite verde.
8. **REGISTRAR** — scores por eje en la tabla + memoria.

Severidad: **P0** = rompe la credibilidad del plan (coach lo tira: VO2 en semana 20
de IM, descarga que no descarga, calendario apilado, crash). **P1** = un coach lo
corregiría antes de usar (datos inventados sin ≈, falta coordenada de sesión).
**P2** = pulido (labels, docs, consistencia).

## Eje 1 — Periodización / ESTRUCTURA (100 pts) · lo que puntúa el juez del bucle

| # | Dimensión | Pts | Criterios (ejemplos de fallo) |
|---|-----------|-----|-------------------------------|
| 1 | **Estructura macro** | 15 | Fases correctas para distancia+ventana; duración de fases coherente (base suficiente); taper presente y por tier; sobrecarga progresiva ENTRE bloques (dos mesos de la misma fase idénticos = fallo); transición tras evento A si aplica. |
| 2 | **Onda de carga** | 15 | Rampa intra-meso ascendente; descarga real (recorte 40-60% vs pico); pico único por meso; ramp-rate seguro semana a semana; presupuesto de horas del atleta respetado en media. |
| 3 | **Zonas e intensidad** | 15 | Doctrina de la metodología (Cejuela: grueso ≤VT1); especificidad por distancia (Z5+ en pico de IM = P0); progresión pirámide→polarizada por fase; REC sin HIT; diferenciación por disciplina. |
| 4 | **Prescripción de sesiones (COORDENADAS)** | 12 | Nº de sesiones de calidad realista (~2-3/sem, techo por disciplina); **cada sesión con su COORDENADA** (disciplina×zona×objetivo×nivel); salida larga presente y en Z1/Z2. **NO se puntúa aquí si el catálogo tiene o no el entreno — eso es el eje 2.** |
| 5 | **Calendario y recuperación** | 12 | ≤1 dura (Z4+)/día; ≥48h entre duras de la misma disciplina; no 2 duras cross-disciplina el mismo día; largas de bici y carrera en días DISTINTOS; respeta available_days; overflow avisa, nunca apila. |
| 6 | **Individualización** | 11 | Nivel (N1-10) mueve horas/sesiones/complejidad; limitador mueve volumen Y zonas de esa disciplina; diales del coach respetados y visibles; detecta y PIDE datos faltantes en vez de asumir en silencio. |
| 7 | **Honestidad y robustez** | 10 | Todo estimado marcado ≈; ediciones del coach nunca pisadas; edge cases degradan con AVISO explícito, no con datos inventados ni crash; determinismo (mismo input → mismo plan). |
| 8 | **Producto (UI + docs)** | 10 | La foto se lee como la de un coach (onda, tipos, fases, ≈); calendario por día usable; edición fluida; cada número con [evidencia]/[heuristica] y doc; cambios de BD en migraciones. **SIN variedad de contenido — eso es eje 2.** |

## Eje 2 — CONTENIDO del entreno (track separado) · lo que puntúa el EXPERTO

Sobre los entrenos **reales** asignados por el agente de microciclos (último paso):
resueltos del catálogo o **GENERADOS** (swim-generator + lente de metodología + RAG),
marcados provisionales hasta validación del coach. Rúbrica del entrenador experto
(`lib/ai/swim/expert-review-rubric.ts`), por entreno:

| Dim | Criterio |
|-----|----------|
| Coherencia | Estructura interna sensata (calentamiento→principal→vuelta a la calma; recuperaciones). |
| Progresión de intensidad | La dosis evoluciona bien dentro del entreno y semana a semana. |
| Ataca el objetivo | La serie principal sirve la zona/objetivo de la coordenada (un Z4 entrega Z4). |
| Variedad | No clona; rota estructura/estímulo (evita repetir el mismo bloque). |
| Realismo | Volumen/densidad ejecutables por el nivel del atleta con el material declarado. |

**No forma parte del score de periodización ni de su GOAL.** Su techo es el
CONTENIDO del catálogo + la calidad del generador; se ataca con generación +
validación del coach, **no** penalizando la estructura. Cobertura hoy: natación
(expert-review); bici/carrera con el mismo contrato (pendiente).

## Batería (12 escenarios)

| # | Clave | Escenario | Estresa |
|---|-------|-----------|---------|
| 1 | `im-ancla` | IM 24s · 16h · N6 · 7 días | Línea base |
| 2 | `im-justo` | IM 16s · 11h · N4 · 5 días | Ventana justa + agenda |
| 3 | `half-limitador` | 70.3 20s · 13h · natación N4 vs 7/7 · limitador | Limitador → volumen+zonas |
| 4 | `oly-diales` | Olímpico 12s · 10h · diales | Diales del coach |
| 5 | `sprint-novato` | Sprint 10s · 8h · N3 · 4 días | Principiante + agenda |
| 6 | `maraton` | Maratón 16s · 9h · N5 | Mono-deporte con impacto |
| 7 | `diez-k` | 10k 10s · 6h · N5 | Corta + poco volumen |
| 8 | `bici-fondo` | Fondo bici 16s · 12h · N6 | Mono-deporte, banda 'all' |
| 9 | `duatlon` | Duatlón sprint 12s · 9h · N5 | 2 disciplinas |
| 10 | `edge-im-8s` | IM a 8 semanas · 12h | Ventana insuficiente |
| 11 | `edge-sin-datos` | Olímpico 12s · sin horas/niveles/días | Datos faltantes |
| 12 | `edge-mantenimiento` | 12s · 8h · SIN evento | Sin pico A |

## Tracking v2 (eje 1 · estructura) — re-basado

| Iteración | Fecha | Estructura /100 | D1/15 | D2/15 | D3/15 | D4/12 | D5/12 | D6/11 | D7/10 | D8/10 | P0 | P1 | P2 |
|-----------|-------|-----------------|-------|-------|-------|-------|-------|-------|-------|-------|----|----|----|
| 14 (re-juzga it13) | 2026-07-13 | 91.3 | 14.1 | 13.6 | 13.4 | 10.6 | 11.4 | 10.2 | 9.1 | 9.0 | 0 | 1 | 5 |
| 15 | 2026-07-14 | 92.9 | 14.1 | 13.6 | 14.4 | 11.75 | 11.0 | 10.2 | 8.9 | 9.0 | 0 | 2 | 6 |
| 16 | 2026-07-14 | 94.4 | 14.08 | 13.58 | 14.5 | 11.83 | 12.0 | 10.25 | 9.17 | 9.0 | 0 | 0 | 6 |
| 17 | 2026-07-14 | 94.5 | 14.08 | 13.62 | 14.54 | 11.85 | 12.0 | 10.23 | 9.15 | 9.0 | 0 | 0 | 6 |

**it14 (primera v2, resumen)**: re-puntúa los 12 planes de it13 bajo la rúbrica v2 (dos ejes),
sin regenerar nada. Separar estructura de contenido subió el score conceptual (91.3 vs 89.9 de
it13-v1), confirmando que parte del techo v1 era contenido — pero destapó un P1 nuevo que v1
nunca aisló: `carrera` no recibe ninguna sesión Z4+ en los 9 escenarios multi-disciplina
(natación sí llega a Z4/Z5), confirmado en 2 planes independientes vía `microcycle_zone_
distribution`. También un P2 de código nuevo (D4: `assign-catalog-workouts.ts` recalcula el
objetivo de sesión sin `isLong`, coordenada latente hoy sin impacto porque `objectives` no
tiene códigos BASE). D5 sigue siendo la dimensión más fuerte (11.4/12, calendario verificado
fresco: 0 violaciones de `available_days`, 1244 asignaciones exactas). Detalle:
`iteracion-14-veredicto.md`.

**it15 (4 fixes, resumen)**: cruza 92 por primera vez (+1.6 vs it14) gracias a D3 (+1.0: suelo de
calidad por disciplina, 8/9 escenarios multi-disciplina cierran el P1 de carrera-sin-Z4, verificado
vía `microcycle_zone_distribution`) y D4 (+1.17: el largo escala con la distancia, coincidencia
EXACTA al minuto con la tabla doctrinal de `discipline-volume.ts` en 7/9 escenarios, vía
`workout_assignments.planned_duration_s`). Pero el GOAL sigue sin cumplirse: **2 P1** — (1) el P1
de it14 NO cierra del todo, se reduce a `sprint-novato` (agenda apretada, `hardCap` &lt; 3
disciplinas): carrera sigue en 0 Z4+ las 4 semanas de pico porque `limiterDiscipline`
(`d18673e`) nunca se cablea desde `foto-fill-core.ts`, y el desempate cae a un orden ESTÁTICO
(`ENDURANCE_DISCIPLINES`) que siempre sacrifica a carrera, en silencio (sin `plan_warning`); (2)
**regresión nueva**: la mayor densidad de duras que trae el fix de D3 crea &lt;48h entre duras de
la MISMA disciplina (ciclismo) en semanas IMPACTO de 3 planes (im-ancla, half-limitador, duatlon
— este último con 3 días seguidos Z4→Z5→Z6), hallado re-derivando desde cero un gate que it14
solo había citado. D5 baja levemente (11.4→11.0) por esto, pese a que `sprint-novato` mejora en
D5 propiamente (`schedUnplaced` 4→0, confirmado). Detalle: `iteracion-15-veredicto.md`.

**it16 (2 fixes, resumen — 1ª LIMPIA)**: cierra los 2 P1 de it15 y cruza a **94.4** (+1.5), la 1ª
iteración con **0 P0/P1** del eje 1 (1ª de las 2 consecutivas del GOAL). D5 sube fuerte (11.0→12.0):
el fix del scheduler (duras por disciplina al stride mínimo ≥48h) deja **0 pares <48h de la misma
disciplina en los 12 planes**, re-derivado fresco desde `workout_assignments`; y las otras 5
categorías de calendario siguen en 0 (≤1 dura/día, cross-disc, largos mismo día, `available_days`,
REC-sin-HIT). D3 sube leve (14.42→14.5): la rotación semanal de la disciplina sacrificada cuando
`hardCap`<nº disciplinas devuelve a `carrera` a 3/4 semanas de pico en sprint-novato (era 0/4).
D6/D7 suben poco por la misma rotación (cierra el sacrificio silencioso y la brecha latente del
limitador). Techo Z5+ perfecto (0.0% en pico de larga distancia) y onda/deload/taper-por-tier
re-confirmados. Hallazgo grande pero de **EJE 2** (no descuenta estructura, check adversarial
prescrito-vs-entregado): el catálogo de natación no respalda las duras Z4+ prescritas → natación
entrega ~35% de sus duras (bici/carrera entregan el 100%); la estructura emite y coloca la
coordenada bien, es el resolve-or-generate de contenido de natación lo que falta. Detalle:
`iteracion-16-veredicto.md`.

**it17 (escenario nuevo del MODO — 2ª LIMPIA CONSECUTIVA → GOAL CERRADO)**: añade el 13º escenario
`oly-modo-calidad`, que ejercita los MODOS DE BLOQUE (`block-modes.ts`): el coach elige el CARÁCTER
'calidad' en vez de mover diales crudos. Estructura **94.5/100 (+0.1)**, **0 P0/P1** → 2ª iteración
limpia consecutiva tras it16, con lo que **se cumple el GOAL del eje 1** (>=92 y 0 P0/P1 en 2
consecutivas). El modo es un showcase limpio (95/100): en banda corta 'calidad' elevó Z5+ de pico de
8.7% (neutro) a 10.2% (x1.2, distance-aware a la banda alta), MANTENIENDO la base aerobica (71.7% vs
64.0% del dial crudo `oly-diales`) y las horas (budget 0.92 vs 0.84), con max 12.9% en taper por
debajo del techo, y por eso **sin disparar `dial_fuera_doctrina`** (el dial crudo si, a 16.9%) —
verificado en `microcycle_zone_targets`. Deload/pico/taper/calendario sanos (14 duras, 0 violaciones
re-derivadas). El motor no cambio para los 12 planes compartidos (gates re-verificados frescos:
calendario 0 violaciones en 6 categorias, techo Z5+ largo 0.0%, cobertura 100%, `available_days`
exacto, duatlon=2 disciplinas sin natacion fantasma, limitador mueve frecuencia+zonas). P2 nuevo: el
modo se aplica correcto pero no se persiste/superficie como artefacto de 1a clase (a diferencia de
los diales) — futuro increment (D6/D8). Eje 2 (NO descuenta): el deficit de Z4+ de natacion persiste,
con `oly-modo-calidad` como caso mas nitido (prescribe 7 duras de natacion, entrega 0/7; bici/carrera
entregan 7/7 al Z5+ elevado, luego el efecto del modo es real y ENTREGADO en 2 de 3 disciplinas).
Backlog restante = todo P2 + Eje 2; el eje 1 queda maduro, el foco del bucle gira al Eje 2. Detalle:
`iteracion-17-veredicto.md`.

---

## Histórico v1 (score conflaba estructura + contenido — NO comparable con v2)

Rúbrica v1: 8 dims 15/15/15/15/10/10/10/10; D4 incluía "contenido entrenable
(catálogo)" y D8 "variedad de contenido" — ahora eje 2.

| Iteración | Score | D1 | D2 | D3 | D4 | D5 | D6 | D7 | D8 | P0 | P1 | P2 |
|-----------|-------|----|----|----|----|----|----|----|----|----|----|----|
| 1 | 71 | 10.2 | 13.8 | 8.1 | 9.9 | 8.5 | 7.3 | 5.9 | 7.3 | 1 | 7 | 6 |
| 2 | 86 | 13.6 | 14.0 | 12.9 | 12.7 | 8.8 | 7.8 | 8.6 | 7.9 | 0 | 1 | ~10 |
| 3 | 88 | 13.8 | 14.1 | 13.5 | 12.8 | 8.8 | 8.0 | 8.8 | 7.9 | 0 | 0 | ~9 |
| 7 | 89.6 | 14.4 | 14.1 | 13.4 | 13.5 | 8.8 | 8.5 | 8.9 | 7.9 | 0 | 0 | ~7 |
| 11 | 81.9 | 14.4 | 14.1 | 13.0 | 13.9 | 2.8 | 8.5 | 8.8 | 6.4 | 1 | 1 | 2 |
| 12 | 89.5 | 14.4 | 14.1 | 13.4 | 13.9 | 8.8 | 8.5 | 9.0 | 7.4 | 0 | 0 | 5 |
| 13 | 89.9 | 14.4 | 14.1 | 13.4 | 13.9 | 9.2 | 8.5 | 9.0 | 7.4 | 0 | 0 | 5 |

**it11→it13 (v1, resumen)**: it11 introdujo (y cerró en it12) un P0 de calendario
(assignCatalogWorkouts apilaba la semana en lunes; fix = buildWeekSchedule real) y
un P1 de dilución/TSS. it13 cerró 2/5 P2 (avisos del scheduler → `plan_warnings`;
`assignDays` extraída+testeada). 0 P0/P1 en it12 e it13 (2 limpias seguidas) pero
sin cruzar 90 en v1 — el techo era CONTENIDO (D4/D8), justo lo que v2 saca del
score. Detalle: `iteracion-{11,12,13}-veredicto.md`.
