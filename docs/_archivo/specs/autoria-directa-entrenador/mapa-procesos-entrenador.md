# Mapa de procesos del entrenador real — guion de la Review 2.0

> [!NOTE]
> **Documento histórico: era el guion de una sesión que ya se celebró.** La Review 2.0 dejó su
> backlog en [`review-2-backlog.md`](../../../specs/autoria-directa-entrenador/review-2-backlog.md) y la 3.0 en
> [`review-3-en-vivo-y-mcp.md`](../../../specs/autoria-directa-entrenador/review-3-en-vivo-y-mcp.md); esos dos son los que hay que leer
> para saber qué salió. Este se conserva por el mapa de procesos en sí —cómo trabaja el
> entrenador de verdad—, que es lo único que no caduca de aquí. Sus referencias a código son
> de julio y hay que recomprobarlas. *Anotado el 2026-08-24.*

> Fecha: 2026-07-18. Estado: **GUION para la Review 2.0** (norte de producto: "un
> TrainingPeaks con copilotos que ayuden en el día a día"). Verificado contra
> `main` en el commit `fa00432` (2026-07-18 14:23) — el árbol estaba **limpio**
> en ese momento. Aviso importante: durante la propia sesión de investigación
> de este documento, un agente de código en paralelo aterrizó en `main` **las
> 4 fases del roadmap de "autoría directa"** (`444bba8` Fase 0 drag&drop,
> `45d53c1` Fase 1 duplicar semana, `9c3d8c5` Fase 2 quick-add,
> `2570eb0` Fase 3 consolidar generación IA) más `489af6e`/`fa00432` (cola de
> validación + índices, deploy-gated). Esto quiere decir que el estado
> "¿cubre hoy?" de este mapa es correcto **a fecha de commit citado**, pero en
> un repo que se mueve así de rápido, **cualquier fila marcada aquí como
> "No"/"Parcial" debe reconfirmarse en vivo antes de tratarla como hallazgo
> firme de la review** — no solo fiarse de este documento ni de memoria
> antigua (ver §0.3).

No repite el detalle ya escrito en `esbozo.md`, `diagnostico.md` ni
`gaps-ui-objetivos.md` — los referencia por sección. Aporta lo que ninguno de
los tres tenía todavía: el **mapa completo de procesos reales de un
entrenador de resistencia** (no solo los dos flujos de autoría), fundamentado
en fuentes externas reales, para que la Review 2.0 tenga un guion.

---

## 0. Método y fuentes

### 0.1 Interno (reusado, no duplicado)

- **`docs/specs/autoria-directa-entrenador/esbozo.md`** — norte de producto
  (mínimo tiempo a crear plan + asignar entrenos), qué implica paridad TP.
- **`docs/specs/autoria-directa-entrenador/diagnostico.md`** (2026-07-17) —
  diagnóstico de fricción de los dos flujos "crear plan"/"asignar entreno",
  con inventario de paridad TrainingPeaks pieza a pieza. Es la fuente más
  profunda que existe hoy sobre esos dos flujos — este documento NO los
  repite, solo los sitúa dentro del mapa completo de cadencias.
- **`docs/specs/gaps-ui-objetivos.md`** (2026-07-16, con adendas al 18) —
  huecos de funcionalidad por objetivo de producto (plan editable,
  individualización, foto de planitud, etc.), con estado actualizado inline.
- **Memoria `research_trainingpeaks_comparison`**
  (`C:\Users\migue\.claude\projects\...\memory\research_trainingpeaks_comparison.md`,
  investigada 2026-06-08) — foco en el **Workout Builder** de TP: primitivas
  `.zwo` (SteadyState/Ramp/IntervalsT/TextEvent), modelo de datos, gap de
  `Ramp`/`TextEvent`/cadencia en el `Step` de este proyecto. Relevante para
  §5 (biblioteca/plantillas), no para el día a día de calendario.
- **Memoria `reference_trainingpeaks_atp_periodization`**
  (investigada 2026-06-17) — doctrina TP/Friel: tier A/B/C → taper
  (completo 1-3 sem / mini-descarga 2-3 días / train-through), transición
  3-4 sem tras el último A, mantenimiento si `CTL_obj < CTL_act`, doble pico
  (ventanas mínimas por distancia). Base directa de §4 (Estacional).
- **Memoria `project_autoria_directa_tp`** — el roadmap de fases (0-4) que
  se ha estado ejecutando; usada para fechar qué es "recién aterrizado hoy".
- **Memoria #544 "Coach day-to-day workflow audit"** (2026-06-02, ~46 días,
  citada aquí como **punto de partida histórico, no como estado actual** — se
  reverificó cada afirmación relevante contra el código en vivo, ver §0.3).
  Mapeaba 10 jobs-to-be-done del coach multi-atleta; varias de sus
  recomendaciones **ya se construyeron** desde entonces (roster table,
  risk ribbon, `coach_notes`, KPI "Próximas 7 días" ya no hardcodeado).
