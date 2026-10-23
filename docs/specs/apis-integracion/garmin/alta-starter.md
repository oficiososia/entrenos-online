# Alta en Garmin Connect Developer Program — nivel Starter

> **Estado (23-oct-2026): borrador. NO enviado.** Lo envía y lo firma
> **oficiosos** (la entidad dueña de los repos y de la app); Miguel prepara.
> Todo lo marcado **[A RELLENAR POR OFICIOSOS]** lo decide o lo firma oficiosos.
> El diseño técnico de la integración está en [`diseno.md`](diseno.md).

## 0. Lo que hay que tener ANTES de enviar (bloqueante)

| # | Requisito | Estado hoy | Quién |
|---|---|---|---|
| 0.1 | **Web pública de la empresa** (campo obligatorio «Company Website URL») | Existe `https://oficios-os-ia.vercel.app` (repo `oficiososia/OficiosOsIA`, estático, landing de «automatización con IA para comercios, talleres y oficios»). **No habla de Entrenos.** Su dominio canónico `oficiososia.com` **no existe en DNS** (comprobado 23-oct: NXDOMAIN), y el correo `hola@oficiososia.com` que anuncia tampoco puede funcionar. | oficiosos |
| 0.2 | **Una página que presente el producto Entrenos** dentro de esa web (o enlazada desde ella) | No existe | oficiosos + Miguel |
| 0.3 | **Política de privacidad publicada** con AI Transparency Statement (§15.10) y sección Garmin | Existe `https://entrenos-atleta.vercel.app/privacidad` (pública, 200), pero sin Garmin ni IA con consentimiento. Borrador preparado en la rama `claude/garmin-privacidad` de `entrenos-atleta` | Miguel prepara, oficiosos aprueba y publica |
| 0.4 | **Razón social, NIF y domicilio** de quien firma | La propia web legal de oficiosos los tiene **entre corchetes** («[Razón social]», «[NIF]») | oficiosos |
| 0.5 | **Correo de contacto con dominio propio** (no Gmail) | `hola@oficiososia.com` no resuelve | oficiosos |
| 0.6 | **Términos de uso con el atleta** que incluyan la protección de Garmin (§5.3 del acuerdo) | La app del atleta no tiene términos propios; la del entrenador tiene `app/(legal)/terms` | Miguel prepara, oficiosos aprueba |

**Recomendación:** registrar `oficiososia.com` (el que la web ya da por suyo), apuntarlo a
Vercel, crear `hola@` o `dev@` en ese dominio y añadir `oficiososia.com/entrenos`
(una página: qué es, para entrenadores de triatlón, captura, enlace a la app y a la
privacidad). Un revisor de Garmin que abra una landing de fontaneros y talleres sin
rastro de deporte tiene motivos para dudar; un `*.vercel.app` y un Gmail restan.

## 1. El formulario, campo a campo

URL: <https://www.garmin.com/en-US/forms/StarterGarminConnectDeveloperAccess/>
(campos copiados del formulario vivo el 23-oct-2026; lleva reCAPTCHA invisible:
**lo envía una persona de oficiosos**, no un agente).

Texto de cabecera del formulario (resumen): es para empresas y organizaciones que
integran el programa en su producto; **«This request must be submitted by the
organization that owns, operates, or distributes the application»**. Quien quiera
sus propios datos debe usar la API Personal.

Las respuestas van en inglés (el formulario lo es); debajo de cada una, el porqué.

