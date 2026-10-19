# Reglamentos de carrera en la app del atleta — propuesta

> **Estado**: DISEÑO, sin código, sin migración, sin tocar la BD. Escrito el
> 2026-10-19 contra `entrenos-online` (rama `main-pdlofp`, `3357a8eb`) y
> `entrenos-atleta` (`faea7d6`). No se ha consultado la BD de producción: lo que
> depende de ella va marcado **NO VERIFICADO**.
>
> Convención de [`NUCLEO-PERIODIZACION.md`](../../NUCLEO-PERIODIZACION.md) §0.1:
> **HOY** lleva `fichero:línea` o `tabla.columna`; **DOCTRINA** lleva su fuente
> (aquí, las decisiones del entrenador del 19-oct); **PROPUESTA** es lo que este
> documento sugiere y nadie ha aprobado. Los números de propuesta van **«a
> calibrar»**.

## 0. La petición (DOCTRINA, entrenador, 19-oct-2026)

Que el atleta, si tiene una duda con una carrera, la resuelva **en su app**
consultando los reglamentos.

- **Fuente = las dos**: el reglamento general de competiciones de la FETRI
  (cargado una vez) **y** el específico de cada carrera, que el entrenador
  adjunta como PDF o enlace. **Manda el específico.**
- **Forma = las dos**: una **ficha** fija por carrera (distancias, drafting,
  material y neopreno, cortes, horarios) con el documento enlazado, **y**
  **pregunta-respuesta**: el atleta escribe su duda y se le responde **citando
  el artículo**.
- La ficha la genera la máquina y la **revisa el entrenador antes** de que la
  vea el atleta.

Lo que este documento añade y no se discute: si no está en los documentos, se
dice; nunca se inventa (es la regla del RAG citado de hoy, §1.3).

---

## 1. HOY

### 1.1 Dónde viven las carreras

| Qué | Dónde (HOY) |
|---|---|
| **LA carrera** (una por carrera real; la Copa del Rey es una aunque vayan diez) | tabla `carreras`, `supabase/migrations/20261014100000_carreras_compartidas.sql:159-202` (aplicada el 14-oct, `docs/specs/carreras-compartidas/diseno.md:4`). Dueño: `carreras.coach_id` (`:163`). Ya tiene `carreras.enlace` («inscripción, reglamento, resultados», `:180-181`), `distancia_oficial` (`:177`), `por_equipos` (`:178`), `categorias` (`:179`), `fuente` (`:183`), `notas` (`:191`) |
| **La participación** (atleta o grupo → carrera, con prioridad) | `athlete_goal_events` + `carrera_id` (`:231-232`) + `participa` (`:233-234`). `name/event_date/sport/distance` son espejo de la carrera por triggers (`:21-26`) |
| **RLS de la carrera** | entrenador: todo lo de su `coach_id` (`:223-227`). Atleta: lee las carreras donde participa él o su grupo, vía `fn_mis_carreras()` SECURITY DEFINER (`:259-280`). **Esta función es la pieza que reutiliza toda la RLS de esta propuesta** |
| **Quién va a qué** | el único resolvedor `lib/carreras/carreras-efectivas.ts:1-12` (las del grupo ∪ las suyas), ESPEJO en `entrenos-atleta/lib/carreras/carreras-efectivas.ts` |
| Pantalla del entrenador «Calendario de carreras» | `app/(app)/carreras/page.tsx:14-36` → `components/carreras/calendario-de-carreras.tsx` → `components/carreras/tarjeta-de-carrera.tsx:1-10` (cerrada: título y fecha; abierta: dónde, enlace, quién va, días) |
| «Carreras del grupo» (ficha del grupo) | `components/grupos/grupo-ficha.tsx:163` (`CardTitle`), que monta `AthleteGoalEventsCard` con las acciones del grupo (`:176-184`) |
| Los nombres del contexto («Liga · Cto. España Duatlón SuperSprint por Clubes + Relevos Mixtos», «Copa del Rey y Copa de la Reina de Triatlón») | vienen del calendario importado `docs/calendarios/2027-adarraga.json` (importador `lib/carreras/importar.ts`) |

### 1.2 Qué ve el atleta de sus carreras

