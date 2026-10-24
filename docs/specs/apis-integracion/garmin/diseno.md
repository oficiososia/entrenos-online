# Garmin Connect directo — diseño técnico

> **23-oct-2026. Diseño, nada construido.** Depende del alta Starter
> ([`alta-starter.md`](alta-starter.md)), que firma oficiosos. Ninguna migración de
> este documento está aplicada; todas se piden antes.
>
> **[VERIFICAR]** = supuesto sacado de la documentación pública antigua de Garmin, del
> PDF de OAuth2 PKCE o de integraciones de terceros; la documentación técnica de
> Activity y Training API solo se ve tras el alta. Lo primero al recibir el acceso es
> repasar cada [VERIFICAR] y corregir este documento.
>
> Se apoya en lo que ya hay: [`../../actividades-multifuente/diseno.md`](../../actividades-multifuente/diseno.md)
> (una actividad, N fuentes, `lib/actividades/`) y el compositor de `lib/publish/` que
> hoy publica en intervals.icu.
>
> **24-oct-2026: Strava salió del producto** (su política prohíbe enseñar los datos al
> entrenador, cachearlos más de 7 días y usarlos con IA; commit `7ef7c42` de la app
> del atleta). Donde este diseño cita el webhook de Strava o sus tablas, es como
> **patrón** que ya funcionó (verificación por `owner_id`, RPCs con secreto, sin
> service role): el código ya no está, el patrón se describe aquí entero. Las fuentes
> de actividades hoy son `intervals_activities` y `trainingpeaks_activities`; Garmin
> sería la tercera, y con Strava fuera pasa a ser **la única vía directa** si
> intervals.icu corta los datos de Garmin (§9).

## 0. Qué se construye y qué no

| Sí | No |
|---|---|
| Conectar Garmin desde la **app del atleta** (OAuth2 PKCE) | Health API (sueño, HRV, estrés): no se pide en el alta |
| **Recibir actividades** por push, con el .FIT original | Histórico: el nivel Starter **no tiene backfill**; solo llega lo que el atleta haga **después** de conectar |
| **Mandar los entrenos** del entrenador al calendario de Garmin (Training API) | Courses API |
| Consentimientos: envío a Garmin (§4.5) e IA (§15.10) | Reenviar nada de Garmin a intervals.icu o al endpoint MCP |
| Desconexión y borrado | Login con usuario y contraseña de Garmin (§15.8 lo prohíbe; descarta los MCP y librerías no oficiales) |

**Dónde vive cada pieza** (la misma frontera que intervals.icu):

- **App del atleta (`entrenos-atleta`)**: OAuth, tokens, endpoint de push, ingesta de
  actividades, consentimientos, desconexión. Es el atleta quien conecta.
- **App del entrenador (`entrenos-online`)**: el **publicador** (Training API), porque
  publicar es un acto del entrenador y el compositor vive aquí; lee el token por RPC,
  como hoy hace con intervals.icu.
- **`lib/actividades/`** (espejo en las dos): Garmin es una fuente más.

Código nuevo: `lib/garmin/` en la app del atleta (cliente, OAuth, push, ingesta) y
`lib/publish/garmin-*.ts` en la del entrenador. Antes de crear ficheros, contrastar con
`docs/ESTRUCTURA.md`.

## 1. OAuth2 PKCE desde la app del atleta

### 1.1 Flujo

```
Ajustes → «Conectar con Garmin»
  └─ GET /api/garmin/authorize            (app del atleta, sesión obligatoria)
       · genera code_verifier (43-128 car., aleatorio) y state (aleatorio)
       · guarda {verifier, state, athlete_id, expira 10 min} en cookie httpOnly,
         Secure, SameSite=Lax, firmada (o fila en garmin_oauth_pendientes)
       · redirige a Garmin con code_challenge = BASE64URL(SHA256(verifier)),
         code_challenge_method=S256, client_id, redirect_uri, state
  └─ Garmin: el atleta entra en SU cuenta y marca los permisos
  └─ GET /api/garmin/callback?code&state
       · compara state (tiempo constante) y que la sesión sea del mismo atleta
       · POST token: grant_type=authorization_code, code, code_verifier,
         client_id, client_secret, redirect_uri
       · pide el userId de Garmin y los permisos concedidos
       · guarda la conexión (RPC garmin_save_connection) y borra el verifier
       · → /ajustes?garmin=conectado  y abre el paso de consentimientos (§3)
```