| Campo (obligatorio *) | Borrador de respuesta |
|---|---|
| **Company Name*** (≤100) | **[A RELLENAR POR OFICIOSOS]** razón social exacta, la misma que firmará el acuerdo |
| **Company Website URL*** | `https://oficiososia.com/entrenos` si se hace 0.1-0.2; si no, `https://oficios-os-ia.vercel.app` **[DECIDE OFICIOSOS]** |
| **Company Privacy Policy URL*** | `https://entrenos-atleta.vercel.app/privacidad` (o la que resulte si se mueve a dominio propio). Tiene que estar ya publicada con lo de la §3 de este documento |
| **Contact Name*** | **[A RELLENAR POR OFICIOSOS]** |
| **Job Title*** | **[A RELLENAR POR OFICIOSOS]** (p. ej. *Founder*, *Managing Director*) |
| **Email address*** | **[A RELLENAR POR OFICIOSOS]** — mejor de dominio propio (0.5). Es la dirección a la que Garmin redirige las dudas de los atletas (§3.2) |
| **Address*, City*, Country & Region*, Postal Code*** | **[A RELLENAR POR OFICIOSOS]** domicilio social; País: *Spain* |
| **What is your company's primary business service?*** | **Coaching & Training Programs** |
| **What industry do you serve?*** | **Personal Training & Coaching** (alternativa: *Fitness & Wellness*) |
| **Which APIs are you interested in?*** | ☑ **Activity API** · ☑ **Training API** · ☐ Health · ☐ Courses · ☐ Women's Health (ver nota) |
| **How many users do you expect … next 12 months?*** | **0-100** **[CONFIRMA OFICIOSOS]** |
| **Have you already been in contact with Garmin or a distributor?*** | **No** (salvo que alguien escribiera a `connect-support@developer.garmin.com` con el borrador de `../solicitud-acceso-api.md`: hoy consta como NO enviado) |
| If yes, name of your Garmin contact | — |

**Nota sobre qué APIs pedir.** Activity (lo que hace el atleta, con el .FIT) y Training
(los entrenos del entrenador al reloj) son el producto. **Health** (sueño, HRV, estrés)
sería útil para la forma del atleta, pero hoy la app no tiene dónde usarlo y pedirlo
amplía lo que hay que justificar, proteger y declarar; se puede pedir después.
**Women's Health**: la app ya tiene seguimiento del ciclo menstrual opcional, pero es
dato de salud de categoría especial; no pedirlo en el alta. **Courses**: sin uso hoy
(las rutas adaptadas están en fase de investigación).

### 1.1 «Provide a brief overview of your application, the user experience and how the APIs will be used.»*

> Entrenos is a training-planning platform for triathlon coaches, made of two web
> apps: a coach app, where a professional coach designs each athlete's season
> (periodization, structured swim/bike/run/strength sessions), and an athlete app
> (installable PWA) where each athlete sees the sessions assigned by their coach,
> records how they went and talks to the coach.
>
> Each athlete decides whether to connect their own Garmin Connect account from the
> athlete app (OAuth 2.0 PKCE). Nothing is connected by the coach on the athlete's
> behalf.
>
> - **Training API:** the structured workouts the coach plans (swim, bike, run, with
>   their steps and pace/power/heart-rate targets) are sent to the athlete's Garmin
>   Connect calendar so they sync to the watch. Before the first transfer the athlete
>   sees a clear notice of what will be sent to Garmin, with a link to Garmin's privacy
>   policy, and gives express consent.
> - **Activity API:** completed activities (summary and the original .FIT) are pushed
>   to us so the coach can compare planned vs. done, compute training load and adapt
>   the next sessions. The data is shown only to the athlete and to their own coach
>   inside our apps, with Garmin attribution.
>
> We do not redistribute Garmin data through any API, do not sell it and do not use
> it for advertising. The athlete can disconnect at any time from the app's settings;
> we then stop receiving data and delete what came from Garmin on request.

### 1.2 «Describe the business model for the products or services using this API access.»*

**[DECIDE OFICIOSOS]** — hay que decirlo tal cual es. Borrador para el caso más probable
(herramienta que oficiosos da a entrenadores, el atleta no paga):

> Entrenos is a software service operated by [Company Name] for professional
> triathlon coaches. The coach [pays a subscription / is provided the tool under a
> service agreement — CHOOSE ONE]. Athletes use the athlete app at no cost as part of
> their coaching relationship. There is no advertising and no sale of data. Garmin
> data is used only to deliver the coach's plan to the athlete's watch and to give the
> coach feedback on the athlete's completed training.

⚠ **§5.2(e) del acuerdo** prohíbe «derive income from the use or provision of the API»
sin permiso escrito de Garmin. Cobrar al entrenador por la herramienta en general no
es lo mismo que cobrar por el acceso a la API, pero si hay un plan de pago que se
distinga por «sincroniza con Garmin», conviene decirlo aquí y no después.

