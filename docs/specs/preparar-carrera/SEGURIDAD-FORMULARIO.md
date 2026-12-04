# Seguridad del formulario público de «Preparar carrera»

Auditoría del 28-nov-2026, fase 1: solo lectura y pruebas en local, sin cambiar código.
Hace falta el formulario sin cuenta de Nexo (`entrenos-atleta`) y sus RPC
(`supabase/migrations/20261127100000_preparar_carrera.sql`), más el chat de la carrera
(`app/api/chat-carrera/route.ts` y `20261128120000_chat_carrera.sql`) pensando en el
**chat por ficha** que viene.

**Estado en producción** (lectura por el MCP, 28-nov): `formulario_publico_activo = 0`.
No hay secreto `preparar_carrera` en `private.webhook_secrets`, así que todas las RPC
fallan cerradas. Hay 0 peticiones y la migración del chat **no** está aplicada. **Nada de
lo de abajo se puede explotar hoy.** Todo hay que cerrarlo **antes de encender** la página.

**Cómo se probó.** Con un script sobre PGlite que ejecuta la migración real con el mismo
esquema mínimo que `migracion-preparar-carrera.test.ts` (pruebas A1 a A6). Con
`anti-bots.ts` ejecutado tal cual en Node. El resto, leyendo el código. El script queda
fuera del repo, en el scratchpad de la sesión (`ataques/pglite-ataques.mjs`). En la fase 2
cada prueba pasa a ser un test que falla antes del arreglo y pasa después.

---

## 1. Ataque → prueba → resultado → arreglo

Severidad: **Alta** = cualquiera tira o abusa del servicio con poco esfuerzo · **Media** =
fuga de datos personales o barrera saltable · **Baja** = defensa en profundidad · **OK** =
probado y aguanta.

