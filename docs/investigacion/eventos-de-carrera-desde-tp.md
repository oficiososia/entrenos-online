# Eventos de carrera desde TrainingPeaks — qué vías hay y cuál conviene

> 21-oct-2026. Encargo: el entrenador dice que «las carreras se guardan como
> EVENTOS en TrainingPeaks; de ahí podríamos sacar las cosas». Investigación
> de solo lectura. **Sin datos personales.** Nada de esto está construido.

Leyenda: **[F]** fuente oficial leída · **[S]** resultado de búsqueda (no
pude abrir la página) · **[I]** inferido por mí, a confirmar con el entrenador.

**Límite de esta investigación:** `help.trainingpeaks.com` devolvió 403 a la
descarga directa; lo de la ayuda oficial (iCal, Events) lo conozco por el
resumen del buscador **[S]**, no por la página entera. La API sí la pude leer
(wiki `github.com/TrainingPeaks/PartnersAPI`) **[F]**.

## 1 · Lo que es un evento en TP

Según la ayuda de TP (Events) y su guía del atleta **[S]**: un evento se añade
al calendario y aparece en Athlete Home, en el calendario y en el asistente
del Plan Anual (ATP). El ATP pide marcar cada carrera como **A, B o C**.
Atención: añadir más A/B y «recalcular» el ATP no se deshace.

El **objeto Event de la API** **[F]** (`Event-Object` de la wiki) trae
exactamente: `Id`, `AthleteId`, `EventDate`, `EventType` (RoadRunning,
TrailRunning, Triathlon, Duathlon, Regatta, Other…), `Name`, `Description`,
`WorkoutIds` (los entrenos relacionados) y `Goals[]` (`GoalType`: Distance,
Place, Finish, Pr, Time, Custom; `Value`; `Unit`).

Hallazgo importante: **en la API no hay campo de prioridad A/B/C, ni de
distancia propia, ni de resultado** (la distancia solo existe como un objetivo
`Distance` dentro de `Goals`). La prioridad y el resultado, aunque la web de TP
los muestre, **no salen por la API pública documentada** **[F]**. La
prioridad habría que pedírsela al entrenador.

## 2 · Las vías, una a una

### (a) Feed iCal «Calendar sync» (.ics)

- Qué es **[S]**: función **Premium** del atleta; URL webcal en Settings →
  Account → Calendar; cualquier calendario externo se suscribe. Incluye
  «solo entrenos y eventos». **Ventana: 5 días de pasado y 14 de futuro.**
  Actualización de hasta 24 h. No documentan el formato de título/fecha del
  evento en el .ics, y tampoco encontré nada sobre sincronizar el calendario
  de un atleta desde la cuenta Coach.
- ¿Para el entrenador? El feed es de la cuenta de **cada atleta** (su
  Premium); el coach no tiene uno por atleta documentado **[I]**.
- Campos: lo habitual de un .ics (título, fecha, descripción) **[I]**; no
  hay prioridad ni tipo.
- **Veredicto: no sirve para lo que se quiere.** La ventana de 14 días hacia
  delante y 5 hacia atrás no alcanza ni las carreras del año ni las pasadas.
  Solo valdría como sincronizador continuo (cada día se guardaría lo que cae
  en la ventana), con esfuerzo medio y fiabilidad baja (24 h de retraso, sin
  prioridad, depende de que cada atleta pague Premium y nos pase la URL).

### (b) API oficial de TP (Partners API)

- Endpoints **[F]**: `GET v2/events/{date}`, `GET v2/events/next`,
  `POST v2/events`; scopes `events:read` / `events:write`. Para el entrenador:
  `coach:athletes` (`GET v1/coach/athletes`, zonas…). OAuth 2.0; la API se
  pide en `api.trainingpeaks.com/request-access`.
- **Acceso: cerrado.** El propio formulario dice: «We are not accepting any
  new API partners at this time» **[F]**; las aplicaciones se evalúan una a
  una, hay que aceptar unos términos de partner (no compartir datos, borrar si
  se deja de usar) y los resultados de búsqueda indican que no se concede
  para uso personal **[S]**. Solo se puede dejar la solicitud en lista de
  espera.
- Campos: los del §1; sin prioridad ni resultado.
- Existen proyectos comunitarios que usan la API interna de la web con una
  cookie de sesión del navegador **[S]**. **No lo recomiendo:** va contra los
  términos, rompe sin aviso y exige guardar credenciales del entrenador.
- **Veredicto:** la vía «limpia» y completa a largo plazo, pero hoy no está
  disponible. Esfuerzo alto (solicitud + OAuth + tokens por atleta);
  fiabilidad alta si se concede; **sin prioridad**.

