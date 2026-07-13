# Bucle de mejora continua del motor de periodización — Rúbrica v1

> **GOAL**: motor de periodización con calidad de entrenador profesional.
> **Criterio de parada**: score ≥ 90/100 con **0 hallazgos P0/P1** en **dos
> iteraciones consecutivas** de la batería completa.
>
> La rúbrica es VERSIONADA: los scores solo son comparables entre iteraciones
> mientras no cambie. Cambiarla ⇒ subir versión y re-basar la tabla de tracking.

## Protocolo de cada iteración

1. **GENERAR** — batería completa (12 escenarios) end-to-end contra BD dev
   (`scripts/eval/build-plans.ts`, determinista, sin LLM).
2. **MEDIR** — gates automáticos por plan (JSON versionado en este directorio).
3. **JUZGAR** — agente juez (máxima capacidad) con esta rúbrica + IDs + gates +
   SQL. Score por escenario × dimensión **con evidencia citada** (query o
   fichero). Score honesto: sin evidencia no hay punto.
4. **TRIAR** — dedupe contra backlog conocido; P0 → P2.
5. **ARREGLAR** — motor / datos / migraciones / docs / UI; un test por fix.
6. **VERIFICAR** — re-sembrar, confirmar cada fix en BD, suite completa verde.
7. **REGISTRAR** — scores en la tabla de convergencia + memoria.

Severidad: **P0** = rompe la credibilidad del plan (un coach lo tira a la
basura: VO2 en semana 20 de IM, descarga que no descarga, crash). **P1** = un
coach lo corregiría antes de usarlo (bloques clavados, datos inventados sin ≈,
falta objetivo de sesión). **P2** = pulido (labels, docs, consistencia visual).

## Rúbrica v1 (100 pts)

| # | Dimensión | Pts | Criterios (ejemplos de fallo) |
|---|-----------|-----|-------------------------------|
| 1 | **Estructura macro** | 15 | Fases correctas para distancia+ventana; duración de fases coherente (base suficiente); taper presente y por tier; sobrecarga progresiva ENTRE bloques (dos mesos de la misma fase idénticos = fallo); transición tras evento A si aplica. |
| 2 | **Onda de carga** | 15 | Rampa intra-meso ascendente; descarga real (recorte 40-60% vs pico, sesiones ↓); pico único por meso (no doble IMPACTO); ramp-rate seguro semana a semana (sin saltos absurdos); presupuesto de horas del atleta respetado en media. |
| 3 | **Zonas e intensidad** | 15 | Doctrina de la metodología (Cejuela: grueso ≤VT1); especificidad por distancia (long→Z2-Z4 ritmo, short→Z5/Z6; Z5+ en pico de IM = P0); progresión pirámide→polarizada por fase; REC sin HIT; diferenciación por disciplina (bici≠carrera≠natación). |
| 4 | **Sesiones y objetivos** | 15 | Nº de sesiones de calidad realista (~2-3/sem, techo por disciplina); cada sesión con objetivo (coordenada disciplina×zona×objetivo×nivel); salida larga presente y en Z1/Z2; contenido ENTRENABLE (enlazable a entreno real del catálogo — etiquetas sueltas puntúan a medias). |
| 5 | **Calendario y recuperación** | 10 | ≤1 dura (Z4+)/día; ≥48h entre duras de la misma disciplina; no 2 duras cross-disciplina el mismo día; largas de bici y carrera en días DISTINTOS; respeta available_days del atleta; overflow avisa, nunca apila. |
| 6 | **Individualización** | 10 | Nivel (N1-10) mueve horas/sesiones/complejidad; limitador mueve volumen Y zonas de esa disciplina; diales del coach respetados y visibles; días disponibles reales; detecta y PIDE datos faltantes (FTP/CSS/historial) en vez de asumir en silencio. |
| 7 | **Honestidad y robustez** | 10 | Todo estimado marcado ≈ (`planned_load_is_estimate`); ediciones del coach NUNCA pisadas; edge cases (ventana corta, sin datos, sin evento) degradan con AVISO explícito, no con datos inventados ni crash; determinismo (mismo input → mismo plan). |
| 8 | **Producto (UI + docs)** | 10 | La foto se lee como la de un coach (onda visible, tipos, fases, ≈); calendario por día usable; edición fluida (celdas 3 estados); cada número del motor con [evidencia]/[heuristica] y doc en docs/metodologias; cambios de BD capturados en migraciones. |

