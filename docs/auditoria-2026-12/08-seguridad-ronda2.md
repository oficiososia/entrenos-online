# 08 · Seguridad, ronda 2: verificación de los arreglos de la ronda 1 (14-dic-2026)

Alcance: ramas de integración. El entrenador en `integracion-r1` (`28c4e31e..c3daa316`) y Nexo en `entrenos-atleta-int-r1` (`b098d74..6b0c528`). La base `nlxoxzvtykvjuzbwkubs` se revisó solo con SELECT, `get_advisors` y `list_*`.

Lo que se ejecutó:
- `npm audit --omit=dev` en los dos repos;
- los tests de seguridad tocados en la ronda 1: entrenador 6 ficheros y 46 tests, Nexo 8 ficheros y 34 tests, **todos en verde**.

No se llamó a ninguna IA, no se escribió en la base y no se tocó código. El único fichero escrito es este.

**Resultado: 0 críticos · 0 altos · 2 medios · 6 bajos.**
- Los dos medios son de la cuota de IA (M1). Uno es nuevo: el entrenador puede borrar su propio `ai_usage`, así que la cuota se esquiva. El otro es el de antes, que sigue abierto: unas 14 entradas de IA no llaman a la cuota.

## 1. Lo que sostiene la seguridad hoy (comprobado en esta pasada)

- **N1 cerrado de verdad.**
  - Las tres tools de biblioteca ya no escriben: solo devuelven una propuesta (`lib/ai/library-write-tools.ts:61-64`). En su `execute` no hay ningún `insert`, `update` ni `rpc`.
  - La acción del botón no confía en el cliente (`app/(app)/library/copiloto-escritura-actions.ts:29-100`):
    - llama a `requireCoach()`;
    - vuelve a validar la propuesta entera con el esquema zod (`propuestaDeEscrituraSchema`);
    - entra por las mismas acciones del formulario (`createPiece`, `createSession`, `setCatalogLadder`), que a su vez llaman a `requireCoach` y ponen `owner_user_id = user.id`;
    - la RLS remata: `workout_sessions_owner_write` exige `owner_user_id = auth.uid()` y `fn_es_entrenador()`, y `session_segments_owner_write` exige `fn_session_owned_by_user`.
  - Lo que mande un cliente manipulado no supera lo que ya podía hacer el entrenador con el formulario.
- **N2 aplicado** a los campos que van al copiloto con tools.
  - `fichaDeportivaParaPrompt` (`lib/athletes/injuries-queries.ts:357-364`) limpia el título y la nota de cada lesión y envuelve la ficha en `<datos_del_atleta>`.
  - `list_athletes` y `get_athlete_profile` limpian el nombre (`lib/ai/tools.ts:302-303, 424-425`). El nombre de la carrera también va limpio (`:616`).
  - `limpiarTextoDelAtleta` neutraliza `<` y `>`, así que nada cierra el bloque antes de tiempo.
- **M2 cerrado.** `recortarHistorial` (`lib/ai/chat-presupuesto.ts:324-349`):
  - se aplica antes del modelo (`app/api/chat/route.ts:310-321`);
  - topes: 60 mensajes y 200.000 caracteres;
  - un mensaje de más de 50.000 caracteres da 413.
- **B4 cerrado.** `lib/auth.test.ts` quita los comentarios y exige `await <puerta>(`, con un test de evasión. En verde.
- **B3 lista para aplicar.**
  - `PROPUESTA_NO_APLICADA_group_slot_overrides_slot_propio.sql` usa `fn_periodization_managed_by_coach`, que existe y es SECURITY DEFINER.
  - La consulta previa da **0 filas que la incumplan** (de 8). Tiene su test en PGlite.
- **Nexo.**
  - `pair-actions` valida el id como uuid con zod y devuelve un texto fijo. `objetivos` valida el id con un regex de uuid y ya no devuelve `error.message`.
  - El correo de recuperación usa `direccionParaCorreos()`:
    - primero `NEXT_PUBLIC_APP_URL`;
    - si falta, `VERCEL_PROJECT_PRODUCTION_URL`, que fija Vercel;
    - si no hay ninguna, **no manda el correo** (falla cerrado).
  - Ya no sale de `Host` ni de `X-Forwarded-Host`.