### (c) Exportar la ATP

- No encontré **ninguna** fuente que diga que el ATP se pueda exportar a
  CSV/PDF **[S]**; la guía del atleta solo cita «Export Data» (workouts y
  metrics, ya medido en `competiciones-y-carga-desde-tp.md`: no trae
  eventos). Imprimir la pantalla del navegador es lo único que queda **[I]**.
- **Veredicto:** no confirmado; si existiera sería un PDF para leer a ojo,
  no un dato. Descartada hasta que el entrenador diga que ve un botón
  «Print/Export» en el ATP.

### (d) Copiar y pegar la lista de eventos desde la web

- El entrenador ve los eventos de cada atleta en el calendario / Athlete
  Home / ATP de su cuenta Coach **[I]** (no verificado en una cuenta real).
  No hay una pantalla-lista exportable que yo haya podido confirmar; sería
  copiar nombre + fecha (y prioridad, que el ATP sí muestra) a mano o en
  bloque.
- Campos: los que el entrenador copie, incluida **la prioridad A/B/C**, que
  es el único camino que la trae.
- Esfuerzo: bajo de construir, algo tedioso de hacer (una vez por atleta y
  temporada; son pocas filas, 10-20 al año). Fiabilidad: alta (lo lee una
  persona) si el formato es fijo.
- **El repo ya tiene casi todo para esto** (§3).

### (e) Otras

- **El propio detector** (`competiciones.ts`): ya sale la fecha, el tipo y la
  confianza de cada competición a partir de los ficheros. No da nombre,
  distancia ni prioridad.
- **El título de la sesión hecha:** en las pruebas «de reloj» a veces el
  título lleva el nombre de la prueba (medido: 1 de 33). Ayuda poco.
- **Webhooks de la Partners API** (`webhook:*`) **[F]**: mismo cierre que (b).
- **Pedirle al atleta el calendario** (el atleta sí puede ver sus eventos y
  tiene el feed iCal): descartado, es trabajo extra para ellos.

## 3 · Lo que ya hay en el repo

- **`lib/carreras/importar.ts` — `leerListaDeCarreras(texto)`**: lee una
  lista **pegada** en JSON o CSV (`;`, `,` o tabulador) con cabecera
  `nombre, fecha, fin, lugar, prioridad, deporte, distancia, …`; valida,
  traduce palabras de calendario («duatlón», «olímpico», «supersprint») y
  avisa de errores por fila. Es exactamente el formato de la vía (d). La
  prioridad por defecto es **A** si falta (L71). Hay un diálogo en el
  calendario de carreras que la usa.
- **`lib/carreras/carrera.ts`**: forma de la carrera (`nombre, fecha,
  fecha_fin, deporte, distancia, distancia_oficial, notas…`) y
  `alta: 'calendario' | 'importacion' | 'participacion' | 'migracion'`.
- **`lib/carreras/carreras-escritura.ts`**: `crearCarrera`, `apuntar`
  (participación en `athlete_goal_events` con `priority`),
  `cambiarPrioridad(participacionId, prioridad)` (L268).
- **`lib/importacion-tp/competiciones.ts`** (detector, puro) y
  **`competiciones-core.ts`** (guardar): crea la carrera con `alta='importacion'`
  y el sello de la importación, prioridad **C** (`PRIORIDAD_DEL_HISTORICO`),
  nombre genérico, notas «Detectada al importar…». **Hoy casa por fecha: si el
  atleta ya tiene una carrera ese día, no crea otra y cuenta «ya estaba»**
  (`fechasDeCarrerasDelAtleta`). Deshacer borra las de la importación que
  nadie haya usado.
- **`lib/workouts/import-trainingpeaks.ts`**: es el lector de las
  **descripciones de entrenos** pegadas de TP (memoria «Pegar TrainingPeaks»).
  **No lee eventos**; no sirve para esto salvo el hábito de «pegar texto».

## 4 · Recomendación

**Vía (d), con el lector que ya existe, y dejar la solicitud de API (b)
registrada como plan a largo plazo.** Razones:

1. Es la única que trae la **prioridad A/B/C** y la que no depende de
   permisos de TP, de Premium del atleta ni de ventanas de 14 días.
2. Cuesta casi cero construirla: `leerListaDeCarreras` ya parsea la lista.
   Lo que falta es (i) una entrada «Pegar eventos de TP» dentro de la ficha
   del atleta / la pasada en seco, con un formato fijo y corto
   (`fecha ; nombre ; prioridad ; tipo ; distancia`), y (ii) el casado con lo
   detectado.
