# Actividades de varias fuentes — diseño

> 2026-10-13. Decisión del dueño: «todo tiene que funcionar; intervals.icu es la
> única forma que tenemos de comunicarnos con el reloj del deportista; el motor
> no debe depender de Strava sino entender que la información puede venir de
> varios sitios y sacar el máximo de cada uno». Regla: **UN concepto, UN sitio.**

## 1. El concepto

**Una actividad = una sesión que el atleta hizo**, con N **filas de fuente**
(hoy dos: `strava_activities` y `intervals_activities`). Quien lee «lo hecho»
—emparejado con el plan, «hecho» de la asignación, TSS, PMC/CTL, análisis,
umbrales del histórico, listas y detalle— lee la **actividad**, nunca una
tabla de fuente.

El concepto vive en **`lib/actividades/`** (ESPEJO idéntico en las dos apps):

| Fichero | Qué es |
|---|---|
| `reglas.ts` | Las tolerancias de la detección y las prioridades de la fusión. **Parámetros, no verdades**: se cambian aquí y en ningún otro sitio. |
| `fusion.ts` | Puro: detecta qué filas son la misma sesión y las funde campo a campo. |
| `streams.ts` | Puro: compacta streams a 1 s (lo usaban solo los de Strava; ahora los dos). |
| `leer.ts` | La única lectura de BD: lee las dos tablas, tolera que la migración no esté, y devuelve actividades ya fundidas. |

En la base el concepto tiene **una sola regla**: una fila de
`intervals_activities` con `matched_strava_id` puesto **no es una actividad**,
es una fuente más de la de Strava. La DETECCIÓN (cuándo dos filas son la
misma) vive solo en TypeScript; la base solo respeta el enlace que TypeScript
escribe (más un caso exacto, abajo).

## 2. ¿Tabla canónica nueva o resolvedor? → **resolvedor**

Se eligió un **resolvedor en código sobre las dos tablas de fuente**, sin tabla
`activities` nueva. Por qué:

1. **El código tiene que funcionar sin la migración.** Una tabla canónica
   nueva no existe hasta que se aplica; todo lector dependería de ella. El
   resolvedor lee lo que ya existe (las dos tablas están en producción) y
   mejora cuando la migración llega.
2. **La licencia de Strava (§6.2: no retener sus datos más de 7 días).** Una
   tabla canónica sería una COPIA de los datos de Strava fundida con los de
   otra fuente: imposible purgar «lo de Strava» sin perder lo demás. Con las
   fuentes separadas, el día que se purgue Strava a 7 días basta con borrar sus
   filas: el enlace `matched_strava_id` cae a NULL (FK `on delete set null`) y
   la fila de intervals.icu pasa a ser la actividad, sola, sin migrar nada.
3. **Nadie escribe dos veces.** El webhook de Strava sigue escribiendo su
   tabla y la traída de intervals.icu la suya. Una tabla canónica exigiría un
   tercer escritor que mantenga la fusión al día cada vez que cualquiera de las
   dos cambie (un TSS recalculado, un emparejado a mano…), con su ventana de
   incoherencia.
4. **Las reglas de fusión son configurables** (`reglas.ts`): cambiar qué fuente
   manda para el pulso no exige reescribir datos guardados; se lee de nuevo y
   sale fundido con la regla nueva.
5. **El volumen lo permite**: 87 actividades (1 atleta) en Strava y 0 en
   intervals.icu hoy; las lecturas grandes (PMC desde 545 días) ya paginaban.

Lo que se pierde: no hay una vista SQL de «actividades» para consultas ad hoc.
Para el «hecho» de la asignación, que vive en triggers, la base tiene su única
regla (la de arriba) y une las dos tablas en `private.sincronizar_hecho`.

**Identidad.** El id de una actividad es TEXTO: el id de Strava en decimal
(`"16034977123"`) si tiene fila de Strava —así no se rompe ningún enlace que ya
exista— y si no, el de intervals.icu, que ya empieza por `i` (`"i77181234"`).
`/strava/actividad/[id]` acepta los dos.

## 3. Detección: ¿son la misma sesión?

En orden, y cada fila de Strava se empareja **una sola vez** (un día de doble
sesión no puede reclamar la misma dos veces):

1. **Enlace guardado**: `intervals_activities.matched_strava_id`.
2. **Exacto**: intervals.icu dice que viene de Strava (`source = 'STRAVA'` y
   `external_id`, o su campo `strava_id`) y ese id está en el lote.
3. **Aproximado** (Garmin/COROS subiendo a los dos sitios, sin id común):
   - comienzo a **±20 min** (`TOLERANCIA_INICIO_MIN`),
   - misma **familia** de deporte (nado / bici / carrera; si una no dice
     deporte, no descarta),
   - duración en movimiento a **±10 %** (`TOLERANCIA_DURACION`).
   Entre varias candidatas gana la de comienzo más cercano.

