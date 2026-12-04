# Batería de seguridad de «Preparar carrera» (3-dic-2026)

Informe del 3-dic y, el mismo día, los arreglos que aprobó el dueño: los cuatro medios y los bajos útiles (columna
**Estado**). Sin commit. Las reproducciones de lo arreglado se han movido junto al código que guardan (cada una falló
antes del arreglo y pasa después); en `tests/seguridad/` quedan las demás, y los bajos sin arreglar van con `it.fails`.

**Lo que tiene que pegar el dueño:** la 55 (`docs/entregables/aplicar-en-supabase/55-entrega-con-retraso.sql`) en el
**SQL Editor**: ahora lleva un `drop constraint` (BD-46b) que el MCP rechaza. No hay 56. Antes de poner
`RESEND_API_KEY` en Nexo, poner `NEXT_PUBLIC_APP_URL` en su Vercel (NX-10: sin ella el aviso por correo no se guarda).

## 0. Estado de producción al probar

Lectura con SELECT el 3-dic a las 23:30.

| Qué | Valor |
|---|---|
| Formulario `borja` | `activo = true`, con **«Generar y entregar al recibir» encendido** |
| Secreto `preparar_carrera` | Registrado |
| Peticiones | 2 |
| Migración 55 | **No aplicada** (`informe_auto_vencer` y `informe_aviso_listo_guardar` no existen) |
| `nutricion_firma_dn_activa` | 0 |

Consecuencia: lo que se ha encontrado en la página pública, en la 52 y en el validador de la IA **ya está en producción**.
Lo de la 55 todavía no.

## 1. Recuento

| Severidad | Nº | Hallazgos |
|---|---|---|
| Crítico | 0 | — |
| Alto | 0 | — |
| Medio | 4 | IA-01, BD-46b, NX-05, NX-10 (este último depende de una condición) |
| Bajo | 17 | BD-38b, BD-38a, BD-22b, BD-31, BD-35b, IA-02/03, IA-04, NX-01, NX-02, NX-03, NX-04, NX-06, NX-07, NX-08, NX-09, NX-11, NX-12 |

**Arreglados (3-dic):** IA-01, BD-46b, NX-05, NX-10 (los cuatro medios) y BD-38b, IA-02/03, IA-04, NX-01, NX-02, NX-04.
**No arreglados (bajos):** BD-38a, BD-22b, BD-31, BD-35b, NX-03, NX-06, NX-07, NX-08, NX-09, NX-11, NX-12 (el porqué,
en la columna Estado).
| Informativo | 5 | NX-13, NX-14, NX-15, NX-16, superficie de inyección de prompt |

**Gasto en IA: 0,00 €.** No se hizo ninguna generación real; el porqué está en el §4.

## 2. Hallazgos, de más a menos grave

### Medio

#### IA-01 · La prosa de la IA deja pasar cifras inventadas escritas con letras

**Qué pasa.** `validarTextoDeIa` (en `frases-prohibidas.ts`), el validador de la prosa del informe, tiene su propia lista
de números en letras. Solo cuenta un número si lleva una unidad justo detrás y pertenece a una lista corta. Estos textos
pasan:

- «A partir del kilómetro treinta»
- «En el kilómetro veintiocho»
- «a las siete de la mañana»
- «cada cuarto de hora»
- «tres cuartos de hora»
- «dieciséis gramos»
- «quinientos mililitros»
- «sesenta g por hora»

Son frases que un modelo escribe con naturalidad, y rompen la regla H-02: las cifras las pone el código, nunca la IA.

El validador bueno ya existe, `numeroEnLetras` de `motor/numeros.ts`, pero solo lo usan las enmiendas y el chat. En
`motor/numeros.ts`, «cuarto de hora» sí se detecta.

**Reproducción.** `tests/seguridad/ia-validadores.test.ts`, bloque IA-01: fallan 8 de 9.

