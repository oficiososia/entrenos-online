# El chat del grupo — diseño (fase 1)

> Encargo del 11-nov-2026. Un chat de grupo «como WhatsApp» entre el
> entrenador y los atletas de cada grupo, en Nexo y en la app del entrenador,
> con un horario semanal y quedadas fijados arriba y avisos automáticos del
> sistema. **Esto es solo el diseño:** no hay código de las apps ni migración
> aplicable. La migración se describe en §4 y se escribirá en la fase 2
> (probada en PGlite y sin aplicar).
>
> Maquetas: [`maquetas/nexo-390.html`](maquetas/nexo-390.html) (el atleta, a 390)
> y [`maquetas/entrenador-escritorio.html`](maquetas/entrenador-escritorio.html)
> (el entrenador, a 1440 y en iPad). Capturas de comprobación en
> `maquetas/capturas/`.

---

## 0. En una frase

**Una tabla de mensajes por grupo, una tabla de «citas» (horario fijo y
quedadas) y un tipo de mensaje «sistema»**, todo leído y escrito por RPC con el
patrón rápido de `fn_mis_*_ids`; tiempo real con el mismo Realtime de
`/mensajes` y **solo con el chat abierto**; los avisos del sistema salen del
cron de grupo que ya existe más **un segundo cron diario** (la víspera), y por
push con el emisor de `lib/push/`. El tablón **se funde** en el chat: un
anuncio es un mensaje del entrenador fijado (recomendación, D1).

---

## 1. Lo que ya existe y se reutiliza (censo antes de diseñar)

Regla del dueño: *un concepto, un sitio*. Antes de añadir nada, esto es lo que
hay y qué papel juega:

| Concepto | Dónde vive hoy | En el chat del grupo |
|---|---|---|
| El grupo y quién es miembro | `athlete_groups`, `athlete_group_members` (PK `athlete_id`: un atleta, un grupo) | **El chat ES del grupo**: no hay tabla de «conversaciones» ni de «participantes». Quien es miembro, lee; quien deja el grupo, deja de leer |
| Nombre que ve el grupo | `private.grupo_nombre_visible` («Ana G.») | El mismo. Nunca apellido entero, email ni teléfono |
| Menores de 16 | `private.grupo_es_menor` (sin fecha = adulto) | La misma regla (D5) |
| Chat 1-a-1 entrenador↔atleta | `coach_athlete_messages`, `lib/messages/`, `components/messages/` (entrenador), `components/coach-chat/` (Nexo) | **No se toca su tabla.** Se reutilizan sus PIEZAS: burbuja, compositor, separadores de día, grabador de audio, compresión de foto (`attachment-client.ts`), y el hook de Realtime (`use-messages-realtime.ts` / `use-coach-channel-realtime.ts`) generalizado a «tabla + topic» |
| Bandeja `/mensajes` del entrenador | `components/messages/messages-inbox.tsx`, `inbox-list.tsx` | Los chats de grupo entran **como filas fijadas arriba de la misma lista** (icono de grupo, no leídos), no en una pantalla nueva |
| Tablón del grupo | `grupo_tablon` + RPC `grupo_tablon_*`, bucket `grupo-adjuntos` | Se funde (D1): el anuncio fijado es un mensaje del entrenador con `fijado`. El bucket se reutiliza (carpeta `<group_id>/chat/`) |
| Aplausos y comentarios | `grupo_aplausos`, `grupo_comentarios` (sobre ítems del feed) | **Se quedan en el feed.** Comentan un entreno; el chat es la conversación del grupo. No se duplican |
| Emisor push | `lib/push/emisor.ts`, `payload.ts`, `send-core.ts`; destinos por RPC con secreto (`grupo_push_destinos_*`, `grupo_push_soltar*`) | Un cableado nuevo, `lib/push/grupo-chat-push.ts`, con su RPC de destinos; el emisor no cambia |
| Agrupar avisos | `grupo_avisos_enviados` (motivo `aplauso`/`comentario`) | Se amplía el `check` con `chat` y `cita`: la misma tabla limita la frecuencia |
| Cron de grupo | `app/api/cron/grupo` (06:00 UTC), `lib/grupo-social/cron-insignias.ts`, secreto `grupo_cron` | Se le añade una pasada «al chat» (logros y tiempo del día). Y un cron NUEVO de víspera (§5.2) que reutiliza el mismo secreto |
| Logros | `lib/grupo-social/insignias.ts`, `logros.ts`, `avisos-metas.ts`, `metas-mes*.ts` | Su salida (insignia nueva, meta del mes, récord) se convierte en mensaje de sistema, con **las mismas reglas de consentimiento** |
| Previsión | `lib/meteo/open-meteo.ts` (ESPEJO en las dos apps), `prevision-del-dia.ts`, `mejor-hora.ts` (frío < 8 °C, WBGT), `resumen-del-dia.ts` (`VIENTO_RELEVANTE`), `sesion-al-aire-libre.ts`, `localidad.ts` (geocoding) | Una regla pura nueva, `tiempo-adverso.ts`, que **compone** esos umbrales (no inventa ninguno) |
| Plazos RGPD | `lib/rgpd/plazos.ts`, `purga.ts`, RPC `rgpd_purga`, `rgpd_borrar_atleta`, `borrado-de-atleta.ts` | Un plazo nuevo con nombre y una línea más en la purga y en el borrado |
| Descargar mis datos | `entrenos-atleta/lib/rgpd/mis-datos.ts` (`SECCIONES_DE_MIS_DATOS`) | Una sección nueva: «Mensajes del grupo» |
| RLS rápida | `fn_mis_atletas_ids()`, `fn_mis_atletas_gestionados_ids()` (20261108160000) | Dos hermanas: `fn_mis_grupos_ids()` y `fn_mis_grupos_gestionados_ids()` |

