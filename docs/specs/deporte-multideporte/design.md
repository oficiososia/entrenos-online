# Motor de generacion MULTIDEPORTE: del motor de natacion a ciclismo + carrera

> Revisado 2026-10-11: de bici y carrera solo existe hoy el CALENTAMIENTO
> (`lib/ai/bike/` con su trío `warmup-proposals` · `warmup-understanding` ·
> `warmup-modification`, y `lib/ai/run/warmup-proposals.ts`, que reexporta el de bici); la
> sesión, la variación y el bloque siguen siendo solo de natación. Las specs hermanas que se
> citan abajo (`01-proposal.md` … `04-tasks.md`, tablas `sports` /
> `sport_phase_distributions`) no se construyeron salvo el ámbito por deporte del RAG
> (`sport_code` + `filter_sport`, migración `20260625100000_knowledge_sport_scope.sql`), y
> están archivadas en [`../../_archivo/specs/deporte-multideporte/`](../../_archivo/specs/deporte-multideporte/).

> Diseno tecnico (spec). Meta: arrancar bici y carrera reusando ~80% del motor de
> natacion (lib/ai/swim-generator.ts), sin romper natacion.
>
> Alcance: el motor de GENERACION IA de entrenos (sesiones, variaciones, bloques).
> NO cubre el motor de periodizacion/volumen ni el scope RAG por deporte: eso es la
> otra cara del proyecto, ya disenada en 01-proposal.md / 02-spec.md / 03-design.md
> (tablas sports, sport_phase_distributions, filter_sport...). Este doc asume que
> sport_code ya existe en el RAG (o se anade en paralelo) y se centra en el gap del
> COPILOTO de biblioteca: hoy solo sabe generar natacion.

---

## 0. Estado actual (lo investigado)

El motor de natacion vive en un unico archivo monolitico lib/ai/swim-generator.ts
(1493 lineas) mas su capa de tools lib/ai/swim-tools.ts. Expone 4 operaciones, cada
una con su trio params -> prompt -> ensamblador:

| Operacion | Entrada | Salida |
|---|---|---|
| generateSwimSession | SwimGenParams | sesion completa (warmup->main->cooldown) |
| generateSwimVariation | SwimVariationParams | trabajo correctivo en torno a un main intocable |
| generateSwimBlock | SwimBlockParams | una pieza reutilizable (warmup/drill/main...) |
| generateSwimBlockVariation | SwimBlockVariationParams | variante de una pieza (mismo rol) |

Piezas internas acopladas a natacion por NOMBRE, no por diseno:

- Nucleo ya agnostico: el patron "el LLM emite SEGMENTOS de notacion + metadatos
  estructurados; parseamos cada segmento con parseWorkoutDescription y concatenamos los
  Step[]". Esto NO es especifico de natacion.
- Especifico de natacion: SWIM_SYSTEM y los SWIM_*_SYSTEM (4 prompts), injectSwimMeta
  (inyecta stroke/mode/equipment), normalizeNotation (arregla c/, r=, Nx(A+B)),
  defaultVolumeForLevel (m), defaultBlockVolume (m), cooldownRequirementForZone,
  equipmentNotAvailable (cross-check de material), fetchSwimExamples (disciplines.code =
  natacion), SWIM_SPORT_CODE = swimming, mainSignature (firma sobre stroke/mode).
- El router lib/ai/agent-router.ts SI menciona ya ciclismo/carrera, pero solo para
  EXCLUIRLOS del agente natacion (mentionsOtherSport). No hay agente bici ni carrera:
  caen al agente general biblioteca, que NO tiene generadores.

El modelo de datos lib/workouts/structure.ts YA es multideporte:
- Target.metric: power | hr | pace (ya existe).
- Target.modifier (texto libre de ciclismo: cuesta 5-7%, de pie, al 100%).
- Step soporta distance_m XOR duration_s, y ramp (rampas de progresion).
- stroke/mode/equipment son OPCIONALES: los entrenos de bici/carrera no los llevan.

El parser lib/workouts/parser.ts YA es multideporte (parseWorkoutDescription(text, disciplineCode)):
- disciplineCode: natacion | ciclismo | carrera.
- En ciclismo un numero desnudo = MINUTOS (no metros); en natacion/carrera = metros.
- parseZoneSuffix ya separa PZ6 (potencia -> metric:power) de Z4 (FC).
- extractModifiers ya parsea cuesta, de pie, en llano, al X%, progresivo PZx a PZy -> ramp.
- tryParsePyramid ya parsea series por tiempo unidas por +.

