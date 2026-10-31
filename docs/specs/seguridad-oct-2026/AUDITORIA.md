# Auditoría de seguridad — entrenador + Nexo (31-oct-2026)

Solo lectura: código de los dos repos (`entrenos-online`, `entrenos-atleta`),
la BD de producción (`nlxoxzvtykvjuzbwkubs`: políticas, funciones, privilegios,
buckets, advisors) y los ajustes públicos de Auth. Nada se explotó en vivo ni
se escribió en producción.

**Lo que hoy sostiene la seguridad** (y está bien): ninguna de las dos apps usa
la service role en ejecución, así que todo pasa por RLS; la autenticación usa
`getUser()`; cron, webhook y MCP comparan secretos en tiempo constante; el OAuth
de intervals.icu valida `state`; no hay SSRF ni secretos en el historial git;
el único HTML inyectado pasa por DOMPurify; el service worker no guarda datos
personales; **el registro público de Auth está cerrado** (`disable_signup: true`,
comprobado en vivo), así que el atacante posible es un atleta invitado o el
propio entrenador, no cualquiera de internet.

**El problema de fondo**: la base no distingue entrenador de atleta. Toda acción
y ruta del entrenador pide solo «hay sesión», y la RLS de `athletes`
(`coach_id = auth.uid()`) no mira el rol. Un atleta con su sesión es
«entrenador» de un espacio propio vacío. Casi todo lo grave sale de ahí.

## Altos

| # | Qué | Dónde | Estado |
|---|---|---|---|
| A1 | **Un atleta lee las actividades de otro atleta (pulso, potencia, GPS) y escribe en su reloj.** `icu_save_connection` deja al atleta poner cualquier `intervals_icu_athlete_id` en su ficha y token nulo; entonces `resolveIcuCredential` usa la clave del ENTRENADOR, que ve a todos sus atletas. «Traer ya» o el cron guardan las actividades de la víctima en la ficha del atacante; «Mandar a mi reloj» escribe en el calendario de la víctima. Datos de salud: RGPD categoría especial. | RPC `public.icu_save_connection` (BD) · `lib/intervals/credentials.ts:46-69` · callback en `entrenos-atleta/app/api/intervals-icu/callback/route.ts:65` | CONFIRMADO en BD y código |
| A2 | **Toma de cuenta de un atleta recién invitado.** Cualquier sesión (A3) puede crear fichas propias y escribir `athletes.user_id` (privilegio de columna concedido, **ningún trigger** en `athletes`). La Edge Function `acceso-atleta` (`conCuenta`) genera un enlace `recovery` para el correo del usuario de `user_id` **sin compararlo con el de la ficha** y lo devuelve a quien llama. Hoy hay 0 cuentas sin primer inicio de sesión, pero cada invitado nuevo lo es hasta que entra. Requiere conocer el UUID de la víctima. Variante sin condiciones: apuntar `user_id` a otro atleta le rompe la app (dos fichas → `maybeSingle` falla). | `supabase/functions/acceso-atleta/acceso.ts:256-263` · policy `athletes_owner` | CONFIRMADO en código y BD; latente |
| A3 | **El atleta opera como entrenador.** `requireUser()` (`lib/auth.ts:70`) no mira el rol en ~86 ficheros de acciones ni en las rutas `ai/*`, `chat`, `coach/*`, `corpus/*`. Habilita A2, el gasto de IA (M1) y la ocupación de correos ajenos: el correo de atleta es único en la BD, así que crear antes la ficha con el correo de alguien bloquea su alta real y enumera quién está dado de alta. | `lib/auth.ts` · `athletes_owner` · `lib/athletes/alta.ts:221` | CONFIRMADO |

## Medios

| # | Qué | Dónde |
|---|---|---|
| M1 | IA de pago sin rol ni cuota: chat, `regenerate-block-structure` (sin límite ni `maxOutputTokens`), `propose-progression`, voz, 12 acciones de IA (catálogo, revisión experta, copilotos…). El limitador vive en memoria de cada instancia. | `app/api/ai/*`, `app/api/chat/route.ts:257`, `lib/rate-limit.ts` |
| M2 | El chat acepta el historial entero del cliente sin tope de mensajes ni caracteres (tokens de entrada pagados ×20/min). | `app/api/chat/route.ts:300-358` |
| M3 | Un atleta marca como hecha la sesión de OTRO y le escribe TSS/ECO: `intervals_activities` no valida `matched_assignment_id` y el trigger `private.sincronizar_hecho` es SECURITY DEFINER. Necesita el UUID de la sesión. `injury_reports` ya lo hace bien. | policy `intervals_activities_athlete_all` · `entrenos-atleta/app/(app)/actividades/pair-actions.ts:56` |
| M4 | Redirección abierta en Nexo: `destinoSeguro` deja pasar `/\t/evil.com`, que el navegador resuelve a `evil.com`. Phishing desde el dominio de confianza. | `entrenos-atleta/lib/supabase/enlace-de-correo.ts:34-37` · `app/auth/confirm/route.ts` |
| M5 | Ninguna de las dos apps manda cabeceras de seguridad (CSP, `frame-ancestors`, nosniff, Referrer-Policy): clickjacking sobre «Aceptar», «Borrar atleta», «Desconectar». | `next.config.ts` y `vercel.json` de ambos |
| ~~M6~~ | **Corregido al arreglar: no era explotable.** Las dos políticas `alta_invitaciones_completar_suyo*` son RESTRICTIVAS en producción, así que se suman con AND a las `_coach_*`, que ya exigen `coach_id = auth.uid()`. Se rehicieron igualmente para que cada una se sostenga sola. | políticas en BD |

