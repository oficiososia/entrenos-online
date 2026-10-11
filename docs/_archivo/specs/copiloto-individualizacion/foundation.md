# Copiloto de individualización de la periodización: brief fundacional

> Estado: **brief fundacional para la fase de diseño**. Fecha: 2026-06-30.
> Consolida tres frentes: evidencia científica con citas, benchmarking de producto/UX de las
> plataformas líderes y herramientas premium de edición/voz, y auditoría del sistema actual.
> Sirve de ancla para `sdd-explore` / `sdd-propose`. No duplica specs vivos; los referencia:
> `docs/_archivo/specs/copiloto-foto/spec.md`, `docs/specs/alta-conversacional-periodizacion/spec.md`,
> `docs/metodologias/z1-base-clasificacion.md`, `docs/ARQUITECTURA-copiloto.md`.

---

## 1. Resumen ejecutivo (la tesis del producto)

Hoy el motor produce planes **casi idénticos** para atletas y metodologías distintos. La auditoría
lo confirma con números: la distancia coseno entre perfiles cualitativamente diferentes es **0,013**
porque el vector que alimenta el motor se colapsa a **dos números** (`level_n` + `weekly_hours_target`),
y la metodología solo cambia ratios de fase que un guardarraíl de alineación de descarga termina
absorbiendo. El producto que queremos construir invierte exactamente eso.

**La tesis tiene dos mitades inseparables:**

1. **Motor de énfasis individualizado.** La periodización no se individualiza eligiendo "qué zonas"
   por distancia. **Todas las zonas (Z1–Z8) se entrenan para todas las distancias.** Lo que se
   individualiza es el **ÉNFASIS** (el peso relativo de cada zona, de cada disciplina y de la rampa
   de carga) en función del atleta y del evento. Un sprint y un Ironman no se diferencian en qué
   zonas usan, sino en cuánto pesa cada una; y dos atletas con el mismo evento pueden necesitar
   repartos distintos. El motor debe convertir señales fisiológicas y de contexto reales en pesos,
   no en categorías.

2. **Copiloto editor sin fricción.** El entrenador es el dueño del plan. Debe poder **editar cada
   cosa desde la tabla**, por **voz o texto**, con dos modos que conviven: **propuesta→aceptación**
   (el copiloto sugiere, el coach acepta/descarta) para cambios de criterio, y **edición directa
   optimista** (clic en celda, "10h Z2", Enter) para retoques. Todo en una **interfaz
   hiperprofesional** estilo Linear/Superhuman: command palette, inline everywhere, cero modales
   bloqueantes, una sola superficie voz+texto.

El diferenciador frente a TrainingPeaks, TrainerRoad e Intervals.icu no es "tener IA": es que la IA
**explique por qué este atleta lleva este énfasis** (rationale citado y reversible) y que el coach
**mantenga el control fino** sin pelear con la herramienta. Ninguna plataforma líder ofrece hoy las
dos cosas a la vez (ver §4).

---

## 2. Señales de individualización priorizadas

Qué inputs mueven **de verdad** el plan, con su evidencia, grado de confianza y la palanca concreta
del motor que deberían accionar. Ordenado por impacto.

> **Recordatorio rector (vale para toda la tabla):** las zonas NO son categóricas por distancia.
> Z1–Z8 sirven para todas las distancias. Cada señal de abajo mueve el **énfasis/peso** por atleta
> y evento, NO el catálogo de zonas disponibles.

### P0: Anclar zonas a umbrales fisiológicos individuales (no a %FTP/%FCmax fijos)
- **Qué decide:** dónde caen las fronteras de zona de ESTE atleta y, por tanto, todo el reparto.
- **Evidencia:** FTP, CP y MLSS no son intercambiables (CP ≈ FTP+7W pero LoA −19 a +33W; Karsten
  2021, doi:10.3389/fphys.2020.613151). Prescribir por umbrales (VT/LT) en vez de %fijos **reduce
  la varianza interindividual de respuesta y aumenta los respondedores** (revisión Bonafiglia et al.).
