# Parametros y variables del motor de individualizacion

> Estado: **revision pre-implementacion**. Leer junto a `diseno.md` y `foundation.md`.
> Fecha: 2026-06-30.
> Proposito: (a) revisar los parametros del motor antes de implementar, (b) catalogar las variables del coach al estilo TrainingPeaks, (c) priorizar datos del deportista que faltan.

---

## DECISIONES TOMADAS (coach, 2026-06-30) -- LOCKED

Estas deciden la implementacion y reemplazan las secciones correspondientes de `diseno.md`.

- **D-A Sesgo del limitador:** PROPORCIONAL a la brecha. `bonus = k * gap_normalizado`, `k = 0.10` default; el dial `limiter_emphasis` escala `k` entre 0 y 0.20; sin datos de nivel, bonus = 0. Fuera la constante `LIMITER_BONUS` fija. (Sustituye diseno.md 2.3.)
- **D-B Cap de rampa:** HIBRIDO diferenciado por disciplina DENTRO del plan (plantilla mixta de atletas). Default `min(0.30 * CTL_actual, 8)`; sub-cap `5` para la carga de impacto de CARRERA. (Sustituye diseno.md 2.4.)
- **D-C Taper:** mantener intensidad 0.95-1.0 en todas las metodologias (nunca < 0.90); reducir solo volumen 41-60%. (Corrige `TAPER_BY_METHODOLOGY`.)
- **D-F Genero + ciclo menstrual:** capturar en V1 (`gender` enum + `menstrual_cycle_tracking` bool). El ajuste fino de zonas va en V2, pero el dato y el aviso en rationale entran en V1.
- **D-E Periodizacion inversa:** toggle en el panel, OFF por defecto (estandar para la mayoria; tooltip con indicaciones).
- **D-G Frescura de umbrales:** aviso a los 45 dias, junto al valor en el panel.
- **Variables que entran** (de la seccion 2): `target_ctl`, prioridad de evento A/B/C, TSB objetivo en A (default +20), constantes PMC CTL/ATL 42/7, magnitud de deload 40-60%. Reparto dial-vs-constante segun D-D.

Pendiente de implementacion (Fase 1+): migracion de campos, formularios, formula proporcional, cap hibrido, taper, y el resto del plan por fases de diseno.md 5.

---

## DECISION PREVIA: el sesgo del limitador (LIMITER_BONUS)

Esta decision bloquea Fase 2. El coach tiene razon en que el 8pp fijo no convence.

**Problema concreto:** `LIMITER_BONUS = 0.08` es un numero inventado. Joyner & Coyle 2008 solo establece que VO2max, economia y umbral son determinantes deporte-especificos; no cuantifica cuanto reasignar entre disciplinas. Ningun RCT de triatletas valida ese porcentaje. Ademas, un 8pp fijo es identico para un atleta con brecha de 2 niveles entre disciplinas y otro con brecha de 0.1 niveles: absurdo.

**Tres alternativas:**

| Opcion | Descripcion | Pros | Contras |
|---|---|---|---|
| A (recomendada) | `bonus = k * gap_normalizado`, donde `gap` = z-score de brecha entre `athlete_levels` por disciplina; `k` calibrable (default 0.10) | Proporcional a la brecha real; se anula solo cuando el atleta esta equilibrado; el dial sigue funcionando como multiplicador | Requiere que `athlete_levels` este bien poblado; si los niveles son estimados la brecha es ruidosa |
| B | Mantener 8pp pero con banda: `bonus in [0.04, 0.12]` segun dial, descartando el default fijo | Cambio minimo; facil de implementar | Sigue siendo arbitrario; no se adapta al perfil real |
| C | Eliminar el bonus y dejarlo enteramente al dial del coach (default 0) | Mas honesto sobre la incertidumbre | Pierde el comportamiento automatico que es el diferenciador del motor |

**Recomendacion: Opcion A.** Implementar `bonus = k * gap_normalizado` con `k = 0.10` como default. El dial `limiter_emphasis` escala `k` entre 0 y 0.20. Si `athlete_levels` no esta disponible para una disciplina, `bonus = 0` y el rationale lo indica. Esta opcion es proporcional, reversible y honesta sobre su base heuristica.

