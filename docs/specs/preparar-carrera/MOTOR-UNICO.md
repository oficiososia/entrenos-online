# Preparar carrera: el motor único y el ciclo con visto bueno del entrenador

> **Propuesta, 28-nov-2026. Sin código.** Continúa [`DISENO.md`](DISENO.md),
> [`DISENO-chatbot-y-entorno.md`](DISENO-chatbot-y-entorno.md), [`GUIA-CARRERA.md`](GUIA-CARRERA.md),
> [`NUTRICION-ESTADO.md`](NUTRICION-ESTADO.md) y [`SEGURIDAD-FORMULARIO.md`](SEGURIDAD-FORMULARIO.md).
> Organizadores y federaciones siguen en [`FEDERACIONES.md`](FEDERACIONES.md), fuera de este modelo.
> Decisiones del dueño: §8.

**En una frase:** un solo motor en `entrenos-online` (`lib/preparacion-carrera/motor/`) convierte
carrera + destinatario + respuestas + parámetros + clima en **una estructura** (la forma que ya tiene
la fila del informe: `entradas` + `cifras` + `secciones`, ampliada). Cada salida (informe, guía, D-7,
chat y correo) es un **pintado** de esa estructura. Los borradores viven en una tabla de
**versiones**, que la persona no ve. `informes_carrera` guarda solo **lo aprobado**. Así, todo lo
que ya lee el informe (Nexo, enlace personal, chat, cron) sigue leyendo lo mismo, y ahora solo ve
lo que el entrenador aprobó.

## 0. Lo medido antes de diseñar (28-nov, solo SELECT)

| Hecho | Dato | Consecuencia |
|---|---|---|
| Filas en `informes_carrera` y `peticiones_informe` | **0 y 0** | Se puede cambiar la forma sin migrar datos; un `drop constraint` no rompe nada |
| `carreras_catalogo` | 140 fichas; 0 carreras del entrenador enlazadas (`catalogo_id`) | Nadie ha pedido todavía; el primer corte puede cambiar el flujo sin avisar a nadie |
| Migraciones aplicadas | 24, 25, 26 (entorno y `logistica`), 27 (chat), 28 (seguridad: `pendientes`); **29 (chat por ficha) sin aplicar** | Las RPC nuevas pueden apoyarse en todo lo anterior |
| `informes_carrera.estado` | CHECK `pendiente · listo · error` | **No se toca** (cambiarlo exige `drop constraint`). Su significado pasa a ser «¿hay algo aprobado?» (§3.1) |
| `informes_carrera_un_dueno` | CHECK `num_nonnulls(athlete_id, peticion_id) = 1` | La guía genérica y el externo sin correo no caben. Cambiarlo es **a mano**, en la fase 3 |
| `private.preparar_envios.tipo` | CHECK de 5 tipos | No hace falta tocarlo: la entrega por correo usa `informe` y `actualizacion_d7` |
| Entrenadores | 1 (`profiles.role = 'coach'`) | Sin bloqueo entre revisores; con varios, el cerrojo de §3.4 basta |

## 1. Diagnóstico: qué está duplicado o separado, y qué se reutiliza

### 1.1 Duplicado o separado hoy

| # | Concepto | Informe | Guía PDF | D-7 | Chat | Qué propongo |
|---|---|---|---|---|---|---|
| 1 | **Dónde se genera** | Nexo, en 2 sitios: `del-atleta.prepararMiInforme` (al pedir) y `pagina-publica.generarInformeDeLaPeticion` (al confirmar) | script local `scripts/guia-carrera/generar.ts` | entrenos-online, `regenerar-d7.ts` | — | **Un sitio**: el motor de entrenos-online. Nexo deja de generar |
| 2 | **Publicar** | `informe_carrera_guardar` escribe y queda visible al momento | el PDF sale del script sin control | sube la versión y avisa **sin revisión** | contesta sobre lo publicado | Nada visible sin aprobar (§3) |
| 3 | **Textos por reglas** | `textosPorReglas` (informe.ts) | `textosPorPlantilla` por rasgos (guia-textos.ts) | el del informe | — | **Un catálogo de piezas** por sección y alcance, con la elección por rasgos de la guía |
| 4 | **Marcadores `{{…}}`** | `marcadoresDelPlan` | los 22 de la guía (GUIA-CARRERA §5.2) | el del informe | números de las herramientas | **Un conjunto**: `marcadoresDe(estructura)` |
| 5 | **Petición a la IA** | `SISTEMA_DE_LA_PROSA` + `ESQUEMA_DE_LA_PROSA` + `Redactor` (prosa.ts) | `SISTEMA_DE_LA_GUIA` + `ESQUEMA_DE_TEXTOS` + `RedactorDeLaGuia` | prosa.ts | `chat-ia.ts` (bucle con herramientas: otra tarea, se queda) | **Una petición**: un sistema y un esquema que salen de las secciones del alcance, y un `Redactor` |
| 6 | **Redactor (cliente de la IA)** | `redactorDeNexo` (Nexo) | el que arma el script | `redactorDelCron` (espejo adaptado) | `clienteDelChat` | **Uno** en entrenos-online (`race_report_prose`, Claude). Nexo retira el suyo; el chat conserva su cliente |
| 7 | **Texto escrito a mano** | no existe | `--textos=<json>` por fichero | — | — | **Enmiendas** del entrenador (§3.3), en una tabla. El JSON pasa a ser una forma de importar enmiendas |
| 8 | **Validador de textos** | `validarTextoDeIa` ✓ | el mismo ✓ | ✓ | `chat-validador.ts` (cada número ∈ herramientas) + `buscarFrasesProhibidas` | Se reutiliza. Nuevo `validarTextoEditado`: frases prohibidas y **cada número ∈ la estructura**, con `numerosDe` subido a un sitio común (hoy solo en Nexo) |
| 9 | **Cuándo se usa la previsión** | típico hasta D-7 (`DIAS_ANTES_DE_REGENERAR = 7`, `R10.dias_ajuste_ritmo = 7`). Un informe pedido a D-5 sale con el típico y espera al cron | previsión si faltan ≤ 16 días (`DIAS_DE_PREVISION`) | D-7 | — | **Un umbral** en `reglas.ts` (D8). Al generar dentro del umbral, previsión al momento |
| 10 | **Lectura de la carrera** | base (`catalogo-queries`) | base **o** JSON local + Nominatim en vivo (`fuentes-externas.ts`) | base | base **en vivo** (`cargarDatosDelChat`) | El motor lee de la base y congela la foto en la versión. El chat lee **la foto del informe aprobado**, no la ficha viva (hoy puede contradecir al informe) |
| 11 | **Entorno OSM** | leído al generar, guardado en `entradas.entorno` | base o Overpass en vivo | se vuelve a leer | base en vivo | Como el informe: al generar, guardado en la versión. El chat lee el guardado |
| 12 | **Qué cambió** | — | — | `cambiosEntre` compara con la misma entrada **recalculada** con el típico | — | Comparar con la **versión entregada** guardada y arrastrar las enmiendas (§3.2) |
| 13 | **Pintado del informe** | `informe-impreso*.tsx` (Nexo) **y** la vista densa propia de `/carreras/informes/[id]` | `guia-carrera.tsx` (entrenos-online) | el de Nexo | herramientas que formatean | **Un pintor** del informe, espejo en las dos apps (precedente: `components/mapa/mapa-base.tsx`). La vista del entrenador lo usa tal cual y le añade la columna de trazas |
| 14 | **Lista de secciones** | `CLAVES_DE_SECCION`, `CLAVES_DE_SECCION_CON_PROSA`, `TITULOS_DE_SECCION` | `CAMPOS_SIMPLES`, `TOPE_DE_CARACTERES`, páginas de GUIA-CARRERA §3 | — | `CAMPOS_DE_LA_PRUEBA` | **Una tabla** `SECCIONES` (§2.4) |
| 15 | **Parámetros del entrenador** | `ParametrosDelEntrenador` y `parametrosCon` existen, sin dónde guardarse | — | — | — | En la versión (`entradas.parametros`) y, como valores por defecto, por entrenador (fase 5) |
| 16 | **Gasto de la IA** | en la fila (`coste_usd`); Nexo, en `ai_usage` del atleta | consola | en la fila | `ai_usage` del atleta | Lo que lanza el entrenador va a `ai_usage` **del entrenador** (`recordAiUsage`); lo del cron, a la versión |

### 1.2 Se reutiliza tal cual (es el núcleo del motor)