| Qué | Dónde (HOY, `entrenos-atleta`) |
|---|---|
| Lectura | `lib/athlete/goal-events.ts:140` `fetchMyGoalEvents`: suyas ∪ del grupo con `carrerasEfectivas`. Pide `carrera_id` y la carrera embebida (`:88-89`: `lugar, fecha_fin, enlace, distancia_oficial, por_equipos`) pero **el `carrera_id` no sale en `GoalEvent`**: solo `InfoDeCarrera` (`:191`). Para enlazar a una pantalla de la carrera hay que exponerlo |
| Pantalla | `/objetivos` (`app/(app)/objetivos/page.tsx:75`), pestaña «Objetivos» del menú (`components/layout/nav-config.ts:86`). Cada carrera es una `EventRow` (`app/(app)/objetivos/event-row.tsx`): «De tu grupo · la gestiona tu entrenador» (`:118-124`) y lugar · distancia oficial · por equipos + **«Web de la carrera»** (`:126-147`) |
| No hay | pantalla de detalle de una carrera, ni nada de reglamentos, ni IA: `package.json` del atleta no tiene `ai` ni `@ai-sdk/*` (dependencias: supabase, next, leaflet, zod…). No lee `knowledge_*` (solo aparece en `lib/database.types.ts`) |
| Hablar con su entrenador | `/coach` (`nav-config.ts:87`), mensajería `lib/athlete/messages.ts` (inserta solo vía RPC `athlete_post_message`) |

### 1.3 RAG, embeddings y almacenamiento que ya existen

**El reglamento FETRI ya está pensado e ingerible en el RAG del copiloto.**
No hay que inventar el troceo ni la cita:

| Pieza | HOY |
|---|---|
| Tablas | `knowledge_documents` / `knowledge_chunks` con `embedding vector(1536)` e índice HNSW, `supabase/migrations/20250623120000_knowledge_base.sql:5-31` (pgvector `:2`) |
| Vigencia | `knowledge_documents.edition` y `.effective_on`, `20260829161404_knowledge_edition_and_effective_date.sql` (la cabecera explica por qué la fecha del pie de página del PDF engaña) |
| Troceo normativo | `lib/knowledge/chunker.ts:473` `chunkNormativeText` (por capítulo/artículo, ancla en el ARTÍCULO, no descarta artículos cortos; calibrado contra la FETRI 2026 y World Triathlon 2026, `:219-262`) y `:697` `prepareNormativeText` (quita índice, cabeceras y números de página) |
| Ingesta del general | `scripts/seed-reglamentos.ts:53-77`: «Reglamento de Competiciones FETRI — Edición 2026» (Circular 4/2026, `effective_on 2026-07-22`, fuente triatlon.org) y «World Triathlon Competition Rules 2026», `category = 'reglamento'`, sin deporte ni metodología. Lee `.txt` de `pdftotext -layout -enc UTF-8` en `.reglamentos/` (no versionado). **NO VERIFICADO: si está ingerido en producción** (no se ha mirado la BD) |
| Embeddings | `lib/knowledge/embedder.ts:11` `text-embedding-3-small`, con timeout (`:24`) y registro de coste (`:36`, `:68`) |
| Búsqueda | `lib/knowledge/search.ts:65` `searchKnowledge` → RPC `match_knowledge_chunks` (`:100`), filtra por categoría/deporte/metodología; **no por dueño ni por carrera** |
| Cita verificable | `lib/knowledge/citation.ts` `Citation` (documento, heading, frase verbatim ≤280, ancla, similitud, edición, vigencia) — puro, usable en cliente |
| Tool del copiloto | `lib/ai/knowledge-tools.ts` `search_knowledge`, que ya dice «dudas de REGLAMENTO… cita el artículo exacto» y acepta `category: 'reglamento'` |
| Citas persistidas | `ai_messages.citations` (`20260627190200_ai_messages_citations.sql`), recogidas en `app/api/chat/route.ts:592-600` |
| Ingesta desde pantalla | `lib/knowledge/ingest.ts:85` `ingestLongDocumentAction`, **idempotente por TÍTULO**; solo txt/md: `TODO(pdf/epub)` en `app/(app)/knowledge/import-book-dialog.tsx:53-56` («no se añade una dependencia pesada sin aviso explícito»). No hay librería de PDF en `package.json` |
| Storage | dos buckets: `athlete-photos` (`20260525200000_athlete_photos_bucket.sql:4`, carpeta `coach_id/athlete_id`, `app/(app)/athletes/actions.ts:902-925`) y `strength-media` (público, `20260811211859_…sql:59-67`). Ninguno privado de documentos |

**Dos hallazgos de RLS que esta propuesta tiene que arreglar antes de meter
documentos de carrera** (leídos en las migraciones; NO VERIFICADO contra
`pg_policies` de producción):

1. **Lectura global.** `knowledge_documents` y `knowledge_chunks` se leen con
   `auth.role() = 'authenticated'` (`20250623120000_…sql:69-75`, reescrito sin
   cambiar el sentido en `20260810150225_…sql:109-119`). Los atletas usan el
   mismo proyecto de Supabase (la app del atleta lee `athlete_goal_events` con
   esa RLS), así que **hoy un atleta autenticado puede leer TODO el
   conocimiento del entrenador** (metodologías incluidas) por la API, aunque
   ninguna pantalla se lo enseñe. Un reglamento de carrera metido ahí tal cual
   sería legible por cualquier atleta de cualquier entrenador.