**Cambio en diseno.md:** sustituir seccion 2.3 por la formula proporcional. La constante `LIMITER_BONUS` desaparece; entra `k_limiter` con default 0.10.

---

## 1. Revision de parametros del motor

| # | Parametro | Valor actual (diseno.md) | Veredicto | Propuesto | Fuente | Confianza |
|---|---|---|---|---|---|---|
| 1 | Sesgo del limitador | `LIMITER_BONUS = 0.08` fijo; dial escala a 0.16 | **REEMPLAZAR** | `bonus = k * gap_normalizado`, `k = 0.10` default; dial escala `k` entre 0 y 0.20; si sin datos de nivel bonus = 0 | Joyner & Coyle 2008 avala deporte-especificidad, no el numero. No existe RCT de porcentaje optimo inter-disciplina en triatlon | Baja (no hay RCT; numero original arbitrario) |
| 2 | Cap de rampa semanal | `safe_weekly_increase = current_ctl * 0.30` | **REEMPLAZAR** (error de transferencia) | `cap = min(raw, cap_abs)` donde `cap_abs = 5-8 CTL/sem` (ciclismo) o `3-5` (carrera/multi). Hibrido: `min(0.30 * current_ctl, 8)` para multideporte | Nielsen 2014 es cap de distancia de carrera +30% en 2 semanas, no de CTL. A CTL = 30 el 30% permite +9/sem (crash); a CTL = 90 permite +27/sem (absurdo). Cap absoluto 5-8 es guia de practitioner Coggan/Allen, no peer-reviewed | Media (Nielsen Alta para correr; cap absoluto CTL = heuristica practitioner) |
| 3 | Descarga flexible | cada 4-8 sem segun `recovery_cycle_weeks` | **MANTENER** | Sin cambio. Anadir magnitud: reduccion de volumen 40-60% durante la semana de descarga (actualmente sin especificar) | Bell 2022 (deload aprox. 1 sem para revertir fatiga acumulada). Atencion: Bell es fuerza, no resistencia pura; citar como transferencia parcial | Media |
| 4 | Taper: reduccion de intensidad | `threshold: intensity_pct = 0.85`, `pyramidal: intensity_pct = 0.85` | **REVISAR** | Subir `intensity_pct` a 0.95-1.0 para todas las metodologias. Reducir volumen 41-60% (actual 0.50-0.60 esta en la banda correcta) pero mantener intensidad y frecuencia sin alterar | Bosquet 2007 (meta-analisis n=27 estudios): reducir volumen 41-60%, mantener intensidad. Edwards/PLOS 2023 confirma. Stoggl & Sperlich 2014 ya apoya mantener intensidad en polarizado. Bajar intensidad al 85% contradice el consenso | Alta (Bosquet/Mujika son consenso fuerte en taper de resistencia) |
| 5 | `phase_sequence_factor` magnitudes | base polarizado: +15% Z1-Z2, -10% Z4-Z5; build: -5%, +15% | **MANTENER** direccion, **revisar etiqueta** | Mismos numeros pero etiquetar explicitamente como heuristica en rationale: "direccion validada por Filipas 2022, magnitudes estimadas". No citar Filipas como fuente de los porcentajes especificos porque el estudio no los cuantifica | Filipas 2022 valida la secuencia PYR->POL; no cuantifica shifts de porcentaje por zona. Estudio n=60 hombres corredores: transferencia a natacion/bici es incierta | Media (direccion Alta; numeros sin respaldo directo) |
| 6 | Contrato de diales | `weight * (1 + dial * 0.20)`, cap 0.40 | **MANTENER** | Sin cambio. Documentar en rationale que es eleccion de ingenieria, no derivada de literatura | Limite arbitrario razonable: mas o menos 20% por dial con techo mas o menos 40% evita planes degenerados. No requiere cita | No aplica (no es claim fisiologico) |
| 7 | Presencia minima por zona | floor 2% | **MANTENER** | Sin cambio | Salvaguarda anti-plan-sin-Z1. Invariante de robustez del motor | No aplica |
| 8 | Divergencia coseno objetivo | >= 0.15 (v1) / >= 0.30 (v2) | **MANTENER** | Sin cambio | Metrica interna de no-homogeneizacion. Baseline real 0.013; umbrales son razonables como gate de CI | No aplica |

