# La guía de carrera (PDF): diseño (28-nov-2026)

Continúa [`DISENO.md`](DISENO.md) y [`DISENO-chatbot-y-entorno.md`](DISENO-chatbot-y-entorno.md).
Es **otro producto** que el informe: el informe es personal (tus respuestas, tus hidratos,
tu ritmo) y vive en Nexo; la guía es **una por carrera, igual para todos y sin datos de
nadie**, en PDF, para que el entrenador la reparta y enganche a gente que aún no es atleta
suyo.

## 1. Lo que decidió el dueño (28-nov) y cómo se cumple

| Decisión | Cómo |
|---|---|
| Solo PDF, generado por un script local, gratis, sin página pública | `scripts/guia-carrera/generar.ts` con el Playwright/Chromium que ya está en el proyecto. Sale **fuera del repo** (`--salida=` o el scratchpad). |
| Botón «Contacta con tu entrenador» (WhatsApp o correo, parametrizable) mientras el formulario público siga apagado | `--whatsapp=+34…` y/o `--correo=…`. El enlace de WhatsApp lleva un texto ya escrito con el nombre de la carrera (`wa.me/<n>?text=…`); el de correo, asunto y cuerpo. Sin ninguno, el cierre no lleva botón y el script avisa. |
| Las dos marcas: Nexo, presentado por el entrenador | `--entrenador="Nombre o club"`. Portada: «Presentada por {entrenador}» y el logotipo de Nexo (la N de dos trazos y la diagonal latón, geometría de `entrenos-atleta/docs/marca/HANDOFF.md`). En cada página, el pie. |
| No-OpenAI (cambio del dueño a media tarea) | Textos por **plantillas** por defecto; `--textos=<json>` para los escritos a mano; `--con-ia` opcional, **independiente del proveedor**, por defecto Claude (`claude-opus-5-5`) con el AI SDK. Simulada en las pruebas, nunca en vivo sin que el dueño lo decida. |
| Tipografía y colores de Nexo, sin `tabular-nums` | Schibsted Grotesk (los woff2 de `entrenos-atleta/app/fonts/`, incrustados en el PDF; licencia OFL). Noche `#121A26`, Papel `#F7F5F0`, latón `#B08A4A` (texto en latón: `#7D5F2C`), el cielo de Amanecer en la portada. Ni una regla `font-variant-numeric`. |
| Móvil primero y bien en A4 | **Dos PDF del mismo HTML**: `…-movil.pdf` (hoja de 120 × 240 mm: en un teléfono la página ocupa la pantalla a lo ancho y se lee sin ampliar) y `…-a4.pdf` (A4, dos columnas donde cabe). `--formato=movil|a4|los-dos` (por defecto los dos). |

## 2. Lo que la guía NO es (y por qué)

- **Comer y beber: MEDIA PÁGINA, sin cifras personales** (decisión del dueño, 28-nov, tarde;
  qué se puede decir: [`NUTRICION-ESTADO.md`](NUTRICION-ESTADO.md) §3 y §4). Lleva: qué da
  cada avituallamiento y dónde hay geles (datos del catálogo), la ventana del desayuno
  (`dia-d.ts`, R4: «2–3 h antes de la salida» es una HORA, no una cantidad), los
  supermercados que abren la víspera y el día D, y las pautas generales con su descargo
  (literales de `docs/legal/preparar-carrera/TEXTOS.md` §4.1–4.3: nada nuevo el día D, beber
  según la sed, «si ganas peso, bebes de más», señales de alarma, a quién consultar antes;
  en pruebas de menos de una hora, «no hace falta un plan de bebida»). **No lleva** g/h,
  bandas de bebida o sodio, carga en g/kg ni cafeína: son el gancho del informe personal.
  Los parámetros solo se LEEN de `reglas.ts` (vía `cifrasDelInforme`), nunca se copian; la
  fila de **cafeína del día D se quita** (es una dosis). Las pautas pasan el validador en un
  test. Ni ritmos ni plan de entreno.
