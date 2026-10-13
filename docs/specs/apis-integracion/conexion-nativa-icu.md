# Conexión nativa con intervals.icu — 21-ago-2026

> Continúa [`dispositivos-y-lectura.md`](dispositivos-y-lectura.md), que decidió
> QUÉ vía usar. Esto documenta CÓMO quedó construida, qué se verificó en vivo y
> qué falta.

## 0. El hallazgo que motivó todo

El botón «Al reloj» llevaba funcionando desde el 4 de agosto: publica la semana
en el calendario de intervals.icu del atleta. Pero publicar allí **no pone el
entreno en ningún reloj por sí solo** — eso depende de que el atleta tenga
enlazado su Garmin, COROS o Wahoo *dentro* de intervals.icu, y eso no se veía en
ninguna parte.

Se comprobó contra su API (21-ago-2026, atleta `i664334`, el único real):

```
GET /api/v1/athlete/i664334/connections
→ las 20 plataformas en false
GET /api/v1/athlete/i664334/events?oldest=2026-08-17&newest=2026-08-23
→ vacío
```

Es decir: **la cadena estaba rota en su último tramo y la app decía «publicado»
igual**. No era un fallo de código: era que faltaba mirar la otra mitad.

## 1. La pieza que lo arregla

`GET /api/v1/athlete/{id}/connections` devuelve una bandera booleana por
plataforma (`garmin_training_connected`, `coros_connected`, …). No sale en el
hilo de la API ni en el cookbook —las dos guías que lee todo el mundo— pero está
en su **OpenAPI completo**, que sí es público:

```
https://intervals.icu/api/v1/docs      ← el spec entero, 117 rutas
modelo AthleteConnections              ← las 20 banderas, exactas
```

De ahí sale [`lib/intervals/platforms.ts`](../../../lib/intervals/platforms.ts):
las 20 plataformas, agrupadas por lo único que le importa al entrenador —
**¿esta plataforma le baja el entreno al atleta?**

| Reciben el plan (confirmado) | Puede que sí (sin confirmar) | Solo traen datos |
|---|---|---|
| Garmin Connect (entrenos), COROS, Wahoo, Suunto, Hammerhead | Zwift, Rouvy, MyWhoosh, BikeTerra, TP Virtual | Garmin (salud), Strava, Polar, Whoop, Oura, Zepp, Huawei, Concept2, Tymewear, Dropbox |

La columna del medio existe a propósito: la interfaz **no promete** lo que no
está confirmado. Y `garmin_health` vs `garmin_training` son enlaces distintos —
tener el primero y creer que el entreno va a bajar es el error clásico.

## 2. El reparto entre las dos apps

Esta es la decisión de arquitectura, y no es un detalle de dónde poner un
fichero:

| | App del ATLETA (`entrenos-atleta`) | App del ENTRENADOR (`entrenos-online`) |
|---|---|---|
| **OAuth** | ✅ Aquí. Es su cuenta y sus credenciales | ❌ Nunca. No puede autorizar en su nombre |
| **Traer actividades** | ✅ Aquí, con su permiso (igual que Strava) | ❌ Lee lo ya guardado |
| **Publicar el plan** | — | ✅ Aquí |
| **Ver el estado de la cadena** | ✅ Sus ajustes | ✅ Ficha del atleta |

Se llegó a esto por descarte: una pantalla de «conectar» en la app del
entrenador solo podría guardar el token **del entrenador** haciéndolo pasar por
el del atleta. Mismo reparto que ya tenía Strava, y por el mismo motivo.

## 3. Modelo de datos

**`intervals_icu_connections`** (`20260821151500`) — el permiso y la foto de sus
plataformas. RLS activado y **cero policies**, copiando lo que ya hace
`strava_connections`: nadie llega por PostgREST, se entra por RPCs
`security definer` que comprueban quién pregunta.

- `icu_save_connection` · `icu_get_token` · `icu_status` · `icu_save_platforms` ·
  `icu_disconnect`, todas con `icu_can_manage_athlete` (el entrenador del atleta,
  o el propio atleta).