2. **Escritura de cualquier entrenador.** `knowledge_documents_write_coach`
   (`20260723170309_…sql:85-92`) es `for all` con `fn_is_coach_or_admin()`: un
   entrenador puede editar o borrar el documento de otro. Para el catálogo
   global da igual (un solo entrenador hoy); para documentos de SU carrera, no.

### 1.4 IA y coste

| Qué | HOY |
|---|---|
| Modelos | **solo** `lib/ai/model-config.ts`: `TASK_MODEL_SPEC` (`:128`), `chat` → `gpt-5` (`:130`), `message_draft` → `gpt-5-mini` (`:200`), `workout_request` → `gpt-4.1-mini` (`:206`), `workout_parse` → `gpt-5-nano` (`:209`); `modelFor` (`:231`). Solo OpenAI cableado |
| Precios | `lib/ai/pricing.ts`: gpt-5-mini 0,25 / 2,00 $ por M (`:12`), gpt-4.1-mini 0,40 / 1,60 (`:13`), gpt-5-nano 0,05 / 0,40 (`:18`), embeddings 0,02 (`:31`) |
| Registro | `lib/ai/usage-recorder.ts:421` `recordAiUsage` → `ai_usage`, la ÚNICA puerta. Nunca lanza, dice por qué no registró. **RLS `ai_usage_owner`: `user_id = auth.uid()`** (`20260810150225_…sql:89-91`): una pregunta hecha con la sesión del atleta quedaría a su nombre y el entrenador **no la vería** en `/usage` |
| Topes | el chat limita por paso, salida, tiempo y pasos (`lib/ai/chat-presupuesto.ts:56,70,85,95`). `lib/rate-limit.ts` es en memoria por instancia (su cabecera lo admite) |

---

## 2. Modelo de datos (PROPUESTA)

### 2.1 Principio: UN RAG, no dos

El reglamento de una carrera es **un documento más del RAG**, con el mismo
troceo normativo, los mismos embeddings y la misma `Citation`. Lo nuevo es
**a quién pertenece** y **de qué carrera es**. Nada de una segunda tabla de
fragmentos ni un segundo formato de cita (miedo nº 1 del dueño: un concepto,
un sitio).

### 2.2 `knowledge_documents`: tres columnas nuevas

| Columna | Tipo | Para qué |
|---|---|---|
| `coach_id` | `uuid null → auth.users` | null = catálogo global (lo de hoy, la FETRI general incluida); con valor = documento de ese entrenador |
| `carrera_id` | `uuid null → carreras on delete cascade` | el reglamento ESPECÍFICO de esa carrera. Check: `carrera_id is null or (coach_id is not null and category = 'reglamento')` |
| `sustituido_por` | `uuid null → knowledge_documents` | la versión: al subir un PDF nuevo para la misma carrera, el viejo no se borra, se marca sustituido (las respuestas viejas siguen pudiendo enseñar su cita) |
| `fichero_path` | `text null` | la copia del PDF en Storage (§2.5), si la hay |
| `enlace_origen` | `text null` | el enlace que pegó el entrenador (puede coincidir con `carreras.enlace`) |

Ya existen y se usan tal cual: `title`, `category = 'reglamento'`, `source`,
`edition`, `effective_on`. Un documento vigente = `sustituido_por is null`.
Índice único parcial: una sola versión vigente por `carrera_id`.

Qué general rige una carrera: `carreras.reglamento_general_id uuid null →
knowledge_documents`; null = el general FETRI vigente (el de `coach_id is null,
category = 'reglamento'`, título FETRI y `sustituido_por is null`). Así una
carrera internacional podría apuntar a World Triathlon (decisión 8) sin otro
concepto.

### 2.3 La ficha: `carrera_fichas` (tabla nueva)

Una fila por carrera.

| Columna | Qué |
|---|---|
| `carrera_id` | PK, → `carreras on delete cascade` |
| `coach_id` | dueño (el de la carrera; lo comprueba un trigger) |
| `estado` | `borrador` · `publicada` · `desfasada` (el documento cambió después de publicarla: el atleta sigue viendo la publicada con aviso y el entrenador la revisa) |
| `campos` | `jsonb`, forma en §2.4 |
| `documentos` | `uuid[]`: los `knowledge_documents` (con su versión) de los que se generó |
| `generada_at`, `publicada_at`, `publicada_por` | trazabilidad |
| `coste_usd` | lo que costó generarla (también va a `ai_usage`) |

### 2.4 Forma de cada campo de la ficha

Cinco secciones fijas (las que pidió): **Distancias · Drafting · Material y
neopreno · Cortes · Horarios**, y una abierta «Otros» que solo sale si el
entrenador escribe algo. Cada campo:

```
{
  valor: string | null,            // «750 m · 20 km · 5 km»; null = no está en los documentos
  origen: "especifico" | "general" | "entrenador",
  cita: { documento_id, documento, edicion, articulo, frase } | null,
  conflicto: { general: { articulo, frase } } | null,   // el general dice otra cosa
  revisado: boolean
}
```