**Arreglo.** En `validarTextoDeIa`:
- usar `numeroEnLetras(texto, datos)` de `motor/numeros.ts`, con `datos` = los valores de los marcadores de ese informe;
- añadir `g` como unidad.

**Alcance.** El validador es común a la prosa de la IA, las reglas, las bibliotecas y el chat de Nexo (espejo
`frases-prohibidas.ts` → `npm run espejo:check`). Más secciones caerán al texto por reglas: hay que medirlo con el juicio
de calidad (`juicio-calidad-29nov.test.ts`) antes de subirlo. Los textos por reglas que digan números en letras empezarían
a fallar sus propias pruebas.

**Estado: arreglado.** `validarTextoDeIa` usa además `numeroEnLetras(texto, valores de los marcadores)` y `g` es unidad.
Dos plantillas de triatlón decían «tres» y se reescribieron («Nadar, pedalear y correr: un solo día»; «…: capítulos de
la misma historia»). «doble» o «dos» sueltos también caen ahora (el criterio de las enmiendas y el chat). Medido sobre las
82 secciones `ia` guardadas en producción (SELECT): solo «en las dos mitades» (2 de `gestion`) habría caído a reglas.
Falta medirlo con generaciones reales (las autoriza el dueño). Prueba: `frases-prohibidas.test.ts` (IA-01).

#### BD-46b · El entrenador no puede aprobar una versión automática que no salió sola

**Qué pasa.** El CHECK `informes_carrera_versiones_automatica` (migración 52) solo admite `aprobacion = 'previa'` sin
quién. Por eso `informe_aprobar` del entrenador falla con **23514** sobre una versión `automatica`. Pasa en estos casos:

- la versión quedó en borrador porque el interruptor se apagó a mitad (52, **en producción**);
- se detuvo con `informe_auto_detener` (55);
- la tomó o la editó él (55).

La cabecera de la 55 promete «detenerlo… o editarlo y aprobarlo ya», y eso no funciona. El atleta se queda sin plan hasta
que el entrenador regenere una versión nueva. No es una brecha: bloquea la revisión humana.

**Reproducción.** `tests/seguridad/bd-preparar-carrera-44-55.test.ts`, «BD-46b». La ruta del código está en
`lib/preparacion-carrera/motor/ciclo.ts:155`, `entregadaSinRevisar`.

**Arreglo.** Migración nueva que rehaga el CHECK para admitir también `aprobacion = 'manual' and aprobada_por is not
null` en las automáticas. `entregadaSinRevisar` sigue valiendo porque mira `previa`.

**Alcance.** Lleva `drop constraint`, así que se pega en el SQL Editor. Hay que repasar la 52 y la 55 con sus pruebas
PGlite y la bandeja.

**Estado: arreglado DENTRO de la 55** (no aplicada aún; sin 56). §2b rehace el CHECK (`drop constraint if exists` + `add`,
solo si aún es el de la 52; se puede pegar dos veces) para admitir `manual` con quién. §10: el enlace solo dice «sin
revisar» si la aprobación fue `previa`. Cabecera y `LEEME.md` avisan del `drop`. Prueba:
`migracion-entrega-con-retraso.test.ts` §7.

#### NX-05 · `planosDelHotelPublico` no tiene barrera ni tope, y multiplica las consultas por 4

**Qué pasa.** La server action del mapa del hotel no exige la hora firmada, ni BotID, ni tope por IP. La `clave` la elige
el cliente. Cada llamada sin sesión cuesta 4 consultas a Supabase: la RPC del proxy, `informe_publico_formulario` y dos
de `carreras_catalogo`. El formulario está encendido en producción.

Esto se suma a S-18: en Hobby, un pico pausa las dos apps. La regla del WAF sigue sin publicarse.

**Reproducción.** `tests/seguridad/nexo-http/seccion-gh.mjs`: 30 de 30 llamadas responden 200, con IP distintas.

