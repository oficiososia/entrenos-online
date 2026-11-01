# Documentación legal de Entrenos

> 23/24-oct-2026; al día el 1-nov-2026 (auditoría legal). **Borradores**, no asesoramiento jurídico: antes de publicar o firmar
> nada, que lo revise un asesor (RGPD y LSSI). Situación de partida, dicha por el
> dueño: **no hay empresa ni dominio, y no hay ánimo de lucro**. La plataforma la operan
> **dos personas físicas co-titulares** con la marca OficiosOsIA, y el correo de todo es
> **`oficiososia@gmail.com`** (24-oct).
> El objetivo es poder pedir el alta del programa de desarrolladores de Garmin con
> todo en regla (`../specs/apis-integracion/garmin/alta-starter.md` §0).

## El reparto de papeles (la base de todo lo demás)

| Papel (RGPD) | Quién | Por qué |
|---|---|---|
| **Responsable** (art. 4.7) | **El entrenador** (Borja Langarica Gines) | Decide para qué se usan los datos de sus atletas: entrenarlos (decisión del dueño, 20-oct-2026) |
| **Encargados** (art. 4.8 y 28) | **Los dos co-titulares de la plataforma** (Miguel Benito Castellanos y Pablo Antonio Candela Córcoles, marca OficiosOsIA) | Opera la plataforma y trata los datos por cuenta del entrenador |
| **Subencargados** (art. 28.2 y 28.4) | Supabase, Vercel, OpenAI, Anthropic, servicios push; sin identidad: Open-Meteo, OpenStreetMap, Overpass, BRouter, IGN | Infraestructura, IA, avisos, mapas y tiempo (`proveedores.md`) |
| **Terceros independientes** | intervals.icu y Garmin (cuando haya alta) | El atleta conecta su cuenta con ellos; cada uno es responsable de lo suyo. (Strava salió del producto el 24-oct; TrainingPeaks no se conecta: el entrenador importa ficheros) |

Quién es quién, con nombre, vive en UN sitio del código:
`entrenos-atleta/lib/legal/titular.ts`. La política, los términos y el consentimiento
de salud del alta lo leen de ahí.

## Los documentos

| Documento | Para qué | Público | Estado |
|---|---|---|---|
| Política de privacidad | RGPD art. 13; Garmin §15.4 y §15.10 (declaración de IA) | Sí: `entrenos-atleta…/privacidad` (`/privacy` del entrenador redirige) | Revisada el 1-nov-2026; redactada para cuando esté hecho `PENDIENTE-responsable.md` |
| Términos de uso | Garmin §5.3 (acuerdo con cada usuario + canal de abusos) | Sí: `entrenos-atleta…/terminos` (`/terms` del entrenador redirige) | Borrador, misma rama |
| [`contrato-encargo.md`](contrato-encargo.md) | RGPD art. 28: entrenador ↔ titular | No; se firma | Borrador |
| [`registro-de-actividades.md`](registro-de-actividades.md) | RGPD art. 30 (obligatorio: hay datos de salud) | No; se guarda y se enseña si lo pide la AEPD | Borrador |
| [`evaluacion-de-impacto.md`](evaluacion-de-impacto.md) | RGPD art. 35 (salud + IA + posibles menores) | No | Borrador |
| [`proveedores.md`](proveedores.md) | Subencargados, sus contratos (DPA) y transferencias fuera de la UE | No | Borrador; faltan las aceptaciones de los DPA |
| [`brechas.md`](brechas.md) | RGPD art. 33-34 (72 h a la AEPD) y Garmin §5.1(g)(h) (24 h) | No | Borrador |
| [`consentimientos.md`](consentimientos.md) | Los textos exactos que se piden, con su versión | Se muestran en la app | Borrador; el de salud ya está en producción (con un problema conocido: no nombra la IA) |
| [`PENDIENTE-responsable.md`](PENDIENTE-responsable.md) | **Lo que solo puede hacer el responsable** para que la política sea cierta, y la decisión aplazada de salud + IA | No | Abierto |

## Lo que solo pueden hacer el responsable y los titulares

La lista completa, con casillas, está en [`PENDIENTE-responsable.md`](PENDIENTE-responsable.md):
firmar el contrato de encargo, aceptar los DPA (Supabase, Vercel, OpenAI, Anthropic),
comprobar la región de Supabase y las certificaciones del Marco de Privacidad, firmar la
evaluación de impacto, completar los registros, los contactos de brechas, decidir DPO y
corresponsabilidad, la revisión del asesor y **la decisión aplazada sobre los datos de
salud en la IA**. Los nombres ya están en `entrenos-atleta/lib/legal/titular.ts`; los
NIF y domicilios, solo en el aviso legal de la web y en el contrato (sin rellenar).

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
