# Preparar carrera — diseño de la capa de datos

> **Estado (27-nov-2026, tarde)**: capa de datos ESCRITA y probada en PGlite; **sin aplicar**
> en la base. **Construidos** el motor de reglas, el validador, la prosa con IA, el informe
> imprimible, el flujo de Nexo, la página pública (APAGADA), el cron de D-7 y lo del
> entrenador en /carreras (§8). El formulario público sigue **APAGADO**. Decisiones del dueño del
> 27-nov (abajo, §1) y borradores legales en [`docs/legal/preparar-carrera/`](../../legal/preparar-carrera/)
> (`REGISTRO`, `EIPD`, `TEXTOS`, **`CHECKLIST`**). Datos del calendario en [`datos/`](datos/).
> Evidencia de hidratación: [`docs/investigacion/hidratacion-y-calor-evidencia.md`](../../investigacion/hidratacion-y-calor-evidencia.md) §10.

## 1. Lo que decidió el dueño (27-nov-2026)

1. **Un catálogo público y común** de carreras (descripción, avituallamientos, normativa
   completa); las `carreras` de cada entrenador **apuntan** a él. Un sitio por carrera.
2. Hidratación y sodio en **bandas** baja · moderada · alta (brief §10); hidratos por hora
   en **gramos**. Las reglas que las calculan vienen después: aquí solo la forma.
3. Tiempo: **lo típico del mes** en la sede, y el informe **se rehace solo a D-7** con la
   previsión real y se avisa.
4. «Todo ante el amparo legal»: formulario público para gente sin cuenta, con dos
   casillas separadas (informe; comercial opcional, LSSI art. 21), borrado por el cron
   RGPD, datos mínimos, escritura por RPC SECURITY DEFINER sin permisos de `anon` sobre
   tablas, límite de peticiones en la base, y la página **apagada** hasta el visto bueno
   legal. Bots, en la etapa siguiente.

Y lo que añadieron los borradores legales (`CHECKLIST.md`), ya en el modelo: doble
confirmación (72 h), plazos por tipo de dato, prueba **por petición**, barrera de edad,
enlace personal y baja en un toque con lista de exclusión, sin peso ni historial
digestivo, IA sin identidad, contadores por IP, correo y tope diario.

## 2. El modelo

Migraciones: [`20261127100000_preparar_carrera.sql`](../../../supabase/migrations/20261127100000_preparar_carrera.sql)
(solo crea: **la aplica el MCP**) y
[`20261127110000_preparar_carrera_a_mano.sql`](../../../supabase/migrations/20261127110000_preparar_carrera_a_mano.sql)
(`drop constraint` y `delete`: **la pega el dueño**). Copias: `docs/entregables/aplicar-en-supabase/24-…` y `25-…`.
Prueba: `lib/preparacion-carrera/migracion-preparar-carrera.test.ts` (35 casos, las dos
migraciones pegadas dos veces).

```
carreras_catalogo (público) ◄── carreras.catalogo_id (opcional) ◄── athlete_goal_events
        ▲          ▲                                                   (la participación)
        │          └──────────────── informes_carrera ──► athletes   (Nexo)
        │                              │  └────────────► peticiones_informe (página pública)
        └──── peticiones_informe ──────┘                       │
                                                               │ (al confirmar, si marcó la 2 y 18+)
consentimientos.peticion_id / .destinatario_id ◄── prueba       ▼
                                          destinatarios_comerciales (lista del entrenador)
private: informes_peticiones (contadores) · informes_parametros (interruptor y topes)
         exclusiones_comerciales (huella del correo) · preparar_envios (registro de envíos)
```