- **Confianza: ALTA.**
- **Palanca:** el app ya ancla VT1=techo de Z2 y VT2=techo de Z4 (`zone_definitions`,
  `z1-base-clasificacion.md`). El gap no es doctrinal sino de **captura y frescura** de los umbrales
  por disciplina (ver §3).

### P0: Énfasis de intensidad individualizado (el reparto Z1–Z8, no el 80/20 universal)
- **Qué decide:** el peso relativo de cada zona en la semana, por fase y por atleta.
- **Evidencia:** el polarizado supera a otros repartos en VO2peak pero con efecto **pequeño y
  condicional** (SMD 0,24; IC 0,01–0,48; solo <12 semanas y en muy entrenados; **sin diferencia en
  time-trial**, SMD −0,01; Silva Oliveira 2024, doi:10.1007/s40279-024-02034-z). Pirámide ≈
  polarizado en outcomes reales; **la secuencia (pirámide en base → polarizar cerca de competición)
  importa más que la etiqueta** (Filipas 2022, doi:10.1111/sms.14101). El fenómeno
  respondedor/no-respondedor existe pero los % de cluster provienen de un **modelo ML, no de un RCT**
  (úsese como hipótesis).
- **Confianza: ALTA** para "anclar a umbrales reduce variabilidad"; **MODERADA** para "polarizado >
  pirámide" (no se sostiene en time-trial ni a largo plazo).
- **Palanca:** mover el énfasis sobre `methodology_zone_templates` por **nivel, fase/secuencia y
  recuperabilidad** del atleta. CUIDADO con la doble acepción de "Z2": en el app Z2 = aeróbico fácil;
  en la literatura de 3 zonas Z2 = umbral. El copiloto opera SIEMPRE en el modelo del app
  (`copiloto-foto/spec.md` §10).

### P1: Limitador de rendimiento por disciplina (en triatlón)
- **Qué decide:** hacia qué disciplina sesgar el volumen y la frecuencia.
- **Evidencia:** priorizar la disciplina débil es **consenso experto, no RCT** (no hay estudio del %
  óptimo de reparto; Vleck 2016). El limitante es **deporte-específico**: en ciclismo el VO2max
  explica 65–73% de la potencia a umbral; en carrera pesa más la economía (~20–22%) y la utilización
  fraccional poco (4–6%) (Joyner & Coyle 2008, doi:10.1113/jphysiol.2007.143834). **No se transfiere
  el limitante de una disciplina a otra.**
- **Confianza: ALTA** para "el limitante difiere por disciplina"; **BAJA** para el % concreto de
  reparto (heurística).
- **Palanca:** campo `performance_limiter` por disciplina (swimming/cycling/run-limited) que sesgue
  `seed-plan-volume-core.ts`, hoy ciego a esto (ver §3, gap crítico).

### P1: Tolerancia a la carga / ramp rate individual
- **Qué decide:** cuán agresiva puede ser la rampa de CTL para ESTE atleta.
- **Evidencia:** la "regla del 10%" **no tiene soporte** (Buist 2008: 10%/sem vs ~50%/sem, lesión casi
  igual). El riesgo salta sobre **>30% semanal**, no en 10–30% (Nielsen 2014). El ACWR **no debe
  usarse como predictor mecanicista** (artefacto matemático; Impellizzeri 2020,
  doi:10.1123/ijspp.2019-0864), solo como descriptor de tendencia. Descarga **flexible cada 4–8
  semanas según respuesta**, no 3:1 por calendario (Bell 2022).
- **Confianza: MODERADA** (mayoría de evidencia en corredores; poca transferencia validada a
  ciclismo/natación).
- **Palanca:** sustituir el fallback hardcodeado `ctl_objetivo = ctl_actual × 1.15` y el
  `LOADING_PATTERN_BY_META` fijo por una rampa derivada de `current_ctl`, `target_ctl`,
  `recovery_cycle_weeks` y carga crónica tolerada (ver §3).

