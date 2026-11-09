# QA de Nexo en móviles simulados — 9 nov 2026

Local (`localhost:3000`, repo `entrenos-atleta`, `next dev`), atleta de prueba Carla, solo lectura. **[V]** medido o visto en pantalla; **[S]** lectura de código o inferencia (no verificado en dispositivo). Capturas en `docs/qa/capturas/disp-*.png` (solo una selección: 109 de 232; el resto queda reproducible con el script). Código del arnés (sin commit): `entrenos-atleta/scripts/dispositivos/probar.mjs` (recorrido), `resumen.mjs` (tablas) y `sw.mjs` (registro del service worker).

## Límite que condiciona todo lo demás

Playwright WebKit en Windows es el **motor** de Safari (WebKit 26.5), **no iOS**: no hay `env(safe-area-inset-*)` (da 0px/0px/0px/0px), ni barra dinámica de Safari, ni teclado real, ni modo «pantalla de inicio», ni push (aquí `Notification` y `PushManager` ni existen). Así que lo de abajo prueba **maquetación, CSS, JS y errores en el motor de Safari** y deja SIN probar lo propio de iOS. La parte iOS real solo se verifica en un iPhone (ver sección de emulación).

## Qué se probó

- **12 perfiles**: iPhone SE (descriptor Playwright = 320x568, la 1.ª generación; el SE real de 2.ª/3.ª es 375x667), iPhone 13 (390x664 de Safari), iPhone 15 Pro Max (430x739), iPhone 15 Pro horizontal (734x343), Galaxy S9+ (320x658), Galaxy S24 (360x780), Pixel 7 (412x839), iPad Mini (768x1024), iPad Pro 11 (834x1194), 320x568 en Chromium y en WebKit, e iPhone 13 en Chromium (mismo viewport y UA que el de WebKit, para aislar el motor). WebKit para iPhone/iPad, Chromium para Android.
- **Cobertura**: iPhone SE, iPhone 13 y Pixel 7 con las 24 pantallas (Hoy, Calendario, día 3-nov y día de hoy, Analítica, Grupo, Coach, Ajustes + disponibilidad/tiempo/borrar-cuenta, Actividades y una actividad, Zonas, Objetivos, Integraciones, Dónde entrenar, Tiempo, y sin sesión: login, recuperar, alta, privacidad, términos, raíz). El resto, con 12 «núcleo» (Hoy, Calendario, día, Analítica, Grupo, Coach, Ajustes, disponibilidad, actividad, login, alta, privacidad) por tiempo (el dev iba lento: 25 s por pantalla con varios procesos a la vez). `n/d` = no ejecutada, no «correcta».
- **Extras**: modo oscuro (iPhone 13 y Pixel 7), «instalada» simulada (`navigator.standalone` + `display-mode: standalone`), teclado simulado (viewport al 52 % de alto con el campo enfocado), hoja «Añadir a pantalla de inicio», registro de `/sw.js`.
- No se tocó nada: ni guardar, ni enviar, ni borrar. Sin IA, sin BD. No usé la sesión de `gonzalo.json` (es un atleta real de un entrenador real; lo de las pantallas sale igual con Carla).

## Matriz dispositivo × pantalla

**OK** = carga con la sesión esperada, sin `pageerror`, sin HTTP ≥400, sin scroll horizontal. **OK\*** = OK pero con objetivos táctiles <44 px o campos <16 px (ver D-03). **FALLO** = ninguna en esta tirada.