- `valor = null` se pinta «No viene en el reglamento». **Nunca se rellena con
  conocimiento del modelo**: el esquema exige `cita` cuando `origen` no es
  `entrenador`, y lo que no se puede citar se descarta (igual que hoy los
  generadores descartan lo que no parsea, `docs/ARQUITECTURA-copiloto.md` §5).
- `origen = "entrenador"`: lo que escribe él a mano (p. ej. un horario que solo
  dijo la organización por WhatsApp). Sin cita, con su nombre.
- Los números (temperaturas del neopreno, tiempos de corte…) salen **del
  documento**, nunca de esta propuesta ni del modelo.

### 2.5 Storage: bucket privado `reglamentos`

- Privado (`public = false`), solo `application/pdf`, techo **a calibrar**
  (20 MB). Ruta `coach_id/carrera_id/<documento_id>.pdf`, como
  `athlete-photos`.
- Escritura: el entrenador en su carpeta (`(storage.foldername(name))[1] =
  auth.uid()::text`).
- Lectura del atleta: **por URL firmada de corta duración** generada en
  servidor tras comprobar que la carrera está en `fn_mis_carreras()`; sin
  política de lectura directa para atletas (más simple de razonar). Depende de
  la decisión 5 (si el atleta ve el PDF entero o solo el enlace oficial).

### 2.6 Las preguntas: `carrera_preguntas` (tabla nueva)

No van en `ai_conversations`/`ai_messages`: esos son hilos del entrenador por
superficie (`docs/ARQUITECTURA-copiloto.md` §3) con RLS de su dueño. Una
pregunta del atleta es otra cosa: es **del atleta, sobre una carrera**, y la
puede leer su entrenador.

| Columna | Qué |
|---|---|
| `id`, `carrera_id`, `athlete_id`, `coach_id` | quién y sobre qué |
| `pregunta` | ≤ 500 caracteres (**a calibrar**) |
| `respuesta` | texto |
| `citas` | `jsonb`: array con la MISMA forma que `Citation` (`lib/knowledge/citation.ts`) + `articulo` y `ambito` (`especifico`/`general`). Se guarda la frase verbatim: la cita sobrevive aunque el documento se sustituya |
| `resultado` | `respondida` · `no_esta` (no está en los documentos) · `fuera_de_tema` · `tope` (no se llamó al modelo) · `error` |
| `documentos` | `uuid[]` versiones consultadas |
| `coste_usd`, `modelo`, `created_at` | coste |
| `nota_del_entrenador` | null; si él corrige o completa (decisión 7) |

### 2.7 RLS (PROPUESTA)

Todo se apoya en `fn_mis_carreras()` (§1.1), que ya existe y ya es SECURITY
DEFINER.

**`knowledge_documents` / `knowledge_chunks`** — se sustituye la lectura global:

| Quién | Lee |
|---|---|
| Entrenador/admin (`fn_is_coach_or_admin()`) | `coach_id is null` (catálogo global, como hoy) **o** `coach_id = auth.uid()` |
| Atleta | solo `category = 'reglamento'` y (`coach_id is null` **o** `carrera_id in (select fn_mis_carreras())`) |

En chunks, la misma regla a través del documento (con una función SECURITY
DEFINER `fn_documento_visible(document_id)` para no reentrar en la RLS de
documentos en cada fila — mismo patrón y motivo que
`fn_is_coach_or_admin`). Escritura: `knowledge_documents_write_coach` pasa a
`fn_is_coach_or_admin() and (coach_id is null or coach_id = auth.uid())`.

> Riesgo: cerrar la lectura global puede romper algún lector que hoy lea
> conocimiento con una sesión que no es de entrenador. Antes de aplicarla:
> `git grep -n "knowledge_" -- app lib` en los dos repos (el atleta: cero
> lectores hoy, §1.2) y el ensayo sobre PGlite como
> `lib/carreras/migracion-carreras.test.ts`.

**RPC nueva `match_reglamento_chunks(query_embedding, carrera_id, count)`** —
SECURITY INVOKER (la RLS de arriba ya filtra), devuelve los fragmentos del
**específico vigente de esa carrera ∪ su general**, cada uno con `ambito`. No se
toca `match_knowledge_chunks` (gotcha: cambiar su retorno exige DROP + CREATE,
`docs/ARQUITECTURA-copiloto.md` §4); solo se le añade `where kd.carrera_id is
null` para que el copiloto del entrenador no mezcle reglamentos de carreras
concretas en sus búsquedas generales (decisión del entrenador si los quiere,
ver §4.5).

**`carrera_fichas`**: entrenador todo sobre `coach_id = auth.uid()`; atleta
`select` si `estado in ('publicada','desfasada') and carrera_id in (select
fn_mis_carreras())`.

