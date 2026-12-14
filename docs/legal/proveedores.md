# Proveedores (subencargados) y transferencias internacionales

> Borrador, 23-oct-2026; **revisado el 1-nov-2026** contra el código de las dos apps
> (auditoría legal). Lo marcado **[VERIFICAR]** no se ha podido comprobar desde el
> código: lo comprueba el responsable o los titulares en la web o el panel del
> proveedor y lo apunta aquí (lista en [`PENDIENTE-responsable.md`](PENDIENTE-responsable.md)).
> La política (`entrenos-atleta/app/privacidad`, §6) **no afirma** ninguna certificación:
> dice el mecanismo (adecuación, Marco de Privacidad o cláusulas tipo) sin decir cuál
> tiene cada empresa.

El RGPD (art. 28.2 y 28.4) exige que el encargado (los titulares) solo use
subencargados con **autorización del responsable** (el entrenador: va en el contrato
de encargo) y con **un contrato que les imponga las mismas obligaciones** (su DPA). Si
están fuera del Espacio Económico Europeo, además una **garantía para la
transferencia** (arts. 44-46) y decirlo en la política (art. 13.1.f).

## Subencargados

| Proveedor | Qué hace | Datos que recibe | Dónde | Contrato | Transferencia (arts. 44-46) | Estado |
|---|---|---|---|---|---|---|
| **Supabase Inc.** | Base de datos, cuentas y ficheros (foto del atleta, adjuntos del chat: fotos y audios) | Todos | Empresa de EE. UU.; región del proyecto **[VERIFICAR]** (este documento decía Irlanda, `eu-west-1`; no se ha podido comprobar: el proyecto está en la organización de oficiosos y el MCP no tiene permiso) | DPA de Supabase (se acepta desde el panel de la organización) | Marco de Privacidad UE-EE. UU. si Supabase está adherida, o cláusulas tipo de su DPA **[VERIFICAR cuál]** | ❌ Aceptar el DPA (lo acepta quien administra la organización) |
| **Vercel Inc.** | Alojamiento y funciones de las dos apps | Todo el tráfico | Funciones en Dublín (`dub1` en el `vercel.json` de las dos apps, comprobado 1-nov); red global | DPA de Vercel (se incorpora a sus términos) **[VERIFICAR]** | Marco de Privacidad o cláusulas tipo **[VERIFICAR cuál]** | ❌ Comprobar y guardar copia |
| **OpenAI** (API) | **Desde el 14-dic-2026, solo dos tareas** (antes: copiloto, borradores y el buscador de Nexo, que pasaron a Anthropic; `lib/ai/model-config.ts`, `docs/ARQUITECTURA-copiloto.md` §8): (1) el **dictado por voz** del entrenador (Whisper, `lib/ai/voice.ts`; primero por la pasarela de IA de Vercel y, si no la admite, directo a OpenAI); (2) los **embeddings** del RAG (`lib/knowledge/embedder.ts`, `text-embedding-3-small`): la ingesta de la biblioteca de metodología y el texto de cada búsqueda (`search_knowledge`, que redacta el copiloto, y las búsquedas fijas de los generadores). Nexo ya no la usa | Audio y texto del entrenador; el texto de la búsqueda, **sin nombre ni ids**, que puede llevar algo de salud si el copiloto lo vio (con `ia_salud`); los documentos de metodología | EE. UU. | DPA de OpenAI para la API (formulario en su web) | Marco de Privacidad o cláusulas tipo de su DPA **[VERIFICAR cuál]** | ❌ Firmar el DPA. Valorar **retención cero** de datos |
| **Anthropic** (Anthropic Ireland, Limited para clientes del EEE, según sus condiciones comerciales; se apoya en Anthropic, PBC) | Claude: **desde el 14-dic-2026, toda la IA de las dos apps salvo voz y embeddings**: el copiloto, los borradores de respuesta, los generadores y revisores (`lib/ai/model-config.ts`, Opus/Sonnet/Haiku 5.5) y el buscador libre de «Dónde entrenar» de Nexo (`entrenos-atleta/lib/ai/modelos.ts`, la frase a **300 caracteres**, sin nombre ni ubicación); además, (1) los titulares lo usan (Claude Code) para desarrollar y mantener la plataforma, con acceso a la base al investigar fallos; (2) el entrenador puede conectarlo al **servidor MCP** de su app (`app/api/mcp/route.ts`: lectura de sus atletas y propuestas); (3) **por la API, desde el 28-nov-2026, «Preparar carrera»**: la prosa del informe, de la guía y de la D-7 (`lib/preparacion-carrera/redactar-con-ia.ts`, `claude-opus-5-5`) y las respuestas del chat de la carrera de Nexo (`entrenos-atleta/lib/preparacion-carrera/chat-ia.ts`) | Por la API, **el copiloto y los borradores**: perfil del atleta **con salud solo si `salud` y `ia_salud` están en «sí»** (`lib/consentimientos/ia-salud.ts`), plan, resumen de actividades, últimos mensajes del chat y RPE/sensaciones/nota (`lib/ai/messages/draft.ts`), lo que escribe el entrenador; **el buscador de Nexo**: la frase. **Preparar carrera**: datos públicos de la carrera, los **tramos** de las respuestas (objetivo, experiencia, volumen, marca reciente, cafeína sí/no) y las cifras ya calculadas, **sin** nombre, correo, ids, peso, edad ni salud (lista blanca `entradasParaLaIA`, prueba del cable `minimizacion-ia.test.ts`); en el chat, además, **la pregunta escrita por el atleta** (≤ 500 caracteres) y sus 3 últimos pares; las de salud no salen desde el 29-nov (`chat-salud.ts`). Por Claude Code y el MCP, lo que haga falta en cada tarea | EE. UU. | Condiciones comerciales (17-jun-2025, §B: «Anthropic may not train models on Customer Content from Services», leído el 29-nov-2026) y **DPA incorporado por referencia** (24-feb-2025), sin firma aparte. Retención de la API: borra entradas y salidas **a los 30 días**; hasta 2 años lo marcado por la política de uso; retención cero solo **por acuerdo** (privacy.claude.com, act. 1-jul-2026). **[VERIFICAR qué cuenta paga la clave de la API y que acepta esas condiciones comerciales, no las de consumidor]** | **Cláusulas tipo** (módulos 2 y 3) incorporadas en su DPA; el DPA no menciona el Marco de Privacidad | ❌ Declarado como subencargado (1-nov-2026). Falta: guardar copia del DPA y de las condiciones con fecha; apuntar las cláusulas tipo en la política §6 y en el registro; valorar pedir retención cero; límite de gasto en su consola (auditoría `preparar-carrera/AUDITORIA-2026-11.md`) |
| **Servicios push** (Apple, Google, Mozilla) | Llevar el aviso al dispositivo del atleta | Payload **cifrado** (no lo pueden leer), el endpoint de la suscripción y la IP del dispositivo | EE. UU. | Sus condiciones; no hay DPA que firmar | Marco de Privacidad o cláusulas tipo **[VERIFICAR]** | ⚠️ Solo si el usuario activa los avisos. La suscripción se guarda en `push_subscriptions` |
| **Open-Meteo** (Suiza) | Previsión, tiempo histórico y geocoding de los sitios del tiempo | Coordenada a 2 decimales y fecha, o el nombre buscado; **desde nuestros servidores** (`lib/meteo/open-meteo.ts`, `server-only`), sin identidad ni IP del atleta | Suiza (**decisión de adecuación**, art. 45; no es UE) | Sus condiciones. **Depende de `OPEN_METEO_API_KEY`**: con la clave se llama a `customer-api.open-meteo.com` (plan de pago); sin ella, a la API pública, cuyas condiciones son de uso no comercial | Adecuación (art. 45) | ✅ Comprobar en Vercel que la clave está puesta en las dos apps **[VERIFICAR]**. **No** se usa con datos de Garmin |
| **OpenFreeMap** (teselas del mapa) y **Mapterhorn** (relieve del 3D) | Desde el 18-nov-2026 (decisión del dueño; antes, `tile.openstreetmap.org` con Leaflet): el dibujo del mapa (`tiles.openfreemap.org`) y, solo si se enciende «3D», el relieve (`tiles.mapterhorn.com`). Los pide MapLibre desde `components/mapa/mapa-base.tsx` (la única pieza que pinta un mapa, en las dos apps); las direcciones, en `lib/mapa/proveedores.ts`. Los datos del mapa siguen siendo de OpenStreetMap (ODbL), con su atribución en el mapa. Desde el 29-nov, además, el mapa del recorrido de la guía, el A4 y Nexo: sus teselas las pide UNA vez por carrera y edición el script del catálogo (`scripts/catalogo/teselas.ts`, desde el equipo del dueño, de una en una, ≤ 3.000 por pasada, con User-Agent propio) y las apps pintan lo guardado sin pedir nada (`docs/specs/preparar-carrera/MAPA-RECORRIDO.md`) | **La IP de quien mira** (atleta o entrenador) y la zona que mira: las pide su navegador. Ni identidad ni las trazas (se pintan en el navegador, no se envían) | **[VERIFICAR]** dónde están sus servidores y su CDN (ninguno de los dos lo dice en un contrato: son servicios públicos sin registro) | Sus condiciones públicas; **sin DPA ni SLA** (gratis, sin clave, uso comercial permitido; `docs/specs/mis-rutas/FASE2-MAPA-3D.md` §3) | **[VERIFICAR]** según dónde estén | ⚠️ La política de privacidad de Nexo (§6) ya los nombra (cambiada el 18-nov, **pendiente de la revisión del responsable**) |
| **Overpass** (servidores públicos de OSM) | Instalaciones y tramos de «Dónde entrenar», nombre de los sitios del tiempo | Zona o punto de la búsqueda, desde nuestros servidores, sin identidad | Espejos en `entrenos-atleta/lib/overpass.ts`: `overpass.openstreetmap.fr`, `overpass-api.de`, `overpass.private.coffee`, `overpass.kumi.systems` (país de cada uno **[VERIFICAR]**) | Sus condiciones de uso | Sin datos personales identificables | ✅ |
| **BRouter** (`brouter.de`) | Rutas en bucle | Puntos de la ruta, desde nuestros servidores, sin identidad | Alemania | Sus condiciones | — | ✅ |
| **IGN / IDEE** (`api-processes.idee.es`) | Desnivel de las rutas | Puntos de la ruta, sin identidad | España | Sus condiciones | — | ✅ |

