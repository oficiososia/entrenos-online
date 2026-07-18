# Backlog rankeado de la Review 2.0 — gaps verificados contra código

> Fecha: 2026-07-18. Verificado contra `main` en el commit `a19df27` (2026-07-18
> 17:55) — árbol limpio salvo `supabase/.temp/` (artefacto local del CLI de
> Supabase, no relevante). El único commit posterior al `5fc0548` citado en el
> encargo es `a19df27` (colisión de timestamp de dos migraciones, housekeeping
> puro) — no toca ningún fichero verificado en este documento.
>
> **Alcance:** solo lectura de código. Cruza `mapa-procesos-entrenador.md` (38
> procesos, guion de 8 jornadas), `docs/metodologias/monitorizacion-carga-dia-
> a-dia.md` (brief de evidencia de Obj5) y memoria engram (`product/review-2-
> dia-a-dia`, `product/autoria-directa-roadmap`). **No incluye** lo ya dado por
> hecho en el encargo: cola F0-F4 de autoría directa, Obj3 (modos de bloque),
> Obj4 (familias/niveles), Obj6 (cola "Por validar").

---

## 0. Resumen ejecutivo

Verificar cada fila "Parcial/No/Verificar" del mapa contra el código en vivo
destapó **3 correcciones sustanciales** (§1) — el hallazgo más importante:
**rampa/ACWR/TSB proyectado YA están en la superficie semanal (`Foto`)**, algo
que tanto el mapa como `gaps-ui-objetivos.md` daban por ausente, con evidencia
de que el propio commit de sincronización de docs (`591eb0b`, 2026-07-18) NO
recogió el cambio pese a que ya llevaba semanas en `main`. Esto reduce el
tamaño real del hueco de Obj5 y desplaza dónde está el trabajo que de verdad
falta: no es "construir de cero", es "subir de nivel de agregación" (de
plan-individual a roster) y "activar una columna muerta" (sRPE).

El backlog resultante tiene **13 candidatos**, toca 7 de las 8 jornadas del
guion (la única sin candidato propio es la jornada 5 "crear ATP nuevo" — la
cadencia Estacional ya está mayormente "Sí, motor" en el mapa y su único gap
real, E5, cae en la jornada 6 de "simular un imprevisto", no en la 5) y
prioriza por impacto-en-el-día-a-día / esfuerzo. El TOP 5 está en §4.

---

## 1. Correcciones verificadas al mapa y a `gaps-ui-objetivos.md`

Estas correcciones son contra el código en el MISMO commit que el mapa cita
como su propio punto de verificación (`fa00432`, o anterior) — no son casos de
"aterrizó después"; son hallazgos que la investigación original no capturó.

### 1.1 S2 y M5 — rampa/ACWR/TSB YA están en la superficie semanal (no en un wizard enterrado)

**Claim del mapa (S2):** *"el sub-score `ramp_rate` existe en
`plan-quality-score.ts` pero solo se ve dentro del wizard de revisión de
fase, no en la operación semana a semana"*.
**Claim del mapa (M5):** *"`ramp_rate` es un sub-score interno... no aparece
en la foto ni el calendario semana a semana"*.

**Ambas son incorrectas.** `components/periodization/periodization-foto.tsx:1392-1554`
tiene una sección explícita `/* Fase 7 (cierre): filas nuevas del coach (P1.2
revision-mockup.md) */` con TRES filas nuevas en la tabla de la pestaña
**Foto**, una por microciclo:
- **TSB proyectado** (línea 1397-1427): semáforo fatiga/carga/neutro/forma.
- **Ramp (ΔCTL)** (línea 1487-1524): resalta en ámbar si supera el cap híbrido
  D-B (`min(0.30×CTL, 8)`, 5 para carrera).
- **ACWR** (línea 1526-1554): semáforo verde 0.8-1.3 / ámbar >1.3 / gris <0.8,
  con tooltip que ya documenta la fórmula.