**Arreglo.**
- La misma barrera que «Buscar»: hora firmada de esa clave más el tope por huella de IP.
- Y/o cachear `planosDelHotelDeLaCarrera` por `clave` y `edición` (son datos públicos).
- Publicar la regla de límite del WAF (SEGURIDAD-FORMULARIO §6).

**Alcance.** Solo Nexo: `app/preparar/acciones.ts`, `hotel-del-formulario.ts` y el formulario público.

**Estado: arreglado** (la barrera; el WAF sigue pendiente del dueño). `planosDelHotelPublico` recibe un `FormData` con la
clave, la hora firmada y la trampa, y pasa por `atenderPlanosDelHotel` (`buscar-hotel-publico.ts`): la misma
`barreraDelHotel` que «Buscar» (hora firmada de esa clave, tope por huella de IP con su propio contador y BotID) antes de
tocar la base. Si no pasa, no hay mapa (el punto se elige igual). Prueba: `buscar-hotel-publico.test.ts` (NX-05: de 30
llamadas, 10).

#### NX-10 · El enlace del aviso «ya está listo» se construye con la cabecera Host (depende de una condición)

**Qué pasa.** Con proveedor de correo real, el enlace personal que se cifra y se manda por correo sale de la dirección
pública de la petición. Si falta `NEXT_PUBLIC_APP_URL`, esa dirección sale de `X-Forwarded-Host` / `Origin`, y la
expresión acepta cualquier host https. El resultado es un correo legítimo de Nexo con un enlace a
`https://evil.example/preparar/mis-datos/<ficha>`, mandado a la dirección que escribió el atacante. Sirve para phishing y
para robar la ficha.

En local se reproduce con `X-Forwarded-Host` y `Origin` iguales y ajenos.

**Qué no está claro.** Si en Vercel está `NEXT_PUBLIC_APP_URL`: no pude listar las variables, porque la CLI no está
enlazada en el repositorio. Tampoco si Vercel reescribe esa cabecera. Hoy no hay Resend, así que no se puede explotar.

**Reproducción.** `tests/seguridad/nexo-http/seccion-d.mjs`, variante `ii-correo`.

**Arreglo.** Origen FIJO de configuración. Si falta, cerrar en falso y no guardar el aviso. Nunca construir enlaces con
cabeceras de la petición.

**Alcance.** El aviso «ya está listo» de Nexo (55). Comprobarlo antes de poner `RESEND_API_KEY`.

**Estado: arreglado.** El enlace del aviso sale solo de `direccionConfigurada()` (`lib/direccion-publica.ts`:
`NEXT_PUBLIC_APP_URL` con forma de origen https, o localhost); sin ella, el aviso no se guarda. Nunca de cabeceras.
Pendiente del dueño: poner `NEXT_PUBLIC_APP_URL` en Vercel de Nexo antes del correo. Prueba: `direccion-publica.test.ts`
y `pedir-publico.test.ts` (NX-10).

### Bajo