- **No es la guía oficial.** La portada y el pie dicen «Guía independiente. No es de la
  organización ni está avalada por ella», no se usa ningún logotipo de la carrera y todo
  dato lleva su enlace a la fuente oficial: manda siempre la organización.
- **Ningún texto del organizador copiado.** La explicación de la carrera se **redacta**
  (plantillas, a mano o IA) desde los DATOS (fechas, km, lugares), que no son obra de nadie;
  los textos oficiales del catálogo (`texto_oficial`, `textos_oficiales`, `normativa_texto`)
  **no entran** en la guía ni en lo que ve la IA.

## 3. Las páginas

Cada página es una `<section class="hoja">` con salto de página antes; en móvil, una idea
por hoja. El pie de cada hoja: «Guía de carrera · {carrera} · Nexo × {entrenador}», el
número de página, «Guía independiente; manda la organización» y, en las que tienen mapa o
lugares, «© OpenStreetMap contributors» (y la del mapa, abajo).

| # | Página | Qué lleva | De dónde sale | Calculado / redactado |
|---|---|---|---|---|
| 1 | **Portada** | Cielo de Amanecer a sangre; «GUÍA DE CARRERA»; el nombre enorme; fecha, ciudad; cuatro cifras grandes (distancia, hora de salida, avituallamientos, corredores); el titular; «Presentada por {entrenador}» + Nexo; «faltan N días» (a la fecha de generar) | catálogo (`nombre`, `fecha`, `ciudad`, `distancia`, `hora_salida`, `participantes_aprox`, `avituallamientos`) | cifras **calculadas**; titular **redactado** |
| 2 | **La carrera** | Entradilla + 2–3 párrafos; una ficha rápida (tipo de circuito, salida, meta, corte, sello) | catálogo (`recorrido.carrera.tipo_circuito`, `logistica.salida/meta.lugar`, `cortes.resumen`, `sello`, `notas`) | párrafos **redactados**; ficha copiada de los DATOS con su enlace |
| 3 | **El tiempo y la luz** | Una etiqueta grande: **PREVISIÓN** (a {n} días, consultada el {fecha}) o **CLIMA TÍPICO** del mes (o «sin clima típico en la ficha»); aire mín–máx, viento, humedad, WBGT si hay previsión; el arco del Sol con amanecer, puesta, salida y llegada; «se rehace a 16 días» si es típico | previsión: `prevision-de-la-sede.ts` (Open-Meteo + WBGT) si la carrera cae en los próximos **16 días**; si no, `clima_tipico` del catálogo (`climaTipicoDelInforme`); luz: `luz.ts` | **calculado**; una frase **redactada** |
| 4 | **Frase** | Una frase motivadora a toda página, sobre Noche | `guia-textos.ts` (banco propio por rasgos) | **redactado** |
| 5 | **El recorrido** | Mapa (MapLibre + OpenFreeMap; con GPX, la línea y el relieve de Mapterhorn) con salida y meta; **perfil de desnivel en SVG** si hay GPX; sin GPX, la **regla de km** con los avituallamientos, los geles y los cortes encima | `logistica.salida/meta` (+ Nominatim si no tienen coordenadas, sin escribir en la base), `--gpx=` (solo GPX oficial), `forma-de-la-ruta.ts` (remuestreo y desnivel, el método de Mis rutas) | **calculado**; párrafo **redactado** |
| 6 | **Avituallamientos** | Tabla visual por km: una fila por puesto, con una marca por lo que dan (agua, isotónica, geles, sólido) y el hueco hasta el siguiente | `avituallamientos.puntos` → `kmDelTexto` (`estrategia-avituallamientos.ts`) | **calculado** (los km publicados, sin interpretar más) |
| 6 bis | **Comer y beber** (media página; en las dos versiones, su propia hoja) | Desayuno, km con geles, supermercados que abren la víspera, pautas generales, señales de alarma, descargo y «cuánto por hora es personal: va en tu informe» | `dia-d.ts`, avituallamientos, alrededores, `PAUTAS_DE_COMER_Y_BEBER` (`guia-textos.ts`, de TEXTOS §4) | datos + textos **fijos**; entradilla **redactada** |
| 7 | **Logística** | Dorsal (un bloque por día con su horario), feria, consigna, transporte | `logistica` (`horarioDelDia`, `logistica.ts`) | datos; nota de transporte **redactada** por quien busca los datos (§7.2 del diseño del chat) |
| 8 | **El día D por horas** | Línea del tiempo: despertador, desayuno, llegar a la salida, consigna, cajones, salida (sin cafeína) + la llegada prevista típica de la luz | `dia-d.ts` (`diaD` sobre el plan **genérico**, sin respuestas) | **calculado**; una frase **redactada** |
| 9 | **Material y lo que descalifica** | Lista para marcar por grupos; en triatlón, el neopreno con su umbral; la tabla de la normativa | `material.ts` (`materialDelInforme`, `normativaDeLaCarrera`) | **calculado** |
| 10 | **Alrededores** | Mapa con los lugares numerados; hoteles cerca; supermercados con **si abren el día antes y el día D**; farmacia, urgencias y el 112 | entorno: `carreras_entorno` (`leerEntornoDeLaCarrera`) o, si la tabla no existe, OSM en vivo con `entorno.ts` (`consultaOverpass` + `mapearRespuesta`, sin escribir); aperturas: `abiertoEn` (el lector de `opening_hours` de Nexo, `chat-horario.ts`) | **calculado** (lo que no se entiende: «sin horario en OSM») |
| 11 | **Cierre** | «Lo que esta guía no tiene: tu plan personal de nutrición y ritmo» con lo que trae el informe; el botón «Contacta con tu entrenador»; el entrenador; el descargo | parámetros del script | **redactado** (fijo) + el de `--textos` si lo hay |