3. Son pocas filas por atleta y temporada, así que la fiabilidad la da la
   revisión humana en la vista previa que ya existe.
4. (a) no llega (14 días), (c) no existe que se sepa, (b) está cerrada.
   Solicitar acceso en `request-access` cuesta un formulario y deja la puerta
   abierta; si se concede, `GET v2/events/{date}` + `coach:athletes` darían
   nombre, fecha, tipo y objetivos sin pegar nada (la prioridad seguiría a
   mano).

## 5 · Cómo encaja: evento ↔ competición detectada

Regla del entrenador: **el evento manda en nombre, distancia y prioridad; el
detector aporta lo que el evento no tiene** (cadena de tramos, duración real,
señales, confianza).

Casado por **fecha** (el día local), como ya hace el guardado:

| Caso | Qué hacer |
|---|---|
| Evento y detectada el mismo día | Una sola carrera: nombre, prioridad, tipo y distancia del evento; la duración y los tramos del detector van a `notas`. La confianza deja de importar (el evento la confirma). |
| Evento sin detectada | Carrera nueva `alta='importacion'` (o un `alta` nuevo `'evento_tp'` si se quiere distinguir; hoy el CHECK admite 4 valores [I]). Son las que el detector no ve: relojes en un fichero multideporte, pruebas sin fichero, carreras futuras (el detector nunca ve el futuro). |
| Detectada sin evento | Se queda como hoy: prioridad C, nombre genérico, a revisar. Es el aviso «posible carrera no registrada en TP». |
| Evento con día de diferencia | Tolerancia ±1 día (pruebas de fin de semana, husos, o el evento guardado un día mal) **[I]**; mejor mostrarlo en la vista previa que fusionar en silencio. |
| Evento en un día con varias sesiones | Casar con la cadena/carrera rápida de ese día; si no hay, solo evento. |

Dos puntos de código a tocar (diseño, no hecho):

1. **Orden.** `competiciones-core.ts` hoy dice «ya hay carrera ese día → no
   hago nada». Con eventos hay que distinguir *«ya hay una carrera mandada
   por un evento»* (no tocar) de *«hay una detectada genérica»* (mejorarla con
   el evento). Si se importan primero los eventos, el flujo actual ya basta;
   si llegan después, hay que **actualizar** la detectada (nombre, prioridad,
   distancia) en vez de crear otra.
2. **Prioridad.** El evento trae A/B/C del entrenador y el detector pone C.
   Al casar, la del evento gana. Atención al cuidado que ya anota
   `competiciones-core.ts`: una A/B del **pasado** entra en lectores que
   eligen «la carrera A» (`lib/ai/tools.ts`, `fetch-compare.ts`,
   `selectPlanTargetEvent`…) y puede cambiar el motor; las del histórico
   conviene marcarlas de forma que no cuenten como objetivo futuro
   **[I, a decidir con el entrenador]**.

Orden de trabajo sugerido: (1) confirmar con el entrenador qué ve en su
cuenta (¿lista de eventos?, ¿botón en el ATP?, ¿prioridad visible?); (2)
formato fijo de pegado + reutilizar `leerListaDeCarreras`; (3) el casado por
fecha en la vista previa de la pasada en seco; (4) registrar la solicitud de
API en TP.

## 6 · Preguntas abiertas para el entrenador

1. En TP, ¿dónde ve la lista de eventos de un atleta (calendario, Athlete
   Home, ATP)? ¿Hay algún botón de exportar/imprimir en el ATP?
2. ¿Los eventos del pasado están cargados con prioridad y resultado, o solo
   los futuros?
3. ¿Las carreras importadas del histórico deben contar como objetivo A/B del
   motor, o solo como memoria (C)?
4. ¿Quiere que pidamos acceso a la API de TP (hoy cerrada a partners nuevos)?

## Fuentes

- Ayuda TP, sync .ics: https://help.trainingpeaks.com/hc/en-us/articles/204072184 (403 al abrir; contenido por buscador)
- Ayuda TP, Events: https://help.trainingpeaks.com/hc/en-us/articles/205076770-Events (403; por buscador)
- Partners API, objeto Event: https://github.com/TrainingPeaks/PartnersAPI/wiki/Event-Object
- Partners API, endpoints y scopes: https://github.com/TrainingPeaks/PartnersAPI/wiki/API-Endpoints
- Partners API, Event Get By Date / Get Next: https://github.com/TrainingPeaks/PartnersAPI/wiki/Event-Get-By-Date
- Solicitud de acceso: https://api.trainingpeaks.com/request-access
- Guía del atleta TP: https://www.trainingpeaks.com/learn/trainingpeaks-athlete-user-guide/
