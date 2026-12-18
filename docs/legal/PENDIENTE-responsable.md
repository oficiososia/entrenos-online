# Lo que solo puede hacer el responsable (y los titulares)

> 1-nov-2026, tras la auditoría legal. Nada de esta lista lo puede hacer un agente: son
> firmas, aceptaciones en paneles de terceros, comprobaciones con cuenta y decisiones.
> La política de privacidad (`entrenos-atleta/app/privacidad`) está redactada para el
> día en que todo esto esté hecho: **hasta entonces, algunas frases no son ciertas** y
> no debería declararse en un alta (Garmin) ni darse por definitiva. Al cerrar cada
> punto, márcalo aquí con la fecha.
>
> Responsable: Borja Langarica Gines (entrenador). Encargado: Miguel Benito
> Castellanos y Pablo Antonio Candela Córcoles (OficiosOsIA). Contacto:
> oficiososia@gmail.com. Fuente: `entrenos-atleta/lib/legal/titular.ts`.

## 1. Firmas y contratos

- [ ] **Firmar el contrato de encargo** (art. 28) entre el responsable y los dos
  titulares: [`contrato-encargo.md`](contrato-encargo.md). Faltan DNI/NIF, domicilios,
  lugar y fecha. *Hace falta para que sea cierto*: política §1 («se rige por un contrato
  de encargo del tratamiento»).
- [ ] **Aceptar los DPA** de **Supabase**, **Vercel**, **OpenAI** y **Anthropic** y
  guardar copia fechada. En OpenAI, **valorar pedir retención cero** de datos (recibe
  datos de salud, ver §4). Supabase: lo acepta quien administra la organización de
  oficiosos. *Hace falta para*: política §6 (garantías de transferencia) y contrato
  §4.5.
- [ ] **Anthropic**: decidir con qué cuenta o plan se usa Claude (Claude Code y el
  servidor MCP `app/api/mcp`) y comprobar que su DPA cubre ese uso. Declarado como
  subencargado por decisión del responsable (1-nov-2026).

## 2. Comprobaciones con cuenta

- [ ] **Región real del proyecto de Supabase** (`nlxoxzvtykvjuzbwkubs`). `proveedores.md`
  decía Irlanda (`eu-west-1`); no se pudo comprobar (el MCP no tiene permiso en esa
  organización). Si está en la UE, se puede añadir a la política.
- [ ] **Marco de Privacidad UE-EE. UU.**: comprobar en
  <https://www.dataprivacyframework.gov> si Supabase, Vercel, OpenAI y Anthropic están
  adheridos; si no, que su DPA incluya cláusulas tipo. Apuntar cuál en `proveedores.md`.
  La política solo dice el mecanismo, no cuál tiene cada una.
- [ ] **`OPEN_METEO_API_KEY`** puesta en Vercel en las dos apps (sin ella se usa la API
  pública de Open-Meteo, de uso no comercial).
- [ ] Los países de los espejos de Overpass y la CDN de las teselas de OSM, si el
  asesor lo pide.

## 3. Documentos que tiene que hacer suyos

- [ ] **Evaluación de impacto** (art. 35): [`evaluacion-de-impacto.md`](evaluacion-de-impacto.md)
  revisada el 1-nov con **IA + salud**, **ubicación guardada** (sitios del tiempo) y
  **chat con audio**. La valoración de esos riesgos es una propuesta: revisarla,
  corregirla y **firmarla**.
- [ ] **Registros de actividades** (art. 30): [`registro-de-actividades.md`](registro-de-actividades.md).
  Completar NIF/domicilio, decidir el plazo de las conversaciones del copiloto (hoy sin
  plazo automático), si la prueba del consentimiento debe sobrevivir al borrado completo
  (hoy `rgpd_borrar_atleta` la borra con todo lo demás; guardarla un tiempo ayudaría a
  demostrar el consentimiento, arts. 5.2 y 7.1, pero es un dato más que se conserva), y
  fecharlos.
- [ ] **Actividad 9, las decisiones del entrenador sobre la IA** (18-dic-2026): la base
  propuesta es el interés legítimo (art. 6.1.f) con un fin compatible (art. 6.4). Falta
  el **juicio de ponderación por escrito** (interés, necesidad, expectativas del atleta,
  garantías: seudónimo, sin salud en el banco, 24 meses) y decidir si se menciona en la
  política de privacidad. Hasta entonces, la opción conservadora: la tabla no se crea
  (su migración está sin aplicar) y no se exporta ningún banco.
- [ ] **Contactos de brechas**: teléfonos en [`brechas.md`](brechas.md).
- [ ] **Delegado de protección de datos** (art. 37): decidir si hace falta. La
  propuesta es que no (no hay tratamiento a gran escala de categorías especiales), pero
  lo decide el responsable con el asesor.
- [ ] **Acuerdo de corresponsables** (art. 26) entre los dos titulares, si deciden
  juntos fines y medios de algo propio (las cuentas de entrenador). Ver `README.md`.
