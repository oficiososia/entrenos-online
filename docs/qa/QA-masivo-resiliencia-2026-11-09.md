# QA masivo de resiliencia de Nexo (app del atleta) — 9-nov-2026

Cinco «personas» (impaciente, metro, monkey, despistado, multitarea) contra `http://localhost:3000` (`next dev`, NO build)
de `Desktop\entrenos-atleta`, **BD de producción**, 390×844, **Chromium 1.62 y WebKit**. Solo lectura: cada contexto
aborta toda petición no-GET (incluidas las server actions de Next) y las cuenta. Sin contraseñas, sin cuentas nuevas,
sin IA, sin commits.

Scripts reutilizables en `scripts/testing-masivo/` (`lib.mjs` = guarda de solo lectura + colectores; `p0`…`p10`,
`cadena.sh`). Resultados crudos en `scripts/testing-masivo/out/*.json`. Capturas: `docs/qa/capturas/mas-*.png`.

## 0. Lo primero: incidencia del propio arnés (léelo antes de nada)

**Dos de las tres sesiones de `entrenos-atleta/tests/.auth/` quedaron inservibles** (`session.json` no se tocó):
`atleta-prueba.json` (Carla) y `gonzalo.json` redirigen ahora a `/login`. Causa: el access-token de Nexo caduca en minutos y `@supabase/ssr` rota el refresh-token; yo
reutilicé ficheros de sesión «congelados» en contextos sucesivos/paralelos y, al reutilizar un refresh-token ya rotado,
Supabase revoca la familia entera. Además, durante un tramo `lib.mjs` volcó un estado sin cookie tras un refresh fallido
(offline/3G). **Hay que regenerar las sesiones con el `auth.setup.ts` del repo** (credenciales en su `.env.local`; yo no
las usé, por la regla de «sin contraseñas»). Corregido en `lib.mjs` (cada contexto vuelca su estado al fichero cada 15 s
y al cerrar, solo si hay cookie, y las cadenas corren **en serie con una sola identidad**), pero no pude probarlo con
una sesión nueva. Consecuencia en la cobertura: ver §7.

Segunda cautela: el dev server compila bajo demanda y, con 3-5 procesos a la vez, se satura (timeouts de 30 s en
`page.goto`). Las primeras tandas dieron «pantallas en blanco» que **eran artefactos de carga**; las descarté y repetí en
serie (p6: 0 blancos persistentes tras tocar botones). Los números de 3G son de **dev**, no de producción.

## 1. Cifras

| Concepto | Valor |
|---|---|
| Rutas probadas | 14 autenticadas estáticas + 4 dinámicas (`/actividades/[id]`, `/calendario/dia/[date]`, `/tiempo/[fecha]`, `/tiempo/comparar/[fecha]`) + 10 públicas + ~54 URLs hostiles/inexistentes |
| Toques/teclas/scroll aleatorios (monkey) | **≈14.150** (Chromium 10.500 en 18 rutas; WebKit 3.650 en 9 rutas; Carla) |
| Toques dobles/triples (impaciente) | ≈280 botones por navegador × 3 toques, 14 pantallas |
| Pestañas simultáneas | 10 (×2 navegadores), 2 contextos con la misma sesión |
| Escrituras que la UI intentó (todas abortadas) | **≈374**; **0 llegaron a producción** (solo se dejó pasar `POST /storage/v1/object/sign/…`, que es una lectura de URL firmada) |
| Tiempo de ejecución | ≈2 h 15 min de pared |
| Errores JS no capturados reales (Chromium) | 0 `pageerror` en monkey, impaciente, despistado y multitarea (los de WebKit son artefactos del abort: «access control checks», «Load failed») |
| Crashes de página / bucles de redirección / blancos persistentes | 0 / 0 / 0 en carga serial |
| Heap Chromium tras 500-1000 acciones por ruta | 5→88 MB, sin crecimiento monótono (pico 46→88 MB en `/tiempo/comparar`; no concluyente) |

