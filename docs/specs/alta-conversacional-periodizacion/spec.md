# Alta conversacional de periodización (voz + copiloto) — v1: Básicos

> Estado: **propuesta para revisión**. Autor: copiloto senior. Fecha: 2026-06-28.
> Decisiones ya tomadas con el entrenador:
> - Forma: **copiloto al frente + lienzo vivo** (conversación a la izquierda, borrador estructurado editable a la derecha).
> - Alcance v1: **solo el paso "Básicos"**. Mesociclos y foto quedan para v2.
> - Spec antes de código.

## 1. Objetivo

Crear una periodización **hablando** (o escribiendo) en lenguaje natural, con un copiloto que
**saluda y aconseja desde el inicio** usando las características del atleta. El entrenador
ve y corrige en todo momento la estructura; nada se crea a ciegas.

De paso, esto abre la puerta a capturar las **características individuales** que hoy no tienen
hueco ("llega justo de tiempo entre semana", "prioriza rodillo"), que son justamente lo más
incómodo de meter por formulario.

## 2. Alcance

### v1 (esta entrega)
Rellenar por voz/chat los campos de **Básicos** y dejar la periodización creada:
- Atleta (si no viene preseleccionado).
- Evento objetivo: nombre, fecha, deporte, distancia, prioridad.
- Rango del plan: inicio y fin.
- Horas semanales objetivo.
- Metodología (con sugerencia del copiloto).
- **Preferencias/restricciones** capturadas en lenguaje natural → a `notes` de la periodización
  y, si el entrenador acepta, a `constraints_notes` del atleta.

Al confirmar, se llama a `createPeriodization` + `upsertPeriodizationGoalEvent` (las mismas
server actions del formulario actual). El copiloto **no** inventa mesociclos en v1.

### Fuera de alcance v1 (v2+)
- Propuesta conversacional de **mesociclos** y de la **foto** (zonas/horas).
- Generación **por bloques** con reajuste (objetivo 3 del proyecto).
- Modelo **estructurado** de características por disciplina (objetivo 4). En v1 las preferencias
  se guardan como texto; se consumen tal cual por el agente (que ya lee `constraints_notes`).

## 3. UX del flujo

Superficie partida (sustituye/encapsula al diálogo actual de "Nueva periodización"):

```
┌───────────────────────────────┬──────────────────────────────┐
│  CONVERSACIÓN                  │  BORRADOR (lienzo vivo)       │
│                                │                              │
│  🟢 Copiloto: saludo + consejo │  Atleta:      [ Miguel B. ▾ ] │
│     inicial (lee perfil)       │  Objetivo:    [ ___________ ] │
│                                │  Fecha:       [ __/__/____  ] │
│  🎤 [ pulsa para hablar ]      │  Deporte:     [ ▾ ]          │
│  ✎  o escribe…                 │  Distancia:   [ ▾ ]          │
│                                │  Inicio–Fin:  [ __ ]–[ __ ]  │
│  (mensajes / aclaraciones)     │  Horas/sem:   [ __ ]         │
│                                │  Metodología: [ ▾ ] (sugerida)│
│                                │  Notas/prefs: [ ___________ ] │
│                                │  ───────────────────────────  │
│                                │  [ Crear periodización ]      │
└───────────────────────────────┴──────────────────────────────┘
```

Reglas de UX:
- El copiloto **abre la conversación** sin esperar input. Si hay atleta preseleccionado, ya tira
  de su perfil y arranca con un consejo + la primera pregunta.
- Cada turno de voz/chat puede **rellenar varios campos** del borrador a la vez (resaltados al
  cambiar).
- El borrador es **editable a mano** en cualquier momento; editar a mano tiene prioridad sobre lo
  que diga el copiloto después (no se pisa un campo que el entrenador acaba de tocar).
- "Crear periodización" se habilita solo cuando los campos **requeridos** están completos
  (mismos requisitos que hoy: atleta, nombre, inicio, fin, inicio≤fin).

## 4. Reutilización (no reinventar)