- [ ] **Revisión por un asesor** (RGPD, LOPDGDD y LSSI) de la política, los términos y
  todo `docs/legal/` antes de publicar o firmar.

## 4. Decisión aplazada por el responsable (1-nov-2026): datos de salud e IA

**Qué pasa hoy** (comprobado en el código el 1-nov-2026):

- El copiloto del entrenador lee el perfil completo del atleta con
  `get_athlete_profile` (`entrenos-online/lib/ai/tools.ts`, ~312-453): ficha deportiva
  con **lesiones y restricciones**, **seguimiento del ciclo menstrual** y **peso**
  (`menstrual_cycle_tracking`, `body_weight_kg`). Eso va a **OpenAI**.
- Al redactar una respuesta al atleta (`lib/ai/messages/draft.ts`) entran los últimos
  12 mensajes del chat, el **RPE**, la **sensación** y la **nota** de la sesión citada y
  el estado de carga; y por el resumen de actividades, el **pulso** medio.
- El consentimiento de salud del alta (`lib/altas/cuestionario.ts`, ~80-86,
  `textoDelConsentimiento`) dice «trate mis datos de salud … solo para planificar los
  entrenos» y **no nombra la IA ni a OpenAI**.
- Es **obligatorio** para darse de alta (`consentimiento: z.literal(true)`, ~393-394).
  Un consentimiento que condiciona el servicio no es libre (arts. 4.11 y 7.4).
- Los atletas creados a mano por el entrenador (`createAthlete`,
  `app/(app)/athletes/actions.ts`) **no tienen prueba de consentimiento**: la versión
  solo se guarda en `altas_pendientes`, en el alta por enlace.
- **No hay forma de retirarlo en la app** (art. 7.3: retirarlo debe ser tan fácil como
  darlo); hoy, solo por correo o diciéndoselo al entrenador.

**Las dos salidas** (elige una el responsable):

1. **Consentimiento aparte y opcional** que nombre la IA (y a OpenAI como proveedor),
   desmarcado por defecto, que no impida darse de alta, que se pueda **retirar desde
   la app** (Ajustes) y que se pida también a los atletas ya dados de alta y a los
   creados a mano. Si no lo da o lo retira, el copiloto no recibe sus datos de salud.
2. **Sacar los datos de salud de la IA**: que `get_athlete_profile` y los borradores no
   lleven lesiones, ciclo ni peso (o solo una marca genérica del tipo «tiene una
   restricción, mírala tú»). Entonces el consentimiento de salud actual basta para el
   resto, aunque seguiría siendo obligatorio y sin retirada en la app.

**Lo que NO se ha hecho**: no se ha cambiado el consentimiento ni el flujo de alta. La
política de privacidad (§5) **sí dice ya la verdad** sobre qué datos recibe hoy la IA,
porque una política no puede ocultar un tratamiento que existe.

## 5. Decisión abierta: los ficheros que la purga no puede quitar (1-nov-2026)

**Qué pasa hoy** (migración `20261101180000_rgpd_borrado_y_plazos.sql`,
`lib/rgpd/purga.ts`):

- Cuando el entrenador borra a un atleta, o el atleta borra su cuenta, sus ficheros
  (fotos y audios del chat en `chat-adjuntos`, su foto en `athlete-photos`) se quitan
  en el momento con **la sesión de quien borra**. Ninguna otra sesión ni la clave
  pública pueden verlos ni borrarlos.
- Cuando el **cron diario** borra a un atleta que lleva **12 meses de baja**, su ficha,
  su histórico y su chat desaparecen de la base, pero **sus ficheros se quedan en el
  almacén**. El cron no tiene sesión, y la app no usa clave de servicio en Vercel a
  propósito. Quedan en la cola `private.rgpd_ficheros_por_borrar`, inaccesibles por la
  API, y el cron los lista cada día como pendientes en su respuesta y en el registro de
  Vercel (`[rgpd.purga] N fichero(s) pendientes…`). Lo mismo pasa con los ficheros que
  un borrado con sesión no llegó a quitar por un fallo de red.

**Las dos salidas** (elige una el responsable):

1. **Una clave privilegiada solo para el cron** (una clave secreta de Supabase en una
   variable propia, usada únicamente en `app/api/cron/rgpd`). Los ficheros se quitarían
   solos cada día. A cambio, la app vuelve a tener en Vercel una clave que salta la RLS,
   aunque solo la use esa ruta.
2. **Borrado manual periódico**: cada cierto tiempo (por ejemplo, al mes), alguien con
   acceso al panel de Supabase quita del almacén los ficheros que lista el cron. No
   añade ninguna clave a Vercel, pero depende de que alguien lo haga, y hay que poner
   la periodicidad en el registro de actividades.

- [ ] Decidir una de las dos y apuntarla aquí con la fecha.
