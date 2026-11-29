# QA de «Competiciones» y «Preparar carrera» en Nexo (29-nov-2026)

Recorrido en local contra la base real, con la cuenta de PRUEBA del entrenador
(`tests/.auth/coach-prueba.json`, rol `prueba`) a 1366×1024 y 1024×1366 (táctil,
sin hover), y Nexo con Carla (`tests/.auth/atleta-prueba.json`) a 375×812.
Servidores en 3013 y 3014 arrancados con `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` y
`AI_GATEWAY_API_KEY` **vacías** (Next no pisa una variable que ya existe), así que
no había IA posible. Cero cambios de código, cero IA, nada que limpiar (abajo).

Capturas en `entrenos-atleta/.qa-shots/competiciones-qa/` (`-h` = 1366×1024,
`-v` = 1024×1366, `-m` = 375×812).

> **El recorrido se cortó en dos sitios que bloquean** (B1 y B2): con la cuenta
> de prueba **no se puede lanzar, generar, editar, aprobar ni entregar nada**, y
> Carla no pasa de la pantalla de consentimientos. Lo que va de §4 en adelante
> (revisión, aprobar, entregar, PDF, historial, Nexo con informe) **no se ha
> podido ver en pantalla**; lo marcado «(código)» sale de leer los componentes.

> Ojo: otro agente edita en ESTE mismo árbol (`informe-denso.tsx`,
> `imprimir/page.tsx`, `acciones-del-pdf.tsx`… sin commit). El servidor de QA
> cargó sus cambios en caliente.

## 0. Lo que bloquea

| # | Gravedad | Qué pasa | Qué debería pasar | Pista de fichero |
|---|---|---|---|---|
| B1 | **bloquea** | Con la cuenta de prueba, «Generar borrador» falla siempre (atleta, externo y guía): «No tienes acceso a este informe.» El log: `informe_carrera_lanzar: no_es_tuyo` (42501). La RPC pide `fn_is_coach_or_admin()` (rol `coach`/`admin`) y el de prueba es `prueba`. Lo mismo `private.informe_es_del_entrenador` (lo usan `informe_quien`, `fn_informe_es_del_entrenador` → la RLS de versiones, enmiendas y entregas) y la política `informes_carrera_dueno_select`. Así que el de prueba tampoco podría generar desde una solicitud, enmendar, aprobar, entregar, rechazar ni leer las versiones. Capturas `03-nuevo-atleta-error-acceso-h`, `03-nuevo-externo-error-v`, `03-nuevo-guia-error-v` | La cuenta de prueba es la que usan los agentes para verificar (tests/README): el motor tendría que admitirla como a un entrenador sobre SUS atletas `is_test`. Ya existe `public.fn_es_entrenador()` (coach, admin, **prueba**): cambiar a ella las tres comprobaciones. Al entrenador real no le afecta | `supabase/migrations/20261128160000_motor_unico.sql` (l. 288, 339, 669) |
| B2 | **bloquea** (Nexo) | Carla entra y TODA ruta (`/preparar-carrera`, `/objetivos`, `/preparar-carrera/nuevo`) redirige a `/consentimientos` «Antes de seguir»: no tiene ninguna fila en `consentimientos`. No lo acepté: aceptar términos y consentimiento de salud en su nombre necesita el visto bueno del dueño. Captura `10-nexo-lista-antes-m`, `11-nexo-formulario-m` | Que la atleta de prueba salga del script con los consentimientos dados (`npm run entrenador:prueba -- --apply`), o que el dueño autorice aceptarlos una vez | `scripts/crear-entrenador-de-prueba.ts` (entrenos-online) |
| B3 | grave | El error de B1 dice «No tienes acceso a este informe.» cuando aún no hay informe: es la traducción de `no_es_tuyo` para todo. Un entrenador no sabe qué le falta | Un texto por caso: «Tu cuenta no puede preparar informes» al lanzar; «no es tu informe» solo al abrir uno | `lib/preparacion-carrera/motor/servidor.ts:290` |

## 1. Menú «Competiciones» y `/carreras`

| # | Gravedad | Qué pasa | Qué debería pasar | Pista |
|---|---|---|---|---|
| 1.1 | ok | «Competiciones» está en el menú (icono trofeo) entre Biblioteca y Consumo IA; en el riel de 1024 sale «Compet.». `/carreras` → 308 a `/competiciones/carreras`. Captura `01-menu-dashboard-h/-v` | — | — |
| 1.2 | sin probar | El contador del menú: con 0 pendientes no sale nada (bien), pero no pude crear una solicitud (B1, B2) para verlo con número | D10: número de «Por revisar» en el menú | `components/layout/contadores-del-menu.tsx` |
| 1.3 | menor (consola) | Cada visita a `/carreras` deja en el log del servidor `Route "/carreras": Could not validate 'instant' … NEXT_REDIRECT` (Cache Components) | Redirigir sin error: `redirects` en `next.config.ts` o en el `proxy`, no en una página | `app/(app)/carreras/page.tsx` |