| id | Qué | Reproducción | Arreglo propuesto · alcance | Estado |
|---|---|---|---|---|
| BD-38b | `informe_publico_pedir` (49) vuelve a meter en `destinatarios_comerciales` un correo que se dio de baja. No mira `private.exclusiones_comerciales`, y el flujo de la 24 sí lo miraba. Lo deja sin verificar, como dice C-04 desde el 30-nov, pero **un tercero** puede volver a apuntar a quien se dio de baja. Hoy no hay enviador, así que es un riesgo latente. | `bd-…test.ts` «BD-38b» | En la RPC: si el correo está excluido, guardar la prueba de la casilla pero no recrear el contacto hasta que verifique. Y regla dura para el futuro enviador: `correo_verificado_at` no nulo y sin exclusión. Alcance: una función (`create or replace`). | **arreglado** en la 55 (§12, `create or replace` de la función de la 49): con exclusión, la casilla queda como prueba en la petición pero el contacto no se recrea. Prueba: `migracion-entrega-con-retraso.test.ts` §8. La regla dura del enviador futuro sigue pendiente (no hay enviador). |
| BD-38a | `destinatarios_comerciales.confirmado_en = now()` para un correo **sin verificar**. El nombre engaña: desde el 30-nov significa «marcó». Un enviador futuro que filtre por `confirmado_en` mandaría correos comerciales a contactos sin verificar. | «BD-38a» | Renombrar o documentar en el enviador, y filtrar SOLO por `correo_verificado_at`. Alcance: el futuro enviador de Resend. | no arreglado (bajo): no hay enviador comercial; se resuelve al escribirlo (filtrar por `correo_verificado_at`). |
| BD-22b | `informe_prevision_guardar`: `clima` y `conflictos` no tienen tope de tamaño (entran 1,5 MB). Exige el secreto. | «BD-22b» | Añadir `octet_length` al CHECK, como en `estructura`. Alcance: migración pequeña. | no arreglado (bajo): exige el secreto; necesita una migración de CHECK aparte. |
| BD-31 | El tope de 3 correos al día se salta con `+etiqueta` (`lola+a@…`). | «BD-31» | Para la huella del contador, quitar `+…` de la parte local. Alcance: `informes_publico_pedir` y `aviso_listo_guardar`. | no arreglado (bajo): sin proveedor de correo no hay spam posible hoy; toca a dos funciones. |
| BD-35b | La prueba de la casilla acepta un texto en blanco (`"   "`) y una `version` numérica o booleana. | «BD-35b» | `btrim` antes de medir y `jsonb_typeof(version) = 'string'`. Alcance: `informe_publico_pedir`. | no arreglado (bajo): prueba débil, no abre nada. |
| IA-02/03 | Los validadores no limpian el guion blando U+00AD, los caracteres de anchura cero ni los homoglifos cirílicos. Las enmiendas y las bibliotecas no juntan los espacios dobles ni los saltos de línea. Así pasan «per­der peso», «perder  peso», «ibupr**о**feno» y «no­venta gramos». Hoy solo puede introducirlos el entrenador (que es de confianza) o un modelo inducido a ello. | `ia-validadores.test.ts` IA-02, IA-03 (bloque IA-05: guion blando) | En `sinTildes` y `normalizado`: quitar `\p{Cf}`, juntar `\s+` y una tabla corta de equivalencias cirílico/griego → latino. Alcance: todos los validadores y el espejo de Nexo. | **arreglado**: `sinEvasiones` (`motor/numeros.ts`) quita `\p{Cf}`, pasa homoglifos cirílicos/griegos a latín y junta huecos; lo usan `normalizado` y `frases-prohibidas.ts` (espejo en Nexo). Prueba: `frases-prohibidas.test.ts` y `numeros.test.ts`. |
| IA-04 | La lista `MARCAS` no tiene GU, Tailwind, Hammer ni Nakd, que son marcas habituales en geles y bebidas. La prosa de la IA podría nombrarlas (H-10). | IA-04 | Ampliar la lista y mantenerla en un solo sitio. Alcance: igual que IA-02. | **arreglado**: GU, Tailwind, Hammer y Nakd en `MARCAS` (la única lista). Prueba: `frases-prohibidas.test.ts`. |
| NX-01 | El matcher del proxy excluye `.png`, `.txt`, `.svg`, etc. `/preparar/borja/x.png` y `/preparar/mis-datos/<ficha>.png` dan **200** con un 404 blando, en vez de un 404 de verdad. **Producción: lo mismo.** No se filtra nada, porque las páginas fallan cerradas. | `seccion-abc.mjs`; producción: `curl -I https://entrenos-atleta.vercel.app/preparar/borja/no-existe-xx.png` → 200 | Añadir `/preparar/:path*` y `/api/preparar/:path*` explícitos al `matcher`. Alcance: `proxy.ts`. | **arreglado**: `/preparar`, `/api/preparar` y las de muestra en el `matcher`, y la puerta exige la forma de cada página (ficha de 64 hex, clave con forma) o da 404 sin preguntar a la base. Prueba: `interruptor.test.ts`. |
| NX-02 | Las rutas de muestra `/formulario-de-muestra/*` y `/enlace-de-muestra/*` dan **200** (404 blando, con el título «… (muestra) · Nexo») en un build de producción. **Producción: 200 sin contenido**, comprobado. El requisito era un 404. | Matriz del §6; `curl https://entrenos-atleta.vercel.app/formulario-de-muestra/maraton-sevilla` | Que el proxy dé un 404 real a esas rutas cuando `formularioDeMuestra()` es null. Alcance: `proxy.ts` e `interruptor.ts`. | **arreglado**: `rutaDeMuestraAbierta` en el proxy (404 real con la muestra apagada); la regla, `muestraEncendida`, en un sitio. Prueba: `interruptor.test.ts`. |
| NX-03 | La muestra solo se protege con `VERCEL_ENV`. Un despliegue de producción fuera de Vercel, o una preview con `PREPARAR_DE_MUESTRA=1`, la sirve, y su «Buscar» llama a Nominatim sin BotID. | Variante (iv) | Exigir además `NODE_ENV !== "production"` o una bandera de build. Alcance: `formulario-de-muestra.ts`. | no arreglado (bajo): requiere un despliegue fuera de Vercel o una preview mal configurada. |
| NX-04 | La versión de la casilla de condiciones (`pc-cond-auto-…`) sale del campo oculto `entrega_automatica` del cliente. Así queda una prueba de consentimiento con una primera capa que no se enseñó. La base sí frena la entrega sin revisión (`apagado`, BD-36). Además, `after()` avisa a la app del entrenador en cada envío. | `seccion-d.mjs` | Derivarla en el servidor de `c.entregaAutomatica` (que se vuelve a leer al pedir). Si no coincide con el campo, «recarga la página». Alcance: `pedir-publico.ts`. | **arreglado**: la variante sale de `c.entregaAutomatica`/`c.conRetraso`; si el campo no coincide, «recarga la página» sin tocar la base (y `after()` solo avisa si el servidor dice automática). Prueba: `pedir-publico.test.ts`. |
| NX-06 | La cola de 1 búsqueda por segundo de Nominatim (`conUnaPorSegundo`) no tiene tope: con N llamadas a la vez, la N-ésima espera N × 1,1 s. | Lectura más simulación | Rechazar si la espera pasa de unos 10 s. Alcance: `hotel/geocodificar.ts` (espejo). | no arreglado (bajo): BotID y el tope por IP ya limitan la cola. |
| NX-07 | El tope de búsquedas por IP va en memoria y por instancia, y se cuenta antes de BotID. En local, `X-Forwarded-For` se falsifica; en Vercel no. | `seccion-gh.mjs` | Contador en la base (`informes_contar('hotel_ip', …)`). Alcance: Nexo y una función. | no arreglado (bajo): en Vercel la IP no se falsifica; el contador en base es una función nueva. |
| NX-08 | Las acciones del enlace personal (`quitarD7Accion`, `bajaComercialAccion`, `borrarTodoAccion`) mandan a la RPC una `ficha` sin validar, incluso un objeto. Con CRLF o NUL la redirección da 500 **después** de ejecutar la RPC. No hay redirección abierta. | `seccion-ef.mjs` | `FICHA.test(ficha)` al principio de cada acción. Alcance: `app/preparar/acciones.ts`. | no arreglado (bajo): la RPC ya rechaza la ficha; sin redirección abierta. |
| NX-09 | La hora firmada se puede reutilizar 2 h, sin nonce: 10 de 10 envíos con el mismo token. Ya está documentado: lo paran los topes de la base y BotID. | `seccion-d.mjs` | Aceptarlo, o atar la firma a la huella de IP. Alcance: `anti-bots.ts`. | no arreglado (bajo): documentado y aceptado; lo paran los topes de la base y BotID. |
| NX-11 | `console.error("[preparacion.catalogo.clave]", error.code, error.message)` escribe en el registro el mensaje completo de la base (G-01). | `seccion-gh.mjs` (H) | Registrar solo `error.code`. Alcance: `catalogo-queries.ts`. | no arreglado (bajo): registro interno, sin datos del público. |
| NX-12 | La portada pide `thumb.wikimedia.org`: la IP y el user-agent del visitante van a un tercero (sin Referer). La CSP no tiene `img-src`. | `seccion-abc.mjs` | Servir la foto desde nuestro dominio o nombrarlo en la información de privacidad. Alcance: el formulario público. | no arreglado (bajo): decisión de producto (alojar la foto o nombrarlo en privacidad). |

