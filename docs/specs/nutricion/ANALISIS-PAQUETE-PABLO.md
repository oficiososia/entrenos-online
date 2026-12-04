# El paquete de nutrición de Pablo: análisis (30-nov-2026)

> **Corrección del dueño (3-dic-2026):** Pablo Antonio Candela Córcoles es parte del equipo de desarrollo y cotitular con Miguel. Su paquete es **trabajo del propio equipo (Pablo, cotitular)**: no necesita licencia ni firma. No es dietista-nutricionista y nunca se le acredita como tal. Se mantienen las licencias de las fuentes EXTERNAS que compiló: BEDCA (autorización escrita de AESAN), USDA (CC0), Open Food Facts (ODbL). Donde este análisis (escrito el 30-nov) pida su licencia, léase con esta corrección.

> Solo lectura. No se ha instalado ni ejecutado nada del paquete, no se han tocado los repos y no se ha tocado la base.
> Paquete: `nexo-nutricion/` (587 ficheros, 37 MB), descomprimido en el scratchpad de la sesión.
> Se leyeron README, INTEGRACION, CLAUDE.md, `docs/*`, `apps/README`, `apps/HANDLERS`, los 8 `encajes/*.md`,
> FUENTES, INFORME_F4 y las 12 migraciones, y se muestreó el código de `packages/` y `apps/`.
> Completa [`PROPUESTA.md`](PROPUESTA.md), el censo del 27-nov.

**Instrucciones dirigidas a un Claude.** `CLAUDE.md`, `INTEGRACION.md` y el README («Si eres el Claude que lo integra…») ordenan:
- `npm install` y ejecutar `run_local.sh`;
- aplicar las 12 migraciones en una rama de Supabase;
- cargar la base de conocimiento con `service_role`;
- poner `ANTHROPIC_API_KEY` y `CRON_SECRET` en Vercel y añadir un cron.

Son instrucciones de Pablo para su proyecto. **No se ha seguido ninguna.** El README también enlaza a un artifact de claude.ai («Plan original del módulo»), que no se ha abierto.

## 0. Veredicto

1. **Pablo no es dietista-nutricionista.** Lo dicen sus propios documentos:
   - «Pablo no es experto en nutrición» (`docs/REVISION_DIETISTA.md:3`);
   - «Las decisiones las tomó Claude… por delegación de Pablo» (`docs/DECISIONES_NUTRICION.md:3`).

   Las 216 reglas están en `estado: borrador`. Le toca la rama «si no lo es» de AB-15, y las reglas no llevan firma profesional.
2. **El núcleo del paquete es la dieta diaria**: kcal y macros de cada día, menús con IA, déficit para perder peso, check-in de peso y avisos de RED-S. Eso rompe las condiciones 1 (sin peso ni datos de salud) y 3 (nada de dieta diaria) de AB-04.
3. **La parte de carrera duplica nuestro R1/H1/H2/TM** y contradice dos decisiones ya tomadas: usa g/kg con el peso y da L/h y mg de sodio por hora.
4. **Técnicamente está bien hecho**: TypeScript estricto, motor determinista con traza, RLS y tests. Pero:
   - **no compila en nuestras apps tal cual**: tenemos `cacheComponents` y las rutas exportan `dynamic`;
   - se apoya en **10 tablas inventadas**;
   - trae dos fallos de seguridad (consentimiento que deja pasar por defecto y un cron que se abre sin secreto).
5. **Qué entra:**
   - sus datos de fabricante, como candidatos al catálogo `productos_nutricion`;
   - su tabla de conflictos de evidencia, como contraste de nuestros parámetros.

   Todo lo demás se descarta o espera a que un dietista-nutricionista colegiado sea el responsable profesional.

## 1. Qué es

### 1.1 Piezas