### P2: Durabilidad / resistencia a la fatiga (decoupling), clave en larga distancia
- **Qué decide:** justifica sesiones largas y bloques en fatiga; en larga distancia desplaza el peso
  hacia volumen y trabajo prolongado.
- **Evidencia:** concepto sólido y predictivo (Maunder 2021, doi:10.1007/s40279-021-01459-0; añadir
  decoupling bajó el error de predicción de ~6,45% a ~5,16%, Hunter 2025). Mejora con volumen Y con
  alta intensidad.
- **Confianza: MODERADA** (emergente, **sin protocolo de test estandarizado**).
- **Palanca:** a futuro, una señal de durabilidad (de tests o de histórico de decoupling) que en
  Ironman/70.3 incremente el peso de Z2 largo y de bloques fatigados. No hay dónde guardarla hoy.

### P2: Ajuste dinámico por recuperación (HRV, sueño, edad)
- **Qué decide:** *cuándo* meter el día duro, no el contenido del plan.
- **Evidencia:** guiar por HRV mejora algo más que plan fijo (ES 0,40 vs 0,22) pero con I²=94%
  (Granero-Gallegos 2020). La privación de sueño degrada rendimiento y recuperación (Fullagar 2015).
  Los máster se **recuperan más lento** tras trabajo excéntrico (evidencia narrativa, escasa).
- **Confianza: BAJA-MODERADA** (señal real, heterogeneidad alta).
- **Palanca:** modula la **colocación** de la carga intra-semana (reducir monotonía, Foster 1998), no
  el reparto de zonas del plan base. Candidato a v2+ (requiere datos de recuperación que hoy no entran).

### P2: Concurrencia fuerza + resistencia (si `includes_gym`)
- **Qué decide:** cómo colocar el gimnasio sin interferir, y a quién beneficia.
- **Evidencia:** la interferencia atenúa la fuerza de tren inferior en hombres (SMD −0,43) pero **no
  en mujeres (+0,08)** y **no en atletas de fuerza ya entrenados**; el VO2max **no se interfiere** en
  entrenados (Huiberts 2023, doi:10.1007/s40279-023-01943-9). La carrera interfiere más que el
  ciclismo; la natación, menos (mecanístico).
- **Confianza: MODERADA-ALTA** para la interferencia modulada por sexo/estatus.
- **Palanca:** `includes_gym` ya existe pero el motor no lo consume (es Fase 4 aparte). El sexo del
  atleta debería entrar como modulador.

### P3: Sexo y ciclo menstrual
- **Evidencia:** efecto del ciclo sobre el rendimiento **trivial** (ES ≈ −0,06; McNulty 2020,
  doi:10.1007/s40279-020-01319-3), con posible leve caída en fase folicular temprana; 68% de estudios
  de calidad baja. **Individualizar por síntomas reportados, no programar zonas fijas por fase.**
- **Confianza: BAJA.**
- **Palanca:** modulador secundario (sobre todo vía concurrencia, P2), no eje primario del plan.

### Menor: proxies de tipo de fibra
- Sin RCT que individualice la prescripción por fibra. **Confianza MUY BAJA.** No construir sobre esto.

### Síntesis de prioridad para el motor
1. Umbrales individuales por disciplina (frescos, con fecha de test).
2. Énfasis de intensidad por nivel + secuencia de fase + recuperabilidad.
3. Limitador por disciplina (sesga volumen al cuello de botella).
4. Ramp rate individual (CTL actual → objetivo, tolerancia tolerada, no `× 1.15`).
5. Durabilidad (larga distancia), cuando haya dónde medirla/guardarla.
6. Recuperación dinámica + concurrencia/sexo: moduladores, v2+.

---

## 3. Estado actual y GAPS