## Bajos

- `workout_variations` se lee **sin sesión** (`variations_select` para `public` con `true`): la biblioteca sale con la clave anon.
- Token de intervals.icu en claro en `intervals_icu_connections` (bien aislado por RLS; sin cifrar en reposo → Vault).
- `icu_save_platforms`: el atleta puede escribir «le llega al reloj: sí» falso.
- Mensajes crudos de Postgres devueltos al cliente (`coach/recompute-tss`, `coach/repair` sin validar uuid; ~15 acciones en `library/*`, `athletes/*`).
- `.or()` sin escapar comas/paréntesis en `lib/athletes/queries.ts:215` (limitado por RLS).
- `deps.userId` aceptado desde el cliente en `lib/athletes/field-actions.ts:68-87` (la RPC lo frena hoy).
- `upsert_athlete_field_atomic` guarda `p_updated_by` sin validar: el historial de cambios es falsificable.
- Inyección de instrucciones al copiloto vía nombre de carrera del atleta (`lib/ai/tools.ts:548`); como mucho cancela/crea propuestas pendientes.
- `zod` 4.4.3 con aviso alto (GHSA-mrhx-c7xc-m3w5) en los dos repos → `^4.6.6`; `shadcn` en `dependencies` arrastra 4 avisos de CLI → a `devDependencies`.
- MCP: clave que salta RLS, sin límite de peticiones (no desplegar sin decidirlo).
- Nexo: buscador IA de «Dónde entrenar» sin límite por atleta; borrador del alta (lesiones, ciclo menstrual) en `localStorage`; `href` de OSM sin validar `https?://`; Open-Meteo, Overpass y BRouter reciben la ubicación y no figuran en `/privacidad`.
- Auth: protección de contraseñas filtradas desactivada; OTP > 1 h.
- Advisors: `fn_alta_resuelta` sin `search_path`; extensión `vector` en `public`; tabla `respaldo_20261012500000_limitador` olvidada.

## Estado de los altos (31-oct, tarde)

Arreglados en código y en la migración `supabase/migrations/20261031120000_seguridad_altos.sql`,
**pendiente de aplicar en el editor de Supabase**, y validados por un agente con
encargo de tumbarlos:

- **A1**:
  - `icu_save_connection` exige token y ya no escribe el id de la ficha; el id va a `intervals_icu_connections.icu_athlete_id`, solo informativo.
  - Solo las fichas de un coach/admin pueden llevar id de intervals.icu, y el id normalizado es único.
  - El id que teclea el atleta en el alta ya no pasa a la ficha: se ve en la revisión y lo pone el entrenador.
  - El emparejado automático (cron y «Ya lo he hecho») ya no enlaza por nombre, porque el nombre lo escribe el atleta; eso se queda como candidato para el entrenador.
- **A2**:
  - Trigger que hace `athletes.user_id` inmutable para `authenticated`/`anon`.
  - `acceso-atleta` compara el correo de la cuenta con el de la ficha antes de dar un enlace, en `supabase/functions/acceso-atleta/acceso.ts`. **Pendiente de desplegar** (producción tiene la versión 3, sin ese cambio).
- **A3**:
  - En el código: `requireCoach` / `requireCoachPage` / `getCurrentCoach` / `coachDeLaRuta` en todas las acciones, páginas y rutas del entrenador, más un test-guardia que falla si alguna nueva se queda sin puerta. Una cuenta de atleta que entra en esta app va a `/sin-acceso`.
  - En la BD: `fn_es_entrenador()` en políticas RESTRICTIVAS de INSERT/UPDATE de 13 tablas raíz.

**Cambia de comportamiento**: conectar intervals.icu por OAuth desde Nexo ya no
rellena el id de la ficha. Hoy nadie lo usa (0 tokens en producción). Si se
quiere recuperar, el código tendría que usar `icu_athlete_id` de la conexión
cuando la credencial es el token del atleta.

Quedan abiertos, de baja severidad: la cuenta `prueba` cuenta como entrenador y
puede ocupar correos; `/logout` acepta GET (CSRF de cierre de sesión).

## Orden de arreglo propuesto

1. **A1**: `icu_save_connection` sin `p_icu_athlete_id` desde el cliente (que el id lo escriba solo el callback del servidor con el que devuelve intervals.icu) y token obligatorio.
2. **A2+A3**: `fn_es_entrenador()` en el `WITH CHECK` de `athletes_owner`, `athlete_groups`, `alta_invitaciones`; trigger que haga `athletes.user_id` inmutable salvo de nulo a valor por `handle_new_user`; en `conCuenta`, exigir `u.email = ficha.email`; `requireCoach()` en acciones y rutas del entrenador.
3. **M1/M2**: cuota diaria por usuario leída de `ai_usage`; tope al historial del chat.
4. **M3–M6**: `WITH CHECK` de `intervals_activities`; `destinoSeguro` resolviendo con `new URL` y comparando origen; bloque `headers()`; rehacer las dos políticas de `alta_invitaciones`.
5. Bajos, en una tanda.

Lo que NO se cubrió: lectura línea a línea de la mayoría de las 28.800 líneas de
acciones (se muestrearon las que usan ids o IA) y las políticas de cada tabla
hija con vínculos cruzados (`group_id`/`workout_id` de otro entrenador en un
`WITH CHECK`). Merece una segunda pasada tras arreglar A3.