**Riesgo de duplicado que el dueño debe ver (D6).** «Piscina L-X-V 7:00» se
parece a dos conceptos que ya existen: `athlete_groups.available_days` (días de
referencia del grupo, que hoy el motor no lee) y `equipment_profile.pool_days`
del atleta (sus días de piscina, que el motor sí lee). El horario del chat es
otra cosa —**una cita social con hora y lugar**— y en la fase 1 no alimenta al
motor. Si algún día debe hacerlo, será leyendo de aquí, no copiando.

---

## 2. Qué ve cada uno

### 2.1 El atleta en Nexo (móvil 390 primero)

- **Dónde.** La pestaña «Grupo» ya tiene el segmentado **Grupo · Entrenador**.
  Pasa a tres: **Chat · Grupo · Entrenador**, y «Chat» se abre por defecto si
  hay mensajes sin leer. Ruta propia `/grupo/chat` (los avisos push apuntan
  allí, como `/coach`). El punto de no leídos va en la pestaña «Grupo» de la
  barra.
- **Cabecera** sobre el cielo corto de Amanecer (`<Cielo alto="corto">`): nombre
  del grupo, «12 miembros · Entrenador: Miguel B.», y el botón de ajustes del
  chat (avisos).
- **Lo fijado** (el «pin»), justo debajo, en un vidrio plegable:
  - **Horario**: una línea por cita fija — «Piscina · L X V · 7:00 · CN
    Alcobendas». Si la próxima está cancelada o movida, se ve tachada con el
    cambio.
  - **Próxima quedada**: día, hora, lugar, y el tiempo previsto a esa hora si
    es al aire libre (icono + temperatura + lluvia %, los componentes de
    `components/meteo/`). Tocar abre la hoja con las demás y «Cómo llegar»
    (enlace al mapa, sin guardar nada).
  - **Anuncio fijado** del entrenador (lo que hoy es el tablón).
  - Plegado, ocupa una línea: «Próxima: mañana 7:00 Piscina · Sábado 8:30
    Tirada larga ☂ 60 %».
- **Mensajes**: burbujas de Nexo (`--radio-burbuja`, esquina del autor
  recogida); las tuyas en `--color-mia`; las del entrenador en el azul del
  entrenador (`--color-coach`) con su etiqueta «Entrenador»; las de los
  compañeros en vidrio con el nombre arriba en `--color-fg-muted` (nunca
  colores por persona: son 12 tonos sin significado). Separadores de día.
  Responder citando (deslizar o mantener) y fotos.
- **Mensajes del sistema**: centrados, sin burbuja, en una pastilla de vidrio
  con icono de 16: recordatorio, cambio, cancelación (rojo
  `--color-danger-text`), tiempo adverso (ámbar `--color-warning-text`),
  logro (latón SOLO como borde: el latón nunca es texto).
- **Compositor** flotante de vidrio, igual que `/coach`: adjuntar foto, campo
  píldora de 48, enviar en oro. Si el entrenador te silenció: el compositor
  se cambia por una línea «El entrenador ha pausado tus mensajes hasta el
  jueves» (sin botón).
- **Ajustes del chat** (hoja): Avisos → *Todos* · *Solo entrenador y avisos* ·
  *Ninguno*. Es la preferencia del atleta; no se mezcla con el silencio que
  pone el entrenador.

### 2.2 El entrenador (escritorio e iPad)

- **Dónde.** En `/mensajes`, la lista izquierda gana una sección «Grupos»
  encima de los atletas (mismo componente de fila, con icono de grupo y
  contador). A la derecha, el hilo. Y en la ficha del grupo, la pestaña
  **Comunidad** enlaza a su chat (el tablón de esa pestaña desaparece si D1 es
  «fundir»).
- **Tres columnas a ≥ 1280**: lista · hilo · panel «Fijado» (horario,
  quedadas, anuncios) editable. En iPad horizontal (1024–1279) el panel pasa a
  una hoja lateral con el botón «Horario y quedadas»; en iPad vertical (768)
  la lista se pliega como hoy en `/mensajes`.
- **Moderación**, en el menú de cada mensaje (clic derecho o «⋯» al pasar; en
  iPad, mantener pulsado — **sin depender del hover**): Responder · Fijar ·
  Borrar. En el menú del autor: **Silenciar** (1 h · 24 h · 7 días · hasta que
  lo quite) y «Ver ficha».
- **Leído por**: en SUS mensajes, «Leído por 8 de 12» (contado de las marcas
  de lectura; sin lista de nombres). Los atletas no ven lecturas de nadie.
- **Horario fijo**: deporte, título, días (chips L–D), hora, duración, lugar
  (buscador de municipio/instalación, `BuscadorDeSitios` + `localidad.ts`) y
  «al aire libre» (se propone solo según el deporte, como
  `sesion-al-aire-libre.ts`, y él lo corrige). «Cancelar solo el jueves 14»
  o «Mover solo esta» crean una excepción, no tocan la regla.
- **Quedada puntual**: fecha, hora, lugar, nota. Editar o cancelar publica
  solo el aviso al chat.
- Tabla densa, sin textos explicativos (preferencia del dueño, 14-oct).

### 2.3 Qué ve cada atleta de los demás (privacidad)

