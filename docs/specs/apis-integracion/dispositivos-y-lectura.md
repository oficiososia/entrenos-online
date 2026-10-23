# Llegar al reloj y leer del atleta — investigación de agosto 2026

> ⚠️ **SUPERADO EN LO DE GARMIN (23-oct-2026).** Garmin **reabrió** su Connect
> Developer Program el 21-oct-2026 (nivel Starter para organizaciones: Activity,
> Training, Health y Courses, solo push, hasta 1.000 usuarios). Todo lo que aquí
> diga «cerrado desde marzo» ya no vale: el alta y el diseño están en
> [`garmin/`](garmin/README.md).

**Fecha**: 3-ago-2026.
**Pregunta del entrenador**: *"poder tener los entrenos en los relojes"* y *"que en la parte del atleta pueda sincronizarse no solo con Strava sino también con Garmin y demás"*. Son **dos capas distintas y las dos son necesarias** — no compiten.
**Método**: sondas verificadas con fuente citada (documentación oficial siempre que se pudo leer directa). Lo no verificable va marcado como **INCIERTO** con el motivo.
**Relación con [`panorama.md`](panorama.md)**: aquel documento (julio, sondas ligeras) sigue siendo válido como marco, pero **dos de sus conclusiones principales quedan corregidas aquí** — ver §0.

---

## 0. Lo que cambia respecto a julio

| Conclusión de julio | Estado hoy |
|---|---|
| "intervals.icu es un excelente destino propio, pero NO sirve de puente" | **Corregida en parte.** Es cierto que no escribe en TrainingPeaks. Pero **sí escribe entrenos planificados estructurados en Garmin Connect**, COROS, Wahoo, Suunto y Zwift — es decir, es el puente al RELOJ, que es la mitad del problema que teníamos sin resolver. |
| "Terra es el ganador de la capa sensor" | **Matizada.** Terra sigue siendo la opción de cobertura máxima, pero su propia documentación admite que **no elimina la app nativa** para Apple Health / Health Connect. Y para llegar a Garmin hay una vía gratuita que no habíamos visto (intervals.icu). |
| "Garmin Training API está en hold [confirmar]" | **Confirmado y peor de lo que parecía**: el Garmin Connect Developer Program está **cerrado a altas nuevas desde ~marzo 2026** — formulario retirado, sin lista de espera, sin ETA. Y es **anterior** a la compra de TrainingPeaks (22-jul-2026): no son el mismo hecho. |
| "Strava se está cerrando en 2026 [confirmar]" | **Confirmado, y con tres cláusulas que nos apuntan directamente.** Ver §3 — es el hallazgo más incómodo de esta investigación. |

---

## 1. Capa PUSH — llevar el entreno al reloj

### 1.1 Garmin directo: cerrado

El Garmin Connect Developer Program no acepta solicitudes nuevas desde aproximadamente marzo de 2026 (confirmado por staff de Garmin en su foro oficial y por dos fuentes de prensa especializada independientes). Un desarrollador documenta en el foro una solicitud **rechazada sin notificación** y sin respuesta a los correos de seguimiento; otro apunta a que el acceso se concede a un número muy limitado de empresas grandes. La página del programa dice hoy *"Stay tuned for more updates on the program"*.

**Consecuencia**: por la puerta principal no se entra, y no depende de que redactemos mejor la solicitud.

### 1.2 intervals.icu: la puerta que sí está abierta

Es un partner **aprobado desde antes** del cierre, y eso lo convierte en nuestra vía:

- **Sube entrenos planificados estructurados a Garmin Connect** (y a COROS, Wahoo, Suunto, Zwift y algunos Amazfit). El atleta enlaza su cuenta una vez por OAuth y a partir de ahí se empuja sola la próxima semana de entrenos al calendario de Garmin y al reloj, con estructura y targets.
- **Su API es abierta, sin programa de partners**: `POST /api/v1/athlete/{id}/events` crea planificados en el calendario del atleta. OAuth para apps multiusuario (100 req/usuario/día, hasta 500 usuarios, máx. 50.000/día); API key personal 5.000/día.
- **Y la vuelta**: intervals.icu ya ingiere actividades de Garmin, COROS, Wahoo, Polar, Suunto, Strava y Zwift, y las expone por esa misma API.