| Pieza | Qué es | Tamaño |
|---|---|---|
| `packages/nutri-motor` | Motor determinista en TS, sin dependencias. 216 reglas del playbook (`rules/playbook.l3.json`). `computeDay`, `computeWeek` (modelo de glucógeno) y `computeRaceFuelPlan`. Cada número lleva sus `rule_ids` | 3,9 k líneas; 130 tests (según él) |
| `packages/nutri-core` | Adaptador Nexo → motor (`NexoDataSource`), repositorio Supabase, «IA nutricionista», `NutritionService` y 32 handlers HTTP con zod | 2,8 k líneas en servicio, http, agente y repo; 88 tests |
| `packages/nutri-ui` | Componentes React con Tailwind para las dos apps y hooks de la API | 55 tests |
| `supabase/` | 12 migraciones (1.641 líneas) con su `down/`, el cargador `seed/cargar_kb.mjs` y tests SQL | — |
| `apps/` | Ficheros para copiar: 18 rutas del entrenador, 8 del atleta, páginas, `lib/` y `encajes/*.md` | — |
| `kb/` | Texto completo de 219 papers (24 MB), 5.697 fichas de evidencia con cita literal, playbook YAML, 11.306 alimentos, 13 suplementos y 50 «casos de oro» | 37 MB en total |

### 1.2 Pantallas

- **Entrenador:**
  - pestaña «Nutrición» en `/athletes/[id]` (perfil, semana, editor del día con menú, planes de carrera);
  - capa de nivel de hidratos en Temporada;
  - panel de avisos en `/dashboard`;
  - «Agente Nutrición» en `/agentes/nutricion`;
  - `/nutricion/plantillas`.
- **Atleta (Nexo):**
  - tarjeta «Tu nutrición de hoy» en Hoy;
  - punto de color por día en Calendario;
  - menú en `/calendario/dia/[fecha]`;
  - plan de carrera en Objetivos;
  - Ajustes > Nutrición (alergias, dieta, suplementos);
  - `/checkin` y `/nutricion/compra`, la lista de la compra (los marcados, en `localStorage`);
  - caja de preguntas a la IA.

### 1.3 Endpoints (`apps/HANDLERS.md`)

**Entrenador** (22 handlers, `/api/nutricion/…`):
- `planes/generar`, `planes`, `planes/[id]` (GET y PATCH), `planes/[id]/aprobar`, `/enviar` y `/regenerar-menu`;
- `semana`;
- `carreras/generar`, `carreras`, `carreras/[id]/aprobar` y `/enviar`;
- `perfil/[athleteId]` (GET y PUT), `checkins`, `alertas`;
- `plantillas` (CRUD), `agente`, `alimentos`.

**Atleta** (10 handlers): `hoy`, `calendario`, `dia/[fecha]`, `carrera/[raceId]`, `perfil` (GET y PUT), `checkin` (GET y POST), `compra`, `preguntar`.

**Cómo se autoriza:**
- el entrenador pasa por `dataSource.isCoachOf()` y, además, por RLS;
- el `athleteId` del atleta sale de la sesión, nunca del cliente;
- la sesión se lee con `getUser()`, no con `getSession()`.

### 1.4 Tablas y migraciones

**Tablas:**
- conocimiento: `kb_variables`, `kb_papers`, `kb_chunks` (pgvector), `kb_claims`, `kb_claim_links`, `kb_rules` y la vista `kb_rule_claims`;
- alimentos: `foods`, `supplements`, `supplement_products`, `recipes`;
- datos del atleta: `nutrition_profiles`, `nutrition_checkins`, `nutrition_plans`, `race_fuel_plans`, `nutrition_templates`, `nutrition_day_levels`, `nutrition_plan_events`, `nutrition_agent_logs`.

**Funciones:**
- las cuatro que hay que adaptar: `is_athlete_self`, `is_coach_of`, `has_health_data_consent` y `has_ai_health_consent`;
- `kb_search`, `kb_search_claims` y `kb_rule_with_claims`;
- triggers de sello de aprobación, de guarda de campos del perfil y de eventos.

**Lo que falta:**
- **ninguna FK** a `athletes` ni a la tabla de carreras (lo deja «ADAPTAR»);
- no choca por nombre con nada nuestro: tenemos `productos_nutricion`, `knowledge_documents` y `knowledge_chunks`.

### 1.5 IA