### Qué individualiza HOY el sistema
- **Captura real (UI funcional):** `AthleteForm` recoge modalidad, `includes_gym`, días disponibles,
  horas (target/min/max), `current_fitness_level` (weak/strong), `recovery_cycle_weeks`,
  `constraints_notes` y niveles iniciales por disciplina. `AthletePhysiologyCard` captura
  `ftp_watts`, `threshold_hr`, `max_hr`, `threshold_pace_s_per_km`, `css_swim_s_per_100m`.
- **Existe en BD pero infrautilizado:** `athlete_thresholds` (por disciplina),
  `athlete_zone_overrides`, `athlete_levels`, `athlete_performance_history` (serie CTL/ATL/TSB),
  `athlete_goal_events`. `coach_notes` tiene columna pero **ningún formulario** lo muestra.

### Por qué "sale todo igual": fuentes de homogeneización concretas (de la auditoría)
1. **`LOADING_PATTERN_BY_META` hardcodeado por meta-fase, no por metodología.** Base siempre 4+1,
   build 3+1, peak 2+1, para todas. Ninguna metodología tiene su patrón de carga propio.
2. **Zonas solo en el prompt del LLM, no en el cálculo ni en la puntuación.**
   `methodology_zone_templates` se pasa al LLM pero no controla ningún cálculo determinista, y
   `plan-quality-score.ts` **no mide distribución de zonas** (mide ramp_rate, taper, cobertura). Dos
   metodologías con distribuciones opuestas obtienen el mismo score.
3. **El volumen ignora la metodología.** `seed-plan-volume-core.ts` resuelve horas/sesiones desde
   `weekly_hours_target` + tablas fijas (`discipline-volume.ts`). Mismo target = mismo volumen, sea
   polarizado o umbral.
4. **El perfil del atleta se colapsa a dos números** (`level_n` weakest-link + `weekly_hours_target`).
   De ahí la distancia coseno **0,013** entre perfiles distintos.
5. **`ctl_objetivo` defaultea a `ctl_actual × 1.15`** para todos cuando no se da explícito. El 15%
   hardcodeado aplana la varianza.
6. **`TAPER_INTENSITY` constante** sin override por metodología; `taper_strategy` es texto informativo
   que no modifica multiplicadores.
7. **Estructura de fases casi uniforme:** la diferencia entre polarizado y Friel en base es 1–3
   semanas, y `applyDeloadCycleAlignment` (múltiplos de ciclo) puede absorberla.

### Qué falta: DATOS (campos de individualización ausentes)
| Gap | Impacto en el motor |
|---|---|
| **Limitador de rendimiento por disciplina** | Sin él, las disciplinas se tratan igual; no se puede sesgar al cuello de botella (señal P1). |
| **Experiencia / años de entreno** (no solo weak/strong) | Un veterano con lesión larga no encaja en weak/strong. |
| **Historial de lesiones estructurado** (no free-text) | `constraints_notes` no es procesable por el motor para evitar disciplinas/intensidades. |
| **Disponibilidad horaria por día** (duración, no solo sí/no) | Obliga a distribuir el volumen uniformemente. |
| **Peso corporal / w·kg⁻¹** | El motor no puede comparar niveles ni calcular w/kg. |
| **`target_ctl`** | Solo hay `current_ctl`; sin objetivo no hay rampa guiada (alimenta el `× 1.15`). |
| **Tests con fecha y resultado** (`microcycle_tests` existe sin UI) | Sin frescura de umbral no hay trazabilidad de progresión. |
| **Umbral de natación explícito en `athlete_thresholds`** | `threshold_pace_seconds` mezcla ciclismo decimal y pace; ambiguo. |
| Señal de **durabilidad** (P2) | No hay dónde guardarla. |

### Qué falta: PALANCAS (el motor debe consumir lo que ya hay y lo nuevo)
- Las señales P0–P2 deben entrar como **pesos** en volumen, énfasis de zona, rampa y taper. Hoy ninguna
  metodología modula `LOADING_PATTERN`, `TAPER_INTENSITY` ni el volumen.
- La distribución de zonas debe **entrar en el score** (`plan-quality-score.ts`) para que el plan
  diverja de verdad y se pueda evaluar.