**Una sola integración cubre las dos capas sin pedirle permiso a nadie.** Es, con diferencia, el mejor coste/beneficio del mapa.

Limitaciones conocidas (fuente: foro de intervals.icu y guías de terceros): empuja **una semana** por delante (limitado por los rate limits de Garmin); los descansos "hasta que la FC baje de X" se degradan a descanso por tiempo en el reloj, por limitación del formato FIT de Garmin; los modelos antiguos (Forerunner 235, Vivoactive 3) no aceptan estructurados.

### 1.3 Wahoo: acceso directo y self-service

La Cloud API de Wahoo es pública y está documentada: `POST /v1/plans` + `POST /v1/workouts` con scopes `plans_write` / `workouts_write` crean planes y entrenos estructurados en la biblioteca del atleta (el plan viaja como JSON en base64). Sus deportes incluyen **natación, piscina y aguas abiertas** — justo lo que el `.zwo` de TrainingPeaks no nos deja hacer. Sandbox sin pedir permiso (25 req/5 min), producción tras revisión (200 req/5 min).

Cubre solo a los atletas con Wahoo, pero es la única marca donde se puede empezar hoy sin puerta que llamar.

### 1.4 Tabla de la capa PUSH

| Destino | ¿Escribe planificados? | Natación | Acceso hoy | Veredicto |
|---|---|---|---|---|
| **intervals.icu → Garmin/COROS/Wahoo/Suunto/Zwift** | Sí, estructurados | **INCIERTO** (confirmado bici y carrera; nado sin confirmar) | API abierta, gratis | **La vía** |
| **Wahoo directo** | Sí (`plans_write`) | Sí, documentada | Sandbox self-service | Refuerzo útil |
| **Garmin directo** | Sí sobre el papel | Sí | **Cerrado desde ~mar-2026** | Descartado hoy |
| **Suunto directo** | Workout Upload API | — | Partner program, ≤2 semanas, gratis, solo empresas | Posible más adelante |
| **Polar directo** | No (solo lectura) | — | — | No aplica |
| **COROS directo** | Indicios de solo lectura | — | Solicitud opaca a api@coros.com | Descartado hoy |

---

## 2. Capa PULL — leer lo que hace el atleta

### 2.1 Por marca

| Fuente | ¿API de servidor? | Qué entrega | Acceso | Veredicto |
|---|---|---|---|---|
| **Polar** (AccessLink v4) | Sí, OAuth2 | Vueltas y zonas explícitas, FC muestra a muestra, PPI/HRV, sueño por fases, Nightly Recharge | **Self-service inmediato**, sin revisión humana ni requisito de empresa. 3.000 req/15 min | **El mejor punto de partida.** Ojo: su licencia prohíbe construir "un servicio similar o que compita con el ecosistema Polar" y exige atribución |
| **Suunto** (Cloud API) | Sí, OAuth2 | Streams (FC, r-r cruda, potencia) vía FIT, 80+ deportes, webhooks firmados | Partner program, revisión ≤2 semanas, gratis, **solo empresas** | Viable. Su FAQ oficial dice que **sueño "todavía no"** está soportado; sin HRV ni FC reposo |
| **Wahoo** | Sí, OAuth2 | Resumen + FIT descargable con muestras y vueltas. **Cero bienestar** | Registro + aprobación, sin plazo publicado | Viable, cobertura parcial |
| **COROS** | Sí, por solicitud | Indicios (su propio MCP) de que da resúmenes, **no** streams por segundo, vueltas ni potencia | api@coros.com, solo empresas, proceso opaco | Confirmar por escrito antes de invertir |
| **Garmin** | Sí sobre el papel — la más rica | Salud 24/7, HRV, sueño, FIT completos, push casi en tiempo real | **Cerrado a altas nuevas** | Descartado hoy |
| **Whoop** | Sí, OAuth2 web puro | Recovery, HRV, FC reposo, sueño por fases, strain, workouts | **Tope de 10 usuarios** hasta aprobación; esperas reales reportadas de 17 días a 5+ meses | Viable si se pide con margen |
| **Oura** | Sí, OAuth2 web puro | Sueño, readiness, HRV, SpO2, estrés, VO2max | **Tope de 10 usuarios** hasta aprobación. El atleta necesita **membresía de pago** | Viable, con dos avisos (ver §3.2) |