| Pieza | Origen | Uso en v1 |
|---|---|---|
| Captura de audio | `components/voice/use-voice-recorder.ts` | tal cual |
| Transcripción Whisper | `app/api/voice/transcribe/route.ts` | tal cual |
| Chat genérico (input+stream) | `components/chat/chat-thread.tsx` | panel izquierdo |
| Patrón voz→agente→tarjetas | `components/periodization/periodization-voice-drawer.tsx` | referencia de wiring |
| Perfil del atleta para el agente | tool `get_athlete_profile` (lib/ai/planning-agent-prompt.ts) | consejo inicial |
| Server actions de alta | `createPeriodization`, `upsertPeriodizationGoalEvent` | confirmación |

**Nuevo a construir:** (a) extractor de campos desde transcript, (b) estado "borrador" del lienzo,
(c) prompt del copiloto de alta (saludo + asesoramiento + preguntas), (d) la superficie partida.

## 5. Contrato de extracción de campos

Una llamada de **salida estructurada** (`generateObject`, modelo `gpt-5-mini`) toma el último
transcript + el estado actual del borrador + el catálogo de metodologías, y devuelve un **parche**
sobre el borrador. Nunca borra lo que ya hay salvo que el entrenador lo corrija explícitamente.

```ts
// patch sobre el borrador. Todos los campos OPCIONALES: solo se devuelve lo entendido.
interface DraftPatch {
  athlete_name?: string;            // se resuelve a athlete_id por matching difuso
  periodization_name?: string;      // p.ej. "Ironman Vitoria 2026"
  event_name?: string;
  event_date?: string;              // ISO yyyy-mm-dd
  sport?: "triathlon"|"run"|"bike"|"swim"|"duathlon"|"other";
  distance?: GoalDistance;          // sprint|olympic|70.3|ironman|5k|10k|half_marathon|marathon|ultra|custom
  priority?: "A"|"B"|"C";
  start_date?: string;              // ISO; si falta, el copiloto lo pregunta o propone
  end_date?: string;                // ISO; por defecto = event_date si no se dice otra cosa
  weekly_hours?: number;
  methodology_code?: MethodologyCode | null; // match contra catálogo; null = "sin metodología"
  preferences_text?: string;        // texto libre: "poco tiempo entre semana, priorizar rodillo"
  // meta para la UI:
  ambiguities?: string[];           // p.ej. ["no dijo el año del evento"]
}
```

Reglas de mapeo:
- **Fechas relativas** ("en octubre", "dentro de 16 semanas") se resuelven contra `hoy`
  (`2026-06-28` en este entorno) y se devuelven en ISO. Si el año es ambiguo → `ambiguities`.
- **deporte ⇒ distancias válidas**: se respeta `getDistanceOptions` (no proponer "maratón" para
  triatlón). Si la distancia no encaja con el deporte, va a `ambiguities` y el copiloto pregunta.
- **metodología**: matching por `code`/`name`/sinónimos del catálogo recibido. Si el entrenador no
  la menciona, NO se inventa: el copiloto la **sugiere** (ver §6) y la deja propuesta, no fijada.
- **preferences_text** acumula; no se sobrescribe, se concatena con lo previo.

## 6. Comportamiento del copiloto (asesoramiento)

El system prompt del copiloto de alta (nuevo, reutiliza `buildPlanningContextSection`):
1. **Saludo proactivo** leyendo el perfil: horas, días disponibles, `constraints_notes`,
   nivel/CTL. Ejemplo: *"Hola. Para Miguel veo 8 h/sem y 4 días disponibles. ¿Hacia qué prueba
   y fecha planificamos?"*
2. **Una pregunta por turno** sobre el siguiente campo requerido que falte (no interrogatorio).
3. **Sugerir metodología** con criterio (evento + distancia + nivel + horas), citando el porqué en
   una frase. Deja la sugerencia **aplicable con un clic**, no la impone.
4. **Recoger preferencias** y reflejarlas: *"Anoto: poco margen entre semana y prioridad a rodillo.
   Lo tendré en cuenta al construir las semanas."*
5. **No** propone mesociclos en v1; al completar Básicos invita a crear y pasar a la siguiente fase.

## 7. Ejemplos concretos (end-to-end)