Las escrituras abortadas son sobre todo server actions «de fondo» al montar pantallas (ver MAS-06) y el overlay de dev
(`/__nextjs_original-stack-frames`, 28 solo en el monkey).

## 2. Hallazgos

Severidad: **A**lta · **M**edia · **B**aja · **I**nfo. Navegador entre paréntesis.

| ID | Sev | Hallazgo |
|---|---|---|
| MAS-01 | M | **El error boundary enseña `error.message` crudo.** Con la red intermitente (WebKit, 40 s de conexión que cae y vuelve) la pantalla queda en «Algo ha fallado» con *«Failed to load chunk /_next/static/chunks/…turbopack…»*. `app/(app)/error.tsx:31` pinta `{error.message}`. Captura `mas-flap-webkit.png`. En Chromium la misma prueba dejó la página de error del navegador (`mas-flap-chromium.png`). |
| MAS-02 | M | **`/calendario/dia/<fecha de formato válido pero imposible>`** (`9999-99-99`, `0000-01-01`, `2026-02-29`, `2026-13-01`, `2026-11-31`) → «Algo ha fallado · No hemos podido cargar las actividades de este día» con «Reintentar» (que nunca puede funcionar). Los formatos mal formados sí dan 404 amable (`-1`, `hoy`, emoji, `2026-11-09T25:00`). La fecha llega a la BD y falla ahí. Capturas `mas-despistado-chromium-13/14/16/17/18.png` (Chromium; en WebKit la pantalla salió sin título detectable, sin confirmar). |
| MAS-03 | M | **Timeouts de BD bajo carga moderada** (`canceling statement due to statement timeout`) en lecturas de producción: `actividades.leer` (29 en una pasada de `/calendario`), `leerParaPicos`/`getPicosForAthlete` (10-11 c/u en `/analitica`), `grupo_feed`, `grupo_rankings_semana`, `grupo_metas_mes`, `grupo_mis_estadisticas_para_insignias`, `getAthleteTotalsForAthlete` (`/zonas`, `/ajustes/tiempo`), `metrics-sql.leerCargaDeAtletas`. Los provoca la persona «impaciente» (10 pestañas, toques en ráfaga) y aparecen también en serie (`/actividades`). La UI degrada sin error boundary, pero no hay reintento ni aviso de datos parciales. Ojo: parte pudo ser carga que generé yo. |
| MAS-04 | M | **Cuenta de prueba (Carla) sin permisos** en dos pantallas: `/calendario/dia/<fecha>` → `permission denied for function fn_microcycle_managed_by_coach` (7×) y `/actividades/tp-…` → `permission denied for table trainingpeaks_activities` (code 42501, 11×). Visto en el monkey Chromium antes de que muriera su sesión; **no pude ver qué pinta la UI**. Con Gonzalo no aparece. Revisar GRANT/RLS de esas dos rutas para el rol `authenticated`. |
| MAS-05 | M | **Pantalla en blanco los primeros segundos en 3G + CPU×6** (400 kbps, 450 ms, dev): a los 2,5 s no hay ni esqueleto en 7 de 12 rutas (`/`, `/calendario`, `/actividades`, `/coach`, `/grupo`, `/zonas`, `/donde-entrenar`, `/calendario/dia/…`); carga completa 23-31 s por ruta. Cifras de dev; confirmar en un despliegue. |
| MAS-06 | B | **Escrituras al abrir, sin gesto del usuario.** `Hoy` dispara 3 server actions al montar (`traerMisActividades`, aviso de calor, insignia reciente); `/grupo` marcó la misma insignia 13-14 veces en una pasada de toques. Por diseño, pero con 2 contextos o recargas se duplican; conviene comprobar idempotencia. No se puede probar el estado «pendiente/deshabilitado» de un botón con el POST abortado (resuelve al instante), así que **el doble toque sobre botones de escritura no se pudo evaluar**: 3 toques = 3 POST en `/calendario/dia/…` (feedback), pero eso es consecuencia del abort. |
| MAS-07 | B | **Campos sin `maxlength`** que aceptan 5.000 caracteres: `/zonas` (`threshold_pace`, `css_swim`), `/ajustes/borrar-cuenta` (`confirmacion`), buscador de municipio en `/ajustes/tiempo`, `/login` (email y contraseña), `/recuperar` (email). Con tope correcto: coach 2.000, feedback 1.000, dónde entrenar 300, alta 40. Los campos numéricos rechazan texto. Validación de servidor no probada (no se envió nada). |
| MAS-08 | B | **Al volver a la app no se refresca nada**: disparar `visibilitychange`/`focus`/`online` + cambiar de pestaña → 0 GET nuevos en 8 rutas × 2 navegadores. Tras horas en segundo plano (PWA) los datos pueden estar viejos hasta navegar. |
| MAS-09 | B | **Sin offline real.** El service worker no se registra (0 registros) salvo que el atleta active push; sin red, reabrir la PWA (`start_url=/`) = página de error del navegador (Chromium `ERR_INTERNET_DISCONNECTED`, WebKit «internal error»). Tocar una pestaña sin red no navega y no se observó aviso (texto idéntico). `mas-sw-offline-*.png`. |
| MAS-10 | B | **Primer arranque: el tutorial secuestra los deep links.** Con el tutorial sin ver (cuenta Gonzalo, `localStorage` vacío) cualquier URL profunda (`/ajustes`, `/calendario`, `/coach?hilo=…`) termina en `/` bajo el `<dialog>` modal. Un push a un hilo de chat en el primer arranque aterrizaría en Hoy. Evidencia: `out/p4-despistado-chromium-CON-TUTORIAL.json`. |
| MAS-11 | B | `/actividades/%E0%A4%A` (percent-encoding inválido) → página «400» cruda de Next, fuera del diseño. |
| MAS-12 | I | `/poner-contrasena` sin token: ~1 s en blanco antes de «Este enlace ya no vale.» (`mas-sinsesion-webkit-_poner_contrasena.png`). |
| MAS-13 | I | Cambio de hora y husos: UTC+13 (Tongatapu), UTC−11 (Pago_Pago), UTC+14 (Kiritimati), 23:59:50→00:00:05 de fin de año, 25-oct-2026 y 28-mar-2027 02:30 Madrid, en Chromium y WebKit: **0 errores de hidratación, 0 `pageerror`**, cabeceras de día correctas. «Hoy» lo fija el servidor/zona del atleta, no el reloj del dispositivo (con el reloj en 2027 la app sigue en «Lunes 9 de noviembre»): coherente con una app de plan, pero un viajero en otro huso verá su «hoy» desfasado. `/tiempo/<fecha fuera de previsión>` sale sin título (no se llegó a capturar). |

