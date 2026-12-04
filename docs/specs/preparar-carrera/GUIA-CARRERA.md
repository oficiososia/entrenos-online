# La guía de carrera (PDF): diseño (28-nov-2026)

Continúa [`DISENO.md`](DISENO.md) y [`DISENO-chatbot-y-entorno.md`](DISENO-chatbot-y-entorno.md).
**Desde el motor único (fase 3, [`MOTOR-UNICO.md`](MOTOR-UNICO.md) §2.5 y §7, D7 y D8): la guía
se lanza, se revisa y se APRUEBA en Competiciones como cualquier informe (alcance genérico), y el
script solo PINTA la versión aprobada (`--informe=<id>`).** El script ya no calcula: ni catálogo
desde JSON, ni Nominatim u Overpass en vivo, ni `--textos`, ni `--con-ia`, ni consulta el tiempo.
Es **otro producto** que el informe: el informe es personal (tus respuestas, tus hidratos,
tu ritmo) y vive en Nexo; la guía es **una por carrera, igual para todos y sin datos de
nadie**, en PDF, para que el entrenador la reparta y enganche a gente que aún no es atleta
suyo.

## 1. Lo que decidió el dueño (28-nov) y cómo se cumple

| Decisión | Cómo |
|---|---|
| Solo PDF, generado por un script local, gratis, sin página pública | `scripts/guia-carrera/generar.ts` con el Playwright/Chromium que ya está en el proyecto. Sale **fuera del repo** (`--salida=` o el scratchpad). |
| Botón «Contacta con tu entrenador» (WhatsApp o correo, parametrizable) mientras el formulario público siga apagado | `--whatsapp=+34…` y/o `--correo=…`. El enlace de WhatsApp lleva un texto ya escrito con el nombre de la carrera (`wa.me/<n>?text=…`); el de correo, asunto y cuerpo. Sin ninguno, el cierre no lleva botón y el script avisa. |
| Las dos marcas: Nexo, presentado por el entrenador El nombre del **perfil del entrenador** (`profiles.display_name`) y, si no lo tiene, `--entrenador="Nombre o club"`. El contacto (`--whatsapp`, `--correo`) sale siempre de los argumentos: el perfil no lo guarda. Portada: «Presentada por {entrenador}» y el logotipo de Nexo (la N de dos trazos y la diagonal latón, geometría de `entrenos-atleta/docs/marca/HANDOFF.md`). En cada página, el pie. |
| No-OpenAI (cambio del dueño a media tarea) | Los textos son los de la versión aprobada: reglas del motor, la IA del motor (Claude, `race_report_prose`) si se pidió al generar, y las **enmiendas** del entrenador encima. El script no llama a ninguna IA. |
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
| 3 | **El tiempo y la luz** | Una etiqueta grande: **PREVISIÓN** (a {n} días, consultada el {fecha}) o **CLIMA TÍPICO** del mes (o «sin clima típico en la ficha»); aire mín–máx, viento, humedad, WBGT si hay previsión; el arco del Sol con amanecer, puesta, salida y llegada; si es típico, lo dice | `cifras.clima` de la versión aprobada: la previsión la pidió el motor al generar si la carrera caía dentro del umbral único (**15 días** desde el 3-dic-2026, antes 7; D8, `usaPrevision`); si no, `clima_tipico` del catálogo; luz: `cifras.luz` | **calculado**; una frase **redactada** |
| 4 | **Frase** | Una frase motivadora a toda página, sobre Noche | `guia-textos.ts` (banco propio por rasgos) | **redactado** |
| 5 | **El recorrido** | Mapa (MapLibre + OpenFreeMap; con GPX, la línea y el relieve de Mapterhorn) con salida y meta; **perfil de desnivel en SVG** si hay GPX; sin GPX, la **regla de km** con los avituallamientos, los geles y los cortes encima | `logistica.salida/meta` de la foto aprobada (sin coordenadas, sin mapa), `--gpx=` (solo GPX oficial), `forma-de-la-ruta.ts` (remuestreo y desnivel, el método de Mis rutas) | **calculado**; párrafo **redactado** |
| 6 | **Avituallamientos** | Tabla visual por km: una fila por puesto, con una marca por lo que dan (agua, isotónica, geles, sólido) y el hueco hasta el siguiente | `avituallamientos.puntos` → `kmDelTexto` (`estrategia-avituallamientos.ts`) | **calculado** (los km publicados, sin interpretar más) |
| 6 bis | **Comer y beber** (media página; en las dos versiones, su propia hoja) | Desayuno, km con geles, supermercados que abren la víspera, pautas generales, señales de alarma, descargo y «cuánto por hora es personal: va en tu informe» | `dia-d.ts`, avituallamientos, alrededores, `PAUTAS_DE_COMER_Y_BEBER` (`guia-textos.ts`, de TEXTOS §4) | datos + textos **fijos**; entradilla **redactada** |
| 7 | **Logística** | Dorsal (un bloque por día con su horario), feria, consigna, transporte | `logistica` (`horarioDelDia`, `logistica.ts`) | datos; nota de transporte **redactada** por quien busca los datos (§7.2 del diseño del chat) |
| 8 | **El día D por horas** | Línea del tiempo: despertador, desayuno, llegar a la salida, consigna, cajones, salida (sin cafeína) + la llegada prevista típica de la luz | `dia-d.ts` (`diaD` sobre el plan **genérico**, sin respuestas) | **calculado**; una frase **redactada** |
| 9 | **Material y lo que descalifica** | Lista para marcar por grupos; en triatlón, el neopreno con su umbral; la tabla de la normativa | `material.ts` (`materialDelInforme`, `normativaDeLaCarrera`) | **calculado** |
| 10 | **Alrededores** | Mapa con los lugares numerados; hoteles cerca; supermercados con **si abren el día antes y el día D**; farmacia, urgencias y el 112 | entorno: el GUARDADO en la versión (`entradas.entorno`, leído de `carreras_entorno` al generar); aperturas: `abiertoEn` (el lector de `opening_hours` de Nexo, `chat-horario.ts`) | **calculado** (lo que no se entiende: «sin horario en OSM») |
| 11 | **Cierre** | «Lo que esta guía no tiene: tu plan personal de nutrición y ritmo» con lo que trae el informe; el botón «Contacta con tu entrenador»; el entrenador; el descargo | texto del motor; la **nota del entrenador** (enmienda `nota.*`) si la escribió; contacto: parámetros del script | **redactado** (reglas o enmienda) |