| Pieza | Qué aporta | Cambio |
|---|---|---|
| `reglas.ts` (R1–R12, H1–H2, AV; `PARAMETROS_POR_DEFECTO`, `parametrosCon`, `Traza`) | Cada número, con su regla y su grado | Solo añade `rango_editable` a los parámetros que el entrenador puede tocar (§3.3) |
| `plan.ts`, `estrategia-avituallamientos.ts`, `informe.ts` (`cifrasDelInforme`) | Las cifras y el calendario D-28…D-0 | Ninguno: el motor los llama |
| `dia-d.ts`, `luz.ts`, `material.ts`, `logistica.ts`, `entorno-del-informe.ts`, `horario-osm.ts` | Los bloques del 28-nov | Ninguno |
| `frases-prohibidas.ts` | El validador (H-03) | Ninguno; `validarTextoEditado` lo usa |
| `modelo.ts` (`InformeDeCarrera`, `CifrasDelInforme`, `SeccionDelInforme`, `entradasParaLaIA`, `CLAVES_PROHIBIDAS_PARA_LA_IA`) | La forma de la fila y lo que ve la IA | Amplía `SeccionDelInforme` (§2.3) |
| `correo.ts` (espejo) | Textos de TEXTOS §2–3, `List-Unsubscribe`, `cuerpoParaResend` | Ninguno |
| `prevision-de-la-sede.ts`, `catalogo-queries.ts` | Previsión y lecturas | Ninguno |
| `guia-carrera.ts` + `guia-carrera.tsx` | El modelo y las hojas de la guía | `guiaDeLaCarrera` deja de calcular: recibe la estructura aprobada |
| `chat-herramientas.ts`, `chat-validador.ts`, `chat-ia.ts` (Nexo) | El chat | Solo cambia de dónde salen los `DatosDelChat` |
| RPC del enlace personal y del formulario (24, 25, 28) | Ver, quitar la D-7, borrar, baja | El enlace enseña la versión aprobada (ya es lo que hay en la fila) |
| `buildInformeCarreraPushPayload` (entrenos-online) | El push al atleta | Un texto más: «listo» además de «actualizado» |

## 2. El motor

### 2.1 Entradas

| Entrada | Forma | De dónde | Va a la IA |
|---|---|---|---|
| **Carrera** | `EntradaDelCatalogo` → foto `FotoDeLaCarrera` (con `logistica`) | `carreras_catalogo` (una lectura, `catalogo-queries`) | `fotoParaLaIA` (sin logística ni textos oficiales) |
| **Destinatario** | `{ tipo: 'atleta', athlete_id } · { tipo: 'peticion', peticion_id } · { tipo: 'externo', etiqueta } · { tipo: 'generico' }` | expediente (`informes_carrera`) | **nunca** |
| **Alcance** | `personal` (atleta, petición, externo) · `generico` (guía) | se deduce del destinatario | sí (decide qué secciones hay) |
| **Respuestas** | `RespuestasDelFormulario` (tramos; sin salud) | la solicitud, o el entrenador al lanzar | sí (en tramos) |
| **Adulto** | `boolean \| null` | `birthdate` del atleta, `tramo_edad` o lo que declare el entrenador | no (solo condiciona R11) |
| **Parámetros** | `ParametrosDelEntrenador` (solo lo que cambia) | por defecto del entrenador (fase 5) + los de ese informe | no (van ya aplicados en las cifras) |
| **Clima** | `ClimaDelInforme` | `climaParaGenerar(fecha, hoy)`: previsión dentro del umbral (D8), si no, el típico | sí |
| **Entorno** | `LugarDelEntorno[] \| null` | `carreras_entorno` | no |
| **Hoy** | `AAAA-MM-DD` | reloj de quien llama | no |

Las opciones de **marca** de la guía (entrenador, WhatsApp, correo, fotos, GPX, mapa) **no son
entradas del motor**: son del pintado (§2.5). Así, dos guías de la misma carrera con marcas
distintas tienen la misma estructura.

### 2.2 Las capas, de abajo arriba (todas puras)

| Capa | Hace | Fichero |
|---|---|---|
| 1. Cifras | `cifrasDelInforme` con las respuestas (vacías en el genérico) y los parámetros. En el genérico se queda solo con lo que es igual para todos (sin `hidratos_g_h`, bandas, ritmo, carga ni cafeína) | `informe.ts` (sin cambios) + `motor/preparar.ts` |
| 2. Secciones del alcance | Qué secciones hay y en qué orden (`SECCIONES`, §2.4) | `motor/secciones.ts` |
| 3. Texto por reglas | Una pieza por sección, elegida por rasgos y huella estable de la clave (la técnica de la guía, también para el informe) | `motor/redaccion.ts` (absorbe `textosPorReglas` y `textosPorPlantilla`) |
| 4. IA opcional | **Una** llamada por versión, con el esquema de las secciones con prosa del alcance; lo que no pasa `validarTextoDeIa` se queda en reglas (`origen`) | `motor/redaccion.ts` (absorbe `prosa.ts` y la parte de IA de `guia-textos.ts`) |
| 5. Enmiendas | Las del entrenador, encima de todo (§3.3) | `motor/enmiendas.ts` |
| 6. Validación final | Cada texto y cada enmienda contra el validador; conflictos | `motor/enmiendas.ts` |

### 2.3 La estructura intermedia: la forma de la fila, ampliada

No hace falta un concepto nuevo. La estructura es lo que ya guarda `informes_carrera`:

| Parte | Hoy | Se añade | Para |
|---|---|---|---|
| `entradas` (`EntradasDelInforme`) | `respuestas`, `carrera` (foto), `clima`, `entorno`, `atleta.adulto` | `alcance`, `parametros` (los aplicados), `motor_version` | Rehacer la versión igual, D-7, auditoría |
| `entradas_ia` | lo único que ve la IA | — | Igual |
| `cifras` (`CifrasDelInforme`) | duración, hidratos, bandas, clima, avisos, `dia_d`, `luz`, `material`, `plan` (con trazas) | `rasgos` y `avituallamientos` (la tabla por km de la guía) | La guía y el chat leen de aquí |
| `secciones` (`SeccionDelInforme[]`) | `clave`, `titulo`, `texto`, `fuentes`, `origen: ia\|reglas` | `origen: … \| entrenador`; `visible` (por defecto `true`); `marcadores` (los que usó el texto) | Ocultar, trazas y conflictos |
| `marcadores` | — | **no se guardan**: `marcadoresDe(estructura)` los saca siempre de las cifras | Un solo sitio: no pueden desincronizarse |

Todo lo nuevo es **opcional**. Una fila sin esos campos se pinta como hoy, y el pintor de Nexo no se
rompe.

### 2.4 La tabla `SECCIONES` (un sitio; sustituye a las 5 listas de §1.1 #14)

| clave | título personal / genérico | personal | genérico | prosa | ocultable | sale de |
|---|---|---|---|---|---|---|
| `portada` | — / Portada | — | ✓ | titular, subtitular | no | catálogo |
| `resumen` | Resumen / — | ✓ | — | ✓ | no | cifras |
| `prueba` | La carrera | ✓ | ✓ | ✓ | no | recorrido, cortes, sello |
| `recorrido` | El recorrido | con GPX | ✓ | ✓ | sí | `logistica`, GPX |
| `logistica` | Logística | ✓ | ✓ | nota de transporte | sí | `logistica` |
| `dia_d` | El día D | ✓ (cafeína si es adulto) | ✓ (sin cafeína) | una frase | sí | `dia-d.ts` |
| `avituallamientos` | Avituallamientos | ✓ (+ gramos por hueco) | ✓ (qué hay y dónde) | ✓ | no | `estrategia-avituallamientos.ts` |
| `nutricion` | Hidratos, bebida y sodio / Comer y beber | ✓ (R1, H1, H2, R11 + pautas) | ✓ (pautas sin cifras, NUTRICION-ESTADO §3) | ✓ | **no** (lleva el descargo) | `reglas.ts` + TEXTOS §4 |
| `dias_previos` | Días previos | ✓ (calendario, R3/R4 por tabla de kilos) | — | ✓ | sí | `plan.ts` |
| `gestion` | Ritmo y estrategia | ✓ | — | ✓ | sí | R7–R9 |
| `material` | Material y normativa | ✓ | ✓ | — | material sí, **normativa no** | `material.ts` |
| `tiempo` | El tiempo y la luz | ✓ | ✓ | ✓ | no | clima, `luz.ts` |
| `entorno` | Alrededores | ✓ | ✓ | una frase | sí | `carreras_entorno` |
| `frase` | — / Frase | — | ✓ | banco propio | sí | `guia-textos.ts` |
| `nota` | Nota de tu entrenador | opcional | opcional | solo el entrenador | — | enmienda |
| `cierre` | — / Cierre | — | ✓ | fijo + botón de contacto | no | opciones de entrega |

