# Carga de Nexo — DESPUÉS (14-nov-2026)

Mismas condiciones y mismo script que `CARGA-antes-2026-11-14.md`
(`entrenos-atleta/scripts/medir-carga.mjs`: 390×844 Android, Slow 4G, CPU ×4,
solo GET). **Producción no se ha vuelto a medir**: los cambios no están
desplegados (sin commit ni push). El antes/después es el **build de producción
local** de cada versión (worktrees aparte, puerto 3100, BD de producción en solo
lectura), medidos alternando antes → después → antes → después; mediana de 6
cargas por pantalla y de 4 por cambio de pestaña. tsc, eslint (0 errores) y vitest
(202 ficheros, 2.210 tests) en verde; el guardián de CSS del build pasa.

## Pantallas: antes → después

| Pantalla | Listo 4G (ms) | TTFB servidor (ms) | HTML completo servidor (ms) | Consultas Supabase | `auth/v1/user` | JS gzip kB |
|---|---|---|---|---|---|---|
| Hoy | 1744 → **1204** | 94 → 8 | 1363 → **821** | 56 → **39** | 17 → 0 | 112 → 75 |
| Calendario | 1202 → 1167 | 94 → 8 | 486 → 300 | 39 → **16** | 23 → 0 | 56 → 46 |
| Día | 1506 → **1203** | 85 → 7 | 866 → **456** | 41 → **25** | 16 → 0 | 60 → 39 |
| Analítica | 1183 → 1157 (FCP 1256 → **874**) | 83 → 7 | 763 → **399** | 34 → **17** | 17 → 0 | 39 → 39 |
| Actividades | 1185 → 1187 | 101 → 8 | 668 → 355 | 34 → **14** | 20 → 0 | 39 → 53* |
| Grupo | 1525 → 1506 | 100 → 9 | 1191 → 1386** | 32 → **13** | 19 → 0 | 39 → 55* |
| Chat del grupo | 1155 → 1165 | 91 → 9 | 617 → 497 | 27 → **9** | 18 → 0 | 42 → 42 |
| Coach | 2665 → 2776 | 89 → 8 | 474 → 283 | 23 → **7** | 16 → 0 | 263 → 263 |
| Ajustes | 1201 → 1181 | 91 → 6 | 531 → 330 | 40 → **14** | 26 → 0 | 39 → 39 |
| Tiempo | 1148 → 1188 | 88 → 7 | 843 → 511 | 29 → **11** | 18 → 0 | 42 → 42 |
| Privacidad (estática) | 1139 → 1131 | 88 → 8 | 90 → 9 | 10 → **0** | 10 → 0 | 42 → 42 |

\* El JS medido en el momento «listo» incluye lo que la precarga ya haya bajado de
otras rutas; las pantallas no han ganado código (mismas dependencias).
\*\* Grupo no se ha tocado: sus RPC (`grupo_*`, 300-450 ms cada una desde aquí)
varían de una ronda a otra.

En las que ya iban a ~1,15-1,2 s el suelo es la propia red 4G simulada (HTML + JS
+ CSS en frío); lo que cambia ahí es el servidor (HTML completo) y las lecturas.

## Cambio de pestaña: antes → después

| Toque | ms | Consultas |
|---|---|---|
| Hoy → Calendario | 814 → 704 | 17 → 15 |
| Calendario → Grupo | 2323 → 1934 | 17 → 11 |
| Grupo → Hoy (vuelve) | 1785 → **241** | 40 → **0** |
| Hoy → Analítica | 1106 → 866 | 19 → 15 |
| Analítica → Ajustes | 792 → 674 | 24 → 14 |
| Ajustes → Calendario (vuelve) | 885 → **652** | 17 → **0** |
| Calendario → Hoy (vuelve) | 1747 → **337** | 40 → **0** |

Volver a una pestaña vista en los últimos 30 s pinta lo ya leído, sin esqueleto y
**sin ninguna consulta**.

## Qué se ha cambiado (entrenos-atleta, sin commit)

1. **Proxy y sesión sin viaje a Auth** — `lib/supabase/middleware.ts`:
   `getClaims()` en vez de `getUser()` (verifica el JWT ES256 en local con el JWKS
   cacheado en memoria y sigue refrescando el token caducado y sus cookies; es la
   llamada que recomienda Supabase para el proxy). `lib/auth.ts`: nuevo
   `getCurrentUserId` (getClaims, `React.cache`) para resolver el atleta;
   `getCurrentUser` (usuario completo) queda para quien lo necesita. Efecto: 0
   `auth/v1/user` por pantalla (antes 16-26) y TTFB de ~90 ms a ~8 ms aquí.
   *Contrapartida*: una sesión revocada en Auth sigue valiendo hasta que caduca su
   JWT (≤ 1 h); la RLS sigue mandando en cada consulta. Los dos ficheros son
   ESPEJO «adaptado»: el cambio está anotado en su cabecera; llevarlo al entrenador
   es decisión aparte.