| Ve | No ve nunca |
|---|---|
| Nombre visible («Ana G.») e iniciales en el avatar | Apellido entero, email, teléfono, foto de perfil (privada desde el 1-nov) |
| Lo que cada uno escribe en el chat y sus fotos | Si alguien leyó un mensaje, cuándo se conectó, «escribiendo…» |
| Que un mensaje fue borrado («Mensaje borrado por el entrenador») | El texto borrado (se vacía en la base) |
| Logros **solo de quien comparte insignias** (`comparte_insignias`) | Logros de quien no consiente, de menores de 16, cifras personales |
| Metas del grupo con la regla de `meta_minimo_participantes` | Quién va por detrás, rachas (delatan lesiones) |
| Que alguien está silenciado: **no** (solo lo ve él y el entrenador) | Motivo del silencio |

El chat no exige el consentimiento social de compartir entrenos: escribir en el
chat es un acto voluntario del propio atleta (base: la ejecución del servicio,
art. 6.1.b), y lo que se publica de él sin escribirlo él (logros) sigue
atado a su interruptor.

---

## 3. Fusión o convivencia con el tablón (D1)

| | **A. Fundir: el tablón pasa a ser «anuncio fijado» del chat** (recomendada) | **B. Convivir: tablón para anuncios, chat para conversar** |
|---|---|---|
| Para el entrenador | UN sitio para escribir al grupo; fija lo importante | Dos sitios: tiene que decidir cada vez dónde va algo |
| Para el atleta | Lo fijado arriba del chat; lo ve aunque no consienta compartir | Anuncios que se pierden debajo de rankings y feed |
| Un concepto, un sitio | Un solo «fijado» (el de la cabecera del chat) | Dos «fijados» (tablón fijado y fijado del chat): el miedo del dueño |
| Coste | Migrar `grupo_tablon` → mensajes (pocas filas) y quitar `grupo_tablon_*`, `tablon-push.ts`, `tablon.tsx` en el mismo paso | Nada que migrar, pero dos pantallas, dos avisos push, dos moderaciones |
| Riesgo | Un anuncio puede quedar enterrado si no se fija → el fijado lo resuelve | Ninguno técnico |
| Lo que queda en «Grupo» | Feed, metas, rankings, vitrina. La tarjeta de arriba enseña el anuncio fijado **leído del chat** (misma fila, no copia) | Igual que hoy |

Con A, `grupo_tablon` se queda solo-lectura hasta comprobar la migración y se
retira después con `git grep` (norma del dueño: retirar lo viejo en el mismo
arco). Aplausos y comentarios **no** se funden: hablan de un entreno concreto.

---

## 4. Modelo de datos (migración descrita, NO escrita)

Fichero previsto: `supabase/migrations/2026111xxxxxxx_grupo_chat.sql`.
ADITIVA e IDEMPOTENTE, al estilo de `20261101160000_grupo_social.sql`;
probada sobre PGlite con un `lib/grupo-chat/migracion-grupo-chat.test.ts`
(como `migracion-grupo-social.test.ts`), **sin aplicar**: la pega el dueño.

### 4.1 Funciones de RLS rápida (hermanas de `fn_mis_atletas_ids`)

```sql
-- Los grupos del atleta con sesión, UNA vez por consulta.
create or replace function public.fn_mis_grupos_ids() returns uuid[]
  language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(m.group_id), '{}'::uuid[])
    from athlete_group_members m
   where m.athlete_id = any ((select public.fn_mis_atletas_ids())::uuid[]);
$$;
-- Los grupos del entrenador con sesión.
create or replace function public.fn_mis_grupos_gestionados_ids() returns uuid[]
  language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(g.id), '{}'::uuid[])
    from athlete_groups g where g.coach_id = (select auth.uid());
$$;
-- revoke de public/anon, grant a authenticated y service_role (como las otras).
```

Toda policy de lectura usa la forma que el planificador evalúa una sola vez
(initPlan): `group_id = any ((select public.fn_mis_grupos_ids())::uuid[])`.

### 4.2 Tablas

**`grupo_chat_mensajes`** — el chat.

| Columna | Tipo | Nota |
|---|---|---|
| `id` | uuid pk | |
| `group_id` | uuid → `athlete_groups` on delete cascade | EL canal |
| `tipo` | text check in (`texto`, `sistema`) | |
| `autor_user_id` | uuid → `auth.users` on delete cascade | NULL en `sistema` |
| `autor_athlete_id` | uuid → `athletes` on delete cascade | NULL = el entrenador (o sistema). La cascada ES el borrado RGPD de sus mensajes |
| `cuerpo` | text | 1..2000 vivo; `''` si borrado (check como `grupo_comentarios_cuerpo_valido`) |
| `sistema_clave` | text check in (`recordatorio`, `cita_nueva`, `cita_cambiada`, `cita_cancelada`, `tiempo_adverso`, `logro_insignia`, `logro_meta`, `logro_record`, `silencio`) | Solo en `sistema` |
| `sistema_datos` | jsonb, ≤ 1000 bytes | Lo que pinta la pastilla (cita_id, fecha, hora, cifras de tiempo). Nunca datos de salud |
| `cita_id` | uuid → `grupo_citas` on delete set null | El aviso enlaza a su cita |
| `respuesta_a` | uuid → self on delete set null | Citar un mensaje |
| `adjunto_path`, `adjunto_mime`, `adjunto_bytes` | | Como `grupo_tablon`: bucket `grupo-adjuntos`, ruta `<group_id>/chat/<uuid>.jpg`, solo imagen, ≤ 2 MB tras comprimir |
| `fijado_en`, `fijado_por` | timestamptz, uuid | Solo el entrenador. Tope de 3 fijados por grupo (trigger) |
| `creado_en` | timestamptz default now() | |
| `borrado_en`, `borrado_por` | | Borrado LÓGICO: Realtime manda un UPDATE y los clientes lo quitan (un DELETE físico no pasa por la RLS de Realtime y no se puede filtrar) |
| `clave_unica` | text unique null | Idempotencia de los avisos de sistema: `recordatorio:<cita>:<fecha>` — el cron puede repetirse sin duplicar |