| Pantalla | iPhone SE | iPhone 13 | iPhone 15 Pro Max | iPhone 15 Pro horizontal | Galaxy S9+ | Galaxy S24 | Pixel 7 | iPad Mini | iPad Pro 11 | 320x568 chromium | 320x568 webkit | iPhone 13 en chromium |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| hoy | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| calendario | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| dia-0311 | OK | OK* | OK* | OK | OK* | OK* | OK | OK | OK | OK | OK | OK |
| dia-hoy | OK* | OK* | n/d | n/d | n/d | n/d | OK | n/d | n/d | n/d | n/d | n/d |
| analitica | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| grupo | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| coach | OK* | OK* | OK* | OK* | OK* | OK* | OK | OK | OK | OK | OK | OK |
| ajustes | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| ajustes-disponibilidad | OK* | OK* | OK | OK | OK* | OK* | OK* | OK | OK | OK* | OK* | OK* |
| ajustes-tiempo | OK | OK | n/d | n/d | n/d | n/d | OK | n/d | n/d | n/d | n/d | n/d |
| ajustes-borrar-cuenta | OK | OK | n/d | n/d | n/d | n/d | OK | n/d | n/d | n/d | n/d | n/d |
| actividades | OK | OK | n/d | n/d | n/d | n/d | OK | n/d | n/d | n/d | n/d | n/d |
| actividad | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| zonas | OK | OK | n/d | n/d | n/d | n/d | OK | n/d | n/d | n/d | n/d | n/d |
| objetivos | OK | OK | n/d | n/d | n/d | n/d | OK | n/d | n/d | n/d | n/d | n/d |
| integraciones | OK | OK | n/d | n/d | n/d | n/d | OK | n/d | n/d | n/d | n/d | n/d |
| donde-entrenar | OK | OK | n/d | n/d | n/d | n/d | OK | n/d | n/d | n/d | n/d | n/d |
| tiempo-hoy | OK* | OK* | n/d | n/d | n/d | n/d | OK* | n/d | n/d | n/d | n/d | n/d |
| login | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| recuperar | OK | OK | n/d | n/d | n/d | n/d | OK | n/d | n/d | n/d | n/d | n/d |
| alta | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| privacidad | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| terminos | OK | OK | n/d | n/d | n/d | n/d | OK | n/d | n/d | n/d | n/d | n/d |
| raiz-sin-sesion | OK | OK | n/d | n/d | n/d | n/d | OK | n/d | n/d | n/d | n/d | n/d |


### Totales por dispositivo

| Dispositivo | Motor | Viewport | Pantallas con scroll-X | Páginas con pageerror | Objetivos <44 (suma) | Objetivos <32 (suma) | Campos <16px (suma) | Tiempo |
|---|---|---|---|---|---|---|---|---|
| iPhone SE | webkit | 320x568 | - | 0 | 20 | 12 | 0 | 629s |
| iPhone 13 | webkit | 390x664 | - | 0 | 41 | 33 | 0 | 259s |
| iPhone 15 Pro Max | webkit | 430x739 | - | 0 | 28 | 28 | 0 | 336s |
| iPhone 15 Pro horizontal | webkit | 734x343 | - | 0 | 1 | 1 | 0 | 178s |
| Galaxy S9+ | chromium | 320x658 | - | 0 | 24 | 17 | 0 | 184s |
| Galaxy S24 | chromium | 360x780 | - | 0 | 42 | 28 | 0 | 164s |
| Pixel 7 | chromium | 412x839 | - | 0 | 15 | 0 | 0 | 398s |
| iPad Mini | webkit | 768x1024 | - | 0 | 0 | 0 | 0 | 65s |
| iPad Pro 11 | webkit | 834x1194 | - | 0 | 0 | 0 | 0 | 87s |
| 320x568 chromium | chromium | 320x568 | - | 0 | 7 | 0 | 0 | 196s |
| 320x568 webkit | webkit | 320x568 | - | 0 | 7 | 0 | 0 | 139s |
| iPhone 13 en chromium | chromium | 390x664 | - | 0 | 7 | 0 | 0 | 92s |



Nota sobre «Objetivos <44»: las columnas de iPhone SE, iPhone 13, 15 Pro Max, 15 Pro horizontal, Galaxy S9+ y S24 **incluyen** los radios del RPE (`input` de 1x1 px ocultos visualmente; la etiqueta es el objetivo real) porque el filtro se añadió después de esas tiradas. Los números fiables son los de Pixel 7, iPad, los 320 y iPhone 13 en Chromium; los reales son los de D-03.

## Qué NO falló (los controles que se pedían)