| Tabla | Qué es | Quién la lee | Quién la escribe |
|---|---|---|---|
| `carreras_catalogo` | Una carrera por **edición** (`clave`+`edicion`): recorrido por tramo (natación/bici/carrera a pie: distancia, desnivel, perfil, agua, neopreno, drafting, texto oficial), avituallamientos (`puntos[{tramo, km, da}]`, productos, textos), cortes, normativa (URL, general, texto, resumen), clima típico, `fuentes` (URL por dato), `fecha_estado`, `verificado_at`, `lat`/`lon` (para la D-7) | cualquiera, también `anon` (solo `visible`); el entrenador, todo | entrenador/admin (`fn_is_coach_or_admin`) y `service_role` (el importador); nadie la borra con sesión |
| `carreras.catalogo_id` | La carrera del calendario apunta a su ficha | — | el entrenador (su RLS de siempre) |
| `peticiones_informe` | La petición pública: correo, carrera, `tramo_edad` (18+ / 14-17), `actualizar_d7`, respuestas en tramos, confirmación (huella de un solo uso + caducidad), huella del enlace personal | el entrenador: las suyas **confirmadas**, sin fichas ni respuestas (GRANT por columnas) | solo RPC con secreto |
| `destinatarios_comerciales` | La lista comercial: correo, carrera elegida, `consentido_en`, `confirmado_en`, huella de baja. **Sin enlace a la petición** (C-06) | el entrenador, la suya (sin la huella) | solo RPC |
| `informes_carrera` | Atleta **o** petición; `entradas` (lo usado), **`entradas_ia`** (lo único que ve la IA; la base rechaza correo, peso, IP e ids a cualquier profundidad), `cifras`, `secciones`, `estado`, `version`, `clima_origen`, `regenerar_at`, `cambios`, `notificado_at`, coste | el atleta, los suyos; su entrenador, los de sus atletas; los de una petición, **nadie con sesión** | RPC (`informe_carrera_pedir` con sesión del atleta; el resto con secreto) |
| `consentimientos` (+3 columnas) | La prueba, **por petición**: tipo, versión, texto literal, `en` (marcada), `confirmado_en`, retirada = fila nueva. Al borrarse la petición o la entrada de la lista, **bloqueada** 3 años (como la del atleta) | como hoy (las públicas no las ve nadie con sesión) | solo RPC |

Forma de los jsonb y de las cifras: [`lib/preparacion-carrera/modelo.ts`](../../../lib/preparacion-carrera/modelo.ts)
(espejo idéntico en Nexo). `CifrasDelInforme`: `duracion_estimada_min`, `hidratos_g_h {min,max}`,
`hidratacion` y `sodio` como `{ banda: baja|moderada|alta|null, motivo }` (menos de 60 min →
`banda: null, motivo: menos_de_60_min`: el brief manda no decir nada), `clima` (`origen`
típico/previsión, aire, agua, humedad, viento, WBGT si se calcula), `avisos` (claves).
**Nunca** L/h ni mg/h personalizados (brief §10.c).

**Respuestas del formulario** (`VALORES_DE_RESPUESTA`, la base repite la lista y un test
vigila que coinciden): `objetivo` (terminar/mejorar/competir), `tiempo_objetivo_min`,
`experiencia`, `volumen_semanal_h`, `sesion_larga_min`, `hidratos_entreno_g_h`
(nunca / hasta 30 / 30-60 / más de 60). **Sin** peso, historial digestivo, sexo, fecha de
nacimiento ni texto libre. La carga de hidratos de los días previos va en **g/kg con una
tabla por tramos de peso** que la persona lee: su peso ni se pide ni se guarda.

### Palabras (para no chocar)

«carrera» como **tramo** es la carrera a pie (como en los ficheros y `lib/corpus`); la
carrera-evento es `carreras` / `carreras_catalogo`. «Prueba» es la de consentimiento o la
de test, no una carrera. Las bandas son **baja · moderada · alta** (no «media», que en los
ficheros es media maratón / media distancia). «Contacto» y «objetivo» no se usan: la
persona es una **petición**, y la lista comercial son **destinatarios**.

## 3. Los flujos

### 3.1 Página pública → petición → informe (APAGADO)

1. El servidor (Nexo, ruta pública; `lib/preparacion-carrera/solicitud-publica.ts`)
   comprueba sus dos interruptores, valida las respuestas, arma las casillas con su texto
   literal y versión (`lib/consentimientos/textos.ts`) y calcula la **huella HMAC de la
   IP** (la base nunca ve la IP).