### Parametros que faltan y la evidencia respalda

| Hueco | Por que anadirlo | Valor propuesto | Confianza |
|---|---|---|---|
| TSB objetivo en dia de carrera A | El motor tiene `target_ctl` pero no fija el TSB/forma el dia A, que es el output real de un buen taper. Sin una diana de TSB el taper puede terminar en cualquier punto | TSB +15 a +25 el dia de la prueba A (guia Coggan/Couzens). Carrera B: 0 a +10. Carrera C: -10 a 0 (train-through) | Media (practitioner; no peer-reviewed) |
| Constantes CTL/ATL | El motor habla de CTL/ATL pero no fija las constantes de decaimiento. Si difieren de TrainingPeaks los numeros no comparan | CTL = EWMA 42 dias, ATL = 7 dias (Banister/Coggan, estandar de facto) | Alta como convencion de industria |
| Magnitud del deload | El motor dice "descarga flexible 4-8 sem" pero no cuanto baja el volumen durante esa semana | Reducir volumen 40-60% durante la semana de deload (Bell 2022 / practica) | Media |
| Floor de durabilidad/decoupling | Reservado para v2: correcto. No hay protocolo estandarizado (Maunder 2021) | Mantener fuera de v1 | No aplica |

### Cautelas de transferencia a tener en cuenta en el rationale

Los estudios de referencia (Filipas, Stoggl, Nielsen) son en corredores o atletas de esqui de fondo, mayoria hombres bien entrenados. Aplicarlos a natacion, donde la tecnica y la economia dominan mucho mas que el VO2max, es la extrapolacion mas arriesgada del motor. El sesgo por limitador en nado debe llevar un descuento de confianza explicito en el rationale.

Las guias de Coggan (CTL/ATL/ramp/TSB) son de practitioner, no peer-reviewed. Etiquetarlas siempre `[heuristica]`, nunca `[evidencia solida]`.

---

## 2. Variables del coach (estilo TrainingPeaks)

Ninguna plataforma expone un toggle explicito de periodizacion inversa. Nuestro selector seria el primero en el mercado. La doctrina del motor (reponderar pesos, no reordenar fases) es la implementacion correcta: reversible, aplicable parcialmente y con rationale citado.

### 2.1 Periodizacion y modelo

| Variable | Nombre TP equivalente | Efecto en motor | Estado en nuestro motor |
|---|---|---|---|
| Toggle "Periodizacion inversa" | No existe en TP (solo como estrategia manual externa) | Activa el reponderar de `phase_sequence_factor` invirtiendo el gradiente Z1-Z2 vs Z5-Z7: en base empieza con enfasis en zonas altas, converge a base aerobica en build. No reordena fases | **FALTA** toggle en UI; la doctrina esta en diseno.md D3 |
| Selector de metodologia ancla | Planning Method dropdown en TP | Determina `methodology_zone_templates` y el rango de los pesos | **TENEMOS** (confirmar visible en panel de individualizacion) |
| Ciclo de recuperacion (3 sem / 4 sem) | Recovery Frequency (implicito en ATP de TP) | `recovery_cycle_weeks` en la funcion de enfasis | **FALTA** en UI |

### 2.2 ATP y rampa

