# Documentación legal de Entrenos

> 23-oct-2026. **Borradores**, no asesoramiento jurídico: antes de publicar o firmar
> nada, que lo revise un asesor (RGPD y LSSI). Situación de partida, dicha por el
> dueño: **no hay empresa, ni dominio, ni correo de dominio, y no hay ánimo de lucro**.
> El objetivo es poder pedir el alta del programa de desarrolladores de Garmin con
> todo en regla (`../specs/apis-integracion/garmin/alta-starter.md` §0).

## El reparto de papeles (la base de todo lo demás)

| Papel (RGPD) | Quién | Por qué |
|---|---|---|
| **Responsable** (art. 4.7) | **El entrenador** | Decide para qué se usan los datos de sus atletas: entrenarlos (decisión del dueño, 20-oct-2026) |
| **Encargado** (art. 4.8 y 28) | **El titular de la plataforma** (persona física o entidad detrás de OficiosOsIA) | Opera la plataforma y trata los datos por cuenta del entrenador |
| **Subencargados** (art. 28.2 y 28.4) | Supabase, Vercel, OpenAI | Infraestructura y el asistente de IA |
| **Terceros independientes** | Garmin, Strava, intervals.icu | El atleta conecta su cuenta con ellos; cada uno es responsable de lo suyo |

Quién es quién, con nombre, vive en UN sitio del código:
`entrenos-atleta/lib/legal/titular.ts`. La política, los términos y el consentimiento
de salud del alta lo leen de ahí.

## Los documentos

| Documento | Para qué | Público | Estado |
|---|---|---|---|
| Política de privacidad | RGPD art. 13; Garmin §15.4 y §15.10 (declaración de IA) | Sí: `entrenos-atleta…/privacidad` (`/privacy` del entrenador redirige) | Borrador en la rama `claude/garmin-privacidad` |
| Términos de uso | Garmin §5.3 (acuerdo con cada usuario + canal de abusos) | Sí: `entrenos-atleta…/terminos` (`/terms` del entrenador redirige) | Borrador, misma rama |
| [`contrato-encargo.md`](contrato-encargo.md) | RGPD art. 28: entrenador ↔ titular | No; se firma | Borrador |
| [`registro-de-actividades.md`](registro-de-actividades.md) | RGPD art. 30 (obligatorio: hay datos de salud) | No; se guarda y se enseña si lo pide la AEPD | Borrador |
| [`evaluacion-de-impacto.md`](evaluacion-de-impacto.md) | RGPD art. 35 (salud + IA + posibles menores) | No | Borrador |
| [`proveedores.md`](proveedores.md) | Subencargados, sus contratos (DPA) y transferencias fuera de la UE | No | Borrador; faltan las aceptaciones de los DPA |
| [`brechas.md`](brechas.md) | RGPD art. 33-34 (72 h a la AEPD) y Garmin §5.1(g)(h) (24 h) | No | Borrador |
| [`consentimientos.md`](consentimientos.md) | Los textos exactos que se piden, con su versión | Se muestran en la app | Borrador; el de salud ya está en producción |

## Lo que solo puede hacer el dueño (nada de esto lo puede hacer un agente)

1. **Elegir quién es el titular** (ver la pregunta de abajo) y poner su nombre en
   `lib/legal/titular.ts`, junto al **nombre del entrenador** y la **ciudad**.
2. **Dominio y correo** (`oficiososia.com` + `hola@`): lo pide la lista del alta de
   Garmin; cuesta unos euros al año. Después, cambiar `CONTACTO_DATOS`.
3. **Firmar el contrato de encargo** con el entrenador.
4. **Aceptar los DPA** de Supabase, Vercel y OpenAI en sus paneles (ver `proveedores.md`).
5. **Que lo revise un asesor** antes de publicar.

## La pregunta que bloquea: ¿quién es el titular?

El formulario Starter de Garmin es para «businesses, organizations and other
commercial entities» y lo tiene que enviar quien opera la app. Sin empresa:

- **Una persona física** (quien de verdad opera la plataforma) puede ser titular,
  encargado del tratamiento y licenciataria: el acuerdo de Garmin admite firmar «you»
  o una entidad, y el RGPD no exige forma societaria. Es lo que dejan preparado estos
  documentos. Riesgo: que Garmin rechace un alta que no es de empresa; se compensa
  siendo transparente (proyecto sin ánimo de lucro, un entrenador y sus atletas).
- Si más adelante se crea una empresa o se cobra, hay que **ceder el acuerdo con
  permiso de Garmin** (§16.9), cambiar los términos y la respuesta de modelo de negocio.

LSSI: sin actividad económica, la obligación de publicar NIF y domicilio de un aviso
legal (art. 10) probablemente no aplica a la app; la política sí exige identidad y
contacto del responsable (RGPD art. 13.1.a), **no el DNI**. A confirmar por el asesor.