- **Desborde horizontal**: ninguno, en ningún perfil ni pantalla (incluido 320 px). [V]
- **`pageerror`**: 0. **HTTP ≥400**: 0. **Fuentes**: Schibsted Grotesk (`nexoLatin`) carga (`loaded`) en WebKit y Chromium; los `error` que sale en WebKit son de `__nextjs-Geist` (overlay de Next dev), no de la app. [V]
- **Campos <16 px (zoom de iOS al enfocar)**: 0 en todas las pantallas; el chat y la nota miden 16 px. [V]
- **Barra inferior frente a la barra de Safari / `100vh`**: la app no usa `100vh` en ningún sitio: `h-dvh overflow-hidden` con scroll interno (`app-shell-wrapper.tsx`), `100dvh`/`100svh` en el resto; `dvh/svh/lvh` soportados en WebKit. Como la barra es parte del shell (no `position: fixed`), no puede quedar tapada por la barra dinámica ni tapar el final del contenido. Solo son `fixed` el tutorial, `pair-modal` y el «tirar para recargar». [V+S]
- **`backdrop-filter`**: funciona en WebKit (`CSS.supports` true; 17 elementos con blur en Hoy). En Chromium solo falla la variante con prefijo `-webkit-`, que no se usa. [V]
- **Teclado simulado** (iPhone 13, Pixel 7, 320x568 en ambos motores): el campo del coach y la nota del día quedan dentro del viewport y no tapados. [V simulado; teclado real S]
- **`color-scheme`**: `light` por defecto con conmutador manual (decisión documentada en `globals.css`); la app **no** sigue `prefers-color-scheme`, así que los móviles en oscuro la ven en claro (las capturas `-oscuro-` son idénticas a las claras). No es fallo, es el diseño. [V]
- **PWA**: manifiesto correcto (`display: standalone`, `orientation: portrait`, `start_url /`, `scope /`, 5 iconos todos 200 incluida la versión maskable), `apple-touch-icon` 180x180 con 200, `apple-mobile-web-app-title`, `status-bar-style: default`, `viewport-fit=cover`, `theme-color #121A26`, 11 imágenes de arranque `apple-touch-startup-image`, `format-detection: telephone=no`. [V]
- **Service worker**: la app **no lo registra en `next dev`** a propósito (`canUseServiceWorker` exige producción), por eso `ready:false` en el recorrido. Registrado a mano (`sw.mjs`) **sí es registrable** en WebKit (iPhone 13 y iPad Pro) y en Chromium (llega a `activating`, `/offline.html` 200). [V]
- **Hoja «Añadir a pantalla de inicio»** [V]: con UA iPhone sale «Toca Compartir en la barra de Safari → Elige Añadir a pantalla de inicio → Listo» (Hoy y Ajustes; `disp-iphone-13-instalar-hoja.png`). Con UA Android sale «menú del navegador → Instalar aplicación o Añadir a pantalla de inicio» (en Chrome real con `beforeinstallprompt` sería el botón nativo). Una vez «instalada» (simulada) el botón desaparece de Hoy y de Ajustes, como debe.

## Comparación WebKit vs Chromium

Mismo viewport y UA (iPhone 13 y 320x568, cada uno en ambos motores): **sin diferencias de maquetación** (`scrollWidth`, alto del documento, nº de elementos con blur y objetivos <44 coinciden pantalla a pantalla). Las diferencias son de APIs, no de pintado:

| | WebKit (Windows, motor de Safari) | Chromium (Android) |
|---|---|---|
| `Notification` / `PushManager` / `pushManager` en el SW | no existen | existen; permiso `denied` en headless, `permissionState` = `prompt` |
| `beforeinstallprompt` | no | sí (en Android el botón instala con un toque; en iOS solo hoja de pasos) |
| `/sw.js` registrable | sí | sí |
| `startViewTransition`, `:has`, `color-mix`, container queries, `oklch`, `text-wrap: balance` | sí | sí |
| UI de avisos en Ajustes | «Este navegador no los admite. Instala la app.» | «Activar avisos» |

Que Safari de Windows no tenga push no dice qué pasa en un iPhone: en iOS 16.4+ `PushManager` solo aparece con la app instalada, y eso hay que mirarlo en un iPhone real (ver D-05).

## Hallazgos

