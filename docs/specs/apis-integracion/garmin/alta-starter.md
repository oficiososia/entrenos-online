# Alta en Garmin Connect Developer Program — nivel Starter

> **Estado (24-oct-2026): borrador. NO enviado.** Lo envían y lo firman **los dos
> co-titulares de la plataforma** (personas físicas con la marca OficiosOsIA; no hay
> empresa, ver `docs/legal/README.md`), sin ánimo de lucro. Correo de todo:
> **`oficiososia@gmail.com`**. Miguel prepara. Lo marcado **[A RELLENAR POR OFICIOSOS]**
> lo deciden o lo firman los titulares.
> El diseño técnico de la integración está en [`diseno.md`](diseno.md).

## 0. Lista de verificación previa al envío

> Decisión del dueño (23-oct-2026): **se envía cuando TODO esto esté en verde**, para
> que no nos tiren atrás. Un rechazo no tiene recurso conocido y no sabemos si se
> puede volver a pedir. Cada fila es algo que un revisor de Garmin puede abrir,
> buscar o contrastar con el formulario.
>
> ✅ hecho · 🟡 preparado en una rama local, falta publicarlo · ❌ falta

### 0.1 La empresa se puede comprobar

| ✔ | Qué mira el revisor | Estado (23-oct) | Falta | Quién |
|---|---|---|---|---|
| ✅ | **Web que resuelve** | Decidido el 24-oct: **sin dominio propio**. La web es `https://oficios-os-ia.vercel.app` y la del producto `https://oficios-os-ia.vercel.app/entrenos`; `oficiososia.com` desaparece de todo (no existe) | — | — |
| ✅ | **Correo** que responde | **`oficiososia@gmail.com`** en web, política, términos y altas (24-oct). Un Gmail resta algo ante un revisor, pero un correo que rebota resta más | Que alguien lo lea: Garmin redirige ahí dudas de atletas (§3.2) y manda ahí sus avisos (§16.8) | titulares |
| ❌ | **Quiénes son los titulares**, con los **mismos nombres** en formulario, web legal, política y términos | **Dos personas físicas co-titulares** con la marca OficiosOsIA (24-oct). Los nombres van en UN sitio de la app (`entrenos-atleta/lib/legal/titular.ts`) y en `site/legal.html` de la web (rama `claude/legal-cotitulares`, sin publicar) | Los dos nombres, los dos NIF (solo en el aviso legal de la web), domicilio y ciudad; y el nombre del entrenador | titulares |
| ❌ | **La web no es una plantilla** | `legal.html` (publicado) muestra «Plantilla orientativa…» y huecos; la versión con dos co-titulares los reduce a nombres, NIF, domicilio y ciudad. La portada tiene la sección de equipo con «[Nombre y apellidos]» y «[cargo]» | Rellenar y publicar `legal.html`; rellenar el equipo de la portada | titulares |
| 🟡 | **Página del producto** en la web | `https://oficios-os-ia.vercel.app/entrenos`: qué es, cómo funciona, **conexiones** (intervals.icu, que autoriza el atleta, y el histórico de TrainingPeaks que importa el entrenador; Garmin no se nombra, §8.4), datos y resumen en inglés; enlazada desde el pie de la portada | Fusionar el PR oficiososia/OficiosOsIA#1 y comprobar que responde (hoy 404) | titulares |

### 0.2 Lo legal del producto está publicado

| ✔ | Qué mira el revisor | Estado (23-oct) | Falta | Quién |
|---|---|---|---|---|
| 🟡 | **Política de privacidad** pública con Garmin como fuente y destino, enlace a la de Garmin Connect (§4.5) y no redistribución (§5.2(o)) | Borrador en `entrenos-atleta`, rama `claude/garmin-privacidad`. **Un solo texto** para las dos apps: `/privacy` del entrenador redirige ahí (rama `claude/priceless-jemison-b633ff`) | Que oficiosos lo apruebe; poner la fecha; publicar | Miguel / oficiosos |
| 🟡 | **AI Transparency Statement** visible (§15.10): qué hace la IA, con qué proveedor, que no entrena modelos, consentimiento explícito, previo y revocable | Sección 5 del borrador | Igual que la fila anterior | Miguel / oficiosos |
| 🟡 | **Quién opera la app** coincide con quien pide el alta | La política y los términos nombran al entrenador (responsable) y a los dos titulares (encargados, sin ánimo de lucro) desde `lib/legal/titular.ts` | Rellenar los corchetes de `titular.ts` | titulares |
| 🟡 | **Papeles internos del RGPD** (Garmin no los pide, la ley sí): contrato de encargo, registro de actividades, evaluación de impacto, DPA de proveedores, procedimiento de brechas | Borradores en `docs/legal/` | Firmar el contrato con el entrenador; aceptar los DPA de Supabase, Vercel y OpenAI; revisión del asesor | dueño |
| ✅ | **Contacto de privacidad** | `oficiososia@gmail.com` (`CONTACTO_DATOS`); el consentimiento de salud sube a la versión `salud-2026-10-24.1` porque su texto lleva el correo | — | — |
| 🟡 | **Términos de uso** con las protecciones de Garmin (§5.3: «a written agreement with each End User… at least as protective») y canal de abusos | `entrenos-atleta/app/terminos` (rama `claude/garmin-privacidad`), con la sección 7 «Garmin»; `/terms` del entrenador redirige. Falta la casilla de aceptación en el alta (`docs/legal/consentimientos.md`), que hace falta **antes de abrir la conexión**, no para pedir el alta | Revisión del asesor y publicar | dueño |

