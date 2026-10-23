# Solicitud de acceso a la API (TrainingPeaks / Garmin) — borrador

> ⚠️ **SUPERADO EN LO DE GARMIN (23-oct-2026).** Garmin **reabrió** su Connect
> Developer Program el 21-oct-2026 (nivel Starter para organizaciones: Activity,
> Training, Health y Courses, solo push, hasta 1.000 usuarios). Todo lo que aquí
> diga «cerrado desde marzo» ya no vale: el alta y el diseño están en
> [`garmin/`](garmin/README.md).

**Estado**: borrador listo para enviar. **No enviado.**
**Por qué ahora**: Garmin compró TrainingPeaks el 22-jul-2026. La política de
partners de TP era de Peaksware (incluido el §23 que prohíbe usar el servicio
para desarrollar un producto competidor, la razón por la que descartamos su
API en julio). Con la adquisición recién cerrada esa política se va a rehacer,
y el programa de desarrolladores de Garmin lleva cerrado a altas nuevas desde
~marzo 2026. Preguntar ahora cuesta un correo y el peor resultado es un no que
ya tenemos de facto.

## A quién

- **TrainingPeaks Partner API**: `api.trainingpeaks.com/request-access` (formulario)
  y el contacto de partners que aparezca en la respuesta automática.
- **Garmin Connect Developer Program**: `connect-support@developer.garmin.com`
  — es el contacto que su propia página del Training API da mientras el
  programa está cerrado.

Enviar los dos por separado, no en copia: son equipos distintos y el encaje que
buscamos en cada uno no es el mismo (en TP, el calendario del atleta; en
Garmin, el reloj).

## Cómo NO plantearlo

- **No ocultar lo que somos.** Si nos aprueban con una descripción ambigua y
  luego ven el producto, la retirada del acceso es peor que el rechazo — y
  además queda escrito. Nuestro propio análisis de julio ya lo decía: ser
  rechazados es un resultado real y aceptable.
- **No pedir "acceso a la API" a secas.** Pedir el caso de uso concreto:
  escribir entrenos planificados en el calendario de un atleta que ya usa su
  plataforma, con consentimiento de ese atleta.

## El encuadre

Lo que somos, dicho en sus términos y sin adornarlo: una herramienta de autoría
para entrenadores. El entrenador diseña el plan con nosotros (catálogo propio,
periodización, copiloto de IA) y necesita **entregarlo donde su atleta ya vive**.
No le pedimos al atleta que cambie de plataforma; al contrario, cada plan que
generamos es contenido nuevo que entra en su ecosistema y da motivos para
quedarse. Eso es lo que somos de verdad y es además lo que a ellos les conviene.

## La evidencia que cambia la conversación (hallazgo, ago-2026)

La página oficial de apps compatibles de TrainingPeaks
([trainingpeaks.com/upload](https://www.trainingpeaks.com/upload/)) tiene una
**categoría "Coaching"** con: **2PEAK, AI Endurance, ARC by Lumin Sports,
EnduroCo, Join Sports, MōTTIV, Spoked, TrainerDay y Wild.AI**. Casi todos son
generadores de planes con IA — es decir, **exactamente nuestra categoría**. Y de
Join, la propia ficha de TrainingPeaks dice que exporta *"planned and completed
workouts"*.

Conclusión: TrainingPeaks **ya concede escritura de planificados a generadores
de planes con IA**, y el §23 no se les está aplicando. No somos un caso raro que
haya que explicar desde cero; somos un caso que ellos ya tienen catalogado. La
solicitud deja de ser "a ver si suena la flauta" y pasa a ser "queremos entrar
donde ya están 2PEAK, MōTTIV y AI Endurance".

**Contraste que conviene tener presente**: TrainerRoad, uno de sus partners más
grandes, **NO** puede empujar planificados — su propio soporte lo dice sin
rodeos: *"Unfortunately planned activities cannot be pushed to TrainingPeaks"*,
solo suben lo completado. Así que el permiso no viene por ser partner: se
concede por caso de uso. El de coaching lo tiene; el de plataformas de entreno
indoor, no.

---

## Borrador (inglés) — TrainingPeaks

> **Subject:** Partner API access request — coaching authoring tool, push planned workouts
>
> Hello,
>
> I'm a triathlon coach and the developer of a coaching tool used to design
> training plans (periodization, a structured workout catalogue, and an
> AI assistant that helps the coach draft sessions).
>
> Our coaches' athletes are already on TrainingPeaks, and today the only way to
> get a plan across is to export `.zwo` files, import them one at a time into
> the Workout Library and place ~200 sessions on the calendar by hand. For a
> 38-week plan that is several hours of manual work, so in practice the plan
> either doesn't make it across or the athlete loses the structure.
>
> What we'd like to do is narrow and specific: **push planned workouts (with
> structure and description) to an athlete's TrainingPeaks calendar, with that
> athlete's explicit consent.** We don't need to read athlete data — write
> access to planned workouts is enough.
>
> To be straightforward about what we are: our tool is where the coach designs
> the plan. We're not asking to replace the athlete's TrainingPeaks account —
> the athlete keeps using TrainingPeaks to follow the plan, log sessions and
> sync their device, and every plan we generate is new content flowing into
> your platform. If that use case doesn't fit your partner criteria, I'd rather
> know now than build on the wrong assumption.
>
> I see this is a use case you already support: your compatible-apps page lists
> a Coaching category with 2PEAK, AI Endurance, MōTTIV, Join, Spoked and others
> — Join's entry mentions exporting planned and completed workouts. We'd like
> to sit in that same category, with the same scope.
>
> One thing that matters to us more than to most: **structured swim workouts**.
> Our coaches are triathlon coaches and swim is where they spend most of their
> design time — it's also the part that no self-service route (`.zwo`) can
> carry today, which is why we're asking rather than working around it.
>
> Happy to share the product, a sample of the workout structures we generate,
> and to run against the sandbox first.
>
> Thanks for your time,
> Miguel Benito — [web] — [email]

---

## Borrador (inglés) — Garmin Connect Developer Program

> **Subject:** Training API — access enquiry while the program is closed to new applications
>
> Hello,
>
> Your Training API page currently says "stay tuned for more updates on the
> program", and I understand new applications have been on hold since earlier
> this year. I'd like to register interest and ask two questions.
>
> We build a coaching tool for endurance coaches: the coach designs the plan
> (swim, bike and run) and we'd like to publish those structured workouts to
> the athlete's Garmin Connect calendar so they reach the watch — with the
> athlete's consent, write-only, no need to read their data.
>
> 1. Is there a way to register interest or join a waiting list for the
>    Training API, and is there any expected timeline for reopening?
> 2. Given that TrainingPeaks is now part of Garmin, is the TrainingPeaks
>    Partner API handled by the same team, or should that be a separate
>    request?
>
> Swim is the part we care most about: structured swim workouts are what our
> coaches spend most time on and what has the least support anywhere.
>
> Thanks,
> Miguel Benito — [web] — [email]

---

## Qué esperar

- Plazo declarado por TP para una respuesta inicial: 7-10 días (dato de su
  FAQ, era Peaksware — puede haber cambiado).
- Garmin: sin plazo. Hay testimonios en su foro de solicitudes rechazadas sin
  notificación y de correos sin respuesta. No contar con ello.
- **Un no también es información**: cierra la vía oficial y deja el puente
  (TrainerDay) y la vía manual como únicas, que es exactamente lo que hay que
  saber antes de invertir esfuerzo de ingeniería en cualquiera de las dos.
