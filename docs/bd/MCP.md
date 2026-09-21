# MCP de dominio — que un modelo externo entienda y opere la plataforma

> F1 del plan `docs/specs/autoria-directa-entrenador/review-3-en-vivo-y-mcp.md` §4.3.
> El F0 (esta carpeta: [`DATABASE_SCHEMA.md`](DATABASE_SCHEMA.md),
> [`JSONB_SCHEMAS.md`](JSONB_SCHEMAS.md), [`RPC_REFERENCE.md`](RPC_REFERENCE.md)) le dio
> a un modelo el mapa de la BD. Esto le da las **manos**: un servidor MCP propio, de
> dominio, que reusa `lib/` en vez de dejar que el modelo improvise SQL.

**Postura innegociable: LECTURA + PROPUESTA.** Diez tools leen; una escribe, y lo único
que escribe es una fila `pending` en `ai_workout_proposals`. El calendario, el plan y el
catálogo NO se tocan desde aquí. Materializar es siempre un clic del coach en "Por
validar", que dispara las RPCs atómicas que ya existen (`accept_proposal_atomic`,
`create_workout_and_assign`). Es la doctrina *propone-no-pisa* llevada a la superficie de
agentes.

| Pieza | Fichero |
| --- | --- |
| Endpoint (transporte + auth) | `app/api/mcp/route.ts` |
| Configuración y postura de seguridad razonada | `lib/mcp/config.ts` |
| Registro de tools | `lib/mcp/server.ts` |
| Implementación por dominio | `lib/mcp/{athletes,plan,catalog,workouts,proposals,domain}.ts` |
| Contrato común (errores, límites, timeouts) | `lib/mcp/contract.ts` |

---

## 1. Transporte y dependencia

`POST /api/mcp` — **Streamable HTTP**, sin estado, runtime Node.

Se usa `createMcpHandler` de **`@modelcontextprotocol/server` v2** (el SDK oficial de
TypeScript). Devuelve un handler con forma `fetch(Request) => Response`, que es
exactamente lo que consume una route handler de Next 16: sin adaptadores de Node
(`req`/`res`) y sin el paquete `mcp-handler`, que existe para la generación anterior del
SDK y aquí no aportaba nada. Los esquemas de las tools son **zod v4**, que el SDK acepta
de forma nativa (Standard Schema + conversión a JSON Schema) — la misma versión de zod
que ya usa el proyecto, sin dependencia extra.

`GET` y `DELETE` existen porque forman parte del transporte MCP (sesiones de la era 2025);
con serving stateless el SDK responde `405`, que es lo correcto: aquí no hay sesión que
reanudar ni que cerrar.

---

## 2. Configurar y conectar

### 2.1 Variables de entorno

Las cuatro son obligatorias. **Si falta cualquiera, `/api/mcp` responde `503` y no
construye ni servidor ni cliente de Supabase**: sin configurar, el endpoint no existe
como superficie de ataque.

| Variable | Qué es |
| --- | --- |
| `MCP_API_TOKEN` | El bearer que enviará el cliente MCP. Mínimo 24 caracteres; genera uno aleatorio (`openssl rand -hex 32`). |
| `MCP_COACH_USER_ID` | `profiles.id` (uuid) del coach en cuyo nombre opera el MCP. Debe tener `role='coach'` o la ruta responde `403`. |
| `MCP_SUPABASE_KEY` | Clave de Supabase server-side que usa el MCP (ver §5 — **léelo antes de desplegarlo**). |
| `NEXT_PUBLIC_SUPABASE_URL` | Ya existe en la app. |

**¿Cuáles faltan?** La pantalla **`/agentes`** lo dice arriba del todo, con tu sesión de
coach: si la puerta está cerrada, lista los NOMBRES que faltan (nunca los valores, que no
salen de Vercel). El `503` del endpoint no los publica — ver §5.5.

### 2.2 Cliente MCP (Claude Code y compatibles)