Endpoints **[VERIFICAR]** (del PDF «OAuth2PKCE» del portal):
autorización `https://connect.garmin.com/oauth2Confirm`; token
`https://diauth.garmin.com/di-oauth2-service/oauth/token`; userId
`GET https://apis.garmin.com/wellness-api/rest/user/id`; permisos
`GET …/rest/user/permissions`; baja `DELETE …/rest/user/registration`.

Los **permisos los elige el atleta** en la pantalla de Garmin (no son scopes que
pidamos). Hay que leerlos tras el callback y **cada vez que llegue un aviso de cambio
de permisos** (§2.5): si falta el de importar entrenos, el publicador no publica; si
falta el de exportar actividades, la tarjeta lo dice.

### 1.2 Tokens y rotación

Datos conocidos (PKCE de Garmin, confirmados en el PDF el 23-oct): access token de
**24 h** (`expires_in` 86400), refresh de **~90 días** (`refresh_token_expires_in`
7775998) que **rota en cada refresh**: el refresh viejo deja de valer.

- Tabla `garmin_connections` (una por atleta): `athlete_id` PK, `garmin_user_id`
  único, `access_token_cifrado`, `refresh_token_cifrado`, `access_expira_en`,
  `refresh_expira_en`, `permisos text[]`, `conectado_en`, `actualizado_en`,
  `estado` (`activa` | `reautorizar` | `baja`).
- **Cifrados**, a diferencia de `strava_connections` e `intervals_icu_connections`
  (que guardan en claro): AES-256-GCM en la app con una clave en variables de
  entorno de Vercel (`GARMIN_TOKEN_KEY`), con versión de clave en el texto cifrado para
  poder rotarla. Motivo: §5.1(f) del acuerdo pide seguridad «no menos rigurosa que las
  prácticas del sector», y un refresh de 90 días es una llave larga. (Supabase Vault
  sería la alternativa; se descarta porque las funciones leen el token por RPC con
  clave anon + secreto, como Strava, y descifrar en la app mantiene la clave fuera de
  la base.)
- RLS **sin policies** y acceso solo por RPCs `security definer`
  (`garmin_save_connection`, `garmin_get_tokens`, `garmin_update_tokens`,
  `garmin_disconnect`, `garmin_status`), el mismo patrón que `strava_*` e `icu_*`. La
  app del entrenador solo tiene `garmin_status` y `garmin_get_access_token` (para
  publicar).
- **Refresco con candado.** La rotación hace peligroso refrescar dos veces a la vez
  (dos funciones concurrentes: la segunda usa un refresh ya muerto y la conexión se
  rompe). `garmin_get_tokens` toma `pg_advisory_xact_lock(hash(athlete_id))`; quien
  refresca vuelve a leer dentro del candado y, si otro ya refrescó, usa el nuevo. Se
  refresca si quedan < 10 min de access.
- Si el refresh falla con `invalid_grant`: `estado = 'reautorizar'`, aviso en la app
  del atleta y en la ficha del entrenador. Nunca se reintenta en bucle.
- Un refresco preventivo semanal (cron) evita que caduque el de 90 días en atletas que
  no publican nada en meses.

## 2. Endpoint push: robusto en Vercel

Starter es **solo push**: Garmin llama a nuestras URLs (se registran en el portal, una
por tipo de dato) **[VERIFICAR nombres y formato]**: actividades (resumen), detalles,
**ficheros de actividad** (el .FIT), cambio de permisos y baja del usuario.

### 2.1 Principio: guardar primero, procesar después

```
POST /api/garmin/push/[tipo]        (app del atleta, runtime Node, dub1)
  1. comprobar origen (§2.4)                         → 401 si no
  2. leer el cuerpo crudo, sha256
  3. INSERT en garmin_bandeja (crudo + hash)          → si ya estaba: 200 y fuera
  4. responder 200 en < 1 s
  5. after(): procesar ESA fila (§2.3)
cron cada 5 min: procesar lo pendiente o fallido con espera creciente
```