**`carrera_preguntas`**: atleta `select` de las suyas (`athlete_id` del
`athletes.user_id = auth.uid()`); **sin `insert` directo**: entran solo por el
servidor que llama al modelo (§4). Entrenador `select` de las de sus carreras,
`update` solo de `nota_del_entrenador`.

### 2.8 Migraciones necesarias

Una sola, aditiva, con el patrón de la casa (cabecera con QUÉ / RLS / CÓMO
REVERTIR, código que funciona sin ella detectando 42P01/42703):

1. `knowledge_documents`: `coach_id`, `carrera_id`, `sustituido_por`,
   `fichero_path`, `enlace_origen` + check + índice único parcial.
2. `carreras.reglamento_general_id`.
3. Tablas `carrera_fichas` y `carrera_preguntas` con su RLS.
4. Políticas nuevas de `knowledge_*` (§2.7) y `fn_documento_visible`.
5. `match_reglamento_chunks`; `match_knowledge_chunks` con `carrera_id is null`
   (DROP + CREATE, firma verificada en `pg_proc` antes, como hizo
   `20260829161404`).
6. Bucket `reglamentos` y sus políticas.
7. RPC `registrar_uso_reglamento` (§4.4).

Más: regenerar `lib/database.types.ts` **en los dos repos** y tocar
`docs/bd/DATABASE_SCHEMA.md`. La BD la aplica el dueño en el editor.

---

## 3. Flujos y pantallas (PROPUESTA)

### 3.1 Entrenador (iPad táctil, sin textos explicativos, tutea)

Sitio: **la tarjeta de la carrera abierta** del Calendario de carreras
(`components/carreras/tarjeta-de-carrera.tsx`) — es donde ya están su enlace,
quién va y sus días. Las «Carreras del grupo» (`grupo-ficha.tsx:163`) llevan a
ella; no se repite la pieza.

En la tarjeta abierta, una fila nueva **«Reglamento»**:

```
Reglamento        [ Adjuntar PDF ]  [ Pegar enlace ]
General           FETRI · Edición 2026
```

Con documento:

```
Reglamento        Reglamento Copa del Rey 2027.pdf · 14 artículos   [ Cambiar ]
General           FETRI · Edición 2026
Ficha             Borrador · 2 por revisar                          [ Revisar ]
Preguntas         5                                                 [ Ver ]
```

1. **Adjuntar PDF** → sube a `reglamentos/` → extrae texto en servidor →
   `prepareNormativeText` + `chunkNormativeText` → embeddings con `embedBatch`
   → fila en `knowledge_documents` (con `coach_id`, `carrera_id`). Si sale 0
   artículos (PDF escaneado sin texto): «Este PDF no tiene texto» y no se
   guarda nada. **Idempotencia por `carrera_id`, no por título** (la de
   `ingest.ts:85` es por título y aquí dos carreras pueden llamar igual a su
   documento).
2. **Pegar enlace** → si apunta a un PDF, se descarga una vez y sigue el paso 1
   (decisión 4); si es una página web, se guarda como enlace y **no hay
   preguntas sobre él** (la ficha lo dice: «Documento solo en la web»).
3. Al terminar la indexación se genera **la ficha en borrador** (una llamada,
   §4.6).
4. **Revisar** abre una hoja a pantalla completa con las cinco secciones. Cada
   campo: el valor, el chip de la cita («Art. 4.2 · Específico») que al tocarlo
   enseña la frase, y tres gestos: **✓** (bien), **editar** (pasa a `origen =
   entrenador`), **quitar**. Un campo con `conflicto` sale marcado y enseña las
   dos frases, la específica arriba. Botón **«Publicar»**, que solo se activa
   cuando no queda ningún campo con conflicto sin tocar (los demás no
   bloquean, decisión 6).
5. Cambiar el documento con ficha publicada → la ficha pasa a `desfasada`, se
   regenera un borrador nuevo al lado y él publica cuando quiera.

### 3.2 Atleta (móvil)

En `/objetivos`, cada carrera (`event-row.tsx`) gana una línea **«Reglamento»**
junto a «Web de la carrera», solo si hay ficha publicada o al menos el general.
Lleva a una pantalla nueva `/objetivos/carrera/[carreraId]` (requiere exponer
`carrera_id` en `GoalEvent`, §1.2; la ruta comprueba la participación con la RLS
de `carreras`, sin lógica propia).

```
Copa del Rey y Copa de la Reina de Triatlón
sáb 12 jun · Lugar · Por equipos

Distancias      750 m · 20 km · 5 km            Art. 3.1 ›
Drafting        Permitido                        Art. 5.4 ›
Neopreno        …                                Art. 7.2 · General ›
Cortes          No viene en el reglamento
Horarios        Boxes 8:00–9:15 · Salida 9:30    Tu entrenador

Reglamento de la carrera ›     Reglamento FETRI ›

┌──────────────────────────────────────────┐
│ Pregunta sobre el reglamento…            │ [Enviar]
└──────────────────────────────────────────┘
Tus preguntas
```