### 2.2 El muro de Apple y Google — confirmado sin matices

- **Apple Health / HealthKit**: nunca ha existido una API de servidor. Los datos viven en el dispositivo. Ni WWDC 2025 ni WWDC 2026 introducen nada parecido.
- **Google Fit REST**: **muere a finales de 2026**, con fuente oficial directa (*"End of 2026: Google Fit APIs will be fully deprecated"*). Desde el 1-may-2024 ya no admite desarrolladores nuevos.
- **Health Connect**, su sustituto, **hereda el problema**: es un almacén cifrado *on-device*, no algo que un backend remoto pueda consultar.
- **Los agregadores NO eliminan la app nativa** para estas dos fuentes. La documentación de Terra lo dice sin rodeos: *"Apple Health does not offer a Web API… you will need to use the Terra mobile SDK"*. Lo que aportan es el SDK ya hecho, no librarnos de la pieza nativa.

**Conclusión para nosotros, que somos web pura**: cualquier dato de iPhone/Android que no pase ya por Strava, Whoop, Oura o el reloj del atleta **exige escribir y mantener una app nativa mínima**. Un puente tipo Capacitor abarata el desarrollo, pero la pieza nativa no desaparece. Las exportaciones manuales (el XML gigante de Apple Health) solo sirven como onboarding puntual, nunca como sincronización.

---

## 3. Strava: nuestra única integración de hoy es ahora un riesgo

Es el hallazgo más incómodo, y conviene mirarlo de frente. Tres cambios simultáneos, todos verificados en el texto legal vigente:

### 3.1 Las tres cláusulas que nos apuntan

1. **"Solo al dueño" (§2.3)** — *"Strava Data provided by a specific Strava user may be displayed or disclosed in your Developer Application only to that user."* No hay ninguna excepción escrita para relaciones coach-atleta. Es decir: **enseñarle al entrenador los datos de Strava de su atleta choca de frente con la letra**. DC Rainmaker señaló exactamente por esto a Final Surge, Xert e intervals.icu como apps en riesgo.
2. **Prohibición de IA (§5.3)**, redactada muy amplia — cubre *"development, training, evaluation, or operation of any AI Application"* e incluye explícitamente *"ingestion into a context window or working memory"*. Leída literal, **alcanza a meter datos de Strava en el prompt de un LLM**, no solo a entrenar modelos. Afecta directamente al copiloto.
3. **Nada de apoyar competidores (§5.2)** — y Strava, tras comprar Runna (abr-2025), **vende planes de entrenamiento propios**. Somos, por definición del texto, un competidor.

Además, desde el **1-jun-2026** el programa se reestructura en dos tiers: el Standard exige que el desarrollador tenga **suscripción de Strava activa** (~$12/mes) y llega hasta 10 atletas auto-ampliables; por encima hace falta el Extended Tier, discrecional y **sin SLA de revisión** declarado. El 1-sep-2026 se deprecan endpoints y el 1-jun-2027 cambian tokens y URL base.

### 3.2 Contrapeso honesto

No he encontrado ningún caso documentado de una app de coaching expulsada por estas cláusulas. TrainingPeaks, que es el modelo coach-atleta a gran escala, sigue con su integración operativa. Y cuando un desarrollador preguntó **en el foro oficial de Strava** si usar sus datos como contexto de un LLM está permitido, **Strava no respondió** en tres semanas. O sea: ni ellos tienen una respuesta pública para nuestro caso de uso exacto.

Y en Whoop y Oura la restricción de compartir con terceros **sí tiene válvula de escape**: se permite con consentimiento explícito del usuario. Basta una pantalla de autorización del atleta hacia su entrenador. Oura, eso sí, tiene desde el 8-jun-2026 una **prohibición de IA explícita** aún más dura que la de Strava, y obliga a **borrar los datos en 72 horas** tras una solicitud de baja — eso es una decisión de ingeniería, no un detalle legal.

### 3.3 Qué implica

No es "hay que salir de Strava mañana". Es: **no construir nada crítico apoyado solo en Strava**, y especialmente no hacer pasar datos de Strava por el copiloto. La diversificación de fuentes deja de ser una mejora y pasa a ser una cobertura de riesgo.

---

