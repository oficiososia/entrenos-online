# Los consentimientos, con su texto exacto

> Borrador, 23-oct-2026. Un consentimiento solo vale si se puede demostrar **qué texto**
> vio la persona y **cuándo** dijo que sí (RGPD art. 7.1). Por eso cada texto lleva
> versión, y cambiar una coma es una versión nueva. El sitio donde se guardan todos
> los nuevos es la tabla `consentimientos` (diseño en
> `../specs/apis-integracion/garmin/diseno.md` §3, sin migrar).

| Tipo | Versión | Dónde se pide | Estado |
|---|---|---|---|
| Datos de salud | `salud-2026-10-20.3` en producción → **`salud-2026-10-24.1`** en la rama `claude/garmin-privacidad` (cambia el correo) | Alta del atleta | ✅ En producción la anterior (`lib/altas/cuestionario.ts`, espejo de las dos apps; se guarda en `altas_pendientes`) |
| Términos de uso y política | `terminos-AAAA-MM-DD` | Alta del atleta | ❌ Falta: casilla nueva en el alta (lo exige el acuerdo de Garmin §5.3) |
| Enviar entrenos a Garmin | `garmin-envio-AAAA-MM-DD` | Al conectar Garmin | ⏳ Cuando exista la conexión |
| Datos de Garmin en la IA | `garmin-ia-AAAA-MM-DD` | Al conectar Garmin | ⏳ Cuando exista la conexión |

## Datos de salud (en producción)

> **Problema conocido, decisión aplazada por el responsable (1-nov-2026)**: este texto
> no nombra la inteligencia artificial, aunque esos datos llegan hoy a OpenAI; la
> casilla es **obligatoria** para darse de alta; los atletas creados a mano no tienen
> prueba de consentimiento; y no se puede retirar desde la app. Detalle y salidas en
> [`PENDIENTE-responsable.md`](PENDIENTE-responsable.md). No se ha cambiado.

Sin tutor:
> Acepto que mi entrenador (contacto: oficiososia@gmail.com) trate mis datos de salud (lesiones,
> peso, ciclo menstrual y notas de salud) solo para planificar los entrenos. Se puede
> retirar en cualquier momento pidiéndoselo al entrenador.

Con tutor (menos de 14 años):
> Como su madre, padre o tutor, acepto que mi entrenador (contacto: oficiososia@gmail.com) trate
> sus datos de salud (…).

El texto sale de `textoDelConsentimiento()`; el contacto, de `lib/legal/titular.ts`.
Si cambia el correo, **cambia el texto → subir la versión**.

## Términos de uso (nuevo)

> He leído y acepto los [términos de uso] y la [política de privacidad] de Entrenos.

Con tutor:
> Como su madre, padre o tutor, he leído y acepto en su nombre los [términos de uso] y
> la [política de privacidad] de Entrenos.

## Enviar entrenos a Garmin (nuevo)

Pantalla «Tus entrenos, a tu reloj»:
> Para que tus entrenos lleguen a tu reloj, Entrenos enviará a tu cuenta de Garmin
> Connect el nombre, la fecha, el deporte y los pasos con sus objetivos de cada
> sesión que te asigne tu entrenador. Garmin los tratará según su [política de
> privacidad de Garmin Connect](https://www.garmin.com/privacy/connect). Puedes
> dejar de enviarlos cuando quieras desde Ajustes.
>
> ☐ Acepto enviar mis entrenos a Garmin Connect.

## Datos de Garmin en la IA (nuevo; desmarcado por defecto)

Pantalla «¿Puede el asistente usar tus datos de Garmin?»:
> Tu entrenador usa un asistente de inteligencia artificial (de OpenAI) que le ayuda a
> preparar y revisar tus sesiones. Si lo permites, el asistente podrá leer un resumen
> de tus actividades de Garmin (duración, distancia, carga y pulso, potencia o ritmo
> medios). No se usan para entrenar ningún modelo. Si no lo permites, la conexión con
> Garmin funciona igual. Puedes cambiarlo cuando quieras desde Ajustes. Más detalle en
> la [política de privacidad](/privacidad).
>
> ☐ Permito que el asistente de IA use mis datos de Garmin.