Índices: `(group_id, creado_en desc)` (la página), parcial
`(group_id) where fijado_en is not null`, `(autor_athlete_id)` para el borrado y
la descarga, parcial `(creado_en) where adjunto_path is not null` para la
purga de fotos.

**`grupo_chat_lecturas`** — no leídos y «leído por N».
`(group_id, user_id) pk, leido_hasta timestamptz`. Una fila por persona y
grupo; se actualiza con `grupo_chat_marcar_leido` (como mucho una escritura
cada 30 s por cliente: al abrir y al llegar al final).

**`grupo_citas`** — horario fijo y quedadas en UNA tabla (un concepto: «cuándo
y dónde nos vemos»).

| Columna | Nota |
|---|---|
| `id`, `group_id`, `creado_por` | |
| `tipo` | `horario` (se repite) · `quedada` (una vez) |
| `titulo` (1..80), `deporte` | deporte con el vocabulario de `lib/workouts/codigos.ts` |
| `dias_semana` int[] ⊂ {1..7} | solo `horario` |
| `fecha` date | solo `quedada` |
| `hora` time, `duracion_min` smallint | hora local de Madrid |
| `vigente_desde`, `vigente_hasta` date | solo `horario` (temporada de piscina) |
| `lugar_nombre` (≤ 120), `lugar_lat`, `lugar_lon` numeric(5,2) | redondeado a 2 decimales (~1 km), como la localidad del tiempo. Sin dirección exacta guardada |
| `al_aire_libre` boolean | decide si se mira el tiempo |
| `nota` (≤ 500) | |
| `recordar` text check in (`vispera`, `no`) | D2 |
| `cancelada_en` | quedada cancelada / horario dado de baja |

**`grupo_citas_excepciones`** — «el jueves 14 no hay piscina» sin tocar la
regla. `(cita_id, fecha) pk, estado (cancelada|movida), nueva_hora, nuevo_lugar_*,
nota`.

**Columnas nuevas en tablas que ya existen** (para no crear conceptos):

- `athlete_group_members.chat_silenciado_hasta timestamptz` (+ `_por`,
  `_desde`). El silencio es del ENTRENADOR sobre un MIEMBRO: va en la
  pertenencia, que ya es suya por RLS. `'infinity'` = hasta que lo quite.
- `grupo_social_ajustes.chat_avisos text check in ('todo','entrenador','nada')
  default 'todo'`. La preferencia es del ATLETA, junto a sus otros ajustes del
  grupo (y ya sale en «Descargar mis datos»).
- `grupo_avisos_enviados.motivo` admite también `chat` y `cita`.

### 4.3 RLS y RPC

Todas las tablas con RLS. **Lectura** directa (la necesita Realtime):
miembros y entrenador del grupo, con las dos funciones de §4.1. **Ninguna
escritura directa**: todo por RPC `SECURITY DEFINER`
(`search_path = pg_catalog, public`, sin EXECUTE para public/anon).

| RPC | Quién | Qué |
|---|---|---|
| `grupo_chat_leer(p_group_id, p_antes, p_limite=50)` | miembro o entrenador | Página por cursor (`creado_en, id`), con `autor_nombre` ya resuelto por `grupo_nombre_visible`; texto vacío si borrado |
| `grupo_chat_enviar(p_group_id, p_cuerpo, p_adjunto…, p_respuesta_a)` | miembro no silenciado, o el entrenador | Comprueba pertenencia, silencio, menor (D5), tope de **20 mensajes/min** por autor; devuelve la fila |
| `grupo_chat_borrar(p_id)` | su autor o el entrenador del grupo | Vacía el texto, quita el adjunto (devuelve la ruta para borrarla de Storage con la sesión) |
| `grupo_chat_fijar(p_id, p_fijado)` | entrenador | Tope de 3 |
| `grupo_chat_silenciar(p_athlete_id, p_hasta)` | entrenador del grupo | `null` = quitar el silencio. Escribe un mensaje de sistema `silencio` visible **solo** para él y el entrenador (filtro en la policy por `sistema_datos->>'para'`) |
| `grupo_chat_marcar_leido(p_group_id)` | miembro o entrenador | `leido_hasta = now()` |
| `grupo_chat_no_leidos()` | cualquiera | Atleta: su grupo. Entrenador: por grupo. Para el punto de la barra y `/mensajes` |
| `grupo_chat_leido_por(p_ids uuid[])` | entrenador | «Leído por N de M» de sus mensajes |
| `grupo_citas_leer(p_group_id)` / `grupo_citas_guardar(...)` / `grupo_citas_cancelar(p_id, p_fecha default null)` | lee cualquiera del grupo; escribe el entrenador | Guardar o cancelar escribe A LA VEZ el mensaje de sistema (`cita_nueva`, `cita_cambiada`, `cita_cancelada`) en la misma transacción |
| `grupo_chat_sistema(p_secreto, p_mensajes jsonb)` | CRON (`grupo_cron`) | Inserta avisos con `clave_unica` (repetir no duplica) y devuelve solo los nuevos |
| `grupo_push_destinos_chat(p_secreto, p_mensaje_id)` | servidor (secreto) o entrenador | Destinos según `chat_avisos` y la ventana de agrupado; nunca al autor; nunca endpoints al JWT de un atleta (lección del validador del 2-nov) |