### Qué falta: EDICIÓN y VOZ (de la auditoría de copiloto/tabla/voz)
- **Voice drawer ciego a las tools de foto.** `PeriodizationVoiceDrawer` solo parsea
  `propose_assignment` y `propose_microcycle_plan`. `shape_foto_distribution`, `adjust_plan_volume` y
  `adjust_microcycle_load` **no generan cards** por voz (solo funcionan en el chat de texto). Falta
  añadir esos tres parsers + sus cards al reducer `applyStreamEvent`.
- **Sin entrada de texto en el voice drawer** y **sin micro en `PlanningCopilotPanel`.** Son dos
  superficies inconexas en vez de una sola entrada voz+texto.
- **El panel no sigue el microciclo visible al hacer scroll** (`initialMicrocycleId` fijo): "ajusta
  esta semana" puede apuntar a la semana equivocada.
- **Edición inline de zona sin confirmación de impacto:** `upsertZoneDistribution` persiste sin
  mostrar delta de ECO ni aviso de rango (el copiloto sí lo muestra; la tabla no).
- **Cards de asignación sin zonas del atleta:** `chat-message.tsx` no pasa `athleteZones` a
  `ProposalCard` (el voice drawer sí), así que las cards del chat carecen del ritmo real del atleta.

---

## 4. Oportunidades de diseño

### 4.1 Motor de énfasis individualizado
La pieza central. Convierte señales reales (§2) en **pesos**, no en categorías.

- **De dos números a un vector rico.** Sustituir `(level_n, weekly_hours)` por un perfil que incluya
  umbrales por disciplina, limitador, ramp rate tolerado, `target_ctl`, experiencia y (en larga)
  durabilidad. El test de no-regresión es directo: la distancia coseno entre dos atletas distintos
  debe dejar de ser 0,013.
- **Énfasis = pesos sobre `methodology_zone_templates`, anclados a umbrales.** El motor no elige qué
  zonas; reparte el peso por nivel, secuencia de fase (pirámide en base → polarizar cerca de
  competición; Filipas 2022) y recuperabilidad. Respeta el tope de HIT/semana de la metodología.
- **Sesgo de volumen por limitador** en `seed-plan-volume-core.ts`: la disciplina débil recibe más
  frecuencia/volumen. Heurística marcada como tal (no hay % con RCT).
- **Rampa individual** que reemplace `ctl_actual × 1.15` y el `LOADING_PATTERN` fijo, derivada de CTL
  actual→objetivo y tolerancia; usar ACWR/monotonía solo como **descriptores de tendencia**, nunca como
  umbral mecanicista (Impellizzeri 2020). Descarga flexible 4–8 semanas, no 3:1 rígido.
- **Zonas en el score.** `plan-quality-score.ts` debe medir distribución de zonas para que el plan
  diverja de verdad y el bucle juez-entrenador lo evalúe.
- **Rationale citado por atleta.** Cada decisión de énfasis lleva un porqué (1 frase) citando la
  metodología/umbral, reutilizando el sistema de citas RAG ya existente (`lib/knowledge/citation.ts`).
  Esto es el diferenciador que ninguna plataforma ofrece (ver 4.3).

### 4.2 Copiloto editor: propuesta→aceptación + edición directa
Dos modos que conviven, ya presentes en el código pero desconectados entre superficies.

- **Propuesta→aceptación para cambios de criterio** (alto riesgo): "periodización inversa", "más
  polarizado", "prioriza umbral en build". El copiloto interpreta, muestra preview + delta de impacto
  (ECO, % por zona, fases afectadas) y el coach acepta/descarta. Ya existe el patrón
  (`shape_foto_distribution`, `FotoProposalCard`); falta llevarlo a la voz.
- **Edición directa optimista para retoques** (bajo riesgo): clic en celda → editable → Enter →
  `useOptimistic`, rollback silencioso si el server falla. Sin modales. Patrón Linear/Superhuman.
