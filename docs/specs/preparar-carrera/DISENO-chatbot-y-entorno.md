# Preparar carrera: el chatbot de la carrera y lo que se añade al informe (28-nov-2026)

Continúa [`DISENO.md`](DISENO.md). Piloto: `maraton-sevilla`, `maraton-barcelona`,
`maraton-valencia`, `im-barcelona`, `im-lanzarote`. El dueño tomó las decisiones de §5 el
28-nov; los contratos entre piezas están en §7.

## 1. De dónde salen los datos

Todos los datos son gratuitos, se pueden guardar y se pueden usar con fines comerciales.

| Bloque | Fuente | Dónde vive | Estado |
|---|---|---|---|
| La prueba (recorrido, avituallamientos, cortes, normativa) | web oficial, reglamento y guía del atleta | `carreras_catalogo` | ya existe; huecos en el piloto (§6) |
| Logística oficial (dorsal, feria, consigna, cierre de cajones) | web oficial y guía | **campo nuevo** `carreras_catalogo.logistica` (jsonb) | no existe |
| Hoteles, supermercados, atracciones | OpenStreetMap (Overpass, ODbL) | `carreras_entorno` | en construcción |
| Farmacias, urgencias, estaciones, aparcamientos, fuentes, parques | OpenStreetMap | `carreras_entorno` (más tipos) | propuesta, §5 P3 |
| Piscinas y sitios para soltar piernas | «Dónde entrenar» de Nexo, que ya existe | se enlaza, no se copia | — |
| Amanecer y puesta de sol, huso horario | se calculan (fórmula astronómica y zona IANA) | `lib/`, sin datos guardados | propuesta |
| Tiempo | lo típico del mes y la previsión de D-7, como hasta ahora | `informes_carrera.cifras.clima` | ya existe |

Lo que sale de OpenStreetMap lleva siempre «© OpenStreetMap contributors». Google y Booking
no se usan: sus condiciones prohíben guardar lo que devuelven.

## 2. El chatbot: «Pregúntale a tu carrera»

**Qué es.** Un chat en Nexo dentro del informe (`/informe-carrera/[id]`) que responde sobre
**esa** carrera con **esos** datos y nada más: la ficha del catálogo, el entorno y las cifras
del informe del atleta. No busca en internet y no da consejo médico. Lo que no está en los
datos, lo dice: «eso no lo tengo; pregúntaselo a tu entrenador o a la organización».

**Cómo funciona.** Hay poca información por carrera (una ficha y unos cien lugares), así que
no hace falta un RAG con vectores. El modelo recibe un resumen corto de la carrera y llama a
**herramientas** con lista blanca:

| Herramienta | Devuelve | Cita |
|---|---|---|
| `dato_de_la_prueba(campo)` | un campo de la ficha (`avituallamientos`, `cortes`, `recorrido.carrera`…) | la URL de `fuentes` de ese dato |
| `cerca_de(tipo, desde, max_km, abierto)` | lugares de `carreras_entorno` ordenados por distancia; `desde` = salida, meta o un lugar; `abierto` = un día y una hora (lee `opening_hours`) | «© OpenStreetMap», con su enlace |
| `cifra_del_informe(clave)` | una cifra ya calculada del informe (hidratos por hora, bandas, ritmo, calendario) | la regla y su grado (`reglas.ts`) |
| `logistica(clave)` | dorsal, feria, consigna, transporte | URL oficial |

**Las cifras.** En el informe, la IA no escribe ninguna cifra (H-02). En el chat sí puede
haber cifras, pero **solo las que devolvió alguna herramienta**: un validador compara cada
número de la respuesta con los de las herramientas y, si alguno no coincide, la respuesta se
cambia por «no lo tengo». Se mantienen las frases prohibidas de `frases-prohibidas.ts`
(ni L/h ni mg/h personalizados, nada de dosis ni de diagnósticos).

**Privacidad.** Al modelo no le llega la identidad del atleta: va lo mismo que en
`entradas_ia`. Lo que escribe el atleta pasa a OpenAI con `store: false`. Si las
conversaciones se guardan o no lo decide el dueño (§5 P1).

**Coste y topes.** El modelo es `MODELO_POR_TAREA.chatCarrera`, gpt-6-luna, como la prosa
del informe. Cada respuesta va a `ai_usage`, porque el atleta tiene sesión. El tope de
preguntas por día lo decide el dueño (§5 P2). Los tests usan un modelo simulado, sin
llamadas a OpenAI.

**Pantalla (móvil primero).** El botón «Preguntar» del informe abre una hoja desde abajo,
con 3 o 4 preguntas listas sacadas de los datos (las que no tienen respuesta no salen):