| ID | Sev | Dispositivo / pantalla | Qué pasa | Captura |
|---|---|---|---|---|
| D-01 | **P2** [V alto, S notch] | iPhone horizontal 734x343 (todas) | El contenido útil queda en ~250 px: cabecera + tira de semana + un hueco de tarjeta, con la barra de 5 pestañas y el botón «N» (~45 px) debajo. Además la app **no usa `env(safe-area-inset-left/right)`** en ningún sitio (solo top/bottom) con `viewport-fit=cover`: en un iPhone con notch/Dynamic Island en horizontal, los iconos de los extremos de la barra y el texto del borde irían bajo el recorte. El manifiesto fija `orientation: portrait` (instalada gira poco, pero en Safari sí) | `disp-iphone-15-pro-horizontal-hoy.png`, `...-coach.png` |
| D-02 | **P2** [V] | 320x568 (SE 1.ª gen / Galaxy S9+ 320 / móviles pequeños) · Hoy | El botón central «N» de la barra, elevado, **tapa el CTA «Hecho según el plan»** hasta que se hace scroll; la tira de la semana se corta en «S 14» (el domingo, fuera de pantalla). Con alto 568 el primer pantallazo no deja ver la acción principal | `disp-iphone-se-hoy.png`, `disp-320x568-webkit-hoy.png` |
| D-03 | P2 [V] | Ajustes > Disponibilidad (todos los móviles); Tiempo > «Comparar» | Los 7 botones de día miden **34x44 (320 px), 39-43x44 (390-412 px)**: por debajo de 44 px de ancho. En Tiempo, «Comparar» 115x36. En Pixel 7, los únicos <44 reales son los 14 de disponibilidad (los 7 días, contados con su pareja) y «Comparar»; en las demás pantallas todo ≥44. Coach: 1 más <44 en iPhone 13 | `disp-pixel-7-ajustes-disponibilidad.png`, `disp-iphone-se-ajustes-disponibilidad.png` |
| D-04 | P3 [S] | iOS · hoja «Añadir a pantalla de inicio» | Dice «en la barra de Safari»: en Chrome/Firefox/Edge de iOS (que también pueden añadir) y en iPad (el botón Compartir está arriba) el texto no encaja. Sin captura de iPad de la hoja (no se ejecutó) | `disp-iphone-13-instalar-hoja.png` |
| D-05 | P3 [S, sin verificar en iOS] | Avisos push en iOS | Todo depende de un iPhone real en iOS ≥16.4 con la app instalada. Aquí solo se ve que la UI dice «Este navegador no los admite. Instala la app.» cuando no hay `PushManager`, **también en la simulación de «instalada»** (porque el motor no lo tiene). Hay que comprobar en un iPhone real que, ya instalada, cambia a «Activar avisos» y que el permiso se pide desde un gesto | `disp-iphone-13-instalada-ajustes.png` |
| D-06 | P3 [V + S] | `<head>` | Solo existe `mobile-web-app-capable`; **falta `apple-mobile-web-app-capable`** (Next solo emite el primero). iOS ≥16.4 lee el manifiesto (`display: standalone`) y no hace falta, pero iOS más antiguos y algunas rutas de «Añadir a inicio» lo usan. Verificar en dispositivo antes de darlo por problema | — |
| D-07 | P3 [V + S] | Pantallas de arranque iOS | Hay 11 tamaños de iPhone (de 750x1334 a 1320x2868). **No hay para iPad** (768x1024, 834x1194, etc.) ni para el iPhone Air/17 (420x912); en esos dispositivos la app instalada arranca en blanco hasta hidratar. Menor: la app es «de móvil» | — |
| D-08 | P3 [V] | Todas las rutas, solo `next dev` | `console.error` «Next.js encountered uncached data / runtime data during prerendering» en ~18 rutas (en WebKit y Chromium): ruido de `cacheComponents` en dev, ningún `pageerror`. Convendría confirmar que no sale en producción y que cada `fetch`/`cookies()` queda bajo `<Suspense>` | — |
| D-09 | P3 [V] | Coach a 320 px | El placeholder se corta («Escribe un mensaj…») y con el teclado simulado la barra de pestañas se queda encima y deja ~130 px de mensajes (ya anotado en N-09 del 8-nov) | `disp-320x568-webkit-coach.png`, `disp-iphone-13-teclado-coach-chat.png` |
| D-10 | Info | Sesión de Playwright | Dos veces se invalidó `tests/.auth/atleta-prueba.json` a media tirada (varios procesos rotando el mismo refresh token; el estado quedó con 0 cookies). Lo regeneré con el `auth.setup` del propio repo (re-login de Carla con las credenciales de `.env.local`). Quien use ese fichero a la vez se lo encontrará caducado | — |

## Qué no se pudo probar (y por qué)