El stringify lib/workouts/stringify.ts YA es multideporte (acepta disciplineCode).

CONCLUSION CLAVE: el modelo de datos, el parser y el stringify ya estan listos para
bici/carrera. El gap REAL es el motor de IA: hay 4 funciones generateSwim* y cero
funciones generateBike*/generateRun*, mas la ausencia de agentes router y de tools.

---

## 1. COMUN vs ESPECIFICO por disciplina

### 1.1 Comun a las 3 disciplinas (se EXTRAE a lib/ai/engine/)

| Pieza | Hoy en | Por que es comun |
|---|---|---|
| Modelo WorkoutStructure/Step/Target | lib/workouts/structure.ts | ya neutro (distancia/duracion/zona/metric) |
| parseWorkoutDescription(text, discipline) | lib/workouts/parser.ts | ya parametrizado por disciplina |
| stringifyStructure(s, discipline) | lib/workouts/stringify.ts | ya parametrizado |
| Patron segmentos->parse->concat->estructura | assembleSwimStructure y hermanas | la mecanica no depende del deporte |
| summarizeWorkload (vol total dist/tiempo) | lib/workouts/progression.ts | ya neutro |
| dominantZone, zoneVolume, totalDistance | swim-generator | recorren el arbol, agnosticas |
| RAG: searchKnowledge, buildCitations, buildReferenceSection, RagReference | swim-generator + lib/knowledge/* | doctrina ya scopeada por sport_code |
| Anti-repeticion (avoid_signatures) + firma generica | swim-generator | mecanismo comun; el CONTENIDO de la firma cambia |
| fetchExamples(discipline, zone, obj) | fetchSwimExamples (hardcodea natacion) | basta parametrizar disciplines.code |
| Guardas de volumen de variacion | swim-generator | aritmetica pura sobre volumen |
| Persistencia al catalogo, export TrainingPeaks, modelo dual | server actions + library-write-tools | operan sobre WorkoutStructure, neutro |

### 1.2 Especifico de NATACION

- Ejes de variedad: stroke (crol/espalda...), mode (nado/patada/brazada/tecnica), equipment (palas/pull_buoy...).
- pool_length_m (25/50) en WorkoutStructure.
- send_off_s (c/ salida cada): concepto propio de la piscina.
- Distancias en METROS; notacion con c/, Nx(A+B).
- Guardas: equipmentNotAvailable, reglas de material coherente (max 2 equipos).
- Prompt: patada/brazada/material/estilos.

### 1.3 Especifico de CICLISMO

- Intensidad por POTENCIA: zonas PZ1..PZ7 -> Target.metric = power (o %FTP).
- CADENCIA (rpm): hoy NO existe campo; ver seccion 3.
- SIN estilos/material de natacion (no aplican).
- Series por TIEMPO (minutos): numero desnudo = minutos (el parser ya lo hace).
- Modificadores: cuesta 5-7%, de pie/sentado, en llano, rampas progresivo PZ5 a PZ6 -> ya en Target.modifier / ramp.
- Tipos de bloque propios: sweet-spot (Z3 a Z4 bajo), umbral, VO2max, sprint/neuro, Z2 base.
- Volumen en MINUTOS, no metros (sesiones de 30 a 240 min).

### 1.4 Especifico de CARRERA

- Intensidad por RITMO (pace / %umbral / %VMA): Target.metric = pace.
- CUESTAS (hill reps), RECTAS/STRIDES, FARTLEK.
- Series por TIEMPO O DISTANCIA: 8x400 (m) o 5x3min (tiempo): el parser soporta ambos.
- Sin estilos/material/cadencia-rpm.
- Tipos de bloque: continuo Z2, tempo/umbral, intervalos VO2, series cortas, cuestas, largo.
- Volumen mixto: distancia (km) o tiempo (min) segun preferencia del coach.

---

## 2. Contrato motor por disciplina

### 2.1 Estructura de carpetas objetivo

docs/ESTRUCTURA.md y docs/refactor/ NO existen hoy (verificado). La estructura canonica
lib/ai/{swim,bike,run}/ es aspiracional. Se propone materializarla asi:

    lib/ai/
      engine/                  # CAPA COMUN (nueva, extraida de swim-generator)
        types.ts               # DisciplineEngine, SegmentMeta, GenResult, Assembled*
        assemble.ts            # assembleStructure / assembleVariation / assembleBlock genericos
        examples.ts            # fetchExamples(supabase, discipline, zone, obj)
        rag.ts                 # buildReferenceSection, RagReference, CITE_REFERENCE_INSTRUCTION
        signatures.ts          # mainSignature/blockSignature genericos
        volume-guards.ts       # correctiveSessionTarget, isCorrectiveInflated, isBlockVolumeOffTarget
        run.ts                 # orquesta examples + rag + LLM + assemble
      swim/  index.ts (implementa DisciplineEngine; re-exporta generateSwim*), prompts.ts, meta.ts, config.ts
      bike/  index.ts, prompts.ts, meta.ts (cadencia), config.ts
      run/   index.ts, prompts.ts, meta.ts (strides/cuestas), config.ts

Migracion no destructiva: lib/ai/swim-generator.ts se conserva como FACHADA que re-exporta
desde lib/ai/swim/* (asi no se tocan swim-tools.ts, swim-generator.test.ts ni el harness de
eval). Los tests E2E (en tests/, intocables) siguen verdes porque la API publica no cambia.

### 2.2 La interfaz DisciplineEngine

Cada disciplina implementa un contrato comun. El nucleo engine/run.ts orquesta; la
disciplina aporta solo lo que la diferencia (boceto):

    interface DisciplineEngine {
      disciplineCode: DisciplineCode;     // natacion | ciclismo | carrera
      sportCode: string;                  // swimming | cycling | running
      defaultVolume(levelN): number;      // m para nat/run-dist, s para bici/run-tiempo
      defaultBlockVolume(role, levelN): number;
      volumeUnit: m | min;
      prompts: { session; variation; block; blockVariation };
      injectMeta(steps, seg): void;       // stroke/mode/equipment | cadence | hill
      segmentSchema: ZodType;             // campos extra por disciplina + roles permitidos
      signature(segments, role?): string;
      crossCheck?(structure, params): string | null;   // material (nat); null en bici/run
      cooldownRequirement(zone): string;
    }

SegmentMeta (comun, ejes opcionales por disciplina):

    role:  warmup|drill|preset|main|pull|kick|cooldown  (ver 2.4)
    text:  notacion numerica pura (la que el parser exige)
    note?: detalle libre
    stroke?/mode?/equipment?      (natacion)
    cadence_rpm?                  (ciclismo, ver 3)
    surface?: llano|cuesta|pista  (bici/carrera -> modifier)

assembleStructure/assembleVariation/assembleBlock se mueven a engine/assemble.ts
sustituyendo parseWorkoutDescription(..., natacion) por parseWorkoutDescription(...,
engine.disciplineCode) e injectSwimMeta por engine.injectMeta. Es practicamente
copiar-pegar el codigo actual parametrizando 2 llamadas. Esa es la fuente del 80% reutilizado.

### 2.3 Que queda en CADA disciplina (lo que diferencia)

- swim/: los 4 prompts actuales, injectSwimMeta, equipmentNotAvailable,
  SWIM_STROKES/MODES/EQUIPMENT, pool_length_m, firma sobre stroke/mode.
- bike/: prompts con doctrina de potencia (sweet-spot/VO2/sprint), injectBikeMeta
  (cadencia + modifier de superficie), firma sobre zone/structure, volumeUnit = min.
- run/: prompts con doctrina de ritmo (tempo/umbral/cuestas/strides), injectRunMeta
  (modifier cuesta/recta), firma sobre zone/structure, volumeUnit mixto.

### 2.4 Roles de segmento por disciplina

Los roles de natacion (warmup|drill|preset|main|pull|kick|cooldown) no encajan 1:1:

- Comun: warmup, main, cooldown (las 3 disciplinas).
- Natacion: drill, preset, pull, kick.
- Ciclismo: warmup, activation (parecido a preset: rampas/aperturas), main, cooldown (sin pull/kick/drill).
- Carrera: warmup, strides (rectas), drill (tecnica de carrera, opcional), main, cooldown.

Decision: SegmentRole pasa a ser un superconjunto en engine/types.ts; cada disciplina declara
su enum de roles permitidos en su segmentSchema. Asi el LLM de bici nunca puede emitir role:kick.

---

## 3. Modelo de datos

NO hace falta migracion de DB para arrancar bici/carrera. El JSON WorkoutStructure ya soporta:

- Potencia ciclismo: Target.metric = power + Target.zone = Z4 (o pct_low/pct_high como %FTP). El parser ya lo produce desde PZ6.
- Ritmo carrera: Target.metric = pace + Target.zone/pct_* (%umbral).
- Series por tiempo: Step.duration_s. Series por distancia: Step.distance_m. Ambas existen.
- Cuestas/de pie/llano: Target.modifier (texto libre, ya parseado).
- Rampas: Step.type = ramp con ramp_from/ramp_to. Ya existe.

### 3.1 Unico gap real: CADENCIA de ciclismo

No hay campo para rpm. Opciones:

1. (Recomendada para fase 1) Meter la cadencia en Target.modifier (95 rpm) o en Step.note. Cero
   migracion; el round-trip por stringify la preserva como nota. Suficiente para ver Z2 90 rpm.
2. (Fase 2, si se quiere estructurado) Anadir Step.cadence_rpm?: number a structure.ts (campo
   opcional: no rompe natacion; hay que anadirlo al objeto y al schema .strict()). database.types
   no cambia (es JSON). Migracion de datos: ninguna (campo opcional nuevo).

equipment de natacion: NO aplica a bici/carrera; al ser opcional, simplemente se omite.

### 3.2 Catalogo (la DB ya distingue disciplinas)

workout_blocks ya tiene discipline_id con UNIQUE (discipline_id, zone_id, objective_id, level_id)
y disciplines(code) con natacion|ciclismo|carrera (ver catalog-generators.ts). Las zonas Z1-Z8 y
los 5 objetivos son COMPARTIDOS entre las 3 disciplinas (catalog-scaffold.ts lo dice explicito).
structure_status ya es agnostico. Guardar al catalogo un entreno de bici/carrera funciona HOY sin
cambios de esquema.

---

## 4. Zonas y doctrina

### 4.1 Z1-Z8 valen para las 3?

SI, el ESQUEMA Z1-Z8 es compartido (decision ya tomada en catalog-scaffold.ts: same codes across
the 3 disciplines). Lo que cambia es el ANCLAJE FISICO de cada zona:

| Disciplina | Ancla primaria | Target.metric | Notacion |
|---|---|---|---|
| Natacion | ritmo/CSS + FC | pace/hr | Z4 (FC), send-off c/ |
| Ciclismo | POTENCIA (%FTP) | power | PZ4 -> metric=power |
| Carrera | RITMO (%umbral/VMA) | pace | Z4 (se interpreta como pace) |

El parser YA distingue PZ (power) de Z (hr/pace). Falta una decision de producto: en carrera, Z4
desnuda es FC o pace? (ver seccion 7). Propuesta: el motor de carrera fija metric=pace por defecto
via injectRunMeta (no depende del parser).

### 4.2 RAG/metodologia por deporte

Ya resuelto en el lado de planificacion (03-design.md): sport_code en knowledge_documents +
filter_sport en match_knowledge_chunks, y applicable_sports en training_methodologies. El motor de
generacion solo tiene que PASAR el sportCode correcto a searchKnowledge:

- swim -> swimming (ya lo hace: SWIM_SPORT_CODE).
- bike -> cycling, run -> running (identico patron).

catalog-generators.ts YA tiene sportCodeForDiscipline() con las 3 ramas: reusarlo desde
engine/run.ts en vez de duplicar la constante. Asi un generador de bici nunca trae doctrina de
natacion (anti-contaminacion doctrinal, ya probado).

---

## 5. Notacion

El parser YA sirve para bici/carrera; esta disenado para ello. Casos pedidos:

- 5x5min Z4 r=2min -> OK (carrera/bici, tiempo + zona + recup). reps + parseLeaf tiempo + r=.
- 3x10min @umbral -> el @umbral NO se parsea hoy. El parser entiende Z4, PZ4, al 90%, cuesta, pero
  NO @umbral/@tempo. Decision: el motor de bici/carrera, igual que el de natacion, instruye al LLM a
  emitir SOLO notacion que el parser admite (zonas Z/PZ, al X%); el matiz umbral/tempo va al
  objective_code o a note, no al text. No se toca el parser.
- 8x400 r=90seg (carrera, distancia) -> OK.
- 40min Z2 90rpm (bici) -> la cadencia va a meta.cadence_rpm/note, NO al text (igual que natacion saca
  stroke/equipment del text). El text seria 40minZ2.

Lo unico a adaptar es el normalizeNotation especifico de natacion (arregla c/, Nx(A+B)): bici/carrera
necesitan su propio normalizador ligero (colapsar comillas tipograficas, ya lo hace
parser.normalizeNotation, y poco mas, porque no usan c/). Se comparte el normalizador base del parser
y cada disciplina anade sus arreglos.

Riesgo de ambiguedad metros/minutos (ya resuelto por disciplina en el parser): en bici un numero
desnudo es minutos; en carrera es metros. El motor debe llamar SIEMPRE parseWorkoutDescription(text,
engine.disciplineCode) (no hardcodear natacion). Contemplado en 2.2.

---

## 6. Plan de implementacion por fases

### Orden recomendado: CICLISMO primero, carrera despues

Razones:
1. Menos ejes de variedad que natacion (sin stroke/mode/equipment): prompts mas simples.
2. La doctrina de potencia (sweet-spot/VO2/sprint) esta bien acotada y hay research (docs/research/zonas-aerobicas/ciclismo.md).
3. El parser de ciclismo (desnudo = minutos, PZ, cuesta, rampas) es el mas ejercitado por extractModifiers/tryParsePyramid.
4. Carrera comparte casi todo con bici (series por tiempo/distancia, ritmo): llega casi gratis tras bici reusando el esqueleto.

### Fase 0: refactor no destructivo (extraer la capa comun)
- Crear lib/ai/engine/* moviendo el codigo agnostico de swim-generator.ts.
- Reescribir swim-generator.ts como fachada (re-export desde ./swim).
- Criterio de exito: swim-generator.test.ts y el harness de eval pasan SIN cambios.
- Riesgo: bajo (es mover codigo). NO tocar swim-tools.ts ni tests/.

### Fase 1: motor de ciclismo
- lib/ai/bike/{index,prompts,meta,config}.ts implementando DisciplineEngine.
- BIKE_SYSTEM con doctrina de potencia + bloques sweet-spot/umbral/VO2/sprint/Z2.
- injectBikeMeta: cadencia -> note/modifier; superficie -> Target.modifier.
- lib/ai/bike-tools.ts (espejo de swim-tools.ts): generate_bike_session, vary_bike_session, generate_bike_block, vary_bike_block.
- agent-tools.ts: anadir CICLISMO_TOOLS. agent-router.ts: nuevo AgentId ciclismo, BIKE_RE, enrutar mentionsOtherSport+ciclismo.
- app/api/chat/route.ts: selectTools(ciclismo) + buildBikeAgentPrompt().

### Fase 2: motor de carrera
- Analogo a bike: lib/ai/run/*, run-tools.ts, CARRERA_TOOLS, AgentId carrera, RUN_RE, prompts con tempo/umbral/cuestas/strides.

### Fase 3: pulido
- (Opcional) Step.cadence_rpm estructurado si el coach lo quiere editable (toca structure.ts).
- Calibrar defaultVolume (minutos para bici) y avisos de volumen (>20%) en su unidad.
- Evals por disciplina (espejo de swim-generator.test.ts).

### Como NO romper natacion
- Natacion nunca cambia de firma publica (fachada).
- engine/* es nuevo; el codigo de natacion solo cambia de UBICACION, no de logica.
- El router anade ramas; las existentes (mentionsSwim, discipline=natacion) intactas.
- tests/ (E2E) intocable, segun la restriccion.

### Riesgos
| Riesgo | Mitigacion |
|---|---|
| El refactor fase 0 introduce regresion en natacion | Tests de natacion como red de seguridad ANTES de tocar nada |
| Cadencia en note ensucia el round-trip de stringify | note ya se preserva; validar con test de round-trip bici |
| El LLM de bici mete metros donde van minutos | El parser de ciclismo ya interpreta desnudo=minutos; prompt explicito |
| Roles de segmento no encajan (kick en bici) | segmentSchema por disciplina limita el enum de roles |
| @umbral u otra notacion que el parser no admite | Prompt restringe a Z/PZ/al X%; el matiz va a objetivo/note |

---

## 7. Decisiones abiertas (necesitan al coach)

1. Potencia ciclismo: %FTP o vatios absolutos? El modelo soporta ambos (zone+metric=power para %FTP/zonas;
   pct_low/pct_high para %; modifier para 250W). Propuesta: zonas PZ1..PZ7 (%FTP) como primaria, vatios
   absolutos solo en note. De acuerdo?
2. Carrera: Z4 desnuda = FC o pace? Propuesta: el motor de carrera fija metric=pace por defecto. O el coach
   quiere FC en carrera (LTHR Friel) como en natacion?
3. Zonas 7 u 8 en bici/carrera? El research de potencia usa el modelo Coggan de 7 zonas; el scaffold tiene
   Z1-Z8. Mapeamos PZ7=Z7 y dejamos Z8 sin usar en bici, o colapsamos?
4. Bloques de bici equivalentes a los de natacion. Natacion tiene warmup/drill/preset/main/pull/kick/cooldown.
   Para bici propongo warmup/activation/main/cooldown y para carrera warmup/strides/drill/main/cooldown. El
   coach quiere otros roles (p.ej. fuerza-resistencia en bici, cuestas como rol propio)?
5. Unidad de volumen objetivo. Bici en MINUTOS (sesiones 30 a 240 min). Carrera: minutos o km? El research de
   carrera mezcla ambos. Default por coach/atleta?
6. Cadencia estructurada ya o en note? Empezar en note (cero migracion) y promover a Step.cadence_rpm solo si
   el coach la quiere como filtro/edicion. OK arrancar en note?
7. stroke_focus/material en la tool de bici/carrera: se eliminan del inputSchema (no aplican). Confirmar que
   ningun consumidor de la card los espera.

---

## 8. Archivos criticos (mapa de implementacion)

| Archivo | Accion |
|---|---|
| lib/ai/swim-generator.ts | EXTRAER capa comun -> engine/; dejar como fachada |
| lib/ai/engine/* (nuevo) | Capa comun: assemble, examples, rag, volume-guards, run, types |
| lib/ai/bike/*, lib/ai/run/* (nuevo) | Implementaciones DisciplineEngine por deporte |
| lib/ai/bike-tools.ts, lib/ai/run-tools.ts (nuevo) | Espejo de swim-tools.ts |
| lib/ai/agent-router.ts | Nuevos AgentId ciclismo/carrera + regex de intencion |
| lib/ai/agent-tools.ts | CICLISMO_TOOLS, CARRERA_TOOLS |
| app/api/chat/route.ts | selectTools/prompts para los nuevos agentes |
| lib/workouts/structure.ts | (solo Fase 3) cadence_rpm? opcional si se decide estructurar |

NO requieren cambios (ya multideporte): lib/workouts/parser.ts, lib/workouts/stringify.ts,
lib/workouts/progression.ts, lib/library/catalog-scaffold.ts, lib/ai/catalog-generators.ts,
el esquema de workout_blocks/disciplines.



## Decisiones del coach (RESUELTAS — 2026-06-28)

Las decisiones de doctrina abiertas quedan fijadas así para la implementación:

- **Ciclismo / potencia: AMBOS.** La pieza de CATÁLOGO se define en **%FTP** (relativo, reutilizable entre atletas). La traducción a **vatios absolutos** se hace al **ASIGNAR** la pieza a un atleta concreto (usando su FTP). → el motor genera/guarda en %FTP; la capa de asignación calcula W.
- **Carrera / intensidad: RITMO (pace) como ancla principal** de las zonas (min/km sobre umbral), coherente con Daniels/Pfitzinger. FC opcional como respaldo más adelante, no en la v1.
- **Defaults aceptados** (propuestos por el spec): ciclismo PRIMERO, luego carrera; zonas Z1-Z8 y los 5 objetivos compartidos entre las 3 disciplinas; cadencia (bici) en `note`/`modifier` para empezar (cero migración); unidad de volumen bici=minutos, carrera=min·km; roles de bloque por disciplina (bici warmup/activation/main/cooldown, carrera warmup/strides/drill/main/cooldown).