### 1.3 «Please identify any third-party services, including analytics, machine learning or AI platforms, that will process, analyze or store Garmin device-sourced data.»*

Este campo y la §4.1 del acuerdo van juntos: la licencia es **«non-sublicensable
(except to subcontractors approved by Garmin)»**. Lo que se ponga aquí es, en la
práctica, la lista de subcontratistas que Garmin aprueba. **Que no falte ninguno.**

**Censo del código (23-oct-2026, los dos repos).** Solo cuentan los que tocarían un
dato venido de Garmin; el resto de terceros de la app (BRouter, IDEE, ExerciseDB,
Overpass…) reciben coordenadas que pone el atleta o nada personal.

| Tercero | Qué haría con datos de Garmin | Dónde está en el código | Va en el formulario |
|---|---|---|---|
| **Supabase** (región UE, proyecto `nlxoxzvtykvjuzbwkubs`) | **Almacena** todo: actividades, .FIT crudo (Storage), tokens | `lib/supabase/*` en las dos apps | Sí |
| **Vercel** (funciones en `dub1`, Dublín) | **Procesa**: recibe el push, parsea el .FIT, sirve las pantallas | `vercel.json` de las dos apps | Sí |
| **OpenAI** (API; único LLM cableado) | **Analiza**: el copiloto recibe el contexto del atleta, que incluye lo hecho (actividades resumidas, carga). Modelos `gpt-5`, `gpt-5-mini`, `gpt-4.1-mini`, `gpt-5-nano` | `lib/ai/model-config.ts:128-210` (Anthropic declarado pero sin cablear) | **Sí, y es el punto de la §15.10** |
| **Open-Meteo** | Recibe **la coordenada y la fecha** de inicio de cada actividad para anotarle el tiempo que hizo | `entrenos-atleta/lib/meteo/open-meteo.ts`, llamado desde `lib/strava/webhook.ts` | Sí (o no llamarlo para lo de Garmin) |
| **Teselas OSM / CARTO** | El navegador pide las teselas de la zona donde se pinta la ruta | `components/strava/activity-map.tsx:79-81` | Sí, de una línea |

Lo que **no** debe tocar datos de Garmin, y el diseño lo impide (`diseno.md` §4.4):

- **El endpoint MCP de la app del entrenador** (`app/api/mcp/route.ts`): da roster, ficha,
  plan y catálogo a un cliente externo (Claude Code u otro agente). Si algún día da
  actividades, sería **dar datos de Garmin a un tercero por API** (§5.2(o)). Regla: lo de
  Garmin se excluye de ese endpoint.
- **intervals.icu** y **Strava**: nada de Garmin se reenvía a ellos.
- **Vercel AI Gateway**: hoy solo transcribe la voz del entrenador; no ve datos de Garmin.
- **Vercel Web Analytics** (solo app del entrenador): mide navegación, no datos de Garmin.

Borrador de respuesta:

> All Garmin device-sourced data is stored and processed only within our own
> infrastructure providers, acting as our processors:
>
> - **Supabase** (database, file storage and authentication; EU region) — stores the
>   activity summaries, the original .FIT files and the OAuth tokens.
> - **Vercel** (hosting and serverless functions; EU region, Dublin) — receives Garmin's
>   push notifications and runs our apps.
> - **OpenAI API** (AI platform) — our coaching assistant may receive a summary of the
>   athlete's completed training (e.g. duration, distance, load, heart rate/power
>   averages) to help the coach review and adapt the plan. This happens **only if the
>   athlete has given separate, explicit and revocable consent** for AI processing, as
>   stated in our AI Transparency Statement. Data is sent through the API under
>   OpenAI's API terms (not used to train their models); we do not train any model with
>   Garmin data.
> - **Open-Meteo** (weather API) — receives only the start coordinates and date of an
>   activity to annotate the weather conditions; no identity is sent.
>
> No analytics platform processes Garmin data. Garmin data is never shared with other
> third parties or exposed through any API.