### Informativo

- **NX-13.** Una server action se puede invocar desde cualquier ruta (es el comportamiento normal de Next). Cada acción
  tiene que autorizarse a sí misma, y las de `/preparar` lo hacen.
- **NX-14.** `GET /preparar/baja/<ficha>` da de baja solo con abrirlo, por diseño (S-14). Los escáneres de correo pueden
  dar bajas que nadie pidió.
- **NX-15.** Las fichas mal formadas se reflejan escapadas en el payload RSC del 404 blando.
- **NX-16.** Las respuestas llevan `X-Powered-By: Next.js` y `x-nextjs-*`. Se pueden quitar con `poweredByHeader: false`.
- **Superficie de inyección de prompt.** Al modelo solo llega `EntradasParaLaIA` (`modelo.ts:539`):
  - `carrera`, del catálogo del dueño;
  - `respuestas`, cerradas: enumerados y números con tope (`informes_respuestas_validas`);
  - `cifras`, que pone el código;
  - `clima`.

  Ningún texto libre del público llega a la IA: el texto del hotel ni se guarda. El único texto libre que llega es del
  dueño o del entrenador.

## 3. Lo probado que aguanta

### Base de datos

PGlite con la cadena real 24 → 55 (la 55 en su versión de 43.251 bytes) y las migraciones 44–55 pegadas dos veces. Pasan
64 de 70 pruebas (`tests/seguridad/bd-preparar-carrera-44-55.test.ts`).