Las claves de la guía se **funden** con las del informe cuando son el mismo concepto: `carrera` →
`prueba`, `alrededores` → `entorno`, `comer_y_beber` → `nutricion`. Las claves del informe no
cambian, así que el pintor de Nexo no se toca.

### 2.5 Los pintados

| Pintado | Recibe | Da | Dónde | Hoy |
|---|---|---|---|---|
| **Informe** (pantalla y A4) | fila aprobada (`InformeDeCarrera`) | React | `components/preparacion-carrera/informe-impreso*.tsx`, **espejo** (original en entrenos-online desde la fase 2) | Nexo |
| **Revisión** (entrenador) | versión + enmiendas | el mismo pintor + columna de regla, grado, fuente y origen | entrenos-online | vista densa aparte |
| **Guía** (PDF móvil y A4) | versión genérica aprobada + marca | HTML → PDF | `guia-carrera.tsx` + script local (D7) | el script calcula |
| **D-7** | versión nueva + entregada | `cambios` + aviso | `motor/ciclo.ts` | `cambiosEntre` |
| **Chat** | fila aprobada | `DatosDelChat` (foto, entorno, cifras y secciones visibles) | `motor/pintar-chat.ts` (espejo; Nexo lo usa en `chat-queries`) | ficha viva |
| **Correo** | fila aprobada + enlace | `Correo` **sin cifras** (H-05) | `correo.ts` | igual |

Regla del chat: sabe lo mismo que el informe aprobado. Si una sección está oculta, su herramienta
contesta «eso no lo tengo».

### 2.6 Dónde vive

| Fichero | Puro | Espejo en Nexo | Qué |
|---|---|---|---|
| `lib/preparacion-carrera/motor/preparar.ts` | sí | no | entradas → estructura (capas 1–4) |
| `motor/secciones.ts` | sí | **sí** (el pintor la lee) | `SECCIONES` |
| `motor/redaccion.ts` | sí | no | piezas, rasgos, petición y esquema de la IA |
| `motor/enmiendas.ts` | sí | no | aplicar, validar, conflictos; `validarTextoEditado` |
| `motor/numeros.ts` | sí | **sí** | `numerosDe` (sube desde `chat-validador.ts`: un sitio para el chat y las enmiendas) |
| `motor/ciclo.ts` | sí | no | estados, transiciones, `cambioMaterial`, modo de la D-7 |
| `motor/pintar-chat.ts` | sí | **sí** | estructura → `DatosDelChat` |
| `motor/servidor.ts` | no (`server-only`) | no | leer, llamar a la IA, guardar por RPC, `recordAiUsage` |
| `motor/queries.ts` | no | no | bandeja, versiones, enmiendas, entregas (sesión del entrenador) |
| `app/(app)/carreras/preparar/**/actions.ts` | no | no | **finas**: autentican y delegan en `motor/servidor.ts` |

**El origen del espejo cambia** (D9): 8 ficheros dicen hoy «NACE EN NEXO» (`generar.ts`,
`prosa.ts`, `informe.ts`, `plan.ts`, `reglas.ts`, `estrategia-avituallamientos.ts`,
`frases-prohibidas.ts` y `correo.ts`). Desde la fase 1 nacen en entrenos-online, y Nexo solo
conserva lo que necesita para **pintar y chatear**.

## 3. El ciclo de vida

### 3.1 Tres cosas con estado (y cuál dice qué)

| Cosa | Columna | Valores | Qué responde |
|---|---|---|---|
| Expediente (uno por destinatario × carrera) | `informes_carrera.estado` (**sin tocar el CHECK**) | `pendiente` = no hay nada aprobado · `listo` = la fila tiene una versión aprobada · `error` = deja de escribirse (los fallos van a la versión) | ¿La persona puede ver algo? |
| Versión (cada generación) | `informes_carrera_versiones.estado` | `generando · borrador · en_revision · aprobada · entregada · sustituida · descartada · error` | ¿En qué punto está ESTE borrador? |
| Fase de la bandeja | **derivada** (vista), no se guarda | `solicitado · generando · borrador · en_revision · aprobado · entregado · d7_por_revisar · error` | ¿Qué tiene que hacer el entrenador? |

«Editado» no es un estado: es que la versión tiene enmiendas vigentes (columna «✎ n» en la bandeja).
«Actualizado en la D-7» es una versión con `motivo = 'd7'` que recorre el mismo ciclo.

### 3.2 Transiciones

| De | A | Quién | Cómo | Qué ve la persona |
|---|---|---|---|---|
| — | **solicitado** | atleta (Nexo), petición pública confirmada o entrenador | `informe_carrera_solicitar` / `informe_publico_confirmar` (cambia: ya no genera) / `informe_carrera_lanzar` | «Esperando a tu entrenador» |
| solicitado | **generando** → **borrador** | entrenador («Generar») o el propio lanzar | `informe_version_abrir` + motor + `informe_version_guardar` | nada nuevo |
| borrador | **en_revision** | entrenador, al abrirlo o al hacer la 1.ª enmienda | `informe_version_tomar` (guarda quién y cuándo) | nada nuevo |
| en_revision | en_revision (versión n+1) | entrenador («Regenerar», o cambia una respuesta o un parámetro) | otra versión `motivo = regenerar\|respuestas\|parametros`; las enmiendas de texto **se arrastran** | nada nuevo |
| borrador / en_revision | **aprobada** | entrenador | `informe_aprobar`: copia la estructura final a la fila, `estado = listo`, la aprobada anterior pasa a `sustituida` | todavía nada (entregar es otro paso, aunque la pantalla los hace juntos) |
| aprobada | **entregada** | entrenador (o el cron, en la D-7 con visto bueno previo) | `informe_entregar` por canal (§5.4) | lo ve en Nexo, en el enlace personal o en el PDF |
| entregada | **d7_por_revisar** (versión n+1, `motivo = d7`) | cron | §3.5 | sigue viendo la entregada (con «tiempo típico del mes») |
| cualquiera sin entregar | **descartada** | entrenador | `informe_version_descartar` | nada |
| solicitado | **rechazada** (sin versión) | entrenador | D12 | «Tu entrenador no lo va a preparar» |

Reglas que no se rompen:
- La persona **solo** lee la fila de `informes_carrera`, y esa fila **solo** la escribe `informe_aprobar`.
- Una petición nueva sobre un expediente ya entregado **no retira lo entregado** (D6): entra en la
  bandeja como `solicitado` y la entregada sigue a la vista.
- Si a D-7 la versión sigue sin aprobar, el cron la rehace como borrador nuevo (la anterior pasa a
  `sustituida`) y **arrastra** sus enmiendas.

### 3.3 Qué se puede editar y cómo se valida

| Qué | Cómo se guarda (ruta de la enmienda) | Límite | Validador | Si no pasa |
|---|---|---|---|---|
| **Texto** de una sección con prosa | `texto.<clave>` | ≤ 1.200 caracteres | `validarTextoEditado`: `buscarFrasesProhibidas` con el contexto de la versión (`hayCarga`, `hayPrevision`, menos de 60 min = silencio en bebida); **cada número ∈ `numerosDe(estructura)`** o como `{{marcador}}` existente; sin enlaces fuera de `fuentes`; sin correo ni teléfono | No se guarda; la frase queda marcada con su clave de rechazo |
| **Nota del entrenador** | `nota.cabecera` | ≤ 600 | el mismo | ídem |
| **Ocultar o mostrar** una sección | `ocultar.<clave>` | solo las «ocultable = sí» de `SECCIONES` | la tabla | el interruptor no está |
| **Respuesta** de la persona (p. ej. corregir el tiempo objetivo) | `respuesta.<clave>` | `validarRespuestas` (la misma regla que la base) | `modelo.ts` + `private.informes_respuestas_validas` | no se guarda |
| **Parámetro** de una regla (p. ej. el % de FTP de R7, el techo de R1) | `parametro.<regla>.<clave>` | `rango_editable` del parámetro (campo nuevo en `PARAMETROS_POR_DEFECTO`; sin rango = no editable) | `parametrosCon` + rango | no se guarda |
| **Una cifra suelta** | **no se edita** (D2) | — | Se cambia su respuesta o su parámetro y el motor recalcula: todo número sigue saliendo de una regla, con su traza | — |
| **Datos de la carrera** | **no se editan aquí**: se corrigen en la ficha del catálogo (común) y se regenera | — | — | — |