Responder deprisa importa: si Garmin no recibe 200 a tiempo **reintenta** (y tras
fallos repetidos puede **desactivar** el endpoint) **[VERIFICAR plazos y política de
reintentos]**. Por eso no se procesa nada antes del 200: lo único que puede fallar
antes es la base, y si la base falla, un 5xx hace que Garmin reintente, que es lo que
queremos.

### 2.2 Tablas

- **`garmin_bandeja`** — todo lo que llega, tal cual: `id`, `recibido_en`, `tipo`,
  `cuerpo jsonb`, `sha256` **único** (idempotencia ante reintentos de Garmin),
  `estado` (`pendiente` | `hecho` | `fallido` | `descartado`), `intentos`,
  `siguiente_intento_en`, `ultimo_error`. Se purga lo `hecho` a los 30 días.
- **Bucket privado `garmin-fit`** en Supabase Storage:
  `{athlete_id}/{summaryId}.fit`. **El .FIT crudo se guarda ANTES de parsearlo**: si el
  parser falla o mejora, se re-procesa desde el fichero sin volver a pedirlo (Starter
  no tiene histórico: lo que no se guarde el día que llega, se pierde).
- **`garmin_activities`** — tabla de FUENTE, hermana de `intervals_activities` y
  `trainingpeaks_activities`: `id text` (`g-{summaryId}`),
  `athlete_id`, `garmin_user_id`, `summary_id` único, `start_date`, `start_date_local`,
  `sport_type` (normalizado como el resto), métricas de resumen, `device_name`,
  `fit_path`, `fit_sha256`, `tss`, `if_factor`, `matched_assignment_id`, `datos jsonb`
  (el resumen entero de Garmin), `recibido_en`.
- **`garmin_activity_details`** — streams a 1 s compactados con
  `lib/actividades/streams.ts`, vueltas, zonas: lo que sale del .FIT.

### 2.3 Procesado (idempotente de punta a punta)

1. **Resumen** → `upsert` en `garmin_activities` por `summary_id`. Repetir no duplica.
2. **Fichero** → si el aviso trae URL de descarga (modelo antiguo: URL con token de
   un solo uso y ~24 h de vida **[VERIFICAR si Starter lo empuja en el cuerpo]**): se
   descarga con el access token, se sube a `garmin-fit` y se anota `fit_sha256`. Si
   ya hay un fichero con ese hash, no se repite.
3. **Parseo** del .FIT en el servidor con `fit-file-parser` (MIT; ya está en la app
   del entrenador para el importador de TP). **No** el SDK FIT de Garmin: su licencia
   se descartó el 16-oct (`lib/importacion-tp/fichero-de-entreno.ts:20-28`).
4. TSS, emparejado con el plan y «hecho» de la asignación: los mismos caminos que hoy
   usan las otras fuentes (los triggers de `private.sincronizar_hecho` aprenden la
   tabla nueva).
5. **Sin meteorología.** Decidido el 23-oct: a Open-Meteo no se le manda la coordenada
   de las actividades de Garmin (un tercero menos en la lista del alta).

Un error en cualquier paso deja la fila en `fallido` con su error y la vuelve a coger
el cron (1, 5, 30 min, 2 h, 12 h; a los 6 intentos queda `fallido` y sale en un panel).

**⚠ Límite de 4,5 MB del cuerpo en las funciones de Vercel.** Si Garmin empujara el
.FIT dentro del cuerpo de la petición, un triatlón largo con GPS y potencia puede
pasar de 4,5 MB y Vercel lo rechazaría sin que nuestro código lo vea. **[VERIFICAR]**
Si es así, ese endpoint concreto se monta como **Supabase Edge Function** (sin ese
límite) que hace los pasos 1-3 de §2.1 y deja el resto igual.

### 2.4 Verificación de origen

Strava no firma sus eventos y aquí tampoco hay que suponerlo **[VERIFICAR si Garmin
firma o manda cabecera propia]**. Defensa en capas:

1. **Ruta con secreto**: la URL registrada en el portal lleva un segmento aleatorio
   largo (`/api/garmin/push/{tipo}/{GARMIN_PUSH_SECRET}`), comparado en tiempo
   constante. Se rota cambiando la URL en el portal.
2. **Solo usuarios conocidos**: cada elemento del cuerpo trae `userId`; si no hay
   conexión activa para ese `userId`, se guarda como `descartado` y no se procesa
   (igual que el webhook de Strava con `owner_id`).
3. **Nada del cuerpo se cree sin contrastar**: el .FIT se descarga de Garmin con
   NUESTRO token, no se acepta de quien llama.
4. Escritura por RPC con secreto (`GARMIN_WEBHOOK_DB_SECRET`), sin service role en la
   función, como `lib/supabase/webhook.ts` de Strava.
5. Tope de tamaño y de frecuencia por IP en la ruta (Vercel Firewall).

### 2.5 Avisos de permisos y de baja

- **Cambio de permisos** → se re-leen y se guardan. Sin permiso de entrenos, el
  publicador se calla; sin el de actividades, la tarjeta del atleta lo dice.
- **Baja desde Garmin** (el atleta quita la app en Garmin Connect) → se trata como la
  desconexión de §6 con «conservar» por defecto y un aviso al atleta para que elija.

## 3. Consentimientos (dónde y cómo)

Tres permisos distintos, **cada uno con su casilla, su texto y su retirada**:

| Consentimiento | Lo exige | Cuándo se pide | Si dice que no |
|---|---|---|---|
| Conectar la cuenta (traer actividades) | OAuth + §15.4 | El propio OAuth de Garmin | No hay conexión |
| **Enviar entrenos a Garmin** | §4.5: aviso de qué se envía, enlace a <https://www.garmin.com/privacy/connect>, consentimiento expreso | Paso 1 tras el callback | Conectado sin publicar al reloj |
| **Datos de Garmin en la IA** | §15.10(b): explícito, **previo**, retirable fácil | Paso 2 tras el callback, desmarcado por defecto | Conectado; el copiloto no ve lo de Garmin |

### 3.1 Registro

Tabla **`consentimientos`** (append-only): `id`, `athlete_id`, `tipo`
(`garmin_envio_entrenos`, `garmin_ia`), `version` (la del texto mostrado, p. ej.
`garmin-ia-2026-11-01`), `otorgado` (bool), `en`, `origen` (`conexion` | `ajustes`),
`texto_sha256`. El estado vigente es la última fila por `(athlete_id, tipo)`. Así se
puede enseñar a Garmin (§15.7) qué se le dijo a cada atleta y cuándo.

**UN concepto, UN sitio (decidido el 23-oct-2026):** esta tabla es EL sitio de los
consentimientos del atleta. Lo nuevo entra aquí desde el primer día; el de salud del
alta, que hoy vive en columnas de `altas_pendientes` (`consentimiento_salud`, `_en`,
`_version`), se muda aquí después, en su propio cambio y retirando las columnas en el
mismo paso. (La declaración de las importaciones de TP en `tp_importaciones` es del
**entrenador**, no del atleta, y se queda donde está.) Solo diseño: la migración no
está escrita ni aplicada.

### 3.2 Pantallas (app del atleta)

- **Paso 1 — «Tus entrenos, a tu reloj»**: qué se envía (nombre, fecha, deporte, pasos
  y objetivos), a quién (Garmin), para qué (que lleguen al reloj), enlace a la política
  de Garmin Connect, y casilla. Botón «Enviar mis entrenos a Garmin».
- **Paso 2 — «¿Puede el copiloto usar tus datos de Garmin?»**: texto corto que remite
  a la sección de IA de la política (qué datos, qué proveedor, que no entrena modelos),
  casilla **desmarcada**, botones «Sí, permitir» / «Ahora no».
- **Ajustes → tarjeta Garmin**: estado, dispositivo, último dato recibido, y dos
  interruptores con fecha («Enviar entrenos a Garmin», «Datos de Garmin en el
  copiloto») que escriben una fila nueva en `consentimientos`, más «Desconectar».