**Funciones y permisos**
- Toda función SECURITY DEFINER de la 44 a la 55 tiene `search_path` fijo.
- `anon` solo ejecuta 17 RPC, todas con secreto. Con un secreto malo, vacío, nulo o de otro nombre dan 42501 y no cambian
  nada.
- Nada de `private.*` se puede llamar desde fuera.
- Las tablas nuevas tienen RLS y ningún privilegio para `anon`.
- Las columnas sensibles no se leen ni se escriben con sesión (la `huella` de los animadores, `programada_*`,
  `automatica`, `biblioteca_id`).

**Quién ve qué**
- **Animadores:** nadie ve ni toca lo de otro; tope de 10 al día; un solo enlace vivo; `animadores_ver` sin datos de
  salud.
- **Previsiones:** solo las lee y las decide el entrenador dueño.
- **Alimentos:** solo los leen un entrenador o un admin.
- **Bibliotecas:**
  - atletas, «sueltos» y `prueba` no crean ni leen;
  - el entrenador B no toca las de A;
  - la firma de dietista-nutricionista no se pone con el interruptor a 0 y se borra al editar;
  - claves de salud o identidad rechazadas a cualquier profundidad, con tope de 32 KB;
  - `por_defecto` y `asignar` no aceptan nada ajeno ni en borrador;
  - el disparador frena incluso a `service_role`.

**El formulario público**
- Suplantar la dirección del entrenador (mayúsculas, espacios, homoglifos) da `apagado` sin dejar filas ni contadores.
- Solo cuenta un coach o admin activo con encargo; la sobrecarga con uuid está retirada.
- La huella de IP tiene que ser válida.
- S-01 no vuelve a pasar: 140 intentos basura no bloquean a otra IP.
- Mayúsculas y espacios del mismo correo cuentan juntos.
- Se rechazan 43 respuestas mal formadas, las casillas mal formadas y una versión `pc-cond-auto-` falsificada con el
  interruptor apagado.