Las tolerancias vienen de la versión anterior (`lib/intervals-icu/dedupe.ts`
de la app del atleta, que se RETIRA: su lógica se movió aquí). Los relojes y
las plataformas recortan distinto (autopausa, guardar tarde): la misma sesión
aparece con minutos de diferencia; por encima de eso son dos entrenos.

**Quién escribe el enlace**: la traída de intervals.icu (al guardar), el sync
manual de Strava (al terminar) y, en la base, el caso exacto cuando Strava
llega DESPUÉS (trigger `strava_activities_vincular_intervals`, que solo casa
por id — nada heurístico en SQL). Y aunque el enlace falte, el resolvedor
detecta al leer: el PMC nunca cuenta dos veces.

## 4. Fusión campo a campo

De cada grupo sale UNA actividad. Para cada campo se recorre su lista de
prioridad (`REGLAS_FUSION`) y se toma **el primer valor no vacío**: si el pulso
solo viene en una fuente, se toma de esa. La actividad lleva `procedencia`
(de qué fuente salió cada campo) y `fuentes`.

| Campo | Prioridad | Por qué |
|---|---|---|
| Pulso, potencia, cadencia, velocidad, tiempos, distancia, desnivel, calorías, largo de piscina | intervals → strava | intervals.icu recibe el FICHERO del reloj (Garmin/COROS…); Strava lo ve de rebote y, para lo que viene de otro reloj, degradado. Y no tiene la restricción de licencia de Strava |
| Zonas (pulso/potencia), vueltas, streams | intervals → strava | Igual: las suyas salen del fichero completo |
| Mejores esfuerzos, splits, polilínea (mapa) | strava → intervals | Solo Strava los da (intervals no los guarda en la actividad) |
| Nombre, descripción | strava → intervals | El atleta titula en Strava; intervals.icu lo copia |
| **TSS** | el NUESTRO (guardado en la fila representante); nunca la carga de intervals.icu (28-oct-2026) | Ver abajo |

**El TSS.** Sigue siendo NUESTRO: `computeTSS` sobre los campos YA FUNDIDOS
(si el pulso solo está en intervals.icu, el hrTSS sale igual), y se guarda en
la fila **representante** (la de Strava si existe; si no, la de intervals.icu,
columna nueva `tss`). Lo calculan `backfillTssForAthlete` (las dos apps) y la
traída de intervals.icu.

**Corregido el 28-oct-2026** (decisión del dueño: «los TSS los tenemos que
calcular nosotros de todo, igual que los ECOs; no nos fiamos de intervals en
los cálculos»). Aquí ponía que la cadena de `computeTSS` terminaba en la
carga de intervals.icu (`icu_training_load`) y que la lectura la tomaba si no
había TSS guardado (`TSS_RESPALDO_CARGA_INTERVALS`). Ya no: la cadena es
potencia/ritmo → pulso y nada más; sin TSS nuestro, la actividad no tiene TSS
y su motivo se guarda (`carga_motivo`). El TSS y el ECO los calcula
`cargaDeActividad` (lib/actividades/eco-de-actividad.ts) con los streams si
están, también en la traída sin sesión (migración 20261028140000).

## 5. Qué fuente manda para IA y análisis (licencia de Strava)

La API Policy de Strava (§5.3) prohíbe meter sus datos en el contexto de un
LLM; §6.2 prohíbe retenerlos más de 7 días. Por eso:

- **Para todo lo medido, manda intervals.icu** (tabla de arriba). Cuando las dos
  fuentes tienen el dato, el número que ven el análisis, el PMC y la IA es el
  del fichero del reloj vía intervals.icu, no el de Strava.
- **Ojo**: una fila de intervals.icu con `source = 'STRAVA'` ES dato de Strava
  reenviado (intervals.icu la importó de allí). La actividad lo marca:
  `soloStrava = true` cuando ninguna de sus fuentes es independiente de Strava.
- **Lo que llega a la IA hoy** son agregados (CTL/ATL/TSB del PMC), no filas de
  actividades. Una actividad `soloStrava` sigue sumando a ese CTL: quitarla
  daría a la IA un CTL distinto del que ve el entrenador (el «dos CTL» que ya
  costó un arco). **Riesgo residual que decide el dueño**, no el código. El
  modelo ya lleva el dato (`soloStrava`) para poder cortarlo en un sitio el día
  que se decida.

## 6. El «hecho» de la asignación (base de datos)

Migración `20261013100100_actividades_multifuente_hecho.sql`:

- `private.sincronizar_hecho` suma el TSS y toma la fecha de **las actividades**
  emparejadas: filas de Strava + filas de intervals.icu SIN `matched_strava_id`.
  La misma sesión por las dos vías cuenta **una vez**.
- El emparejado automático corre para las dos tablas
  (`private.auto_match_intervals_activity`) y una asignación ya tomada por
  CUALQUIER actividad no se le da a otra.