- «¿Qué supermercado abre el domingo cerca de la salida?»
- «¿Dónde están los avituallamientos con gel?»
- «¿A qué hora cierra la consigna?»
- «¿Qué hotel hay a menos de 1 km de la meta?»

Las respuestas que son una lista se muestran como tabla.

**Fuera de este chat.** La página pública (sin sesión) no tiene chat: tendría costes y
problemas con los bots. El copiloto del entrenador tampoco: es otra pieza (`lib/ai/`).

## 3. El informe: qué se le puede añadir

Ordenado por lo que aporta frente a lo que cuesta. Lo que no tiene fuente gratuita no entra.

| # | Bloque | Contenido | Datos | Coste |
|---|---|---|---|---|
| A | **Alojamiento** | hoteles a menos de 3 km de la salida o la meta: nombre, distancia, estrellas, web | OSM | bajo (en construcción) |
| B | **Compra** | supermercados cerca: **si abren el día antes y el día de la carrera** (en España, muchos cierran el domingo) | OSM `opening_hours` | bajo |
| C | **El día D por horas** | despertador, desayuno, salida hacia la carrera, consigna, cajón y salida, con la hora real (`hora_salida` y las reglas que ya existen) | catálogo + `reglas.ts` | bajo; solo carreras con hora |
| D | **Logística oficial** | recogida del dorsal (sitio y horario), feria del corredor, consigna, transporte a la salida | campo nuevo `logistica` | medio (hay que buscarlo carrera a carrera) |
| E | **Cómo llegar a la salida** | estación o parada más cercana a la salida y aparcamientos | OSM | bajo |
| F | **Material, para marcar** | lista por disciplina; en triatlón, las bolsas de transición, neopreno según la temperatura del agua y la normativa, «prohibido ir a rueda» y lo que obligue la normativa | reglas + catálogo | bajo, sin datos nuevos |
| G | **Normativa en una tabla** | lo que puede descalificar: auriculares, ir a rueda, tirar basura fuera de zona, cortes | `normativa_resumen` | bajo |
| H | **Luz y hora** | amanecer y puesta de sol el día de la carrera (IRONMAN: ¿se acaba de noche?), diferencia horaria (Lanzarote, −1 h) | se calculan | bajo |
| I | **Salud y seguridad** | farmacia más cercana, hospital con urgencias, 112 | OSM | bajo |
| J | **El día antes** | dónde soltar piernas o nadar (enlace a «Dónde entrenar»), fuentes de agua | Nexo + OSM | bajo |
| K | **Qué ver** | atracciones, **para después** de la carrera, no el día antes | OSM | bajo (en construcción) |
| L | **Perfil del recorrido** | gráfico de desnivel | GPX oficial | alto: pocas carreras lo publican; más adelante |

Lo que **no** entra: precios de hoteles (sin fuente legal), valoraciones (Google y Booking no
lo permiten) y restaurantes con «comida de carrera» (sería consejo dietético sin fuente).

## 4. Cambios en el modelo de datos

- `carreras_entorno.tipo`: los tipos de §5 P3 se añaden **ahora**, en la migración que
  todavía no está aplicada, para no tener que pegar otra con `drop constraint`.
- `carreras_catalogo.logistica jsonb`: `{ dorsal: {lugar, desde, hasta, url}, feria, consigna, transporte, cierre_cajones }`,
  cada dato con su URL en `fuentes`, como los demás campos.
- `CLAVES_DE_SECCION` añade `entorno`, `dia_d`, `logistica` y `material` (espejo en las dos apps).
- El chat: si se guarda (P1), tabla `chat_carrera_mensajes` con RLS del atleta y plazo de
  borrado en `lib/rgpd/plazos.ts`.

## 5. Lo que decidió el dueño (28-nov-2026)

- **P1. Las conversaciones se guardan 30 días** y luego las borra el cron RGPD
  (`lib/rgpd/plazos.ts`). Hay que añadirlo a la política de privacidad de Nexo.
- **P2. Como mucho 20 preguntas al día por atleta.** Lo hace cumplir la base (§7.3), no solo
  la pantalla.
- **P3. Los seis tipos de lugar entran**: farmacia, urgencias, estación, aparcamiento,
  fuente y parque, además de hotel, supermercado y atracción.
- **P4. Entran los bloques A–K**, que van en cuatro grupos: alojamiento y compra; el día D
  por horas; logística oficial; material, normativa y luz (con salud, el día antes y qué
  ver). El L (perfil del recorrido) queda para más adelante.
- **P5. El entrenador no ve las preguntas.** Queda así hasta que el dueño diga lo contrario,
  porque no se preguntó.