- El **id sigue en `athletes.intervals_icu_athlete_id`**: es público, ya estaba en
  la ficha, y tener el mismo dato en dos sitios es tener dos verdades.

**`intervals_activities`** (`20260821160000`) — lo que entrena, traído por
intervals.icu. Tabla **aparte** de `strava_activities` porque aquella tiene por
clave el id de Strava y la escribe su webhook; mezclarlas rompería su upsert.
Conviven, y el deduplicado las cose (`matched_strava_id`).

## 4. Las dos credenciales, y por qué se mantienen las dos

1. **Token del atleta (OAuth)** — la vía nativa. El permiso es suyo, lo revoca
   cuando quiera, y no hace falta que acepte a nadie como «coach» en
   intervals.icu.
2. **Clave del entrenador** (`INTERVALS_ICU_API_KEY`) — el respaldo, que es lo
   que funciona HOY. Exige que el atleta le acepte allí como entrenador.

`resolveIcuCredential` prefiere la primera y cae a la segunda. **No se borra la
segunda hasta que la primera esté en pie**: es lo único que funciona mientras el
alta no llegue.

Detalle suyo que condiciona el diseño: **su OAuth no emite refresh token**. Un
401 significa «que vuelva a conectar», nunca «renueva por detrás». Por eso no
hay ninguna rama de refresco en el código: no existe.

## 5. Deduplicado — hoy en `lib/actividades/fusion.ts` (las dos apps)

> **2026-10-13:** `lib/intervals-icu/dedupe.ts` se retiró. La detección de «la
> misma sesión» vive ya en UN sitio, `lib/actividades/` (ESPEJO en las dos
> apps), con lo que se leen TODAS las actividades; diseño completo en
> [`../actividades-multifuente/diseno.md`](../actividades-multifuente/diseno.md).
> Lo de abajo es la regla, que sigue igual (más el enlace guardado y «gana la
> más cercana»).

El atleta hace UNA salida; si tiene Strava aquí y también dentro de
intervals.icu, llega por dos caminos y sin coser se contaría dos veces.

1. **Exacto**: si `source === "STRAVA"`, su `external_id` ES el id de la
   actividad en Strava. O coincide o no.
2. **Aproximado**: para lo que entró por otra vía, se comparan comienzo (±20
   min), familia de deporte y duración (±10%). Las tolerancias son parámetros,
   no verdades: los relojes recortan distinto y la misma sesión aparece con
   minutos de diferencia.

Una actividad de Strava se empareja **una sola vez**, para que un día de doble
sesión no la reclamen dos.

## 6. Qué está verificado, y cómo

- **La API**: `/connections` llamada de verdad, dos veces, con la clave del
  entrenador. Las 20 banderas coinciden con su OpenAPI.
- **Las RPCs**: probadas suplantando en SQL a un desconocido (denegado), al
  entrenador (concedido) y al atleta (concedido).
- **La ficha del entrenador**: pintada en vivo en las dos ramas — con la cadena
  rota («no tiene ningún reloj enlazado») y con Garmin enlazado («El plan le baja
  a Garmin Connect»).
- **Tests**: 18 del catálogo y el resumen de cadena, 12 del deduplicado, 8 del
  cliente de publicación.
- **Un fallo real cazado por verificar**: la foto se GUARDA normalizada (`coros`)
  y se releía con el parser de su API (`coros_connected`) → todo salía `false`.
  Una plataforma conectada se enseñaba como desconectada y nada fallaba a la
  vista. De ahí `flagsFromStored`, y su test.

**Lo que NO está verificado en vivo**: el OAuth entero (no hay `client_id`
todavía) y la traída de actividades con datos reales (el intervals.icu del
atleta de pruebas está vacío: 0 actividades en 400 días).

## 6 bis. Dónde se corta la cadena HOY — medido el 2026-08-29

La cadena del alta está **construida entera y por los dos lados**: el botón, el
`/authorize` con su `state` de un solo uso, la vuelta, el intercambio del código
por el token, la pregunta de a quién pertenece y el guardado por RPC. No falta
una línea de código.