Cambiar una respuesta o un parámetro **genera otra versión**; cambiar un texto o una visibilidad, no.

**Arrastre y conflicto.** Al regenerar, cada enmienda vigente se vuelve a aplicar. Queda **en
conflicto** si:
- (a) cambió el valor de algún marcador que usa su texto;
- (b) su texto ya no pasa el validador con la estructura nueva;
- (c) la sección desapareció del alcance.

Una enmienda en conflicto **bloquea la aprobación** hasta que el entrenador la confirme o la retire.

**Validación final al aprobar.** Se valida la estructura entera (las secciones con origen IA, reglas
y entrenador), no hay enmiendas en conflicto y `entradas_ia` pasa el CHECK. El servidor calcula la
estructura final y su huella sha256; la RPC guarda las dos.

### 3.4 Trazabilidad: quién cambió qué

| Hecho | Dónde queda | Quién | Cuánto dura |
|---|---|---|---|
| Solicitud | `informes_carrera.solicitado_at`, `solicitado_por`, `origen` | atleta, petición o entrenador | con el expediente |
| Generación | fila de versión: `motivo`, `creada_por` (null = cron), `modelo`, `coste_usd`, `reglas_version`, `motor_version`, `entradas`, `entradas_ia` | entrenador o cron | ídem |
| Revisión tomada | `versiones.tomada_por`, `tomada_at` (cerrojo: otro entrenador ve «en revisión por…») | entrenador | ídem |
| Enmienda | fila de `informes_carrera_enmiendas`: `ruta`, `antes`, `despues`, `motivo`, `autor`, `creada_at` (**solo se añade**) | entrenador | ídem |
| Retirar una enmienda | `retirada_por`, `retirada_at` (la fila se queda) | entrenador | ídem |
| Aprobación | versión: `aprobada_por`, `aprobada_at`, `aprobacion` (`manual` \| `previa`), `final_hash`; fila: `aprobado_por`, `aprobado_at` | entrenador (o su visto bueno previo, §3.5) | ídem |
| Entrega | fila de `informes_carrera_entregas` (versión, canal, resultado del aviso) y, si es correo, **también** `private.preparar_envios` (la prueba legal, sin contenido) desde la misma RPC | entrenador o cron | entregas: con el expediente; envíos: 3 años |
| D-7 | versión `motivo = d7` + `cambios` frente a la **entregada** | cron | con el expediente |
| Descartar o rechazar | `descartada_por`, `descartada_at` / `rechazado_at` | entrenador | ídem |
| Que la persona lo abrió | **no se registra** (minimización) | — | — |

Todo se borra **con el expediente** (cascada; la purga RGPD de 30 días tras la carrera no cambia),
salvo `preparar_envios`. Un disparador impide cambiar el contenido de una versión cuando ha dejado
de estar en `generando`. Solo pueden cambiar su estado y los campos de aprobación o descarte.

### 3.5 La D-7: mi propuesta

**Visto bueno por adelantado, decidido al aprobar.** Cumple «nada sin su visto bueno» sin obligarle
a entrar a D-7. Al aprobar, el entrenador elige uno de estos tres modos (columna `d7_modo` del
expediente):

| Modo | Si no cambia nada material | Si cambia algo material o hay un conflicto | Por defecto |
|---|---|---|---|
| `sola_si_no_cambia` | Se aprueba (`aprobacion = previa`, `aprobada_por` = quien eligió el modo) y se entrega; en la bandeja, «salió sola» | Se queda en **d7_por_revisar** y no se manda nada | **sí** (D1) |
| `revisar` | d7_por_revisar | d7_por_revisar | — |
| `sin_d7` | no se rehace | no se rehace | guía genérica |

`cambioMaterial(cambios)` vive en `motor/ciclo.ts`, en un solo sitio. Es material si cambian:
- `hidratos_g_h`, `hidratacion`, `sodio`, `ritmo_s` o `neopreno`;
- aparece algún `avisos_nuevos` (p. ej. `calor_alto`);
- `carrera_cambio` (fecha, hora, avituallamientos, cortes o logística);
- alguna enmienda queda en conflicto o algún texto no pasa el validador.

Lo demás (que el tiempo pase de típico a previsión con las mismas bandas, o una prosa nueva) no lo es.

Una **d7_por_revisar** que nadie aprueba **no sale nunca sola**: la persona conserva la versión
entregada, marcada como «tiempo típico del mes». La bandeja la sube arriba con su `D-` en rojo.
Sin previsión (sin coordenadas o sin respuesta de la API) **no hay versión nueva**: el expediente
apunta `sin_coordenadas` o `sin_prevision`, como hoy.

## 4. El modelo de datos

### 4.1 `informes_carrera` (el expediente; su fila = lo aprobado)

| Columna | Tipo | Cambia | Para |
|---|---|---|---|
| `estado` | sin tocar | **significado**: `pendiente` = nada aprobado; `listo` = hay aprobado | Nexo, enlace y chat siguen igual |
| `version` | sin tocar | es el **número de la versión aprobada** que hay en la fila | «versión N» en todas las pantallas |
| `entradas`, `entradas_ia`, `cifras`, `secciones`, `cambios`, `clima_origen`, `modelo`, `coste_usd`, `reglas_version` | sin tocar | **solo las escribe** `informe_aprobar` | lo entregado |
| `regenerar_at` | sin tocar | la pone `informe_aprobar` según `d7_modo` | cron |
| `coach_id` | `uuid references profiles on delete cascade` | **nueva** | dueño del expediente: bandeja y RLS de petición, externo y guía |
| `tipo` | `text not null default 'personal' check (in ('personal','guia'))` | **nueva** | alcance |
| `origen` | `text check (in ('nexo','publica','entrenador'))` | **nueva** | quién lo pidió |
| `solicitud` | `jsonb check (object, ≤ 2 KB)` | **nueva** | las respuestas de la última petición (pueden ser distintas de las entregadas) |
| `solicitado_at`, `solicitado_por` | `timestamptz`, `uuid` | **nuevas** | traza |
| `rechazado_at` | `timestamptz` | **nueva** | D12 |
| `etiqueta` | `text check (char_length ≤ 60)` | **nueva** (fase 3) | externo sin correo: cómo lo llama el entrenador |
| `version_borrador` | `integer` | **nueva** | la versión abierta (null = ninguna) y el cerrojo optimista |
| `aprobado_por`, `aprobado_at`, `entregado_at` | `uuid`, `timestamptz`, `timestamptz` | **nuevas** | traza rápida de lo vigente |
| `d7_modo` | `text not null default 'revisar' check (in ('revisar','sola_si_no_cambia','sin_d7'))` | **nueva** | §3.5 |
| `d7_autorizado_por` | `uuid` | **nueva** | quién dio el visto bueno previo |
| CHECK `informes_carrera_un_dueno` | `num_nonnulls(athlete_id, peticion_id) = 1` | **se sustituye** (fase 3, a mano) por `informes_carrera_destino`: `(tipo = 'guia' and num_nonnulls(athlete_id, peticion_id) = 0 and etiqueta is null) or (tipo = 'personal' and num_nonnulls(athlete_id, peticion_id, etiqueta) = 1)` | guía y externo |
| Índice único genérico | — | **nuevo** `(coach_id, catalogo_id) where tipo = 'guia'` | una guía por entrenador y carrera |
| Índice único externo | — | **nuevo** `(coach_id, catalogo_id, etiqueta) where etiqueta is not null` | — |

### 4.2 `informes_carrera_versiones` (nueva; los borradores e historial)

| Columna | Tipo / CHECK |
|---|---|
| `id` | `uuid pk` |
| `informe_id` | `uuid not null references informes_carrera on delete cascade` |
| `n` | `integer not null`, único con `informe_id`, `1..1000` |
| `basada_en` | `integer` (la `n` de la que sale) |
| `motivo` | `check (in ('solicitud','regenerar','respuestas','parametros','d7'))` |
| `estado` | `check (in ('generando','borrador','en_revision','aprobada','entregada','sustituida','descartada','error'))` |
| `entradas`, `entradas_ia`, `cifras`, `secciones`, `cambios` | los **mismos CHECK** que `informes_carrera` (`entradas_ia` con la misma lista de claves prohibidas) |
| `validacion` | `jsonb` (rechazos por sección, sin texto: G-01) |
| `reglas_version`, `motor_version`, `clima_origen`, `modelo`, `coste_usd`, `error_mensaje` | como en el expediente |
| `creada_por`, `creada_at` | `uuid null` (null = cron), `timestamptz` |
| `tomada_por`, `tomada_at` | cerrojo de revisión |
| `aprobada_por`, `aprobada_at`, `aprobacion` | `aprobacion check (in ('manual','previa'))` |
| `final_hash` | `text check (~ '^[0-9a-f]{64}$')` |
| `descartada_por`, `descartada_at` | — |
| Disparador | contenido inmutable fuera de `generando` |