2. **«Hoy» en paralelo** — `app/(app)/page.tsx`: sitios, pertenencia al grupo, nota
   del entrenador (`leerNotaDelEntrenador` acepta la sesión en foco como promesa;
   la regla del nombre no se toca), PMC y semana del calendario salen al principio,
   a la vez que `loadHoy`. Mismas lecturas, antes.
3. **Lecturas repetidas y colas en serie** — `tramoConDatosDeLaPeticion`
   (`lib/athlete/calendar.ts`, `React.cache`): 1 vez por petición en vez de 3 en
   Hoy; `loadAssignments` (`lib/athlete/queries.ts`) lee lo emparejado a la vez que
   las sueltas; Día lanza rangos de zona y notas en paralelo; Actividades, el
   recuento de hechas a la vez que el resto; consentimientos leídos una vez por
   petición (`leerMisConsentimientosDeLaPeticion`, layout + Ajustes) y los sitios
   de Ajustes dentro de su `Promise.all`.
4. **Analítica en streaming** — `app/(app)/analitica/page.tsx`: «Tiempo en zonas» en
   su propio `<Revelado>` con un esqueleto de su tamaño (medido 206-214 px vacío;
   300 px): las cuatro secciones arrancan a la vez y la cabecera pinta enseguida
   (FCP 1256 → 874 ms).
5. **Datos anteriores al navegar** — `next.config.ts`:
   `experimental.staleTimes.dynamic = 30`. Volver a una pestaña en ≤ 30 s no pide
   nada al servidor. No deja datos viejos tras escribir: las acciones hacen
   `revalidatePath`, y «Tirar para recargar» y `RefrescarAlVolver` siguen igual.
   Es la única «caché» nueva y **reduce** lecturas (plan Nano); no hay sondeos ni
   precargas nuevas (la barra ya precargaba hasta su `loading.tsx`, sin consultas).
6. `scripts/medir-carga.mjs`: el medidor (nuevo, para repetir esta medición).

Probado y **descartado**: cargar con `import()` el cliente de Supabase del navegador
en el chat (Coach). Bajaba ese código después de pintar, pero el total de JS subía
(321 kB) y Coach tardaba más (3,3 s): revertido.

## Pendiente (no hecho, por riesgo o por no ser de este encargo)

- **Coach (2,7 s)**: 263 kB gzip de JS (cliente de Supabase con Realtime + chat);
  y `fetchChannelMessages` lee el hilo ENTERO sin límite. Paginar el hilo cambia la
  pantalla: decisión de producto.
- **PMC de 545 días × ~33 columnas** (Hoy, Calendario, Actividades): una lectura
  estrecha (fecha, TSS, deporte) en `leerCargaDeAtletas` es lo que más bajaría el
  disco leído; `metrics-sql.ts` es ESPEJO con el entrenador (el CTL debe coincidir),
  así que va en los dos repos a la vez.
- **Escrituras durante el render**: `fn_picos_reservar/guardar` (Analítica) y
  `fn_sparklines_guardar` (Actividades) y `grupo_chat_marcar_leido` /
  `athlete_mark_channel_read` lanzados sin esperar (pueden perderse al cerrar la
  función). Mejor en una acción o un cron.
- Chat del grupo usa el esqueleto de `/grupo` (otra forma); `lib/grupo-chat` no se
  ha tocado (otro agente).
- «Hoy»: la insignia y «Tu grupo» tienen `fallback={null}` (empujan al llegar).
- Medir en producción tras el despliegue con la misma cuenta cuando tenga los
  consentimientos (`node scripts/medir-carga.mjs https://entrenos-atleta.vercel.app salida.json 3`).

---

## Segunda tanda (14-nov-2026, tarde)

Mismas condiciones y mismo script (`entrenos-atleta/scripts/medir-carga.mjs`,
390×844 Android, Slow 4G, CPU ×4, solo GET, BD de producción en solo lectura).
«Antes» = `main` de cada repo con la primera tanda ya dentro (Nexo `1d00532`,
entrenador `0ee653d1`); «después» = eso + SOLO los ficheros de esta tanda
(worktrees aparte, puerto 3100). Dos rondas alternas antes → después → antes →
después: mediana de 6 cargas por pantalla y de 4 por cambio de pestaña. Sin
commit ni push.

### Nexo: antes → después