- **Sin cambios respecto a la ronda 1** (sigue igual):
  - RLS en todo `public`;
  - 85 RPC SECURITY DEFINER que ejecuta `anon`, la misma cifra que en la ronda 1;
  - políticas de storage de `anon` iguales: `grupo_adjuntos_quitar_cola` y `grupo_adjuntos_ver_cola`;
  - sin service role en ejecución: en el entrenador solo aparece en comentarios, con su test `lib/supabase/no-service-role-in-runtime.test.ts`; en Nexo, ninguna aparición.

## 2. Estado de los hallazgos previos

| id | estado | cómo se comprobó |
|---|---|---|
| N1 · tools de biblioteca que escribían por `confirm` del modelo | **cerrado** | Lectura de las tools, la tarjeta y la acción (§1). Queda un bajo residual: la tarjeta no enseña todo lo que se guarda (R2-B1). |
| N2 · texto del atleta sin delimitar | **cerrado en el copiloto con tools; residual bajo** | Las dos únicas importadoras de `datos-del-atleta.ts` son `injuries-queries.ts` y `tools.ts`. El residual está fuera de ellas: el borrador de respuesta (R2-B2). |
| M1 · cuota de IA persistente | **parcial (medio)** | La llaman 6 entradas: `api/chat`, las 3 de `api/ai/*`, `api/voice/transcribe` y `pedido-actions`. Las que no, en R2-M2. Además se puede esquivar (R2-M1). |
| M2 · tope del historial del chat | **cerrado** | `chat-presupuesto.ts:324-349` y `route.ts:310-321`. |
| B4 · guardia `requireCoach` satisfecha por un comentario | **cerrado** | Test en verde. Lo único que la engaña ya es una cadena literal con `"await requireCoach("`: artificial, descartado. |
| B3 · `group_slot_overrides` con un hueco ajeno | **propuesta lista, sin aplicar** | `pg_policies` sigue con el `WITH CHECK` solo del atleta. La comprobación previa da 0 filas que la incumplan. |
| CSP de scripts (entrenador) | **apagada por defecto, a propósito** | Es un estado, no un hallazgo. `modoCspScripts` devuelve `apagada` salvo `CSP_SCRIPTS=report-only` o `estricta`, y `proxy.ts:16` sale antes. Siguen en pie `frame-ancestors`, XFO, nosniff y HSTS (`cabeceras.ts`). |
| CSP de scripts (Nexo) | **Report-Only siempre** | `csp-scripts.ts` de Nexo no tiene modo `apagada`. `informe-web.tsx:71` mete un `<script>` en línea **constante** (sin datos), sin nonce: hoy solo genera avisos en la consola. Con `estricta` se bloquearía el plegado de capas. No hay `report-uri`, así que nadie recoge esos avisos. |
| Nexo · pair-actions y objetivos (uuid, `error.message`) | **cerrado** | Diff y tests en verde. |
| Nexo · URL de recuperación desde `Host` | **cerrado** | `lib/direccion-publica.ts:38-43` y `app/(auth)/actions.ts:45-51`. |
| Nexo · proxies a Overpass, BRouter y Open-Meteo sin tope | **mitigado (bajo)** | Hay tope por atleta, pero en memoria (R2-B3). |
| N3 · `coach_notes` legible por el atleta | **abierto (decisión del dueño)** | `has_column_privilege('authenticated', coach_notes, SELECT)` sigue a `true`. |
| `workout_variations` legible sin sesión · `respaldo_…_limitador` · `search_path` de `fn_alta_resuelta` · `vector` en `public` · OTP > 1 h · contraseñas filtradas | **abiertos (bajos)** | Advisors del 14-dic: los mismos 6 tipos. `variations_select = true`; el respaldo tiene 4 filas. |
| `dompurify` alto | **descartado (no alcanzable)** | `npm audit`: 1 alto en el entrenador, 0 en Nexo. Sigue siendo el bypass de `SAFE_FOR_TEMPLATES`, que no se usa. |
| Bajo «deps.userId desde el cliente» · `.or()` de `athletes/queries.ts:218` · `href` de OSM | **abiertos (bajos)** | Fuera del diff de la ronda 1. Sin cambios. |