- Tocar «Art. 3.1 ›» abre la frase citada en una hoja inferior, con el nombre
  del documento, su edición y «Ver documento».
- Ficha sin publicar: solo el bloque de pregunta y el enlace a los documentos.
  Carrera sin específico: solo el general (decisión 6).
- `desfasada`: la ficha se sigue viendo con «Tu entrenador está revisando
  cambios del reglamento».
- La respuesta se pinta con sus citas como chips y, si es `no_esta`: «No lo
  encuentro en el reglamento de la carrera ni en el general.» + **«Pregúntale a
  tu entrenador»**, que abre `/coach` con la duda ya escrita (la mensajería
  existe, §1.2). Es la salida que evita inventar.
- La app del atleta le habla de tú a él (no confundir con la voz del
  entrenador sobre el atleta, que es la de la app del entrenador).

---

## 4. Las respuestas (PROPUESTA)

### 4.1 Dónde corre

La app del atleta no tiene IA (§1.2) y meterle una copia de `model-config`,
`pricing`, `usage-recorder`, `embedder` y `citation` sería el «concepto
duplicado» que más teme el dueño. Recomendación (decisión 1): **un endpoint en
la app del entrenador**, `app/api/reglamentos/preguntar/route.ts`, fino, que
delega en `lib/reglamentos/responder.ts`. La server action del atleta lo llama
**servidor a servidor** con el token de sesión del atleta; el endpoint lo valida
con `supabase.auth.getUser(token)` y trabaja con un cliente de Supabase **con
ese token** (la RLS de §2.7 hace el resto: no puede consultar carreras que no
son suyas). Sin service_role en el camino de lectura.

Ficheros nuevos en `entrenos-online`, según `docs/ESTRUCTURA.md` («Dónde va un
fichero nuevo»): dominio nuevo `lib/reglamentos/` — `ficha.ts` (forma y
validación, puro), `responder.ts` + `responder-queries.ts`, `ingesta-core.ts`
(PDF → texto → chunks, reutiliza `lib/knowledge/`), `topes.ts` (puro);
`lib/ai/reglamento-respuesta.ts` y `lib/ai/reglamento-ficha.ts` (prompt +
esquema, como `lib/ai/pedido-de-entreno.ts`); dos tareas nuevas en
`model-config.ts`.

### 4.2 Cómo responde

1. Topes (§4.4). Si se pasa: `resultado = tope`, sin llamada.
2. Embedding de la pregunta → `match_reglamento_chunks(carrera_id)`: hasta 8
   fragmentos (**a calibrar**), específico y general, cada uno con su `ambito`.
3. Si ninguno pasa el umbral → `no_esta` **sin llamar al modelo** (coste ≈ el
   embedding). Umbral de partida el de hoy, `DEFAULT_MATCH_THRESHOLD = 0.35`
   (`search.ts:57`), **a calibrar** con preguntas reales.
4. Una llamada `generateObject` con esquema cerrado: `{ resultado, respuesta,
   citas: [{ fragmento_id, articulo }] }`. Reglas del prompt: responde SOLO con
   los fragmentos dados; cada afirmación lleva su artículo; si no está,
   `no_esta`; si no es de reglamento («¿qué ritmo llevo?»), `fuera_de_tema` y
   remite al entrenador.
5. **Verificación en código, no en el prompt**: cada cita debe apuntar a un
   `fragmento_id` de los recuperados y su artículo debe ser el del heading de
   ese fragmento (el ancla del artículo la da `chunkNormativeText`). Una
   respuesta sin ninguna cita válida se convierte en `no_esta`. Las citas que
   se guardan se construyen con `buildCitation` desde el fragmento, nunca
   desde lo que escribió el modelo: la frase es verbatim por construcción.
6. Se guarda en `carrera_preguntas` y se registra el coste.

### 4.3 Si el específico contradice al general

DOCTRINA: manda el específico. PROPUESTA de cómo se ve (decisión 9):

- El prompt recibe los fragmentos etiquetados `ESPECÍFICO` / `GENERAL` y la
  regla «si dicen cosas distintas, responde con el específico y di que en esta
  carrera cambia respecto al general».
- La respuesta enseña primero la cita específica y, debajo, la general con «El
  reglamento FETRI dice otra cosa (art. X); en esta carrera manda el de la
  carrera».
- En la ficha, el conflicto lo detecta la generación (§4.6) y lo resuelve el
  entrenador antes de publicar (§3.1 paso 4).
- Lo que el específico **no** trata se responde con el general, citado como
  general. Que el específico calle no es contradecir.

### 4.4 Coste y topes

Estimación por pregunta (PROPUESTA, **a calibrar** midiendo): ~1.000 tokens de
instrucciones + 8 fragmentos × ~400 = ~4.200 de entrada y ~400 de salida.