## Batería v1 (12 escenarios)

| # | Clave | Escenario | Estresa |
|---|-------|-----------|---------|
| 1 | `im-ancla` | IM 24s · 16h · N6 · 7 días | Línea base comparable |
| 2 | `im-justo` | IM 16s · 11h · N4 · 5 días | Ventana justa + nivel medio + agenda |
| 3 | `half-limitador` | 70.3 20s · 13h · natación N4 vs 7/7 · limitador natación | Limitador → volumen+zonas |
| 4 | `oly-diales` | Olímpico 12s · 10h · diales a intensidad | Diales del coach |
| 5 | `sprint-novato` | Sprint 10s · 8h · N3 · 4 días | Principiante + agenda apretada |
| 6 | `maraton` | Maratón (run) 16s · 9h · N5 | Mono-deporte con impacto |
| 7 | `diez-k` | 10k (run) 10s · 6h · N5 | Corta + poco volumen |
| 8 | `bici-fondo` | Fondo bici (custom) 16s · 12h · N6 | Mono-deporte sin impacto, banda 'all' |
| 9 | `duatlon` | Duatlón sprint 12s · 9h · N5 | 2 disciplinas |
| 10 | `edge-im-8s` | IM a 8 semanas · 12h | Ventana insuficiente — ¿avisa o miente? |
| 11 | `edge-sin-datos` | Olímpico 12s · sin horas/niveles/días | Datos faltantes |
| 12 | `edge-mantenimiento` | 12s · 8h · SIN evento | Sin pico A |

## Tracking de convergencia

| Iteración | Fecha | Score global | D1 | D2 | D3 | D4 | D5 | D6 | D7 | D8 | P0 | P1 | P2 |
|-----------|-------|--------------|----|----|----|----|----|----|----|----|----|----|----|
| 1 | 2026-07-11 | **71** | 10.2 | 13.8 | 8.1 | 9.9 | 8.5 | 7.3 | 5.9 | 7.3 | 1 | 7 | 6 |
| 2 | 2026-07-11 | **86** | 13.6 | 14.0 | 12.9 | 12.7 | 8.8 | 7.8 | 8.6 | 7.9 | 0 | 1 | ~10 |
| 3 | 2026-07-12 | **88** | 13.8 | 14.1 | 13.5 | 12.8 | 8.8 | 8.0 | 8.8 | 7.9 | 0 | 0 | ~9 |
| 4 | 2026-07-12 | **88** | 14.1 | 14.1 | 13.5 | 12.8 | 8.8 | 8.3 | 8.9 | 7.9 | 0 | 0 | ~10 |
| 5 | 2026-07-12 | **88.5** | 14.4 | 14.1 | 13.5 | 12.9 | 8.8 | 8.5 | 8.6 | 7.8 | 0 | 1 | ~9 |
| 6 | 2026-07-12 | **89.5** | 14.4 | 14.1 | 13.4 | 13.4 | 8.8 | 8.5 | 8.9 | 7.9 | 0 | 0 | ~6 |
| 7 | 2026-07-12 | **89.6** | 14.4 | 14.1 | 13.4 | 13.5 | 8.8 | 8.5 | 8.9 | 7.9 | 0 | 0 | ~7 |
| 8-10 | 2026-07-12 | *(sin veredicto — solo gates; ver iteracion-0{8,9,10}-gates.json)* | | | | | | | | | | | |
| 11 | 2026-07-13 | **81.9** | 14.4 | 14.1 | 13.0 | 13.9 | **2.8** | 8.5 | 8.8 | 6.4 | **1** | **1** | 2 |
| 12 | 2026-07-13 | **89.5** | 14.4 | 14.1 | 13.4 | 13.9 | 8.8 | 8.5 | 9.0 | 7.4 | 0 | 0 | 5 |
| 13 | 2026-07-13 | **89.9** | 14.4 | 14.1 | 13.4 | 13.9 | 9.2 | 8.5 | 9.0 | 7.4 | 0 | 0 | 5 |