Corrección al informe 06: la migración **58 `visitas_por_origen` sí está aplicada**. Existen `private.preparar_visitas` (3 filas) y `preparar_contar_visita(p_secreto, …)`. 06 la buscó en `public`. Lo que le falta es el **registro** en `schema_migrations`: la última migración registrada es la `20261204070918`. Le pasa lo mismo que a la `20261206200000` (M3).

## 3. Hallazgos nuevos y residuales

| severidad | estado | repo y fichero:línea | qué y escenario | siguiente paso |
|---|---|---|---|---|
| **Medio** | nuevo | BD · política `ai_usage_owner` (`cmd = ALL`, `user_id = auth.uid()`). Privilegios de `authenticated`: DELETE y UPDATE en `ai_usage` = `true`. (R2-M1) | La cuota de M1 se calcula sumando las filas propias de `ai_usage` (`lib/ai/cuota.ts:71-78`). Un entrenador autenticado, que es justo el actor contra el que se puso la cuota, puede borrar sus filas o poner `cost_usd = 0` con la clave anon pública y su JWT (`delete from ai_usage`), y la cuota vuelve a cero. También falsea su `/usage`. | Dejar `ai_usage` en SELECT + INSERT para `authenticated`: quitar el `ALL`, crear dos políticas y hacer `revoke update, delete on ai_usage from authenticated`. Mejor aún, que la cuota la calcule una RPC SECURITY DEFINER sobre una tabla en la que el usuario no pueda borrar. Va como migración `PROPUESTA_NO_APLICADA_`. |
| **Medio** | abierto (M1 parcial) | entrenos-online · entradas de IA **sin** `comprobarCuotaIA` (R2-M2) | Gasto de IA sin tope persistente para un entrenador. Las que más pesan son el relleno de la foto y el informe de carrera en Opus. Ver la lista debajo de la tabla. | Llamar a `comprobarCuotaIA` al principio de cada una. Para no olvidar ninguna, un test-guardia como el de `requireCoach`: todo `"use server"` o `route.ts` que alcance un módulo de `lib/ai/` con modelo debe llamar a la cuota. |
| Bajo | residual de N1 | entrenos-online · `components/chat/library-write-proposal-card.tsx:55-66` (R2-B1) | La tarjeta enseña el nombre, un resumen y los peldaños, pero **no** `notes` de la pieza ni de la sesión, ni `notes` de cada segmento, y no avisa de que `edit_ladder` **sustituye** la escalera de esa coordenada. Un texto inducido por el atleta podría colar notas que el entrenador guarda sin verlas. Solo afecta a su propia biblioteca y solo con su clic. | Enseñar todos los campos que se guardan y avisar «sustituye N peldaños existentes» en `edit_ladder`. |
| Bajo | residual de N2 | entrenos-online · `lib/ai/messages/draft.ts:81-85` (R2-B2) | El borrador de respuesta mete `m.body` de los mensajes del atleta en el prompt tal cual, sin `datos-del-atleta.ts`. No hay tools: lo peor es un borrador manipulado que el entrenador tiene que leer y enviar él. Tampoco pasa por la cuota. | Pasar `body` por `limpiarTextoDelAtleta` (con un tope más alto) y envolver el hilo en `bloqueDeDatosDelAtleta`. |
| Bajo | mitigado | Nexo · `lib/seguridad/limite-servicios-externos.ts:45` + `limite-en-memoria.ts:22` (R2-B3) | El tope por atleta vive en la memoria de la instancia. En Vercel, cada instancia concurrente lleva su cuenta y un arranque en frío la pone a cero. Frena a una persona que insiste, no a un bot que reparte peticiones. Con Fluid Compute y poco tráfico, en la práctica es casi una instancia, así que vale para el riesgo, que es agotar cuotas gratuitas. Pasa lo mismo con el buscador con IA de Nexo (`acciones-busqueda.ts:52`). | Aceptable hoy. Si se vuelve un problema: un contador en la base (una tabla `limites` con `upsert` y ventana) o el WAF de Vercel por ruta. |
| Bajo | nuevo | entrenos-online · `lib/preparacion-carrera/motor/servidor.ts:586-598` y `app/api/preparar-carrera/al-recibir/route.ts:40` (R2-B4) | El informe con Claude (`race_report_prose`, el modelo más caro: 17 llamadas, 1,23 $) tiene un tope **por informe y día**, persistente, pero no entra en la cuota del entrenador. Por `al-recibir`, cada envío del formulario público abre un informe nuevo con su propio tope. Hoy el formulario está **apagado** (`formularios_publicos.activo = false`) y falta la regla del WAF (S-18). | Antes de encender el formulario: la regla S-18 y un tope por entrenador y día en `redactorConTope`, o `comprobarCuotaIA(coachId)`. |
| Bajo | decisión documentada | entrenos-online · `lib/ai/cuota.ts:79-93` | Si la lectura de `ai_usage` falla, la cuota deja pasar (*fail-open*). Está escrito en la cabecera. Un atacante no puede provocar el fallo a voluntad. | Ninguno. Se vigila con la línea `ai_cuota.no_leida`. |
| Bajo | nuevo | entrenos-online · `lib/ai/tools.ts:1364-1372` (`cancel_proposals_in_batch`) y `lib/ai/alternative-tools.ts:177-190` (`hangProposal`) | Siguen siendo escrituras **por decisión del modelo**, aunque no en la biblioteca: (a) marcar como `rejected` las propuestas pendientes de un batch del propio entrenador; (b) colgar alternativas `machine_generated` fuera del índice (`variation_index: null`). Las dos van con la RLS de su sesión, son de alcance propio y no tocan nada aceptado. Con una inyección, lo peor es que se pierda un batch de propuestas. | Que `cancel_proposals_in_batch` pase también a propuesta + botón, como N1, para cerrar la clase entera de «el modelo escribe». Las colgadas son de diseño (decisión del 25-oct). |
| — | descartado | entrenos-online · `copiloto-escritura-actions.ts` recibe `propuesta: unknown` del cliente | Se valida entero con zod. Entra por acciones que fijan `owner_user_id = user.id`, y la RLS exige el dueño. Un `workout_id` ajeno en un segmento apunta al catálogo compartido (legible por todos), no a datos de otro entrenador. | — |
| — | descartado | entrenos-online · `app/api/chat/route.ts`: historial y partes de tool falsas mandadas por el cliente | El cliente es el propio entrenador: solo se engaña a sí mismo. Una «propuesta» falsa en el historial pinta una tarjeta en **su** pantalla, y el botón vuelve a validar. | — |
| — | descartado | Nexo · `components/preparacion-carrera/informe-web.tsx:71-76` (`dangerouslySetInnerHTML`) | El `<script>` es una constante. El `<style>` del papel escapa `<` como `\3c` y el nombre va por `cadenaCss`. No hay XSS. Solo choca con una CSP estricta. | Cuando se imponga la CSP: nonce o hash para ese guion. |

