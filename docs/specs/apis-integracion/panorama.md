# Panorama de APIs de integración (investigación 2026-07-20)

> ⚠️ **SUPERADO EN LO DE GARMIN (23-oct-2026).** Garmin **reabrió** su Connect
> Developer Program el 21-oct-2026 (nivel Starter para organizaciones: Activity,
> Training, Health y Courses, solo push, hasta 1.000 usuarios). Todo lo que aquí
> diga «cerrado desde marzo» ya no vale: el alta y el diseño están en
> [`garmin/`](garmin/README.md).

> ⚠️ **PARCIALMENTE SUPERADO (agosto 2026).** Varias de sus conclusiones se han
> verificado y CORREGIDO en [`dispositivos-y-lectura.md`](dispositivos-y-lectura.md),
> que es el documento a leer primero. En corto: intervals.icu sí es un puente,
> pero al RELOJ (Garmin, COROS, Wahoo, Suunto, Zwift), no a TrainingPeaks; el
> programa de desarrolladores de Garmin está **cerrado a altas nuevas desde
> ~marzo 2026**; Strava ha añadido cláusulas que chocan con un modelo
> coach-atleta y con el copiloto; y Garmin compró TrainingPeaks el 22-jul-2026.
> Este documento se conserva por su marco de dos capas, que sigue siendo válido.

> **Naturaleza de este documento.** Es un MAPA para decidir dónde profundizar, no
> verdad de ingeniería. Sale de cuatro sondas ligeras (modelo Haiku, WebSearch) y
> cada cifra o afirmación fuerte está marcada como **[confirmar]** donde
> corresponde. Antes de construir sobre cualquiera de estas APIs hay que leer sus
> docs oficiales y —en varios casos— hablar con su equipo. Ver
> [[trainingpeaks-export/formato]] y [[trainingpeaks-export/importacion]] para el
> porqué de esta búsqueda: TrainingPeaks nos veta la API (su §23 prohíbe apps
> competidoras), así que buscamos vías abiertas.

## El marco: son DOS capas, no una lista

La conclusión más útil de la investigación no es "qué API es mejor" sino que el
problema se parte en dos capas independientes, y cada una tiene un ganador
distinto:

| Capa | Qué mueve | Para qué en nuestro producto | Ganador |
|---|---|---|---|
| **PLANES** (interop) | Workouts planificados, calendarios, actividades entre *sistemas de entreno* | Que el entrenador mueva planes hacia/desde nuestra app sin lock-in | **intervals.icu** |
| **SENSOR** (wearables) | Datos crudos del atleta desde *dispositivos*: actividad, sueño, HRV, potencia | Enriquecer la BD y alimentar el panel de forma/carga | **Terra** (agregador) |

No compiten: son complementarias. intervals.icu es el "pegamento" entre apps de
coach; Terra es el "enchufe" a los relojes y anillos del atleta.

---

## Capa PLANES — intervals.icu es el anti-TrainingPeaks

Es el hallazgo más limpio de toda la investigación. Todo lo que TP nos niega,
intervals.icu lo da:

- **Sin veto a competidores.** Términos "royalty-free, uso comercial", nada que
  prohíba apps competidoras (lo contrario del §23 de TP). **[confirmar leyendo los términos completos]**
- **Sin partner review.** Integración directa por OAuth 2.0 con scopes granulares
  (`CALENDAR:READ/WRITE`, `ACTIVITY:READ/WRITE`, `WELLNESS`, `LIBRARY`) o API key.
- **Escribe planes de verdad**: POST/PUT/DELETE de workouts planificados **en SU
  PROPIO calendario** (matiz importante, ver abajo). Importa `.zwo/.mrc/.erg/CSV`,
  exporta actividades en `FIT/TCX/GPX/CSV`.
- **Bidireccional real** dentro de intervals.icu: webhooks + external-ID mapping.

> **CORRECCIÓN (misma sesión, sonda de puentes).** intervals.icu escribe en su
> propio calendario, pero **NO empuja workouts a TrainingPeaks**: la dirección
> icu→TP no está implementada (está en "feature requests"), y las herramientas de
> terceros (`tp2intervals`) van solo TP→icu. Es decir, intervals.icu es un
> excelente **destino/hub propio** para el atleta, pero **no sirve de puente para
> escribir en TP**. Para eso, ver la sección de puentes al final.
- **Rate limits generosos**: 5.000 req/día por API key; OAuth 100/usuario/día hasta 50.000 total. **[confirmar]**