### 4.3 `informes_carrera_enmiendas` (nueva; solo se añade)

| Columna | Tipo / CHECK |
|---|---|
| `id`, `informe_id` (cascada), `version_n` | sobre qué versión se hizo |
| `ruta` | `check (ruta ~ '^(texto|nota|ocultar|respuesta|parametro)\.[a-z0-9_.]{1,60}$')` |
| `antes`, `despues` | `jsonb` (≤ 4 KB cada uno) |
| `motivo` | `text ≤ 200`, opcional |
| `autor`, `creada_at` | `uuid not null`, `timestamptz` |
| `retirada_por`, `retirada_at` | — |
| `conflicto_en` | `integer` (la versión en la que entró en conflicto; null = ninguno) |

### 4.4 `informes_carrera_entregas` (nueva)

| Columna | Tipo / CHECK |
|---|---|
| `id`, `informe_id` (cascada), `version_n` | — |
| `canal` | `check (in ('nexo','correo','pdf'))` |
| `por` | `uuid null` (null = cron con visto bueno previo) |
| `resultado` | `check (in ('ok','sin_suscripcion','sin_proveedor','fallo'))` |
| `at` | `timestamptz` |

No guarda destinatarios: el correo ya tiene su prueba en `private.preparar_envios`, así que no hay
dos sitios para lo mismo.

### 4.5 `peticiones_informe` (fase 4)

| Cambio | Tipo | Para |
|---|---|---|
| `origen` | `text not null default 'publica' check (in ('publica','entrenador'))` | el entrenador da de alta a alguien externo con correo |
| `creada_por` | `uuid` | traza |
| `informe_publico_confirmar` | `create or replace`: crea el expediente **solicitado**, sin generar, y deja de emitir el correo de entrega | nada sin aprobar |
| Lo que ve el entrenador | sus respuestas en tramos, a través del expediente (`solicitud`), **no** de esta tabla (sus permisos por columna no cambian) | D5 + actualizar REGISTRO y EIPD |

### 4.6 RPC

| RPC | Sesión | Nueva / cambia | Hace |
|---|---|---|---|
| `informe_carrera_solicitar(p_athlete_id, p_catalogo_id, p_carrera_id, p_respuestas)` | atleta | nueva | Crea o actualiza el expediente: `solicitud`, `solicitado_*`, `origen = nexo`, `coach_id` = su entrenador. **No toca** la fila aprobada. Tope `atleta_dia` |
| `informe_carrera_pedir` | — | `create or replace` → lanza «retirada» | Se borra en la limpieza (a mano) |
| `informe_carrera_lanzar(p_destino jsonb, p_catalogo_id, p_respuestas, p_adulto)` | entrenador | nueva | atleta suyo, externo (fase 3) o guía (fase 3) |
| `informe_version_abrir(p_informe_id, p_motivo)` | entrenador | nueva | versión `generando` n+1; `version_borrador = n` |
| `informe_version_guardar(p_secreto, p_informe_id, p_n, p_contenido)` | entrenador **o** secreto (cron) | nueva (sustituye a `informe_carrera_guardar`) | escribe en la **versión**, nunca en la fila |
| `informe_carrera_guardar` | — | `create or replace` → lanza «retirada» | Se borra en la limpieza |
| `informe_version_tomar(p_informe_id, p_n)` | entrenador | nueva | `en_revision` + cerrojo |
| `informe_enmendar(p_informe_id, p_n, p_ruta, p_despues, p_motivo)` · `informe_enmienda_retirar(p_id)` | entrenador | nuevas | §3.3 (la validación la hace el servidor antes; la RPC comprueba la forma) |
| `informe_aprobar(p_informe_id, p_n, p_final jsonb, p_hash, p_d7_modo)` | entrenador | nueva | copia `p_final` a la fila; `estado = listo`, `version = n`, `regenerar_at` según el modo; la anterior pasa a `sustituida` |
| `informe_aprobar_previa(p_secreto, p_informe_id, p_n, p_final, p_hash)` | secreto | nueva | solo si `d7_modo = sola_si_no_cambia`; `aprobacion = previa` |
| `informe_entregar(p_secreto?, p_informe_id, p_n, p_canal, p_resultado)` | entrenador o secreto | nueva | fila de entrega (+ `preparar_envios` si es correo) |
| `informe_version_descartar` · `informe_carrera_rechazar` | entrenador | nuevas | — |
| `informes_carrera_para_regenerar` | secreto | `create or replace` | expedientes `listo` con `d7_modo <> sin_d7`, desde la **entregada** |
| `peticion_informe_ver` | secreto | sin cambio | ya enseña la fila (= lo aprobado); con `estado = pendiente`, «tu entrenador lo está preparando» |

Las RPC del entrenador son `SECURITY DEFINER`, con `search_path = ''`, y empiezan por
`private.informe_es_del_entrenador(p_informe_id)`. Esa función da verdadero si
`coach_id = auth.uid()` o si `athlete_id ∈ fn_mis_atletas_gestionados_ids()`, y siempre exige
`fn_is_coach_or_admin()`. El autor sale de `auth.uid()` y nunca de un parámetro.

### 4.7 RLS

| Tabla | atleta | entrenador | `anon` | escribe |
|---|---|---|---|---|
| `informes_carrera` | las suyas (política actual; la fila solo tiene lo aprobado) | política actual (sus atletas) + **nueva** `coach_id = auth.uid()` (peticiones, externos y guías) | nada | solo RPC |
| `informes_carrera_versiones` | **nada** | `private.informe_es_del_entrenador(informe_id)` | nada | solo RPC |
| `informes_carrera_enmiendas` | nada | ídem | nada | solo RPC |
| `informes_carrera_entregas` | nada | ídem | nada | solo RPC |

`revoke all … from public, anon, authenticated` y `grant select … to authenticated` (con la
política). Pruebas en PGlite, como `migracion-preparar-carrera.test.ts`:
- el atleta no ve ninguna versión;
- un entrenador no ve las de otro;
- `informe_version_guardar` no toca la fila;
- aprobar con un `n` viejo no escribe;
- una enmienda con `ruta` mala da error;
- la cascada lo borra todo;
- `informe_aprobar_previa` falla con `d7_modo = revisar`.

### 4.8 Migraciones

| Fichero (siguiente número libre) | Contenido | Cómo se aplica |
|---|---|---|
| `…_motor_unico.sql` (fase 1) | Columnas nuevas de §4.1 (sin la guía ni el externo); tablas §4.2–4.4 con RLS; `private.informe_es_del_entrenador`; RPC nuevas; `create or replace` de `informes_carrera_para_regenerar`, y de `informe_carrera_pedir` y `informe_carrera_guardar` para que lancen «retirada» | **Solo crea: MCP** |
| `…_motor_unico_publica.sql` (fase 4) | `peticiones_informe.origen` y `creada_por`; `create or replace` de `informe_publico_confirmar` | Solo crea: MCP |
| `…_motor_unico_a_mano.sql` (fase 3) | `alter table informes_carrera drop constraint informes_carrera_un_dueno` + `add constraint informes_carrera_destino` (§4.1); índices de guía y externo; comprobar que `preparar_carrera_purgar` cubre `tipo = 'guia'` (`create or replace`) | **⚠ lleva `drop`: la pega el dueño** (0 filas hoy: no rompe nada) |
| `…_motor_unico_limpieza_a_mano.sql` (cuando las dos apps lleven la fase 1 desplegada) | `drop function informe_carrera_pedir(…)`, `drop function informe_carrera_guardar(…)` | **⚠ `drop`: la pega el dueño** |

Copias en `docs/entregables/aplicar-en-supabase/`, como siempre.

## 5. Pantallas del entrenador (iPad, 1024×1366 y 1366×1024, sin hover)