2. `informe_publico_solicitar` (secreto `preparar_carrera`): interruptor de la base →
   menos de 14 = **no guarda nada** → contadores (IP/hora, IP/día, correo/día, global/hora,
   global/día) → correo, carrera visible con fecha en los próximos **11 meses**, respuestas,
   casillas (la 1 en «sí»; la 2 respondida con 18+, imposible con 14-17) → petición
   **SIN CONFIRMAR** + sus casillas → devuelve la **ficha de confirmación** (72 h, un solo
   uso; en la base solo su huella). **No** hay informe ni IA todavía (B-01).
3. Correo de confirmación (TEXTOS §2.1; **sin proveedor de correo**: DU-03).
4. `informe_publico_confirmar`: confirma la petición y sus casillas (`confirmado_en`),
   crea el informe **pendiente**, emite la ficha del **enlace personal** y, si marcó la 2
   con 18+ y no se dio de baja **después** de marcarla, la apunta en la lista comercial
   con su ficha de baja y su propia prueba. «Confirmar solo el informe» guarda la
   retirada.
5. El **generador** (`generar.ts`, §8) lee la carrera, calcula las cifras **por reglas**, arma
   `entradas_ia` con `entradasParaLaIA` (lista blanca), pide la prosa y escribe con
   `informe_carrera_guardar` (por versión: si cambió entretanto, no escribe). Fija
   `clima_origen = 'tipico'` y `regenerar_at = momentoDeRegenerar(fecha)` (D-7, 5:00 UTC).
6. Entrega por correo con una ficha nueva del enlace personal
   (`peticion_informe_nueva_ficha`; la anterior deja de valer) y el envío apuntado en el
   registro (`preparar_carrera_registrar_envio`).
7. **Enlace personal** (sin cuenta): ver y descargar (`peticion_informe_ver`), quitar la
   D-7 (`peticion_informe_sin_d7`), baja comercial (`peticion_informe_baja_comercial`),
   **borrar todo** (`peticion_informe_borrar`: petición, informe y entrada en la lista;
   quedan la prueba bloqueada y la huella de exclusión). En cada correo comercial, **baja
   en un toque** (`destinatario_comercial_baja`, también para `List-Unsubscribe-Post`).

### 3.2 Nexo: el atleta → su informe

`pedirMiInforme` → `informe_carrera_pedir` (su sesión; solo su ficha y sus carreras o
las del catálogo; tope por atleta y día). Si la carrera del calendario tiene
`catalogo_id`, el informe toma esa ficha. Lo genera el mismo generador; el aviso de D-7
va por **push**. **Sin peso**: `USAR_PESO_DEL_ATLETA = false` hasta que el dueño decida
DU-10 (versión nueva del consentimiento de salud, TEXTOS §7); hasta entonces, la tabla
por kilos. Lo que va a la IA, igual de minimizado que en la página (ni nombre ni salud,
aunque haya dado `ia_salud`). «Descargar mis datos» lleva la sección `informes_de_carrera`.

### 3.3 La regeneración de D-7

El cron (`/api/cron/preparar-carrera`, 5:15 UTC, entrenos-online) llama a `informes_carrera_para_regenerar(hasta = ahora)`: informes
**listos**, hechos con el clima **típico**, con `regenerar_at` vencido y carrera no pasada
(de una petición: solo confirmada y con `actualizar_d7`). Para cada uno: previsión de la
sede (necesita `lat`/`lon` en el catálogo; sin ellas, queda con el típico y un aviso),
nuevas cifras, `informe_carrera_guardar(…, regeneracion = true)` (sube la versión, guarda
`cambios`, vacía `notificado_at`), aviso (push al atleta, correo a la petición) y
`informe_carrera_marcar_notificado`. Open-Meteo da 16 días de previsión: D-7 entra.

### 3.4 Plazos (cron RGPD, `lib/rgpd/plazos.ts` → `preparar_carrera_purgar`)