**Arquitectura que habilita:** el entrenador mantiene el plan en NUESTRA app (donde
vive la IA y el catálogo), y con un botón lo empuja a intervals.icu; las actividades
completadas vuelven por webhook y enriquecen la BD. El atleta sigue en el ecosistema
que ya usa, sin lock-in y sin violar términos de nadie.

Alternativas de esta capa (todas peores): **Zwift Training API** sirve como canal
secundario (push de workouts del día a Zwift, no planes complejos). **Strava** se
está cerrando en 2026 (suscripción, y **[confirmar] veto a entrenamiento de IA**).
**TrainerRoad / Today's Plan / Final Surge / Rouvy**: sin API pública abierta.

---

## Capa SENSOR — el agregador esquiva el infierno de los partner programs

### Por qué un agregador y no integrar cada reloj

El frente de relojes directos deja un panorama desalentador para ingerir y —sobre
todo— para el santo grial (**push de un entreno planificado al reloj del atleta**):

- **Garmin Training API** haría el push perfecto… pero **[confirmar, dato fuerte]
  está en HOLD: no acepta nuevas apps en 2026.** Y Garmin domina el triatlón.
- **Wahoo**: push activo y documentado, pero cortó el pull de completados de terceros (abril 2025).
- **Suunto**: push oficial (Workout Upload API) pero requiere Partner Program, solo empresas.
- **Polar**: OAuth directo sin fricción, pero **read-only** — cero push.
- **COROS**: muy selectivo, push solo por API no oficial / reverse-engineering.

Integrar esto a mano = negociar 4-5 partner programs distintos, uno en hold, cada
uno con su formato. Caro y frágil.

### Terra (tryterra.co) — el ganador de la capa

- **Cobertura**: 500+ fuentes con UNA integración — Garmin, Whoop, Oura, Strava,
  Apple Health, Google Fit, COROS, Wahoo, Polar, Withings…
- **Normaliza**: actividades, workouts, sueño, HRV, FC, métricas corporales.
- **Escribe planificados** — el único que lo confirma, incluida la vía Garmin. **[CONFIRMAR con Terra: SLA real del write-back a Garmin bajo nuestro stack]**
- **Precio**: modelo por créditos, ~$399/mes anual / $499 sin descuento. **[confirmar]**
- **Madurez**: alta, SDKs, webhooks en vivo, lo usan apps serias.

**La tensión que lo hace interesante:** el frente de relojes dice que Garmin está en
hold para apps nuevas; el frente de agregadores dice que Terra TIENE Garmin Training
API integrada. Lectura probable: **Terra, como partner ya establecido, es la puerta
a Garmin que nosotros directamente no podríamos abrir hoy.** Si se confirma, ese solo
hecho justifica el agregador. Es la primera pregunta para su equipo de ventas.

### Segundo y descartados

- **Vital / Junction** (tryvital.com): 300+ fuentes, **$0.50/usuario/mes** (más
  barato a escala), diferenciador en lab testing (USA). **Pero write-back no
  confirmado** → para push tocaría integrar Garmin directo igualmente. **[confirmar]**
- **Rook**: 400+ fuentes, buenos SDKs móviles, **read-only**, sin precios públicos.
- **Spike**: 500+ fuentes + CGM/nutrición, se vende como capa "MCP para IA", pero
  write no confirmado y menos maduro (2022).
- **Metriport** (open-source): pivotó a intercambio de historia clínica (EHR/HIE),
  ya no es para fitness. **Human API**: fuera del mercado (comprado por LexisNexis).
  **Validic**: legacy, read-only.

### El muro de Apple/Google (afecta al panel de recuperación)

**Apple Health y Google Fit no tienen API de servidor.** Los datos viven en el
dispositivo; para sacarlos hace falta una app móvil nativa del atleta (o un bridge
como Terra con su SDK móvil). Google Fit REST además está **deprecado** (soporte
hasta fin de 2026). Implicación para nosotros, que somos web pura: **HRV/sueño de
iPhone o Android no llegan a un panel web sin una app móvil satélite o sin Terra.**

Fuentes de recuperación con OAuth REST directo (sin app móvil): **Whoop, Oura
(límite 10 usuarios hasta pedir ampliación), Polar**. Esas tres alimentan un panel
de forma sin fricción; el resto necesita el bridge.

---

## Recomendación por horizonte