| Variable | Nombre TP equivalente | Efecto en motor | Estado |
|---|---|---|---|
| CTL objetivo en carrera A | Event Fitness (CTL) (input en modo Event CTL de TP) | Sustituye el `ctl_actual * 1.15` hardcodeado; base del `computeRampRate` | **FALTA** en UI (campo `target_ctl` creado en migracion Fase 1, sin form aun) |
| Metodo de planificacion | Planning Method (Duration / TSS / CTL) | Eje de planificacion de la temporada; hoy solo horas | **PARCIAL** (solo horas; falta modo TSS y modo CTL) |
| TSS semanal objetivo | Weekly TSS | Carga total semanal en modo TSS | **PARCIAL** (existe por microciclo; no como target global del plan) |
| Horas semanales objetivo | Weekly Hours | Volumen total semanal base | **TENEMOS** |
| Semanas de transicion post-carrera A | Transition (bloque implicito en ATP de TP) | Semanas de descarga post-evento | **FALTA** |
| CTL actual estimado (si sin historico) | Current Fitness (CTL) calculado del historico de TSS en TP | Punto de partida de `computeRampRate`; si no hay historico se captura manualmente | **PARCIAL** (se calcula si hay datos; falta input manual de bootstrap) |

### 2.3 Eventos y taper

| Variable | Nombre TP equivalente | Efecto en motor | Estado |
|---|---|---|---|
| Prioridad de evento A / B / C | Event Priority en cada evento del ATP | A = taper completo 10-14 dias; B = taper 2-3 dias; C = sin taper | **FALTA** campo `priority` en `athlete_goal_events`; la doctrina de taper esta en `TAPER_BY_METHODOLOGY` pero no diferenciada por prioridad |
| Duracion del taper configurable | Taper Length (Intervals.icu; implicito en TP por prioridad A) | Semanas de taper antes de la carrera A | **PARCIAL** (calculado desde fecha evento; no configurable por coach) |
| TSB objetivo en dia de carrera | Target Form / TSB (guideline Friel; no campo editable en TP estandar) | Diana de forma el dia A; sin ella el taper puede terminar en cualquier punto | **FALTA** |

### 2.4 Constantes PMC

| Variable | Nombre TP equivalente | Default | Estado |
|---|---|---|---|
| CTL time constant | CTL Constant (ajustable en Account Settings de TP) | 42 dias (estandar Coggan) | **FALTA** |
| ATL time constant | ATL Constant (ajustable en Account Settings de TP) | 7 dias (recomendado 3-7 segun edad y recuperacion) | **FALTA** |

### 2.5 Umbrales y zonas

| Variable | Plataformas | Estado |
|---|---|---|
| FTP watts / CSS / threshold pace por disciplina | Threshold Power (TP), sFTP+mFTP (WKO5), FTP (Intervals.icu) | **TENEMOS** (`athlete_thresholds`); falta aviso de frescura en UI cuando `tested_at` > 45 dias |
| Sistema de zonas por disciplina | Zone Method dropdown en TP (Coggan / CTS / USAT / 80-20 / custom) | **TENEMOS** (metodologia como ancla de `methodology_zone_templates`); falta selector explicito por disciplina en UI |
| Override de porcentaje por zona | Solo Intervals.icu permite zonas custom editables; TP y WKO5 no | **FALTA** (v2 candidato) |
| Umbral HR (LTHR) por disciplina | Heart Rate Zones (TP, Coggan HR) | **TENEMOS** (`threshold_hr`); falta aviso de frescura en UI |

### 2.6 Diales del coach (logica en diseno.md 2.5, falta UI)

| Dial | Efecto | Estado |
|---|---|---|
| `volume_vs_intensity` (+1 = mas volumen) | +peso Z1/Z2, -peso Z5/Z6 | **FALTA** UI |
| `long_base_vs_long_build` (+1 = base larga) | alarga `phase_sequence_factor` en base | **FALTA** UI |
| `frontload_vs_backload` (+1 = cargar semanas iniciales) | redistribuye el factor hacia primeras semanas | **FALTA** UI |
| `limiter_emphasis` (+1 = maximo sesgo al limitador) | con formula proporcional: escala `k_limiter` de 0.10 a 0.20 | **FALTA** UI (y la formula proporcional de la Decision Previa) |

### 2.7 Checklist de implementacion por prioridad

