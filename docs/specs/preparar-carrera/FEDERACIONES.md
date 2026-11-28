# Preparar carrera — organizadores y federaciones en el catálogo común

> **Propuesta, 28-nov-2026. No hay código.** Ninguna federación concreta todavía. Lee y
> continúa [`DISENO.md`](DISENO.md) y [`DISENO-chatbot-y-entorno.md`](DISENO-chatbot-y-entorno.md).
> Tres reglas del dueño ordenan todo el documento:
> 1. **Un concepto, un sitio**: la carrera es UNA fila de `carreras_catalogo`. No hay otra tabla de carreras.
> 2. **Modelo separado**: organizaciones, sus usuarios, lo que publican, su GPX y el 3D, su marca y sus cifras de uso van en un modelo **aparte** del de entrenadores y atletas (§3).
> 3. **Sin app**: todo lo que recibe el público (informe, chat, 3D, PDF) y la propia organización llega **por correo y se abre desde un enlace personal**, sin cuenta ni instalación (§10).
>
> «Organización» = federación (RFEA, FETRI, autonómicas) u organizador de una carrera.
> La recomendación está en §11 y la encuesta, en §12.

## 1. Lo que hay hoy (medido el 28-nov en la base, solo SELECT)

| Hecho | Dato | Por qué importa aquí |
|---|---|---|
| `carreras_catalogo` aplicada | 139 filas, **todas** `origen = 'importacion'`, **0** con `verificado_at`, 136 con `lat`/`lon` | Ninguna ficha la ha comprobado una persona: la verificación de una organización es lo que más vale |
| Quién escribe el catálogo con sesión | `fn_is_coach_or_admin()` = `profiles.role in ('coach','admin')` (migración `20260723170309`) | Cualquier cuenta con rol `coach` puede cambiar **cualquier** carrera. Una organización **nunca** puede tener ese rol |
| El importador | `upsert` por (`clave`, `edicion`) que reescribe ENTERAS las columnas de `COLUMNAS_COMPARADAS`, **`fuentes` incluida** (`scripts/importar-catalogo-carreras.ts`) | Machacaría lo que cargue una organización. Hay que cambiar la regla, no añadir otra tabla de carreras (§6.3) |
| Alta de usuarios | `handle_new_user` (disparador en `auth.users`): si el correo coincide con un `athletes.email` sin usuario, **lo engancha a ese atleta**; si `entrenos_rol` es `coach`/`prueba`, crea `profiles` | Una persona de una federación que dé su correo y además sea atleta quedaría enganchada a su ficha de atleta. Pesa contra compartir el Auth (§3) |
| `origen` del catálogo | `check (origen in ('importacion','manual'))` | Añadir un valor es `drop constraint` → migración a mano. La propuesta **no** lo necesita: la procedencia va por dato (§6.2) |
| Tamaño de la base | 93 MB de 500 MB del plan gratuito | Cabe el modelo de organizaciones; los GPX, en Storage o comprimidos (§9.2) |
| `carreras_entorno`, `logistica`, chat | Migraciones 26 y 27 **sin aplicar** | La parte 3D y el chat público dependen de ellas |
| Vercel | `docs/DEPLOY.md` habla del «límite Hobby 10 s» **[VERIFICAR el plan actual]** | Hobby es «non-commercial personal use only» (§3.3) |
| Lo público | Construido y **apagado**: `/preparar/[clave]`, `/confirmar/[ficha]`, `/informe/[ficha]`, `/mis-datos/[ficha]`, `/baja/[ficha]`; correos en `lib/preparacion-carrera/correo.ts` con el enviador de **consola** | El «canal sin app» (§10) ya existe en su 80 %; falta el proveedor de correo (DU-03), los bots (DU-09) y el visto bueno legal |

## 2. Qué publican hoy la RFEA y la FETRI