- `docs/_archivo/specs/auditoria-interfaz-entrenador.md` y
  `docs/specs/planificacion-3-capas/arquitectura.md` — citados indirectamente
  vía `diagnostico.md`/`gaps-ui-objetivos.md`, no releídos en detalle aquí.

### 0.2 Externo (fuentes reales — sin inventar)

**TrainingPeaks (oficial):**
- [The Ultimate Guide to TrainingPeaks for Coaches](https://www.trainingpeaks.com/blog/trainingpeaks-guide-for-coaches/) — flujo general planificar → asignar → analizar → comunicar.
- [Speed Up Your Coaching with 5+ TrainingPeaks Calendar Efficiency Features](https://www.trainingpeaks.com/coach-blog/speed-up-your-coaching-with-5-trainingpeaks-calendar-efficiency-features/) — atajos (`C`+drag duplica, `A`+clic salta el preview, `E`+clic edita), "comment jump", recurrentes hasta 90 días, menú de semana (cortar/pegar/ocultar/bloquear/desplazar/borrar), copiar/pegar en bloque con shift-clic, calendario dual entre atletas.
- [Announcing the New Home View for Coaches](https://www.trainingpeaks.com/blog/announcing-the-new-home-view-for-coaches/) — vista agregada multi-atleta: puntos de cumplimiento por color, alertas de métricas negativas, feed de actividad, notas privadas — **análogo directo de nuestro `/dashboard` (roster + risk ribbon)**.
- [Annual Training Plan Methodologies](https://help.trainingpeaks.com/hc/en-us/articles/224662768-Annual-Training-Plan-Methodologies) y [The Comprehensive Guide to Creating an Annual Training Plan](https://www.trainingpeaks.com/learn/articles/the-comprehensive-guide-to-creating-an-annual-training-plan/) — metodologías ATP (horas/semana medias, TSS/semana medio, CTL objetivo del evento), ciclos de 3 vs. 4 semanas, prioridad A/B/C, "Limiters".
- [TrainingPeaks Mini Course: Mastering the ATP](https://university.trainingpeaks.com/atp-mini-course) — curso oficial de TrainingPeaks University sobre cómo se construye un ATP en consulta con el atleta.
- [A Coach's Guide to ATL, CTL & TSB](https://www.trainingpeaks.com/coach-blog/a-coachs-guide-to-atl-ctl-tsb/) — umbrales operativos (TSB +15/+25 pico, -10/-30 zona de entreno, <-30 exige descanso consecutivo) y qué decisión dispara cada uno.
- [Why Ramp Rate Is an Important Training Metric](https://www.trainingpeaks.com/learn/articles/why-ramp-rate-is-an-important-training-metric/) / [Understanding TrainingPeaks Ramp Rate for Better Coaching](https://www.trainingpeaks.com/blog/understanding-trainingpeaks-ramp-rate-for-better-coaching/) — rampa segura ≈4-8 puntos de CTL/semana; >8 asociado a lesión/enfermedad/burnout.
- [Adjusting a Training Schedule Due to Injury](https://www.trainingpeaks.com/blog/adjusting-a-training-schedule-due-to-injury/), [How to Handle Missed Workouts](https://www.trainingpeaks.com/blog/how-to-handle-missed-workouts/), [Guidelines for Returning to Training After an Injury](https://www.trainingpeaks.com/blog/guidelines-for-returning-to-training-after-an-injury/) — doctrina de re-periodización: no se "recupera" lo perdido, un parón >10-14 días exige reestructurar (no solo reanudar), retroceder 1-2 semanas de progresión tras enfermedad.
- [Workout Libraries](https://help.trainingpeaks.com/hc/en-us/articles/204072434-Workout-Libraries) — arrastrar del calendario a la biblioteca guarda una copia reusable; búsqueda por título/tipo/duración/TSS.
- [Notes – Help Center](https://help.trainingpeaks.com/hc/en-us/articles/360048603612-Notes) y [TrainingPeaks Notes Feature](https://www.trainingpeaks.com/coach-blog/trainingpeaks-notes-feature/) — canal bidireccional coach↔atleta para info no ligada a un entreno concreto (ej. disponibilidad).
- [The Ultimate Business Guide for Endurance Athlete Coaches](https://www.trainingpeaks.com/coach-guides/how-to-be-a-successful-endurance-coach/) — capa de negocio (mencionada solo de pasada, fuera de alcance de este mapa).

**Alternativas (solo en lo que toca al flujo diario/semanal):**
- [WKO5 — Coaching and Training with WKO](https://www.wko5.com/coaching-and-training-with-wko) y [WKO5 How To: Athlete Management](https://help.trainingpeaks.com/hc/en-us/articles/360030946811-WKO5-How-To-Athlete-Management) — flujo "review → decision → solution"; revisión de fin de temporada con Performance Management Chart + Peak Metric Chart + Fatigue Resistance Chart.
- [Today's Plan](https://www.todaysplan.com.au/) — calendario drag-and-drop, límite de 30 atletas seleccionables a la vez en calendario/dashboard/gestión (tope de escala explícito, a diferencia de TP).
- [Final Surge — For Coaches](https://www.finalsurge.com/coaches) / [Top Features](https://site.finalsurge.com/Features) — calendario arrastrable, copiar semanas completas, **guardar y aplicar planes de entreno completos** (más cerca de "plantilla de plan" que TP), vista multi-calendario para varias disciplinas/grupos, muro social integrado.

**Literatura de práctica de coaching (fundamento de periodización, no producto):**
- Joe Friel, *The Triathlete's Training Bible* — vía [Joe Friel's Bible for Periodisation](https://www.coachray.nz/2021/10/18/joe-friels-bible-for-periodisation/) y [Demystifying Periodization, with Joe Friel](https://www.fasttalklabs.com/fast-talk/demystifying-periodization-with-joe-friel/): mesociclos de 6-10 días (normalmente 1 semana), fases Transición→Prep→Base→Build→Peak→Race, principio de reversibilidad + sobrecarga progresiva, "cuanto más cerca de la carrera, más se parece el entreno a la carrera".
- Tudor Bompa, *Periodization: Theory and Methodology of Training* — vía [Methods of Program Variation (Human Kinetics)](https://canada.humankinetics.com/blogs/excerpt/methods-of-program-variation) y [ficha del libro](https://us.humankinetics.com/products/periodization-6th-edition): macrociclo = temporada competitiva, mesociclo = 2-6 semanas con misma dirección de entreno, microciclo = semana, 3 fases (preparación/competición/transición).
- [Block periodization of endurance training — systematic review](https://www.tandfonline.com/doi/full/10.2147/OAJSM.S180408) — test días tras cada mesociclo (perfil de lactato, VO2peak, contrarreloj) como parte estándar del cierre de bloque.
- [Acute:Chronic Workload Ratio — glosario](https://roadmancycling.com/glossary/acute-chronic-workload-ratio) y [Train Smarter: ACWR](https://www.pfmcoaching.co.uk/blog/reduce-injury-risk-with-the-acute-chronic-workload-ratio) — zona seguridad ACWR 0.8-1.3, riesgo creciente >1.5.

### 0.3 Nota de verificación en vivo (qué se reconfirmó contra código, no solo memoria)

Antes de fiarse de la memoria #544 (39-46 días de antigüedad) se
reverificaron contra el código real en `main`@`fa00432` los puntos que esa
memoria daba por ausentes. Varios **ya estaban hechos**, con evidencia:

| Afirmación de la memoria #544 (2026-06-02) | Estado real verificado (2026-07-18) |
|---|---|
| "Sin fila por atleta con TSB/compliance/riesgo" | **Hecho.** `components/dashboard/athlete-roster-table.tsx` + `risk-ribbon.tsx` (commit base `4949280`, pulido `a39c73d`) |
| "Próximas 7 días' hardcoded a 0" | **Arreglado.** `app/(app)/dashboard/page.tsx:170-189` calcula el conteo real vía query |
| "Sin notas privadas del coach" | **Hecho.** `coach-notes-card.tsx` + `coach-notes-actions.ts` + migración `20260603140000_athlete_coach_notes.sql` |
| "Sin copiar/repetir semana" | **Hecho hoy.** `duplicateMicrocycleAssignments` (`actions.ts:885`) + `duplicate-week-dialog.tsx`, commit `45d53c1` |
| "Sin mover asignación arrastrando" | **Hecho hoy.** `moveAssignment` cableado, commit `444bba8` |

Por tanto, este mapa usa la memoria antigua solo como **narrativa de qué
cambió**, no como fuente de verdad del estado actual — cada fila "¿cubre
hoy?" de las tablas siguientes está verificada contra el código en el commit
citado arriba, no contra memoria.

---

## 1. Cadencia DIARIA

| # | Proceso (qué hace el coach) | Frecuencia | Herramienta en TrainingPeaks | ¿La app lo cubre hoy? | Evidencia / nota |
|---|---|---|---|---|---|
| D1 | Repasar qué completó cada atleta ayer (semáforo cumplimiento) | Diaria | Home view: puntos rojo/ámbar/verde por atleta | **Parcial** | `RiskRibbon` + `AthleteRosterTable` dan señal **agregada de la semana** (compliance %, TSB, días sin sync, perdidas) — no hay vista "qué pasó exactamente ayer" actividad-a-actividad ni semáforo por sesión individual. `components/dashboard/{athlete-roster-table,risk-ribbon}.tsx` |
| D2 | Leer el feedback/RPE que dejó el atleta sobre una sesión | Diaria | Comentario post-actividad + Notes | **Parcial** | `assignment.athlete_feedback` se muestra de solo lectura en `assignment-detail-sheet.tsx:262-272` — existe el dato, pero es **unidireccional** (atleta→coach), sin hilo de respuesta |
| D3 | Comentar/responder al atleta sobre una sesión concreta | Diaria | Icono de comentario → cursor salta al cuadro post-actividad | **No** | No hay caja de comentario del coach sobre una sesión ni forma de que el atleta lo vea; `coach-notes-card.tsx` es explícitamente privado (coach-only, no compartido) |
| D4 | Reaccionar: mover/ajustar hoy o mañana tras una sesión mala/perdida | Diaria | Arrastrar el workout a otro día | **Sí (recién aterrizado)** | `moveAssignment` cableado a drag&drop en `AssignmentCard`, commit `444bba8` (2026-07-18) — hasta ayer era el gap #1 del diagnóstico |
| D5 | Sustituir rápido un entreno de última hora | Diaria | Quick-edit / arrastrar de biblioteca | **Sí (recién aterrizado)** | `quick-add-popover.tsx` (Fase 2, commit `9c3d8c5`): popover de 1 clic anclado al "+" de la celda, con sección "Recientes" |
| D6 | Revisar alertas de riesgo del equipo (fatiga, sin sincronizar, perdidas) | Diaria | Home view: alertas por umbral | **Sí** | `RiskRibbon`: TSB<-25, sin sync >7 días, sesiones perdidas — filtra el roster al clicar |
| D7 | Enviar/verificar el recordatorio de la sesión de hoy/mañana al atleta | Diaria | Recordatorios automáticos diarios al atleta | **No** | `vercel.json` no declara `crons`; no hay `resend`/`nodemailer`/`sendgrid` en `package.json` — no existe ningún mecanismo de email/push saliente |
| D8 | Resolver una duda puntual del atleta por mensaje | Diaria | Mensajería in-app (individual o grupal) | **No** | `/chat` de esta app es coach↔IA (copiloto), no coach↔atleta; no existe canal de mensajería entre personas |

---

## 2. Cadencia SEMANAL

| # | Proceso | Frecuencia | Herramienta TrainingPeaks | ¿Cubre hoy? | Evidencia / nota |
|---|---|---|---|---|---|
| S1 | Cerrar la semana: carga real vs. planificada (TSS/ECO, horas) | Semanal | Vista de cumplimiento semanal + PMC | **Parcial** | Foto (toggle TSS/ECO real vs. planeado) existe, PMC existe en `/perfil` y ficha de atleta — pero no hay un **ritual de cierre** de una sola pantalla; el coach debe cruzar 2-3 vistas |
| S2 | Revisar tendencia CTL/ATL/TSB y rampa por atleta | Semanal | Performance Management Chart + Ramp Rate | **Parcial** | TSB/CTL están en el roster (columnas) y en PMC del perfil; el sub-score `ramp_rate` existe en `plan-quality-score.ts` pero **solo se ve dentro del wizard de revisión de fase**, no en la operación semana a semana (`gaps-ui-objetivos.md` Objetivo 5) |
| S3 | Planificar/generar la semana siguiente | Semanal | Calendario + arrastrar de biblioteca | **Sí** | 3 caminos IA ahora consolidados en 1 flujo de revisión (`2570eb0`, Fase 3, hoy) + drag&drop manual + quick-add |
| S4 | Duplicar una semana tipo dentro del mismo plan (ej. base: 3 carga + 1 descarga) | Semanal | Menú de semana: cortar/pegar/desplazar; copiar semana completa | **Sí (recién aterrizado)** | `duplicateMicrocycleAssignments` + `DuplicateWeekDialog`, commit `45d53c1` (hoy) — **ojo:** copia entre semanas **del mismo plan**, ver nota en §5.2 sobre plantillas reutilizables entre atletas/planes, que es un caso distinto y sigue sin existir |
| S5 | Mover sesiones por la vida real del atleta (viaje, trabajo, clima) | Semanal | Arrastrar en el calendario | **Sí (recién aterrizado)** | Mismo mecanismo que D4 (`moveAssignment`, `444bba8`) |
| S6 | Revisar/aprobar entrenos que la IA generó para rellenar huecos del catálogo | Semanal | (sin equivalente TP directo — más cercano: aprobar workouts sugeridos) | **Parcial** | Pestaña "Por validar" existe (`f435731`) y el botón "Aceptar" ya tiene lógica de `generated_status` en código (`489af6e`, hoy) pero es **deploy-gated**: falta aplicar en producción la migración de la columna nueva — verificar en la review si ya está desplegada |
| S7 | Revisar avisos/sugerencias del motor (principios de entrenamiento, huecos de fase) | Semanal | (sin equivalente directo) | **Parcial** | `CoachingSuggestionsPanel` existe pero es **por periodización**, no agregado entre atletas — un coach con 15 atletas no ve un digest único de sugerencias, tiene que entrar plan a plan (memoria #544, no reverificado hoy si cambió) |
| S8 | Ajustar volumen/intensidad global de la semana | Semanal | Editar TSS objetivo semanal inline | **Parcial** | Target TSS semanal es editable inline (`microcycle-grid.tsx:119-202`); horas/semana del **mesociclo** sigue siendo un TODO (`mesocycle-bar.tsx:34`) — solo editable vía copiloto/diales |
| S9 | Consultar cuándo es el próximo evento A de cada atleta | Semanal | Referencia cruzada al ATP | **Sí** | Columna "Próximo A" + cuenta atrás en semanas, en el roster |
| S10 | Reportar avance de la semana al atleta | Semanal | Resumen semanal / Notes | **Parcial** | Solo exportación manual (CSV/texto plano por sesión-semana-plan, `CsvExportButton`); no hay informe automático enviado al atleta |

---

## 3. Cadencia MENSUAL / MESOCICLO

*(Un mesociclo dura 2-6 semanas según Bompa/Friel — la cadencia real es
"cada vez que cierra un bloque", no un mes de calendario estricto.)*

| # | Proceso | Frecuencia | Herramienta TrainingPeaks | ¿Cubre hoy? | Evidencia / nota |
|---|---|---|---|---|---|
| M1 | Cerrar un mesociclo: ¿se cumplió la progresión de carga objetivo del bloque? | Cada bloque (2-6 sem) | Resumen de periodo del ATP | **Parcial** | Los datos existen dispersos (foto + PMC + modo de bloque) pero no hay un panel/checklist único de "cierre de bloque" que responda esa pregunta de un vistazo |
| M2 | Fijar el "modo" del siguiente mesociclo (base/calidad/descarga/afinamiento) | Cada bloque | Tipo de periodo del ATP | **Sí** | `mesocycle-mode-panel.tsx`, con badge visible directamente en la línea de tiempo desde el 2026-07-17 (`c63338d`+`84c61a9`) |
| M3 | Re-testear umbrales (FTP, ritmo, CSS) y actualizarlos | Cada bloque o periódico | Recalculo de zonas tras test | **No** (flujo de test) | Solo edición manual del número en `athlete-thresholds-card.tsx` — sin fecha/antigüedad visible, sin recordatorio de cuándo re-testear, sin protocolo de test guiado (`gaps-ui-objetivos.md` Objetivo 5) |
| M4 | Revisar si el atleta sigue en el nivel de dificultad correcto (N1-N10) | Mensual | Auto-scaling por umbral | **Parcial** | El mecanismo de familia/nivel está bien resuelto en el grid de biblioteca; la regla de escalado personalizada ya no es huérfana (`c77b7d1`) — pero vive en la biblioteca, no hay una vista "este atleta debería subir/bajar de nivel" ligada al atleta individual |
| M5 | Revisar riesgo de rampa/ACWR acumulado del bloque | Cada bloque | Ramp Rate guidance (4-8 CTL/semana seguro) | **No** (en superficie de operación) | `ramp_rate` es un sub-score interno de `plan-quality-score.ts`, solo visible dentro del wizard de revisión de fase — no aparece en la foto ni el calendario semana a semana |
| M6 | Vaciar la cola acumulada de "por validar" al cierre del bloque | Cada bloque | (sin equivalente directo) | **Parcial** | Misma feature que S6; cadencia de repaso en bloque también aplica, mismo gap de deploy |
| M7 | Comparar cómo respondieron distintos atletas al mismo bloque | Periódico | (sin equivalente directo — más cercano: exportar y comparar manualmente) | **Sí** | `/periodization/comparar` — vista de varianza multi-atleta (Fase 7), fila=atleta, columnas=métricas clave, color por desviación |

---

## 4. Cadencia ESTACIONAL

| # | Proceso | Frecuencia | Herramienta TrainingPeaks | ¿Cubre hoy? | Evidencia / nota |
|---|---|---|---|---|---|
| E1 | Crear el plan anual (ATP): fijar fecha(s) de evento A y construir el macro hacia atrás | 1-2×/año por atleta | Asistente ATP: metodología (horas/semana, TSS/semana o CTL objetivo), ciclos de 3 o 4 semanas | **Sí** | `/periodization/nueva` (conversacional + diálogo clásico), metodología seleccionable, mesociclos auto-generados (`computeMesos`) |
| E2 | Marcar prioridad de carrera A/B/C por evento | Por evento | Campo de prioridad de carrera | **Sí** | `athlete-goal-events-card.tsx` |
| E3 | Aplicar taper específico según el tier (A: 1-3 sem completo · B: 2-3 días mini-descarga · C: entrena igual) | Por evento | Periodización automática según prioridad | **Sí (motor)**, verificar visibilidad en UI | Doctrina implementada (memoria `reference_trainingpeaks_atp_periodization`) — confirmar en review si el coach **ve y puede ajustar** el taper aplicado, o es invisible/no-editable desde el calendario |
| E4 | Gestionar transición/offseason tras el último evento A | 1×/año | "Transition Period" (Friel): 3-4 semanas, volumen bajo, no estructurado | **Sí (motor)**, verificar visibilidad en UI | Esqueleto Transition→Prep→Base→Build→Peak→Race con default determinista + pregunta contextual al coach cuando es ambiguo — confirmar que se refleja con claridad en calendario/foto, no solo internamente |
| E5 | Re-periodizar tras un imprevisto (lesión, enfermedad, parón largo) | Cuando ocurre | Guía "no se recupera lo perdido"; reestructurar si el parón es >10-14 días; retroceder 1-2 semanas de progresión tras enfermedad | **Verificar en review** | No se encontró ningún wizard/flujo dedicado a "recalcular el resto del plan desde hoy tras N días parado" — el camino existente sería edición manual mesociclo a mesociclo o pedírselo en texto libre al copiloto (sin tool dedicado localizado) |
| E6 | Planificar un doble pico (2 eventos A en la misma temporada) | Por plan | Dos entradas de ATP con espaciado adecuado | **Sí (motor)**, verificar exposición en UI | `DOUBLE_PEAK_MIN_WEEKS_BY_DISTANCE` (sprint 6 · olympic 8 · 70.3 16 · ironman 22 semanas mínimas) — confirmar si el coach puede ver/ajustar el umbral o es 100% interno sin rastro en pantalla |
| E7 | Aplicar mantenimiento cuando el atleta ya tiene la forma objetivo cubierta | Situacional | "Maintenance form" (Friel): estímulo mínimo, no build | **Sí (motor)**, no verificado en UI | Trigger `CTL_obj < CTL_act × 0.95`; no se verificó si el coach ve una etiqueta "en mantenimiento" en el bloque correspondiente |

---

## 5. TRANSVERSAL

| # | Proceso | Herramienta TrainingPeaks / alternativa | ¿Cubre hoy? | Evidencia / nota |
|---|---|---|---|---|
| T1 | Biblioteca personal de entrenos (crear/guardar/reusar bloques y sesiones) | Workout Library: arrastrar del calendario a la biblioteca, buscar por título/tipo/duración/TSS | **Sí, y más rico en un eje** | Además de guardar/reusar, este proyecto tiene familias N1-N10 con propagación viva, bloques como piezas de 1ª clase, voz/dictado→estructura — capacidades que TP no tiene tal cual |
| T2 | Plantillas de **semana o plan completo** reutilizables entre atletas/planes | Final Surge: "save and apply full training plans"; TP: cortar/pegar semana (dentro del mismo calendario) | **No** | Lo que existe hoy (`DuplicateWeekDialog`, S4) copia **dentro del mismo plan**, no guarda un patrón con nombre reusable en otro atleta/plan. Plantillas de calentamiento/cooldown sí existen (`library-templates-grid.tsx`) pero son otra cosa (fragmentos, no semanas) |
| T3 | Gestión multi-atleta a escala (20-50 atletas): grupos/tags, paginación, bulk actions | Today's Plan: tope de 30 seleccionables a la vez; TP: filtros y grupos de atletas | **Parcial/No** | El roster (`AthleteRosterTable`) lista y ordena, pero no hay selección múltiple ni acción en bloque (aplicar plantilla a 5 atletas a la vez, etc.) ni concepto de "grupo" de atletas — confirmado ausente por grep, sin resultados en `components/athletes` |
| T4 | Comparar variación de respuesta entre atletas | Sin equivalente directo en TP (se haría exportando y comparando fuera) | **Sí** | `/periodization/comparar` (ver M7) — en esto el proyecto va **por delante** de TP |
| T5 | Copiloto/asistente disponible tanto en biblioteca como en planificación | Sin equivalente (TP no tiene copiloto IA nativo) | **Sí** | Dos superficies con RAG citado, voz, propone-no-pisa — ver `docs/ARQUITECTURA-copiloto.md` (no releído en detalle aquí, ya bien inventariado) |
| T6 | Facturación/administración del negocio de coaching | TP: pricing por volumen de atletas, gestión de cobros | **Fuera de alcance** (mención solo) | Explícitamente fuera del alcance de este mapa por instrucción — no se investigó ni se audita aquí |

---

## 6. Paridad rápida con alternativas (solo flujo diario/semanal)

| Capacidad de flujo diario/semanal | TrainingPeaks | WKO5 | Today's Plan | Final Surge | Esta app hoy |
|---|---|---|---|---|---|
| Vista agregada multi-atleta con alertas | Sí (Home view) | No es su foco (análisis, no gestión diaria) | Sí (dashboard) | Sí (dashboard) | **Sí** (roster + risk ribbon) |
| Arrastrar un entreno ya puesto a otro día | Sí | — | Sí | Sí | **Sí** (recién, hoy) |
| Copiar semana completa | Sí (cortar/pegar) | — | — | Sí | **Sí** (dentro del mismo plan) |
| Guardar/aplicar **plan completo** como plantilla reusable | Parcial (vía biblioteca) | — | — | **Sí, explícito** | **No** |
| Comentario/nota bidireccional coach↔atleta | Sí (comment-jump + Notes) | — | Sí (in-built communication) | Sí (mailbox + muro social) | **No** |
| Recordatorios automáticos diarios al atleta | Sí | — | Sí (smart alerts) | — | **No** |
| Tope de escala explícito (nº atletas manejables a la vez) | Sin tope publicado | — | 30 seleccionables a la vez | — | Sin bulk actions, sin tope conocido pero tampoco mecanismo de escala |
| Comparar variación entre atletas en una sola vista | No directo | Sí (post-season, por atleta) | — | — | **Sí** (`/comparar`, y sin esperar a fin de temporada) |

---

## 7. GUION DE LA REVIEW 2.0

La review recorre la app en el orden de abajo — cada "jornada" es un
recorrido con cronómetro. Usar un coach ficticio con 15-20 atletas activos
(datos de prueba `is_test`, ya soportado por `?testAthletes=1` en
`/dashboard`) para que las métricas de tiempo sean realistas a escala.

### 7.1 Jornadas ordenadas

| # | Jornada | Ruta de entrada | Qué hacer | Métrica a cronometrar |
|---|---|---|---|---|
| 1 | Lunes por la mañana — repaso del equipo | `/dashboard` | Abrir en frío, leer `RiskRibbon`, ordenar el roster por TSB y por perdidas, abrir 2-3 fichas marcadas en rojo | Tiempo desde login hasta identificar "qué atleta necesita atención hoy" (comparar contra el objetivo TP: "1 vista, sin clics") |
| 2 | Revisar un atleta a fondo (día a día) | `/athletes/[id]` → `/athletes/[id]/analysis` | Leer el feedback de la última sesión, revisar el calendario de cumplimiento, intentar **responder** algo al atleta sobre ayer | Clics para llegar de "veo algo raro en el roster" a "el atleta recibió mi respuesta" — se espera **infinito/imposible** (D3) |
| 3 | Cerrar la semana + planificar la siguiente | `/periodization/[id]` (Foto + Calendario) | Repasar carga real vs. plan, generar o duplicar la semana siguiente, mover 2-3 sesiones por drag&drop, revisar la cola "Por validar" | Tiempo total "cerrar semana N + poblar semana N+1" de punta a punta, para un plan de ejemplo de 12+ semanas |
| 4 | Cerrar/abrir un mesociclo | `/periodization/[id]` (barra de mesociclo, panel de individualización) | Fijar el modo del siguiente bloque, intentar averiguar si hay riesgo de rampa, comprobar si algún umbral del atleta está caducado | ¿Puede el coach responder "¿está el umbral de este atleta actualizado?" en menos de 10 segundos, sin salir de la pantalla? |
| 5 | Crear un plan de temporada nuevo (ATP) | `/periodization/nueva` | Crear un plan completo con un evento A, comprobar que el taper/transición se reflejen, repetir para un 2º atleta y compararlos | Tiempo total "0 a plan completo con evento fijado", y si el resultado del taper es visible sin adivinar |
| 6 | Simular un imprevisto | Cualquier plan activo con semanas ya pobladas | Simular que el atleta estuvo 10 días parado por lesión y buscar cómo re-periodizar el resto del plan | ¿Existe algún camino asistido, o el coach tiene que reconstruir mesociclo a mesociclo a mano? (gap esperado, E5) |
| 7 | Biblioteca y plantillas | `/library` | Guardar un bloque, reusarlo en un plan, intentar guardar una **semana completa** como plantilla aplicable a otro atleta | ¿Existe la plantilla de semana/plan? (gap esperado, T2) |
| 8 | Comunicación con el atleta | `assignment-detail-sheet`, `coach-notes-card`, `/chat` | Intentar responder a un feedback dejado por el atleta; intentar enviarle un mensaje directo | Nº de caminos encontrados (gap esperado: 0, D3/D8) |

### 7.2 Los gaps más probables a vigilar (de mayor a menor impacto esperado)

1. **Comunicación bidireccional coach↔atleta** (D3, D8, T-comms): no hay
   comentario de respuesta ni mensajería — todo lo que en TP es "Notes" o
   "comment-jump" hoy depende de WhatsApp/email fuera de la app.
2. **Recordatorios y reportes automáticos al atleta** (D7, S10): sin cron,
   sin servicio de email/push — cero automatización saliente.
3. **Re-periodización asistida tras un imprevisto** (E5): doctrina de
   ajuste (Friel/TP: "no se recupera lo perdido", reestructurar si >10-14
   días) está descrita en memoria pero no se localizó ningún flujo/wizard
   que la ejecute.
4. **Plantillas de semana/plan reutilizables entre atletas** (T2): existe
   duplicar dentro del mismo plan (hoy), pero no guardar-y-aplicar-en-otro-
   atleta como sí tiene Final Surge.
5. **Visibilidad operativa de rampa/ACWR y frescura de umbrales** (S2, M3,
   M5): el motor los calcula, pero viven enterrados en un wizard — no están
   en la superficie donde el coach opera semana a semana (foto/calendario).
6. **Bulk actions / gestión de escala del roster** (T3): sin selección
   múltiple ni grupos de atletas — a 20-50 atletas esto empieza a doler.
7. **"Por validar" con Aceptar deploy-gated** (S6/M6): riesgo concreto de
   que en la review el botón aparezca deshabilitado si la migración de
   `generated_status` no se ha aplicado todavía en el entorno que se revise.
8. **Feed agregado de "qué pasó ayer" en todo el roster** (D1): las señales
   de riesgo son semanales/agregadas; no hay un listado cronológico de
   actividades recientes de todos los atletas en una sola vista, como el
   "activity feed" del Home view de TP.

---

## 8. Resumen — conteo por cadencia

| Cadencia | Procesos mapeados | Sí | Parcial | No / verificar en review |
|---|---|---|---|---|
| Diario | 8 | 3 | 2 | 3 |
| Semanal | 10 | 4 | 5 | 1 |
| Mensual/mesociclo | 7 | 2 | 3 | 2 |
| Estacional | 7 | 5 (motor) | 0 | 2 |
| Transversal | 6 | 3 | 1 | 1 (+1 fuera de alcance) |
| **Total** | **38** | **17** | **11** | **9 (+1 fuera de alcance)** |

Nota de lectura: en Estacional, "Sí" casi siempre significa "el motor ya
implementa la doctrina" — la review debe confirmar caso a caso si esa
doctrina es **visible/editable desde la UI** o si vive solo puertas adentro
del backend (marcado explícitamente en cada fila de §4).
