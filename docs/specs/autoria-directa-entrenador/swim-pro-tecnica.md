# Swim Pro — BLOQUES DE TÉCNICA por carencia

> Estado: **CONSTRUIDO** (2026-08-05). Encargo del coach del mismo día. Hermano de
> [`swim-pro-por-partes.md`](./swim-pro-por-partes.md), del que reutiliza el ámbito de parte.

## 1. El encargo

> "que Swim Pro nos ayude a hacer planes de natación **de más calidad, con más técnicas y
> demás**"

Y la forma en que lo va a pedir, con sus palabras:

> *"a este atleta se le cae el codo en el agarre, hazme un bloque de técnica"* ·
> *"necesita respiración bilateral"* · *"patada floja"* · *"se le va la cadera"*

La queja concreta detrás del encargo: **`4x50 técnica` no es un bloque de técnica**, es una
casilla rellenada. Lo que tiene que salir es esto:

```
4x50 con snorkel, 6-1-6 alternando — foco en codo alto y rolido
```

Ejercicio **nombrado**, foco, material cuando aporta, y el porqué en una línea.

## 2. El hallazgo que define el diseño

Antes de escribir una línea se auditó el RAG (241 chunks, 16 documentos). Resultado:

| Lo que hay | Lo que NO hay |
|---|---|
| **`Material Técnico en Natación — Efectos Fisiológicos y Taxonomía`** — 15 chunks, con números duros: palas ↑101% de superficie de tracción, snorkel neutro en VO₂/VCO₂, banda → EVF obligatoria, aletas cortas vs largas, taxonomía Alfa/Beta/Gamma | **Ni un solo drill nombrado.** Cero coincidencias de "catch-up", "6-1-6", "sculling", "puño cerrado", "codo alto" en los 241 chunks |

Eso invalida el enfoque obvio. Pedirle al modelo *"cita drills del conocimiento"* cuando el
conocimiento no tiene drills produce **exactamente lo que el coach prohibió**: nombres
plausibles, sin respaldo, indistinguibles de los reales.

### El reparto que sale de ahí

| Quién decide | Qué | Dónde |
|---|---|---|
| **El repertorio en código** | qué ejercicios EXISTEN | `lib/ai/swim/technique-drills.ts` — 26 ejercicios, cerrado, versionado, **legible y editable por el coach** |
| **El RAG (citado de verdad)** | por qué ESE material y a qué zona | `Material Técnico en Natación`, vía `buildCitations` como el resto de la familia |
| **El modelo** | cómo se monta en una pieza nadable | notación + reparto de metros, y **verificado en código** contra el repertorio |