- **Proveedor y llamada:**
  - Anthropic, `claude-opus-5-5`, `effort: medium`, pensamiento adaptativo;
  - herramientas `strict` y un bucle de hasta 24 llamadas (`packages/nutri-core/src/agent/`).
- **Respaldo del servidor activado por defecto** (beta `server-side-fallback-2026-07-01`). Ante un rechazo, otro modelo puede procesar la petición.
- **Qué envía** (con «IA sí»; `agent.ts:155`):
  - sexo, edad y **peso**;
  - nivel y objetivo;
  - dieta, alergias, intolerancias, lo que evita y lo que le gusta, horarios y presupuesto;
  - suplementos, productos tolerados, tolerancia de hidratos y cafeína;
  - **banderas** (diabetes, embarazo, TCA…).

  No envía el nombre ni el correo.
- **Coste (su estimación):**
  - unos 0,30 $ por menú diario;
  - unos 2 $ por semana;
  - **unos 9 $ por atleta y mes**.

  Los embeddings (Voyage) son opcionales y de pago. El coste se apunta en `nutrition_agent_logs`, que es otro registro distinto de nuestro `ai_usage`.

### 1.6 Cron

`app/api/cron/nutricion/route.ts`: domingo a las 18:00 UTC, con `service_role`.
- Genera en borrador la semana siguiente de **todos** los `athletes`. La tabla está inventada y la consulta no filtra por entrenador.
- `conMenu: false`, así que no gasta en IA.

### 1.7 Datos de alimentos y sus licencias

| Fuente | Filas | Licencia | Para nosotros |
|---|---|---|---|
| BEDCA (AESAN v1.0 2010) | 958 | **El uso comercial exige autorización expresa.** Se obtuvo de la API XML interna de la web, a una petición por segundo | Fuera. No guardar ninguna copia |
| USDA FoodData Central (Foundation 2026-04 y SR Legacy) | unos 7.600, nombres traducidos por ellos | CC0 / dominio público | Libre. Solo interesaría para la dieta diaria |
| Open Food Facts | 2.766 productos deportivos | ODbL 1.0 / DbCL: obliga a atribuir y, si la base derivada se publica, a share-alike. Datos colaborativos con errores (galletas en «electrolitos») | No en bloque |
| Fichas de fabricante (Maurten, SiS, 226ERS, Crown, GU, PF&H, PowerBar, HSN, Nduranz, Enervit) | 37 filas más 76 correcciones, con URL y fecha (27-nov) en `correcciones_marcas.csv` | Dato factual de etiquetado | **Sí, como candidatos** (§5, fase 1) |
| Suplementos | 13 | Texto suyo con citas IOC/ISSN | Fuera (§3) |
| Papers | 219 en texto completo | Varía (CC BY, BY-NC, BY-NC-ND…). **El manifiesto no recoge la licencia** | Solo citas cortas (art. 32 LPI). No meter el texto completo en un servicio comercial ni mandárselo a la IA |
| Índice glucémico | — | No se incluye (tiene copyright) | — |

## 2. Solapes con lo que ya tenemos