Se corta en **un solo sitio, y es de entorno**:

| Dónde | `INTERVALS_ICU_CLIENT_ID` | `INTERVALS_ICU_CLIENT_SECRET` | `INTERVALS_ICU_API_KEY` |
|---|---|---|---|
| `entrenos-atleta` · local | ❌ | ❌ | — |
| `entrenos-atleta` · **producción** (9 variables) | ❌ | ❌ | — |
| `entrenos-online` · local | ❌ | — | ✅ |
| `entrenos-online` · **producción** (3 variables) | ❌ | — | ❌ |

Sin `CLIENT_ID`, `icuOAuthConfig()` devuelve `null`, y entonces:
`/api/intervals-icu/authorize` redirige a `/ajustes?icu=sin-alta` y la tarjeta
del atleta **no enseña el botón de conectar**: cae a los pasos manuales. Es el
estado normal hasta que intervals.icu conteste al correo, y está capturado en
`tests/e2e/tmp-alta-icu-desenlace.spec.ts` (repo del atleta) con un test que
**empezará a fallar el día que lleguen las claves** — a propósito.

**Y hay un segundo corte, aparte del OAuth**: `entrenos-online` en producción no
tiene `INTERVALS_ICU_API_KEY`. Es decir, **desde producción no se puede publicar
con ninguna de las dos credenciales**: ni la del atleta (no hay alta) ni la del
entrenador (no está puesta). El botón «Al reloj» solo funciona hoy desde un
servidor local, porque la clave está en `.env.local`. Publicar desde producción
devuelve `SIN_CREDENCIAL_MENSAJE`.

**Lo que estaba mal apuntado en este documento y ya no lo está**: la política de
privacidad **sí existe** y está viva — `https://entrenos-atleta.vercel.app/privacidad`
responde 200, igual que el logo `/icon-512.png`. El requisito que quedaba
pendiente en §7 está cubierto desde que se publicó la app del atleta.

**Lo que se arregló el 2026-08-29 dentro de la app**: `/ajustes` **no leía el
`?icu=…`** con el que vuelve el callback. Las dos rutas escriben ocho desenlaces
distintos —`conectado`, `denegado`, `estado-invalido`, `sin-alta`, `sin-atleta`,
`fallo-token`, `sin-id`, `fallo-guardar`— y los ocho se tiraban: el atleta
autorizaba, volvía, y la pantalla estaba idéntica. Ni «listo» ni «no ha podido
ser», ni en el caso bueno ni en ninguno de los siete malos. Ahora se pintan
(`lib/intervals-icu/desenlace-alta.ts`, con un test que falla si alguien añade
un desenlace nuevo y no lo traduce).

## 7. Lo que falta

1. **El alta de la app en intervals.icu — bloqueante y humano.** No hay
   formulario: se pide por correo a `david@intervals.icu` con nombre,
   descripción, web, logo cuadrado ≥128 px, **URL de política de privacidad** y
   redirect URI. El correo está escrito y sale de *Ajustes → Integraciones*, con
   los seis datos rellenos; hay que darle a enviar. Cuando conteste, las claves
   van al entorno **de las dos apps y no a la misma**: las dos en la del atleta
   (es la que cambia el código por el token, así que el secreto vive solo ahí) y
   únicamente el `CLIENT_ID` en la del entrenador, que lo usa para saber que el
   alta está hecha. Ver la tabla de §6 bis.
2. **Webhook.** Su OAuth trae webhooks: cuando haya alta, la traída deja de ser
   un botón y pasa a ser automática, como el webhook de Strava.
3. **Que el histórico use las dos fuentes.** Hoy el PMC, el CTL y el calendario
   de cumplimiento leen SOLO `strava_activities`. La segunda fuente ya entra y se
   deduplica, pero **todavía no la lee nadie**: unirlas es el siguiente paso, y
   es donde se cobra de verdad la cobertura de riesgo frente a Strava.

## 8. La natación: cómo viaja, y qué de su notación NO cabe