**[DECIDE OFICIOSOS]**: (a) si se acepta declarar OpenAI (la alternativa es excluir lo de
Garmin del copiloto, y entonces el copiloto pierde lo hecho de esos atletas); (b) si se
mantiene Open-Meteo para las actividades de Garmin o se quita para acortar la lista.

## 2. El acuerdo FRM-0952 — checklist de lo que nos obliga

Fuente: PDF público «Garmin Connect Developer Program Agreement», FRM-0952 Rev. B
(<https://www8.garmin.com/en-US/GARMINCONNECTDEVELOPERPROGRAMAGREEMENT/GARMINCONNECTDEVELOPERPROGRAMAGREEMENT_EN.pdf>,
metadatos de 3-mar-2026). **Ojo:** ese PDF es la versión con **Garmin China Shanghai RHQ**
como contraparte, ley china (§16.11) y arbitraje en Nueva York (§16.10), más un
Anexo A de transferencia internacional chino. La versión que se acepte en el portal
tras el alta puede ser otra (la revisión del 9-oct vive tras login): **leerla entera
antes de pulsar «I agree»** y comparar con esta lista.

Se acepta con una casilla y un botón (preámbulo): quien lo acepte **declara que puede
obligar a la empresa**. → **[LO ACEPTA OFICIOSOS]**, no Miguel.

| § | Qué exige | Cómo lo cumplimos | Estado |
|---|---|---|---|
| 4.1 | Licencia no sublicenciable **salvo subcontratistas aprobados por Garmin**; datos solo para uso interno, mostrarlos en nuestras apps y **con el consentimiento de cada usuario** | Lista de subprocesadores en 1.3; consentimiento al conectar (diseño §3) | Diseñado |
| 4.2 | Garmin puede pedir revisar la app antes de publicarla | Tener un entorno de preview y una cuenta de prueba listos | Pendiente |
| 4.5 | Si mandamos datos A Garmin (Training API sube entrenos): **aviso visible** de qué se envía y para qué + enlace a <https://www.garmin.com/privacy/connect> + **consentimiento expreso** | Pantalla de conexión, ver diseño §3.2 | Diseñado |
| 4.6 | Lo que enviamos a Garmin (los entrenos) Garmin lo puede usar libremente | Avisarlo al **entrenador** (son sus sesiones, su know-how) **[DECIDE OFICIOSOS si es aceptable]** | ⚠ Decisión |
| 5.1(a) | Seguir las Application Requirements (guías de UX) que publique Garmin | Leerlas al recibir el acceso | Pendiente |
| 5.1(f) | Programa de seguridad «no menos riguroso que las prácticas del sector» | RLS en Supabase, tokens cifrados, mínimo privilegio (diseño §2.4) | Parcial |
| 5.1(g)(h) | **Avisar en 24 h** a `security@garmin.com` y al +1 913.440.3500 de vulnerabilidades que afecten a Garmin y de cualquier brecha de datos personales | Procedimiento de incidentes de una página **[A RELLENAR POR OFICIOSOS: quién avisa]** | ⚠ Pendiente |
| 5.2(e) | No cobrar por la API ni derivar ingresos de ella sin permiso | Ver nota en 1.2 | ⚠ Decisión |
| 5.2(o) | **No redistribuir** la API ni sus datos a terceros; **no** crear una API que dé datos de usuario a terceros | Nada de Garmin sale por API; no se reenvía a intervals.icu ni a Strava | Diseñado |
| 5.2(t) | No usar la API para **competir con Garmin**, ni anunciar productos que compitan | Garmin es dueña de **TrainingPeaks** (22-jul-2026). Entrenos es una herramienta de planificación para entrenadores: **es exactamente el terreno de TrainingPeaks.** Riesgo real de rechazo o rescisión | ⚠ Riesgo |
| 5.3 | Vigilar abusos, darle al usuario un canal para denunciarlos, y **un acuerdo escrito con cada usuario final** con protecciones para Garmin al menos tan fuertes como las de este acuerdo | Términos de uso del atleta (0.6) con cláusula Garmin | ⚠ Pendiente |
| 6.1-6.3 | Licencia de marca: logos y nombres de Garmin solo según las guías <https://developer.garmin.com/brand-guidelines/overview/>, sin deformarlos | Diseño §7 | Diseñado |
| 6.4 | **Atribución** en toda visualización de datos de dispositivo Garmin | Diseño §7 | Diseñado |
| 6.5 | Si Garmin ve un incumplimiento de marca: 14 días para corregir, otros 14 y suspende | — | — |
| 6.6 | **30 días naturales de aviso previo** a `connect-support@developer.garmin.com`, con maquetas, antes de lanzar cualquier pantalla o formato nuevo con marca Garmin o con datos que exijan atribución | Calendario del diseño §8 (la fase 2 no sale hasta 30 días después del aviso) | Diseñado |
| 7.1 | Garmin puede usar **nuestro** nombre y logo para identificarnos como colaborador | **[DECIDE OFICIOSOS]** qué logo se da | Decisión |
| 8.4 | **Nada de notas de prensa ni anuncios públicos** sobre Garmin o este acuerdo sin permiso escrito | No anunciar «integrado con Garmin» fuera de la app sin permiso | Regla |
| 9.2 / 10.1 | Garmin puede rescindir con 30 días y **empezar a cobrar con 30 días** de aviso | Plan B (intervals.icu, .FIT descargable) se mantiene | Asumido |
| 9.5 | Al terminar, **destruir** las copias de la API y sus marcas | Botón de apagado global (diseño §6.3) | Diseñado |
| 15.4 | Aviso de privacidad visible **antes** de recoger datos; consentimiento y **retirada fácil**; atender acceso, rectificación, supresión, oposición, limitación y portabilidad | Privacidad + diseño §3 y §6 | Borrador |
| 15.5 | No vender datos personales | Ya en la política | ✔ |
| 15.7 | Dar a Garmin, si lo pide, información para comprobar el cumplimiento **incluido el de transparencia de IA**; avisar si nos investiga un regulador | Mantener este documento y el registro de consentimientos | Diseñado |
| 15.8 | **Nunca pedir las credenciales de Garmin** del usuario ni montar otro sistema de autorización | Solo OAuth2 PKCE oficial (descarta los MCP y librerías de login no oficial) | ✔ |
| 15.10 | **AI Transparency Statement** visible en la política de privacidad si los datos los procesa o entrena una IA: (a) naturaleza y fin del uso; (b) **consentimiento explícito previo**, retirada fácil en cualquier momento, y mantenerla al día | Política (rama `claude/garmin-privacidad`) + consentimiento de IA separado (diseño §3.3) | Borrador |
| 16.8 | Notificaciones por correo electrónico a la dirección de la cuenta | Que ese buzón lo lea alguien | Pendiente |
| 16.9 | No se puede ceder el acuerdo sin permiso (cambio de dueño, fusión) | Tenerlo en cuenta si la app cambia de manos otra vez | Nota |