- **Granularidad de autonomía (Notion AI):** no todo/nada. "Mantengo 4 buenas líneas, reviso la 5ª".
  El copiloto puede aplicar lo de bajo riesgo y dejar a revisión lo de criterio.
- **Cierre de gaps de voz (de §3):** una sola entrada **voz+texto** unificada (micro en el panel +
  campo de texto en el drawer); el reducer de voz reconoce las tres tools de foto; el panel sigue el
  microciclo visible al hacer scroll; la edición inline de zona muestra el delta de impacto antes de
  persistir, igual que ya hace el copiloto.

### 4.3 UI hiperprofesional: patrones concretos de las plataformas líderes
**Copiar de las plataformas de entreno (benchmarking):**
- **Drag-drop de fases con recálculo** (TrainingPeaks ATP), pero **reversible**: el gran defecto de
  TP es que el recálculo del ATP es destructivo y no se puede deshacer. Nuestro copiloto debe ofrecer
  reject/override sobre cada auto-ajuste.
- **Bibliotecas reutilizables + batch multi-atleta** (Final Surge, Intervals.icu): aplicar un plan
  base a un grupo y luego individualizar. Encaja con familias N10→N1 ya existentes.
- **Targets flexibles** (potencia/FC/pace conmutables), ya alineado con `athlete_thresholds`.
- **Vista de varianza entre atletas** (gap de todas las plataformas): comparar lado a lado por qué dos
  atletas llevan énfasis distinto. Sale gratis si el motor produce pesos por atleta.