### Lo que aguantó (positivo)

- **0 XSS**: 22+ vectores (`<script>`, `<img onerror>`, SQL, `{{7*7}}`, null/RTL, 5.000 caracteres, emoji ZWJ) en rutas, query y
  campos escritos: 0 diálogos, 0 `innerHTML` sin escapar.
- **0 redirecciones abiertas**: `login?next=//evil.com`, `https://evil.com`, `javascript:` se ignoran.
- **Sin sesión**: las 14 rutas protegidas acaban en `/login`; sesión con cookie basura, no-JSON, vacía o caducada → `/login` sin
  bucles (≤5 navegaciones) ni error 5xx. Rutas inexistentes (`/no-existe`, `/CALENDARIO`, `/%`) → 404 con diseño propio.
- **IDs absurdos** (`/actividades/` + emoji, SQL, `../../etc/passwd`, `%00`, 5.000 «A») → «No encontramos esa pantalla».
- 10 pestañas a la vez: 10/10 en 200, 38,7 s (Chromium) / 30,0 s (WebKit); atrás durante la carga, recarga a mitad de
  navegación y avance/retroceso: 0 pantallas rotas (los 2 `about:blank` de WebKit son salir por detrás del primer historial).
- Dos contextos con la misma sesión navegando en bucle: 0 expulsiones al login; misma cookie en ambos.
- PWA reabierta con el estado guardado (2 veces, ambos navegadores): sigue autenticada, 2,8-8,2 s.
- bfcache: `persisted=false` en todos los pares, pero Playwright headless suele desactivarlo; **no concluyente**.