### 3.3 Dónde se hace cumplir el de IA

En un único sitio: la función que arma el contexto del atleta para el copiloto llama a
`leerActividades(…, { excluirFuentes: ['garmin'] })` cuando no hay consentimiento
vigente. Como la fusión es un **resolvedor** (no una tabla canónica), excluir la
fuente recompone cada actividad sin los campos de Garmin, sin borrar nada. Un test
garantiza que, sin consentimiento, ningún campo con origen Garmin llega al prompt.
Si cambia el texto de IA, la versión vigente deja de valer y se vuelve a pedir.

## 4. Una sola fuente de actividades

### 4.1 Garmin es una fuente más

`lib/actividades/leer.ts` pasa de dos a tres tablas de fuente; `fusion.ts` detecta
la misma sesión por las tolerancias de `reglas.ts`. Nada que lea «lo hecho» lee
`garmin_activities` directamente.

### 4.2 Prioridad (en `reglas.ts`, parámetro, no verdad)

Para los campos de dispositivo (pulso, potencia, cadencia, vueltas, streams) manda
**Garmin**: es el dato de origen; intervals.icu es una copia. Para lo subjetivo
(sensaciones, RPE, comentarios) sigue mandando quien lo tenga.

### 4.3 El triple que va a pasar

Un atleta con Garmin conectado aquí y también en intervals.icu genera **la misma
sesión dos veces** (`garmin_activities` e `intervals_activities` con
`source = GARMIN_CONNECT`); y si su entrenador importó su TrainingPeaks, el solape con
`trainingpeaks_activities` en las fechas comunes. La fusión ya resuelve dobles; hay
que añadir los casos de prueba con Garmin. Y al conectar Garmin directo, la tarjeta
de intervals.icu sugiere quitar la lectura duplicada (no obligatorio).

### 4.4 Lo que NO sale

Regla escrita en la cabecera de `lib/actividades/leer.ts`: cualquier lectura que
alimente algo hacia fuera (endpoint MCP `app/api/mcp/route.ts`, exportaciones, envíos
a intervals.icu) pide `excluirFuentes: ['garmin']`. El acuerdo §5.2(o) prohíbe dar
datos de Garmin a terceros por API.

### 4.5 Fuentes separadas

Garmin no tiene tope de caché. Mantener las fuentes en tablas separadas es lo que
permitió sacar Strava el 24-oct sin tocar lo demás: si algún día hay que borrar o dejar
de usar una fuente (Garmin incluido), la fusión recompone con las que quedan.

## 5. Training API: reutilizar el compositor

### 5.1 El camino

```
prepararSemana (publish-icu-actions.ts)          ← ya existe
  └─ componer-sesion-core → EntrenoUnificado      ← ya existe: notación + Step[]
       ├─ weekToIcuEvents → intervals.icu         ← ya existe
       └─ entrenoAGarmin  → Garmin                ← NUEVO, puro
```

- **`lib/publish/garmin-workout.ts`** (puro, con test): `EntrenoUnificado` → JSON de
  entreno de Garmin. Mapeo **[VERIFICAR contra la doc de la Training API v2]**:
  - deporte: carrera `RUNNING`, bici `CYCLING`, nado `LAP_SWIMMING` con
    `poolLength` de la piscina del perfil del atleta (y `OPEN_WATER_SWIMMING` si la
    sesión es de aguas abiertas); fuerza `STRENGTH_TRAINING` solo como texto.
  - `repeat` → paso de repetición con sus hijos; `interval`/`rest` → paso con
    duración por `TIME` (`duration_s`) o `DISTANCE` (`distance_m`); `ramp` → paso con
    objetivo de rango.
  - `target` → zona de pulso, potencia o ritmo **en valores absolutos del atleta**
    (las zonas ya resueltas con sus umbrales, como hace la notación de intervals.icu).
  - natación: `stroke` → estilo; `mode`/`equipment` → ejercicio y material (aletas,
    tabla, palas, pull-buoy, tubo); `send_off_s` (salida cada X) **no existe** en
    Garmin → descanso calculado, o texto en la nota del paso.
  - la **descripción** lleva la notación del entrenador entera, como en
    intervals.icu.