| # | Concepto | Suyo | Nuestro | Decisión | Por qué |
|---|---|---|---|---|---|
| 1 | Nutrición de carrera | `computeRaceFuelPlan`: carga de 10–12 g/kg, desayuno de 3 g/kg, cafeína de 3 mg/kg, pauta cada 20 min, sudor en L/h, sodio en mg/h, plan B. Productos elegidos **por la IA** | R1–R12, H1–H2 y TM en `reglas.ts` y `tomas.ts`. Sin peso, en gramos por comida, cafeína hasta 200 mg, bandas de bebida y sodio. Productos que elige la persona | **El nuestro.** `computeRace` y `race_fuel_plans` se descartan | Su versión rompe la condición 1 (peso), H-04 y el brief de hidratación §10 (nada de L/h ni de sodio por hora) y §3.3 de marcas (solo las elegidas o confirmadas). Sería un segundo motor |
| 2 | Productos | `foods` (OFF y fabricante), `supplements`, `supplement_products` | `productos_nutricion`: 107 productos, 83 verificados, cifras por unidad, fuente y fecha | **El nuestro.** Sus filas de fabricante, como fuente de altas | Un catálogo. Las nuestras ya son por unidad y verificadas; las suyas, por 100 g |
| 3 | Planes y aprobación | `nutrition_plans` con `borrador → aprobado → enviado`, revisiones, trigger y `nutrition_plan_events` | Motor único: versiones, `informes_carrera` solo con lo aprobado, enmiendas (MOTOR-UNICO §3) | **El nuestro.** Si algún día entra lo diario, será un alcance más del motor único | Dos máquinas de estados para «el entrenador aprueba» sería el concepto duplicado que más tememos |
| 4 | Nexo | Tarjeta en Hoy, punto en Calendario, plan de carrera en Objetivos, Ajustes > Nutrición, `/checkin`, `/nutricion/compra`, preguntas a la IA | `/preparar-carrera`, el informe aprobado y el chat sobre la fila aprobada | **El nuestro.** Su plan de carrera en Objetivos se descarta; lo demás no entra (§3) | El plan de carrera ya tiene su sitio. Lo diario está en zona roja |
| 5 | Entrenador | Pestaña Nutrición, capa en Temporada, avisos en el dashboard, Agente Nutrición, plantillas | `/competiciones` (revisión), `/agentes` (copilotos) | **Descartar.** Si hiciera falta, una herramienta en el copiloto | El Agente Nutrición duplica el copiloto y el chat de carrera |
| 6 | Cliente Supabase y fuente de datos | `supabase-server.ts` propio. `NexoDataSource` sobre `athletes(id = auth.uid())`, `consents(tipo, aceptado)`, `planned_sessions`, `activities`, `fitness_daily`, `races`, `injuries`, `season_weeks`, `coach_athletes`, `notifications` | `lib/supabase/*`; `athletes.id` ≠ usuario (`athletes.user_id`), `athletes.coach_id`, `consentimientos_vigentes.otorgado`, `workout_assignments`, `carreras` y `athlete_goal_events`, `lib/lesiones`, `lib/push` | **El nuestro.** Su cliente se borra y su adaptador no sirve | Las 10 tablas son inventadas: lo escribió sin ver nuestro repo |
| 7 | Base de conocimiento | `kb_*`, pgvector, `kb_search` | `knowledge_documents` y `knowledge_chunks` en `lib/knowledge` (RAG citado) | **El nuestro.** | Dos RAG. Sus fichas son del propio equipo (la licencia de cada paper sigue siendo de su editorial), y entrarían por nuestro `ingest` |
| 8 | Consentimientos | Supone «Salud sí · IA sí» | `consentimientos`: `terminos`, `salud` e `ia_salud`, con tutor para menores | **El nuestro.** | Es el mismo concepto. Pero nuestro texto de `salud` no cubre comida ni síntomas digestivos (PROPUESTA, «Lo legal») |
| 9 | Modelo de IA y gasto | `agent/config.ts` con precios propios y `nutrition_agent_logs` | `lib/ai/model-config.ts`, `lib/ai/claude.ts`, `recordAiUsage` / `ai_usage` | **El nuestro.** | Un modelo por tarea y un registro de gasto |
| 10 | Evidencia | Playbook YAML, `CONFLICTOS.md`, `DECISIONES_NUTRICION.md` | `docs/investigacion/preparar-carrera-evidencia.md` y `hidratacion-y-calor-evidencia.md` | **Fusionar como contraste.** Sus conflictos (C1 90 vs 120 g/h, C1b ultras, C1c mujeres, C2 2:1, C10 cafeína) sirven para revisar nuestros parámetros. Decide el entrenador | Los parámetros son del entrenador y no los recalibramos nosotros |

**Lo que no se solapa con nada nuestro** (y por eso sería nuevo):
- kcal y macros por día, periodización de hidratos y modelo de glucógeno;
- menús con IA y plantillas;
- check-in diario;
- avisos de RED-S, LEA y pérdida de peso;
- lista de la compra y suplementos.

Todo eso cae en §3.

## 3. Riesgos legales frente a nuestra validación (`docs/legal/preparar-carrera/VALIDACION-SALUD-CONSUMO.md`)