Lo que falta no se rellena: sin hora de salida no hay día D; sin logística, la página dice
«la organización aún no lo ha publicado» con el enlace a su web; sin entorno, no hay
alrededores.

## 4. El modelo puro: `lib/preparacion-carrera/guia-carrera.ts`

`guiaDeLaCarrera(entrada, opciones) → GuiaDeCarrera`, puro (la fecha de hoy, el clima, el
entorno, la ruta y el lector de horarios entran como datos):

- llama a `cifrasDelInforme` con **respuestas vacías** y `adulto: null` (el plan genérico:
  duración típica de la distancia), y de ahí toma `dia_d` (sin la fila de cafeína),
  `luz` y `material`; nada más del plan;
- `avituallamientos`: cada punto con `kmDelTexto`, juntos, ordenados, con lo que da cada uno
  y el hueco;
- `entorno`: `entornoDelInforme` + las aperturas con el lector inyectado;
- `rasgos`: llano, ciudad, mar, calor, frío, vueltas, multitud, madrugada, noche, oleadas,
  triatlón y distancia (lo que eligen las plantillas);
- `marcadores`: los `{{…}}` de la guía (§5.2), con su texto ya formateado.

## 5. El texto redactado: `lib/preparacion-carrera/guia-textos.ts`

### 5.1 Tres capas, de abajo arriba

1. **Plantillas por reglas** (por defecto). Varias por pieza, elegidas por los rasgos
   (ciudad / llano / mar / calor / vueltas / multitud / triatlón…) y, entre las que valen,
   por una huella estable de la clave (la misma carrera da siempre el mismo texto; dos
   carreras parecidas, textos distintos). Todas pasan el validador (prueba).
2. **`--textos=<ruta.json>`**: los textos escritos a mano sustituyen a los de las
   plantillas, campo a campo. Se validan con `validarTextoDeIa` (`frases-prohibidas.ts`):
   **ni una cifra** (dígitos ni números en letras con unidad); las cifras, con los
   marcadores de §5.2. Un texto que no pasa **para el script** con la lista de rechazos:
   está escrito a mano, mejor arreglarlo que tirarlo en silencio.