## 6. Huecos de datos del piloto (28-nov)

- **IRONMAN Barcelona y Lanzarote:** faltan las vueltas de natación, el neopreno, el
  desnivel a pie (y el de bici en Lanzarote), los cortes, los km de los avituallamientos y el
  agua. ironman.com bloquea al agente que lee páginas; se rellenan con el navegador.
- **Maratones:** ninguna publica el desnivel como cifra. Valencia 2027 no tiene fecha (solo
  está la de 2026). Los avituallamientos de Sevilla solo aparecen en una imagen.
- **Recogida de dorsal**, ya encontrada y pendiente del campo `logistica`:
  - Sevilla 2027: 19 y 20 de febrero, de 10:00 a 20:00, en FIBES.
  - Barcelona 2027: 11 al 13 de marzo, Expo Sports, sin horario publicado.
  - Valencia: según el reglamento de 2026, Expo 42K en Feria Valencia.

## 7. Contratos entre piezas (para quien lo construya)

### 7.1 La referencia es la salida, no el centro de la ciudad

`carreras_catalogo.lat/lon` es el centro de la ciudad (Nominatim). En Valencia y Barcelona
la salida queda a 2 o 3 km de ahí. Por eso el entorno se calcula desde
`logistica.salida` cuando la ficha lo tiene; si no, desde la sede. Cada fila de
`carreras_entorno` guarda en `referencia` (`'salida' | 'sede'`) desde dónde se midió la
distancia, y el informe lo dice.

### 7.2 `logistica` (ficheros de datos → `carreras_catalogo.logistica jsonb`)

```json
"logistica": {
  "salida":     { "lugar": "Avenida de María Luisa", "lat": null, "lon": null },
  "meta":       { "lugar": "Paseo de las Delicias", "lat": null, "lon": null },
  "dorsal":     { "lugar": "FIBES", "direccion": null, "dias": [{ "fecha": "2027-02-19", "desde": "10:00", "hasta": "20:00" }], "url": "…" },
  "feria":      { "nombre": "…", "lugar": "…", "url": "…" },
  "consigna":   { "lugar": "…", "cierre": "07:45", "url": "…" },
  "cajones":    { "cierre": "08:15", "url": "…" },
  "transporte": { "nota": "una frase corta, nunca copiada del organizador", "url": "…" }
}
```

- Cualquier bloque puede faltar o ser `null`. Las horas van en `HH:MM` (hora local) y las
  fechas en `YYYY-MM-DD`.
- `salida` y `meta` llevan `lat`/`lon`: las pone el geocoding a partir de `lugar` + ciudad
  (`--coordenadas`) y nunca las escribe el agente que busca los datos.
- Las URL van también en `fuentes.logistica`.

### 7.3 El chat

- **Tabla `chat_carrera_mensajes`** (`id`, `informe_id` → `informes_carrera` en cascada,
  `athlete_id`, `rol` `atleta|asistente`, `texto`, `citas jsonb`, `herramientas jsonb`,
  `modelo`, `coste_usd`, `created_at`).
- **Permisos:** el atleta lee solo los suyos y nadie escribe con sesión. Se escribe por la
  RPC `chat_carrera_preguntar(p_informe_id, p_texto)`, que:
  - comprueba que el informe es del atleta;
  - comprueba el tope (20 mensajes del atleta en las últimas 24 h, por eso «al día»);
  - guarda la pregunta y devuelve el historial corto, o el motivo si no puede.
- **Respuesta:** la guarda el servidor con `chat_carrera_responder`, con secreto.
- **Borrado:** la purga a los 30 días va en una migración «a mano»: lleva un `delete`
  dentro de una función, así que la pega el dueño.

### 7.4 Quién toca qué

| Pieza | Ficheros suyos |
|---|---|
| Entorno y logística (datos) | `lib/preparacion-carrera/{entorno,coordenadas,catalogo-desde-json}.ts`, `scripts/importar-*.ts`, migración 26 |
| Secciones del informe | `lib/preparacion-carrera/{modelo,informe,plan,reglas,prosa,generar,frases-prohibidas}.ts` y módulos nuevos `dia-d.ts`, `material.ts`, `luz.ts` (espejo), `components/preparacion-carrera/informe-impreso*`, las páginas del informe y quien llama a `generarInforme` |
| Chatbot | módulos nuevos `lib/preparacion-carrera/chat-*.ts`, `app/api/chat-carrera/`, `components/preparacion-carrera/chat-de-la-carrera*`, migración 27 |
| Datos oficiales | solo los dos JSON de `docs/specs/preparar-carrera/datos/` |

El botón del chat en la página del informe lo monta el coordinador al final.