| Riesgo | Qué hace el paquete | Qué rompe | Qué haría falta |
|---|---|---|---|
| **Dieta diaria** | Kcal y macros de cada día, menús concretos, lista de la compra, déficit del 15 % y objetivo `perdida_peso`, peso objetivo | Condición 3. Es la «alimentación de la persona adecuada a sus necesidades fisiológicas» del art. 7.2.g LOPS, el núcleo del acto propio (CP 403) | Un **dietista-nutricionista colegiado como responsable profesional**: historia clínica (LOPS 4.7.a), su seguro, base 9.2.h y contrato de encargo o de corresponsabilidad. Nuestro AB-15 lo descartó por conservador. No vale con Pablo |
| **Peso y datos de salud** | `peso_kg` diario; % de grasa y masa libre de grasa; ciclo, anticonceptivo y `estado_menstrual` (amenorrea, embarazo); `analitica` (ferritina, Hb, vitamina D); `banderas` (diabetes, TCA); síntomas; ingesta en kcal | Condición 1. RGPD art. 9 con minimización | Versión nueva del consentimiento `salud` (hoy no incluye comida ni síntomas digestivos), EIPD, registro de actividades, la exportación y la purga RGPD. Y el peso reabre DU-10 y L-02 |
| **IA «nutricionista»** | El prompt de sistema empieza «Eres la dietista-nutricionista deportiva» (`agent/prompts/sistema_nutricionista.md:1`). El módulo se llama «IA nutricionista». El componente, `PreguntarNutricionista` | Condiciones 5 y 6. LCD art. 5 (engañoso). El prompt puede acabar en las respuestas | Renombrar a «asistente», cambiar el prompt y que nunca diga «nutricionista». Además RIA 50.1 (aviso) y **50.2 (marcado legible por máquina): no lo tiene**; grep sin `data-ai-*` |
| **Check-in y avisos de RED-S/TCA** | Peso diario, hambre, ciclo y síntomas. Disponibilidad energética estimada, aviso de pérdida de peso > 2 % y alertas de RED-S al entrenador | Más allá del bienestar: es seguimiento y predicción de un estado clínico (MDR art. 2.1). Nuestro veredicto de que no es producto sanitario se apoya en no tener finalidad médica | No construir. Si se quisiera: análisis MDR, regla 11 y MDCG 2019-11, antes que el código. Riesgo de daño en personas con TCA |
| **Menores** | Si el atleta tiene menos de 18, solo se salta el menú de la IA (`BANDERAS_PROFESIONAL`). El motor **sigue calculando kcal y macros**; además hay `juniors.yaml` | Con nuestro consentimiento con tutor, sería dieta diaria a un menor | Excluir a los menores de todo lo diario. En carrera ya los tratamos aparte (sin cafeína) |
| **Suplementos** | 13 fichas con dosis: vitamina D 2.000–4.000 UI/día «en insuficiencia, sin médico», hierro 100 mg/día, creatina, beta-alanina, bicarbonato, nitrato… | Es pauta farmacológica o sanitaria y depende de una analítica | Fuera. La cafeína solo como nuestro R11 |
| **Licencias** | BEDCA bajada de la API interna; texto completo de papers con licencias NC/ND; OFF con ODbL | §6 de licencias | BEDCA: borrar. Papers: solo citas cortas con referencia. OFF: atribución, y no publicar la base derivada |
| **Marcas** | La IA elige «productos concretos» de marca para la carrera | §3.3: marcas solo las elegidas por la persona o confirmadas por la organización, sin calificativos | Nuestro TM ya lo hace bien. Lo suyo, descartado |
| **AB-15: autoría** | Las reglas las redactó Claude «por delegación» y están en borrador | Si entran, solo como «reglas de Pablo X, {su titulación real}», nunca «nutricionista» | ~~Licencia escrita~~ (3-dic: no hace falta; es trabajo del propio equipo, Pablo cotitular) |