3. **`--con-ia`** (opcional): reescribe ENCIMA de las plantillas, con el mismo esquema y el
   mismo validador; lo que no pasa se queda con la plantilla (como `prosa.ts`). La IA solo
   ve los datos **públicos** de la carrera (sin textos oficiales, sin logística, sin
   entorno), los rasgos y la lista de marcadores. Independiente del proveedor: el script
   arma un `Redactor` con el AI SDK (`generateObject`); por defecto
   `anthropic:claude-opus-5-5` con `@ai-sdk/anthropic`, que **no está instalado** (no se
   instala sin el dueño: el script lo dice y para). `openai:` está **prohibido** en la guía.
   Orden: plantilla → IA → `--textos` (lo escrito a mano manda).

El contexto del validador: `hayCarga: false` (la guía no habla de carga: cualquier «carga de
hidratos» se rechaza) y `hayPrevision` según el tiempo.

### 5.2 Los marcadores

`{{carrera}}`, `{{fecha}}`, `{{dia_semana}}`, `{{sede}}`, `{{distancia}}`,
`{{hora_salida}}`, `{{corredores}}`, `{{avituallamientos}}`, `{{primer_puesto}}`,
`{{puestos_con_geles}}`, `{{corte}}`, `{{lugar_salida}}`, `{{lugar_meta}}`,
`{{amanecer}}`, `{{puesta}}`, `{{dorsal_dias}}`, `{{dorsal_lugar}}`, `{{vueltas}}`,
`{{aire}}`, `{{agua}}`, `{{dias_que_faltan}}`, `{{entrenador}}`. Solo existen los que tienen
dato en ESA carrera (un marcador sin dato es un marcador desconocido y se rechaza).

### 5.3 El esquema de `--textos` (y la salida de la IA)

Todo opcional; vacío o ausente = la plantilla. Tope por campo (caracteres): titular 90,
subtitular 160, entradilla 320, cada párrafo 600, el resto 400, cada frase 140.

```json
{
  "version": 1,
  "clave": "maraton-valencia",
  "edicion": 2026,
  "portada": { "titular": "", "subtitular": "" },
  "carrera": { "entradilla": "", "parrafos": ["", "", ""] },
  "tiempo": "",
  "recorrido": "",
  "avituallamientos": "",
  "comer_y_beber": "",
  "logistica": "",
  "dia_d": "",
  "alrededores": "",
  "frases": ["", "", ""],
  "cierre": ""
}
```

`clave` y `edicion`, si vienen, tienen que coincidir con la carrera (para no meter los
textos de Valencia en Sevilla). Ejemplo vacío, listo para copiar:
[`datos/guia-textos-ejemplo.json`](datos/guia-textos-ejemplo.json).

### 5.4 Las frases motivadoras

Un banco **propio** (nada de citas de famosos: sin derechos ni atribuciones dudosas),
etiquetado por rasgo (general, maratón, media, triatlón, ciudad, llano, mar, calor, frío,
madrugada, multitud, vueltas). Tres por guía: una a toda página, dos en las cabeceras de
sección. Sin promesas de salud ni de marcas.

## 6. El mapa

`scripts/guia-carrera/mapa.ts`: una página de Chromium sin cabeza, en un origen local
(`http://guia.local/`, servido con `page.route` desde `node_modules/maplibre-gl/dist`), pinta
con MapLibre 6.18 el estilo `ESTILOS_DEL_MAPA.calles` de `lib/mapa/proveedores.ts` (un
proveedor, un sitio) y saca un PNG a 2× que se incrusta en el HTML. Con GPX, la línea y el
sombreado de Mapterhorn (`RELIEVE_TILEJSON`). Una guía pide del orden de 30–80 teselas
**una vez** (OpenFreeMap permite el uso comercial y las descargas sin conexión hasta 3.000
teselas; no es recogida masiva). La atribución va **dentro de la imagen** (la pinta
MapLibre, sin plegar) y en el pie: «OpenFreeMap © OpenMapTiles Data from OpenStreetMap» y
«© Mapterhorn» con el relieve. Sin WebGL o sin red, la página sale sin mapa y lo dice.