```
PERIODIZACION
[P0] Toggle "Periodizacion inversa" (si/no) -- activa inversion de phase_sequence_factor; no reordena fases
[P0] Selector de metodologia ancla -- confirmar visible en panel individualizacion
[P1] Ciclo de recuperacion (3 sem / 4 sem) -- campo recovery_cycle_weeks

ATP Y RAMPA
[P0] CTL objetivo en carrera A -- input en form de objetivo
[P0] Prioridad de evento A / B / C -- campo priority en athlete_goal_events
[P0] Aviso umbral desactualizado (> 45 dias) -- junto a tested_at en panel fisio
[P1] Metodo de planificacion (horas / TSS / CTL) -- enum planning_method
[P1] Duracion taper configurable (semanas) -- taper_weeks por evento
[P1] Semanas de transicion post-carrera A -- transition_weeks
[P2] TSB objetivo en dia de carrera -- default +20, editable por coach
[P2] CTL actual estimado manual -- bootstrap si sin historico

PMC
[P2] CTL time constant -- default 42, rango 28-56
[P2] ATL time constant -- default 7, rango 3-10

DIALES (todos P0 para Fase 5)
[P0] volume_vs_intensity -- slider en panel individualizacion
[P0] long_base_vs_long_build -- slider
[P1] frontload_vs_backload -- slider
[P1] limiter_emphasis -- slider (escala k_limiter con la formula proporcional, no LIMITER_BONUS fijo)
```

**Restriccion de UI:** todos estos controles van en el panel lateral de individualizacion (360px, diseno.md 4.2) o en el form de evento/atleta. No es una pantalla nueva; es el panel existente enriquecido.

---

## 3. Mas datos del deportista

Tabla priorizada por impacto fisiologico real multiplicado por viabilidad de captura en v1.

| # | Campo | Tenemos / Falta | Impacto en plan | Version |
|---|---|---|---|---|
| 1 | Historial de lesiones estructurado: tipo, fecha, lado, estado (agudo/cronico/resuelto), limitaciones activas | Falta (solo `coach_notes` texto libre) | Restricciones de zona o volumen; flags de riesgo; taper anticipado | V1 |
| 2 | Gender explicito + fase del ciclo menstrual si aplica (dia de ciclo o fase: menstrual/folicular/luteal) | Falta (birthdate si, gender no) | Zonas HR y FTP se desplazan 5-15% segun fase; metodologia y recuperacion afectadas. El modelo actual asume cis-hombre por omision | V1 (impacto alto; afecta a todas las deportistas femeninas) |
| 3 | Frescura de umbrales: testing date con alerta automatica en UI | Parcial (`tested_at` en `athlete_thresholds`; sin aviso visible en UI) | Si FTP/CSS tiene mas de 4 semanas sin actualizar, el plan usa datos desfasados; estimacion conservadora: FTP sobreestimado 5-10% | V1 (solo UI; el campo ya existe) |
| 4 | Disponibilidad con horarios precisos: rango horario por dia, duracion tipica, restricciones por rol | Parcial (`available_days` si; horarios no) | Asignacion de sesiones realmente viable; evitar sesiones que no caben en el horario real | V1 |
| 5 | Anos de entrenamiento | Falta (campo `years_training` en migracion Fase 1, sin form) | Modulador de carga maxima y tasa de adaptacion; atletas con mas anos toleran rampas mas altas | V1 (en migracion ya planificada) |
| 6 | Peso corporal (kg) | Falta (campo `body_weight_kg` en migracion Fase 1, sin form) | Normalizacion w/kg; comparacion de carga relativa; flag RED-S si IMC muy bajo | V1 (en migracion ya planificada) |
| 7 | HRV: media movil 7-14 dias (captura diaria o por dispositivo externo) | Falta | Readiness gate vivo; autorregulacion de carga; early warning de sobreentrenamiento | V2 |
| 8 | VO2max estimado (ml/kg/min) | Falta | Techo de capacidad aerobica; piso de volumen base; validacion del target_ctl | V2 |
| 9 | Sleep: horas y calidad subjetiva (Likert 1-10) | Falta | Recuperacion efectiva; modulador de TSB real vs calculado | V2 |
| 10 | Readiness subjetivo diario (Likert 1-10) | Falta | Veto de sesion agresiva; autorregulacion sin dispositivo externo | V2 |
| 11 | Equipamiento disponible: power meter si/no, HRM si/no, trainer si/no, acceso piscina | Parcial (`includes_gym`) | Calidad de datos para zonas; viabilidad de tipos de sesion; seleccion de metodologia | V2 |
| 12 | Enfermedad reciente: fecha, tipo, curva de recuperacion estimada | Falta | Recalculo de CTL/TSB; gates de entrenamiento; rampa reducida post-enfermedad | V2 |
| 13 | Composicion corporal: porcentaje de grasa, masa magra | Falta | Normalizacion w/kg mas precisa; flag RED-S en deportistas con restriccion calorica | V2 |
| 14 | Resultados en competicion y PBs | Falta | Contexto de peak; validacion de VO2max estimado; calibracion del target_ctl | V2 |
| 15 | Resting HR trend rolling 7-14 dias | Parcial (en metadata Strava) | Early warning de fatiga o enfermedad; mas robusto que un punto aislado | V2 |
| 16 | Estres no atletico: trabajo, personal (Likert 1-10 semanal por dominio) | Parcial (`coach_notes` texto libre) | Ajuste proactivo de carga antes de que aparezcan sintomas | V3 |
| 17 | Entrenamiento en altitud, calor o rodillo (si/no por condicion) | Falta | Ajuste de zonas por condicion; validez de tests en campo | V3 |
| 18 | Preferencia indoor/outdoor por disciplina | Falta | Seleccion de sesion; variedad; sostenibilidad del plan | V3 |
| 19 | Motivacion y ansiedad (escala 1-10 semanal) | Falta | Modulador de carga; autoeficacia; riesgo de abandono | V3 |