## 4. Recomendación por horizonte

| | Capa PUSH (al reloj) | Capa PULL (del atleta) |
|---|---|---|
| **V1** | **intervals.icu** — una integración, gratis, sin gatekeeper, y llega a Garmin, COROS, Wahoo, Suunto y Zwift | **intervals.icu** otra vez (ya ingiere de todas) + **Polar** directo por lo barato que es entrar |
| **V2** | **Wahoo** directo (self-service, y soporta natación) | **Suunto** (≤2 semanas) y **Whoop/Oura** pidiendo la ampliación con meses de margen |
| **Vigilar** | Reapertura del programa de Garmin | Fechas de Strava: 1-sep-2026 y 1-jun-2027 |
| **No hacer** | Contar con Garmin directo | Prometer datos de Apple/Google sin app nativa |

---

## 5. Lo que sigue sin verificar

- **Los términos comerciales de la API de intervals.icu.** Es la pieza sobre la que descansa toda la recomendación y su página de condiciones dio 404 al leerla. Hay que confirmarlos antes de construir.
- **Natación en el push a Garmin vía intervals.icu.** Confirmado bici y carrera; el nado ni confirmado ni desmentido. Es justo nuestro punto débil histórico.
- **Riesgo de dependencia**: intervals.icu es gratuito y lo sostiene esencialmente una persona. Que sea *una* vía y no *la* vía.
- **Whoop e IA**: no encontré cláusula explícita ni permiso. Zona gris, no asumir.
- **COROS**: qué entrega de verdad su API REST de partners (distinta, quizá, de lo que expone su MCP).

## 6. Fuentes principales

**Push / dispositivos**: [Garmin Connect Developer Program](https://developer.garmin.com/gc-developer-program/) · [foro de Garmin, solicitud rechazada sin aviso](https://forums.garmin.com/developer/connect-iq/f/discussion/434542/garmin-connect-developer-program---access-request-rejected-without-notification) · [intervals.icu — subir planificados a Garmin Connect](https://forum.intervals.icu/t/upload-planned-workouts-to-garmin-connect/1521) · [intervals.icu — acceso a la API](https://forum.intervals.icu/t/api-access-to-intervals-icu/609) · [Wahoo Cloud API](https://cloud-api.wahooligan.com/) · [Suunto API Zone](https://apizone.suunto.com/)

**Pull / lectura**: [Polar AccessLink v4](https://www.polar.com/polar-api-v4/) · [Polar API License Agreement](https://www.polar.com/en/legal/polar-api-agreement) · [Wahoo developer portal](https://developers.wahooligan.com/cloud) · [Suunto FAQ](https://apizone.suunto.com/faq) · [COROS — solicitud de API](https://support.coros.com/hc/en-us/articles/17085887816340-Submit-an-API-Application) · [WHOOP for Developers](https://developer.whoop.com/docs/introduction/) · [Oura API and MCP Agreement](https://cloud.ouraring.com/legal/api-agreement)

**Strava**: [API Policy vigente](https://www.strava.com/legal/api_policy) · [Update to our Developer Program](https://communityhub.strava.com/insider-journal-9/an-update-to-our-developer-program-13428) · [rate limits](https://developers.strava.com/docs/rate-limits/) · [DC Rainmaker sobre los cambios](https://www.dcrainmaker.com/2024/11/stravas-changes-to-kill-off-apps.html) · [hilo sin respuesta sobre IA](https://communityhub.strava.com/developers-api-7/ai-inference-with-strava-data-is-it-prohibited-under-the-new-api-agreement-13256) · [Strava adquiere Runna](https://press.strava.com/articles/strava-to-acquire-runna-a-leading-running-training-app)

**Apple / Google**: [Google Fit REST (deprecación)](https://developers.google.com/fit/rest) · [Health Connect — FAQ de migración](https://developer.android.com/health-and-fitness/health-connect/migration/fit/faq) · [Terra — Apple HealthKit](https://tryterra.co/integrations/apple-health)

**Garmin ↔ TrainingPeaks**: [comunicado oficial de la adquisición](https://www.garmin.com/en-US/newsroom/press-release/corporate/garmin-acquires-trainingpeaks-and-trainheroic-leading-endurance-and-strength-training-platforms-for-athletes-and-coaches/)