## 6 bis. Las fotos

Solo **Wikimedia Commons** con licencia que permite el uso comercial (CC0, dominio público,
CC BY, CC BY-SA): su API no pide clave. Unsplash y Pexels sí la piden y sus condiciones de
API no permiten bajar sin ella; si el dueño saca una clave, se añaden aquí. Nunca fotos del
organizador ni de webs de carreras. **Sin personas reconocibles en primer plano**: la
licencia de la foto cubre los derechos de autor, no el derecho a la propia imagen (LO
1/1982), y la guía es publicidad del entrenador (por eso se quitó una de público del
maratón de Londres).

- La lista: `scripts/guia-carrera/fotos.json` (por carrera y unas genéricas de correr).
- La descarga, repetible: `npx tsx scripts/guia-carrera/fotos.ts --clave=<clave> --carpeta=<fuera del repo>`
  → `<carpeta>/<clave>/NN.jpg` + `fotos.json` con **autor, licencia, URL de la licencia y
  página de origen** (lo que se salta por licencia, lo dice). Miniatura de 2000 px.
- La guía: la primera, en la portada; la siguiente, en la cabecera de «La carrera»; la última
  (genérica), en la página de la frase. El crédito («Foto: autor, licencia, Wikimedia
  Commons», con enlaces) va en el pie de la página donde sale.

## 6 ter. Librerías (todas gratis y de código abierto; ninguna nueva en las apps)

| Librería | Licencia | Para qué | Por qué esta |
|---|---|---|---|
| **lucide-react** | ISC | Los iconos | Ya es dependencia de las dos apps (los iconos de Nexo son de su familia); en la guía se pintan a SVG en el servidor: cero peso para nadie |
| **MapLibre GL** 6.18 | BSD-3 | El mapa | Ya está en el proyecto (Mis rutas); `lib/mapa/proveedores.ts` |
| **Playwright / Chromium** | Apache-2.0 | Pintar el mapa e imprimir el PDF | Ya es dependencia de desarrollo (los e2e) |
| **react-dom/server** | MIT | De componente a HTML | Ya está |
| d3-shape (propuesta, **no instalada**) | ISC | Curvas del perfil | Instalarla toca `package-lock.json` desde Windows, y un lockfile de Windows ya rompió el `npm ci` de Linux (memoria «CI: el lockfile de Windows rompe Linux»). El perfil, el arco del Sol y la regla de km son trazos SVG de pocas líneas, sin dependencia. Si el dueño la quiere, `npm install -D d3-shape` desde Linux |

## 7. Cuándo funciona sin las migraciones 26 y 27

El script lee la carrera de la base (solo SELECT, con la clave pública si está; si no, la de
servicio, sin escribir nada). Si la columna `logistica` o la tabla `carreras_entorno` no
existen (o con `--fichero=`), lee la carrera del **JSON local** con `catalogoDesdeJson`
(las coordenadas de la sede, de la base si la carrera está; si no, Nominatim en vivo) y el
entorno de **OSM en vivo** con `entorno.ts`. Nominatim y Overpass: 1 petición por segundo,
User-Agent propio, y al primer 429/5xx se para esa parte (la guía sale sin ella).

## 8. Lo legal (lo que el dueño debe saber antes de repartirla)

1. **Open-Meteo gratis es NO comercial.** Una guía para captar clientes es uso comercial.
   Sin `OPEN_METEO_API_KEY`, el script pide la previsión al plan gratuito SOLO si se le
   pasa `--prueba-interna`, y entonces cada hoja lleva la marca «Prueba interna: no
   repartir». Sin esa marca y sin clave, la guía va con el clima típico. Atribución
   CC BY 4.0 en la página del tiempo.
