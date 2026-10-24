# Garmin Connect directo

> 23-oct-2026. Garmin reabrió su Connect Developer Program el 21-oct-2026. Esta
> carpeta es el sitio de todo lo de la integración directa; los documentos de agosto
> de `../` que la daban por cerrada quedan superados en ese punto.

| Fichero | Qué es |
|---|---|
| [`alta-starter.md`](alta-starter.md) | El formulario Starter campo a campo con borradores, el checklist del acuerdo FRM-0952 y los subprocesadores reales. Lo envía y firma **oficiosos** |
| [`diseno.md`](diseno.md) | Diseño técnico: OAuth2 PKCE, push robusto, una sola fuente de actividades, Training API con el compositor de `lib/publish/`, baja, marca y fases |
| Política de privacidad | Borrador en `entrenos-atleta`, rama `claude/garmin-privacidad`, `app/privacidad/page.tsx`. Es **el único texto**: `/privacy` de la app del entrenador redirige ahí |
| Página `/entrenos` | `https://oficios-os-ia.vercel.app/entrenos` (pendiente de fusionar el PR oficiososia/OficiosOsIA#1; hoy da 404); fuente en `oficiososia/OficiosOsIA`, `site/entrenos.html`. El aviso legal con los dos co-titulares espera en la rama `claude/legal-cotitulares` |

**¿Cuándo se envía?** Cuando la lista de verificación de `alta-starter.md` §0 esté
entera en verde (decisión del dueño, 23-oct-2026).

## La web pública de oficiosos (comprobado el 23-oct-2026)

- La cuenta `oficiososia` de GitHub tiene 7 repos. Su web de empresa es
  **`https://oficios-os-ia.vercel.app`** (repo público `oficiososia/OficiosOsIA`,
  estático): landing de «automatización con IA para comercios, talleres y oficios»
  con página legal en `/legal` (plantilla con **[Razón social]** y **[NIF]** aún entre
  corchetes). **No menciona Entrenos.**
- El dominio que esa web daba por suyo, **`oficiososia.com`, no existe** (NXDOMAIN), y
  `hola@oficiososia.com` rebotaba. **Decidido el 24-oct:** sin dominio propio; la web se
  queda en `oficios-os-ia.vercel.app` y el correo de todo es `oficiososia@gmail.com`.
- Las apps: `https://entrenos-online.vercel.app` (entrenador) y
  `https://entrenos-atleta.vercel.app` (atleta, con `/privacidad` pública).
- El MCP de Vercel de esta máquina ve el equipo `miguels-projects-d30bc54f` **vacío**
  (0 proyectos, 0 dominios): los proyectos viven en otra cuenta de Vercel. Lo de
  arriba sale de `gh` (despliegues de cada repo) y de abrir las URLs.

**Decidido (24-oct):** web del producto = `https://oficios-os-ia.vercel.app/entrenos`
(la «Website URL» de las altas); **la política de privacidad, en la app del atleta**
(`entrenos-atleta.vercel.app/privacidad`, pública y sin sesión), porque es el producto
y es donde el atleta da los consentimientos.

## ¿«Garmin sacó un conector MCP»? — No (verificado el 23-oct-2026)

- **No hay MCP oficial de Garmin.** Lo oficial publicado el 20-oct es un **cliente
  Python con CLI** para la **API Personal**: <https://github.com/garmin/connect-personal-api-python>
  (Apache-2.0, `gc-personal`, solo lectura de los datos propios con una clave que el
  usuario crea en Connect). DC Rainmaker lo describe como «un nivel MCP… sin llegar a
  crear un MCP» y contrapone a COROS, que sí sacó uno. El registro de MCP no tiene
  ninguno de Garmin.
- Lo que circula son **MCP comunitarios**, de dos familias:
  - **Sobre la API Personal oficial** (clave revocable, sin contraseña, solo lectura),
    publicados el 22-23 de octubre: p. ej. `Mason-Levyy/garmin-personal-mcp`.
  - **Con login no oficial** (correo + contraseña + MFA contra endpoints privados):
    `Taxuspt/garmin_mcp` (el más popular, ~1.400 estrellas, que incluso escribe
    entrenos) sobre `python-garminconnect`. Frágil (`garth` ya está deprecado porque
    Garmin cambió el login) y contrario a la vía sancionada.
- **¿Nos sirve?**
  - **Como herramienta de desarrollo, sí, con matiz**: un MCP sobre la API Personal
    (o el propio `gc-personal`) para que Miguel mire SUS datos reales y el .FIT de su
    reloj al diseñar el modelo. Antes, leer los términos que se aceptan al crear la
    clave (no se pudieron leer sin sesión).
  - **Para el copiloto del producto, no**: es de un usuario, de solo lectura y para
    datos propios. El producto multiusuario va por el nivel Starter. Y nunca uno que
    pida la contraseña de Garmin: el acuerdo §15.8 prohíbe pedir credenciales.