- **Pérdidas a la vista**: lo que Garmin no sabe expresar (progresiones autorreguladas,
  `note`, salida cada X) se cuenta con el mismo criterio que
  `lib/workouts/structure-loss.ts` y se muestra en la pantalla de publicar
  («Garmin: 2 pasos van como texto»). Nunca se pierde en silencio.
- **`lib/publish/garmin-client.ts`**: crear entreno → programarlo en la fecha;
  actualizar = borrar y recrear **[VERIFICAR si hay update o id externo]**.

### 5.2 Estado e idempotencia

Garmin no ofrece, que sepamos, un `external_id` con upsert como intervals.icu
**[VERIFICAR]**. Por tanto:

- Tabla **`garmin_entrenos_publicados`**: `assignment_id`, `athlete_id`,
  `garmin_workout_id`, `garmin_schedule_id`, `fecha`, `huella` (sha256 del JSON
  enviado), `publicado_en`, `ultimo_error`. Única por `assignment_id`.
- Publicar = si no existe, crear y programar; si existe y la huella cambió, borrar y
  recrear; si la huella es igual, nada. Si la asignación se borra o cambia de día, se
  borra en Garmin.
- El estado «publicada / cambiada / pendiente / error» sale de comparar huellas (en
  intervals.icu se lee en vivo; aquí no hay API de lectura equivalente garantizada).

### 5.3 Un reloj, una vía

Si el atleta tiene Garmin directo **y** intervals.icu con `garmin_training` enlazado,
publicar en los dos le pondría **cada entreno dos veces en el reloj**. Regla: con
Garmin directo activo y el consentimiento de envío dado, el publicador manda a Garmin
y **no** a intervals.icu (o a intervals.icu solo como calendario, sin su envío a
Garmin, si el atleta lo usa para otra cosa). La pantalla de publicar dice por qué vía
va cada atleta.

### 5.4 Natación

Es el punto débil histórico (por intervals.icu está sin confirmar). Lo primero tras el
alta: publicar en una cuenta de prueba una sesión de nado de su biblioteca con
series, material y descansos, y mirar cómo queda en un reloj real.

## 6. Baja y desconexión

### 6.1 Desde la app (botón «Desconectar Garmin»)

1. Diálogo: «¿Qué hacemos con tus actividades de Garmin?» → **Conservarlas para tu
   entrenador** / **Borrarlas**.
2. `DELETE` del registro en Garmin **[VERIFICAR endpoint]**, para que deje de empujar.
3. Borrar los tokens y marcar `estado = 'baja'`.
4. Dejar de publicar; los entrenos ya programados en Garmin **se borran** (es el
   calendario del atleta; si se quedaran, cambiarían sin que nadie los mantenga).
5. Si eligió borrar: marcar sus filas de Garmin para borrado; un cron borra
   `garmin_activities`, detalles y ficheros de Storage en **≤ 30 días** (lo que
   promete la política). La fusión, al ser resolvedor, recompone sin ellos.
6. Fila en `consentimientos` retirando los dos de Garmin.

### 6.2 Desde Garmin (baja de usuario por push) → §2.5.

### 6.3 Si Garmin rescinde (§9.2, 30 días) o la propia oficiosos lo apaga

Variable `GARMIN_ACTIVO=false`: oculta la conexión, para el publicador y el endpoint
responde 410. Un script borra copias de la API y marcas (§9.5) y decide con oficiosos
qué pasa con los datos ya traídos (son del atleta: lo normal es conservarlos con su
atribución mientras sigan siendo útiles y no se diga otra cosa al atleta).

## 7. Pantallas con marca Garmin y el aviso de 30 días

Todas las pantallas que lleven marca o datos de Garmin, según las guías
<https://developer.garmin.com/brand-guidelines/overview/> **[VERIFICAR versión
vigente]**:

| Pantalla | App | Qué lleva |
|---|---|---|
| Tarjeta de conexión en Ajustes y los pasos de consentimiento | Atleta | Logo / botón «Connect with Garmin» oficial |
| Lista y detalle de actividad | Atleta | Atribución «Garmin» + modelo del dispositivo cuando la fuente que manda es Garmin |
| Ficha del atleta, «hecho» y análisis | Entrenador | La misma atribución en cada dato de Garmin (los compartidos con el entrenador cuentan como «display to third parties», §6.4) |
| Pantalla de publicar | Entrenador | «Enviado a Garmin Connect» por atleta |
| Política de privacidad | Atleta (pública; **el único texto**: `/privacy` del entrenador redirige ahí) | Mención y línea de marcas |

**§6.6: 30 días naturales de aviso** a `connect-support@developer.garmin.com` antes
de lanzar cualquiera de ellas, **con maquetas** y cómo cumplen las guías. Como el
botón de conectar ya lleva marca, **no se puede abrir la conexión a atletas hasta 30
días después del aviso**. Plan: maquetas de todas las pantallas a la vez, enviadas
**en cuanto llegue el alta**; los 30 días son el tiempo de construir. Una pantalla
nueva más adelante = otro aviso y otros 30 días. **El aviso lo envía oficiosos.**

## 8. Fases y estimación

Una persona a tiempo completo; las semanas de desarrollo caben dentro de la espera de
30 días del aviso.

| Fase | Qué | Quién | Duración |
|---|---|---|---|
| **F0 — Papeles** (ya) | Dominio y web con página de Entrenos, privacidad publicada, términos del atleta con cláusula Garmin, razón social, enviar formulario | oficiosos (+ Miguel) | Días; la respuesta de Garmin, **desconocida** (semanas) |
| **F1 — Alta recibida, día 0-2** | Leer la doc real, corregir cada [VERIFICAR] de este diseño, maquetas de §7, **enviar el aviso de 30 días** | Miguel; oficiosos envía | 2 días |
| **F2 — Conexión** | OAuth PKCE, `garmin_connections` cifrada, refresco con candado, consentimientos y tarjeta de Ajustes, desconexión | Miguel | 4-5 días |
| **F3 — Actividades** | Endpoint push + bandeja + cron, .FIT a Storage, parseo, `garmin_activities` en la fusión, triples, atribución | Miguel | 6-8 días |
| **F4 — Al reloj** | `garmin-workout.ts` (+ tests de mapeo, nado primero), cliente, publicados con huella, regla «un reloj, una vía» | Miguel | 5-7 días |
| **F5 — IA y cierre** | Corte del copiloto por consentimiento + test, borrado a 30 días, panel de fallidos, prueba con cuenta real, revisión de Garmin si la pide (§4.2) | Miguel | 3-4 días |
| **Lanzamiento** | Día ≥ 31 tras el aviso, con la política ya publicada | oficiosos decide | — |

**Total de desarrollo: ~4-5 semanas.** Lo que más puede moverlo: que la Training API
no acepte bien el nado (F4 crece), o que el .FIT llegue en el cuerpo (F3: Edge
Function).

**Migraciones previstas (ninguna aplicada; se piden antes):** `garmin_connections` +
RPCs; `garmin_bandeja`; `garmin_activities` + `garmin_activity_details` + enlace en
`private.sincronizar_hecho`; bucket `garmin-fit`; `consentimientos`;
`garmin_entrenos_publicados`.

## 9. Riesgos

1. **Competencia con TrainingPeaks (§5.2(t)).** Garmin es dueña de TP desde
   julio. Un planificador para entrenadores es su terreno. Puede rechazar el alta o
   rescindir con 30 días. Mitigación: no depender: el `.fit` descargable y
   intervals.icu siguen como plan B.
2. **intervals.icu puede cortar los datos de Garmin por su API** (lo anunció el 9-oct).
   Con Strava fuera, para un atleta con reloj Garmin **sería quedarse sin actividades**
   hasta tener Garmin directo: eso sube la prioridad del alta.
3. **Sin histórico en Starter**: el día que se conecta empieza de cero; el pasado
   sigue viniendo de intervals.icu o del importador de TrainingPeaks.
4. **Coste**: Garmin puede empezar a cobrar con 30 días de aviso (§10.1).
5. **El acuerdo público es la versión de Garmin China** (ley china, arbitraje en Nueva
   York): leer el que se acepte de verdad.