2. **Repartir no es mandar en frío.** Un PDF con el botón del entrenador es comunicación
   comercial: por WhatsApp o correo, a quien la pida o en canales propios (estado, grupo
   que ya lo sigue, redes); no a contactos sin consentimiento (LSSI art. 21).
3. **Marca de la carrera.** Se nombra la carrera (uso descriptivo) pero no se usa su
   logotipo ni se presenta como oficial (§2).
4. **OpenStreetMap (ODbL), OpenFreeMap y Mapterhorn**: atribución en cada página con mapa o
   lugares (§6). Los nombres de hoteles y tiendas son datos de OSM: sin valoraciones ni
   precios.
5. **Schibsted Grotesk**: SIL OFL, se puede incrustar.

## 9. Ficheros

| Fichero | Qué |
|---|---|
| `lib/preparacion-carrera/guia-carrera.ts` (+ test) | el modelo puro de la guía (§4) |
| `lib/preparacion-carrera/guia-textos.ts` (+ test) | plantillas, frases, marcadores, esquema de `--textos`, validación, petición a la IA (§5) |
| `components/preparacion-carrera/guia-carrera.tsx` + `guia-carrera.css` | las hojas (React, a HTML estático con `renderToStaticMarkup`) |
| `scripts/guia-carrera/generar.ts` | leer, calcular, pintar, imprimir |
| `scripts/guia-carrera/mapa.ts` | el mapa en PNG (§6) |
| `scripts/guia-carrera/fuentes-externas.ts` | catálogo de la base o del JSON, Nominatim, Overpass, fotos, el lector de horarios y las letras de Nexo |
| `scripts/guia-carrera/fotos.ts` + `fotos.json` | la descarga repetible de las fotos (§6 bis) |
| `scripts/guia-carrera/salida.ts` | la carpeta de salida (siempre fuera del repo) |
| `docs/specs/preparar-carrera/datos/guia-textos-ejemplo.json` | el esquema de §5.3, vacío |

### 9.1 El comando

```
npx tsx --env-file=.env.local --tsconfig scripts/eval/tsconfig.json scripts/guia-carrera/generar.ts \
  --clave=maraton-valencia --edicion=2026 \
  [--fichero=docs/specs/preparar-carrera/datos/valencia-2026.json] \
  [--entrenador="Nombre o club"] [--whatsapp=+34600000000] [--correo=hola@ejemplo.es] \
  [--textos=ruta.json] [--con-ia [--modelo=anthropic:claude-opus-5-5]] \
  [--gpx=recorrido-oficial.gpx] [--formato=movil|a4|los-dos] [--salida=carpeta] \
  [--capturas=carpeta] [--prueba-interna] [--sin-red]
```

## 9 bis. La IA opcional (`--con-ia`)

Independiente del proveedor: `--modelo=<proveedor>:<modelo>` con el AI SDK
(`generateObject` con `ESQUEMA_DE_TEXTOS`); por defecto `anthropic:claude-opus-5-5`, con
`@ai-sdk/anthropic`, que **no está instalado**: el script lo dice y para (instalarlo es
decisión del dueño). `openai:` está prohibido. Las pruebas usan un modelo simulado
(`guia-textos.test.ts`); nunca hay llamadas reales en los tests.

## 10. Maqueta

La maqueta es el propio HTML de la guía pintado con los datos de Sevilla (capturas en
`entrenos-atleta/.qa-shots/guia-carrera/`, una por página y formato); se iteró sobre ellas
hasta cerrar el diseño. Estilo: el cielo de Amanecer en las cabeceras, fotos a sangre con
velo de Noche, tarjetas blancas con la sombra de vidrio, latón para lo que se toca, letra
grande (900) en titulares, mapa a sangre. El script comprueba que ninguna hoja desborda.
