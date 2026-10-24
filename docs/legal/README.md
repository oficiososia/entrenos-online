# Documentación legal de Entrenos

> 23/24-oct-2026. **Borradores**, no asesoramiento jurídico: antes de publicar o firmar
> nada, que lo revise un asesor (RGPD y LSSI). Situación de partida, dicha por el
> dueño: **no hay empresa ni dominio, y no hay ánimo de lucro**. La plataforma la operan
> **dos personas físicas co-titulares** con la marca OficiosOsIA, y el correo de todo es
> **`oficiososia@gmail.com`** (24-oct).
> El objetivo es poder pedir el alta del programa de desarrolladores de Garmin con
> todo en regla (`../specs/apis-integracion/garmin/alta-starter.md` §0).

## El reparto de papeles (la base de todo lo demás)

| Papel (RGPD) | Quién | Por qué |
|---|---|---|
| **Responsable** (art. 4.7) | **El entrenador** | Decide para qué se usan los datos de sus atletas: entrenarlos (decisión del dueño, 20-oct-2026) |
| **Encargados** (art. 4.8 y 28) | **Los dos co-titulares de la plataforma** (personas físicas, marca OficiosOsIA) | Opera la plataforma y trata los datos por cuenta del entrenador |
| **Subencargados** (art. 28.2 y 28.4) | Supabase, Vercel, OpenAI | Infraestructura y el asistente de IA |
| **Terceros independientes** | intervals.icu y Garmin (cuando haya alta) | El atleta conecta su cuenta con ellos; cada uno es responsable de lo suyo. (Strava salió del producto el 24-oct; TrainingPeaks no se conecta: el entrenador importa ficheros) |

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

## Lo que solo pueden hacer los titulares (nada de esto lo puede hacer un agente)

1. **Los nombres**: los dos titulares y el entrenador, más la ciudad, en
   `entrenos-atleta/lib/legal/titular.ts`; los dos NIF y el domicilio solo en el aviso
   legal de la web (`site/legal.html`, rama `claude/legal-cotitulares`).
2. **Firmar el contrato de encargo** con el entrenador (los dos titulares).
3. **Aceptar los DPA** de Supabase, Vercel y OpenAI en sus paneles (ver `proveedores.md`).
4. **Que lo revise un asesor** antes de publicar.

## Dos titulares sin empresa

El formulario Starter de Garmin es para «businesses, organizations and other
commercial entities». Dos personas físicas que operan juntas una plataforma sin ánimo
de lucro pueden ser titulares, encargados del tratamiento y licenciatarias: el acuerdo
de Garmin admite firmar «you» y el RGPD no exige forma societaria. Riesgo: que Garmin
rechace un alta que no es de empresa; se compensa siendo transparentes. Si algún día se
crea una sociedad o se cobra, hay que **ceder el acuerdo con permiso de Garmin**
(§16.9), cambiar los términos y la respuesta de modelo de negocio.

Entre los dos titulares conviene un acuerdo escrito sencillo de quién hace qué con los
datos (art. 26 si deciden juntos fines y medios de algo propio, como las cuentas de
entrenador). A confirmar por el asesor.

LSSI: sin actividad económica, la obligación de publicar NIF y domicilio (art. 10)
probablemente no aplica a la app; la política sí exige identidad y contacto (RGPD
art. 13.1.a), **no el DNI**. El aviso legal de la web sí los lleva. A confirmar por el
asesor.