| Qué | Plazo |
|---|---|
| Petición sin confirmar | 72 h |
| Petición confirmada + informe | 30 días tras la carrera; nunca más de 12 meses desde la petición |
| Informe de un atleta de Nexo | 30 días tras su carrera (se puede volver a pedir) |
| Lista comercial | 12 meses desde el consentimiento, o la baja |
| Prueba de las casillas | bloqueada 3 años, luego `consentimientos_purgar` (como hoy) |
| Huella en la lista de exclusión | sin plazo mientras haya envíos (⚖️ AB-07) |
| Contadores del límite | 25 h |
| Registro de envíos | 3 años (es prueba) |

## 4. Qué está apagado y por qué

| Pieza | Estado | Por qué |
|---|---|---|
| Formulario público | **apagado**: un interruptor por entrenador en la base (`formularios_publicos.activo`, migración 49; lo cambia el dueño en el SQL Editor) | falta el visto bueno legal (`CHECKLIST.md` §1: AB-01, 02, 04, 05, 11, 12) |
| Textos de las casillas | **BORRADOR** (`TEXTOS_PUBLICOS_SON_BORRADOR`; versiones `pc-…-borrador-…`) | revisión del abogado (AB-11); al aprobarse, versión nueva |
| Protección contra bots | campo trampa + tiempo mínimo (F-02) **hechos**; el proveedor, detrás de `ComprobadorDeBots` (`anti-bots.ts`), **sin elegir** | DU-09: Turnstile o Vercel BotID |
| Correos (confirmación, entrega, D-7, comerciales) | textos y cabeceras hechos (`correo.ts`); el enviador es el de **consola** (no manda nada) | DU-03/DU-04: elegir proveedor |
| Página pública y enlace personal | **construidos y APAGADOS**: el formulario vive en `/preparar/<entrenador>/<carrera>` (la dirección corta del entrenador, p. ej. `borja`; nunca el uuid) y da 404 con su interruptor apagado o la dirección desconocida; sin el secreto, todo `/preparar/` da 404 | visto bueno legal; §14 de la política sin escribir (TEXTOS §6) |
| Coordenadas del catálogo | 136 de 139 puestas el 28-nov con OpenStreetMap (`--coordenadas`; gratis, 1 petición/s, no escribe la sede que no cae donde dice la ficha) | faltan las 3 del Campeonato de España (sin sede publicada); con `OPEN_METEO_API_KEY` usaría Open-Meteo |

## 5. Quién decide qué (detalle en [`CHECKLIST.md`](../../legal/preparar-carrera/CHECKLIST.md) §0-§1)

| Quién | Qué |
|---|---|
| **Producto** (hecho aquí) | casillas separadas y prueba por petición (A-06); doble confirmación, un solo uso, 72 h (B-01, B-03, B-04); barrera de edad (E-01..E-03); enlace personal y bajas con exclusión (C-01, C-03, C-04, D-01, D-04); límites en la base y tope diario (F-03, F-04); escritura solo por RPC (F-05); IP solo como huella (G-02); registro de envíos (G-04); IA sin identidad (§2.3 del REGISTRO); purga con plazos |
| **Producto** (pendiente) | bots y campo trampa (F-01/F-02), no registrar cuerpos (G-01) en las pantallas, cabeceras `List-Unsubscribe`, descargo en formulario/correo/PDF, validador de frases prohibidas (H-03), pantallas |
| **Dueño** 🟧 | DU-01/DU-02 (sin peso ni historial digestivo: el modelo ya va así), DU-03/04 correo, DU-05 OpenAI, DU-06/07 contratos, DU-09 bots, **DU-10** peso en Nexo, DU-11 EIPD, DU-12 aprobar plantillas y quién atiende derechos; aplicar la 24 (MCP) y pegar la 25; registrar el secreto `preparar_carrera`; encender los dos interruptores |
| **Abogado** ⚖️ | AB-01..AB-12; en especial AB-04 (dietista-nutricionista), AB-05 (edades y declaración), AB-07 (plazos y exclusión), AB-11 (todos los textos) |