Rutas nuevas bajo `/carreras/preparar`. En el mismo paso se retiran `/carreras/informes/[id]` y la
tabla «Informes de carrera de tus atletas» de `/carreras`, que se queda en un contador con enlace.
Botones de al menos 44 px. Nada depende del hover. Cero textos explicativos.

### 5.1 Bandeja `/carreras/preparar`

Horizontal (1366):
```
Preparar carrera                                         [+ Atleta] [+ Externo] [+ Guía]
[Por revisar 3] [Solicitados 2] [Aprobados 0] [Entregados 12] [Guías 1] [Todo]   [Buscar   ]
┌─────────────┬───────────────────────────┬─────────┬─────┬────────────────┬──────┬────┬─────────┬───────────┐
│ Destinatario│ Carrera                   │ Fecha   │ D-  │ Fase           │ Ver. │ ✎  │ Origen  │           │
├─────────────┼───────────────────────────┼─────────┼─────┼────────────────┼──────┼────┼─────────┼───────────┤
│ Ana R.      │ Maratón de Sevilla 2027   │ 21 feb  │  6  │ D-7 por revisar│ v3←2 │ 2  │ Nexo    │ Revisar › │
│ Luis M.     │ IRONMAN Lanzarote 2027    │ 22 may  │ 175 │ Solicitado     │ —    │ —  │ Nexo    │ Generar   │
│ Marta P.    │ Medio Maratón Valencia    │ 25 oct  │ 331 │ En revisión    │ v1   │ 1  │ Nexo    │ Revisar › │
│ Pedro (WA)  │ Maratón de Barcelona 2027 │ 14 mar  │ 106 │ Borrador       │ v1   │ —  │ Externo │ Revisar › │
│ Guía        │ Maratón de Barcelona 2027 │ 14 mar  │ 106 │ Aprobada       │ v1   │ 3  │ Guía    │ PDF       │
│ Jorge T.    │ Maratón de Sevilla 2027   │ 21 feb  │  6  │ Salió sola     │ v2   │ —  │ Nexo    │ Ver ›     │
└─────────────┴───────────────────────────┴─────────┴─────┴────────────────┴──────┴────┴─────────┴───────────┘
```
Vertical (1024): Destinatario y Carrera en una celda de dos líneas; sin «Origen»; «Ver.» y «✎» juntas.

Orden: `D-` ascendente dentro de cada fase. En «Por revisar» van borrador, en revisión, D-7 por
revisar y error. Un `D-` ≤ 7 sin entregar sale en rojo. El contador de «Por revisar» también va en
la barra lateral, en «Carreras».

### 5.2 Lanzar `/carreras/preparar/nuevo`

```
[ Atleta | Externo | Guía ]
┌──────────────────────┬──────────────────────────────────────────────┐
│ Carrera              │ [Maratón de Sevilla 2027 · 21 feb ▾]         │
│ Atleta               │ [Ana R. ▾]              (Externo: Etiqueta [ ]│
│                      │                          Mayor de edad [Sí|No])│
│ Objetivo             │ [Terminar | Mejorar | Competir]              │
│ Tiempo objetivo      │ [ 3 h 30 min ]                               │
│ Marca reciente       │ [Media ▾] [ 1 h 38 min ]                     │
│ Experiencia          │ [Primera vez | Repite]                       │
│ Volumen semanal      │ [<3 | 3–6 | 6–10 | >10] h                    │
│ Sesión larga         │ [<60 | 60–120 | 120–180 | >180] min          │
│ Hidratos en entreno  │ [Nunca | ≤30 | 30–60 | >60] g/h              │
│ Bici, % FTP (tri)    │ [   –   ] %                                  │
│ D-7                  │ [Sola si no cambia | Revisar | Sin D-7]      │
└──────────────────────┴──────────────────────────────────────────────┘
                                                [Generar borrador]
```
- Con una solicitud del atleta, las respuestas llegan rellenas y marcadas «del atleta».
- «Guía» deja solo Carrera y, para el pintado, Marca: [Nombre] [WhatsApp] [Correo].
- «Externo», en la fase 3: Etiqueta y Mayor de edad, sin correo. En la fase 4, Correo.

### 5.3 Revisión y edición `/carreras/preparar/[id]`

Horizontal: vista a la izquierda, datos a la derecha.
```
‹ Bandeja   Ana R. · Maratón de Sevilla 2027 · D-6      v3 (D-7) ▾ [≠ entregada v2]  [Regenerar] [Descartar] [Aprobar ▸]
┌─────────────────────────────────────────────┬────────────────────────────────────────────────────────────────┐
│ (el pintor del informe, igual que en Nexo)  │ Cifras                                                          │
│                                             │ ┌──────────────┬──────────────┬─────────────┬────────┬───────┐ │
│  Resumen                        [IA] ✎  👁  │ │ Dato         │ Valor        │ Regla·grado │ Fuente │       │ │
│  ...                                        │ ├──────────────┼──────────────┼─────────────┼────────┼───────┤ │
│  Hidratos, bebida y sodio    [reglas] ✎     │ │ Hidratos     │ 60–90 g/h    │ R1 · alta   │ brief  │ ⚙ R1  │ │
│  ...                                        │ │ Bebida       │ moderada→alta│ H1 · mod.   │ WBGT   │       │ │
│  Días previos           [entrenador] ✎  👁  │ │ Tiempo final │ 3:24–3:31    │ R7 · mod.   │ marca  │ ✎ resp│ │
│  ...                                        │ │ Salida       │ 08:30        │ oficial     │ web ↗  │ ficha↗│ │
│                                             │ └──────────────┴──────────────┴─────────────┴────────┴───────┘ │
│                                             │ Secciones                                                       │
│                                             │ ┌──────────────┬────────────┬───────────┬─────────┬──────────┐ │
│                                             │ │ Sección      │ Origen     │ Validador │ Visible │          │ │
│                                             │ ├──────────────┼────────────┼───────────┼─────────┼──────────┤ │
│                                             │ │ Resumen      │ IA         │ ✓         │ ●       │ ✎        │ │
│                                             │ │ Días previos │ entrenador │ ⚠ conflicto│ ●      │ ✎ ↺      │ │
│                                             │ │ Alrededores  │ reglas     │ ✓         │ ○       │          │ │
│                                             │ └──────────────┴────────────┴───────────┴─────────┴──────────┘ │
│                                             │ Cambios frente a v2: bebida moderada→alta · aviso calor_alto    │
└─────────────────────────────────────────────┴────────────────────────────────────────────────────────────────┘
```
Vertical: pestañas `[Vista] [Cifras] [Secciones] [Historial]`, y la barra de acciones fija abajo.

Editar un texto (en su sitio, debajo de la sección):
```
┌ Días previos ─────────────────────────────────────────────── [Guardar] [Cancelar] ┐
│ [ texto …………………………………………………………………………………………… ]                               │
│ 742 / 1.200   ✗ cifra_sin_fuente «750»   ✗ frase_prohibida «litros por hora»     │
│ Marcadores: {{hidratos}} {{fecha}} {{hora_salida}} {{carga_dias}} …               │
└───────────────────────────────────────────────────────────────────────────────────┘
```
- ⚙ abre el parámetro de esa regla con su rango y su valor por defecto.
- «✎ resp» abre la respuesta.
- Los dos crean una versión nueva y la pantalla salta a ella.
- «ficha ↗» lleva a la ficha del catálogo.
- ↺ = «Mantener» o «Retirar» la enmienda en conflicto.

### 5.4 Aprobar y entregar (hoja sobre la revisión)

```
┌ Aprobar v3 ────────────────────────────────────────────────┐
│ Validador                      ✓ 11 de 11                   │
│ Enmiendas                      2 vigentes · 0 en conflicto  │
│ Cambios frente a la entregada  bebida · aviso calor_alto    │
│ D-7                            [Sola si no cambia|Revisar|Sin D-7] │
│ Entregar por                                                │
│   [✓] Nexo (aviso)             atleta con app               │
│   [ ] Correo, enlace personal  ░ sin proveedor              │
│   [ ] PDF                      móvil · A4                   │
│                       [Solo aprobar]  [Aprobar y entregar]  │
└────────────────────────────────────────────────────────────┘
```

| Canal | Atleta de Nexo | Petición pública | Externo | Guía |
|---|---|---|---|---|
| Nexo (aviso + `/informe-carrera/[id]`) | ✓ | — | — | — |
| Correo con enlace personal (`/preparar/informe/[ficha]`, ficha nueva) | fase 4, si lo quiere sin app | ✓ fase 4 | ✓ fase 4 (con correo) | — |
| PDF (informe: imprimir la página aprobada; guía: el script, D7) | ✓ | ✓ | ✓ (**el canal de la fase 3**) | ✓ |