Lo que falta no se rellena: sin hora de salida no hay día D; sin logística, la página dice
«la organización aún no lo ha publicado» con el enlace a su web; sin entorno, no hay
alrededores.

## 4. El modelo puro: `lib/preparacion-carrera/guia-carrera.ts`

`guiaDeLaCarrera(estructura, opciones) → GuiaDeCarrera`, puro. **No calcula**: recibe la
estructura aprobada (`entradas` + `cifras` + `secciones`, la forma de la fila) y arma las hojas.

- de `entradas.carrera` (la foto): portada, ficha, logística, normativa (`normativaDeLaCarrera`);
- de `cifras` (ya genéricas: el motor quitó hidratos, bandas, plan y cafeína): `dia_d` (sin la
  fila de cafeína, otra vez por si acaso), `luz`, `material`, `clima`, `avituallamientos`,
  `rasgos` y la duración típica;
- de `entradas.entorno`: los alrededores, con las aperturas del lector inyectado;
- de `secciones`: los textos (`textosDeLasSecciones`, guia-textos.ts), las **ocultas** (su hoja
  no sale; el material oculto deja la normativa) y la **nota** del entrenador; las cabeceras se
  numeran sin huecos;
- del PINTADO (`opciones`): la fecha de hoy («faltan N días»), la marca y el contacto, las fotos,
  el GPX oficial (perfil y línea) y el lector de horarios. Dos marcas, la misma estructura.

`estructuraAprobadaDe(expediente, versiones)` (pura) decide QUÉ se pinta: la última versión
`aprobada` o `entregada` (su `final`) y, si no hay, la fila si está entregada (`estado = listo`).
Un borrador nunca; un informe personal tampoco. `marcaDelEntrenador(perfil, args)`: el nombre del
perfil o el de los argumentos.

**Hueco conocido**: la foto (`FotoDeLaCarrera`, modelo.ts) no guarda `sello` ni `notas`; sin
ellos, la ficha no lleva «Sello» y la hora no lleva la nota de la oleada. El pintor ya los usa si
la foto los trae.

## 5. El texto

Lo escriben el motor (`motor/redaccion.ts`: plantillas por rasgos, frases del banco propio y la
IA opcional) y el entrenador (`motor/enmiendas.ts`), con el mismo validador que el informe. Lo
aprobado llega en `secciones` con las cifras ya puestas. `guia-textos.ts` solo guarda la forma de
las hojas (`TextosDeLaGuia`), el reparto de las secciones en piezas (la portada en titular y
subtitular, la carrera en entradilla y párrafos, las tres frases) y los textos FIJOS de comer y
beber (TEXTOS §4), que un test pasa por el validador. Las claves de la guía se funden con las del
informe: `carrera` → `prueba`, `alrededores` → `entorno`, `comer_y_beber` → `nutricion`
(`motor/secciones.ts`). El antiguo `--textos=<json>` son ahora enmiendas en `/competiciones/[id]`.