**Recuperación it12**: cierra el P0 y el P1 de it11 (commit `af03261`), ambos verificados
CERRADOS con evidencia SQL exhaustiva (170/170 microciclos, no muestreo) + aritmética exacta para el TSS.
`assignCatalogWorkouts` ahora reparte con `buildWeekSchedule` real (D5 2.8→8.8, la mayor subida de la
serie); `planned_tss` de las sesiones generadas se pondera por la zona ENTREGADA, no la prescrita (D3
+0.4, D7 +0.2); la contradicción entre pestañas "Calendario"/"Foto→Calendario por día" se resuelve a
nivel de datos (D8 +1.0, aunque persisten 2 P2 de producto sin tocar). Vuelve a 0 P0/P1 (rompe por 1
iteración la racha limpia de it03/04/06/07, ahora reinicia el conteo hacia el GOAL). Score 89.5, a 0.5 de
90 y prácticamente empatado con el mejor histórico (it07, 89.6) — pero con D5 fundamentado en verificación
de producción real que it07 nunca tuvo. Detalle completo, incluida la investigación de una señal que
parecía regresión nueva y se descartó tras simulación de código: `iteracion-12-veredicto.md`.

**it13**: cierra 2/5 P2 de it12 (commit `463ebde`) — avisos del scheduler (`calendario_ajustado`) ya
llegan a `plan_warnings`/UI (verificado 1:1 en BD: presente con el conteo exacto en los 4 planes con
tensión real — half-limitador, oly-diales, duatlon, edge-sin-datos — y ausente en los otros 8, incluidos
maraton/diez-k) y `assignDays` queda extraída y testeada (5 tests nuevos, 407/407 verdes). D5 +0.4
(8.8→9.2, único movimiento; +1 en los 4 escenarios con tensión real). Calendario re-verificado exhaustivo
(1244/1244 asignaciones, 0 violaciones, mismo rango de TSS que it12) — el refactor NO reintrodujo el P0.
Hallazgo nuevo: el refactor de `assignDays` cambió el consumo de días de LAZY a EAGER, lo que PUEDE
desplazar el día de una sesión si otra intercalada resulta `unresolved` — confirmado mecánicamente con un
test temporal, pero **dormant** en esta batería (`unresolved=0` en los 12 planes) así que no descuenta
puntos (P2, no P0/P1). Mantiene 0 P0/P1 (2ª iteración limpia consecutiva junto con it12) pero **89.9 sigue
sin cruzar 90** — y como it12 tampoco llegó a 90, el contador de "≥90 y limpia ×2" sigue en 0. Mejor score
de la serie (supera a it07, 89.6). Detalle completo: `iteracion-13-veredicto.md`.

**Hito it03**: **0 P0 y 0 P1** por primera vez con la batería completa (media
condición del GOAL). Score 88 < 90 → falta ~2 pts de P2. 4/12 escenarios ya ≥90
(im-ancla 91, duatlón 91, half 90, bici 90); tiran abajo los edges/sprint. Freno
estructural: D4 sigue puntuando etiquetas (catálogo, track aparte plan A).

**Progreso hacia el GOAL** (≥90 con 0 P0/P1 ×2 iteraciones): it02 = 86, **0 P0**,
**1 P1** (REC redundante justo antes del taper). Falta cerrar ese P1 + subir ~4
pts de P2 para el primer cruce de 90; luego una 2ª iteración limpia. Veredicto
completo: `iteracion-02-veredicto.md`.

**Post-fixes it01** (2026-07-11, gates 01c): P0 + 7/7 P1 + 4 P2 resueltos y
verificados (12/12 gates v2 PASS, 2177 tests). Fixes: plantillas short y 'all'
al techo doctrinal Z5+ (2 migraciones); REC sin HIT (tipo en memoria); TSS =
horas×IF²(mix) anclado al atleta; cobertura mínima Z2 + anti-monocultivo; cap
sesiones por días (foto=calendario) + cap de duras cruzado (días−largas, degrada
carrera primero); plan_warnings persistidos + banner UI (edges avisan); macro
determinista con taper por tier (descarga→race en zonas, Bosquet/Mujika);
etiqueta loading_pattern honesta; clamp max_weekly_hours; gates v2 (techo Z5+,
REC-HIT, prescritas-vs-colocadas, avisos esperados). Score real → juez de it2.
Deuda consciente para it2: REC previa al taper casi al nivel del inicio del
taper (redundancia de descarga); dial volume_vs_intensity no toca horas;
modality TS↔CHECK; determinismo 2×; contenido entrenable (coordenada→catálogo).

(El juez rellena por escenario; aquí va el agregado ponderado por iteración.)