Un canal sin lo que necesita (sin proveedor de correo o sin suscripción push) sale en gris, con su
motivo en dos palabras.

### 5.5 Historial

Del expediente (pestaña):
```
┌───────────────┬───────────┬──────────────────────────────┬──────┬───────────────────────────────┐
│ Cuándo        │ Quién     │ Qué                          │ Ver. │ Detalle                       │
├───────────────┼───────────┼──────────────────────────────┼──────┼───────────────────────────────┤
│ 15 feb 05:16  │ cron      │ D-7 generada                 │ v3   │ previsión · 0,04 USD          │
│ 02 dic 18:40  │ tú        │ Entregada · Nexo             │ v2   │ aviso ok                      │
│ 02 dic 18:40  │ tú        │ Aprobada                     │ v2   │ D-7: sola si no cambia        │
│ 02 dic 18:31  │ tú        │ Texto · Días previos         │ v2   │ «…antes» → «…después»  ↗      │
│ 02 dic 18:20  │ tú        │ Respuesta · tiempo objetivo  │ v2   │ 3 h 40 → 3 h 30               │
│ 01 dic 09:02  │ tú        │ Generada                     │ v1   │ claude-opus-5-5 · 0,05 USD    │
│ 30 nov 21:14  │ Ana R.    │ Solicitada                   │ —    │ Nexo                          │
└───────────────┴───────────┴──────────────────────────────┴──────┴───────────────────────────────┘
```
Global: la pestaña «Entregados» de la bandeja, con las columnas `Entregada` (fecha),
`Canal` y `Aprobación` (manual o previa).

## 6. Nexo

| Pantalla / pieza | Hoy | Después | Se retira en el mismo paso |
|---|---|---|---|
| Botón «Preparar una carrera» (`/objetivos`) | lleva al formulario | igual | — |
| `/preparar-carrera/nuevo` | genera al momento y abre el informe | mismo formulario; el botón dice «Pedírselo a mi entrenador» → `informe_carrera_solicitar` → vuelve a la lista | la llamada a `generarInforme` |
| `/preparar-carrera` (lista) | Listo · Con la previsión · No salió | **Esperando a tu entrenador** (`pendiente`) · Listo · Actualizado (versión > 1) · «Listo · cambio pedido» (hay `solicitud` posterior a lo entregado). `error` no se enseña: es cosa del entrenador | la insignia «No salió» |
| `/informe-carrera/[id]` | pinta la fila | **igual** (la fila solo tiene lo aprobado); con `pendiente`, solo «Esperando a tu entrenador» y la carrera | — |
| Chat «Preguntar» | lee la ficha viva y las cifras de la fila | lee la fila aprobada vía `pintar-chat.ts` (fase 2); ya exige `estado = listo` | la lectura de la ficha viva en `cargarDatosDelChat` |
| Push | «actualizado con el tiempo» (D-7) | también «Tu informe de {carrera} está listo» al entregar | — |
| Pública (`/preparar/*`, **apagada**) | confirma y genera | confirma → **solicitado**; `/preparar/informe/[ficha]` enseña «tu entrenador lo está preparando» hasta aprobar; el correo de entrega solo sale al entregar | `generarInformeDeLaPeticion` y su llamada en `app/preparar/acciones.ts` |
| `lib/preparacion-carrera/` | `generar.ts`, `prosa.ts`, `redactar-con-ia.ts` (+ tests), `del-atleta.prepararMiInforme` | `del-atleta.solicitarMiInforme` | esos tres ficheros, sus tests y `MODELO_POR_TAREA.prosaInformeCarrera` (`lib/ai/modelos.ts`). `lib/ai/claude.ts` **se queda** (lo usa el chat) |
| Espejos | 8 marcados «NACE EN NEXO» | se quedan los que sirven para pintar y chatear (`modelo`, `informe` por sus formatos —arrastra `plan`, `reglas` y `estrategia-avituallamientos`—, `dia-d`, `luz`, `material`, `logistica`, `entorno-del-informe`, `horario-osm`, `frases-prohibidas`, `correo`) y llegan `motor/secciones.ts`, `motor/numeros.ts`, `motor/pintar-chat.ts` y el pintor; **el original pasa a entrenos-online** | las cabeceras «NACE EN NEXO» |

## 7. Plan por fases

| Fase | Entra | Se retira en el mismo paso (`git grep`) | Base | Comprobación |
|---|---|---|---|---|
| **1. Primer corte**: el ciclo para atletas de Nexo | Nexo pide (sin generar) → bandeja → Generar (motor actual, en entrenos-online) → revisión con edición de **textos** y nota (validador) → aprobar → entregar por **Nexo** (push). Versiones, enmiendas y entregas con historial. D-7 = versión nueva en «D-7 por revisar» (modo `revisar` siempre; no sale nada solo) | En Nexo: `generar.ts`, `prosa.ts`, `redactar-con-ia.ts`, `prepararMiInforme`, `generarInformeDeLaPeticion`, `prosaInformeCarrera`. En entrenos-online: `/carreras/informes/[id]`, `informes-de-mis-atletas.tsx`, `leerInformesDeMisAtletas` y `leerInformeDeMiAtleta` (pasan a `motor/queries.ts`). La escritura directa del cron en la fila (`informe_carrera_guardar`) | `…_motor_unico.sql` (MCP) | PGlite (§4.7); vitest de `motor/ciclo` y `motor/enmiendas`; `tsc` y `espejo:check` en las dos apps; verlo a 1366×1024 y 1024×1366 |
| **2. Un motor de verdad** | `SECCIONES`; redacción única (prosa + guía); ocultar secciones; editar respuestas y parámetros con recálculo; arrastre y conflictos; el pintor del informe espejo (el entrenador ve lo mismo que el atleta); el chat lee la fila aprobada; umbral único de previsión (D8) | `textosPorReglas` y `textosPorPlantilla` (quedan como piezas), `SISTEMA_DE_LA_GUIA`, `ESQUEMA_DE_TEXTOS`, `RedactorDeLaGuia`, `CLAVES_DE_SECCION_CON_PROSA`, `TITULOS_DE_SECCION`, `CAMPOS_SIMPLES`, `DIAS_DE_PREVISION`, la lectura viva del chat, `numerosDe` de `chat-validador.ts` | ninguna | ídem + un test que pinta la misma fila en las dos apps |
| **3. Guía y externo sin correo** | Lanzar guía genérica en la app; aprobarla; el script **pinta la versión aprobada** (`--informe=<id>`) y deja de calcular; persona externa con **etiqueta**, sin correo, entregada en PDF | En el script: `fuentes-externas.ts` (catálogo del JSON local, Overpass y Nominatim en vivo), `--textos` como entrada propia (pasa a ser importar enmiendas) y `--con-ia` (la IA va en el motor) | `…_motor_unico_a_mano.sql` (⚠ el dueño) | PGlite del CHECK nuevo; las capturas de la guía no cambian |
| **4. Sin app por correo** | Correo con enlace personal para cualquiera (Resend), peticiones públicas a la bandeja, externo con correo | El envío al confirmar en `app/preparar/acciones.ts` | `…_motor_unico_publica.sql` (MCP) | Necesita: DPA de Resend y transferencia, AB del CHECKLIST, encender la página (SEGURIDAD §6) |
| **5. D-7 con visto bueno previo y parámetros por entrenador** | `sola_si_no_cambia` + `cambioMaterial`; «salió sola»; parámetros por defecto del entrenador (tabla `preparar_parametros_entrenador`, solo crea) | El modo `revisar` fijo de la fase 1 | MCP | Prueba del cron con previsión simulada: material frente a no material |
| Limpieza | Las dos apps llevan la fase 1 | `informe_carrera_pedir`, `informe_carrera_guardar` | `…_limpieza_a_mano.sql` (⚠ el dueño) | `git grep` sin usos |

**Lo que NO entra todavía:**
- organizaciones y federaciones (`FEDERACIONES.md`);
- chat por ficha (la migración 29 sigue sin aplicar);
- correos comerciales;
- encender la página pública;
- el peso del atleta (DU-10) y el registro de nutrición (AB-04);
- PDF adjunto o Chromium en Vercel;
- que la persona marque «visto»;
- varios entrenadores revisando a la vez (más allá del cerrojo);
- plantillas de texto propias de cada entrenador;
- editar con el copiloto.