## 6. El mapa

> 29-nov: el mapa del RECORRIDO ya no es este PNG: es un SVG de la línea y la base del catálogo, el
> mismo en la app, en el PDF, en el A4 y en Nexo (`MAPA-RECORRIDO.md`). Este PNG queda para «Alrededores».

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

- La lista: `lib/preparacion-carrera/fotos-de-la-guia.json`, por LUGAR (`lugares`: la ciudad o la isla de la carrera) y cada carrera con el suyo (`carreras`). **La foto es del sitio de la carrera o no hay foto** (portada neutra, el degradado de Amanecer): nunca una genérica ni la de otro sitio (QA 29-nov: Mallorca salía con un puente de California).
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

## 7. Qué lee el script

`--informe=<id>`: con la clave de servicio y SOLO SELECT, el expediente (`tipo = 'guia'`), sus
versiones aprobadas o entregadas y el `display_name` del entrenador. Nada se escribe: que conste
como entregada es «Entregar · PDF» en `/competiciones/<id>`.

`--fichero=<json>` (solo para VER EL DISEÑO, sin base): una estructura ya hecha (p. ej. un
`final`) tal cual, o un fichero de datos del catálogo con `--clave` y `--edicion`, que arma el
motor POR REGLAS (`prepararPorReglas`, alcance genérico) con la sede, la logística y los lugares
inventados de `lib/preparacion-carrera/entorno-de-muestra.json` si los tiene. Cada hoja lleva
«Prueba de diseño · sin aprobar · no repartir».

## 8. Lo legal (lo que el dueño debe saber antes de repartirla)

1. **Open-Meteo gratis es NO comercial.** Una guía para captar clientes es uso comercial.
   La previsión ya no la pide el script sino el motor al generar (dentro de los 7 días): sin
   `OPEN_METEO_API_KEY` donde corre el motor, una guía con previsión sale del plan gratuito y
   no debería repartirse. Atribución CC BY 4.0 en la página del tiempo.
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
| `lib/preparacion-carrera/guia-carrera.ts` (+ test) | de la estructura aprobada a las hojas; qué versión se pinta; la marca (§4) |
| `lib/preparacion-carrera/guia-textos.ts` (+ test) | la forma de los textos de las hojas, su reparto desde las secciones y los textos fijos de comer y beber (§5) |
| `components/preparacion-carrera/guia-carrera.tsx` + `guia-carrera.css` | las hojas (React, a HTML estático con `renderToStaticMarkup`) |
| `scripts/guia-carrera/generar.ts` | leer, pintar, imprimir |
| `scripts/guia-carrera/leer.ts` | la versión aprobada (base, solo SELECT) o la de prueba (`--fichero`, por el motor) |
| `scripts/guia-carrera/recursos.ts` | la letra de Nexo y las fotos ya bajadas |
| `scripts/guia-carrera/mapa.ts` | el mapa en PNG (§6) |
| `scripts/guia-carrera/fotos.ts` + `fotos.json` | la descarga repetible de las fotos (§6 bis) |
| `scripts/guia-carrera/salida.ts` | la carpeta de salida (siempre fuera del repo) |

### 9.1 El comando

```
npx tsx --env-file=.env.local --tsconfig scripts/eval/tsconfig.json scripts/guia-carrera/generar.ts \
  --informe=<id del expediente de la guía> \
  [--entrenador="Nombre o club"] [--whatsapp=+34600000000] [--correo=hola@ejemplo.es] \
  [--gpx=recorrido-oficial.gpx] [--fotos=carpeta] [--formato=movil|a4|los-dos] [--salida=carpeta] \
  [--capturas=carpeta] [--sin-red]

# Ver el diseño sin base (sale marcada «no repartir»):
npx tsx --tsconfig scripts/eval/tsconfig.json scripts/guia-carrera/generar.ts \
  --fichero=docs/specs/preparar-carrera/datos/medias-maratones-espana-2027.json --clave=maraton-sevilla --edicion=2027
```

`--textos`, `--con-ia`, `--prueba-interna` y `--sin-base` se retiraron: el script lo dice y para.

## 10. Maqueta

La maqueta es el propio HTML de la guía pintado con los datos de Sevilla (capturas en
`entrenos-atleta/.qa-shots/guia-carrera/`, una por página y formato); se iteró sobre ellas
hasta cerrar el diseño. Estilo: el cielo de Amanecer en las cabeceras, fotos a sangre con
velo de Noche, tarjetas blancas con la sombra de vidrio, latón para lo que se toca, letra
grande (900) en titulares, mapa a sangre. El script comprueba que ninguna hoja desborda.