Storage: el bucket `grupo-adjuntos` ya existe; su policy de INSERT es solo del
entrenador → se amplía para que un miembro suba bajo `<su group_id>/chat/`.

### 4.4 Tiempo real: por qué Realtime y cuánto cuesta

- **Ya se usa.** `coach_athlete_messages` está en la publicación
  `supabase_realtime` y los dos hooks existen. Se añade
  `grupo_chat_mensajes` a la publicación y se generaliza el hook (un único
  `useTablaEnVivo({tabla, filtro})` en cada app; los dos actuales pasan a
  usarlo en el mismo paso).
- **Solo con el chat en pantalla.** Se suscribe al montar `/grupo/chat` (o el
  hilo de `/mensajes`) y se da de baja al salir o al ocultarse la pestaña
  (`visibilitychange`); al volver, una lectura de lo que falte desde el último
  `creado_en`. **Nunca sondeo.** Fuera del chat, el aviso llega por push.
- **Coste.** Cada INSERT hace que Realtime compruebe la RLS una vez por
  suscriptor conectado a esa tabla. Con el filtro `group_id=eq.<id>` del lado
  del servidor y la RLS de §4.1 (una consulta indexada), un grupo de 15 con 4
  personas mirando y 60 mensajes al día son ~240 comprobaciones diarias:
  despreciable para Nano. Cuota gratuita: 200 conexiones simultáneas y 2 M
  mensajes al mes; un club pequeño no pasa de decenas.
- **Alternativas consideradas.** (1) *Broadcast* con disparador
  (`realtime.broadcast_changes`) y canales privados: escala mejor, pero mete
  `realtime.messages` y otra forma de autorizar; no compensa hasta cientos de
  conectados — queda apuntado como salida. (2) Sin tiempo real (lectura al
  enfocar + push): funciona, pero el chat de grupo con conversación viva se
  siente roto; el hook ya degrada así si el websocket falla.

---

## 5. Los avisos del sistema

### 5.1 Qué aviso, cuándo y por dónde

| Aviso | Cuándo | Chat | Push |
|---|---|---|---|
| **Cita nueva / cambiada / cancelada** | Al guardar el entrenador (misma transacción) | Sí | Sí, a todos los que no tengan `chat_avisos='nada'`, con `after()` como `tablon-push.ts` |
| **Recordatorio** | La víspera (§5.2) de cada cita con `recordar='vispera'` | Sí | Sí |
| **Tiempo adverso** | En el recordatorio de la víspera, y otra vez en la pasada de las 06:00 UTC si la previsión EMPEORA para las citas de hoy | Sí, como pastilla ámbar con la cifra («Lluvia 70 % a las 8:00 · rachas de 45 km/h») | Sí, solo si el cambio es nuevo (no repite lo de la víspera) |
| **Logro: insignia** | Cron 06:00 tras `grupo_otorgar_insignias` | Sí, «Ana G. ha ganado *Racha de 8 semanas*», **solo si comparte insignias** y es mayor de 16 | **No** (ya existe el aviso personal de la insignia; repetirlo al grupo sería ruido) |
| **Logro: meta del mes / récord del grupo** | Los cierres que ya calcula `avisos-metas.ts` | Sí, sin cifras de nadie («El grupo ha cumplido 3 de 4 metas de octubre») | No (ya existe «cierre del mes») |
| **Mensaje del entrenador** | Al enviar | — | Sí, siempre que `chat_avisos ≠ 'nada'` |
| **Mensaje de un compañero** | Al enviar | — | Agrupado: como mucho **1 aviso cada 30 min por grupo** («3 mensajes nuevos en Tritones»), solo con `chat_avisos='todo'` (D3) |

Sin claves VAPID (como hoy en el cron): se escribe todo en el chat y no se
manda nada; el aviso saldrá en el siguiente evento cuando haya claves.
El entrenador no recibe push (no tiene suscripciones; decisión del 1-nov: «solo
recibe avisos el atleta»); ve los no leídos en `/mensajes`.

### 5.2 Por qué «la víspera» y no «una hora antes»

Los crons de Vercel en el plan gratuito corren **una vez al día** y con holgura
de hasta una hora. Un recordatorio «1 h antes» exige algo que despierte cada
15 min. Opciones:

1. **Segundo cron diario de Vercel a las 18:00 UTC** (19:00/20:00 en Madrid):
   recuerda TODAS las citas del día siguiente con su tiempo previsto. Cero
   infraestructura nueva, ideal para el «7:00 piscina» (el aviso a las 6:00
   llega tarde). **Recomendado (D2).**
2. **pg_cron + pg_net en Supabase** (incluidos en el plan gratuito): una
   función SQL cada 15 min que solo llama a Vercel si hay algo que mandar.
   Permite «X horas antes». Coste en disco: `cron.job_run_details` crece 96
   filas/día y hay que purgarlo (otro job diario); `net._http_response`
   caduca sola a las 6 h. Queda como fase 4 si el dueño lo pide.

### 5.3 La regla de «tiempo adverso» (pura, sin umbrales nuevos)