## 8. Decisiones del dueño (encuesta; la recomendada, primero)

| # | Pregunta | Opciones |
|---|---|---|
| **D1** | ¿La versión de D-7 necesita otra aprobación? | **Visto bueno previo al aprobar: sale sola si no cambia nada material; si cambia, por revisar** · Siempre otra aprobación · Sale sola siempre y avisa al entrenador |
| **D2** | ¿Cómo se editan las cifras? | **No a mano: se cambia la respuesta o el parámetro de la regla y recalcula** · Sobrescribir la cifra dentro del rango de la regla, marcada «del entrenador» · Libre, con aviso |
| **D3** | ¿Puede llevar números lo que escribe el entrenador? | **Solo números que ya están en el informe (el mismo comprobador del chat) o marcadores** · Ninguno, como la IA · Cualquiera, salvo las frases prohibidas |
| **D4** | Primer canal para una persona externa | **Sin correo: una etiqueta y el PDF por WhatsApp, sin guardar su correo** · Correo con enlace personal (espera a Resend, el DPA y lo legal) · Solo por la página pública |
| **D5** | ¿Ve el entrenador las respuestas de una petición pública? | **Sí, en tramos: las necesita para revisar (se actualizan REGISTRO y EIPD)** · No: solo las cifras que salen de ellas |
| **D6** | El atleta vuelve a pedir con un informe ya entregado | **El entregado sigue a la vista y la petición nueva entra en la bandeja** · Se retira el entregado hasta aprobar el nuevo |
| **D7** | ¿Cómo sale el PDF de la guía? | **El script local pinta la versión aprobada** · Imprimir desde una página de la app del entrenador (Safari del iPad, «Guardar en PDF») · Chromium en Vercel (coste y Hobby) |
| **D8** | ¿Desde cuántos días antes se usa la previsión? | **7 para todo (informe y guía)** · 7 en el informe y 16 en la guía (como hoy) · 16 para todo |
| **D9** | ¿Dónde nace el código compartido? | **En entrenos-online (el motor); Nexo solo pinta y chatea** · Se queda «nace en Nexo» |
| **D10** | ¿Cómo se entera el entrenador de que hay algo por revisar? | **Contador en la barra lateral y la bandeja ordenada por D-** · Además, un correo diario (necesita proveedor) · Solo la bandeja |
| **D11** | ¿Qué entra en el primer corte? | **Atletas de Nexo, editar textos, entregar por Nexo** · Lo anterior y la guía · Todo hasta la fase 3 |
| **D12** | ¿Puede el entrenador rechazar una petición? | **Sí; el atleta ve «Tu entrenador no lo va a preparar», sin texto libre** · Sí, con una nota validada · No |

## 9. Un concepto, un sitio (lo que este diseño fija)

| Concepto | Único sitio |
|---|---|
| Lo que ve la persona | la fila de `informes_carrera` (solo la escribe `informe_aprobar`) |
| Borradores e historial | `informes_carrera_versiones` |
| Lo que cambió el entrenador | `informes_carrera_enmiendas` |
| Qué se entregó, a quién y cómo | `informes_carrera_entregas` (+ `preparar_envios` como prueba del correo, escrito por la misma RPC) |
| Las secciones | `SECCIONES` (`motor/secciones.ts`) |
| Los marcadores | `marcadoresDe(estructura)` |
| Los números que puede decir un texto | `numerosDe` (`motor/numeros.ts`), para el chat y para las enmiendas |
| Lo que nunca se dice | `frases-prohibidas.ts` |
| Los parámetros y su rango editable | `reglas.ts` (`PARAMETROS_POR_DEFECTO`) |
| Qué es material en la D-7 | `cambioMaterial` (`motor/ciclo.ts`) |
| Cuándo se usa la previsión | un parámetro en `reglas.ts` (D8) |
| Generar | `motor/servidor.ts` (entrenos-online) |
| La carrera | `carreras_catalogo` (se corrige allí, nunca en el informe) |

## Lo que decidió el dueño (28-nov-2026)

| # | Decisión |
|---|---|
| D1 | La D-7 **sale sola si no cambia nada material**; si cambia (calor, avituallamientos, horario), queda como borrador «D-7 por revisar». |
| D2 | El entrenador edita **textos y nota**; las **cifras cambian vía la respuesta o el parámetro** y el motor recalcula. |
| D3 | Sus textos solo con cifras que ya están en el informe (validador). |
| D4 | Persona externa: **PDF que entrega el entrenador, sin guardar su correo**. |
| D5 | El entrenador **ve las respuestas** de la petición pública (actualizar REGISTRO y EIPD). |
| D6 | Si el atleta vuelve a pedir, **sigue viendo el entregado** hasta que se apruebe el nuevo. |
| D7 | (recomendada) El script pinta la guía PDF desde la versión **aprobada**. |
| D8 | (recomendada) La misma previsión D-7 para informe y guía. **Revisada el 3-dic-2026:** el umbral único pasa a 15 días (lo que cubre entero Open-Meteo por horas); el ajuste del ritmo sigue a 7 (`dias_ajuste_ritmo`). |
| D9 | (recomendada) El código compartido **nace en entrenos-online**. |
| D10 | **Contador** en el menú y bandeja **ordenada por días a la carrera**. |
| D11 | Primer paso = **el motor entero**: atletas de Nexo con bandeja y aprobación + externos por PDF + guía genérica. |
| D12 | El entrenador **puede rechazar con un motivo corto**, que le llega al atleta. |

## 10. «Competiciones» y el reparto de la construcción (28-nov, decisión del dueño)

**Todo lo del entrenador vive en un apartado nuevo del menú, «Competiciones».** `/carreras` se integra en él y se retira (redirección permanente a `/competiciones/carreras`). El código sigue en su dominio (`lib/preparacion-carrera/`, `motor/`).

| Ruta | Qué | Sustituye a |
|---|---|---|
| `/competiciones` | Bandeja (§5.1): peticiones, borradores, D-7 por revisar; contador en el menú; orden por días a la carrera | `/carreras/preparar` del diseño |
| `/competiciones/nuevo` | Lanzar (§5.2): atleta suyo · externo con etiqueta (PDF) · guía genérica | `/carreras/preparar/nuevo` |
| `/competiciones/[id]` | Revisión, edición, aprobar y entregar (§5.3–5.4), historial (§5.5) | `/carreras/preparar/[id]` y `/carreras/informes/[id]` |
| `/competiciones/carreras` | Las carreras de sus atletas (lo que hoy es `/carreras`, con la ficha del catálogo) | `/carreras` |
| `/competiciones/catalogo` | El catálogo común (buscar, ficha) | la ficha suelta |

**Alcance (D11 = el motor entero):** fases 1, 2 y 3, más el modo D-7 `sola_si_no_cambia` con `cambioMaterial` (D1). Fuera: fase 4 (correo/Resend, pública) y la tabla de parámetros por entrenador.

**Reparto en paralelo (cada agente, SOLO sus ficheros):**

| Agente | Ficheros suyos | Depende de |
|---|---|---|
| A · Base | `supabase/migrations/2026112816*_motor_unico*.sql` + copias en `docs/entregables/aplicar-en-supabase/30-*` + `lib/preparacion-carrera/migracion-motor-unico.test.ts` | §4 (contrato) |
| B · Motor puro | `lib/preparacion-carrera/motor/{secciones,numeros,redaccion,enmiendas,ciclo,preparar,pintar-chat}.ts` + tests (espejos en Nexo de `secciones`, `numeros`, `pintar-chat`), y en Nexo `chat-validador.ts` (pasa a usar `numeros`) | §2, §3 |
| C · Competiciones (UI) | `app/(app)/competiciones/**`, el menú, la redirección de `/carreras`, `components/competiciones/**`, `lib/preparacion-carrera/motor/{servidor,queries}.ts` | contratos §2.6 y §4.6 (se integran con A y B en la 2.ª ola) |
| D · Nexo | `app/(app)/preparar-carrera/**`, `app/preparar/acciones.ts`, `lib/preparacion-carrera/{del-atleta,chat-queries}.ts` y lo que se retira (`generar`, `prosa`, `redactar-con-ia` en Nexo) | §4.6 `informe_carrera_solicitar`, §6 |
| 2.ª ola | cron D-7 (`regenerar-d7.ts`, `app/api/cron/preparar-carrera`), guía desde versión aprobada (`scripts/guia-carrera`), integración C↔A↔B, revisión que refuta | A, B, C |