- **Lo que NINGUNA hace y es nuestro foso:** TrainerRoad automatiza pero **sin override del coach**;
  TP/Final Surge dan control pero **sin rationale ni soporte de decisión** ("¿por qué Z2 y no Z3 en
  esta fase para este atleta?"). Nosotros damos **las dos cosas**: automatización con rationale citado
  + control fino reversible.

**Copiar de las herramientas premium de edición/voz:**
- **Command palette (Cmd+K, Linear/Raycast)** como hub: "Rellenar foto", "Calcular volumen",
  "Proponer bloque" sin abandonar la tabla. Reutiliza el `command-palette.tsx` ya presente.
- **Push-to-talk con hotkey fijo** (Superhuman): cero latencia, revisión antes de confirmar.
- **Indicadores discretos de confianza:** micro activo, onda de procesado, tick de guardado local,
  sync silencioso en background. Sin modales bloqueantes.
- **Grid + voz híbrido:** Tab navega celdas, voz parsea "2 horas Z2" → autocomplete, Enter confirma,
  historial local (Cmd+Z) respeta los cambios.

### 4.4 Encaje con lo ya construido (no reinventar)
Reutiliza tal cual: `PlanningCopilotPanel`, agente de planificación + `/api/chat`, `useVoiceRecorder`,
`fillFotoGridCore(mode:"overwrite")`, `fetchMicrocycleZoneTargets`, sistema de citas RAG, familias
N10→N1, `command-palette.tsx`. Lo nuevo es el **vector de perfil rico**, las **palancas de énfasis en
el motor determinista**, las **zonas en el score**, y la **unificación voz+texto+inline** con delta de
impacto.

---

## 5. Decisiones y preguntas abiertas para la fase de diseño

**Decisiones a tomar con el entrenador:**
1. **Set mínimo de campos nuevos del atleta** para arrancar: prioridad a `performance_limiter` por
   disciplina, `target_ctl`, peso, experiencia y test con fecha. ¿Cuáles entran en v1 y cuáles
   esperan? (La alta conversacional ya captura preferencias como texto; ver
   `alta-conversacional-periodizacion/spec.md`.)
2. **Cómo se captura el limitador:** ¿declarado por el coach, inferido de
   `athlete_performance_history`/niveles, o ambos con confirmación?
3. **"Periodización inversa": reponderar zonas (Opción A) vs reordenar fases (Opción B).** El
   `copiloto-foto/spec.md` recomienda A (reversible). Confirmar como doctrina del motor.
4. **¿La distribución de zonas entra en `plan-quality-score.ts` ya en v1?** Es la palanca que rompe la
   homogeneización, pero cambia el baseline del eval (re-correr la batería).
5. **Una sola superficie voz+texto vs dos** (`PlanningCopilotPanel` + voice drawer): la auditoría pide
   unificar. ¿Se fusionan o el panel gana micro y el drawer gana texto?
6. **Alcance del rampa individual en v1:** ¿solo sustituir el `× 1.15` por `target_ctl`, o ya derivar
   tolerancia del histórico de carga?

**Preguntas abiertas (de la evidencia):**
- **Durabilidad sin test estandarizado:** ¿derivar decoupling del histórico o esperar un protocolo de
  test propio? No hay estándar publicado.
- **% de reparto por limitador:** no hay RCT; será heurística del entrenador marcada como tal.
- **Transferencia entre disciplinas en triatleta:** no estudiada; no transferir cifras de
  ciclismo/carrera a natación sin matiz (la natación es menos polarizada en el extremo fácil;
  `z1-base-clasificacion.md`).
- **Magnitud real del fenómeno respondedor/no-respondedor:** los % de cluster son de un modelo ML, no
  de un RCT; tratarlos como hipótesis configurable, no como reglas.

**Riesgos a vigilar:**
- Sobre-individualizar con señales de confianza BAJA (HRV, fibra, ciclo) y vender precisión falsa.
  Mantenerlas como moduladores secundarios explícitamente etiquetados.
- Romper el eval existente al meter zonas en el score: planificar re-baseline de la batería de calidad.
- Race condition de `variation_index` y otros pendientes ya conocidos (`ARQUITECTURA-copiloto.md` §11)
  que la edición de alta frecuencia por voz puede agravar.

---

## Anexo: Citas clave (verificadas por los tres frentes de investigación)

- Karsten et al. (2021). FTP vs CP no intercambiables. doi:10.3389/fphys.2020.613151
- Silva Oliveira, Boppre & Fonseca (2024). Meta-análisis TID, ventaja polarizada pequeña y condicional. doi:10.1007/s40279-024-02034-z
- Stöggl & Sperlich (2014). Polarizado +11,7% VO2peak. doi:10.3389/fphys.2014.00033
- Filipas et al. (2022). Secuencia PYR→POL > etiqueta. doi:10.1111/sms.14101
- Joyner & Coyle (2008). Limitante deporte-específico. doi:10.1113/jphysiol.2007.143834
- Maunder, Seiler et al. (2021). Durabilidad / decoupling. doi:10.1007/s40279-021-01459-0
- Buist et al. (2008). La regla del 10% sin soporte. doi:10.1177/0363546507307505
- Nielsen et al. (2014). Riesgo salta sobre >30% semanal. doi:10.2519/jospt.2014.5164
- Impellizzeri et al. (2020). ACWR no es predictor mecanicista. doi:10.1123/ijspp.2019-0864
- Bell et al. (2022). Descarga flexible 4–8 semanas. doi:10.3389/fspor.2022.1073223
- Huiberts, Wüst, van der Zwaard (2023). Interferencia concurrente modulada por sexo/estatus. doi:10.1007/s40279-023-01943-9
- McNulty et al. (2020). Efecto del ciclo menstrual trivial. doi:10.1007/s40279-020-01319-3
- Fullagar et al. (2015). Sueño y rendimiento/recuperación. doi:10.1007/s40279-014-0260-0
- Foster (1998). Monotonía y strain. doi:10.1097/00005768-199807000-00023

**Benchmarking de producto/UX (fuentes):** TrainingPeaks ATP + Workout Builder, TrainerRoad AI plan
adaptation, Intervals.icu plan editor, Final Surge drag-drop, Training Tilt comparison, Linear/Raycast
command palette, Superhuman Write-with-AI, Notion AI granular autonomy, React `useOptimistic`.