`lib/meteo/tiempo-adverso.ts` (entrenador, ESPEJO en Nexo para que la tarjeta
de la cita diga lo mismo que el aviso) recibe las franjas horarias de la
duración de la cita y devuelve `null` o los motivos, usando SOLO umbrales que
ya existen:

- **Lluvia**: alguna hora de la cita NO es seca según
  `REGLA_SECO_POR_DEFECTO` de `ventanas-secas.ts` (probabilidad ≥ 30 % o
  lluvia ≥ 0,2 mm); el aviso dice la probabilidad máxima y los mm. Si al
  dueño le salta demasiado, el corte es un parámetro con nombre, no un número
  suelto (norma de doctrina configurable).
- **Viento**: `VIENTO_RELEVANTE` de `resumen-del-dia.ts`.
- **Frío**: `MEJOR_HORA.umbralFrioC` (8 °C) de `mejor-hora.ts`.
- **Calor**: `PARAMETROS_AJUSTE_CALOR_POR_DEFECTO.wbgtOptimoMax` (WBGT), solo
  carrera, como el aviso de calor de «Hoy».
- **Tormenta**: `weather_code` 95–99 de Open-Meteo.

Solo para citas `al_aire_libre`. La previsión se pide **una vez por lugar y
pasada** (`obtenerPrevisionHoraria`, ESPEJO ya presente en el entrenador),
dentro de los 7 días que cubre. Plan gratuito de Open-Meteo hoy, AEMET cuando
llegue la clave (sin cambio aquí: está detrás de la misma interfaz). Atribución
en la hoja de la cita («Datos: Open-Meteo.com · CC BY 4.0»).

---

## 6. RGPD

- **Descargar mis datos** (Nexo, `SECCIONES_DE_MIS_DATOS`): sección
  `grupo_chat_mensajes_propios` — **los mensajes que escribió él** (texto,
  fecha, grupo, si fue borrado y por quién) y sus fotos como enlaces
  firmados de 24 h (el mecanismo de ficheros que ya tiene). Más su
  `chat_avisos` (ya entra con `grupo_social_ajustes`) y sus silencios
  (`athlete_group_members.chat_silenciado_*`). **No** los mensajes de los
  demás: son datos de terceros. Las citas del grupo tampoco (no son suyas).
- **Borrar la cuenta / eliminar atleta**: la cascada de `autor_athlete_id`
  borra sus mensajes; `rgpd_borrar_atleta` devuelve además las rutas de sus
  fotos del chat y `borrado-de-atleta.ts` (y su espejo) las quita de Storage
  con la sesión, como hace con `chat-adjuntos`. Sus marcas de lectura caen por
  `user_id`. Las respuestas que citaban un mensaje suyo se quedan con «Mensaje
  borrado» (`on delete set null`).
- **Cambiar de grupo**: deja de ver el chat viejo al instante (la RLS mira la
  pertenencia); sus mensajes antiguos siguen allí con su nombre hasta el plazo.
- **Plazo de conservación propuesto (D4)**: `MESES_CHAT_GRUPO = 12` —un
  mensaje se borra 12 meses después de escrito, en la purga diaria de
  `lib/rgpd/purga.ts` (fecha de corte por parámetro, como las demás). Las
  **fotos**, `DIAS_FOTOS_CHAT_GRUPO = 90`: se borra el fichero y queda «Foto
  caducada». Los avisos de sistema, 90 días (no tienen valor pasado ese
  tiempo). El plazo de 12 meses tras la baja ya existente sigue mandando para
  todo lo demás.
- **Textos legales**: una línea en la política de Nexo (qué ve el grupo,
  plazo, que el entrenador modera) y en el consentimiento NO hace falta casilla
  nueva (§2.3). Se apunta en `docs/legal/` en la fase 2.
- **Menores de 16**: D5.

---

## 7. Coste en base de datos (Nano, aviso de presupuesto de disco)

Supuesto de trabajo: 5 grupos de 15 atletas, 40 mensajes al día por grupo.

| Qué | Cálculo | Al año (con el plazo de 12 meses, techo) |
|---|---|---|
| Mensajes | 40 × 365 × 5 = 73 000 filas × ~350 B (fila + 3 índices) | **≈ 25 MB** |
| Avisos de sistema | ~4/día/grupo, 90 días | < 1 MB |
| Lecturas | 1 fila por persona y grupo, se actualiza en sitio | < 50 KB (y algo de *bloat* que limpia el autovacuum) |
| Citas y excepciones | decenas de filas | despreciable |
| `grupo_avisos_enviados` | +1 por aviso agrupado | **Hoy no se purga**: se añade a la purga (30 días) |
| Fotos (Storage, 1 GB gratis aparte de la BD) | 3 fotos/día/grupo × 200 KB × 90 días × 5 | **≈ 270 MB** de Storage como techo con fotos a 90 días |

La BD de 500 MB aguanta el chat con holgura gracias al plazo; lo que hay que
vigilar son las **fotos**: compresión a 1280 px JPEG (~200 KB, la de
`attachment-client.ts`), tope de 2 MB y los 90 días. Sin el plazo de fotos, un
año serían ~1,1 GB: por encima del gratuito.

---

## 8. Dónde va cada fichero (según `docs/ESTRUCTURA.md`)

**Entrenador (`entrenos-online`)**