| Horizonte | Capa PLANES | Capa SENSOR | Nota |
|---|---|---|---|
| **V1 / MVP** | Export `.zwo` (hecho) + **piloto intervals.icu** (OAuth, escribir plan) | Strava (hecho) + **Whoop/Oura/Polar** por OAuth directo para el panel de forma | Cero partner programs; todo self-service |
| **V2** | intervals.icu bidireccional (webhooks de actividad → BD) | **Terra** para cobertura total + intentar el push a Garmin vía Terra | Aquí entra el santo grial del push al reloj |
| **A confirmar antes de comprometer** | Términos de intervals.icu; veto IA de Strava | SLA write-back de Terra→Garmin; precios reales | Son sondas ligeras |

## Qué NO hacer

- No dar por hecho el push directo a Garmin: está en hold **[confirmar]**. Si lo
  queremos pronto, la vía es Terra, no Garmin directo.
- No prometer HRV/sueño de Apple/Google en el panel web sin una app móvil o Terra.
- No construir sobre ninguna cifra de precio de este doc sin confirmarla.

## Anexo: ¿hay un puente para ESCRIBIR planificados en TP? (sonda 2026-07-20)

Idea: si TP nos veta la API, usar una app que YA sea partner de TP como
intermediario (nosotros → tercero → TP). Salió a raíz de que el usuario vio que el
diálogo de subida de TP acepta `.csv/.fit/.gpx/.hrm/.pwx/.sdf/.tcx` (ese es el flujo
de **actividades completadas**, por eso rechazó nuestro `.zwo`; el `.zwo` va por
**Workout Library → Import Planned Workout**, otra puerta). Partners candidatos
sacados de la propia web de upload de TP, categoría "Coaching y Agregadores".

**El filtro duro es la DIRECCIÓN**: casi todas estas apps LEEN de TP (importan tu
plan). Lo raro —y lo que necesitamos— es ESCRIBIR planificados EN TP.

| Puente | ¿Escribe planificados EN TP? | Cómo le metemos datos | Veredicto |
|---|---|---|---|
| **TrainerDay** | ✅ Sí, bidireccional confirmado | API abierta `POST /api/v1/calendar/events`, OAuth2 | 🟢 El más realista. Partner oficial. |
| **AI Endurance** | ✅ Sí, bidireccional | Partner API + MCP (`createRideRunWorkout`, **`createSwimWorkout`**, …) | 🟢 Realista; premium. Tiene función de nado **[confirmar qué llega a TP]** |
| **intervals.icu** | ❌ No (icu→TP no implementado) | — | 🔴 Solo lee de TP |
| **FitnessSyncer** | ❌ No (solo métricas/completadas) | — | 🔴 |
| **tapiriik** | ❌ No ("not synchronized to TP") | — | 🔴 Solo actividades completadas |
| **MōTTIV** | 🟡 Sin confirmar | — | Contactar soporte |

### Lectura estratégica (importante, no solo técnica)

- **Un puente AUTOMATIZA, no añade capacidad.** Lo máximo que da es quitar el paso
  manual de importar el `.zwo` a la Library. **No resuelve natación**: el destino
  sigue siendo TP, que no representa nado estructurado venga por donde venga.
  (Matiz: AI Endurance expone `createSwimWorkout` — habría que ver si eso llega a TP
  como algo útil o se degrada igual. **[confirmar]**)
- **Mete un tercero comercial en el corazón del producto.** El flujo "nuestra app →
  TrainerDay → TP" le da a TrainerDay la relación con TP y nos deja como generador
  de contenido para ellos. Para un MVP de demo puede ser un atajo potente
  ("genero el plan y aparece en tu TP solo"); como estrategia de producto, diluye.
- **Recomendación**: para el MVP, **`.zwo` manual por la Workout Library** (hecho,
  cero dependencias). Anotar TrainerDay/AI Endurance como vía de **automatización de
  V2** si el entrenador valida que quiere el flujo automático. No es un espejismo,
  pero es una decisión de producto, no un simple detalle de integración.

## Fuentes principales

- intervals.icu: https://www.intervals.icu/features/open-api/ · https://forum.intervals.icu/t/api-access-to-intervals-icu/609
- Terra: https://tryterra.co/integrations · https://docs.tryterra.co/health-and-fitness-api/managing-user-health-data/write-data
- Vital: https://www.tryvital.com/pricing
- Garmin Training API (en hold): https://developer.garmin.com/gc-developer-program/training-api/
- Wahoo Cloud API: https://cloud-api.wahooligan.com/ · Polar AccessLink: https://www.polar.com/polar-api-v4/ · Suunto: https://apizone.suunto.com/
- Whoop: https://developer.whoop.com/api/ · Oura: https://cloud.ouraring.com/docs/
- Panorama del sector: https://healthapiguy.substack.com/p/the-wearables-interoperability-stack