## 3. Lo que tiene que decir la política de privacidad (resumen)

El borrador está en `entrenos-atleta/app/privacidad/page.tsx` (rama
`claude/garmin-privacidad`). Lo que Garmin va a buscar en ella:

1. Que Garmin aparece como **fuente** de datos que el atleta conecta, qué datos y para qué.
2. La **declaración de transparencia de IA** (§15.10): qué hace la IA con los datos,
   qué proveedor, que **no** entrena modelos, y que se pide **consentimiento explícito,
   aparte y revocable** antes de que ningún dato de Garmin entre en la IA.
3. Que los entrenos que el atleta acepta se **envían** a Garmin, con enlace a la
   política de Garmin (§4.5).
4. Desconexión y borrado de lo que vino de Garmin.
5. Atribución: los datos de Garmin se muestran como tales.
6. Que **no** se redistribuyen a terceros.

## 4. Después del alta (no ahora)

- Leer la documentación técnica de Activity y Training API (solo accesible tras el alta)
  y contrastarla con [`diseno.md`](diseno.md): **hay supuestos marcados [VERIFICAR]**.
- Registrar las URLs de callback y de push (diseño §1-§2) en el portal.
- Aviso de 30 días (§6.6) con las maquetas de las pantallas con marca.
- Pedir permiso escrito para cualquier comunicación pública (§8.4).