## 2. `/competiciones`, la bandeja

| # | Gravedad | Qué pasa | Qué debería pasar | Pista |
|---|---|---|---|---|
| 2.1 | ok | Pestañas «Por revisar 0 · Solicitados 0 · Aprobados 0 · Entregados 0 · Guías 0 · Todo», sin desbordar a 1024. Vacía: «Nada.» A 1366 nueve columnas; a 1024 «Destinatario · Carrera» y «Ver. · ✎» juntas, sin Origen, como §5.1. Botones ≥ 44 px. `?vista=xyz` cae en «Todo». Capturas `02-bandeja-*` | — | — |
| 2.2 | sin probar | Orden por D-, D- ≤ 7 en rojo, «Generar» de una solicitud, columnas de Entregados: sin filas no se puede ver (B1, B2) | §5.1 | `components/competiciones/bandeja.tsx` |
| 2.3 | menor | El buscador solo busca dentro de la pestaña abierta. Con «Por revisar» por defecto, buscar a alguien que ya está entregado da «Nada.» | Que busque en todo, o que salte a «Todo» al escribir | `bandeja.tsx` (`filasDelGrupo` antes de filtrar) |
| 2.4 | cosmético | «Todo» es la única pestaña sin número | «Todo n», como las demás | `app/(app)/competiciones/page.tsx` |

## 3. `/competiciones/nuevo`

| # | Gravedad | Qué pasa | Qué debería pasar | Pista |
|---|---|---|---|---|
| 3.1 | bloquea | = B1: no se puede lanzar nada | — | — |
| 3.2 | medio (falta) | No hay fila **D-7** [Sola si no cambia · Revisar · Sin D-7] ni **Bici, % FTP (tri)** | §5.2 las dos | `components/competiciones/lanzar.tsx` |
| 3.3 | medio (falta) | «Guía» deja solo Carrera; falta la **Marca** del pintado [Nombre] [WhatsApp] [Correo] | §5.2 | `lanzar.tsx` |
| 3.4 | medio (falta) | No hay forma de que las respuestas lleguen rellenas y marcadas «del atleta» cuando hay una solicitud (Lanzar no recibe respuestas iniciales) | §5.2, primer punto | `lanzar.tsx`, `nuevo/page.tsx` |
| 3.5 | menor | El desplegable de carrera es un `<select>` nativo con 83 carreras y la fecha en ISO («· 2026-12-06 ·») | Fecha como en el resto («6 dic 2026») y, con tantas, poder escribir para filtrar | `lanzar.tsx` (opciones) |
| 3.6 | menor | Tiempo objetivo 99 h → «Alguna respuesta no vale.» sin decir cuál | Señalar el campo | `servidor.ts` (mensaje de `respuestas_no_validas`) |
| 3.7 | ok | Marca sin distancia → «Falta la distancia de la marca.»; `?catalogo=` desde la ficha deja la carrera elegida; «Generar borrador» deshabilitado sin carrera/atleta/etiqueta | — | — |
| 3.8 | cosmético | Los grupos de opciones (`role=radiogroup`) no tienen nombre accesible; y pulsar la opción elegida la desmarca (no es lo normal en un radio) | `aria-labelledby` a la etiqueta de la fila | `lanzar.tsx` (`Tramos`) |

## 4. `/competiciones/[id]`, revisión, aprobar y entregar

**No se ha podido ver ninguna**: sin informe que abrir (B1). Ids que no existen
→ «Página no encontrada» (bien, `09-inexistente-v`, `09-imprimir-inexistente-v`).

| # | Gravedad | Qué | Nota |
|---|---|---|---|
| 4.1 | sin probar | Editar texto con cifra que no está (rechazo), nota, respuesta (✎ resp), parámetro (⚙), ocultar sección, validador, aprobar con modo D-7, entregar por Nexo y PDF (`/imprimir`), rechazar, regenerar, descartar, historial | Todo depende de B1. (código) Los botones existen con `min-h-11`; pestañas `[Vista] [Cifras] [Secciones] [Historial]` en vertical (`revision.tsx:931`) |

## 5. `/competiciones/carreras`, `/competiciones/catalogo` y la ficha