Es la misma decisión que el proyecto ya tomó con los mains (`main-patterns.ts`: *"un main se
construye, no se improvisa"*). Un bloque de técnica, tampoco.

**Y hace falsable el "no inventes":** `matchDrillsInText` recorre la salida y, si un segmento
técnico nombra algo que no está en el repertorio, es una violación → reintento con el error
literal → si insiste, `achieved:false` y se dice en voz alta.

## 3. El repertorio

Siete carencias, 26 ejercicios, cada uno con `name` + `aka[]` (sinónimos para el verificador),
`focus`, `cues[]`, `equipment[]`, `mode`, `repHintM`, `zoneMax` y `why`.

| Carencia | Cómo la dice el coach | Ejercicios |
|---|---|---|
| `agarre_codo_caido` | "se le cae el codo", "no agarra" | sculling frontal · puño cerrado · perrito · remada vertical · nado con paracaídas |
| `respiracion` | "necesita bilateral", "respira siempre del mismo lado" | escalera 3-5-7 · bilateral cada 3 · 6-1-6 · técnica con snorkel |
| `patada` | "patada floja", "tobillos rígidos" | patada de lado · con tabla · vertical · con aletas cortas · de espalda en streamline |
| `rolido_cadera` | "se le va la cadera", "nada plano" | nado a un brazo · rolido con snorkel · pausa lateral |
| `posicion_cuerpo` | "las piernas se le hunden" | banda de tobillos · deslizamientos desde pared · brazada con pull-buoy |
| `deslizamiento` | "da muchísimas brazadas por largo" | catch-up · conteo de brazadas · brazada con palas |
| `entrada_mano` | "cruza la línea media", "serpentea" | arrastre de dedos · cremallera · entrada con pausa delante |

El clasificador (`classifySwimCarencia`) es **puro y sin LLM**: si la lectura de la carencia la
hiciera el modelo, el repertorio dejaría de ser una garantía. Lee varias a la vez ("se le cae el
codo **y** respira siempre del mismo lado" → bloque con ejercicios de las dos).

**Si no reconoce la carencia, no bloquea:** hace un bloque transversal (posición → agarre →
rolido, el orden en que un entrenador ataca una brazada que no ha visto) y **lo dice**, listando
las carencias que sí sabe atacar.

> **Este fichero es del coach.** Si falta un ejercicio suyo, se añade ahí y el generador lo puede
> usar el mismo día. Si sobra alguno, se quita y el verificador deja de admitirlo. Ese es el
> punto de tenerlo cerrado y no en un prompt.

## 4. Contrato

```
generate_swim_technique_block(
  carencia,                     // EN PALABRAS DEL COACH, literal
  meters_m? | duration_min?,    // si no hay ninguno → se PREGUNTA
  level_n?, pool_length_m?, equipment_available?, drill_count?,
  session_workout_id? | session_main_zone?   // dónde encaja
) → { drills[] con foco y cues, segments, structure, text,
      invariants[], achieved, unmet[], warnings[], citations[] }
```

### Regla de los metros (la del coach, ya vigente en los calentamientos)

Si dice los metros, esos metros. Si dice **minutos**, se convierten a ritmo de técnica y **se
avisa de que se han calculado**. Si no dice ninguna de las dos cosas, **se PREGUNTA** — y se
corta **antes** de llamar al modelo, en la tool y otra vez en el motor: no se paga una generación
para devolver una pregunta.

### Invariantes (verificados en código, con reintento sobre la violación concreta)

| | Qué | Si falla |
|---|---|---|
| **T1** | metros = los pedidos ± tolerancia de piscina | reintento con el reparto concreto |
| **T2** | todo en Z1-Z2 — *"un drill en Z4 no es un drill"* | reintento nombrando las zonas ofensoras |
| **T3** | **cada segmento técnico nombra un ejercicio del repertorio** | reintento con el nombre inventado citado literalmente |
| **T4** | ningún "técnica variada" / "drills variados" | reintento con la nota vaga citada |

Más las guardas heredadas del generador (`assembleSwimStructure`, `equipmentNotAvailable`,
`runExpertChecks` con P0 = violación). Si tras los reintentos algo sigue roto: `achieved:false`,
`unmet[]` y un warning que empieza por `BLOQUE DE TÉCNICA NO CONSEGUIDO`.

Gasto registrado con `recordAiUsage({ task: "swim_session", tool: "generate_swim_technique_block" })`.

## 5. Sonda en vivo (LLM + RAG reales, 2026-08-05)

`scripts/eval/_probe-swim-technique.ts` (archivo 2026-10-11-scripts-versionados)
(`npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_probe-swim-technique.ts` (archivo 2026-10-11-scripts-versionados))

### 5.1 · Sin metros → pregunta, y **no llama al modelo** (0 s, 0 intentos)

```
carencia: "a este atleta se le cae el codo en el agarre"
{
  "status": "faltan_metros",
  "carencia_code": "agarre_codo_caido",
  "carencia_label": "Agarre / codo caído",
  "question": "¿De cuántos metros quieres el bloque de técnica para trabajar
               agarre / codo caído? (o dime los minutos y lo calculo)",
  "drills": 0, "segments": 0, "attempts": 0
}
(0s — debe ser ~0s: no llama al modelo)
```

### 5.2 · Con 600 m → el bloque de verdad (21 s, 1 intento)

```
--- NOTACIÓN ---
8x25Z1 r=20" + 8x25Z1 r=20" + 4x50Z2 r=25"

--- LO QUE VE EL COACH (segmento a segmento) ---
  8x25Z1 r=20"
      ↳ remada vertical — foco: antebrazo vertical con el cuerpo en posición vertical,
        donde el error se ve
  8x25Z1 r=20" [snorkel]
      ↳ perrito — foco: codo alto dentro del agua, brazada corta y consciente
  4x50Z2 r=25" [palas]
      ↳ brazada con palas — foco: alargar la brazada notando toda la superficie de apoyo

--- POR QUÉ ---
Remada vertical y perrito fijan el codo alto y el antebrazo vertical con feedback
inmediato; las palas transfieren ese EVF al nado completo a baja cadencia sin fatigar.
Además, las palas aumentan ~101% el área de tracción y reducen el costo metabólico
manteniendo Z2, según [Material Técnico en Natación — Efectos Fisiológicos y Taxonomía ·
Palas y Paletas de Natación: Sobrecarga de la Eficiencia Propulsiva].

--- INVARIANTES ---
  [OK] metros: 600 m frente a los 600 m pedidos (tolerancia ±30 m).
  [OK] intensidad_suave: Todo el bloque va en Z1-Z2, como corresponde a la técnica.
  [OK] drills_del_repertorio: Los 3 segmento(s) técnico(s) usan ejercicios del
       repertorio: remada vertical, perrito, brazada con palas.
  [OK] foco_nombrado: Cada segmento técnico dice su ejercicio y su foco.

--- FUENTES CITADAS ---
  · Material Técnico en Natación — Palas y Paletas de Natación: Sobrecarga de la
    Eficiencia Propulsiva (sim 0.64)
  · Análisis Exhaustivo de Recursos... — Librerías Públicas y Progresiones en Natación (0.54)
  · Material Técnico en Natación — Aletas Cortas y Aletas Largas (0.54)
  · Material Técnico en Natación — 4. Matriz Resumen por Material (0.52)
```

Los tres ejercicios salen del repertorio, cada uno con su foco, y la cita del rationale es
**verbatim del documento ingestado** — el 101% y el efecto metabólico están en el chunk.

### 5.3 · Otra carencia → otro repertorio (24 s)

```
carencia: Patada · achieved: true
notación: 6x25Z1 r=20" + 4x25Z1 r=20" + 3x50Z1 r=25"
  6x25Z1 r=20" ↳ patada de espalda en streamline — línea larga con la patada
                 sosteniendo la cadera arriba
  4x25Z1 r=20" ↳ patada de lado — patada útil en la posición en la que de verdad se nada
  3x50Z1 r=25" ↳ patada con aletas cortas — recorrer el rango de tobillo con propulsión
                 suficiente para sentirlo
```

### 5.4 · `edit_swim_part` — *"regenera la técnica: se le cae el codo"* (23 s)

Sobre una sesión pegada de verdad (`400 crol suave / 4x50 técnica / 8x100 Z4 / 200 espalda`):

```
ANTES : [drill] 4x50 r=15" (200 m)   ↳ —
DESPUÉS: [drill] 4x25Z1 r=20" + 2x25Z2 r=20" + 2x25Z2 r=20" (200 m)
        ↳ perrito — codo alto dentro del agua · remada vertical — antebrazo vertical
          donde el error se ve · técnica con snorkel — brazada limpia con la cabeza
          fuera de la ecuación

--- PARTES INTACTAS (I1) ---
  [warmup] 400Z1 (400 m) · [main] 8x100 Z4 c/1'40 (800 m) · [cooldown] 200Z1 (200 m)

--- INVARIANTES ---
  [OK] I1_verbatim: Las 3 parte(s) que no tocabas salen idénticas.
  [OK] I2_metros_parte: La parte pasa de 200 m a 200 m.
  [OK](relajado) I3_volumen_sesion: La sesión suma 1600 m, por debajo del rango de N6.
  [OK] I4_coherencia_zonas: Ninguna otra parte se ha quedado descolgada.

avisos:
  AVISO DE VOLUMEN: con este cambio la sesión suma 1600 m, por debajo del rango típico
  de N6 (2144-3216 m). Lo dejo como lo has pedido y NO reescalo nada: tocar otras partes
  rompería el "deja lo demás". Si quieres que cuadre, dime qué parte ajusto.
```

La técnica pasa de `4x50` sin foco a tres ejercicios nombrados **con los mismos 200 m**, y el
resto de la sesión sale byte a byte. El aviso de volumen es la decisión 7.3 funcionando.

### 5.5 · *"cámbiame solo la serie principal"* (0 s, determinista)

```
ANTES : 8x100 Z4 c/1'40 (800 m, Z4)
DESPUÉS: 5x(100Z4 r=15"+50Z4)R=20" (750 m, Z4)
intactas: [warmup] 400Z1 · [drill] 4x50 r=15" · [cooldown] 200Z1
  [OK] I1_verbatim: Las 3 parte(s) que no tocabas salen idénticas.
avisos:
  AVISO DE METROS: la serie sale de 750 m en vez de los 800 m que tenía — la forma del
  patrón no cuadra al metro exacto. No la reescalo por mi cuenta: dime si prefieres otra
  forma o que ajuste las repeticiones.
```

### 5.6 · Lo que la sonda cazó y se arregló

1. **`achieved:false` injusto en el main.** El builder determinista cuantiza los metros por la
   forma del patrón; marcarlo como I2 incumplido hacía fallar *toda* petición de cambiar el main,
   y reintentar no servía (el builder devuelve lo mismo). → Ver §7.4 de
   [`swim-pro-por-partes.md`](./swim-pro-por-partes.md).
2. **Colisión de alias.** `"streamline"` era alias de *deslizamientos desde pared* y además
   subcadena de *patada de espalda en streamline*, así que la card reportaba dos ejercicios donde
   solo había uno. Un alias tiene que **identificar**, no sugerir.

## 6. Ficheros

| Fichero | Qué |
|---|---|
| `lib/ai/swim/technique-drills.ts` | repertorio + clasificador de carencia + verificador anti-invención (puro) |
| `lib/ai/swim/technique-block.ts` | motor: metros → repertorio → RAG → LLM → 4 invariantes → reintento |
| `lib/ai/swim/edit-part.ts` | edición por partes; `drill`+`regenerate` delega aquí |
| `lib/ai/swim/part-invariants.ts` | I1-I4, puros |
| `lib/ai/swim-tools.ts` | `generate_swim_technique_block`, `edit_swim_part` |
| `lib/ai/agent-tools.ts` | ambas en `NATACION_TOOLS` |
| `scripts/eval/_probe-swim-technique.ts` (archivo 2026-10-11-scripts-versionados) | la sonda de arriba |

**Tests: 128 nuevos** en 4 ficheros — `technique-drills.test.ts` 49, `part-invariants.test.ts` 34,
`technique-block.test.ts` 24, `edit-part.test.ts` 21. Suite completa: **5088 verdes** (257
ficheros). `tsc` limpio y `eslint` sin avisos en los ficheros de este lote.

## 7. Lo que queda

- **UI**: la card de técnica todavía no existe; el resultado llega al chat como objeto. Lo mínimo
  es pintar los `drills[]` con su foco y sus cues (que es donde está el valor) y las `citations[]`.
- **Ingerir el repertorio al RAG.** Hoy el repertorio vive solo en código. Convertirlo en
  documento y hacerlo buscable haría que el copiloto pudiera *hablar* de los ejercicios en el
  chat, no solo prescribirlos. Requiere decidir antes quién es la fuente de verdad — y debería
  seguir siendo el código, con el documento generado desde él.
- **Progresión del bloque.** Un bloque de técnica para una carencia no es el mismo en la semana 1
  que en la 6. Hoy no hay eje de progresión: conecta con `familia_propagacion_niveles`.