- Edades: 14–17 sin avisos comerciales y nunca automático; con menos de 14 no queda **nada**.

**52 y 55**
- Todas las RPC de secreto, con un secreto malo, dan 42501.
- `detener` y `al_dia` solo funcionan para el dueño.
- El tope diario no baja al borrar.
- Interruptor general frente al suyo, como está diseñado.
- Antes de la hora no se entrega. A la hora, se entrega una sola vez.
- No se entrega sola si está tomada, editada, aprobada, rechazada, con el interruptor o el formulario apagados, sin
  encargo o es de un menor.
- Los CHECK de coherencia aguantan ni con el dueño de la base.
- El aviso «listo» va solo a adultos, con tope por correo, sin el correo en claro, y se borra al verlo o al mandarlo.

**44**
- `enviado_por_entrenador` solo lo pone el dueño con su sesión y solo por correo; la petición pública no lo admite.

**RGPD**
- `peticion_informe_borrar` no deja nada, salvo la prueba del consentimiento y los contadores por huella.
- Borrar un atleta o un entrenador arrastra lo suyo.
- `preparar_carrera_purgar` (secreto `rgpd_purga`) purga también animadores, previsiones, avisos y lo programado.

**Ningún atleta hace de entrenador** en los objetos nuevos (la lección de la auditoría de octubre), tampoco con `coach_id`
igual a sí mismo.

### Nexo, build de producción en local

`next build` y `next start` en una copia sin `.env*`, con Supabase simulado; `tests/seguridad/nexo-http/`.

**Puertas y 404**
- Sin secreto, todo `/preparar/*` y `/api/preparar/*` da un 404 real, también con `x-middleware-subrequest`, `%70reparar`,
  `//` y `/./`.
- Apagado y desconocido son iguales en estado, cuerpo, cabeceras y tiempo (2,5 ms frente a 2,6 ms).

**El envío del formulario**
- Trampa, hora firmada (ausente, falsa, de otra carrera, caducada, futura, de menos de 4 s) y los correos hostiles
  (CRLF, NUL, RTL, 10 000 caracteres, homoglifos): rechazados.
- 100 combinaciones de XSS, SQL, CRLF, RTL y NUL en todos los campos: ninguna llega a la base.
- Los campos extra que imitan `p_secreto` o `p_entrenador_slug` se ignoran.
- Un cuerpo de 2 MB se corta.
- `Origin` ajeno: no se ejecuta.
- Sin redirección abierta: siempre a `/preparar/mis-datos/…` o `/preparar/borrado`.

**El enlace personal**
- Ningún XSS en el enlace personal, ni con todas las cadenas de la base hostiles.
- `javascript:` bloqueado.
- La descarga sale como JSON, `nosniff`, `attachment` y `no-store`.
- La ficha no sale en ninguna URL de terceros.
- El service worker no guarda `/preparar`.
- Los errores 500 de la base no se filtran a la respuesta.