| | RFEA | FETRI |
|---|---|---|
| Calendario en la web | Buscador en [atletismorfea.es/calendario](https://atletismorfea.es/calendario): temporadas 2016-2027, disciplina «Ruta», categorías (media, maratón, 10 km…), ámbito RFEA/EA/WA | [triatlon.org/competiciones/calendario](https://triatlon.org/competiciones/calendario/) redirige a [live.triatlon.org/calendarbd](https://live.triatlon.org/calendarbd/), que al agente solo le devolvió un error de aplicación **[VERIFICAR con el navegador]** |
| Descargable | **Sí**: «Descargar en Excel» ([/ajax/calendario/excel](https://atletismorfea.es/ajax/calendario/excel)) y en PDF ([/ajax/calendario/pdf](https://atletismorfea.es/ajax/calendario/pdf)); campos del Excel **sin ver [VERIFICAR]** | No encontrado. Solo circulares en PDF: [bases reguladoras 2026](https://www.triatlocv.org/wp-content/uploads/2026/04/Circular.1.26-Competiciones-Bases-Reguladoras-competiciones-federadas-oficiales-de-ambito-estatal-2026.pdf), [condiciones de organización 2025-26](https://triatlon.org/wp-content/uploads/2024/03/Circular.5.24-Competiciones-Condiciones-de-Organizacioncompeticiones-federadas-oficiales-de-ambito-estatal-2025-y-2026-.pdf) |
| Feed / API / iCal | No encontrado | No encontrado |
| Qué cubre | Las pruebas **inscritas** en su calendario (pagan una cuota según participantes, 200-900 € en ruta, y exigen circuito homologado: [circular 136/2025](https://atletismorfea.es/sites/default/files/2025-07/136-2025%20Inscripcion%20de%20Competiciones%20en%20Calendario%20RFEA%202026.pdf); 2027: [circular 104/2026](https://atletismorfea.es/sites/default/files/2026-06/104-2026%20Inscripciones%20en%20calendario%20RFEA%202027_0.pdf)). El [proyecto de calendario 2027](https://atletismorfea.es/sites/default/files/2026-01/009-2026%20Proyecto%20calendario%202027.pdf) solo lista campeonatos (`datos/LEEME.md`) | Campeonatos y competiciones federadas de ámbito estatal; el resto lo publica cada autonómica (p. ej. [Comunidad Valenciana](https://www.triatlocv.org/wp-content/uploads/2025/12/Sistema-Competiciones-FTCV-2026.pdf)) |
| Qué **no** traen | Avituallamientos, cortes, desnivel, GPX, logística: lo que necesita el informe | Ídem |
| Licencia de reutilización | **No publicada [VERIFICAR]**. Un calendario es una base de datos: extraer una parte sustancial sin permiso choca con el derecho *sui generis* (TRLPI art. 133) | Ídem |

**Conclusión:** lo que dan gratis es **fecha, sede y distancia** de las inscritas; nada de lo
que hace bueno el informe. Leer su Excel sin acuerdo no es seguro. El valor está en un
**acuerdo** que nos ceda, con licencia, lo que hoy buscamos a mano.

## 3. El modelo separado: tres formas de separarlo

### 3.1 Comparación

| | **(a) Mismo proyecto, esquema `organizadores`, cuentas en el mismo Auth** | **(b) Proyecto de Supabase aparte, con su panel, que solo comparte el catálogo** | **(c) Mismo proyecto, esquema `organizadores` NO expuesto y SIN cuentas: entra por enlace personal** |
|---|---|---|---|
| Cómo entra la persona de la organización | Usuario en `auth.users` (contraseña o enlace mágico de Supabase) | Usuario en el Auth del **otro** proyecto | Un **enlace personal** por correo (ficha de un solo uso con huella, como `peticiones_informe`), sin `auth.users` |
| Aislamiento de los datos de atletas | Medio: comparte el rol `authenticated` con atletas y entrenadores; su seguridad depende de que **cada** política de las ~100 tablas de atletas ya filtre bien, y de `handle_new_user` (§1) | **Total**: otra base, otras claves; no ve ni una tabla nuestra | **Alto**: el esquema no tiene permisos para `anon` ni `authenticated` (PostgREST no lo sirve); todo pasa por RPC del servidor con secreto (patrón `private.assert_webhook_secret`) |
| Claves ajenas hacia atletas | Ninguna (regla) | Imposibles | Ninguna (regla) |
| Qué se comparte | `carreras_catalogo` en la misma base | `carreras_catalogo` por sincronización entre proyectos (RPC con secreto o lectura pública) | `carreras_catalogo` en la misma base |
| Quién manda en cada dato | La regla de procedencia por dato (§6.2), en una sola base | Igual, pero **en dos sitios**: su base guarda lo enviado; la nuestra, lo publicado. Hay que reconciliar | La regla de procedencia por dato, en una sola base |
| Un concepto, un sitio | Sí | **En riesgo**: la carrera se copia al otro proyecto para que la organización la vea y la edite | Sí |
| Coste | 0 € | 0 € mientras quepa en **dos proyectos gratis activos** por organización de Supabase ([límite](https://supabase.com/docs/guides/platform/free-project-pausing)); un proyecto gratis con poca actividad **se pausa a los 7 días** ([pausa](https://supabase.com/docs/guides/platform/project-pausing)) — el de organizaciones tendrá poca actividad. Un segundo proyecto en Vercel Hobby, igual de no comercial (§3.3) | 0 € |
| Esfuerzo | Medio: Auth, pantallas con sesión, revisar `handle_new_user` (función compartida) | **Alto**: otro proyecto, otra app, otra migración, la sincronización y sus fallos | Bajo-medio: reutiliza fichas, huellas, contadores y RPC con secreto ya construidos en la migración 24 |
| Encaja con «sin app» | A medias (cuenta y contraseña) | A medias | **Sí**: la organización también trabaja desde un enlace de correo |
| Riesgo principal | Una política mal escrita en una tabla de atletas abre datos a una cuenta externa | Pausa del proyecto; datos desincronizados; doble mantenimiento | Robo del enlace (mitigado: un solo uso, caducidad corta, nuevo enlace en cada sesión, aviso por correo de cada cambio) |

**Recomendación: (c).** Separa más que (a) porque la organización **no existe** para la
base con sesión (no es `authenticated`, no pasa por `handle_new_user`, no ve nada por
PostgREST); no duplica la carrera como (b) y cuesta 0 €. Si un día hay muchas
organizaciones con varias personas cada una, (c) se puede pasar a (a) sin tocar las tablas.

### 3.2 Lo que NO va en el modelo de organizaciones

| Concepto | Dónde sigue | Por qué |
|---|---|---|
| La carrera (fecha, recorrido en cifras, avituallamientos, cortes, normativa, logística) | `public.carreras_catalogo` | Un concepto, un sitio. La organización **propone**; lo publicado vive en el catálogo con su procedencia (§6.2) |
| La carrera de un entrenador | `public.carreras` (`catalogo_id`) | Es del entrenador |
| Las peticiones, los informes, el chat, la lista comercial | Sus tablas de la migración 24/27 | Datos personales del público: la organización **no** los ve (§8) |
| El entorno (OSM) | `public.carreras_entorno` | Se calcula desde el catálogo |

### 3.3 Planes gratuitos: lo que hay que saber

| Proveedor | Límite gratis relevante | Fuente |
|---|---|---|
| Supabase Free | 2 proyectos activos gratis (cuentan los de todos los Owner/Admin de la organización), 0,5 GB de base por proyecto, pausa tras 7 días con poca actividad; salida de datos 5 GB **[VERIFICAR en la página de precios]** | [pausa](https://supabase.com/docs/guides/platform/free-project-pausing), [tamaño](https://supabase.com/changelog/33121-relaxing-database-size-limit-on-free-plan-0-5-gb-database-size-per-project), [precios](https://supabase.com/pricing) |
| Vercel Hobby | «restricted to non-commercial personal use only»; funciones de 2 GB y 300 s como máximo | [uso justo](https://vercel.com/docs/limits/fair-use-guidelines), [condiciones §3](https://vercel.com/terms), [límites](https://vercel.com/docs/functions/limitations) |

⚠️ Un servicio para organizaciones que capta clientes para el entrenador es **uso
comercial**. Si el proyecto está en Hobby, ya hoy es dudoso (el entrenador cobra) y lo
sería más con organizaciones. Decisión D17.

## 4. Las tres vías de entrada

| | **(a) Pantalla de la organización** (en (c): desde su enlace personal) | **(b) Fichero CSV/Excel que mandan e importamos** | **(c) API o feed (calendario público, una URL que leemos)** |
|---|---|---|---|
| Esfuerzo de construir | Medio: formulario por campos del catálogo, validación con el mismo `modelo.ts`, subida de GPX, vista previa de la ficha | **Bajo**: una plantilla con las columnas del catálogo + el importador que ya existe, con la regla de procedencia (§6.3) | Medio-alto: un lector por fuente, sin formato estándar (ni RFEA ni FETRI dan feed; §2) |
| Esfuerzo para la organización | Bajo por carrera; alto si tienen cien | Bajo si ya tienen hoja; rellenar avituallamientos por km les cuesta igual | Ninguno si ya publican; pero publican poco |
| Calidad del dato | Alta: validación en el momento y fuente por campo obligatoria | Media-alta: validación al importar; los errores vuelven por correo | Baja: fecha y sede; sin avituallamientos, cortes ni GPX |
| Seguridad y RLS | Escritura por RPC con secreto + ficha; nunca directa en el catálogo | Ningún permiso nuevo: lo pasa una persona nuestra con `service_role` | Lectura saliente; riesgo de inyectar texto ajeno: todo pasa por validación y queda como **propuesta** |
| Riesgo legal | Condiciones aceptadas en la pantalla (prueba con versión) | Condiciones firmadas o aceptadas en el correo de envío | Sin acuerdo, derecho *sui generis* (§2) |
| Coste | 0 € | 0 € | 0 € (más mantenimiento) |
| **Cuándo** | Fase 2, cuando haya ≥ 3 organizaciones | **Fase 1 (piloto)** | Solo con acuerdo y si publican un formato estable |

## 5. Qué gana la organización

| Qué | Para la organización | Coste para nosotros | Notas |
|---|---|---|---|
| **Sello «Datos verificados por {organización}»** en la ficha, el informe y el 3D, con la fecha | Su información oficial, sin errores de agregadores | Bajo (un campo derivado de la procedencia, §6.2) | Solo en los datos que ellos ceden; el resto sigue diciendo su fuente |
| **Enlace a su inscripción** (botón en ficha, informe y 3D) | Tráfico a su inscripción | Muy bajo (`web_oficial` / `logistica`, con su procedencia) | Sin parámetros de seguimiento con datos personales; un `?ref=` genérico como mucho |
| **Su marca** (logo y nombre) en ficha, informe y 3D | Visibilidad | Bajo-medio (Storage + licencia de marca) | Marca **de la organización**, nunca como si el informe fuera suyo: «Informe de {entrenador}. Datos de la carrera verificados por {organización}» (evita AB-02/AB-04 para ellos) |
| **Cifras de uso agregadas**: informes pedidos, regenerados a D-7, vistas del 3D, preguntas al chat, por carrera y mes | Saber cuánto interesa su carrera | Bajo (contadores sin identidad, §6.4) | **k = 10**: por debajo, «menos de 10». Sin cruces (edad, objetivo) |
| **Recorrido en 3D y perfil de desnivel** desde su GPX (§9) | El dato que casi nadie publica, gratis, embebible en su web | Bajo | El gancho más fuerte para que nos den el GPX |
| **Aviso de errores**: lo que el público pregunta y el chat no sabe responder, agregado («consigna: 14 preguntas sin dato») | Saber qué falta en su guía del atleta | Bajo | Solo el **tipo** de dato, nunca el texto de la pregunta (P5 y minimización) |
| **Su normativa resumida** con cita (`normativa_resumen`) | Menos dudas el día D | Medio (revisarla) | La revisan ellos |
| **Resumen imprimible genérico** de la carrera (sin datos personales) para su guía o su web | Material gratis | Bajo (misma plantilla del informe, sin cifras personales) | Lleva el botón «prepara la tuya» (§9.5) |
| Lo que **no** se ofrece | Correos del público, listas, datos de quien pidió informe, ranking de atletas | — | Ver §8 y §10.5 |

## 6. Modelo de datos (en la opción recomendada, (c))

### 6.1 El esquema `organizadores` (sin permisos para `anon` ni `authenticated`)

| Tabla | Qué es | Columnas clave | Claves ajenas |
|---|---|---|---|
| `organizaciones` | Quién es | `id`, `slug`, `nombre_publico`, `tipo` (`federacion_nacional`, `federacion_autonomica`, `organizador`), `ambito` (deportes y territorio), `web`, `dominios[]` (para el iframe, §9.3), `condiciones_version`, `condiciones_aceptadas_en`, `estado` (`pendiente`, `activa`, `suspendida`) | — |
| `contactos` | Quién de ella puede editar | `id`, `organizacion_id`, `nombre`, `correo`, `puede` (`proponer`, `aprobar`), `activo` | → `organizaciones` |
| `accesos` | Las fichas del enlace personal (solo la huella), un solo uso, 30 min de sesión | `contacto_id`, `huella`, `caduca_en`, `usado_en`, `huella_ip` | → `contactos` |
| `carreras_de_la_organizacion` | Qué carreras puede tocar (la «reclamación»), aprobada por nosotros | `organizacion_id`, `clave` (todas las ediciones) o (`clave`, `edicion`), `campos[]` permitidos, `aprobado_por`, `aprobado_en` | → `organizaciones`; → `public.carreras_catalogo` solo por `clave` (texto), no por `id`, para cubrir ediciones futuras |
| `propuestas` | Lo que envía: un dato, su valor, su fuente | `id`, `organizacion_id`, `catalogo_id`, `campo` (ruta: `avituallamientos`, `recorrido.carrera.desnivel_m`…), `valor jsonb`, `fuente_url`, `via` (`pantalla`, `fichero`), `estado` (`pendiente`, `publicada`, `rechazada`, `sustituida`), `motivo` | → `public.carreras_catalogo(id)` (catálogo, no atletas) |
| `recorridos_oficiales` | El GPX oficial y lo que sale de él (§9.2) | `catalogo_id`, `tramo`, `version`, `linea` (formato de `lib/rutas/forma-de-la-ruta.ts`), `perfil`, `licencia`, `estado` | → `public.carreras_catalogo(id)` |
| `marcas` | Logo y colores | `organizacion_id`, `logo_path` (Storage), `licencia_marca_version` | → `organizaciones` |
| `cifras_uso` | Contadores agregados (§6.4) | `catalogo_id`, `mes`, `metrica`, `n` | → `public.carreras_catalogo(id)` |
| `registro` | Quién hizo qué (prueba) | `organizacion_id`, `contacto_id`, `accion`, `objeto`, `en` | — |

### 6.2 Cómo se marca qué dato viene de quién (en el catálogo, sin duplicar)

| Pieza | Dónde | Forma | Por qué así |
|---|---|---|---|
| **`procedencia`** (columna nueva, jsonb, solo crea: vale por MCP) | `public.carreras_catalogo` | `{ "<campo o ruta>": { "de": "importador" \| "organizacion" \| "entrenador", "org": "<slug>", "propuesta": "<id>", "en": "<fecha>" } }` | Es el hermano de `fuentes` (la URL por dato): `fuentes` dice **de dónde** sale, `procedencia` dice **quién lo cargó**. Un dato sin entrada = del importador (todo lo de hoy) |
| `fuentes` | igual que hoy | la URL del dato que cede la organización (su guía, su reglamento) o `org:<slug>` si no hay URL pública | Regla de los ficheros: nada sin fuente |
| `verificado_at` | igual que hoy | se pone cuando la organización **aprueba** la ficha entera de una edición | Ya existe; hoy 0 de 139 |
| `origen` | **sin cambios** | sigue diciendo quién creó la fila | Evita `drop constraint` (§1) |
| El sello público | derivado | «verificado por» = organizaciones de `procedencia` con `propuesta` publicada; su `nombre_publico` lo da una vista pública mínima (`slug`, `nombre_publico`, `logo`) | No se copia el nombre de la organización en la carrera |

### 6.3 Quién gana si dicen cosas distintas

| Caso | Gana | Qué pasa con el otro |
|---|---|---|
| La organización publicó un dato (campo en `carreras_de_la_organizacion.campos`) y el importador trae otro | **La organización** | El importador **no escribe ese campo** (lee `procedencia`) y lo lista en seco como `≠ clave: campo (manda {org}; el fichero dice …)` para que una persona lo mire |
| El importador trae un dato que la organización nunca tocó | El importador | Como hoy |
| `fuentes` | **Se fusiona por clave**, no se reemplaza entera | Cambio del importador: hoy la machaca (§1) |
| Un entrenador corrige a mano un dato de la organización | Nadie automáticamente: queda como **propuesta del entrenador** y se avisa a la organización por correo | Evita que un entrenador pise un dato oficial sin que se sepa |
| La organización corrige su propio dato | La versión nueva | La anterior queda `sustituida` en `propuestas` (historial) |
| Discrepancia grave (fecha, distancia, cortes) entre organización y web oficial | La organización, **con aviso** a nosotros | Puede ser un error de la web; la organización es la fuente primaria |
| La organización deja de estar activa | Sus datos **siguen** publicados con su fecha; el sello se apaga | El importador vuelve a poder escribir esos campos solo para ediciones nuevas |

Lo que cambia en el importador (para quien lo construya, **no** ahora): leer `procedencia`
antes del `upsert`, quitar de la fila los campos de organización, fusionar `fuentes`, y
no tocar `verificado_at`.

### 6.4 Cifras de uso sin datos personales

| Métrica | Cuándo suma | Granularidad | Regla |
|---|---|---|---|
| `informes_pedidos` | Al crear un informe (atleta o petición confirmada) | carrera × mes | Un `+1` en un contador; **no** se cuenta desde `informes_carrera` (se purga a los 30 días de la carrera) |
| `informes_d7` | Al regenerar a D-7 | carrera × edición | ídem |
| `vistas_3d` | Al servir la página o el iframe del 3D (sin cookie) | carrera × mes | contador del servidor, sin IP |
| `preguntas_chat`, `preguntas_sin_dato` (por tipo de dato) | Al responder | carrera × mes | sin el texto |
| Publicación | Mensual, solo totales | — | **n < 10 → «menos de 10»**; sin filtros por edad, objetivo ni nada que permita restar dos cifras para aislar a alguien |

## 7. Permisos (RLS)

| Quién | Lee | Escribe | Cómo se impide lo demás |
|---|---|---|---|
| `anon` (público) | `carreras_catalogo` visible (como hoy) + vista pública mínima de organizaciones (nombre, logo) + `recorridos_oficiales` publicados vía página del servidor | Nada | `revoke all on schema organizadores from anon, authenticated` |
| `authenticated` (atletas y entrenadores) | Igual que hoy | El entrenador, el catálogo (como hoy) | No ve el esquema `organizadores` |
| La organización (sin rol de base) | Sus carreras, sus propuestas, sus cifras: **solo** por RPC del servidor que recibe la **huella de su acceso** y el secreto `organizadores` | Propuestas, GPX y marca por RPC | Cada RPC (SECURITY DEFINER, `search_path = ''`) resuelve `contacto → organizacion_id` desde la huella y comprueba que (`clave`, `campo`) está en `carreras_de_la_organizacion` de **esa** organización. No hay parámetro `organizacion_id` que pueda falsear |
| Publicar en el catálogo | — | Solo `organizadores.publicar(propuesta)` (SECURITY DEFINER) | Copia el valor al campo exacto del catálogo, escribe `procedencia` y `fuentes`; lista blanca de rutas de campo (las de `modelo.ts`); valida con los mismos CHECK |
| Otra organización | — | — | Una (`clave`, `edicion`, `campo`) solo puede tener **una** organización con permiso a la vez (índice único); si dos la piden, decide una persona nuestra |
| Datos de atletas y del público | **Nadie** de una organización | — | Ninguna RPC de `organizadores` lee tablas de atletas, peticiones, informes ni chat. Las cifras las escribe un contador (§6.4), no una consulta sobre esas tablas |
| `service_role` (importador, nosotros) | Todo | Todo | Como hoy |

Pruebas que tendría que tener (PGlite, como las de la 24): una organización no puede
proponer en una carrera que no es suya; ni en un campo no permitido; un acceso usado o
caducado no vale; ninguna RPC devuelve una fila de `athletes`, `peticiones_informe`,
`informes_carrera` o `chat_carrera_mensajes`; el importador no pisa un campo de organización.

## 8. Legal

### 8.1 Qué datos y qué papel

| Datos | Responsable | Papel de la organización | Base |
|---|---|---|---|
| Datos de la carrera (fechas, recorrido, GPX, avituallamientos, normativa, logo) | — (no son personales) | **Cedente** con licencia (§8.3) | Contrato / condiciones |
| Nombre y correo de sus contactos | **Nosotros** (el titular del servicio **[AB-01: entrenador o titulares]**) | Interesados | 6.1.b (gestionar el acuerdo); 6.1.f para el registro de cambios |
| Peticiones, informes, chat, lista comercial | El entrenador (como hoy, AB-01) | **Ninguno**: no los ve ni los recibe | — |
| Cifras de uso con k ≥ 10 | — (anónimas, cons. 26) | Destinataria de estadísticas | — |
| Si un día la organización quisiera **los correos** de quien pidió informe | Sería **cesión** a un tercero: casilla propia, separada, sin marcar, con su nombre, y la organización responsable de su lista | Responsable de su lista | 6.1.a. **No recomendado** (§10.5) |

**Ideal cumplido:** la organización no trata ningún dato personal nuestro y nosotros solo
los de sus contactos. No hace falta contrato de encargo (art. 28).

### 8.2 Las condiciones que harían falta («Condiciones para organizaciones», aceptadas desde el enlace, con versión)

| Cláusula | Contenido |
|---|---|
| Objeto | Publicar datos oficiales de sus carreras en el catálogo y su recorrido en 3D, gratis, sin exclusividad |
| Licencia de los datos | §8.3 |
| Garantía | Tiene derecho a ceder lo que envía (GPX, fotos, logo, textos) y no incluye datos personales (p. ej. nombres de voluntarios, fotos con personas) |
| Marca | Licencia **limitada** de uso de su nombre y logo para identificar la carrera y el sello; revocable (Ley 17/2001; enlaza con AB-08) |
| Lo que hacemos | Mostramos su fuente, su fecha y su sello; le damos sus cifras agregadas; **no** decimos que el informe sea suyo ni que lo avale |
| Sin garantías | Servicio gratuito, sin SLA; los mapas dependen de terceros sin SLA (§9.3) |
| Responsabilidad | Ellos, de la exactitud de lo que ceden; nosotros, de mostrarlo fiel con su fecha |
| Contactos | Tratamiento de sus datos (cláusula informativa breve, art. 13) |
| Baja | Retirar la licencia hacia delante: sus datos ya publicados pueden quedar con su fecha o retirarse **[decide el abogado]** |
| Ley y fuero | España |

Pregunta nueva para el abogado: **AB-13** (estas condiciones y la licencia de marca) y
**AB-14** (§9.4: GPX trazados sobre OpenStreetMap).

### 8.3 Licencia de los datos que nos ceden

| Opción | Pros | Contras |
|---|---|---|
| **CC BY 4.0** | Estándar, entendida por federaciones (es la del MDT del CNIG que ya usamos), permite uso comercial y redistribución; solo exige atribución, que ya damos | Ellos pueden temer que otros la copien |
| Licencia propia no exclusiva, gratuita, perpetua para la edición, con derecho a mostrarla y a sublicenciarla a usuarios | Más control para ellos | Hay que redactarla; menos reutilizable |
| ODbL | Coherente con OSM | Share-alike: obliga a abrir lo que derivemos (el catálogo entero) |

## 9. Servicio para organizadores y federaciones autonómicas: el recorrido en 3D

Lo que ya existe y se reutiliza: `components/mapa/mapa-base.tsx` (la única pieza que
pinta un mapa, espejo en las dos apps; MapLibre 6.18.0), `lib/mapa/proveedores.ts`
(OpenFreeMap para el dibujo, Mapterhorn para el relieve, 3D tras un botón),
`lib/rutas/forma-de-la-ruta.ts` («UN formato para una línea guardada con altitud»:
simplificar con altitud, codificar, remuestrear cada 25 m, largo y desnivel; espejo),
`lib/rutas/gpx.ts` (Nexo: leer GPX), `actividad_trazas` y `athlete_routes` (líneas de
**atletas**: no se usan aquí).

### 9.1 Qué ve cada uno y dónde

| Pieza | El público (atleta, sin cuenta) | La organización | Dónde |
|---|---|---|---|
| Recorrido en 3D desde su GPX oficial | Sí, 3D tras el botón (como en Mis rutas) | Vista previa antes de publicar | Página pública `/recorrido/[clave]`, dentro del informe (`/informe/[ficha]`) y **iframe** embebible en su web |
| Perfil de desnivel calculado del GPX | Sí, gráfico con km, desnivel + y −, pendiente máxima por tramo de 1 km | Lo aprueba antes de publicar (pasa a `recorrido.<tramo>.desnivel_m` con procedencia) | Las tres |
| Avituallamientos (de `avituallamientos.puntos[].km`), salida y meta (`logistica`) | Puntos sobre la línea, colocados por km | Los corrige si caen mal | Las tres |
| Entorno OSM (`carreras_entorno`) | Capa opcional (hoteles, farmacias, estaciones…) | — | Página e informe; en el iframe, **apagado** por defecto (la organización elige) |
| Botón «Prepara tu carrera» | Sí, lleva al formulario público | Elige si aparece | Página e iframe |
| Cifras de vistas | — | Sí (§6.4) | Su enlace personal |

**No va solo dentro de Nexo**: va en una página pública sin cuenta (regla «sin app») y
Nexo la enlaza. **Iframe, no un script**: la organización pega una línea; nosotros
controlamos la atribución y las cabeceras; ellos no se convierten en integradores de
OpenFreeMap.

### 9.2 Dónde va el GPX oficial (un concepto, un sitio)

| Concepto | Sitio | No confundir con |
|---|---|---|
| La línea oficial de una carrera y edición, por tramo (natación, bici, carrera a pie) | `organizadores.recorridos_oficiales` (§6.1): `linea` y `perfil` en el formato de `forma-de-la-ruta.ts`; el GPX original, en un bucket privado de Storage (para rehacer) | `athlete_routes` (rutas que sube un atleta), `actividad_trazas` (sus entrenos), `tramos`/segmentos |
| Las **cifras** que salen del GPX (distancia medida, desnivel + y −) | `carreras_catalogo.recorrido.<tramo>.desnivel_m`, etc., con `procedencia = organizacion` y `fuentes = gpx:<versión>` | — |
| La versión publicada | `recorridos_oficiales.estado = 'publicado'`, una por (`catalogo_id`, `tramo`) | Versiones anteriores, `sustituido` |

El desnivel se calcula con el **mismo** `remuestrearRuta` + suavizado de Mis rutas (UN
método). Si el GPX no trae altitud o la trae de un reloj (ruidosa), se marca y no se
publica la cifra hasta que la organización la apruebe (decisión D10).

### 9.3 Licencias

| Pieza | Condición | Para un iframe en la web de la organización | Fuente |
|---|---|---|---|
| **GPX cedido** | CC BY 4.0 recomendada (§8.3). Si lo trazaron sobre OSM con una herramienta de rutas, podría ser obra derivada de ODbL **[AB-14]** | Atribución «Recorrido: {organización}» | — |
| **OpenFreeMap** (dibujo) | «Commercial usage allowed: Yes»; «no limits on the number of map views or requests»; atribución obligatoria (MapLibre la pone); sin SLA. Condiciones: integrar en webs y apps permitido (quien integra, mayor de 18), **prohibida la recogida automática** salvo descargas sin conexión (≤ 3.000 teselas / 50 MB), puede cerrarse sin aviso, ley húngara | El iframe es **nuestra** integración: la atribución debe verse (no plegada en pantallas estrechas) | [openfreemap.org](https://openfreemap.org/), [tos](https://openfreemap.org/tos/) |
| **OpenStreetMap** (datos del dibujo y del entorno) | ODbL: «© OpenStreetMap contributors» | Visible en el iframe | ya en el repo |
| **Mapterhorn** (relieve) | No publica condiciones de uso del servidor ni límites; Cloudflare le da almacenamiento y ancho de banda. Fuentes: España **CC BY 4.0 scne.es** (MDT02, MDT05, MDT50), mundo **Copernicus GLO-30** («full, free and open»); **ninguna fuente no comercial** | «© Mapterhorn» con el 3D encendido (como hoy) | [data-access](https://mapterhorn.com/data-access/), [attribution.json](https://download.mapterhorn.com/attribution.json) |
| Cabeceras del iframe | `Content-Security-Policy: frame-ancestors` con los `dominios` de la organización (§6.1); sin cookies ni almacenamiento (si no, la web de la organización necesitaría consentimiento, LSSI 22.2) | — | — |
| Privacidad | El navegador del visitante pide las teselas a OpenFreeMap y Mapterhorn (los dos sobre Cloudflare): ven su IP. Ya está en `docs/legal/proveedores.md` para Nexo; hay que añadirlo a la política de la página pública | La organización debería nombrarlo en su política **[AB-13]** | — |

### 9.4 Coste y límites si una carrera grande lo enseña a miles

Estimación (no medida): una visita con 3D pide unas 40-80 teselas de dibujo y 20-40 de
relieve, más MapLibre (290 KB + 144 KB del worker, gzip, medido en Mis rutas §9.2) y la
línea (≤ 50 KB).

| Pieza | 10.000 visitas | Quién lo paga | Riesgo | Mitigación |
|---|---|---|---|---|
| Teselas OpenFreeMap | ~0,4-0,8 M peticiones | Ellos (sin límite publicado) | Sin SLA; podrían pedirnos frenar | 3D apagado por defecto; plan B en `proveedores.ts`: PMTiles propios (Mis rutas §6.2) |
| Teselas Mapterhorn | ~0,2-0,4 M (solo con 3D) | Ellos (sin condiciones) | Ídem, más incierto | Plan B: sus PMTiles descargables servidos por nosotros (almacenamiento con peticiones por rango; coste **[VERIFICAR]**) |
| MapLibre + página | ~4-5 GB de salida | Vercel (nuestro) | Límite de transferencia del plan **[VERIFICAR]**; Hobby no comercial | Caché larga; servir MapLibre desde un CDN público de paquetes **[VERIFICAR licencia y privacidad]** |
| Línea y perfil | ~0,5 GB | Vercel (caché de la página) | Si se lee de Supabase en cada visita, 5 GB de salida gratis **[VERIFICAR]** | La página se genera **una vez por versión** y se cachea: Supabase lo lee una vez |
| Contador de vistas | 10.000 escrituras | Supabase | Bajo | Sumar por lotes |

### 9.5 Qué ganan ellos y qué ganamos nosotros

| Ellos | Nosotros |
|---|---|
| 3D y perfil gratis en su web, sin programar | El **GPX oficial** y el desnivel real, que no tenemos (`LEEME.md`: 0 de 60 con desnivel) |
| Menos preguntas de corredores | Cada vista es una entrada al **informe personalizado** («Prepara tu carrera» → doble confirmación) |
| Sello de datos verificados | Fichas verificadas (hoy 0 de 139) |
| Cifras de vistas e informes | Captación para el entrenador (lista comercial **solo** con la casilla 2) y, para atletas del entrenador, Nexo |

## 10. Canal sin app

### 10.1 El recorrido por correo, de punta a punta

| Momento | Qué llega | Enlace | Tipo (LSSI) | Ya existe |
|---|---|---|---|---|
| Pide el informe (página pública, iframe o resumen) | Correo de confirmación, sin contenido del informe; «confirmar» o «confirmar solo el informe» | `/confirmar/[ficha]` (un solo uso, 72 h; confirma el **botón**, no abrir el enlace) | Servicio | Sí (apagado) |
| Confirma | «Tu informe está listo» | `/informe/[ficha]` (ver, guardar en PDF, 3D, chat) y `/mis-datos/[ficha]` (descargar, quitar D-7, baja, borrar) | Servicio | Sí (apagado) |
| D-7 (si `actualizar_d7`) | «Rehecho con la previsión» y qué cambió, sin cifras en el cuerpo | Ficha **nueva** (la anterior deja de valer) | Servicio | Sí (apagado) |
| Pierde el enlace | «Pedir otro enlace» con su correo | Ficha nueva por correo; respuesta igual exista o no (no revela si pidió) | Servicio | Parcial (`peticion_informe_nueva_ficha`; falta la pantalla) |
| Comercial (solo casilla 2, 18+, confirmada) | Del entrenador | Baja en un toque `/baja/[ficha]` + `List-Unsubscribe-Post` | Comercial | Sí (textos y cabeceras) |
| Resumen genérico de la carrera (§5) | **No se manda por correo** a quien no lo pidió: está en la página y el iframe | `/recorrido/[clave]` | — | No |
| Baja comercial | Nada por correo (confirmación en pantalla) | — | — | Sí |
| Borrar todo | Nada | — | — | Sí |
| 30 días tras la carrera | Nada; purga | — | — | Sí (cron RGPD) |
| La organización | Enlace personal para entrar (§3, (c)); aviso de cada cambio publicado y de cada discrepancia | `/organizacion/[ficha]` | Servicio | No |

### 10.2 El chat desde el enlace personal

| Pieza | Propuesta |
|---|---|
| Identidad sin sesión | La ficha del enlace personal: el servidor la manda (con el secreto `preparar_carrera`) a una RPC nueva `chat_carrera_preguntar_publico(p_secreto, p_ficha, p_texto, p_huella_ip)`, que busca la petición por la **huella**, exige confirmada y con informe `listo` |
| Tope | **10** preguntas por petición en 24 h (Nexo: 20) **[D15]**; contador por huella de IP y global por día en los contadores que ya existen (`private.informes_peticiones`) |
| Coste | Tope global de gasto diario en `private.informes_parametros` (p. ej. `max_coste_chat_publico_dia_usd`); al llegar, «el chat no está disponible hoy». El coste se apunta en la fila (como el informe: `ai_usage` exige usuario con sesión) |
| Bots | El chat solo existe tras la **doble confirmación** (prueba de que el correo es suyo); protección contra bots (DU-09) en la primera pregunta; campo trampa; el tope por IP |
| Privacidad | Igual que Nexo: a la IA no llega la identidad; `store: false`; se guarda 30 días (P1) y se borra con la petición; hay que nombrarlo en la política de la página pública |
| Qué cambia respecto a la migración 27 (**sin tocarla**: va en una migración nueva) | `chat_carrera_mensajes.athlete_id` pasa a admitir nulo y se añade `peticion_id` (→ `peticiones_informe` en cascada) con «exactamente uno de los dos» (cambiar el CHECK de forma = `drop constraint` → **a mano**); índice de tope por petición; la RPC nueva; `chat_carrera_responder` acepta los dos casos; la purga y «borrar todo» (`peticion_informe_borrar`) se llevan sus mensajes. La RLS no cambia: los mensajes públicos no los lee nadie con sesión, solo la RPC con la ficha |
| Documento a corregir | `DISENO-chatbot-y-entorno.md` §2 dice «la página pública no tiene chat»: lo cambia esta decisión |

### 10.3 El PDF por correo

| Opción | Coste | Problemas | Veredicto |
|---|---|---|---|
| **Enlace** a `/informe/[ficha]` con «Guardar en PDF» (ya hecho, A4) | 0 € | Ninguno nuevo; el PDF lo hace el navegador | **Recomendada**. Además la CHECKLIST H-05 ya dice: «el PDF **no** va adjunto ni con cifras en el cuerpo del correo» |
| Adjunto con Chromium sin interfaz en Vercel (`puppeteer-core` + `@sparticuz/chromium`) | 0 € en Hobby (no comercial); en Pro, CPU activa y memoria | El binario cuenta en el límite de 250 MB; recomiendan ≥ 1.600 MB de memoria (Hobby: 2 GB máx.); arranque en frío lento; el adjunto lleva cifras de salud por correo (va contra H-05) | No | 
| Adjunto con `@react-pdf/renderer` o `pdf-lib` (JS puro) | 0 € | **Segunda plantilla** del informe (dos sitios para lo mismo); mismo problema de H-05 | No |
| Servicio externo de PDF | Suele ser de pago | Otro encargado más | No |

Fuente de los límites: [Vercel, límites de funciones](https://vercel.com/docs/functions/limitations).

### 10.4 Proveedor de correo gratuito o casi

| | Gratis | Dominio propio | Comercial en la misma cuenta | Dónde | Notas |
|---|---|---|---|---|---|
| **Brevo** | 300 al día, sin acumular; 100.000 contactos; 1 usuario | Sí (SPF, DKIM) | **Sí** (campañas + transaccional) | Francia (UE) **[VERIFICAR residencia]** | Lleva el sello «Sent with Brevo» en el plan gratis; >300 en un día, se encola. [Límites](https://help.brevo.com/hc/en-us/articles/208580669) |
| Mailjet | 6.000 al mes, 200 al día | Sí | Sí | Francia (UE) **[VERIFICAR]** | Logo de Mailjet en el gratis. [Precios](https://www.mailjet.com/pricing/) |
| Resend | 3.000 al mes, 100 al día, 1 dominio | Sí | Tiene producto de difusión **[VERIFICAR en gratis]** | Empresa de EE. UU.; envío desde Irlanda, datos de cuenta en EE. UU. **[VERIFICAR]** | [Precios](https://resend.com/pricing), [regiones](https://resend.com/changelog/multi-region-for-everyone) |
| Scaleway TEM | 300 al mes; luego 0,25 € por 1.000 | Sí | Solo transaccional **[VERIFICAR si admite comerciales]** | Todo en la UE | [TEM](https://www.scaleway.com/en/transactional-email-tem/) |
| Amazon SES | Sin gratis permanente; pocos céntimos por 1.000 **[VERIFICAR]** | Sí | Sí | Región de la UE elegible | Más trabajo de montaje |

**Lo que hace falta con cualquiera:** un **dominio propio** con SPF, DKIM y DMARC (coste
anual del dominio: preguntar antes de pagar, DU-03). **LSSI para lo comercial:** solo con
la casilla 2 confirmada (art. 21.1), remitente identificable y «publicidad» reconocible
(art. 20), baja gratuita y sencilla en cada correo (art. 22.1) con `List-Unsubscribe-Post`
(ya en `correo.ts`), lista de exclusión (ya en la base). **Recomendación:** Brevo para los
dos tipos (un solo encargado, DU-04); si el volumen pasa de 300/día en D-7 de una carrera
grande, Scaleway TEM para lo transaccional por céntimos.

### 10.5 Quién envía y de quién es el destinatario (con el modelo separado)

| Opción | Quién envía | De quién es el destinatario | Legal | Veredicto |
|---|---|---|---|---|
| **Nosotros, siempre; la organización no recibe correos** | Nuestro dominio, firmado por el entrenador (C-05) | Del entrenador (como hoy: `peticiones_informe.coach_id`) | Sin cambios sobre el borrador (AB-01) | **Recomendada** |
| La organización con su propia casilla («quiero recibir de {organización}») | Ella, con su herramienta | De la organización (cesión) | Casilla aparte, sin marcar, con su nombre; la organización responsable de su lista; contrato de cesión | No ahora |
| Correos con su marca enviados por nosotros a «su» público | Nosotros por cuenta de ella | De ella | Seríamos **encargados** (art. 28): contrato de encargo | No |

## 11. Recomendación y primer paso

| | |
|---|---|
| **Modelo** | (c): mismo proyecto, esquema `organizadores` sin permisos para sesión, la organización entra por enlace personal (§3) |
| **Entrada** | Fase 1, fichero (plantilla nuestra) + GPX; fase 2, la pantalla desde su enlace (§4) |
| **Catálogo** | Sin tabla nueva de carreras: columna `procedencia` por dato y el importador que la respeta y fusiona `fuentes` (§6) |
| **Gancho** | El recorrido 3D con perfil de desnivel, embebible por iframe, con el botón al informe (§9) |
| **Canal** | Todo por correo y enlace personal; PDF por enlace; chat público tras doble confirmación (§10) |
| **Primer paso pequeño (sin código)** | 1) Plantilla de una hoja con las columnas del catálogo y la fuente por dato, y la ficha de UNA carrera del piloto (Sevilla, Barcelona o Valencia) ya rellena con lo que tenemos, como ejemplo. 2) Borrador de las «Condiciones para organizaciones» para el abogado (AB-13/14). 3) Escribir a **un** organizador del piloto ofreciéndole el 3D y el sello a cambio de su GPX y su guía. Lo primero que se construiría si dice que sí: `procedencia` + la regla del importador + `/recorrido/[clave]` |

## 12. Decisiones del dueño (encuesta; la recomendada, primero)

| # | Pregunta | Opciones |
|---|---|---|
| **D1** | ¿Cómo se separa el modelo de organizaciones? | **Mismo proyecto, esquema propio, sin cuentas (enlace personal)** · Mismo proyecto, esquema propio, con cuentas en el mismo Auth · Proyecto de Supabase aparte con su panel |
| D2 | ¿Por dónde entran sus datos primero? | **Fichero con nuestra plantilla** · Pantalla desde su enlace · Leer su calendario o feed |
| D3 | Si la organización y el importador discrepan, ¿quién gana? | **La organización, y el importador avisa** · El último que escribe · Una persona revisa cada discrepancia antes de publicar |
| D4 | ¿Con qué licencia nos ceden los datos y el GPX? | **CC BY 4.0** · Licencia propia no exclusiva · ODbL |
| D5 | ¿Qué les damos en el primer paquete? | **Sello + enlace a su inscripción + cifras agregadas + 3D** · Lo anterior y su marca en ficha e informe · Solo el sello |
| D6 | ¿Mínimo de casos para enseñar una cifra? | **10** · 5 · 20 |
| D7 | ¿Con quién empezamos? | **Un organizador del piloto** · Una federación autonómica · RFEA o FETRI |
| D8 | ¿Dónde vive el 3D? | **Página pública + iframe + dentro del informe** · Solo dentro del informe · También como script para su web |
| D9 | ¿El entorno OSM en el iframe? | **Apagado por defecto, lo enciende la organización** · Siempre encendido · Nunca en el iframe |
| D10 | ¿De dónde sale el desnivel publicado? | **Del GPX, con el método de Mis rutas, y lo aprueba la organización** · Del relieve (DEM) · No publicarlo hasta comparar los dos en el piloto |
| D11 | ¿Teselas para el 3D público? | **OpenFreeMap + Mapterhorn públicos, con el plan B preparado** · Nuestras desde el día 1 (PMTiles) · Solo 2D en el iframe |
| D12 | ¿Qué botón lleva el 3D? | **«Prepara tu carrera» al formulario público** · Ninguno, solo nuestra marca · Uno a Nexo |
| D13 | ¿El PDF va por correo? | **Enlace con «Guardar en PDF»** · Adjunto con Chromium en el servidor · Adjunto con una plantilla en JS |
| D14 | ¿Proveedor de correo? | **Brevo para todo** · Scaleway TEM (servicio) + Brevo (comercial) · Resend |
| D15 | ¿Chat sin cuenta? | **Sí, tras la doble confirmación, 10 al día por petición y tope de gasto diario** · Sí, igual que Nexo (20 al día) · No, solo en Nexo |
| D16 | ¿Quién escribe al público de una organización? | **Nosotros, y la organización no recibe correos** · La organización, con su propia casilla · Nosotros con su marca, como encargados |
| D17 | Plan de Vercel y Supabase ante un uso comercial | **Comprobar el plan actual y pasar a Pro de Vercel antes de abrir a organizaciones** · Seguir en gratis hasta el primer acuerdo · Preguntar antes a Vercel por escrito |

## Fuentes (leídas el 28-nov-2026)

- RFEA: [calendario](https://atletismorfea.es/calendario), [Excel](https://atletismorfea.es/ajax/calendario/excel), [PDF](https://atletismorfea.es/ajax/calendario/pdf), [proyecto 2027](https://atletismorfea.es/sites/default/files/2026-01/009-2026%20Proyecto%20calendario%202027.pdf), [inscripción 2027](https://atletismorfea.es/sites/default/files/2026-06/104-2026%20Inscripciones%20en%20calendario%20RFEA%202027_0.pdf), [inscripción 2026](https://atletismorfea.es/sites/default/files/2025-07/136-2025%20Inscripcion%20de%20Competiciones%20en%20Calendario%20RFEA%202026.pdf)
- FETRI: [calendario](https://triatlon.org/competiciones/calendario/) → [live.triatlon.org/calendarbd](https://live.triatlon.org/calendarbd/), [condiciones de organización](https://triatlon.org/wp-content/uploads/2024/03/Circular.5.24-Competiciones-Condiciones-de-Organizacioncompeticiones-federadas-oficiales-de-ambito-estatal-2025-y-2026-.pdf), [bases 2026](https://www.triatlocv.org/wp-content/uploads/2026/04/Circular.1.26-Competiciones-Bases-Reguladoras-competiciones-federadas-oficiales-de-ambito-estatal-2026.pdf)
- Mapas: [OpenFreeMap](https://openfreemap.org/), [sus condiciones](https://openfreemap.org/tos/), [Mapterhorn, acceso](https://mapterhorn.com/data-access/), [Mapterhorn, fuentes](https://download.mapterhorn.com/attribution.json)
- Planes: [Supabase, pausa y proyectos gratis](https://supabase.com/docs/guides/platform/free-project-pausing), [Supabase, tamaño](https://supabase.com/changelog/33121-relaxing-database-size-limit-on-free-plan-0-5-gb-database-size-per-project), [Vercel, uso justo](https://vercel.com/docs/limits/fair-use-guidelines), [Vercel, condiciones](https://vercel.com/terms), [Vercel, funciones](https://vercel.com/docs/functions/limitations)
- Correo: [Brevo](https://help.brevo.com/hc/en-us/articles/208580669), [Mailjet](https://www.mailjet.com/pricing/), [Resend](https://resend.com/pricing), [Resend regiones](https://resend.com/changelog/multi-region-for-everyone), [Scaleway TEM](https://www.scaleway.com/en/transactional-email-tem/)

## Lo que decidió el dueño (28-nov-2026)

| # | Decisión |
|---|---|
| D1 | **Prueba de concepto, separada** del modelo de entrenadores y atletas. Nada grande todavía. |
| D2 | **Los datos los sacamos nosotros** (como hoy, de las fuentes oficiales); a la organización solo le pedimos **permiso**. No hay plantilla ni pantalla de entrada. |
| D5 | Sello «verificada por la organización», enlace a su inscripción, cifras de uso agregadas, el 3D **y su marca**. |
| D7 | Empezar por **un organizador del piloto**. |
| D8 | 3D en **página pública + iframe + dentro del informe**. |
| D10 | Desnivel: **comparar GPX y relieve (DEM)** en el piloto antes de decidir. |
| D13 | PDF: **enlace personal en el correo** (sin adjunto). |
| D15 | Chat sin cuenta: **sí, 10 preguntas al día** tras la doble confirmación, con **tope de gasto** global. |
| D6, D9, D11, D12 | Por defecto la recomendada: k = 10; entorno OSM apagado en el iframe; OpenFreeMap + Mapterhorn con plan B; botón «Prepara tu carrera». |
| D3, D4 | Con D2 ya no hay discrepancia de entrada; la licencia/permiso se redacta con el abogado. |
| D14, D16, D17 | Pendientes del informe de seguridad (`SEGURIDAD-FORMULARIO.md`): correo, quién escribe al público y plan de Vercel (Hobby es no comercial). |