- Al enlazar una fila de intervals.icu con su gemela de Strava, la fila deja su
  asignación y se la pasa a la gemela (si estaba libre): la sesión sigue hecha,
  por una sola actividad.
- `completed_by` / `actual_tss_source`: `'strava'` pasa a `'actividad'`
  (venga de la fuente que venga). El código acepta los dos valores.
- El TSS que se quita al deshacer una corrección del entrenador vuelve a ser el
  de las actividades (las dos tablas).

**Sin la migración**: todo lee de las dos fuentes y el PMC/CTL, el análisis,
las listas y los umbrales cuentan las de intervals.icu; lo único que no ocurre
es que una actividad SOLO de intervals.icu marque «hecha» una asignación (eso
lo hace la base).

## 7. La traída de intervals.icu (lo máximo de su API)

`/api/intervals-icu/sync` (app del atleta):

1. `GET /athlete/{id}/activities` **sin `fields=`**: la actividad entera (≈180
   campos). Lo que la app usa va a columnas; **todo** se guarda en `datos`
   (jsonb) para no tener que volver a pedirlo.
2. Zonas desde la propia actividad: `icu_hr_zone_times` + `icu_hr_zones` →
   buckets de pulso; `icu_zone_times` + `icu_power_zones` × `icu_ftp` →
   buckets de potencia; `pace_zone_times` tal cual.
3. Para las 20 más recientes sin detalle: `GET /activity/{id}/streams`
   (time, heartrate, watts, velocity_smooth, altitude, cadence, grade_smooth,
   distance) compactados a 1 s con el MISMO compactador que Strava, y
   `GET /activity/{id}/intervals` (sus vueltas/intervalos) → `laps`.
4. Detección contra Strava y enlace; TSS nuestro con los umbrales del atleta;
   upsert idempotente por id.

Sin la migración la traída guarda las columnas de siempre y avisa en el log.

## 8. Migraciones

| Orden | Fichero | Qué |
|---|---|---|
| 1 | `20261013100000_actividades_multifuente_intervals.sql` | Columnas nuevas en `intervals_activities` (`tss`, `if_factor`, `manual_pair`, `strava_id`, `datos`, y los resúmenes que faltaban), tabla `intervals_activity_details` con RLS, índices |
| 2 | `20261013100100_actividades_multifuente_hecho.sql` | El «hecho» y el emparejado sobre las dos fuentes; `'strava'` → `'actividad'` |

**Se aplican DESPUÉS de desplegar las dos apps**: el código nuevo entiende
`'strava'` y `'actividad'`; el viejo trataría `'actividad'` como corrección del
entrenador. La 2 exige la 1.

## 9. Lo que queda fuera (a propósito)

- Purgar Strava a 7 días (§6.2): este diseño lo hace posible, no lo hace.
- Webhook de intervals.icu: llegará con su alta de OAuth; hoy la traída es a
  mano (botón «Sincronizar»).
- La captura del tiempo (`weather`) y los tramos siguen siendo de Strava.

## 10. Tercera fuente: TrainingPeaks (14-oct)

`trainingpeaks_activities` (migración `20261014140000`, aplicada) guarda lo
HECHO que el entrenador importa de las descargas de TrainingPeaks. Entra como
tercera fuente (`Fuente = "trainingpeaks"`); el diseño completo y sus porqués,
en [`../importador-tp-atletas/propuesta.md`](../importador-tp-atletas/propuesta.md)
§3.1. Lo que cambia respecto a lo de arriba:

- **No tiene hora.** Se casa con la fuente viva por MISMO DÍA local + familia
  de deporte + duración a `TOLERANCIA_DURACION` (§3 no aplica: no hay
  comienzo ± 20 min). Varias candidatas → la de duración más cercana; cada
  fuente viva reclama como mucho una fila de TrainingPeaks; dos filas de
  TrainingPeaks no se funden entre sí.
- **Representante**: Strava → intervals.icu → TrainingPeaks (solo cuando va
  sola; entonces `Actividad.sin_hora`).
- **Fusión (§4)**: TrainingPeaks va la última en todas las listas, y mientras
  haya fuente viva NO rellena lo medido ni el deporte (`TP_RELLENA_MEDIDO =
  false`): el TSS guardado en la fila viva no depende de ella y Deshacer
  devuelve el CTL exacto. Aporta `rpe`, `sensacion` y los comentarios.
- **TSS**: el NUESTRO, guardado en la representante (si va sola, en su tabla).
  El de TrainingPeaks (`tss_tp`) nunca entra en la carga (`TSS_RESPALDO_TP`).
- **Sin triggers** en su tabla: no marca «hecho» ninguna asignación.
- **Ids**: `tp-<uuid>`; `leerActividad` elige tabla por el prefijo y, para ella,
  lee el día entero (la medianoche de TrainingPeaks queda muy lejos de la
  hora de su gemela).