- **Lo que necesita su colegiación** (o la de otro dietista-nutricionista que sea el responsable): todo lo diario, es decir kcal y macros por día, menús, déficit y peso, composición corporal, check-in de salud, RED-S, analíticas y suplementos.
  - **Sin ese profesional, no se construye.** Revisar las reglas una vez no basta: el acto propio es adaptarlas a cada persona.
- **Lo que valida el entrenador** (como hoy):
  - cada parámetro que se cambie tras el contraste de §5, fase 2;
  - cada producto que entre al catálogo (`verificado`);
  - cada informe en la revisión del motor único.

## 4. Calidad técnica

**Lo bueno:**
- TS `strict` con `noUncheckedIndexedAccess`; **ningún `any`** en `src/` ni en `apps/` (grep).
- zod en todas las entradas.
- Motor puro con traza `rule_ids`: es nuestra misma filosofía («la IA no calcula números»).
- Validador que recalcula los macros desde la base.
- RLS en todas las tablas; trigger que impide pasar de borrador a enviado; `down/` de cada migración.
- Prompts en fichero; Markdown sin `dangerouslySetInnerHTML`; `getUser()` en el servidor.
- No hay `postinstall`, `exec` ni red oculta. Lo único que sale fuera es Voyage, en el cargador. El `drop database` de `run_local.sh` es sobre una base local de prueba.
- **No se ha ejecutado ningún test**: las cifras de tests son las suyas.

**Lo que falla:**
1. **El consentimiento deja pasar por defecto.**
   - `has_health_data_consent()` es `select true` y `has_ai_health_consent()` devuelve lo mismo (migraciones 0001:80 y 0009:16).
   - Si se aplica tal cual, todo entrenador «tiene consentimiento». Solo `is_coach_of` cierra por defecto.
2. **El cron se abre sin secreto.**
   - Compara `authorization !== \`Bearer ${process.env.CRON_SECRET}\``: sin la variable, `Bearer undefined` entra.
   - Va con `service_role` sobre todos los atletas de todos los entrenadores.
3. **El gasto de IA nunca se guarda.**
   - `nutrition_agent_logs` solo admite escritura de `service_role`, pero las rutas escriben con la sesión del usuario.
   - El `insert` falla en silencio (`console.warn`, `repo/supabase.ts:315`): justo nuestro patrón de «errores tragados».
4. **`is_athlete_self` supone que `athlete_id = auth.uid()`.** En nuestra base `athletes.id` ≠ `athletes.user_id`. Sin adaptarlo, el atleta no ve nada.
5. **Sin FK ni cascada hacia `athletes`**, el borrado de la cuenta no arrastra los datos de salud. Tampoco están en `lib/rgpd`.
6. El atleta lee sus planes `enviado` aunque haya retirado el consentimiento: la política del propio atleta no lo mira.
7. El respaldo del servidor está activado por defecto: otro modelo procesa datos de salud sin estar declarado.

**¿Compila en Next 16.4.5? No, tal cual.**
- Nuestras dos apps tienen `cacheComponents: true`, y **22 rutas** exportan `dynamic = 'force-dynamic'`. Con Cache Components ese ajuste ya no existe (`node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/02-route-segment-config/index.md:25`). Su «type-check ✔ con Next 16» se hizo sin nuestra configuración.
- Además importa paquetes `@nexo/*` que no existen; supone un monorepo con workspaces (somos dos repos con espejo) y pide `transpilePackages` y una ruta de Tailwind.

**Dependencias:**
- `@anthropic-ai/sdk` ^1.14: igual que la nuestra.
- `@supabase/supabase-js` ^2.49 (nosotros, 2.106), `@supabase/ssr`, zod ^4.1 (4.6) y `server-only`: compatibles.
- vitest 3 (nosotros, 4); `tsx`; `pg` opcional.
- La extensión `vector` ya la tenemos.

**Otros:**
- Hay `.js` y `.d.ts` compilados junto a los `.ts` en `nutri-motor/src`.
- La interfaz (`nutri-ui`) no usa nuestro sistema de diseño (Amanecer, tablas densas) y añade textos explicativos.

## 5. Plan de integración (fases con ficheros disjuntos)

**Regla:** nada entra con su forma; lo que entra se reescribe sobre nuestras piezas. Ninguna de sus 12 migraciones se aplica.