- `lib/grupo-chat/` (dominio nuevo, cabecera de módulo en cada fichero):
  `contrato.ts` (nombres de RPC, filas, errores), `agenda.ts` (puro: expandir
  citas + excepciones en ocurrencias, «la próxima», «las de mañana»),
  `avisos-sistema.ts` (puro: de ocurrencias, tiempo y logros a mensajes de
  sistema con `clave_unica`), `texto-sistema.ts` (puro: cómo se dice cada
  aviso), `chat-queries.ts`, `chat-escritura.ts`, `citas-escritura.ts`,
  `cron-chat.ts` (las dos pasadas), `migracion-grupo-chat.test.ts`.
  ESPEJO en Nexo (con test `espejo-nexo`): `contrato.ts`, `agenda.ts`,
  `texto-sistema.ts`.
- `lib/meteo/tiempo-adverso.ts` (+ ESPEJO en Nexo).
- `lib/push/grupo-chat-push.ts` y `payload.ts` (un tipo más).
- `lib/rgpd/plazos.ts` (dos constantes), `purga.ts`, `borrado-de-atleta.ts`.
- `app/(app)/mensajes/grupo-chat-actions.ts` (fina) y
  `app/(app)/athletes/grupos/citas-actions.ts` (fina).
- `app/api/cron/grupo/route.ts` (añade la pasada) y
  `app/api/cron/grupo-vispera/route.ts` + `vercel.json` (`0 18 * * *`).
- `components/messages/` (las filas de grupo en la lista, el hilo de grupo
  reutilizando `channel-thread`), `components/grupos/chat/` (panel Fijado,
  editor de citas, menú de moderación).

**Nexo (`entrenos-atleta`)** — sin tocar nada de lo que hoy edita otra sesión
(`lib/meteo/prevision-del-dia.ts`, estilos):

- `app/(app)/grupo/chat/page.tsx` + `actions.ts` (fina).
- `lib/grupo-chat/` (espejos + `lecturas.ts`, `escrituras.ts`).
- `components/grupo-chat/` (cabecera, fijado, burbujas y pastillas de sistema,
  hoja de citas, ajustes de avisos), con las burbujas y el compositor sacados
  de `components/coach-chat/` a piezas comunes en el mismo paso (no copiados).
- `components/grupo-social/selector-de-vista.tsx` (tres vistas),
  `components/layout/nav-config.ts` (`tambien: ["/coach", "/grupo/chat"]`).
- `lib/rgpd/mis-datos.ts` (una sección) y el espejo del borrado.

---

## 9. Plan de implementación por fases

| Fase | Qué | Verificación | Toca la BD |
|---|---|---|---|
| **1** (esta) | Diseño, maquetas, decisiones | Maquetas vistas en Playwright | No |
| **2 · Base** | Migración `grupo_chat` (tablas, funciones RLS rápidas, RPC, bucket, publicación Realtime) + PGlite + `docs/bd/` + tipos | Test de migración en PGlite: RLS entre grupos, silencio, menor, borrado lógico, tope de fijados, idempotencia de sistema, que un atleta no recibe endpoints | Escrita, **sin aplicar** (la pega el dueño) |
| **3 · Chat** | Nexo `/grupo/chat` y entrenador `/mensajes` con grupos; enviar, foto, responder, borrar, silenciar, fijar, no leídos, Realtime generalizado; push del entrenador y agrupado | Playwright a 390/320 (Nexo) y 1440/1366×1024/1024×1366 sin hover (entrenador), claro y oscuro; dos sesiones (entrenador + Carla) en vivo | Tras aplicar la 2 |
| **4 · Citas** | Horario, quedadas, excepciones; avisos de cambio/cancelación; tarjeta fijada con tiempo | Ídem + texto de cada aviso | — |
| **5 · Avisos automáticos** | Cron de víspera, tiempo adverso, logros al chat | Tests puros de `agenda`/`avisos-sistema`/`tiempo-adverso` con previsiones grabadas (sin red); una pasada real con Carla | — |
| **6 · Tablón (si D1 = fundir)** | Migrar `grupo_tablon` a mensajes fijados; retirar `grupo_tablon_*`, `tablon-push.ts`, `tablon.tsx` (las dos apps) con `git grep` | Nada lee el tablón viejo | Migración pequeña, sin aplicar |
| **7 · RGPD** | Descarga, borrado, purga con los plazos, textos legales | Test de purga con fechas; borrado en transacción deshecha contra la base real | — |

Cada fase cierra con un validador que intente tumbarla (norma del dueño) y
**sin OpenAI**: nada de este arco llama a una IA.

---

## 10. Fuera de alcance (apuntado)

- Que el horario del grupo alimente la disponibilidad del motor (D6).
- Confirmar asistencia («voy / no voy»): útil, pero es un dato nuevo por
  persona; se pregunta tras ver el chat en uso.
- Audios en el chat de grupo (los hay en el 1-a-1): peso en Storage; se
  decide con datos de uso.
- Reacciones con emoji, «escribiendo…», presencia: el canal no los guarda y
  cuestan Realtime sin aportar al entrenamiento.
- Quedadas en el calendario de Nexo.

---

## DECISIONES PARA EL DUEÑO

**DECIDIDAS el 11-nov-2026: las seis, la opción (a).** Precisiones suyas:
D1 — se migra lo existente y se retira el tablón viejo en el mismo paso (el
tablón no tenía aplausos ni comentarios: esas tablas solo admiten sesión,
actividad o insignia, así que solo hay texto y foto que migrar); D4 — la purga
va en el cron RGPD e incluye `grupo_avisos_enviados` (90 días).

**Cómo quedó en la fase 2 (lo que cambia respecto al diseño de arriba):**