## 6. Decisiones de esta capa (y por qué)

- **La petición, no la persona, es la unidad** (A-06 y «una petición se puede borrar sin
  tocar la lista comercial»). Una petición por (entrenador, correo, carrera); repetirla
  ya confirmada responde `ya_pedida` (se usa el enlace personal); sin confirmar, se
  rehace con una ficha nueva (el reenvío lo limita el contador del correo).
- **La prueba sigue en `consentimientos`** (un concepto, un sitio), con `peticion_id` /
  `destinatario_id` sin clave foránea, como `athlete_id`: sobrevive bloqueada.
- **Casilla 1 = `informe_carrera`**: el borrador legal la trata como constancia de lectura
  (la base del informe es la petición, art. 6.1.b), no como consentimiento; se guarda
  igual en `consentimientos` porque es prueba. Si el abogado lo cambia, cambia el texto,
  no el modelo.
- **Fichas secretas**: la base genera la ficha, devuelve el claro UNA vez y guarda solo su
  huella. La del enlace personal **rota** con cada correo (un enlace viejo deja de valer);
  la de **baja comercial es estable** (tiene que funcionar en todos los correos ya
  enviados): el servidor la entrega a la herramienta de envío al dar de alta.
- **Lista de exclusión con matiz**: quien se dio de baja no vuelve, **salvo** que marque y
  confirme otra vez DESPUÉS de la baja (C-04).
- **No se guarda ni un tramo de peso** (ni siquiera elegido): la tabla por kilos va entera
  en el informe (más prudente que la propuesta del coordinador; AB-03).
- **Escriben el catálogo todos los entrenadores** (`fn_is_coach_or_admin`), como pidió el
  dueño. Hoy hay uno; con varios, uno podría cambiar lo que ve otro: entonces, rol de
  administrador o propuestas revisadas. Borrar, solo `service_role`.
- **El reglamento**: el catálogo guarda la normativa **pública** de la organización. La
  propuesta [`reglamentos-carrera`](../reglamentos-carrera/propuesta.md) (ficha revisada
  por el entrenador y preguntas con cita) debe **leer de aquí** la URL y el texto, no
  copiarlos.
- `database.types.ts` **no** se regenera: las tablas no existen en producción hasta
  aplicar; las consultas usan un cliente mínimo tipado a mano (patrón de `consentimientos`).

## 7. Cómo se aplica

1. MCP: `24-preparar-carrera.sql`. Registrar `select private.set_webhook_secret('preparar_carrera', '<24+>');`.
2. El dueño pega `25-preparar-carrera-a-mano.sql`.
3. Cargar el catálogo: `npm run catalogo-carreras:importar` (en seco) → `-- --apply`.
4. Desplegar las dos apps (el cron RGPD y «Mis datos»). El formulario sigue apagado.

## 8. Lo construido el 27-nov (tarde)

### 8.1 Módulos (Nexo origina; entrenos-online tiene copia idéntica, `npm run espejo:check`)

| Fichero | Qué |
|---|---|
| `reglas.ts` | R1–R12 del brief de carrera §9 y H1–H2 (bandas de bebida y sodio del brief de hidratación §10), cada número un **parámetro con nombre, valor, grado y fuente** (`PARAMETROS_POR_DEFECTO`), configurable (`parametrosCon`); cada salida lleva `regla` y `grado`. `REGLAS_VERSION = pc-reglas-1.0` |
| `estrategia-avituallamientos.ts` | «AV»: lee los km publicados («5, 10 y meta», «cada 2,5 km»), minutos y gramos de cada hueco, el hueco más largo, si hay que llevar hidratos |
| `plan.ts` | corre todo y arma el calendario D-28…D-0 → `cifras.plan` |
| `informe.ts` | catálogo + respuestas → cifras; textos POR REGLAS de cada sección; marcadores para la IA; formatos; `cambiosEntre` (D-7) |
| `frases-prohibidas.ts` | el validador (H-03): las tablas de los dos briefs y TEXTOS §4.4; para la IA, además, **ninguna cifra** (ni en letras) y solo marcadores conocidos |
| `prosa.ts` | una llamada por informe con `entradas_ia`; la IA escribe con `{{marcadores}}` y el código pone las cifras; sección que no pasa → texto por reglas (`origen`) |
| `generar.ts` | pendiente/D-7 → `informe_carrera_guardar` (por versión), coste y modelo en la fila |
| `correo.ts` | textos de TEXTOS §2–§3, `List-Unsubscribe` (RFC 8058) y el enviador de consola |