## 3. Por persona

**El impaciente** (`p1`): 14 pantallas, doble/triple toque en cada elemento visible; 0 blancos, 0 boundaries.
Chromium 126 escrituras abortadas, WebKit 40. 10 pestañas, atrás/adelante/recarga: ver arriba. MAS-03 y MAS-06.

**El del metro** (`p2`): 3G+CPU×6 (CDP, solo Chromium; WebKit solo latencia de 450 ms). Offline a mitad de uso, flapping
40 s, SW permitido. Ver MAS-01, 05, 09. Tras flapping ambos navegadores necesitaron recarga manual.

**El monkey** (`p3`): ver cifras. 0 `pageerror`, 0 boundaries, 0 crashes. Salidas de ruta: 3-19 por pantalla (enlaces
reales). Las alertas de «blanco» de las primeras pasadas fueron carga del dev server (descartadas por `p6`).
WebKit: monkey completo hasta `/donde-entrenar`; `/grupo`, `/integraciones`, `/objetivos`, `/zonas` y las 4 dinámicas
**sin cubrir**; el JSON no se guardó (proceso terminado a mano), solo el log.

**El despistado** (`p4`, `p9`): ver MAS-02, 07, 10, 11, 13 y la lista de lo que aguantó.

**El multitarea** (`p5`): dos contextos, visibilidad (MAS-08), bfcache, PWA reabierta (MAS-09).

## 4. Cómo reproducir

```
cd scripts/testing-masivo
node refrescar-sesion.mjs <nombre>          # tras regenerar la sesión; deja out/sesion-viva*.json
bash cadena.sh "chromium webkit" out/sesion-viva.json     # p4 → p5 → p1 → p2, EN SERIE
node p3-monkey.mjs chromium 500 out/sesion-viva.json      # START=3 para saltar las 3 primeras rutas
node p9-inputs-publicos.mjs chromium                      # sin sesión, seguro en paralelo
```
Usar `MSYS_NO_PATHCONV=1` en Git Bash si se pasan rutas que empiezan por `/` (convierte `/calendario` en
`C:/Program Files/Git/calendario`; me pasó). `TOUR=1` deja el tutorial activo (por defecto se da por visto).
**Nunca dos procesos a la vez con la misma sesión.**

## 5. Lo que NO se pudo hacer

- **Sesiones muertas** (§0): quedaron sin ejecutar `p10-sondas.mjs` (capturas de MAS-02 en WebKit, `/tiempo` fuera de
  previsión, aviso offline), la repetición del monkey de WebKit y ver la UI de MAS-04.
- Doble toque en botones de escritura reales (§MAS-06) y cualquier validación de servidor: exigen enviar.
- bfcache real y offline con SW registrado (requiere activar push, que es una escritura).
- Throttling de CPU/ancho de banda en WebKit (no hay CDP); `gremlins.js` no se instaló (bucle propio equivalente).
- Producción real: todo contra `next dev`; rendimiento y mensajes de error de un build serán distintos.

## 6. Datos que conviene revisar con BD

`fn_microcycle_managed_by_coach` (EXECUTE) y `trainingpeaks_activities` (SELECT) para `authenticated` en la cuenta de
prueba; `statement_timeout` y los índices de `actividades.leer`, `grupo_feed`, `grupo_rankings_semana`.

## 7. Cobertura por cuenta

Monkey Chromium y las pruebas de la primera mitad (`p0`, parte de `p4`) con **Carla**; el resto con **Gonzalo** (cuenta
con tutorial sin ver, neutralizado por defecto desde `lib.mjs`). El id de actividad de Carla
no llegó a probarse con la sesión de Gonzalo (comprobación de actividades ajenas pendiente).