| Modelo | Entrada | Salida | ≈ por pregunta |
|---|---|---|---|
| gpt-5-mini (0,25 / 2,00) | 0,0011 $ | 0,0008 $ + razonamiento (si razona 1.500 tokens, +0,003 $) | 0,002 – 0,005 $ |
| gpt-4.1-mini (0,40 / 1,60) | 0,0017 $ | 0,0006 $ | ≈ 0,0023 $ |
| embedding | ~30 tokens | — | despreciable |

Topes propuestos (**a calibrar**, y configurables, no constantes —
parámetros del entrenador):

- por respuesta: `maxOutputTokens` 1.200 y timeout 30 s;
- por atleta: 10 preguntas al día;
- por entrenador: 5 $ al mes en esta tarea; al llegar, el atleta ve «Hoy no
  puedo responder más; pregúntale a tu entrenador» y la ficha sigue;
- caché: la misma pregunta normalizada sobre las mismas versiones de documento
  devuelve la respuesta guardada sin llamar al modelo.

El tope por atleta y por mes se cuenta **en la BD** (filas de
`carrera_preguntas`), no con `lib/rate-limit.ts`, que es por instancia.

**Imputación**: con la RLS de hoy la fila de `ai_usage` quedaría a nombre del
atleta y el entrenador no la vería (§1.4). Propuesta (decisión 2): una RPC
SECURITY DEFINER `registrar_uso_reglamento(pregunta_id)` que escribe la fila en
`ai_usage` con `user_id = coach_id` de la carrera y `metadata.athlete_id`,
llamada desde `recordAiUsage` con un `task` nuevo (`regulation_answer`). Así
`/usage` del entrenador lo enseña sin otro concepto.

### 4.5 El copiloto del entrenador

Hoy `search_knowledge` con `category: 'reglamento'` ya responde dudas de
reglamento al entrenador. Con esta propuesta, `match_knowledge_chunks` deja
fuera los documentos de carrera (§2.7) para no mezclar la Copa del Rey con la
Liga. Si él quiere preguntar al copiloto por una carrera concreta, es una tool
nueva sobre `match_reglamento_chunks` (fase aparte, no en esta propuesta).

### 4.6 La ficha generada

Tarea nueva `regulation_sheet` (una llamada por carrera y versión de
documento). Recupera, por cada sección, los fragmentos con una consulta fija
(«distancias de cada segmento», «drafting / ir a rueda», «neopreno, temperatura
del agua, material», «tiempo de corte, fuera de control», «horario, boxes,
dorsales, reunión técnica») sobre específico ∪ general, y pide un objeto con
las cinco secciones de §2.4, cada valor con su `fragmento_id`. La misma
verificación de §4.2 paso 5. Coste ≈ 5 × la de una pregunta (**a calibrar**),
y solo se paga al subir o cambiar el documento.

---

## 5. Derechos de uso

| Qué | Estado |
|---|---|
| **Aviso legal de triatlon.org** | Leído el 2026-10-19 en `https://triatlon.org/aviso-legal/` (lectura con un resumen automático: **contrastar el texto original antes de decidir**). Dice que la FETRI es titular de los derechos de los contenidos de la web («Todos los derechos reservados») y **prohíbe la reproducción, distribución y comunicación pública con fines comerciales** sin su autorización. **No menciona los reglamentos** en concreto; están enlazados en «Documentación» |
| ¿Es «comercial» enseñar extractos a los atletas de un entrenador que cobra? | **NO VERIFICADO.** Es la pregunta que importa y no la puede contestar un agente |
| ¿Excluye la Ley de Propiedad Intelectual los reglamentos (su art. 13 deja fuera las «disposiciones legales o reglamentarias»)? | **NO VERIFICADO.** Un reglamento de federación no es necesariamente una disposición legal aunque la apruebe el CSD (la circular dice «Autorizada CSD»). Pregunta para un abogado, no para este documento |
| Reglamentos específicos de cada carrera | Son de cada organizador. **NO VERIFICADO**: ninguna condición mirada |
| World Triathlon Competition Rules | **NO VERIFICADO**: sus condiciones no se han mirado |

Postura de diseño mientras tanto (PROPUESTA): **citar, no republicar**.
El atleta ve frases cortas citadas con su artículo, su documento y su edición,
y el enlace a la **fuente oficial** (`knowledge_documents.source`); no se le
sirve el texto entero ni el PDF copiado salvo que el entrenador lo decida
(decisión 5). La copia en Storage es para indexar. Es la postura más
prudente, no una garantía legal. Si el dueño quiere certeza: pedir permiso por
escrito a la FETRI (el aviso remite a ellos para autorizar).

---

## 6. Fases (PROPUESTA)

Cada fase se entrega sola y verificada (tsc → eslint → vitest → next build, y
**mirada en pantalla**: iPad 1366×1024 y 1024×1366 para el entrenador, móvil
375 para el atleta).