| Pantalla | Listo 4G (ms) | FCP | HTML completo servidor | JS gzip kB (al estar listo) | Consultas Supabase |
|---|---|---|---|---|---|
| **Coach** | 2653 → **1353** | 898 → 1098 | 283 → 296 | 263 → **22** | servidor 4 → 4; navegador 5 firmas → 0 |
| **Grupo** | 1475 → **1250** | 1208 → 1510* | 928 → **804** | 39 → 35 | 7 → 7 |
| Hoy | 1166 → 1195 | 956 → 956 | 1108 → 813** | 39 → 46 | 20 → 20 |
| Analítica | 1146 → 1182 | 864 → 900 | 509 → 421 | 39 → 53 | 9 → 9 |
| Actividades | 1195 → 1210 | 922 → 938 | 489 → 405 | 53 → 53 | 7 → 7 |
| Día | 1171 → 1220 | 904 → 964 | 681 → 510 | 39 → 53 | 13 → 13 |
| Calendario | 1169 → 1187 | 904 → 908 | 306 → 308 | 46 → 53 | 8 → 8 |
| Chat del grupo | 1157 → 1183 | 1226 → 1258 | 436 → 429 | 42 → 42 | 5 → 5 |
| Ajustes | 1176 → 1186 | 1258 → 1242 | 324 → 332 | 39 → 53 | 7 → 7 |
| Tiempo | 1194 → 1220 | 922 → 946 | 568 → 513 | 42 → 42 | 6 → 6 |

«Consultas» aquí = peticiones del servidor a Supabase dentro de cada carga sin
red simulada (mediana); **ninguna pantalla sube**. Las de ~1,15-1,2 s siguen en
el suelo de la red 4G simulada: ±50 ms es ruido entre rondas (el JS «al estar
listo» incluye lo que la precarga haya bajado de otras rutas, por eso varía sin
que esas pantallas hayan cambiado).
\* Grupo pinta lo que ya tiene y deja las metas y las insignias en streaming: el
primer fotograma llega algo después en esta medida, pero la pantalla completa,
225 ms antes.
\*\* Hoy no se ha tocado en esta tanda: su HTML completo baja por el PMC
estrecho, y varía mucho entre rondas.

Cambio de pestaña (ms): Calendario → Grupo 2110 → **1599**; el resto dentro del
ruido (Hoy → Calendario 851 → 1038, Hoy → Analítica 1066 → 913, Analítica →
Ajustes 588 → 789; volver en ≤ 30 s 296-535 → 363-657, con 0 consultas),
mismas consultas en cada toque.

### App del entrenador: antes → después (comprobación de sesión local)

Solo el SERVIDOR (sin red simulada, 1366×1024, sesión
`tests/.auth/coach-prueba.json`, mediana de 10 cargas por página en dos rondas
alternas):

| Página | TTFB (ms) | HTML completo (ms) | Peticiones a Supabase | …de ellas `auth/v1/user` |
|---|---|---|---|---|
| Dashboard | 93 → **5** | 463 → **327** | 29 → **12** | 17 → 0 |
| Atletas | 83 → **5** | 535 → **376** | 36 → **15** | 21 → 0 |
| Mensajes | 81 → **4** | 516 → **384** | 25 → **8** | 17 → 0 |
| Ajustes | 83 → **4** | 339 → **185** | 20 → **3** | 17 → 0 |
| Biblioteca | 82 → **5** | 524 → **374** | 30 → **5** | 25 → 0 |
| Periodización (→ Atletas) | 89 → **7** | 527 → **388** | 46 → **19** | 27 → 0 |

### Qué se ha cambiado (sin commit)

1. **Coach (Nexo)** — `lib/athlete/messages.ts`: el hilo se lee por páginas de
   `MENSAJES_POR_PAGINA` = 40 (orden `created_at` desc + `id`, una fila de más
   para saber si hay anteriores; cursor `filtroAntesDe`, probado contra
   PostgREST) y «Ver mensajes anteriores» (`cargarMensajesAnteriores` en
   `app/(app)/coach/actions.ts`; `coach-chat-view.tsx` conserva la posición del
   scroll al meterlos por arriba). Las fotos y audios de la página se firman en
   el SERVIDOR en una sola petición (`createSignedUrls`) y llegan en el HTML
   (`attachment_url`): antes cada burbuja era un esqueleto hasta hidratar, bajar
   el cliente de Supabase y firmar desde el navegador (una petición por
   adjunto; en la medición de «antes» esas firmas eran POST abortados por el
   medidor, así que el 2,65 s real era aún peor). Con eso el cliente de Supabase
   del navegador (~240 kB sin comprimir) ya no hace falta para pintar y se
   importa al usarlo (`use-tabla-en-vivo.ts` al suscribir,
   `chat-adjuntos-cliente.ts` al subir o re-firmar). `use-tabla-en-vivo.ts` es el
   MISMO fichero en el entrenador (`components/messages/`,
   `espejo-nexo.test.ts`): llevado allí igual. La vez anterior diferir el
   cliente empeoraba porque las fotos dependían de él.