El `.zwo` no vale para nadar. Nació para Zwift, que no tiene modo natación, y su
especificación solo documenta `bike` y `run`. El nado va por el mini-lenguaje de
intervals.icu, que sí modela **distancia con objetivo de ritmo**, y viaja en la
`description` del evento — el mismo campo donde va su notación, con el separador
`## Bloques para intervals.icu` en medio (ver `lib/publish/fichero-entreno.ts`).

**Que las dos cosas convivan en ese campo está confirmado**, no supuesto: su foro
tiene ejemplos reales de eventos con prosa y pasos en la misma `description`, y
su guía documenta que los encabezados markdown se ignoran al parsear. Y no hay
ningún campo alternativo: `workout_doc` existe en su OpenAPI pero es **salida**
—lo rellena el servidor al parsear la descripción—, no entrada.

### Su notación de nado, pieza a pieza

| Lo que él escribe | ¿Se puede representar? | Cómo viaja |
|---|---|---|
| `10x100Z3` — serie por distancia con zona | **Sí** | `10x` + `- 100 mtr 85-94% Pace` |
| `r=100Z1` — descanso EN METROS | **Sí** (con reserva) | `- 100 mtr 60-75% Pace intensity=rest` |
| `r=25"` — descanso por tiempo | **Sí** | `- 25s … intensity=rest` |
| `C/1'15` — **salida cada X (ciclo)** | **NO. No existe** | escrito: su notación entera arriba, y `// c/1m15` en el paso |
| `AL` (aletas), palas, pull-buoy | **NO hay campo** | como **etiqueta delante**: `- palas 100 mtr …` |
| estilo (espalda, braza…) y técnica | **NO hay campo** | igual, delante |
| contexto del entreno («piscina de 25») | **NO hay ranura** | en el `//` del primer paso |

**La salida cada X es el hueco de verdad.** intervals.icu no tiene send-off: se
pidió en su foro en abril de 2024 y el hilo sigue **sin una sola respuesta** dos
años después. El `C/1'15` del entrenador —que es CICLO, no descanso: incluye el
nado y lo que sobra— no se puede ejecutar como ciclo en ningún reloj por esta
vía. Viaja escrito, dos veces, y no se pierde; pero no se ejecuta.

**El material y el estilo van DELANTE de la magnitud a propósito**, no detrás:
*«Any text before the first duration becomes the cue text»* (su guía, §7). Detrás
—en el `//`— no se convierten en nada: es texto tolerado, no sintaxis suya. Con
un candado: **si la etiqueta lleva una cifra, se queda detrás**, porque un
`c/1m30` delante de la distancia lo leería su parser COMO la magnitud del paso.

### Tres avisos que salieron de su foro y no son de código

1. **Sin umbral de ritmo del atleta en intervals.icu, los objetivos se caen.**
   Su exportador a Garmin descarta los targets de ritmo si el atleta no tiene
   `threshold_pace`, y cada paso aterriza como «No Target». Todo el `94-105%
   Pace` que mandamos depende de eso.
2. **`upsert` puede no re-disparar el envío al reloj.** La idempotencia por
   `external_id` sigue siendo correcta para el calendario, pero republicar una
   semana corregida quizá no vuelva a empujarla al dispositivo — para eso haría
   falta borrar y recrear. **Sin verificar**: mirarlo el día que haya cuenta.
3. **Las comillas tipográficas dobles rompen su parser.** No aplica a su corpus:
   medido sobre sus 3.648 textos, **0 tienen U+201C/U+201D**. Lo que sí usa es el
   apóstrofo U+2019 (2.874 textos) y la comilla recta `"` (1.723), y ninguno da
   problema.

> [!WARNING]
> **NO VERIFICADO EN VIVO, y es lo primero que hay que mirar cuando haya cuenta:**
> (a) que `intensity=rest` haga parar el crono de verdad; (b) que la etiqueta
> delante de la magnitud salga en la pantalla del reloj; (c) que el separador
> markdown corte la asociación entre la última línea suya y el primer grupo de
> pasos. Las tres salen de su documentación y de citas de su desarrollador, no de
> una publicación nuestra comprobada.