**Gotcha critico:** gender y ciclo menstrual (campo 2) rehacen las zonas 5-15% en deportistas femeninas. Postergarlo a V2 produce planes sistematicamente incorrectos para la mitad del mercado. Capturar el dato en V1 aunque el ajuste fino de zonas se implemente en V2.

Los campos con fecha de test (umbrales, LTHR, FTP) necesitan siempre una alerta automatica de frescura vinculada a donde se muestra el valor, no solo en la pantalla de perfil del atleta.

---

## 4. Decisiones abiertas para el coach

Cada decision con recomendacion y urgencia respecto al plan de fases de diseno.md.

---

**D-A: Sesgo del limitador -- formula proporcional vs numero fijo**

Urgencia: bloquea Fase 2.

Recomendacion: Opcion A detallada al inicio del documento. Implementar `bonus = k * gap_normalizado` con `k = 0.10` default. El dial `limiter_emphasis` escala `k`. La constante `LIMITER_BONUS` desaparece del codigo.

Implicacion: el campo `athlete_levels` pasa a ser input critico del motor. Si esta vacio el bonus es 0 y el rationale lo indica.

---

**D-B: Cap de rampa absoluto vs porcentual**

Urgencia: bloquea Fase 2.

Recomendacion: hibrido `min(0.30 * current_ctl, 8)` para ciclismo/multideporte, `min(0.30 * current_ctl, 5)` para carrera por el mayor riesgo de lesion mecanica por impacto. El porcentual evita rampas absurdas a CTL alto; el absoluto evita crashes a CTL bajo.

Pregunta al coach: los atletas tipicos de la plataforma son mayoritariamente triatlon o ciclismo? El cap diferenciado por disciplina depende de esa respuesta.

---

**D-C: Taper -- mantener intensidad cerca de 1.0**

Urgencia: Fases 2-3 (el `TAPER_BY_METHODOLOGY` ya existe).

Recomendacion: subir `intensity_pct` a 0.95-1.0 para todas las metodologias. No bajar de 0.90 en ningun caso. La reduccion al 85% contradice Bosquet 2007 y Mujika/Padilla 2003 y degrada la calidad del pico de forma.

---

**D-D: Diales del coach vs constantes del motor**

Urgencia: Fase 5 (panel de individualizacion).