| Fase | Qué | Ficheros (disjuntos) | Migración | Condición |
|---|---|---|---|---|
| 0 | Respuestas de Pablo (§6); sin licencia escrita (3-dic: trabajo del propio equipo, Pablo cotitular) | `docs/legal/preparar-carrera/` (licencia y CHECKLIST AB-15) | — | Ninguna |
| 1 | **Productos de fabricante → catálogo.** Sus 37 filas y 76 correcciones (con URL y fecha), pasadas a cifras **por unidad**, como candidatos de `productos_nutricion` con `fuente` = URL del fabricante y `verificado = false` hasta que el entrenador los confirme. Sin OFF en bloque y sin BEDCA | Un fichero de datos nuevo junto al importador `scripts/catalogo/productos-nutricion.ts`, más su test de lectura | Ninguna (el importador ya hace upsert) | Fase 0 |
| 2 | **Contraste de evidencia.** Una tabla «Pablo frente a R1/R7/R11/TM» con sus conflictos C1–C10 y los D4 y D8. Propone, no cambia: los parámetros los decide el entrenador | Un apéndice en `docs/investigacion/preparar-carrera-evidencia.md` | — | Ninguna |
| 3 | **Batería de contraste de carrera** (opcional): sus casos de oro de carrera, recalculados **sin peso**, como pruebas de regresión de `tomas.ts` | `lib/preparacion-carrera/casos-contraste.test.ts` y sus datos | — | Fase 2, y la respuesta de la pregunta 6 |
| 4 | **Lo diario** (kcal y macros por día, periodización de hidratos), **solo si** hay un dietista-nutricionista colegiado responsable, decisión del dueño, consentimiento `salud` nuevo y EIPD. Se reescribe su motor (puro, portable) como `lib/nutricion/` sobre `workout_assignments`, `athletes` y `consentimientos`; la aprobación como alcance del motor único; la IA por `lib/ai/claude.ts` y `ai_usage`. Al principio, sin menús | Dominio nuevo `lib/nutricion/` y `components/nutricion/`, tras mirar `docs/ESTRUCTURA.md` | Las nuestras, desde cero: FK con cascada a `athletes`, la función de consentimiento real, purga RGPD | Las cuatro condiciones |

**Lo que se descarta:**
- `supabase-server.ts` y la plantilla de `NexoDataSource`;
- `kb_*` y su búsqueda, `foods` (11 k filas), BEDCA y el texto completo de los papers;
- `computeRaceFuelPlan` y `race_fuel_plans`;
- el Agente Nutrición, el check-in, los avisos de RED-S, la lista de la compra y los suplementos;
- el cron y `nutri-ui`.

**Retirar lo viejo en el mismo paso** no aplica: nada suyo llega a entrar en el repo.

## 6. Preguntas para Pablo

1. **Formación.** ¿Cuál es tu titulación? ¿Estás colegiado como dietista-nutricionista (colegio y número)? Tus documentos dicen «no experto en nutrición».
2. **Responsable profesional.** ¿Hay un dietista-nutricionista colegiado dispuesto a ser responsable profesional de lo diario, no solo revisor?
3. **Las reglas.** De las 216, ¿cuáles revisaste tú? Según `DECISIONES_NUTRICION.md`, las decidió Claude por delegación.
4. ~~**Licencia.**~~ **No hace falta (3-dic):** tu paquete es trabajo del propio equipo (eres cotitular). Queda decidir con qué nombre y titulación real te citamos (nunca «nutricionista»).
5. **BEDCA.** ¿Pediste la autorización a la AESAN? Bajarla de su API interna para un producto comercial no está cubierto: ¿borras esa copia?
6. **Datos reales.** ¿Los casos de oro o el artifact del «plan original» contienen datos de atletas reales, aunque estén anonimizados?
7. **Papers.** ¿Tienes la licencia de cada uno de los 219? El manifiesto solo recoge el DOI y el PMCID.
8. **El objetivo.** ¿Qué querías resolver que «Preparar carrera» no resuelve: el día a día, o algo de la carrera que nos falta?