2. **Grupo (Nexo)** — `app/(app)/grupo/page.tsx`: la firma de las fotos de los
   anuncios sale en cuanto llegan los anuncios (antes, al final de todo); la
   vitrina lanza sus dos RPC ya y solo ESPERA a las metas (`leerVitrina` acepta
   la promesa, `lib/grupo-social/lecturas.ts`); metas del mes e insignias van en
   streaming, cada una en su `<Revelado>`. Mismas RPC, ninguna nueva.
   **EXPLAIN ANALYZE** (solo lectura, grupo de 4): `private.grupo_metas_calculo`
   tarda 145 ms y lee 46.000 búferes llamada como función, contra 26 ms y 7.300
   búferes con la MISMA consulta escrita en línea: la función (SQL, `SECURITY
   DEFINER` con `search_path`) no se «inlinea» y planifica con parámetros
   genéricos (una ejecución en frío llegó a 1,3 s). `grupo_metas_mes` la llama
   una vez y `grupo_metas_historial` otra por cada mes con metas (hasta 6).
   Arreglarlo es una migración (no aplicada: BD en solo lectura). Ojo también:
   `grupo_metas_mes` ESCRIBE al leer (`grupo_metas_abrir` abre el mes si no
   existe).
3. **PMC estrecho (los dos repos, espejos)** — `lib/actividades/leer.ts`:
   `soloCarga` lee 10 columnas de intervals.icu (`ICU_CARGA` + `ICU_CARGA_EXTRA`)
   y 8 de TrainingPeaks (`TP_CARGA`) en vez de 33 y 23, y `leerCargaDeAtletas`
   (`metrics-sql.ts`) la usa. No se recorta la ventana de 545 días: el arranque
   único del PMC es lo que hace que el CTL coincida en las dos apps, y no hay
   un precalculado de la carga en la base (`athlete_picos` es de picos). Bytes
   de las filas del atleta más pesado (1.008 sesiones de TP en 545 días):
   187 → 118 kB (−37 %), y bastante menos JSON por PostgREST; el roster del
   entrenador lee eso por cada atleta. Postgres sigue leyendo las mismas
   páginas de la tabla (no hay índice que cubra esas columnas): baja lo
   transferido y serializado, no los bloques de disco. `leer-carga.test.ts`
   (idéntico en los dos) comprueba que la fusión da las mismas actividades y los
   mismos campos de carga con las columnas estrechas que con las enteras; el
   texto de Hoy, Analítica y Actividades del atleta de prueba sale idéntico
   antes y después.
4. **Escrituras fuera del render (Nexo)** — `picos-persistidos.ts`: ya no
   reserva (`fn_picos_reservar`, un UPDATE en cada recálculo) y el guardado
   (`fn_picos_guardar`) se entrega a `after()` de `next/server` desde
   `cached-queries.ts`; igual `fn_sparklines_guardar` en
   `sparklines-persistidos.ts`. Pintar Analítica y Actividades solo lee; la
   escritura (necesaria: es la que evita releer los streams) va después de
   responder y no se pierde al cerrar la función. Contrapartida: sin la reserva,
   dos visitas del mismo atleta en el mismo segundo con la clave caducada
   calcularían las dos (como mucho una vez al día). No verificado en vivo
   (forzar la clave caducada habría lanzado la lectura pesada contra
   producción): cubierto por `picos-persistidos.test.ts`.
5. **Sesión local en el entrenador** — `lib/supabase/middleware.ts`:
   `getClaims()` en vez de `getUser()`; `lib/auth.ts`: `getCurrentUser` sale
   del JWT verificado en local (`usuarioDeLosClaims`; cae a `getUser()` si la
   verificación falla) y `getCurrentUserId` como en Nexo. Misma contrapartida
   que en Nexo: una sesión revocada vale hasta que caduca su JWT (≤ 1 h); la
   RLS sigue mandando.

### Pendiente

- Migración para `grupo_metas_calculo` (que se «inlinee» o materialice
  `grupo_mes_atleta` una vez) y que `grupo_metas_historial` no recalcule el mes
  en curso que ya pide `grupo_metas_mes`.
- `void markCoachMessagesRead()` y `grupo_chat_marcar_leido` siguen lanzados
  desde el render (con `after()` hay que crear antes el cliente: las funciones
  crean el suyo dentro).
- `fn_picos_reservar` queda en la base sin uso.
- Medir en producción tras desplegar.