| Variable | Quien la controla | Razon |
|---|---|---|
| `k_limiter` (escala del sesgo del limitador) | Dial del coach (`limiter_emphasis`) | El coach conoce el contexto del atleta (lesion reciente, transicion, brecha percibida) |
| `recovery_cycle_weeks` | Dial del coach | Heterogeneidad individual alta en recuperacion |
| `phase_sequence_factor` magnitudes | Constante del motor | Derivada de la metodologia; cambiarla individualmente rompe la coherencia del modelo |
| CTL time constant (42d) | Constante del motor (ajustable en settings avanzados P2) | Cambiarla afecta todos los calculos historicos; no debe estar en el flujo normal del coach |
| `intensity_pct` del taper | Constante del motor por metodologia | Derivada de la evidencia; el coach no deberia poder bajar de 0.90 |
| Prioridad A/B/C del evento y TSB objetivo | Dial del coach por evento | Dependen completamente del objetivo del atleta |
| Cap de rampa | Constante del motor diferenciada por disciplina | Si se expone, va en settings, no en el flujo diario |

Los diales de coach del panel son: los cuatro de diseno.md 2.5 + toggle de periodizacion inversa + prioridad de evento + TSB objetivo. El resto son constantes del motor o settings avanzados.

---

**D-E: Periodizacion inversa por defecto -- si o no**

Recomendacion: **no por defecto**. La periodizacion estandar (base aerobica primero, especificidad de carrera despues) es correcta para la mayoria de atletas. La periodizacion inversa tiene indicaciones especificas: temporada corta (menos de 16 semanas hasta el evento A), atleta ya con alta base aerobica, o disciplina tecnica donde la especificidad es critica desde el inicio. Exponer como toggle con tooltip explicativo en el panel; default desactivado.

---

**D-F: Gender y ciclo menstrual -- v1 o v2**

Recomendacion: V1, no V2. El impacto es demasiado alto para postergarlo. Capturar en V1: campo `gender` (enum: male/female/other/prefer_not_to_say) y campo `menstrual_cycle_tracking` (boolean). En V1 el ajuste de zonas no se implementa, pero el rationale advierte: "Umbral calculado puede diferir segun fase del ciclo; considerar re-test en fase folicular para valores mas representativos." El ajuste fino va en V2.

---

**D-G: Alerta de frescura de umbrales -- umbral de dias**

Recomendacion: alerta a los **45 dias**, no a los 90 que dice diseno.md. En resistencia los niveles de FTP y CSS cambian significativamente en 4-6 semanas con carga alta o con un bloque de competicion. El aviso debe aparecer en el panel de individualizacion junto al valor del umbral, no solo en la pantalla de perfil. Texto sugerido: "FTP no actualizado (47 dias). El plan puede estar sobreestimando la carga real."

---

## Referencias de este documento

- Nielsen RO et al. (2014). Excessive Progression in Weekly Running Distance and Risk of Running-Related Injuries. JOSPT. doi:10.2519/jospt.2014.5164
- Bosquet L et al. (2007). Effects of tapering on performance: a meta-analysis. MSSE.
- Edwards AM et al. (2023). Tapering practices of endurance athletes. PLOS One. doi:10.1371/journal.pone.0282838
- Stoggl T, Sperlich B (2014). Polarized training has greater impact on key endurance variables. Front Physiol. doi:10.3389/fphys.2014.00033
- Filipas L et al. (2022). Effects of 16 weeks of pyramidal and polarized TID in well-trained runners. Scand J Med Sci Sports. doi:10.1111/sms.14101
- Joyner MJ, Coyle EF (2008). Endurance exercise performance: the physiology of champions. J Physiol. doi:10.1113/jphysiol.2007.143834
- Impellizzeri FM et al. (2020). Acute:Chronic Workload Ratio: Conceptual Issues and Fundamental Pitfalls. IJSPP. doi:10.1123/ijspp.2019-0864
- Bell L et al. (2022). Deloading in strength/physique sports. Front Sports Act Living.
- Mujika I, Padilla S (2003). Scientific bases for precompetition tapering strategies. MSSE.
- Coggan A, Allen H. Guias Performance Management Chart (CTL 42d/ATL 7d; ramp 5-8 CTL/sem; TSB +15-25 dia A). No peer-reviewed. Etiquetado [heuristica] en rationale.