### 0.3 Lo que se responde está decidido

| ✔ | Punto | Estado (23-oct) |
|---|---|---|
| ✅ | APIs que se piden | **Activity + Training** (decidido). Health, Women's Health y Courses, no |
| ✅ | Terceros que tocan datos de Garmin | **Supabase, Vercel, OpenAI** (con consentimiento aparte y revocable). **Open-Meteo fuera** para las actividades de Garmin (decidido): ver 1.3 |
| ✅ | Consentimientos | Tabla única `consentimientos` (diseño, sin migrar): `diseno.md` §3 |
| ✅ | **Modelo de negocio** (§5.2(e): no derivar ingresos de la API sin permiso) | **Sin ánimo de lucro, gratuito** (dicho por el dueño, 23-oct). Respuesta en 1.2 |
| ❌ | **Usuarios en 12 meses** | Propuesto `0-100`; que oficiosos confirme cuántos atletas tiene el entrenador y cuántos espera |
| ✅ | **Cómo se presenta la competencia con TrainingPeaks** (§5.2(t)) | Ver 0.4 |

### 0.4 El riesgo de competencia (§5.2(t)) y cómo presentarlo

El acuerdo prohíbe usar la API **«to compete with Garmin»**, y Garmin es dueña de
TrainingPeaks desde el 22-jul-2026. Entrenos es una herramienta de planificación para
entrenadores: el mismo terreno. No se puede esconder (el revisor abrirá la página del
producto) ni conviene: si nos aprueban con una descripción ambigua y luego lo ven, la
retirada es peor que el rechazo (misma conclusión que `../solicitud-acceso-api.md`).
Cómo contarlo, todo verdad:

1. **Qué somos**: la herramienta de **un** entrenador profesional y de sus atletas
   para aplicar **su propio método** (su biblioteca, sus zonas, su periodización). No
   es una plataforma abierta, ni un mercado de planes, ni un registro de actividades
   para el público. Escala: decenas de atletas (`0-100`).
2. **Qué aporta a Garmin**: cada entreno que planifica el entrenador **acaba en un
   reloj Garmin** y cada sesión se graba con él. Más uso de sus dispositivos y de
   Garmin Connect, no menos.
3. **Qué no hacemos**: no exportamos ni redistribuimos datos de Garmin, no
   anunciamos productos de otros fabricantes dentro de la app y no animamos al atleta
   a dejar Garmin Connect.
4. **Qué no decimos**: no nombrar TrainingPeaks ni compararnos; no presentarlo como
   «alternativa a» nada.

Lo que sí puede cambiar el resultado está fuera de nuestro texto: si Garmin decide que
cualquier planificador compite, rechazará igual. El plan B (intervals.icu y el `.fit`
descargable) no se toca.

### 0.5 El día del envío

- [ ] Todo lo de 0.1-0.3 en ✅.
- [ ] Abrir la web, la página `/entrenos` y la política **en una ventana privada**, sin
      sesión, desde fuera: que carguen y que coincidan nombre, correo y producto.