- Migración `supabase/migrations/20261111100000_grupo_chat.sql` (copia
  `docs/entregables/aplicar-en-supabase/15-grupo-chat.sql`), sin aplicar.
- Las FOTOS se quitan siempre por una cola (`private.grupo_fotos_por_quitar`)
  que llena un disparador en cualquier camino (borrar, caducar a 90 días,
  purga de 12 meses, cascada de un atleta o de un grupo). El cron RGPD las
  quita por la API de Storage con la clave anon: una policy le deja quitar
  SOLO lo que está en la cola. Así el borrado de cuenta no cambia
  (`borrado-de-atleta.ts` y su espejo quedan igual) y nada se queda huérfano.
- Sin audios en el chat de grupo (fuera de alcance, §10).
- Nexo manda el push de los mensajes de un atleta con SU secreto
  (`grupo_push`, `GRUPO_PUSH_DB_SECRET`, el de los aplausos) y el user id del
  autor; el cron, con `grupo_cron`; el entrenador, con su sesión.

**Estado de la fase 2 (11-nov, sin commit, migración SIN aplicar):** base +
PGlite (31 casos), `lib/grupo-chat/` en las dos apps (espejos vigilados),
cron de víspera y pasada de las 06:00, push, purga RGPD, descarga, tablón
retirado en las dos apps, bandeja `/mensajes` con grupos y `/grupo/chat` en
Nexo. Visto con datos de ejemplo en el dev (capturas `maquetas/capturas/fase2-*`).
Pendiente: aplicar la 15, regenerar `lib/database.types.ts`, ver el chat con
datos reales y el build de producción de Nexo (no se pudo montar el árbol
aparte), el punto de no leídos en la barra de Nexo (vive en
`components/layout/`, que tocaba otra sesión) y el «Ver ficha» del menú
(lleva a `/athletes/<id>`).

**Comprobar a mano tras aplicar la 15:**
1. Nexo a 390 y 320: `/grupo/chat` con Carla; escribir, foto, responder,
   borrar lo suyo; lo fijado plegado/desplegado; hoja de una cita al aire
   libre con su tiempo; «Avisos del chat» guarda y se mantiene al recargar.
2. Entrenador a 1440, 1366×1024 y 1024×1366 sin hover: `/mensajes` con el
   grupo arriba; menú «⋯» (responder, fijar, borrar, silenciar 1 h y quitar);
   «Leído por N de M»; crear horario y quedada (con municipio), cancelar y
   mover solo un día → su aviso en el chat de las dos apps al instante.
3. Silenciar a Carla → en Nexo el compositor cambia por la pausa; un menor
   solo lee.
4. `/grupo` (Nexo) y la pestaña Comunidad: los anuncios fijados = los del
   chat; el tablón viejo migrado con su foto.
5. Llamar a mano `/api/cron/grupo-vispera` con `CRON_SECRET`: recordatorios
   de mañana sin duplicar al repetir; con VAPID, push en un móvil real.
6. «Descargar mis datos» de Carla trae `grupo_chat_mis_mensajes`; borrar una
   ficha de prueba borra sus mensajes y encola su foto; el cron RGPD la quita.

Seis preguntas cerradas. La primera opción de cada una es la recomendada.

**D1 · El tablón y el chat.**
(a) **Fundir: un anuncio es un mensaje del entrenador fijado arriba del chat;
la tarjeta de «Grupo» lo enseña leyendo del chat** · (b) convivir: tablón para
anuncios, chat para conversar.
*Recomiendo (a):* un solo sitio para escribir al grupo y un solo «fijado»; (b)
deja dos conceptos de anuncio.

**D2 · Cuándo se recuerda una cita.**
(a) **La víspera a las 19:00/20:00, con el tiempo previsto (segundo cron diario
de Vercel, gratis)** · (b) X horas antes (pg_cron + pg_net en Supabase, más
piezas y una purga más).
*Recomiendo (a):* cubre la piscina de las 7:00 y no añade infraestructura.

**D3 · Avisos push de los mensajes de compañeros.**
(a) **Agrupados: como mucho uno cada 30 min por grupo, y cada atleta elige
*Todos* / *Solo entrenador y avisos* / *Ninguno*** · (b) un aviso por mensaje,
como WhatsApp.
*Recomiendo (a):* en un grupo de 15, (b) hace que silencien la app y se pierdan
los cambios de horario.

**D4 · Cuánto se guarda.**
(a) **Mensajes 12 meses desde que se escriben; fotos 90 días; avisos del
sistema 90 días; al borrar la cuenta se borran sus mensajes y fotos** ·
(b) mientras exista el grupo (y el borrado de cuenta igual).
*Recomiendo (a):* minimización (art. 5.1.e) y el disco gratuito; (b) hace que
las fotos pasen de 1 GB en un año.

**D5 · Menores de 16 en el chat.**
(a) **Leen el chat y reciben los avisos de horario, pero no escriben ni
salen en logros** · (b) fuera del chat del todo · (c) como un adulto.
*Recomiendo (a):* necesitan el horario y las cancelaciones; un chat abierto
entre adultos y menores es un riesgo que (a) evita sin dejarlos fuera.

**D6 · El horario fijo del grupo y el motor.**
(a) **Solo social en esta fase: no toca la disponibilidad del atleta ni del
grupo; si un día la alimenta, será leyéndolo de aquí** · (b) que los días de
piscina del horario sustituyan ya a los `pool_days` de los miembros.
*Recomiendo (a):* (b) mezcla una cita social con lo que el motor planifica y
abre el riesgo de dos «días de piscina» a la vez.