- **iOS real**: safe-area (notch, Dynamic Island, indicador de inicio), barra de Safari que se encoge, teclado real (`visualViewport`), rubber-band, modo instalado y arranque con splash, push, vibración/háptico, geolocalización (`/ajustes/tiempo` «tu ubicación»), `window.print`/compartir. Playwright WebKit de Windows no es iOS.
- **Android real**: Chrome de Android con `beforeinstallprompt` real, push, barra de navegación gestual, teclado real, notch de Pixel/Galaxy. Chromium emulado sí da UA, viewport, touch.
- **Dark mode del sistema**: se probó, pero la app lo ignora por diseño.
- **Producción**: todo es dev local (HMR, overlay de Next, sin SW).
- **Rendimiento en gama baja** (CPU/red): no medido.

## Emuladores: qué es viable

### Esta máquina

| Dato | Valor |
|---|---|
| Equipo | Acer Aspire A14-53M, Windows 11 Home 10.0.26200 |
| CPU | Intel Core Ultra 7 258V (8 núcleos; Lunar Lake: VT-x y EPT) |
| RAM | 31,6 GB |
| Disco libre en C: | 251,6 GB (de 970 GB; usados 700 GB) |
| Virtualización | `HypervisorPresent = True`; `systeminfo`: «Se detectó un hipervisor» (VBS activo: `EnableVirtualizationBasedSecurity = 1`; `HvHost` y `vmcompute` en ejecución); existe `WinHvPlatform.dll`. `VirtualizationFirmwareEnabled = False` es lo normal cuando el hipervisor de Windows ya ha tomado el control |
| Qué no pude comprobar | El estado de la característica «Plataforma del hipervisor de Windows» (WHPX): `Get-WindowsOptionalFeature` exige elevación. Se sabe a ciencia cierta con `emulator -accel-check` tras instalar |

Conclusión: **viable**. El emulador de Android en Windows usa WHPX (Microsoft); con VBS ya activo, WHPX es justo la ruta soportada. El controlador alternativo AEHD no es opción: Google lo retira el 31-dic-2026 y exige que Hyper-V esté desactivado. Si `-accel-check` dijera que WHPX no está activo, habría que marcar «Plataforma del hipervisor de Windows» en «Activar o desactivar características de Windows» y reiniciar (una vez; lo haría él, es un cambio de sistema).

### Opciones de Android (todo gratis; **no descargado nada**, a la espera de su OK)

Tamaños sacados de los repositorios oficiales de Google (`dl.google.com/android/repository`) y de developer.android.com/studio hoy.

| Opción | Descarga | Detalle |
|---|---|---|
| **A. Solo línea de comandos** (recomendada) | cmdline-tools **155,7 MB** + emulator **≈461 MB** (v37.3.8, Windows) + platform-tools **≈10-17 MB** + imagen de sistema (abajo) = **≈2,4 GB** | Sin IDE. `sdkmanager` instala, `avdmanager` crea el AVD, `emulator -avd` lo arranca; `adb` para reenviar puertos. Ocupa más en disco que lo descargado (el AVD reserva su partición de datos, varios GB) |
| B. Android Studio + AVD | instalador **1,5 GB** (Android Studio Rabbit 2 \| 2026.2.2 Patch 1) + lo mismo del SDK ≈ **3,9 GB** | Interfaz para crear AVD con perfiles Pixel/Galaxy y devtools; innecesario para ver Chrome |

Imágenes de sistema (`x86_64`, con Google Play, que incluye Chrome actualizable): **Android 35 = 1.762 MB** (la tomaría; Android 14 `34` = 1.511 MB; Android 36 = 1.925 MB; 37.0 = 2.233 MB; la variante `ps16k` de 35 = 1.510 MB). Sirve cualquier Chrome de Android al día.

Cómo se probaría Nexo (cuando lo apruebe):
1. Dev en marcha (ya enlaza `0.0.0.0:3000`).
2. En el emulador, Chrome → `http://10.0.2.2:3000`. **Mejor** `adb reverse tcp:3000 tcp:3000` y abrir `http://localhost:3000`: así cuenta como **contexto seguro** (service worker, push, instalación, geolocalización funcionan) y se evita `allowedDevOrigins`. Con `10.0.2.2` no es contexto seguro y además hay que añadir `10.0.2.2` a `allowedDevOrigins` en `next.config.ts` (hoy no está).
3. `chrome://inspect` en el Chrome del PC permite depurar el del emulador.
4. Para probar push/SW de verdad hay que servir en producción (`next build && next start`, no con `.next` compartido con el dev) o desplegar un preview.