| # | Gravedad | Qué pasa | Qué debería pasar | Pista |
|---|---|---|---|---|
| 5.1 | ok | Carreras: «Tu calendario de carreras está vacío.» (los atletas de prueba no tienen carreras). Catálogo: buscador y tabla densa; 83 carreras, sin desbordar a 1024 | — | — |
| 5.2 | medio | La ficha de Valencia **no enseña la logística** (feria, dorsal, consigna, cajones, transporte, salida, meta) aunque la carrera la tiene: solo aparece como «Fuentes». Tampoco el entorno (143 puntos) | Si el informe la usa, el entrenador tiene que verla donde se corrige la carrera (§3.3, «Datos de la carrera … se corrigen en la ficha») | `app/(app)/competiciones/catalogo/[id]/page.tsx` |
| 5.3 | medio | Recorrido: una fila «Carrera — — — —» (ni 42,195 km); «Guía del atleta» con la etiqueta y nada al lado | Sin datos, no pintar la fila; la distancia, de `distancia_oficial` | ídem |
| 5.4 | menor (texto raro) | Claves del código a la vista: Deporte «run», «triathlon» (lista y ficha); Fuentes «logistica.meta», «extra.recorrido_planos», «recorrido.carrera.tipo_circuito» en monoespaciada | «Carrera», «Triatlón»; las fuentes con su nombre en castellano | `components/competiciones/catalogo.tsx`, ficha |
| 5.5 | medio (falta) | La ficha no se puede corregir desde aquí (§3.3 manda corregir la carrera en la ficha común y regenerar). Puede que sea a propósito para el rol de prueba | Decidir dónde se corrige y enlazarlo | ficha |
| 5.6 | cosmético | En Carreras, «Próximas / Todas (0)» son pastillas pequeñas y el número va entre paréntesis; en la bandeja es un conmutador y «Por revisar 0» | Un solo estilo | `app/(app)/competiciones/carreras/page.tsx` |
| 5.7 | menor (datos) | En el catálogo hay DOS «Valencia Trinidad Alfonso Maratón» (`a6b32b38…` con fecha 2026-12-06 y `72460ad1…` sin fecha, 151 puntos de entorno). La lista solo enseña la de fecha | Una carrera, una ficha (fusionar o marcar la sin fecha como edición siguiente) | `carreras_catalogo` |

## 6. Nexo («Preparar carrera»)

| # | Gravedad | Qué pasa | Qué debería pasar | Pista |
|---|---|---|---|---|
| 6.1 | bloquea | = B2: no se pasa de «Antes de seguir» | — | — |
| 6.2 | menor (consola) | En `/consentimientos`: «Next.js encountered uncached data during prerendering … outside of `<Suspense>`» | Envolver la lectura en `Suspense` | `entrenos-atleta/app/consentimientos` |
| 6.3 | sin probar | Pedir, «Esperando a tu entrenador», lo entregado, lo oculto, la nota y el chat. (código) Los estados existen: «Esperando a tu entrenador», «Actualizado», «Listo · cambio pedido» y «Tu entrenador no lo va a preparar» | §6 | `app/(app)/preparar-carrera/page.tsx`, `app/informe-carrera/[id]/page.tsx` |

## 7. Consola y servidor (entrenador)

| # | Gravedad | Qué |
|---|---|---|
| 7.1 | menor | En el primer render de `/competiciones/nuevo` tras recompilar: «The server could not finish this Suspense boundary … Switched to client rendering». Salió una vez, justo al recargar en caliente los cambios del otro agente: puede ser solo de desarrollo; vigilarlo |
| 7.2 | — | Sin errores de consola ni respuestas 4xx/5xx en bandeja, nuevo, carreras, catálogo y ficha |

## Fallos y mejoras, por separado

- **Fallos**: B1, B2, B3, 1.3, 2.3, 3.6, 5.2, 5.3, 5.4, 6.2, 7.1.
- **Falta según el diseño**: 3.2, 3.3, 3.4, 5.5.
- **Mejoras**: 2.4, 3.5, 3.8, 5.6, 5.7.

## Qué quedó en la base

Nada. Las tres llamadas a `informe_carrera_lanzar` fallaron antes de escribir y
la solicitud de Nexo no llegó a hacerse; comprobado: 0 informes del entrenador de
prueba ni de sus atletas. (Hay una guía de Valencia creada hoy a las 09:13 con la
cuenta REAL del entrenador, ya entregada; no es de este QA y no se tocó.)

## Para seguir el QA

1. Arreglar B1 (las tres comprobaciones a `fn_es_entrenador()`; migración por MCP).
2. Dar a Carla sus consentimientos (B2).
3. Repetir §4 y §6: los guiones están en el scratchpad de esta sesión (`fase2.js`, `nexo1.js pedir`).