**Entradas de IA del entrenador que NO llaman a la cuota** (R2-M2), comprobadas siguiendo las llamadas hasta el módulo con el modelo:

1. `app/(app)/library/catalog-ai-actions.ts` → `generateColumnProposal`.
2. `app/(app)/library/escribir-entreno-actions.ts` → `splitDictatedWorkout`. La misma función sí está tras la cuota en `pedido-actions.ts`.
3. `app/(app)/library/expert-review-action.ts` → `reviewSwimSession` (`generateObjectGuarded`).
4. `app/(app)/library/warmup-agent-actions.ts` → `entenderCalentamiento*` y `modificarCalentamiento*` (`generateObjectGuarded`).
5. `app/(app)/library/warmup-proposal-actions.ts` → `lib/library/warmup-proposal-for-block.ts` → `proposeBikeRunWarmups` (`generateObjectGuarded`).
6. `app/(app)/periodization/[id]/season-brief-actions.ts` → `generateObjectGuarded`.
7. `app/(app)/mensajes/actions.ts` → `draftCoachReply`.
8. `app/(app)/athletes/grupos/plan-del-grupo-actions.ts` → `lib/grupos/duplicar-huecos-escritura.ts:578` → `pedirRevisionDeLaSemana`.
9. `app/(app)/periodization/[id]/foto-actions.ts`, `dial-actions.ts`, `mesocycle-mode-actions.ts` y `period-objective-actions.ts`, por dos caminos:
   - `lib/periodization/foto-fill-core.ts` → `path-b-wiring.ts` → `generate-on-miss-production.ts` → `generateSwimSession` / `findOrGenerateRung`;
   - `calendar-drift.ts` → `path-b-wiring.ts`, el mismo gancho.

   Es el riesgo mayor: **una sola acción de relleno puede lanzar una generación por cada casilla que falte**.