- [ ] Copiar las respuestas de §1 (inglés), con los corchetes resueltos.
- [ ] Lo envía una persona de oficiosos (reCAPTCHA) desde el correo de dominio.
- [ ] Anotar aquí la fecha de envío y a qué correo llega la respuesta.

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
| **Company Name*** (≤100) | `OficiosOsIA ([Nombre y apellidos 1] y [Nombre y apellidos 2])`: los dos co-titulares de `lib/legal/titular.ts`; acepta el acuerdo uno de ellos en nombre de los dos |
| **Company Website URL*** | `https://oficios-os-ia.vercel.app/entrenos` (decidido 24-oct) |
| **Company Privacy Policy URL*** | `https://entrenos-atleta.vercel.app/privacidad` (o la que resulte si se mueve a dominio propio). Tiene que estar ya publicada con lo de la §3 de este documento |
| **Contact Name*** | **[A RELLENAR POR OFICIOSOS]** |
| **Job Title*** | **[A RELLENAR POR OFICIOSOS]** (p. ej. *Founder*, *Managing Director*) |
| **Email address*** | **[A RELLENAR POR OFICIOSOS]** — `oficiososia@gmail.com`. Es la dirección a la que Garmin redirige las dudas de los atletas (§3.2) |
| **Address*, City*, Country & Region*, Postal Code*** | **[A RELLENAR POR OFICIOSOS]** domicilio social; País: *Spain* |
| **What is your company's primary business service?*** | **Coaching & Training Programs** |
| **What industry do you serve?*** | **Personal Training & Coaching** (alternativa: *Fitness & Wellness*) |
| **Which APIs are you interested in?*** | ☑ **Activity API** · ☑ **Training API** · ☐ Health · ☐ Courses · ☐ Women's Health (decidido 23-oct; ver nota) |
| **How many users do you expect … next 12 months?*** | **0-100** (propuesto; lo confirma oficiosos, 0.3) |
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

Decidido el 23-oct: **sin ánimo de lucro**. Respuesta:

> Entrenos is currently a non-commercial project: it is provided free of charge to one
> professional triathlon coach and their athletes. There is no subscription, no
> advertising, no sale of data and no revenue of any kind derived from the platform or
> from the Garmin APIs. Garmin data is used only to deliver the coach's plan to the
> athlete's watch and to give the coach feedback on the athlete's completed training.
> Should we ever plan to charge for the service, we will inform Garmin and request
> any permission required under the agreement before doing so.

Cumple **§5.2(e)** (no derivar ingresos de la API sin permiso escrito). Si algún día se
cobra: avisar a Garmin antes, cambiar los términos y, probablemente, la forma jurídica
de los titulares (y ceder el acuerdo con su permiso, §16.9).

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
| **Teselas OSM / CARTO** | Hoy solo pintan el mapa de rutas (`components/rutas/mapa-bucle.tsx`): el mapa de cada actividad se fue con Strava. Si se vuelve a pintar la ruta de una actividad de Garmin, el navegador pedirá las teselas de esa zona, sin mandarles ningún dato | — | Sí, de una línea, para que no lo encuentren ellos |

Lo que **no** debe tocar datos de Garmin, y el diseño lo impide (`diseno.md` §4.4):

- **El endpoint MCP de la app del entrenador** (`app/api/mcp/route.ts`): da roster, ficha,
  plan y catálogo a un cliente externo (Claude Code u otro agente). Si algún día da
  actividades, sería **dar datos de Garmin a un tercero por API** (§5.2(o)). Regla: lo de
  Garmin se excluye de ese endpoint.
- **intervals.icu**: nada de Garmin se le reenvía. (Strava salió del producto el 24-oct.)
- **Vercel AI Gateway**: hoy solo transcribe la voz del entrenador; no ve datos de Garmin.
- **Vercel Web Analytics** (solo app del entrenador): mide navegación, no datos de Garmin.
- **Open-Meteo**: la app lo usa para el ajuste por calor y el viento de las rutas, con
  coordenadas que da el atleta. **Decidido (23-oct): no se le llama con las actividades
  de Garmin**, para no sumar un tercero más a la lista (`diseno.md` §2.3).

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
> - Map tiles (OpenStreetMap / CARTO) are requested by the viewer's browser for the
>   area being displayed; no Garmin data is sent to them.
>
> No analytics platform processes Garmin data. Garmin data is never shared with other
> third parties or exposed through any API.

Decidido el 23-oct: **OpenAI se declara**, con consentimiento aparte, explícito y
revocable; **Open-Meteo queda fuera** para lo de Garmin.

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
| 5.2(e) | No cobrar por la API ni derivar ingresos de ella sin permiso | Sin ánimo de lucro (1.2) | ✔ |
| 5.2(o) | **No redistribuir** la API ni sus datos a terceros; **no** crear una API que dé datos de usuario a terceros | Nada de Garmin sale por API; no se reenvía a intervals.icu | Diseñado |
| 5.2(t) | No usar la API para **competir con Garmin**, ni anunciar productos que compitan | Garmin es dueña de **TrainingPeaks** (22-jul-2026). Entrenos es una herramienta de planificación para entrenadores: **es exactamente el terreno de TrainingPeaks.** Riesgo real de rechazo o rescisión | ⚠ Riesgo |
| 5.3 | Vigilar abusos, darle al usuario un canal para denunciarlos, y **un acuerdo escrito con cada usuario final** con protecciones para Garmin al menos tan fuertes como las de este acuerdo | Términos de uso del atleta (0.2) con cláusula Garmin | ⚠ Pendiente |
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
