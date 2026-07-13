# Prueba de realismo del planificador — veredicto de coach

> Revisión de 3 planes completos de la batería it13, de punta a punta, con el ojo de
> un entrenador que decide si se los daría a un cliente de pago mañana. No es una
> auditoría de rúbrica: es "¿esto es un plan usable, o se nota que lo hizo una
> máquina?". Toda afirmación va con evidencia SQL de la BD dev (`nlxoxzvtykvjuzbwkubs`).
>
> **Modelo de dos ejes** (rúbrica v2): separo **realismo de ESTRUCTURA** (el
> esqueleto: fases, onda, zonas, calendario) del **realismo de CONTENIDO** (las
> sesiones que el atleta realmente haría). El hallazgo central es que **la estructura
> es de nivel PRO y el contenido delata la máquina** — exactamente la tesis de los dos ejes.

## Planes revisados

| Plan | id | Ventana | h/sem | Perfil | Metodología |
|------|----|---------|-------|--------|-------------|
| IM ancla | `4598ba50…c68` | 24 sem (2/feb–19/jul) | 16 (máx 19) | Triatlón, 7 días, sin limitador declarado | Cejuela (ECO piramidal→polarizada) |
| Maratón tier B | `d85049ac-…-17948af3f84c` | 16 sem (2/feb–24/may) | 9 | Solo carrera, 7 días | Cejuela |
| Olímpico diales | `3d453fb4…3e` | 12 sem (2/feb–26/abr) | 10 | Triatlón, 7 días, **diales del coach** | Cejuela |

> Nota: el maratón NO estaba en el id del enunciado (`d85049ac-fc94-4759-…`); el real
> es `d85049ac-fc94-48c1-951a-17948af3f84c`. Diales del olímpico:
> `volume_vs_intensity = -0.70` (hacia intensidad), `progresion_base_vs_especifico = 0.70`.
> Los tres atletas de la batería son sintéticos (nivel/limitador/CTL en NULL), así que
> la individualización por limitador no se puede juzgar aquí; los **diales** sí.

---

## VEREDICTO GLOBAL

**Estructura: A (PRO).** Los tres esqueletos se leen como los de un entrenador de
verdad: fases correctas por distancia, onda de carga con sobrecarga progresiva
bloque-a-bloque, descargas reales (−55 %), taper que dibuja, y un calendario
mecánicamente impecable (0 sesiones duras apiladas, 0 duras de la misma disciplina a
<48 h, largos de bici y carrera en días distintos). Si solo miras las tablas, firmarías.

**Contenido: C+ / B− (se nota la máquina).** Cuando bajas a lo que el atleta HARÍA,
aparecen los tells: **las sesiones largas no crecen con la distancia del objetivo**
(un maratoniano que nunca corre más de 1 h 37; un Ironman que nunca rueda más de
3 h 28), sesiones **⚙ GENERADAS que son un relabel** (un Z3 disfrazado de Z4 con el
mismo TSS), variedad de catálogo pobre, costuras del catálogo visibles (bloques N3 en
atleta N6, bloques sin nombre, objetivos mal casados) y un **entreno colocado el día de
la carrera** en los tres planes.

**¿Se lo daría a un atleta de pago?** El **olímpico**, casi tal cual (su distancia
encaja con el techo del catálogo). El **IM** y el **maratón**, NO sin reescribir a mano
las sesiones largas — un atleta que siga el IM al pie de la letra llega a un Ironman sin
haber rodado nunca más de 3 h 28 ni corrido más de 1 h 45.

| Plan | Estructura | Contenido | ¿Entregable? |
|------|-----------|-----------|--------------|
| IM ancla | **A** | **C+** | Esqueleto sí; sesiones NO sin retocar longos + Z4 bici |
| Maratón | **A−** | **C−** | NO — longo tope 1 h 37 descalifica un maratón |
| Olímpico | **A** | **B** | Sí, en su mayor parte (distancia ≈ catálogo) |

---

## Plan 1 · IM ancla (24 sem) — "planazo en tablas, longos de juguete"

### Estructura — A
- **Macro de libro**: Base 10 sem (2 mesos 4+1) → Específico 8 sem (2 mesos 3+1) →
  Pico 4 sem → Descarga 2 sem. Base suficiente, taper de 2 semanas para un tier A.
- **Onda impecable**: cada bloque CARGA→CARGA→IMPACTO→REC con picos IMPACTO
  progresivos **776 → 858 → 984 → 1043 TSS**; el pico absoluto (1043 TSS / **19 h** =
  el máximo del atleta) cae en la semana 16, 8 semanas antes. Descargas reales
  (p.ej. 776→332 TSS, **−57 %**). Taper baja a 262 TSS (**25 % del pico**). Rampa
  semanal segura (~+1,5 h/sem intra-bloque).
- **Calendario entrenable**: largo de bici (dom, 3 h 28, Z2) y largo de carrera (sáb,
  Z2) en **días distintos**; findes con 1 sesión larga/día, entre semana dobles;
  0 apilamientos de duras, 0 duras misma disciplina a <48 h (verificado sobre todo el plan).