**Retirado**: **CARTO** ya no se usa (1-nov-2026: ningún `basemaps.cartocdn` ni
`carto` en el código de las dos apps).

Notas:

- **Chat con fotos y audios**: los adjuntos viven en un bucket privado de Supabase y
  se abren con URLs firmadas de una hora. No salen a ningún proveedor más, salvo que
  el entrenador pida un borrador al copiloto (entonces entran los **textos** de los
  últimos 12 mensajes, no los adjuntos).
- **ExerciseDB** (imágenes de ejercicios de fuerza en la app del entrenador) no recibe
  datos de nadie; su licencia es de uso personal y hay que quitarlo si algún día hay
  lucro (`lib/strength/exercisedb.ts`).
- **Vercel Web Analytics** (solo app del entrenador) no usa cookies ni identifica.
- **Dictado «Navegador (Web Speech)»** en la app del entrenador
  (`components/settings/voice-provider-card.tsx`): en Chrome el reconocimiento lo
  hacen los servidores de Google. Es audio del entrenador, no del atleta; se menciona
  para que el responsable lo sepa.

## Terceros que NO son subencargados

intervals.icu y Garmin (cuando haya alta): el atleta conecta **su** cuenta con ellos.
Cada uno es responsable de lo que hace con sus datos según sus propias condiciones;
nosotros recibimos o enviamos lo que el atleta autoriza. Por eso van en la política
como **origen o destino** de datos, no como proveedores nuestros.