Todo alimentado por `lib/periodization/coach-metrics.ts`
(`computeRampSeries`/`computeAcwrSeries`/`classifyTsb`), consumido desde
`lib/periodization/fetch-foto-core.ts:673-711`. **Aterrizó en el commit
`15f9cd4` (2026-07-02, "F7 columnas del coach: TSB/largos/ramp/ACWR + vista
de varianza multi-atleta")** — confirmado ancestro de `fa00432` (`git
merge-base --is-ancestor 15f9cd4 fa00432` → sí). Es decir: llevaba **16 días**
en `main` antes de que el mapa se escribiera contra ese mismo commit.

**Qué SIGUE faltando de verdad** (esto es lo que alimenta el candidato #2 del
backlog): esta señal vive **solo dentro de un plan abierto**
(`/periodization/[id]`, pestaña Foto) — no está agregada en el roster/
dashboard, que es donde ocurre la jornada 1 del guion ("repaso del equipo").
El roster (`AthleteRosterTable`) hoy solo muestra `tsbNow`/`ctlNow`
(`lib/athletes/roster-queries.ts:542-543`, valores REALES actuales vía
`computePMC` de `lib/strava/metrics.ts:226-241`, sobre TSS diario
sincronizado de Strava) — ni ACWR ni rampa. Son cálculos sobre carga
**planeada** (Foto, `lib/periodization/coach-metrics.ts`) vs. **real**
(roster, `lib/strava/metrics.ts`) — fuentes distintas, no es simplemente
"copiar una columna".

### 1.2 `gaps-ui-objetivos.md` Objetivo 5 — 3 afirmaciones obsoletas, ninguna corregida en el pase de sincronización del 18

El propio commit `591eb0b` (2026-07-18 12:36, *"sincronizar estado real de la
review"*) actualizó Obj3/Obj4/Obj6/Obj8 con estados "HECHO" verificados por
hash — pero **no tocó ni una línea de la sección Objetivo 5**, pese a que dos
de sus tres afirmaciones clave ya estaban resueltas antes de ese commit:

1. *"`athlete-thresholds-card.tsx` no tiene NINGÚN campo de fecha/antigüedad
   (grep... 0 resultados)"* — **Falso.** Commit `a0112fa` (2026-07-16 23:51,
   "F7 — la card de umbrales muestra la fecha/frescura") añadió
   `updatedLabel`/`isStale` (`components/athletes/athlete-thresholds-card.tsx:44-45,132-138,220-231`,
   `STALE_THRESHOLD_DAYS = 56`), alimentado por dato real
   (`app/(app)/athletes/[id]/page.tsx:188`, `updatedAt: z?.thresholdUpdatedAt`).
   Este commit es **anterior** al propio commit de sincronización del doc.
2. *"No hay 'ramp rate vs. tolerancia' ni 'ACWR' visible por semana... en
   calendario/foto"* — **Falso**, ver §1.1.
3. *"No hay columna TSB/forma proyectada integrada en la tabla-foto"* —
   **Falso**, ver §1.1.

**Lo que de Obj5 SIGUE siendo cierto** (verificado de nuevo, no solo heredado
del doc viejo):
- No existe ningún guardarraíl de **pico de sesión individual** (grep en
  `lib/` de "30 días"/"historial reciente"/spike-de-sesión: 0 resultados
  relevantes) — el hallazgo mejor evidenciado de todo el brief (§2.2 de
  `monitorizacion-carga-dia-a-dia.md`) sigue ausente. Ver candidato #3.
- `athlete_rpe` (columna `workout_assignments.athlete_rpe`,
  `lib/database.types.ts:2054`) existe en BD pero **tiene cero referencias en
  todo el repo fuera de los tipos generados** (confirmado por grep
  `*.{ts,tsx}` completo) — ni se captura desde ninguna UI, ni se muestra, ni
  se usa en ningún cálculo. `athlete_feedback` (texto libre) sí se lee/escribe
  (`assignment-detail-sheet.tsx:262-272`, `actions.ts:568-589`); `athlete_rpe`
  no. Ver candidato #6.
- El sub-score "Afinamiento" (`taper_compliance`) sigue solo dentro de
  `ai-phase-wizard.tsx:89` (confirmado, único fichero con esa label fuera del
  propio motor) — no re-verificado el resto del claim de Obj5 sobre el
  "sesgo" silencioso del limitador, se hereda del doc sin re-chequeo profundo.
- El texto de ACWR en `periodization-foto.tsx:1531` es puramente mecánico
  ("Semáforo: verde 0.8-1.3...") — no incluye el matiz que la evidencia exige
  ("patrón correlacional, no predicción de lesión", `monitorizacion-carga-
  dia-a-dia.md` §3.4/§8). Ver candidato #2b.

### 1.3 M4 — sí existe una vista de nivel ligada al atleta individual (matiz, no invalida el hueco real)

**Claim del mapa:** *"la regla de escalado... vive en la biblioteca, no hay
una vista 'este atleta debería subir/bajar de nivel' ligada al atleta
individual"*.

`components/athletes/athlete-levels-editor.tsx` (mostrado en
`app/(app)/athletes/[id]/page.tsx`, existe desde `1723ea5`, 2026-05-24 —
anterior a toda esta ronda) **sí** es una vista de nivel por disciplina ligada
al atleta individual. La parte del claim que sigue siendo cierta: es un
`<Select>` manual N1-N10 sin ninguna señal de apoyo a la decisión — no hay
ninguna heurística que sugiera "este atleta lleva N semanas cumpliendo con
margen, probablemente debería subir" ni lo contrario. El hueco real es
"recomendación", no "vista", y no se incluye como candidato rankeado (no está
en los 8 gaps obligados del mapa, y construir una heurística de progresión de
nivel sin evidencia específica sería empezar de cero sin fundamento — más
propio de una futura ronda de `investigador-cientifico` que de esta cola).

### 1.4 E3/E4 — el nombre de fase SÍ es visible en la línea de tiempo (matiz)

`components/periodization/mesocycle-bar.tsx:172-174` pinta `phase.name`
(color-coded con `phase.color_hex`) directamente en la barra de cada
mesociclo — un coach mirando la línea de tiempo **sí ve** qué mesociclos son
de afinamiento/transición, contra lo que sugiere el "verificar visibilidad en
UI" del mapa. Lo que no se pudo confirmar (y el mapa hace bien en dejarlo como
pregunta abierta) es si el coach puede **ajustar** la duración/tier del taper
desde algún control dedicado, o solo editando fechas de mesociclo a mano vía
`EditPeriodizationDialog` (genérico, no taper-aware). No se incluye como
candidato rankeado — ni el mapa ni el brief lo priorizan, y la visibilidad
(la parte que sí se pudo verificar) ya está resuelta.

### 1.5 Nota operativa — Obj6 (excluido del backlog, pero relevante para la jornada 1/3)

Confirmado en código: `489af6e` da a `AssignmentDetailSheet`/`ValidationQueuePanel`
lógica defensiva para `generated_status`, pero la migración
`supabase/migrations/20260718090000_workout_assignments_generated_status.sql`
es un fichero en el repo, **no confirmable si está aplicada** desde solo
lectura de código (eso requiere `list_migrations` contra el proyecto Supabase
real, fuera del alcance "solo lectura de código" de este encargo). Si no está
desplegada, el botón "Aceptar" de "Por validar" aparecerá deshabilitado en la
review — exactamente el riesgo que el propio mapa ya señalaba en su gap #7.
No es un candidato de backlog (Obj6 está excluido por instrucción), es una
verificación de despliegue para antes de la jornada 1.

---

## 2. Backlog rankeado (impacto-en-el-día-a-día / esfuerzo, mayor a menor)

| # | Candidato | Esfuerzo | Dependencia | Jornada |
|---|---|---|---|---|
| 1 | Edición inline de horas/semana del mesociclo (Obj1) | **S** | Ninguna | 3, 4 |
| 2 | Señales de riesgo real al roster + honestidad ACWR/TSB (S2/M3/M5 corregidos) | **S-M** | Ninguna | 1, 4 |
| 3 | Guardarraíl de pico de sesión individual (NUEVO — Obj5/brief) | **M** | Ninguna | 3, 6 |
| 4 | "Reintentar solo fallidas" (follow-up Fase 4) | **S** | Ninguna | 3 |
| 5 | Comunicación bidireccional coach↔atleta (D3/D8 — gap #1 del mapa) | **L** | BD (tabla nueva) | 2, 8 |
| 6 | sRPE: activar la columna muerta (Obj5/brief) | **M** | Ninguna (columna ya existe) | 2 |
| 7 | Ritual de cierre de semana/bloque en una pantalla (S1 + M1) | **M** | Ninguna | 3, 4 |
| 8 | Panel de individualización unificado (Obj5 remanente) | **M** | Ninguna | 4 |
| 9 | Plantillas de semana/plan reutilizables entre atletas (T2 — gap #4) | **M** | BD (tabla nueva ligera) | 7 |
| 10 | Feed agregado "qué pasó ayer" en el roster (D1 — gap #8) | **M** | Ninguna | 1 |
| 11 | Bulk actions / gestión de escala del roster (T3 — gap #6) | **M** | Ninguna | 1 |
| 12 | Re-periodización asistida tras un imprevisto (E5 — gap #3) | **L** | Ninguna (probable, a confirmar en diseño) | 6 |
| 13 | Recordatorios y reportes automáticos al atleta (D7/S10 — gap #2) | **L** | Servicio externo nuevo (email/push) + cron | 1, 3 |

### 1. Edición inline de horas/semana del mesociclo

**Qué es:** un control directo (no-chat) en `mesocycle-bar.tsx` para editar
`weekly_hours_target` del mesociclo, sustituyendo el TODO.

**Por qué:** es el "hueco mayor" nombrado de **Obj1** ("Plan editable de 3
vías") en `gaps-ui-objetivos.md` — hoy (a)/(b)/(c) convergen todas en el
chat, y esto es lo único que tiene camino de edición no-chat completamente
ausente. También alimenta S8 (ajustar volumen/intensidad semanal, hoy el TSS
semanal sí es editable inline pero las horas del mesociclo no).

**Esfuerzo: S.** Verificado que **el backend ya soporta esto por completo** —
`updateMesocycle` (`app/(app)/periodization/actions.ts:347-360`) ya acepta
`weekly_hours_target?: number | null` en su payload y ya lo persiste; el TODO
en `mesocycle-bar.tsx:98` dice literalmente *"el override se gestiona vía
updateMesocycle"* — es decir, algún otro caller ya lo usa. Falta solo la
pieza de frontend: un input/popover en la barra que llame a la acción que ya
existe y ya está validada (`mesocycleUpdateSchema`).

**Dependencia:** ninguna.
**Jornada:** 3 (cerrar semana) y 4 (abrir/cerrar mesociclo).

---

### 2. Señales de riesgo real al roster + honestidad ACWR/TSB

**Qué es:** dos partes que comparten pantalla/ficheros:
- **(a)** agregar ACWR/rampa (y, de paso, "atleta con umbral caducado" —
  reusando `isStale`/`STALE_THRESHOLD_DAYS` de `athlete-thresholds-card.tsx`)
  como señales del `RiskRibbon`/`AthleteRosterTable`, no solo TSB/CTL actuales.
- **(b)** en el texto ya existente del ACWR en `periodization-foto.tsx:1531` y
  en la clasificación de TSB, añadir el matiz de la evidencia: ACWR como
  "patrón correlacional, no predicción de lesión" (nunca bloqueante — ya no
  lo es, pero el texto no lo dice); TSB comparado contra el **rango histórico
  propio del atleta**, no solo el corte universal fijo de `classifyTsb`
  (-20/-5/10) — ningún esquema de corte absoluto tiene más validez científica
  que otro (`monitorizacion-carga-dia-a-dia.md` §1.3, §3.4).

**Por qué:** es el candidato **obligado** "rampa/ACWR a la superficie
semanal" del encargo — pero, tras la corrección de §1.1, el hueco real no es
"construir el cálculo" (ya existe y funciona en `coach-metrics.ts`), es
"subirlo de nivel de agregación": hoy solo vive dentro de un plan abierto, y
la jornada 1 del guion ("repaso del equipo", meta explícita "1 vista, sin
clics") es exactamente donde falta. La parte (b) es la aplicación directa de
la síntesis §8 del brief de evidencia (fila ACWR y fila TSB).

**Esfuerzo: S-M.** Reusa funciones puras ya probadas
(`computeRampSeries`/`computeAcwrSeries`/`classifyTsb`); el trabajo es de
fontanería de queries (el roster hoy usa PMC **real** vía
`lib/strava/metrics.ts:computePMC`, la Foto usa carga **planeada** vía
`lib/periodization/coach-metrics.ts` — son fuentes distintas, hay que
decidir en diseño si el roster muestra ACWR/rampa sobre real, planeado, o
ambos) más UI (columnas/badges nuevos en `AthleteRosterTable` +
`RiskRibbon`). La parte (b) es casi solo texto/tooltip — muy barata.

**Dependencia:** ninguna.
**Jornada:** 1 (principal), 4.

---

### 3. Guardarraíl de pico de sesión individual (NUEVO)

**Qué es:** avisar (no bloquear) cuando una sesión nueva de una disciplina es
sustancialmente más larga/dura (ej. >30%) que la más exigente de esa
disciplina en los últimos 30 días del propio atleta.

**Por qué:** es la recomendación con **mejor evidencia de todo el brief**:
Frandsen et al. 2025 (*Br J Sports Med*, n=5.205, 588.071 sesiones) encontró
HR significativos y crecientes con la magnitud del pico de sesión (1.64 a
2.28), mientras que en el **mismo estudio** el ACWR semanal fue protector/nulo
— evidencia directa de que "avisar por sesión" bate a "avisar por semana"
para este caso de uso. Hoy está **totalmente ausente** del código (confirmado
por grep dirigido en `lib/` — 0 resultados relevantes). Es la pieza que el
propio encargo señala como "NUEVO, certeza alta" en Obj5.

**Esfuerzo: M.** Requiere: (1) calcular, por disciplina y atleta, la sesión
más exigente (duración; considerar distancia/volumen donde aplique) de los
últimos 30 días — dato ya disponible en `workout_assignments`; (2) comparar
cada sesión nueva (al asignar o generar) contra ese máximo; (3) superficie de
aviso no bloqueante (podría vivir como un principio nuevo en
`lib/coaching/principles.ts`, mismo patrón que las 4 reglas ya existentes, o
en el momento de asignar/completar). No hay corte único validado — usar el
propio histórico del atleta como referencia móvil, no un % universal fijo
(certeza alta en dirección, baja en el número exacto, ver brief §5.1).

**Dependencia:** ninguna.
**Jornada:** 3 (al planificar/generar la semana), 6 (simular imprevisto —
un salto de sesión también es la primera señal de que algo cambió).

---

### 4. "Reintentar solo fallidas" (follow-up de Fase 4)

**Qué es:** en `generate-meso-weeks-button.tsx`, cuando el lote secuencial
termina con `errorCount > 0`, ofrecer un botón que vuelva a intentar SOLO las
semanas en estado `error`, en vez de únicamente "Cerrar".

**Por qué:** anotado explícitamente como pendiente en la memoria del proyecto
al cerrar la cola F0-F4 (`project_autoria_directa_tp`, "Follow-up F4:
'reintentar solo fallidas'"). Confirmado en código: `handleConfirm`
(`components/periodization/generate-meso-weeks-button.tsx:269-305`) y el
render del footer (líneas 396-410) solo ofrecen "Cerrar" cuando `finished` es
true — no hay ningún control que re-filtre a `status === "error"` y vuelva a
llamar `generateMesoWeeksSequentially`. Sin esto, un fallo parcial obliga al
coach a reabrir el diálogo entero y recordar a mano qué semanas fallaron.

**Esfuerzo: S.** El componente ya trackea `status`/`error` por fila
(`rows` state) y ya tiene la función de orquestación
(`generateMesoWeeksSequentially`) — es añadir un botón que filtre
`rows.filter(r => r.status === "error")` y reinvoque el mismo flujo.

**Dependencia:** ninguna.
**Jornada:** 3.

---

### 5. Comunicación bidireccional coach↔atleta

**Qué es:** que el coach pueda responder a un `athlete_feedback` concreto (o
enviar un mensaje directo), y que el atleta lo vea — hoy no existe en
absoluto ningún canal persona-a-persona.

**Por qué:** es el **gap #1** del propio mapa (§7.2), y el más severo del
guion — jornada 2 espera literalmente "clics infinito/imposible" y jornada 8
espera "0 caminos encontrados". Confirmado: el único canal de mensajería del
proyecto es `ai_messages` (coach↔IA, `lib/database.types.ts:144`) — no existe
ninguna tabla de comentarios o mensajes persona-a-persona. `coach-notes-
card.tsx` es explícitamente privado (coach-only). `athlete_feedback` se
puede leer y editar (`updateAssignment`, `actions.ts:568-598`) pero es un
campo plano, no un hilo.

**Esfuerzo: L**, pero con un matiz que baja el riesgo frente a lo que el mapa
sugiere: **no hace falta construir una segunda app**. Confirmado que
`/perfil` (`app/(app)/perfil/page.tsx`) ya es una vista del propio atleta
autenticado **dentro de este mismo repo** (`fetchCurrentAthlete()`,
"Contacta con tu entrenador para que te vincule" cuando no hay vínculo) — la
UI del lado atleta ya existe como superficie, solo falta construir el
hilo/tabla de comentarios y su UI en ambos lados.

**Dependencia:** BD (tabla nueva de comentarios/mensajes, con RLS por
vínculo coach-atleta).
**Jornada:** 2 (responder sobre una sesión), 8 (dedicada a comunicación).

---

### 6. sRPE: activar la columna muerta

**Qué es:** capturar `athlete_rpe` (ya existe en `workout_assignments`, cero
uso hoy) desde alguna UI real, mostrarlo al coach, y contrastarlo contra la
carga objetiva (ECO/TSS) — el ECS ("Equivalente de Carga Subjetiva") que
`cejuela.md` ya doctrina conceptualmente pero que hoy no tiene ningún dato
vivo con el que calcularse.

**Por qué:** Foster 2001 (validez del session-RPE, "altamente consistente")
y Saw et al. 2016 (revisión sistemática, 56 estudios: lo subjetivo es MÁS
sensible que lo objetivo para reflejar carga aguda/crónica) son de la
evidencia mejor fundada de todo el brief. Confirmado en código:
`athlete_rpe` (`lib/database.types.ts:2054`) tiene **cero** referencias fuera
de los tipos generados en todo el repo — ni un formulario que lo escriba, ni
una vista que lo muestre, ni un cálculo que lo use. Es, literalmente, una
columna sembrada para esto y nunca conectada.

**Esfuerzo: M.** La columna ya existe (sin migración nueva), pero falta todo
lo demás: (1) un punto de captura — candidato natural, junto a donde
`athlete_feedback` ya se edita (`assignment-detail-sheet.tsx` del lado
atleta, o el propio `/perfil`); (2) mostrarlo al coach junto al feedback de
texto; (3) el cálculo de divergencia sRPE-vs-ECO (sRPE alto + ECO bajo, o
viceversa, sostenido varias sesiones) como señal, no como score automático de
bloqueo (brief §5, tabla §8: "certeza moderada-alta").

**Dependencia:** ninguna (columna ya en BD).
**Jornada:** 2 (revisar un atleta a fondo).

---

### 7. Ritual de cierre de semana/bloque en una pantalla

**Qué es:** un único panel/checklist para "cerrar la semana" (S1: carga real
vs. planificada) y "cerrar el mesociclo" (M1: ¿se cumplió la progresión de
carga objetivo del bloque?) — hoy el coach cruza hasta 5 pestañas
(`Resumen`/`Foto`/`Calendario`/`Por validar`/`Cumplimiento`,
`periodization-detail-tabs.tsx:49-64`) para reconstruirlo a mano.

**Por qué:** S1 y M1 sigue siendo "Parcial" tras la corrección de §1.1 — los
datos individuales existen (Foto tiene TSB/ramp/ACWR, Cumplimiento tiene
real-vs-plan, "Por validar" tiene el conteo de generados pendientes,
umbrales tienen frescura) pero no hay ninguna vista que los junte como un
ritual de cierre. La pestaña "Resumen" hoy solo tiene 4 KPIs genéricos
(semana actual, días restantes, % completado, fase — `page.tsx:483-504`), no
un checklist de cierre.

**Esfuerzo: M.** Es composición, no cómputo nuevo — casi todas las señales
que necesita ya existen tras el candidato #1/#2 (ramp/ACWR/umbral). El
trabajo es de UI/agregación, no de nuevas fórmulas.

**Dependencia:** ninguna.
**Jornada:** 3, 4.

---

### 8. Panel de individualización unificado

**Qué es:** un único sitio donde el coach vea umbrales+frescura, TSB, ramp,
ACWR y el efecto del sesgo del limitador para UN atleta — hoy repartido entre
`/athletes/[id]` (umbrales, zona) y `/periodization/[id]` (TSB/ramp/ACWR por
plan).

**Por qué:** es el resto de Obj5 tras la corrección de §1.2 — el motor de
individualización está construido y probado (memoria: "corrección 98,
diversidad 60"), pero el coach sigue sin un lugar único para **auditar** por
qué decidió lo que decidió. Prioridad más baja que antes de esta review
porque, a diferencia de lo que decía `gaps-ui-objetivos.md`, la mayoría de
los datos individuales YA son visibles en algún sitio — esto es
"consolidar", no "construir desde cero".

**Esfuerzo: M.** Composición de piezas ya existentes entre dos rutas.

**Dependencia:** ninguna.
**Jornada:** 4 (y 2, tangencialmente).

---

### 9. Plantillas de semana/plan reutilizables entre atletas

**Qué es:** guardar un patrón de semana (o plan) con nombre y aplicarlo a
OTRO atleta/plan — hoy `duplicateMicrocycleAssignments`
(`app/(app)/periodization/actions.ts:885-888`) solo copia entre
`sourceMicrocycleId`/`targetMicrocycleId`, ambos verificados contra la MISMA
periodización (confirmado leyendo la función: hace lookup de
`mesocycles.periodization_id` para los dos IDs).

**Por qué:** gap #4 del mapa — Final Surge tiene "save and apply full
training plans" explícito, esta app no. A escala (varios atletas con
metodología/fase similar) esto ahorra tiempo real de forma repetida.

**Esfuerzo: M.** Generalizar la lógica ya existente de `duplicate-week.ts`
(mapeo por día de semana, ya puro y testeado) a un flujo de "guardar como
plantilla" + "aplicar plantilla a [atleta/plan] destino", con su propio
schema de asignaciones-plantilla (sin fechas absolutas, solo offsets).

**Dependencia:** BD (tabla nueva, ligera — no toca ninguna tabla existente).
**Jornada:** 7 (biblioteca y plantillas).

---

### 10. Feed agregado "qué pasó ayer" en el roster

**Qué es:** un listado cronológico de actividad reciente (completadas,
saltadas, con feedback nuevo) de TODOS los atletas en una sola vista del
dashboard — análogo al "activity feed" del Home view de TrainingPeaks.

**Por qué:** gap #8 del mapa (el de menor impacto esperado de los 8, por
ranking del propio mapa) — D1 hoy solo tiene señal **agregada semanal**
(`RiskRibbon`: TSB<-25, sin sync >7d, perdidas), confirmado sin ningún
listado día-a-día por debajo de eso.

**Esfuerzo: M.** Query de actividad reciente entre atletas + componente de
lista; no depende de ningún cálculo nuevo (los datos de `workout_assignments`
ya están).

**Dependencia:** ninguna.
**Jornada:** 1.

---

### 11. Bulk actions / gestión de escala del roster

**Qué es:** selección múltiple + acción en bloque sobre el roster (aplicar
plantilla a varios atletas, etc.) — confirmado ausente por grep:
`AthleteRosterTable` no tiene ningún patrón de checkbox/selección múltiple.

**Por qué:** gap #6 del mapa. El propio mapa ya avisa que esto "empieza a
doler" en el rango 20-50 atletas, no antes — impacto condicionado al tamaño
real de la cartera del coach que se use en la review.

**Esfuerzo: M.** Selección múltiple (estado de UI) + reuso de acciones ya
existentes por atleta, ejecutadas en bucle.

**Dependencia:** ninguna.
**Jornada:** 1.

---

### 12. Re-periodización asistida tras un imprevisto

**Qué es:** un flujo que, dado "el atleta estuvo N días parado", recalcule el
resto del plan siguiendo la doctrina Friel/TP ("no se recupera lo perdido";
reestructurar si el parón es >10-14 días; retroceder 1-2 semanas de
progresión tras enfermedad) — hoy inexistente.

**Por qué:** gap #3 del mapa (E5). Confirmado por grep dirigido en `lib/`
(términos lesión/injury/parón/re-periodizar): 0 resultados relevantes más
allá de `principles.ts`, cuyas 4 reglas (polarización, sobrecarga, descarga,
especificidad) no cubren interrupciones — el único camino hoy es edición
manual mesociclo a mesociclo o pedírselo en texto libre al copiloto sin tool
dedicado.

**Esfuerzo: L.** Es lógica nueva de "reconstruir desde HOY", aunque puede
apoyarse en maquinaria ya existente (`build-default-macro.ts`,
`compose-mesocycle.ts` ya calculan tapers/fases con doctrina citada) — el
recorte real es diseñar la regla de "cuánto retroceder" según días parado,
no la fontanería de generar mesociclos.

**Dependencia:** ninguna previsible para el cálculo; posible tabla ligera si
se quiere persistir el "evento de interrupción" en vez de solo recalcular
al vuelo (a decidir en diseño).
**Jornada:** 6 (dedicada a simular un imprevisto).

---

### 13. Recordatorios y reportes automáticos al atleta

**Qué es:** recordatorio diario/al día siguiente de la sesión + informe
semanal automático — hoy CERO automatización saliente.

**Por qué:** gap #2 del mapa (D7, S10). Confirmado: `vercel.json` no declara
`crons`; `package.json` no tiene `resend`/`nodemailer`/`sendgrid` ni
equivalente. El único "informe" hoy es `CsvExportButton`
(`components/export/export-buttons.tsx`), 100% manual, disparado por el
coach, nunca enviado automáticamente.

**Esfuerzo: L.** Comparte causa raíz con el hueco de comunicación (#5): cero
infraestructura de salida. Requiere: Vercel Cron (o equivalente) + un
servicio de email/push nuevo (p.ej. Resend) + diseño de opt-in/plantilla —
es la pieza con más partes moviéndose nuevas de todo el backlog.

**Dependencia:** servicio externo nuevo (proveedor de email/push) + config de
cron en despliegue.
**Jornada:** 1 (recibir recordatorio como parte del ritual diario), 3
(informe semanal).

---

## 3. Hallazgos menores verificados, no incluidos como candidatos rankeados

- **M4** (recomendación de nivel N1-N10 por atleta): existe la vista
  (`athlete-levels-editor.tsx`, corrección §1.3), falta la heurística de
  sugerencia — fuera de esta cola porque no hay evidencia específica que la
  fundamente todavía (candidato a una ronda de `investigador-cientifico`
  antes de construirse, no a implementación directa).
- **S7** (`CoachingSuggestionsPanel` no agregado entre atletas — confirmado
  por lectura de `app/(app)/periodization/[id]/page.tsx:590`, es por-plan):
  mismo patrón que el candidato #10 (agregación al roster) — si #10 se
  construye, vale la pena revisitar si las sugerencias de
  `lib/coaching/principles.ts` deberían tener un digest agregado también, pero
  no se incluye como candidato propio para no duplicar el mismo tipo de
  trabajo dos veces en el backlog.
- **E3/E4/E6/E7** (visibilidad de taper/transición/doble pico/mantenimiento):
  corrección §1.4 — la visibilidad básica (nombre de fase en la barra) ya
  existe; ni el mapa ni el brief los priorizan como gap de alto impacto.
  Verificar en jornada 5 (crear plan ATP nuevo) si de verdad la ajustabilidad
  es el único resto pendiente, antes de convertirlo en candidato de una
  próxima cola.

---

## 4. TOP 5 PARA LA PRÓXIMA COLA (propuesta — decide el orquestador/usuario)

1. **Edición inline de horas/semana del mesociclo (Obj1)** — el backend ya
   está listo (`updateMesocycle` ya acepta el campo); es la mejor relación
   impacto/esfuerzo de todo el backlog y cierra el hueco mayor nombrado de
   Obj1.
2. **Señales de riesgo real al roster + honestidad ACWR/TSB** — reusa
   cálculos puros ya probados; convierte el hallazgo más importante de esta
   review (§1.1: la señal ya existe pero está mal ubicada) en la mejora que
   de verdad importa para la jornada 1 ("1 vista, sin clics").
3. **Guardarraíl de pico de sesión individual (NUEVO)** — es la
   recomendación con mejor evidencia de todo `monitorizacion-carga-dia-a-
   dia.md` (Frandsen 2025, certeza alta) y hoy está completamente ausente;
   es exactamente el tipo de "copiloto que ayuda en el día a día" que define
   el norte de producto.
4. **"Reintentar solo fallidas"** — coste mínimo, cierra un follow-up ya
   comprometido de la cola F0-F4 recién aterrizada, evita que un fallo
   parcial obligue a reconstruir la selección a mano.
5. **Comunicación bidireccional coach↔atleta** — el gap #1 del mapa por
   impacto esperado y el más citado en todo el guion (jornadas 2 y 8); esfuerzo
   L, pero el riesgo es menor de lo que parece: la superficie del atleta
   (`/perfil`) ya existe en este mismo repo, así que es "añadir un hilo",
   no "construir una segunda app".

Candidatos fuertes que quedaron fuera del TOP 5 por esfuerzo (L) o por ser
mejoras de "activación" más que de gap crítico: sRPE (#6, buena evidencia
pero requiere diseñar el punto de captura desde cero), re-periodización tras
imprevisto (#12, alto valor pero el diseño de "cuánto retroceder" no es
trivial) y recordatorios automáticos (#13, comparte causa raíz con #5 pero
necesita un proveedor externo nuevo).