### Contenido — C+
- **🔴 Los longos no progresan en duración.** `MAX(target_duration)` de **TODAS** las
  76 sesiones de carrera = **104 min**; de las 80 de bici = **208 min** — planos las 24
  semanas. La carga sube por TSS (bici largo 80→189 TSS a 208 min constantes), pero el
  **atleta nunca rueda >3 h 28 ni corre >1 h 45** en toda la preparación de un Ironman.
  Un IM exige rodajes de 5–6 h y tiradas de 2 h 30–3 h. **Un coach lo rechaza de plano.**
- **🔴 Carrera nunca llega a Z4 en 24 semanas** (Z1=22 / Z2=34 / Z3=20 / **Z4=0**); bici
  solo **2** Z4 en todo el plan; natación 6 Z4. Defendible en parte para IM (carrera =
  impacto/lesión, grueso aeróbico Cejuela) — pero un coach real mete alguna tirada a
  umbral en específico/pico y **mucho más Z4 en bici** (el IM se gana con FTP).
- **🟠 ⚙ GENERADO = relabel.** Los "Z4 natación" son el bloque `Z3 · desarrollo_activar ·
  N3` con la nota *"adaptado de Z3 para Z4 — carga estimada según Z3, pendiente"* y el
  MISMO TSS que la versión Z3. Honesto (avisa "pendiente"), pero **no entrega el
  estímulo**: la capa de estructura pide Z4 y el bloque resuelto es Z3.
- **🟠 Costuras de catálogo**: bloque nivel **N3** en un atleta **N6**; objetivo
  "Activar y recuperar" pegado a sesiones **Z3** (tempo); bloques de calidad **sin
  nombre** (name=NULL) con duración/TSS incoherentes (24 min @ 85 TSS).
- **🟠 Variedad pobre**: las 228 asignaciones salen de **13 bloques / 12 familias**
  (~4 arquetipos por disciplina repetidos 24 semanas).
- **Natación**: 3–4 nados/sem, pico ~131 min/sem; nunca un nado continuo a distancia de
  carrera (largo continuo 12–25 TSS). Aceptable para age-grouper, flojo para 3,8 km.

---

## Plan 2 · Maratón tier B (16 sem, solo carrera) — "buena intensidad, sin tirada larga"

### Estructura — A−
- Base 8 sem → Específico 4 sem → Pico 3 sem → Descarga **1 sem**. Onda progresiva
  (IMPACTO 437→483→583 TSS), descargas reales (−57 %), 3+1 limpio.
- **La carrera SÍ recibe calidad**: ~1 sesión Z4 (umbral) + Z3 (tempo) casi cada semana
  (Z1=28 / Z2=33 / Z3=13 / **Z4=8**) — distribución piramidal realista para maratón.

### Contenido — C−
- **🔴 La tirada larga tope es 1 h 37 (97 min), plana las 16 semanas** (`MAX=97`).
  **Nadie corre un maratón (42 km) con un longo de 1 h 37** (~16–18 km). Es EL entreno
  definitorio del maratón y aquí no existe. **Descalifica el plan como plan de maratón.**
- **🟠 Taper de 1 semana** para un maratón marcado prioridad **A** (el nombre dice tier B
  pero `athlete_goal_events.priority = 'A'`). Un maratón se afila ~2 semanas aunque sea
  B; la distancia castiga la sub-recuperación.
- **🟠 Duras consecutivas**: patrón recurrente Z4 jueves → Z3 viernes (umbral y luego
  tempo en días seguidos) casi cada semana; pasa el gate (solo cuenta Z4+ como "dura")
  pero un coach lo espaciaría.
- Variedad 8 bloques / 82 sesiones (aceptable para mono-deporte de carrera).

---

## Plan 3 · Olímpico con diales (12 sem) — "el más raceable de los tres"

### Estructura — A
- Base 4 → Específico 4 → Pico 3 → Descarga 1. Onda progresiva (465→626→595 TSS),
  descargas reales.