10. `app/api/corpus/resumen-temporada/route.ts` → `generarResumenDeTemporada`.
11. `app/(app)/knowledge/knowledge-actions.ts` y `lib/knowledge/ingest.ts` → `embedBatch`. Los embeddings son baratos.
12. `app/(app)/competiciones/actions.ts` (`lanzar`, `generar`, `reintentar`, `nuevaVersion`, `cambiar*`) → `motor/servidor.ts` → Claude, con su tope propio por informe (R2-B4).
13. `app/api/mcp/route.ts` → `lib/mcp/workouts.ts` → `findOrGenerateRung`. Va tras un Bearer del dueño en tiempo constante; un tercero no puede abusarla.
14. Dentro del chat, `set_period_objective` → `interpretPeriodObjective` hace otra llamada al modelo por tool. La cuota se comprueba una vez por turno, al entrar: está cubierta, aunque no por llamada.

## 4. Lo que tiene que hacer el dueño

1. **Aplicar B3** (`PROPUESTA_NO_APLICADA_group_slot_overrides_slot_propio.sql`): la comprobación previa da 0 filas que la incumplan.
2. **Decidir y aplicar R2-M1**: `ai_usage` solo con SELECT e INSERT para `authenticated`. Sin esto, la cuota de M1 no frena a quien debe frenar.
3. **Registrar en `schema_migrations`** las migraciones aplicadas a mano: `20261206100000` (58, visitas) y `20261206200000` (M3).
4. Siguen pendientes los de la ronda 1:
   - Supabase Auth: contraseñas filtradas y OTP de menos de 1 h;
   - `NEXT_PUBLIC_APP_URL` en el Vercel de Nexo. Ahora además el correo de recuperación cae a `VERCEL_PROJECT_PRODUCTION_URL` y, si tampoco está, **no se manda**;
   - la regla del WAF S-18, **antes de encender el formulario público**, por R2-B4;
   - decidir N3 (`coach_notes`);
   - limpieza baja de la base: el respaldo, `workout_variations` y el `search_path` de `fn_alta_resuelta`.
5. **CSP**: activar `CSP_SCRIPTS=report-only` en un despliegue de **prueba** del entrenador y leer la consola. En Nexo ya está en Report-Only y `informe-web.tsx` dará aviso. Sin `report-uri`, el aviso solo se ve abriendo la consola.

## 5. Lo que no se pudo revisar

- **Si la cuota corta de verdad en producción**: no se probó en vivo. Tampoco se borró ninguna fila de `ai_usage` para confirmar R2-M1. Se deduce de `pg_policies` y de los privilegios de la tabla, que no dejan dudas.
- **Las variables de entorno de Vercel** (`NEXT_PUBLIC_APP_URL`, `CSP_SCRIPTS`, `AI_CUOTA_*`): la CLI y el MCP siguen sin ver los proyectos con esta cuenta.
- **El comportamiento real de la CSP** con Cache Components en Nexo (Report-Only) y en el entrenador (apagada): exige un despliegue y un navegador.
- **Las ~27.400 líneas de acciones**: se revisó línea a línea el diff de la ronda 1. Del resto, solo las puertas y las entradas de IA.
- **La Edge Function `acceso-atleta`**: no se leyó su código desplegado. Sigue en la versión 4, como en la ronda 1.
