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

## 5. Deduplicado (`lib/intervals-icu/dedupe.ts`, app del atleta)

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

## 7. Lo que falta

1. **El alta de la app en intervals.icu — bloqueante y humano.** No hay
   formulario: se pide por correo a `david@intervals.icu` con nombre,
   descripción, web, logo cuadrado ≥128 px, **URL de política de privacidad** y
   redirect URI. El correo está escrito y sale de *Ajustes → Integraciones*; hay
   que darle a enviar. **La política de privacidad no existe todavía**: es
   requisito suyo y hoy es lo único que falta por escribir.
2. **Webhook.** Su OAuth trae webhooks: cuando haya alta, la traída deja de ser
   un botón y pasa a ser automática, como el webhook de Strava.
3. **Que el histórico use las dos fuentes.** Hoy el PMC, el CTL y el calendario
   de cumplimiento leen SOLO `strava_activities`. La segunda fuente ya entra y se
   deduplica, pero **todavía no la lee nadie**: unirlas es el siguiente paso, y
   es donde se cobra de verdad la cobertura de riesgo frente a Strava.
