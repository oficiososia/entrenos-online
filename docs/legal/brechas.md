# Qué hacer si hay una brecha de seguridad

> Borrador, 23-oct-2026. Una **brecha** es cualquier incidente que destruya, pierda,
> altere o deje ver datos personales a quien no debe (RGPD art. 4.12): una clave
> filtrada, una tabla abierta por error, un portátil perdido con una copia, un correo
> al destinatario equivocado.

## Los relojes

| Quién | A quién | Plazo | Fuente |
|---|---|---|---|
| Titular (encargado) | Entrenador (responsable) | **< 48 h** desde que lo sabe | Contrato de encargo §4.8 |
| Titular, si afecta a sistemas o datos que vienen de Garmin | Garmin: `security@garmin.com` **y** llamada al +1 913 440 3500 | **< 24 h** | Acuerdo de Garmin §5.1(g)(h) (cuando haya alta) |
| Entrenador (responsable) | AEPD (sede electrónica, formulario de brechas) | **< 72 h**, salvo que sea improbable que suponga un riesgo | RGPD art. 33 |
| Entrenador | Los atletas afectados | Sin dilación, si el riesgo es **alto** (p. ej. datos de salud) | RGPD art. 34 |

## Los pasos

1. **Cortar**: revocar la clave filtrada (Supabase, Vercel, OpenAI, el token del
   servidor MCP (`MCP_API_TOKEN`), las claves VAPID de los avisos, intervals.icu…), cerrar
   el acceso abierto, desplegar el arreglo.
2. **Anotar** en `docs/legal/brechas-registro.md` (crearlo la primera vez): qué pasó,
   cuándo se supo, qué datos y de cuántos atletas, qué se hizo. **Todas** las brechas
   se registran, también las que no se notifican (art. 33.5).
3. **Valorar el riesgo**: ¿hay datos de salud, de menores o ubicación? ¿Se pueden
   haber leído o solo se perdieron? ¿Hay copia?
4. **Avisar** según la tabla de arriba.
5. **Revisar** qué lo permitió y corregirlo para que no se repita.

## Contactos

- Entrenador (responsable): Borja Langarica Gines · teléfono [PENDIENTE]
- Titulares (encargado): Miguel Benito Castellanos · teléfono [PENDIENTE]; Pablo
  Antonio Candela Córcoles · teléfono [PENDIENTE]
- Correo común: oficiososia@gmail.com
- AEPD: <https://sedeagpd.gob.es> (notificación de brechas)