### Ejemplo A
**Atleta preseleccionado:** Miguel (8 h/sem, 4 días, `constraints_notes`: "rodillo en casa").
**Copiloto (apertura):** "Hola. Para Miguel veo 8 h/sem y 4 días disponibles. ¿Hacia qué prueba y fecha vamos?"
**Entrenador (voz):** "El Ironman de Vitoria, que es el 12 de julio del año que viene. Llega justo de tiempo entre semana, así que prioriza rodillo."
**Transcript → DraftPatch:**
```json
{
  "periodization_name": "Ironman Vitoria 2027",
  "event_name": "Ironman Vitoria",
  "event_date": "2027-07-12",
  "sport": "triathlon",
  "distance": "ironman",
  "end_date": "2027-07-12",
  "preferences_text": "poco tiempo entre semana, priorizar rodillo (sesiones indoor de bici)"
}
```
**Lienzo:** se rellenan objetivo, fecha, deporte=triatlón, distancia=ironman, fin=2027-07-12; notas con las preferencias. Faltan: inicio, horas (8 del perfil, se propone), metodología.
**Copiloto:** "Apuntado: prioridad a rodillo y poco margen entre semana. ¿Desde cuándo arrancamos? Para un Ironman desde 8 h/sem te encaja una **polarizada**; si te parece, la dejo seleccionada."

### Ejemplo B (corrección a mano + ambigüedad)
**Entrenador (voz):** "Una media maratón en octubre, plan de 12 semanas."
**DraftPatch:**
```json
{
  "sport": "run",
  "distance": "half_marathon",
  "periodization_name": "Media maratón",
  "ambiguities": ["no dijo el año del evento (¿octubre 2026?)", "no dijo fecha exacta"]
}
```
**Copiloto:** "¿La media es de octubre de 2026? Dame el día y te cuadro el inicio para 12 semanas."
El entrenador **edita a mano** la fecha de fin en el lienzo → ese campo queda "tocado" y el
copiloto no lo vuelve a pisar; solo recalcula el inicio (12 semanas antes) si se lo pide.

## 8. Persistencia

- v1 no añade tablas nuevas. Al confirmar: `createPeriodization` (con `notes` = preferencias) +
  `upsertPeriodizationGoalEvent`.
- Si el entrenador acepta "guardar estas preferencias en el perfil del atleta", se hace
  `update athletes set constraints_notes = …` (append). Opcional, con confirmación.
- El borrador en curso vive en estado de cliente; si se cierra sin crear, se descarta (igual que
  hoy el formulario). (Persistir borradores = v2.)

## 9. Riesgos y decisiones abiertas

- **Matching de atleta por nombre**: en v1 hay un solo atleta; con varios, desambiguar por chat.
- **Coste/latencia**: cada turno = 1 transcripción + 1 extracción + (a veces) 1 respuesta del
  copiloto. Mitigación: extracción y respuesta pueden ir en la misma llamada si conviene.
- **¿La superficie partida sustituye al diálogo modal o convive como "modo conversación"?**
  Propuesta: **convive** — botón "Nueva periodización" abre el modo conversación por defecto, con
  un enlace "prefiero el formulario" para el flujo clásico. (Decisión a confirmar.)
- **Dónde viven las preferencias estructuradas** (rodillo, recortar calentamientos) es el objetivo
  4; en v1 son texto. No bloquea.

## 10. Tareas (alto nivel, para v1)

1. Prompt + esquema de extracción (`DraftPatch`) y server action `extractDraftPatch(transcript, draft, methodologies)`.
2. Prompt del copiloto de alta (saludo + asesoramiento + 1 pregunta/turno) reutilizando contexto de atleta.
3. Estado "borrador" + lógica de merge (no pisar campos tocados a mano) + validación de requeridos.
4. UI superficie partida (conversación reutilizando `chat-thread` + micro `useVoiceRecorder`; lienzo = campos del Básicos actual).
5. Cableado de confirmación a `createPeriodization`/`upsertPeriodizationGoalEvent`.
6. Verificación: tsc/eslint + prueba visual del flujo (Ejemplos A y B) + e2e mínimo.