### iOS

- **iOS Simulator es SOLO macOS** (parte de Xcode). En Windows no existe y la licencia de Apple prohíbe virtualizar macOS en hardware que no sea Apple. No hay emulador de iOS en Windows.
- Lo más fiel a Safari en Windows es lo que ya se hizo: Playwright WebKit (WebKit 26.5). Sirve para maquetación, CSS y JS; **no** para safe-area, barra dinámica, teclado, standalone ni push.
- Servicios en la nube con iPhone **reales** (todos exigen **cuenta**, no creo ninguna; los cupos gratuitos cambian, comprobar en su web): BrowserStack (Live, prueba gratuita limitada en minutos; para localhost usa su túnel «Local»), LambdaTest (plan gratuito con minutos mensuales limitados), Sauce Labs (prueba gratuita limitada). Para web basta una URL pública o el túnel que ellos dan.

### Probarlo en su iPhone o Android reales (gratis, lo más fiel)

1. **Red local, sin HTTPS** (solo maquetación; sin SW, push, instalación ni GPS porque no es contexto seguro): PC y móvil en la misma Wi-Fi; IP del PC **192.168.18.9** (Wi-Fi «Cableworld_FDA3 5G»). El dev ya escucha en `0.0.0.0:3000`; el cortafuegos tiene reglas de entrada para Node en perfil **Público** (la red está marcada como Pública, que es donde sí permiten). Falta añadir `allowedDevOrigins: ["192.168.18.9"]` en `next.config.ts` (hoy no hay) y reiniciar el dev; si no, Next bloquea los recursos de desarrollo y la página puede quedarse sin hidratar. Abrir `http://192.168.18.9:3000` en el móvil. Si el router aísla clientes Wi-Fi no conectará.
2. **Android por USB (más fácil y con contexto seguro)**: activar «Opciones de desarrollador» > «Depuración USB», cable, `adb reverse tcp:3000 tcp:3000` (platform-tools ≈10-17 MB), abrir `http://localhost:3000` en Chrome; con `chrome://inspect` ve la consola del móvil. SW, push e instalación funcionan.
3. **HTTPS gratuito para iPhone** (el único camino a PWA/push reales sin Mac): túnel **Cloudflare quick tunnel** (`cloudflared tunnel --url http://localhost:3000`; gratis, **sin cuenta**, ≈40 MB el binario, da `https://<aleatorio>.trycloudflare.com`; añadir `*.trycloudflare.com` a `allowedDevOrigins`). Ojo: la URL es pública mientras corre (que entre solo con Carla de prueba) y los push necesitan la VAPID de Nexo en ese entorno. ngrok gratis **exige cuenta**: descartado. Alternativa sin túnel: un preview de Vercel de una rama (HTTPS real, pero implica push/commit, que no he hecho).
4. En iPhone sin Mac no hay inspector de Safari; para ver errores, un script tipo `eruda` temporal o mirar el resultado.

### Propuesta (necesita su aprobación; no instalé nada)

Prioridad 1: **iPhone real + túnel Cloudflare** (≈40 MB, 10 min): es lo único que cubre D-01, D-05, D-06 y el push de iOS. Prioridad 2: **Android real por USB** (≈10-17 MB). Prioridad 3: **solo cmdline-tools + emulator + imagen Android 35** (≈2,4 GB) si quiere probar muchos perfiles Android sin móvil. Android Studio (3,9 GB) no aporta nada para esto.

## Cómo repetir

```
cd entrenos-atleta
npx playwright install webkit chromium           # ya instalados (WebKit 26.5 / v2336)
npx playwright test --project=setup              # si la sesión de Carla caducó
cp tests/.auth/atleta-prueba.json <copia>        # trabajar sobre una copia (rota el refresh token)
E2E_ESTADO=<copia> node scripts/dispositivos/probar.mjs [--nucleo] [--solo "iPhone 13"] --salida <dir>
node scripts/dispositivos/resumen.mjs <dir>
node scripts/dispositivos/sw.mjs
```