Solo Nexo: `redactar-con-ia.ts` (`MODELO_POR_TAREA.prosaInformeCarrera`, gpt-6-luna, `store: false`),
`del-atleta.ts`, `formulario.ts`, `pagina-publica.ts`, `anti-bots.ts`. Solo entrenador:
`redactar-con-ia.ts` (tarea `race_report_prose`), `regenerar-d7.ts`, `prevision-de-la-sede.ts`,
`en-el-calendario.ts`, `coordenadas.ts`.

### 8.2 Decisiones de esta etapa

- **Sin peso**: carga (8–10 g/kg/día) y comida previa (1–4 g/kg) en **tabla por tramos de peso**;
  cafeína «hasta 200 mg» (EFSA) con sus exclusiones, y solo adultos (tramo de edad o
  `birthdate` del atleta; sin dato, condicionada).
- **Ritmo siempre rango**: Riegel 1,06–1,08 desde una **marca reciente** (respuesta nueva:
  `marca_distancia` + `marca_s`, en la migración 24 y en `VALORES_DE_RESPUESTA`); en maratón,
  el lento = máx(Riegel 1,08; Riegel + 10 min) y «±15 min». Sin marca, ±2 % del objetivo.
  Nunca desde el umbral. Triatlón: sin ritmo a pie; la bici, el % de FTP que fije el
  entrenador (sin valor por defecto: «acuérdalo con tu entrenador»).
- **Calor en el ritmo solo con la previsión**: `R10.dias_ajuste_ritmo = 7` (el brief propone 3;
  con una sola regeneración a D-7, con 3 no se aplicaría nunca). Aclimatación: desde la
  climatología solo cuando pide antelación; sin percentil de WBGT con licencia, la máxima
  típica ≥ 25 °C hace de umbral (MUY BAJA, propuesta).
- **El calendario va siempre de D-28 a D-0** (lo ya pasado, en gris; «tarde» en R2/R6).
- **El coste de la IA se apunta en el informe** (`modelo`, `coste_usd`) y en una línea de
  registro: `ai_usage` solo admite filas del usuario con sesión y el cron no tiene usuario.
- `peticion_informe_ver` devuelve ahora `peticion_id`, la `clave` de la carrera y el
  informe con `entradas` (el enlace personal pinta y rehace el informe con eso).
- El **parámetro del entrenador** no tiene dónde guardarse todavía: hoy todos van con los
  valores por defecto (incluido el % de FTP vacío).

### 8.3 Pantallas

Nexo: `/objetivos` → «Preparar una carrera» → `/preparar-carrera` (sus informes, sus
objetivos enlazados al catálogo, el catálogo) → `/preparar-carrera/nuevo` → el informe en
`/informe-carrera/[id]` (A4, «Guardar en PDF» con el diálogo del navegador). Pública (APAGADA):
`/preparar/[clave]`, `/enviado`, `/confirmar/[ficha]` (confirma el botón, no el enlace),
`/mis-datos/[ficha]` (+ `/descargar`), `/informe/[ficha]`, `/baja/[ficha]`, `/condiciones`,
`/borrado`; `POST /api/preparar/baja/[ficha]`. Entrenador: en `/carreras`, «Ficha del
catálogo» en cada carrera abierta y la tabla «Informes de carrera de tus atletas» →
`/carreras/informes/[id]` (con regla, grado y origen de cada texto).