- **🟢 Zonas piramidal→polarizada por fase, de manual** (la doctrina Cejuela que promete
  la metodología): Base = Z1/Z2/**Z3** (sin Z4); Específico y Pico = Z1/Z2/**Z4** (¡sin
  Z3!); Descarga mantiene Z4 (3) mientras corta volumen → **afila de verdad** (baja
  volumen, conserva intensidad).
- **🟢 Los diales del coach se respetan y se ven**: `volume_vs_intensity=-0.70` produce
  **27 % de sesiones Z4** en específico/pico — la carrera aquí SÍ llega a Z4 (7), a
  diferencia del IM. Evidencia clara de individualización.
- **🟢 Calendario limpísimo**: 0 días con 2 duras, 0 duras misma disciplina a <48 h;
  las duras cross-disciplina caen en días distintos (jue bici Z4, vie carrera Z4).

### Contenido — B
- **🟠 Cero diferenciación por disciplina**: nat/bici/carrera reciben conteos de zona
  **idénticos** (Z1=11 / Z2=12 / Z3=3 / Z4=7 cada una). Un coach real diferencia (la
  natación tolera más intensidad; la carrera, menos por impacto).
- **🟠 Natación Z4 = relabel** otra vez (Z3 `desarrollo_activar N3` "adaptado para Z4").
  Bici/carrera Z4 son bloques de calidad reales (aunque sin nombre).
- **🟠 Sin Z5/VO2** pese a ser un plan "a intensidad" para una distancia que se corre a
  umbral con cambios de ritmo. Cap en Z4 (consistente con Cejuela-umbral, pero soso para
  un olímpico dialado a intensidad).
- **Distancia ≈ catálogo**: aquí el techo del catálogo (bici 3 h 14, carrera 1 h 37) es
  **de sobra** para un olímpico → los longos planos NO duelen. Por eso es el más entregable.
- Variedad la mejor: 17 bloques / 16 familias sobre 99 sesiones.

---

## Transversal a los tres planes

- **🔴 El día de la carrera lleva un ENTRENO, no la carrera.** El scheduler tesela la
  rotación semanal sobre los 7 días disponibles sin reservar la fecha del evento:
  - IM (19/jul): **bici Z2 131 min** (71 TSS) el día del Ironman; víspera = carrera 65 min.
  - Maratón (24/may): **carrera Z2 97 min** (59 TSS) el día del maratón.
  - Olímpico (26/abr): **bici Z2 194 min (3 h 14)** el día del triatlón olímpico.

  Ningún coach entrega un calendario con un rodaje de 3 h el día de la prueba. Es un
  defecto sistemático y reproducible (P1 de calendario: falta race-awareness).
- **Causa raíz de los longos planos**: la duración del bloque "largo" está indexada al
  **NIVEL** del atleta (N5=97 min, N6=104 min de carrera), **no a la distancia del
  objetivo**. El mismo "Ciclismo largo N6" (208 min) se usa para un olímpico (perfecto) y
  para un Ironman (corto). El motor escala la intensidad/carga con la distancia, pero **no
  la duración de las sesiones firma**.

## Lo TOP que se lee como PRO
1. Onda de carga con sobrecarga progresiva bloque-a-bloque y descargas reales (−55 %) — IM 776→858→984→1043 TSS.
2. Calendario mecánicamente perfecto: 0 apilamientos, 0 duras <48 h, longos bici/carrera en días distintos (verificado en los 3 planes).
3. Progresión de zonas piramidal→polarizada por fase en el olímpico, fiel a la metodología, y **diales del coach visibles** (27 % Z4).
4. Taper que reduce volumen manteniendo intensidad (olímpico conserva Z4 en descarga).
5. Honestidad: lo generado se marca "⚙ GENERADO … estimada/pendiente" en vez de inventar en silencio.

## Lo que un coach RECHAZARÍA o cambiaría
1. **Longos que no crecen con la distancia** — IM tope 3 h 28 bici / 1 h 45 carrera; maratón tope 1 h 37. Reescribir para que progresen a 5–6 h / 2 h 30–3 h (IM) y ~30 km (maratón).
2. **Sesión de entreno el día de la carrera** en los 3 planes — reservar la fecha del evento (carrera + activación la víspera).
3. **Sesiones ⚙ GENERADAS que son un Z3 relabelado a Z4** con el mismo TSS — no entregan el estímulo pedido (natación en IM y olímpico).
4. **IM: bici casi sin Z4 (2 en 24 sem) y carrera sin Z4** — meter trabajo de umbral/FTP en bici y alguna tirada a umbral en específico/pico.
5. **Maratón con taper de 1 semana** para un objetivo A, y **duras Z4→Z3 en días seguidos**.
6. **Variedad de catálogo pobre** (IM: 13 bloques para 24 sem) y **costuras** (bloques N3 en atleta N6, bloques sin nombre, objetivo "Activar y recuperar" en sesiones Z3).
7. **Olímpico: mismas zonas en las 3 disciplinas** (sin diferenciar impacto) y **sin Z5** pese a los diales a intensidad.

## Conclusión
El planificador construye **esqueletos de periodización de nivel profesional** —
estructura, onda y calendario que pasarían la mirada de un entrenador. Donde se destapa
la máquina es en el **contenido de las sesiones**: las señas de identidad del deporte de
fondo (la tirada larga que crece hasta acercarse a la distancia, el rodaje largo de
Ironman, el trabajo de umbral específico por disciplina) están **ausentes o falseadas**,
y hay un entreno plantado el día de la carrera. Es coherente con el modelo de dos ejes:
**eje 1 (estructura) ≈ A; eje 2 (contenido) ≈ C+/B−**, con techo en el catálogo/generador,
no en la periodización. Prioridad de arreglo para ganar realismo percibido:
(1) escalar la duración de los longos al **objetivo**, (2) hacer el scheduler
**race-aware**, (3) que lo ⚙ GENERADO entregue de verdad la zona pedida.