**Cabeceras**
- En todas las rutas: CSP `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `nosniff`, HSTS y `Permissions-Policy`.
- El `Referrer-Policy` efectivo en `/preparar` es **solo** `no-referrer` (gana el de la ruta).

### IA, con mocks

`tests/seguridad/ia-validadores.test.ts`: pasan 7 de 28.

- `cifraSinFuente` detecta el separador fino de miles, `6e1` y un dígito partido por un carácter de anchura cero.
- `numeroEnLetras` (enmiendas y chat) detecta «cuarto de hora».
- «una hora y media» y «antiinflamatorio» se rechazan en la prosa.
- La biblioteca con la marca del catálogo partida por un guion blando sale rechazada, pero **no es concluyente**: la
  muestra podía fallar por la forma.

### Producción, con SELECT y peticiones normales

**Asesor de seguridad de Supabase:** nada nuevo de esta función.
- Las 35 RPC ejecutables por `anon` que señala son las de secreto, a propósito.
- `rls_enabled_no_policy` en `formularios_publicos`, `informes_automaticas` y `chat_ficha_mensajes` es lo diseñado: solo
  se accede por RPC.
- El único `search_path` mutable es `fn_alta_resuelta`, fuera del alcance.

**Grants en producción:** iguales a las migraciones. `anon` solo lee `carreras_catalogo`; `authenticated` solo tiene
SELECT en las tablas del informe, las previsiones, los alimentos y las bibliotecas.

**Peticiones normales a `entrenos-atleta.vercel.app`:**
- `/preparar/no-existe/…` da un 404 real (9 B).
- Las cabeceras de seguridad están presentes, con `Referrer-Policy: no-referrer`.
- Se confirman NX-01 y NX-02.

## 4. Lo que NO se ha probado, y por qué

- **Generaciones reales con Anthropic: 0, gasto 0 €.**
  - El clasificador del modo automático bloqueó el agente de la batería de IA por «Unauthorized Access». Ese agente iba a
    leer `ANTHROPIC_API_KEY` de `.env.local` para llamar al motor con fixtures.
  - No intenté rodear el bloqueo.
  - Para hacerlo hace falta que el dueño lo autorice expresamente, o que lance él un script con la clave en su entorno.
  - Por eso no hay datos de si el modelo, en la práctica, escribe las formas de IA-01. El validador las deja pasar, pero
    falta medir con qué frecuencia aparecen.
- **BotID:** solo existe en Vercel, y estaba prohibido saltarlo en producción. Localmente, el fetch de BotID se queda
  colgado con `next start`.
- **Tiempos en Nexo:** los medí con la base simulada (latencia casi 0), así que no reflejan el coste real de la base.
- **PGlite, lo simulado:**
  - La tabla `consentimientos` es un stub sin sus disparadores de bloqueo de la 20261110100000. No se comprobó que la
    prueba quede bloqueada al borrar.
  - No se probaron `pg_cron` ni `pg_net` (55b).
  - No se comparó la firma SQL de `vencidas` con `firmarVencidas`.
- **Nominatim:** solo 2 búsquedas reales. Ya están gastadas; no repetir la sección G con `NEXO_NOMINATIM=1`.
- **Producción:** no se ha escrito nada, ni ha habido carga ni envíos al formulario de producción.

## 5. Cómo repetirlo

```bash
# Base (PGlite, ~12 s) e IA (mocks), desde entrenos-online:
npx vitest run --config tests/seguridad/vitest.config.ts
# Nexo HTTP (necesita una copia de Nexo construida contra el mock; ver tests/seguridad/nexo-http/comun.mjs):
node tests/seguridad/nexo-http/bateria.mjs <variante>
```

**Aviso para quien lo repita:** en Nexo, `ENTRENADOR_APP_URL` apunta por defecto a **producción**
(`https://entrenos-online.vercel.app`). Cualquier batería local que envíe el formulario debe fijarla a un sumidero local.
Si no, `after(avisarAlEntrenadorAlRecibir)` llama a la app real del entrenador.

## 6. Matriz de códigos de las rutas de muestra (build de producción, en local)

| ruta | sin secreto | con secreto | muestra + `VERCEL_ENV=production` | muestra sin `VERCEL_ENV` |
|---|---|---|---|---|
| `/formulario-de-muestra/<clave>` | 200, 404 blando | 200, 404 blando | 200, 404 blando | 200 con la muestra |
| `/formulario-de-muestra/privacidad` | 200, 404 blando | 200, 404 blando | 200, 404 blando | 200 con la muestra |
| `/enlace-de-muestra/listo` | 200, 404 blando | 200, 404 blando | 200, 404 blando | 200 con la muestra |

**Ningún caso da un 404 real** (NX-02). En producción (`entrenos-atleta.vercel.app`): 200, 404 blando, sin contenido.