| # | Ataque | Cómo se probó | Resultado | Arreglo propuesto | Severidad |
|---|---|---|---|---|---|
| S-01 | **Una sola IP tira el formulario para todos.** `informe_publico_solicitar` suma **todos** los contadores en cada envío, también los rechazados («quien insiste no gana nada»). Así, el tope GLOBAL (100/h, 300/día) cuenta la basura que el tope por IP ya está parando. | PGlite A1: 120 envíos con correo no válido desde **una** huella de IP, y después una persona real desde **otra** IP. | El atacante recibe `demasiadas`, y **la persona legítima también** (`global_hora` = 121). Con 300 envíos, el formulario queda cerrado **todo el día**. Coste para el atacante: un bucle de `curl` contra la server action. | Contar en cascada y cortar en el primero que se pase: (1) validar la forma barata (correo, tramo, carrera); (2) `ip_hora` / `ip_dia`; (3) `email_dia`; (4) el **global solo para peticiones válidas que pasaron 2 y 3**. Que `max_global_dia` (el tope de gasto, F-04) cuente **informes confirmados** en `informe_publico_confirmar`, no peticiones. Migración nueva con `create or replace` de la RPC. Test: A1 dentro de `migracion-preparar-carrera.test.ts`. | **Alta** |
| S-02 | **El tiempo mínimo de relleno se falsifica.** `abierto_en` viaja en claro en el formulario y el servidor se lo cree. Además, la server action se llama directamente (POST con la cabecera `Next-Action`) sin cargar la página. | `pareceUnBot` ejecutado en Node. | `abierto_en = ahora − 10 s` con 0 ms reales → `null` (pasa). `abierto_en = 1` → pasa: no hay caducidad. El campo trampa solo para bots que rellenan todo. | Firmar la hora: `t.HMAC(secreto, "abierto:" + clave + ":" + t)`. Rechazar la firma mala, un `t` futuro o más de 2 h. Y el proveedor anti-bots (§2), que es lo que de verdad para una llamada directa. Test unitario en `anti-bots.test.ts`. | **Media** |
| S-03 | **Saber si una persona prepara una carrera** (enumeración). Si el correo ya tiene un informe **confirmado** de esa carrera, la pantalla dice «Ya pediste un informe para esta carrera». Si no, va a `/enviado`. | PGlite A2: el mismo correo con y sin petición confirmada. | `ya_pedida` frente a `ok`: con el correo de alguien se sabe que corre **esa** carrera y que pidió el informe a **este** entrenador. Es un dato personal (RGPD 5.1.f). | Misma salida siempre (`/enviado`). Si es `ya_pedida`, se **manda a ese correo** su enlace personal (`peticion_informe_nueva_ficha`) dentro del tope `email_dia`, y en pantalla no se dice nada. Test: la acción redirige igual en los dos casos. | **Media** |
| S-04 | **El límite por IP se salta con IPv6.** `huellaDeIp` hace el HMAC de la dirección **entera**. Una conexión doméstica o un servidor barato tiene una /64 (2^64 direcciones). | Réplica literal de `huellaDeIp` con 3 direcciones de la misma /64. | 3 huellas distintas: cada envío estrena límite. | Antes del HMAC: IPv6 → prefijo /64 y `::ffff:a.b.c.d` → IPv4. Leer `x-vercel-forwarded-for` (o `ipAddress()` de `@vercel/functions`). Sin IP, **rechazar** en vez de usar `0.0.0.0`. Test unitario de la normalización. | **Media** |
| S-05 | **Proxies y la cabecera de IP.** | Lectura de `ipDeLaPeticion` y de la documentación de Vercel. | En Vercel **no** se puede falsificar: Vercel sobrescribe `X-Forwarded-For` y no reenvía IP externas ([request headers](https://vercel.com/docs/headers/request-headers)). Si un día se pone un proxy delante (Cloudflare), `x-forwarded-for` pasaría a ser la IP del proxy: todos compartirían una huella y S-01 empeoraría. Cloudflare tiene «Verified Proxy Lite» automático con `CF-Connecting-IP` ([reverse proxy](https://vercel.com/docs/security/reverse-proxy)). | El mismo arreglo de S-04 (`x-vercel-forwarded-for`). No poner proxy delante (§3). | **Baja** |
| S-06 | **Gasto: correos e IA.** | Lectura de `acciones.ts`, `redactar-con-ia.ts` y las RPC. | **Correo**: hoy no hay proveedor (consola). Cuando lo haya, cualquiera manda hasta `max_global_dia` correos de confirmación al día a **direcciones de terceros** (3 al día cada una). Eso quema la reputación del dominio y la cuota gratuita del proveedor: el día del ataque, la gente real no recibe nada. **IA**: una llamada por **confirmación** (como mucho 3.000 tokens de salida y 45 s). Para gastar hace falta leer los buzones (un dominio con buzón comodín basta), y con S-01 arreglado el techo es el tope diario de informes. | S-01 + §2 (anti-bots) + el límite de gasto en el panel de OpenAI (F-04) + un tope diario de **correos** enviados (contador en `preparar_envios`). | **Media** |
| S-07 | **Gasto: Overpass, Nominatim y Open-Meteo.** | Búsqueda de `fetch` y de esos servicios en `lib/preparacion-carrera`. | **No aplica**: la ruta pública no llama a ninguno. El entorno y las coordenadas se leen de la base (los carga un script del dueño) y la previsión solo la pide el cron de D-7, una por informe. | Mantenerlo así: ninguna llamada a servicios de terceros desde una ruta sin cuenta. | **OK** |
| S-08 | **Adivinar, reutilizar o forzar fichas.** | PGlite A5 y lectura de `preparar_ficha`. | 244 bits al azar (`gen_random_uuid` ×2). En la base solo está su sha256. La de confirmación es de un uso y dura 72 h, y el `for update` evita la doble confirmación. El enlace personal cambia en cada correo. Una ficha inventada o ya usada da `no_valida`. Fuerza bruta inviable. | Nada que arreglar. | **OK** |
| S-09 | **La ficha en la URL.** Es un portador: quien la tiene ve el correo, las respuestas y el informe, y puede borrarlo todo. | Lectura de las rutas `/preparar/*/[ficha]`. | Va en la **ruta**, así que queda en el historial del navegador, en los correos reenviados y en los registros de peticiones de Vercel (G-03). No caduca hasta la purga (30 días tras la carrera). El `Referer` hacia fuera solo lleva el origen (política por defecto del navegador), pero nada lo fija. | `Referrer-Policy: no-referrer` en `/preparar/:path*` (S-10). Apuntar en G-03 cuánto guarda Vercel las rutas. «Pedir otro enlace» ya revoca la ficha vieja: decirlo en la página. | **Baja** |
| S-10 | **Cabeceras de seguridad.** | Lectura de `next.config.ts` (solo caché), `proxy.ts` y `vercel.json`. | **Ninguna propia**: no hay CSP, ni `frame-ancestors` / `X-Frame-Options`, ni `nosniff`, ni `Referrer-Policy`, ni `Permissions-Policy`. Lo concreto es el **clickjacking**: se puede meter el formulario en un iframe ajeno y hacer marcar la casilla comercial con engaño. Eso tumba la validez del consentimiento (LSSI 21; RGPD 7). | En `headers()`, para todo Nexo: `Content-Security-Policy: frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` (y `no-referrer` en `/preparar/*`), `Permissions-Policy: camera=(), microphone=(), geolocation=(self)` (Nexo usa el GPS). La CSP de scripts con *nonce*, en un paso aparte. HSTS: comprobar que Vercel lo sirve en el dominio. Test: un test de `next.config` que comprueba las cabeceras. | **Media** |
| S-11 | **XSS.** | Búsqueda de `dangerouslySetInnerHTML` / `innerHTML` en `app/preparar`, `components/preparacion-carrera`, `lib/preparacion-carrera` y el chat. | Nada: React escapa, el texto de la IA y del chat se pinta como texto, y «Descargar» es JSON con `Content-Disposition: attachment`. | `nosniff` (S-10). | **OK** |
| S-12 | **Inyección SQL.** | PGlite A6 (correo con `'); drop table…`, respuestas con claves de salud) y búsqueda de `execute` dinámico. | Las RPC van parametrizadas y el plpgsql no tiene SQL dinámico. Resultados: `email_no_valido` y `datos_no_validos`. La lista blanca de respuestas impide meter peso o salud. | Nada que arreglar. | **OK** |
| S-13 | **Inyección en cabeceras de correo.** | PGlite A6 (CRLF + `Bcc:`, coma con dos destinatarios) y lectura de `correo.ts`. | La base valida la dirección **antes** de que se mande nada: CRLF y comas dan `email_no_valido`. El asunto lleva el nombre de la carrera, que viene del catálogo del dueño. Ningún texto libre de la persona entra en el correo. | Endurecer la expresión del correo: hoy deja pasar `<>"';` en la parte local. Lista corta de caracteres en la RPC y en el formulario. | **Baja** |
| S-14 | **CSRF.** | Lectura de las acciones, de `POST /api/preparar/baja` y de `peticionDeLaApp`. | Las server actions ya comparan el `Origin` con el host (Next). La baja por POST va sin token **a propósito**: la llaman los proveedores de correo (RFC 8058), solo actúa con una ficha válida y responde 200 siempre. El chat exige `Origin` igual y JSON. El GET de `/preparar/baja/<ficha>` da de baja al abrirse: los antivirus del correo darán bajas que nadie pidió. Eso no es de seguridad y protege a la persona. | Nada que arreglar. | **OK** |
| S-15 | **Fugas en registros y respuestas.** | Lectura de los `console.*` y de las respuestas de las rutas. | Los registros solo llevan códigos de error y tipos de correo (G-01). El JSON de descarga no lleva ni ids internos de otras personas ni el `coach_id`. El error de la RPC sin secreto nombra el secreto («webhook preparar_carrera»), pero no sale del servidor. | Lo que queda es S-09 (las rutas en los registros de Vercel). | **OK** |
| S-16 | **Secuestro de una petición sin confirmar.** Si la víctima pidió y aún no confirmó, un tercero con su correo vuelve a pedir: se **pisan** sus respuestas y su enlace deja de valer. | PGlite A3. | La víctima pulsa su enlace y ve `no_valida`. El correo nuevo le llega a ella, y si confirma, confirma las respuestas del tercero (que solo son tramos, sin salud). | Guardar las respuestas pendientes **con cada ficha** y confirmar la del enlace que se pulse. O no pisar: si hay una pendiente, reenviar la ficha nueva pero mantener las respuestas y la ficha anteriores hasta que caduquen. Test: A3. | **Baja** |
| S-17 | **Enumeración de carreras.** | Lectura de `/preparar/[clave]` y de los permisos (`anon` lee las 139 visibles). | Es público **a propósito** (es el catálogo). Que una clave dé 404 o 200 no dice nada de nadie. | Nada que arreglar. | **OK** |
| S-18 | **Inundar las páginas** (GET a `/preparar/*`, que es dinámico, con una RPC por visita). | Lectura. | Cada visita es una invocación de función y una consulta a Supabase. En Hobby, pasarse del cupo **pausa la cuenta** (ver §3), y con ella **también Nexo**. | Una regla de *rate limit* del WAF de Vercel (Hobby: 1 regla, por IP, ventana de 10 s a 10 min; lo bloqueado no se cobra, [WAF rate limiting](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting), [uso y precios](https://vercel.com/docs/vercel-firewall/vercel-waf/usage-and-pricing)) sobre `/preparar/` y `/api/preparar/`, empezando en `log`. | **Media** |
| S-19 | **Chat por ficha** (lo que viene). Auditado el chat de hoy (con sesión). | Lectura de la ruta, `chat-modelo.ts`, `chat-ia.ts` y la migración del chat. | **El de hoy aguanta**: RLS (solo el atleta, ni el entrenador ni `anon`), `Origin` y JSON, 20 preguntas en 24 h por atleta con bloqueo, 600 tokens y 30 s por respuesta, herramientas sin red, validador. **Para la versión por ficha falta**: (a) no hay **tope global** del chat, solo por atleta: con fichas, el gasto sería N informes × 20; (b) `chat_carrera_mensajes.athlete_id` es NOT NULL: hará falta `peticion_id`; (c) la RPC tendría que ser con secreto y ficha, como las demás; (d) el chat sin cuenta sirve de LLM gratis si el validador falla. | RPC `chat_carrera_preguntar_por_ficha(p_secreto, p_ficha, p_ip_huella, p_texto)` con tope **por petición**, **por huella de IP** y **global diario** (más un tope de gasto en dólares desde `coste_usd`). La ficha en el **cuerpo** del POST, nunca en la URL. BotID en la ruta. La purga y la cascada, también por `peticion_id`. Tests PGlite como los del chat de hoy. | **Media** (futura) |

### Los cinco más graves
1. **S-01**: una IP cierra el formulario a todos durante el día (Alta).
2. **S-03**: enumeración, con un correo sé si esa persona prepara esa carrera (Media).
3. **S-02 + S-04**: la barrera propia contra bots se salta (hora en claro, IPv6) (Media).
4. **S-10**: no hay cabeceras de seguridad; clickjacking sobre la casilla comercial (Media).
5. **S-06 / S-18**: abuso de coste: correos a terceros, y en Hobby una inundación **pausa también Nexo** (Media).

---

## 2. Anti-bots: qué usar

Lo que pide DU-09: gratis, **sin fines propios del proveedor**, no reCAPTCHA.

| | Vercel BotID (Basic) | Cloudflare Turnstile | Solo lo propio (trampa + hora + límites en la base) |
|---|---|---|---|
| Coste | Basic gratis en todos los planes. Deep Analysis solo en Pro, 1 $ por 1.000 comprobaciones ([BotID](https://vercel.com/docs/botid)) | Gratis, retos sin límite, 20 widgets ([planes](https://developers.cloudflare.com/turnstile/plans/)) | 0 |
| Para qué bots | Basic: los simples (scripts, `curl`, llamadas directas a la action). Playwright bien hecho necesita Deep Analysis (de pago) | Bots simples y medios; reto invisible o con casilla | Solo los ingenuos (y hoy ni eso: S-02) |
| Encaje con el formulario | Sin widget. La server action sirve: `initBotId({ protect: [{ path: '/preparar/*', method: 'POST' }] })` en `instrumentation-client.ts` y `checkBotId()` al principio de `pedirInformePublico`. El `<form action={…}>` de React ya envía por fetch ([form submissions](https://vercel.com/docs/botid/form-submissions)) | Widget en la página, token `cf-turnstile-response` y llamada a Siteverify desde el servidor. Ya está previsto en `anti-bots.ts` | Ya está |
| Privacidad (DU-09) | Vercel ya es encargado del alojamiento: no entra nadie nuevo. **[VERIFICAR]** en el DPA de Vercel si usa las señales para sus propios fines, y qué guarda en el dispositivo (F-06) | Cloudflare es **encargado** para ti, pero **responsable** para mejorar su detección (interés legítimo) ([privacidad de Turnstile](https://www.cloudflare.com/turnstile-privacy-policy/)): **choca** con «sin fines propios del proveedor». Además, un JS de terceros más | Nada nuevo |
| Portabilidad | Solo en Vercel (en local siempre dice «humano») | En cualquier sitio, sin pasar por el DNS de Cloudflare ([docs](https://developers.cloudflare.com/turnstile/)) | En cualquier sitio |

**Recomendación: Vercel BotID Basic, más lo propio corregido.** Lo propio corregido es la
hora firmada (S-02), la IP /64 (S-04), los contadores en cascada (S-01) y la regla de rate
limit del WAF (S-18). BotID cumple DU-09 mejor que Turnstile, porque no mete un responsable
nuevo, y no cambia nada de lo que ve la persona. Su límite, que no para bots sofisticados,
lo cubren los topes de la base: lo peor que hace un bot que pase es gastar el tope diario,
no tirarlo ni enumerar. Turnstile queda como plan B si algún día se sale de Vercel: la
interfaz `ComprobadorDeBots` ya lo permite.

---

## 3. Alojamiento: Vercel, Cloudflare o las dos cosas

Datos leídos el 28-nov-2026.

| | **Vercel (como hoy)** | **Cloudflare delante (proxy/DNS + WAF), Vercel detrás** | **Migrar a Cloudflare Workers (OpenNext)** |
|---|---|---|---|
| WAF y límites gratis | DDoS automático. 3 reglas propias, 1 de *rate limit* (IP o JA4, de 10 s a 10 min, contadores por región). Bot Protection y Attack Mode en todos los planes. **Lo bloqueado no se cobra** ([firewall](https://vercel.com/docs/vercel-firewall), [uso](https://vercel.com/docs/vercel-firewall/vercel-waf/usage-and-pricing), [Attack Mode](https://vercel.com/docs/vercel-firewall/attack-mode)) | Free: 5 reglas propias, **1** de rate limit (solo IP, periodo de 10 s, bloqueo de 10 s), su conjunto gestionado gratis, Bot Fight Mode para todo el dominio ([custom rules](https://developers.cloudflare.com/waf/custom-rules/), [rate limiting](https://developers.cloudflare.com/waf/rate-limiting-rules/), [Bot Fight Mode](https://developers.cloudflare.com/bots/get-started/free/)) | Lo de Cloudflare, más Turnstile |
| Coste | Hobby 0 $. Pasado el cupo **se pausa, no se cobra**: 30 días sin esa función. Incluye 1 M de invocaciones, 4 h de CPU activa y 100 GB al mes ([Hobby](https://vercel.com/docs/plans/hobby)). Pro: 20 $ por desarrollador y mes, con presupuesto y pausa automática ([precios](https://vercel.com/pricing), [spend management](https://vercel.com/docs/spend-management)) | 0 $ en Cloudflare, más lo que cueste Vercel | Workers Free: 100.000 peticiones al día y **10 ms de CPU** por petición, que no da para el SSR de Next. Paid: 5 $/mes con 10 M de peticiones ([límites](https://developers.cloudflare.com/workers/platform/limits/), [precios](https://developers.cloudflare.com/workers/platform/pricing/)) |
| Next 16 | Nativo | Nativo, detrás | OpenNext soporta Next 16, pero `proxy.ts` es **experimental**, el tamaño del Worker es de 3 MiB en Free y 10 MiB en Paid comprimido, y las imágenes van por Cloudflare Images ([OpenNext](https://opennext.js.org/cloudflare)). Cloudflare ya empuja «vinext», en beta ([guía](https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/)) |
| Esfuerzo | 0 | Bajo (DNS), pero **Vercel lo desaconseja**: Bot Protection «no funciona» detrás, IP opacas, dos cachés, la URL `*.vercel.app` sigue abierta ([reverse proxy](https://vercel.com/docs/security/reverse-proxy), [guía](https://vercel.com/kb/guide/cloudflare-with-vercel)). BotID y el WAF de Vercel pierden precisión | **Alto**: dos apps, crons, `after`, la caché de Next 16 (`cacheComponents`), variables, previews. Riesgo de regresiones |
| Picos (una carrera grande comparte el enlace) | El CDN y las funciones escalan. El riesgo es **el cupo de Hobby**: un pico o un ataque que se lo coma pausa la cuenta, **Nexo incluido** | Igual que Vercel; Cloudflare amortigua las inundaciones | Escala bien, pero en Paid |

**Recomendación: quedarse en Vercel, sin proxy delante.** Si se usa Cloudflare, que sea
solo DNS («DNS only»). Hay que proteger con BotID, una regla de rate limit del WAF y los
topes de la base. Migrar a Workers cuesta mucho más de lo que da: el problema de este
formulario no es la red sino la lógica de los contadores (S-01), que es igual en
cualquier sitio. El proxy delante empeora justo lo que más importa aquí, la IP real y
los bots.

**Lo que sí hay que decidir antes de encender** (es de pago, pregunta al dueño). Los
términos de Vercel limitan Hobby a uso «personal o no comercial» ([ToS §4](https://vercel.com/legal/terms)).
Una página que capta correos para los servicios de un entrenador es uso comercial.
Además, en Hobby un ataque o un pico **pausa las dos apps**, porque el cupo es de la
cuenta. Con Pro hay presupuesto, alertas y pausa controlada, y el tráfico bloqueado por
el WAF no cuenta.

---

## 4. Decisiones del dueño (encuesta)

**D1. Protección contra bots (DU-09)**
- **(a) Vercel BotID Basic, más la trampa con la hora firmada, la IP /64, los topes en cascada y una regla del WAF.** ← recomendada
- (b) Cloudflare Turnstile, más lo mismo (widget visible y Cloudflare como responsable de sus señales).
- (c) Solo lo propio corregido, sin proveedor.

**D2. Dónde se aloja**
- **(a) Seguir en Vercel, sin proxy delante (Cloudflare, como mucho, solo DNS).** ← recomendada
- (b) Cloudflare como proxy y WAF delante de Vercel.
- (c) Migrar las dos apps a Cloudflare Workers (OpenNext, 5 $/mes).

**D3. Plan de Vercel al encender la página pública** (es de pago: decide él)
- **(a) Pasar a Pro (20 $/mes por desarrollador) justo antes de encender, con presupuesto y pausa.** ← recomendada
- (b) Seguir en Hobby y asumir el riesgo (términos no comerciales y pausa de 30 días de las dos apps si se agota el cupo).

**D4. Qué cuenta el tope diario de gasto (`max_global_dia`)**
- **(a) Los informes confirmados (lo que gasta IA y correo), con otro tope global solo para peticiones válidas.** ← recomendada
- (b) Las peticiones válidas, sin contar las rechazadas.
- (c) Dejarlo como está (lo cuenta todo, también la basura: S-01).

**D5. Qué ve quien pide un informe que ya tiene**
- **(a) La misma pantalla de siempre, y a su correo le llega su enlace personal.** ← recomendada
- (b) La misma pantalla, sin correo.
- (c) Dejar el aviso «Ya pediste un informe» (enumeración: S-03).

**D6. Chat por ficha (sin app), cuando llegue**
- **(a) 10 preguntas en 24 h por petición, más un tope global diario (p. ej. 200) y uno de gasto.** ← recomendada
- (b) 20 en 24 h por petición, como en Nexo, más el global.
- (c) Sin chat por ficha de momento.

---

## 5. Fase 2 (solo con la orden del coordinador)

Cada arreglo lleva un test que falla antes y pasa después. Lo de la base va en una
**migración nueva** que pega el dueño (`create or replace`, sin `drop` ni `delete` en
funciones).

1. S-01 + D4: RPC con contadores en cascada; el global solo para lo válido; el tope de informes en confirmar. Test A1.
2. S-02: hora firmada con HMAC y caducidad (`anti-bots.ts`). Test unitario.
3. S-04 + S-05: normalizar la IP a /64, leer `x-vercel-forwarded-for` y rechazar si no hay IP (`solicitud-publica.ts`). Test unitario.
4. S-03 + D5: misma salida para `ya_pedida`, y correo con el enlace (`acciones.ts`; la RPC ya devuelve el motivo). Test de la acción.
5. S-10: cabeceras en `next.config.ts`. Test de las cabeceras.
6. S-16: confirmar por ficha sin pisar la pendiente. Test A3.
7. S-13: expresión del correo más estricta (RPC y formulario a la vez). Test A6.
8. D1: BotID (`botid`, `instrumentation-client.ts`, `comprobadorDelEntorno`), solo si el dueño lo elige.
9. S-18: la regla del WAF la publica el dueño (`vercel firewall publish`); se deja preparada en `log`.

Comprobaciones en Nexo (código 0): `npx vitest run lib/preparacion-carrera`, `npx tsc --noEmit`,
`npm run espejo:check`, `npm run build`. La página sigue **apagada**.

## Lo que decidió el dueño (28-nov-2026)

| # | Decisión |
|---|---|
| D1 anti-bots | **Vercel BotID (Basic) + trampas propias**: hora firmada con caducidad, IP agrupada por /64, topes en cascada y regla de límite por IP del firewall de Vercel. |
| D2/D3 alojamiento | **Vercel Hobby de momento**. Riesgo asumido por el dueño: los términos de Hobby son de uso no comercial y un pico puede pausar las dos apps. Se revisa al primer acuerdo con un organizador. |
| D4 tope diario | La recomendada: el global solo cuenta peticiones válidas (S-01). |
| D5 «ya pedida» | **La misma pantalla siempre** y, si ya existía, el correo lleva su enlace (sin enumeración, S-03). |
| D6 chat por ficha | **10 en 24 h** + tope global y de gasto (coincide con D15 de `FEDERACIONES.md`). |
| Correo | **Resend**. Es de EE. UU.: hace falta su DPA y la base de la transferencia internacional (DPF o cláusulas tipo) en el registro de tratamientos y en la política de privacidad, antes de encender. |

---

## 6. Fase 2: lo aplicado (28-nov-2026, sin commit)

Cada arreglo tiene un test que falló antes y pasa después. La página pública sigue **apagada**.
Las migraciones las pega el dueño (copias en `docs/entregables/aplicar-en-supabase/`, LEEME 28 y 29).

| Arreglo | Test | Ficheros |
|---|---|---|
| S-01: contadores en cascada; el global solo cuenta lo válido (D4) | `migracion-preparar-carrera.test.ts`: «S-01» ×3 (una IP con 120 envíos basura ya no cierra el formulario a otra; una avalancha inválida desde muchas IP tampoco; el global sigue frenando las válidas) | `supabase/migrations/20261128140000_seguridad_formulario.sql` (+ entregable 28) |
| S-03: «ya pedida», la misma pantalla y el enlace por correo (D5) | Base: «S-03» (`ya_pedida` lleva `peticion_id` y cuenta en el tope del correo). Nexo: `pedir-publico.test.ts` (misma salida que ok; el enlace va a SU correo; sin correo real no rota la ficha) | migración 28; Nexo `lib/preparacion-carrera/pedir-publico.ts` (nuevo), `solicitud-publica.ts`, `app/preparar/acciones.ts` (ya fina) |
| S-16: repetir sin confirmar no anula ni pisa la anterior | «S-16» ×3 (la ficha de la víctima sigue valiendo, con SUS respuestas y SOLO SUS casillas, y sin entrar en la lista comercial por la casilla del tercero; la más nueva también vale; una pendiente caducada no) | migración 28 (columnas `pendientes`, `confirmacion_casillas`) |
| S-13: correo estricto, la misma regla en base, formulario y envío | «S-13» (batería SQL = `correoValido`); `pedir-publico.test.ts` (no llega a la base); `pagina-publica.test.ts` (Resend: destinatario estricto, asunto en una línea) | migración 28; `modelo.ts` (espejo, `correoValido`), `formulario-publico.tsx`, `correo.ts` (espejo) |
| S-02: hora firmada con HMAC, mínimo 4 s, caducidad 2 h (pide recargar) | `anti-bots.test.ts` (firma buena, falsificada, de otra carrera o con otro secreto, futura, caducada); `pedir-publico.test.ts` | Nexo `anti-bots.ts`, `formulario.ts` (los nombres de los campos), `app/preparar/[entrenador]/[carrera]/page.tsx`, `formulario-publico.tsx` |
| S-04 y S-05: IP por /64, `x-vercel-forwarded-for` primero, sin IP no se pide nada | `solicitud-publica.test.ts` (una /64 = una huella; `::ffff:` = IPv4; cabecera de Vercel primero); `pedir-publico.test.ts` (sin IP, error y ni una llamada) | Nexo `solicitud-publica.ts` (`agruparIp`, `ipDeLaPeticion`) |
| D1: Vercel BotID Basic | `anti-bots.test.ts` (en Vercel, BotID; fuera, ninguno; bot = no pasa; si falla, error y no se finge el envío); `pedir-publico.test.ts` | `botid@1.5.13` (package.json); `anti-bots.ts` (`comprobadorBotId`); `components/preparacion-carrera/proteccion-bots.tsx` + `app/preparar/layout.tsx` (el script solo en `/preparar/*`) |
| S-10: cabeceras de seguridad | `lib/seguridad/cabeceras.test.ts` (lee `next.config.ts`) | Nexo `lib/seguridad/cabeceras.ts` (nuevo), `next.config.ts` |
| S-19 y D6: chat por ficha, preparado y apagado | `migracion-chat-carrera.test.ts`: «el chat por FICHA» ×10 (apagado; nadie lee la tabla; ficha mala o sin confirmar; 10 en 24 h con «vuelve a»; tope global; tope de gasto; cascada) | `supabase/migrations/20261128150000_chat_por_ficha.sql` (+ entregable 29) |
| Correo: Resend listo, sin integrar | `pagina-publica.test.ts` («listo para Resend») | `correo.ts` (espejo; `cuerpoParaResend`); `CHECKLIST.md` (DU-03, DU-09, J-04, J-05, J-06: DPA y transferencia a EE. UU.) |

**Lo que NO se ha hecho a propósito.** No se ha integrado Resend: falta su DPA y la transferencia apuntada. No hay ruta del chat
por ficha en Nexo. No hay purga propia del chat por ficha a los 30 días: lleva un `delete` y va aparte; hoy se va con su
petición. No hay CSP de scripts con *nonce*. Y la página pública sigue apagada.

### La regla del firewall de Vercel (la activa el DUEÑO)

En Hobby hay una sola regla de límite por proyecto (por IP, ventana de 10 s a 10 min). Se deja **en `log`** y se revisa el
tráfico antes de que bloquee. En el proyecto de Nexo (nombre en Vercel: comprobarlo con `vercel project ls`):

```bash
vercel firewall rules add "Preparar carrera: límite por IP" --project entrenos-atleta \
  --condition '{"type":"path","op":"pre","value":"/preparar"}' \
  --or \
  --condition '{"type":"path","op":"pre","value":"/api/preparar"}' \
  --action rate_limit --rate-limit-window 60 --rate-limit-requests 30 \
  --rate-limit-keys ip --rate-limit-action log --yes
vercel firewall diff --project entrenos-atleta
vercel firewall publish --project entrenos-atleta --confirm-name entrenos-atleta
```

Cuando el tráfico filtrado por la regla (`https://vercel.com/<equipo>/entrenos-atleta/firewall/traffic?filter=<id de la regla>`)
solo muestre abusos, cambiar la acción a `rate_limit` (devuelve 429) con
`vercel firewall rules update "Preparar carrera: límite por IP" --project entrenos-atleta --rate-limit-action rate_limit --yes`
y publicar otra vez. Lo bloqueado no se cobra.

### Antes de encender la página pública (además de lo legal)
1. Pegar la **28** (y la 29 cuando se quiera el chat por ficha).
2. Registrar el secreto: `select private.set_webhook_secret('preparar_carrera', '<PREPARAR_CARRERA_DB_SECRET>');`.
3. Publicar la regla del firewall en `log`.
4. Resend: DPA y transferencia apuntados, el enviador integrado y el dominio con SPF, DKIM y DMARC.
5. Comprobar en un despliegue de vista previa que BotID deja pasar el formulario desde el navegador (un `curl` debe salir como bot).

---

## 7. Nota del 30-nov-2026: formulario sin correo

Decisión del dueño: sin doble confirmación; la petición queda **en firme** al enviarla y la
persona se lleva en pantalla su **enlace personal** (secreto de 64 hex; en la base, solo su
huella). Hoy no se manda ningún correo. Validación legal en
`docs/legal/preparar-carrera/VALIDACION-DATOS.md` §12. Lo que cambia aquí:

| # | Antes | Desde el 30-nov |
|---|---|---|
| S-01 | Topes en cascada: IP 5/h y 10/día; global 100/h y 300/día | **Más estrictos**, porque lo falso ya no se queda «sin confirmar»: entra directo en la bandeja del entrenador. IP **3/h y 6/día**; global **30/h y 120/día**; correo **3/día solo si hay correo**. La cascada (forma → IP → correo → global solo lo válido) no cambia. Un bot detectado recibe un **error genérico** con el contacto (antes, una pantalla de «enviado» fingida: ya no hay enlace que fingir) |
| S-03 | «Ya pedida»: la misma pantalla y el enlace a su correo (D5) | La misma pantalla siempre. Si ese correo ya tiene una petición de esa carrera con ese entrenador, la nueva se guarda **sin** correo (relleno `p<32 hex>@sin-correo.invalid`) y no se manda nada: la pantalla no revela que ese correo ya pidió |
| S-08 | Ficha de confirmación de un uso y 72 h | La RPC de confirmación se **retira** (devuelve `retirada`). Queda solo el secreto del enlace personal, con la misma fuerza (64 hex) |
| S-09 | La ficha en la ruta | Sigue: el enlace personal es portador. `Referrer-Policy: no-referrer` en `/preparar/*` y fuera de los registros; nunca va en un correo |
| S-16 | Secuestro de una petición sin confirmar | **Ya no aplica**: no hay peticiones pendientes que pisar; cada envío es una petición con su propio secreto |

**Regla nueva para el futuro enviador** (Resend, hoy sin uso): nada comercial a un contacto de
«Avisos de Nexo» con `correo_verificado_at` NULL; el primer correo es la confirmación; descartar
`@sin-correo.invalid`; ningún correo lleva el enlace personal.

## 8. Nota del 2-dic-2026: «Generar y entregar al recibir» (migración 52)

Con el interruptor del entrenador encendido, Nexo avisa a la app del entrenador al guardar una
petición (`POST /api/preparar-carrera/al-recibir`, `after`). Lo que lo protege:

| Riesgo | Medida | Prueba |
|---|---|---|
| Alguien llama a la ruta para gastar IA | Firma HMAC (clave derivada de `PREPARAR_CARRERA_DB_SECRET`, que ya tienen las dos apps; sin variables nuevas) que ata el expediente y la hora (±5 min); sin ella, 401. Aunque la falsificara, la base decide TODO (`informe_auto_abrir`: interruptor y formulario encendidos, adulto, aviso visto, primera versión) y una segunda llamada da `ya_empezado` | `firma-al-recibir.test.ts`; `al-recibir-de-punta-a-punta.test.tsx` (la ruta) |
| Gasto desbocado | Tope por entrenador y día (`max_entregas_automaticas_dia`, 10) contado al abrir en un contador que no baja al borrar la petición; encima, los topes del formulario | `migracion-generar-al-recibir.test.ts` §2 |
| Las RPC con el cliente sin sesión | `informe_auto_abrir` / `informe_auto_entregar` solo con el secreto (`assert_webhook_secret`); el entrenador solo cambia SU interruptor (`formulario_publico_entregar_al_recibir`, sesión) | `migracion-generar-al-recibir.test.ts` §1 y §3 |
| Datos en el aviso o en los registros | Solo viaja el id del expediente; los registros llevan ids y claves, nunca respuestas ni textos (G-01) | `entrega-automatica.test.ts` (Nexo) |

## 9. Nota del 3-dic-2026: entrega con retraso y aviso «ya está listo» (migración 55)

La regla «ningún correo lleva el enlace personal» (§7) **cambia** para un solo correo, el aviso «ya
está listo», con las condiciones de `docs/legal/preparar-carrera/VALIDACION-DATOS.md` §16.1.

| Riesgo | Medida | Prueba |
|---|---|---|
| La base filtra el enlace o el correo del aviso | Nexo los **cifra** (AES-256-GCM, clave derivada de `PREPARAR_CARRERA_DB_SECRET` con su etiqueta) antes de guardarlos en `private.informes_avisos_listo` (sin permisos para nadie); solo la app del entrenador los descifra para mandar, y se **borran** al enviar | `aviso-listo.test.ts`, `migracion-entrega-con-retraso.test.ts` §5 |
| Avisos a terceros a montones (S-06) | Solo 18+, el tope `email_dia` (3) también aquí, un solo correo por petición | `migracion-entrega-con-retraso.test.ts` §5 |
| Alguien llama al barrido | `POST /api/preparar-carrera/vencidas` con firma HMAC propia (`vencidas.<ms>`, ±5 min); sin ella, 401. Aunque entrara, solo entrega lo ya vencido (la base decide) | `motor/programadas.test.ts` |
| La firma en la base | pg_cron + pg_net la calculan con `extensions.hmac` y el secreto en **Vault** (la 55b), la misma cuenta que la app | `migracion-entrega-con-retraso.test.ts` §6 |
| Entregar algo que el entrenador paró o editó | La entrega perezosa (`private.informe_auto_vencer`) vuelve a mirar: detenida, tomada, editada, otra versión, rechazada, interruptor apagado o menor → espera | `migracion-entrega-con-retraso.test.ts` §3 |
| Los recordatorios del enlace | .ics y WhatsApp hechos en el navegador; la detección de Instagram lee el agente de usuario en el navegador; nada viaja ni se guarda | `recordatorios-del-plan.test.tsx` (Nexo) |