| Fase | Qué | Repo | Entregable |
|---|---|---|---|
| **F0** | Migración de §2.8 + ensayo en PGlite (cerrar la lectura global de `knowledge_*` comprobando antes que no rompe ningún lector) + tipos regenerados | online (+ tipos en atleta) | la BD lista; el atleta deja de poder leer las metodologías |
| **F1** | Comprobar que la FETRI general está ingerida (o reingerirla con `npm run seed:reglamentos`) y adjuntar el específico en la tarjeta de la carrera: PDF → texto → chunks → índice. Dependencia de PDF (decisión 4) | online | «Reglamento» en la tarjeta, con nº de artículos |
| **F2** | Ficha: generación en borrador, hoja de revisión, «Publicar» | online | el entrenador revisa y publica |
| **F3** | Atleta: `carrera_id` en `GoalEvent`, línea «Reglamento» en `/objetivos`, pantalla de la carrera con la ficha publicada, citas y documentos. **Sin IA, sin coste** | atleta | el atleta ya consulta su ficha |
| **F4** | Preguntas: endpoint y `lib/reglamentos/responder.ts` (online), caja de pregunta e historial (atleta), topes, caché, «Pregúntale a tu entrenador» | los dos | pregunta-respuesta citada |
| **F5** | El entrenador ve las preguntas por carrera (y su nota), coste en `/usage` | online | control del entrenador |

F3 se puede entregar antes que F4: da valor sin gastar un céntimo.

---

## 7. DECISIONES PARA EL ENTRENADOR

1. **Dónde se responde la pregunta del atleta.**
   a) En la app del entrenador, llamada desde la del atleta (un solo sitio
   para modelo, coste y citas) — **recomendada**. b) IA copiada en la app del
   atleta (espejo). c) Una función de Supabase aparte.
2. **A quién se cuenta el coste.**
   a) A ti, en tu `/usage`, con el atleta apuntado — **recomendada**. b) A
   cada atleta, con una vista para ti. c) No registrarlo (no recomendado: ya
   costó caro no ver el gasto).
3. **Topes.**
   a) 10 preguntas al día por atleta y 5 $ al mes en total, cambiables —
   **recomendada, a calibrar**. b) Solo el tope mensual. c) Sin pregunta
   libre: solo ficha.
4. **Cuando pegas un enlace en vez de un PDF.**
   a) Si el enlace es un PDF, se descarga una vez y se indexa; si es una web,
   solo enlace y sin preguntas — **recomendada**. b) Siempre solo enlace. c)
   Exigir siempre el PDF. (Las tres necesitan, para PDF, añadir una
   librería de extracción de texto: hoy no hay ninguna.)
5. **Qué ve el atleta del documento.**
   a) Las frases citadas y el enlace a la fuente oficial — **recomendada**
   (§5). b) Además, el PDF que subiste. c) Solo la ficha, sin documento.
6. **Carrera sin reglamento propio, o ficha con huecos.**
   a) Se enseña lo del general, marcado «General», y se puede publicar con
   huecos («No viene en el reglamento») — **recomendada**. b) Nada hasta que
   adjuntes el específico. c) No se publica con huecos.
7. **Las preguntas de tus atletas.**
   a) Las ves por carrera, y puedes añadir una nota que el atleta ve bajo la
   respuesta — **recomendada**. b) Las ves, solo lectura. c) Son privadas del
   atleta.
8. **World Triathlon.**
   a) Solo FETRI como general — **recomendada por ahora**. b) Elegir por
   carrera FETRI o World Triathlon (carreras internacionales).
9. **Cuando el de la carrera contradice al general.**
   a) Respuesta con la del específico y, debajo, «el FETRI dice otra cosa (art.
   X)» — **recomendada**. b) Solo el específico, sin mencionar el general.
10. **Modelo.**
    a) A/B con 20 preguntas reales sobre la Copa del Rey entre gpt-5-mini y
    gpt-4.1-mini, y eliges leyendo — **recomendada** (norma de la casa: A/B
    antes de elegir). b) gpt-5-mini directamente. c) gpt-4.1-mini directamente.
11. **Derechos.**
    a) Seguir con «citar, no republicar» y preguntar a la FETRI por escrito en
    paralelo — **recomendada**. b) Consultar antes a un abogado y no
    construir F3-F4 hasta tener respuesta. c) Seguir sin preguntar.

---

## 8. Lo no verificado, junto

- Si la FETRI 2026 y World Triathlon 2026 están ingeridos en producción (§1.3).
- Las políticas reales de `knowledge_*` y `ai_usage` en `pg_policies` (leídas
  solo de las migraciones).
- Que nadie lea hoy `knowledge_*` con sesión de atleta o sin rol de entrenador
  (grep de código: cero en la app del atleta; producción no mirada).
- El texto original del aviso legal de triatlon.org (leído con resumen
  automático) y cualquier condición de los organizadores y de World Triathlon.
- Todos los números de §4.4 y §4.6.