El fichero `.mcp.json` del repo **no se toca**: este servidor se declara donde el usuario
quiera (config global de su cliente MCP, o un `.mcp.json` propio fuera del repo). Ejemplo
de entrada:

```jsonc
{
  "mcpServers": {
    "entrenos": {
      "type": "http",
      "url": "http://localhost:3000/api/mcp",
      "headers": {
        "Authorization": "Bearer ${MCP_API_TOKEN}"
      }
    }
  }
}
```

En producción, la misma entrada con la URL desplegada
(`https://<tu-dominio>/api/mcp`). Nunca escribas el token literal en un fichero
versionado: usa la expansión de variables de entorno de tu cliente MCP.

### 2.3 Comprobar que responde

```bash
curl -s -X POST http://localhost:3000/api/mcp \
  -H "Authorization: Bearer $MCP_API_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

La respuesta llega como `application/json` o como `text/event-stream` con un solo
evento (`event: message` + `data: {...}`), según cómo clasifique el SDK al cliente
(era moderna vs. fallback stateless de 2025). A un cliente MCP le da igual; si lo
pruebas con `curl`, quédate con la línea `data:`.

Respuestas de error posibles, todas en JSON:

| Código | Significado |
| --- | --- |
| `503` | Falta configuración. El cuerpo trae **solo** `{"error":..., "codigo":"mcp_no_configurado"}` — ni nombres ni valores. Para saber QUÉ falta: la pantalla `/agentes` con tu sesión de coach, o el log del servidor (`mcp.request` / `status:"no_configurado"` / `missing:[...]`, en Vercel runtime logs). |
| `401` | Falta el header `Authorization` o el token no coincide. |
| `403` | `MCP_COACH_USER_ID` no existe o no tiene `role='coach'`. |
| `405` | `GET`/`DELETE`: no hay sesión MCP que reanudar (serving stateless). |

---

## 3. Catálogo de tools

Convenciones: parámetros y claves de respuesta **en español**, como el dominio; respuesta
siempre **JSON compacto**; toda lista pagina con tope **50**; los errores de dominio
viajan como `{"error":{"codigo","mensaje","pista"}}` con `isError: true`.

### 3.1 Semántica (empieza por aquí)

| Tool | Firma | Devuelve |
| --- | --- | --- |
| `describe_domain` | `()` | Mapa del modelo de datos y del vocabulario cerrado (disciplinas, zonas, fases, niveles, patrones de carga, formato de `structure`, cómo funcionan las propuestas). Extracto estático de esta carpeta. |
| `list_methodologies` | `()` | Metodologías activas con cuándo usarlas / cuándo no. Marca `cejuela` como ancla del proyecto. |
| `list_phases` | `()` | `base·especifico·pico·descarga·transicion·mantenimiento`, los códigos legado (`base/build/peak/race`) y los modos de bloque del coach. |
| `list_zones` | `(disciplina?)` | Z1..Z8 por disciplina con `pct_low`/`pct_high` sobre el umbral. |

### 3.2 Atleta y plan

| Tool | Firma | Devuelve |
| --- | --- | --- |
| `list_athletes` | `(limite?, incluir_inactivos?, incluir_test?)` | Roster: nombre, modalidad, nivel por disciplina, horas objetivo, próximo evento **A** con días restantes, y CTL/TSB de la última foto del PMC. |
| `get_athlete_context` | `(athlete_id)` | Umbrales por disciplina y overrides de zona, niveles, días disponibles, horas (obj/min/máx), limitadores, gimnasio, eventos, CTL/TSB, notas y **lesiones activas**. |
| `get_plan_state` | `(periodization_id \| athlete_id)` | Mesociclos (fase, modo del coach, objetivo, fechas, patrón de carga, cuál es el actual), semana actual (tipo, TSS objetivo, horas y ECO planificados, reparto de zonas, nº de asignaciones), avisos del plan y qué queda por validar. |

`get_athlete_context` devuelve `lesiones_activas: null` (no `[]`) cuando la tabla
`athlete_injuries` no existe en esa base de datos: "no lo sé" no es "no tiene". Lo mismo
hace `get_plan_state` con `avisos_plan` si falta `plan_warnings`.

**Ejemplo** — `get_plan_state({"athlete_id":"…"})`:

```jsonc
{
  "periodizacion": { "id": "…", "nombre": "Ironman Vitoria 2027", "inicio": "2026-01-05", "fin": "2027-07-11" },
  "atleta": { "id": "…", "nombre": "Ana García" },
  "hoy": "2026-08-05",
  "mesociclos": [
    { "orden": 2, "fase": "pico", "modo_coach": "calidad", "inicio": "2026-08-03",
      "fin": "2026-08-30", "patron_carga": "3+1", "semanas": 4, "actual": true }
  ],
  "semana_actual": {
    "microcycle_id": "…", "semana_inicio": "2026-08-03", "tipo": "CARGA",
    "tss_objetivo": 430, "horas_planificadas": 6,
    "segundos_por_disciplina": { "natacion": 7200, "ciclismo": 14400 },
    "eco_planificado": 672, "reparto_zonas_pct": { "Z2": 80, "Z4": 20 }, "asignaciones": 2
  },
  "avisos_plan": [{ "codigo": "horas_asumidas", "mensaje": "…" }],
  "pendientes": { "propuestas_entreno": 1, "asignaciones_generadas": 0 }
}
```

### 3.3 Catálogo y entrenos

| Tool | Firma | Devuelve |
| --- | --- | --- |
| `search_catalog` | `(disciplina?, zona?, objetivo?, nivel?, dureza_objetivo?, dureza_tolerancia?, texto?, limite?, offset?)` | Peldaños con coordenada, descripción, dosis objetivo y las métricas **derivadas**: dureza, densidad, continuidad, piezas, tramo más largo, volumen en zona y unidad. Con `dureza_objetivo` filtra por tolerancia (±0.08 por defecto) y ordena por cercanía. |
| `measure_workout` | `(disciplina, descripcion \| structure, zona_objetivo?)` | Mide una sesión con el parser y el motor de dureza reales, sin tocar la BD. `medible:false` cuando la estructura no permite medir — no se inventan ceros. |
| `find_or_generate_rung` | `(disciplina, zona, objetivo, nivel, dureza_objetivo, tolerancia?, volumen_modo?, volumen_valor?)` | Busca primero en el catálogo real; solo genera con el LLM si no hay nada dentro de tolerancia, respetando la mecánica de los hermanos y la ley dura de la doctrina. **Cero escrituras**: lo generado viene marcado como pendiente de validación y sin `workout_id`. |

`search_catalog` reusa la RPC `filter_workouts` ([`RPC_REFERENCE.md`](RPC_REFERENCE.md)
§3) y le añade la capa de dureza. Para "dame un Z4 de N7 con esta dureza", el SQL
determinista por coordenada es **mejor** que la búsqueda semántica — por eso el catálogo
no está embebido (review-3 §4.2).

**Ejemplo** — `measure_workout({"disciplina":"carrera","descripcion":"10x4'Z4 r=1'30\""})`:

```jsonc
{
  "estado_parseo": "parsed", "medible": true, "unidad": "s",
  "dureza": 0.288, "densidad": 0.727, "continuidad": 0.1, "piezas": 10,
  "tramo_mas_largo": 240, "volumen_en_zona": 2400, "volumen_recuperacion": 900,
  "carga": { "distancia_m": 0, "duracion_s": 3300, "repeticiones": 10 }
}
```

### 3.4 La única escritura

| Tool | Firma |
| --- | --- |
| `propose_assignment` | `(athlete_id, fecha, nota, workout_id \| descripcion_libre, disciplina?, zona?, nivel?, objetivo?, duracion_min?, hora?, batch_id?)` |

Crea **una propuesta `pending`**, nunca una asignación. Dos formas:

- **`workout_id`** — un peldaño que ya existe (viene de `search_catalog` o de
  `find_or_generate_rung` con `origen:"catalogo"`).
- **`descripcion_libre`** — notación del entrenador para algo que no está en el catálogo
  (p. ej. un peldaño recién generado). Requiere `disciplina` y `zona`, porque la RPC
  `create_workout_and_assign` resuelve la celda por esos códigos al aceptar. En natación
  (metros) hace falta además `duracion_min`: la notación no da tiempo.

`batch_id` agrupa varias propuestas para que el coach acepte la semana entera de una vez.

Respuesta:

```jsonc
{
  "proposal_id": "…", "estado": "pending", "microcycle_id": "…",
  "semana_inicio": "2026-08-03", "fecha": "2026-08-05", "tipo": "catalogo", "workout_id": 1234,
  "donde_lo_ve_el_coach": "Pestaña 'Por validar' del plan (/periodization/[id]?tab=porValidar) y en el hilo del copiloto.",
  "siguiente_paso": "La propuesta NO está en el calendario. Solo se materializa si el coach la acepta; puede editarla o rechazarla."
}
```

A diferencia del copiloto interno, esta tool **no envuelve** el entreno en una sesión
completa (calentamiento + principal + vuelta a la calma): esa rama crea filas en
`workout_sessions`/`session_segments` antes de que el coach decida, y un servidor abierto
a modelos externos no debe dejar residuo en la biblioteca por una propuesta que quizá se
rechace.

### 3.5 Errores

Vocabulario cerrado, para que el modelo pueda ramificar sin leer prosa:

| `codigo` | Cuándo | Qué hacer |
| --- | --- | --- |
| `no_encontrado` | El recurso no existe **o no es de este coach** (indistinguible a propósito) | Recuperar ids válidos con `list_athletes` / `search_catalog` |
| `sin_permiso` | Fuera del alcance del coach configurado | No reintentar |
| `entrada_invalida` | Parámetros incoherentes (XOR incumplido, rango fuera) | Corregir y reintentar |
| `error_bd` | Falló la consulta | Reintentar acotando |
| `tabla_ausente` | La tabla/columna no existe en esta BD (fail-soft) | Seguir sin ese dato; **no** reintentar |
| `error_generacion` | El generador de peldaños falló | Reintentar con otra dureza/tolerancia |
| `timeout` | Se agotó el tiempo (15 s lectura, 90 s generación) | Acotar la petición |

---

## 4. Un recorrido típico

1. `describe_domain()` — si el modelo no conoce la plataforma.
2. `list_athletes()` — elegir atleta; ya trae nivel, evento A y CTL/TSB.
3. `get_athlete_context(athlete_id)` — umbrales, días disponibles, limitadores, lesiones.
4. `get_plan_state({athlete_id})` — fase del bloque, semana actual, horas/ECO, huecos.
5. `search_catalog({disciplina, zona, nivel, dureza_objetivo})` — o
   `find_or_generate_rung(...)` si el catálogo no tiene el peldaño que hace falta.
6. `propose_assignment({athlete_id, fecha, workout_id, nota})` — una por sesión, con el
   mismo `batch_id` si es una semana entera.
7. **El coach decide** en "Por validar". El MCP no puede aceptar por él.

---

## 5. Postura de seguridad

1. **Lectura + propuesta.** Ninguna tool escribe `workout_assignments`, `periodizations`,
   `mesocycles`, `microcycles`, `workouts` ni `workout_sessions`. La única escritura es el
   INSERT de la propuesta. `lib/mcp/proposals.test.ts` lo verifica tabla por tabla: si un
   refactor tocara el calendario, el test falla.
2. **Opt-in duro.** Sin las cuatro variables, `503` y nada montado.
3. **Auth V1: un coach, un token.** `Authorization: Bearer` comparado en **tiempo
   constante**. La identidad del coach sale del ENTORNO, no de la petición: un cliente MCP
   no puede pedir datos "de otro coach" porque no hay forma de nombrarlo. El perfil se
   valida en cada petición (`role='coach'`, si no `403`).
4. **Propiedad enforcada en código.** El cliente de Supabase del MCP es server-side y
   salta la RLS, así que **cada** query lleva su filtro explícito
   (`athletes.coach_id = <coach>`, `ai_workout_proposals.user_id = <coach>`, el embed
   `athletes!inner` en periodizaciones). Los tests de `lib/mcp/*.test.ts` comprueban que
   esos filtros siguen ahí.
5. **Nada sensible se expone.** Los tokens de Strava (`strava_connections`,
   `strava_get_tokens`) no tienen tool; `describe_domain` es un extracto estático, no un
   volcado de la BD; y el `503` **no** enumera las variables que faltan — solo un código
   estable (`mcp_no_configurado`). Hasta 2026-09-21 sí las publicaba, razonado como "los
   nombres no son secretos": lo son en contexto, porque un endpoint público y sin
   autenticar confirmando que existe y enumerando las piezas sin poner de una clave que
   salta la RLS es reconocimiento gratis. El detalle va por dos canales que solo alcanza
   el dueño: el log del servidor y la pantalla `/agentes` (sesión de coach ya
   autenticada). **No** se condiciona al `Authorization: Bearer` porque eso falla justo
   cuando hace falta: si la variable que falta es `MCP_API_TOKEN` no hay token esperado
   contra el que comparar y ninguna petición podría autorizarse nunca.
6. **Sin estado.** Una instancia de servidor por petición: no hay sesión MCP viva que
   secuestrar.

### ⚠️ Decisión pendiente de confirmar por el dueño del repo

`lib/supabase/no-service-role-in-runtime.test.ts` prohíbe usar
`SUPABASE_SERVICE_ROLE_KEY` en `app/` y `lib/`: esa variable **no está configurada en
Vercel a propósito** desde `56b327a`, y reintroducirla rompió la app en producción una
vez. Este servidor **no la usa ni la reintroduce** — declara su propia
`MCP_SUPABASE_KEY`. Pero el efecto práctico es el mismo (una clave server-side que salta
la RLS en runtime), compensado con la propiedad enforcada en código y con la superficie
reducida a lectura + propuesta.

Consecuencia práctica: **el V1 está pensado para uso local o en red privada** (el cliente
MCP corre en la máquina del coach contra `localhost:3000`). Antes de desplegarlo en
Vercel hay que decidirlo conscientemente y, si se hace, valorar además:

- Restringir el acceso al endpoint (Vercel Firewall / IP allowlist).
- Rotar `MCP_API_TOKEN` periódicamente.
- La recomendación de la review-3 §4.3: bajar el MCP oficial de Supabase a
  `read_only=true` en `.mcp.json` una vez exista este MCP de dominio — las escrituras,
  siempre por propuestas.

---

## 6. Mantenimiento

- `MCP_TOOL_NAMES` (`lib/mcp/server.ts`) es la fuente única del catálogo de tools:
  `lib/mcp/server.test.ts` comprueba que lo registrado coincide con esa lista y que todos
  los `inputSchema` se convierten a JSON Schema (si uno no lo hiciera, el fallo aparecería
  en la primera conexión de un cliente real, no en CI).
- `DOMAIN_SUMMARY` (`lib/mcp/domain.ts`) es un extracto **hardcodeado** de esta carpeta —
  no se lee el markdown en runtime porque el bundle de una route handler no lo arrastra.
  Toda migración que cambie el esquema debe actualizar `docs/bd/` (ya lo exige
  [`README.md`](README.md)) **y**, si toca vocabulario o cadenas de propiedad, ese
  extracto.
- Las tools reusan `lib/` y no duplican lógica: `filter_workouts` (RPC) para el catálogo,
  `measureHardness`/`parseWorkoutDescription`/`summarizeWorkload` para medir,
  `findOrGenerateRung` para los peldaños, `plannedEcoFromZonePct` para el ECO. Si una
  tool necesita algo nuevo, la regla es escribirlo en `lib/<dominio>/` y llamarlo desde
  aquí, no implementarlo en `lib/mcp/`.
