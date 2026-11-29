# Encargo del tratamiento que acepta el entrenador (art. 28 RGPD)

> Versión **`encargo-2026-11-29.1`** (29-nov-2026). Es el texto que el entrenador acepta en
> **Ajustes › Cuenta** con una casilla sin marcar. Sale de `VALIDACION-DATOS.md` §3.3, con los
> titulares y la marca puestos. Validado contra la ley sin abogado (RGPD arts. 28.1-28.4,
> 28.9 y 28.10; LOPDGDD arts. 33 y 73.k; Directrices CEPD 07/2020).
>
> **Dónde vive en el código:** `lib/consentimientos/encargo.ts` (`CLAUSULAS_ENCARGO`,
> `VERSION_ENCARGO`). Un test (`lib/consentimientos/encargo.test.ts`) vigila que cada cláusula
> de aquí es la del código. La base guarda cada aceptación con la versión, el texto literal y
> la fecha en `encargos_del_entrenador` (migración `20261129150000_d7_revisar.sql`, copia
> `docs/entregables/aplicar-en-supabase/39-d7-revisar-y-encargo.sql`), y **no deja lanzar un
> informe** sin la versión vigente aceptada (`informe_carrera_lanzar: sin_encargo`).
>
> **Cambiar una coma es una versión nueva:** se cambia aquí, en `VERSION_ENCARGO` y en
> `private.encargo_version_vigente()` (migración nueva), y al entrenador se le vuelve a pedir.
>
> Vale también para el contrato de papel pendiente (`../contrato-encargo.md`): este es el
> contrato electrónico del art. 28.9; el de papel, si se firma, lo completa con los datos de
> las partes.

---

## Encargo del tratamiento (`encargo-2026-11-29.1`)

Al marcar la casilla, tú (el Responsable) encargas a Miguel Benito Castellanos y Pablo Antonio Candela Córcoles (OficiosOsIA) (el Encargado) el tratamiento de los datos de tus atletas y de las personas que te pidan un informe de carrera, con estas condiciones (art. 28 del RGPD):

1. Objeto y duración. Dar el servicio de la plataforma (planificación, seguimiento, mensajes, Preparar la carrera, la página pública si la activas) mientras tengas cuenta.

2. Datos e interesados. Los descritos en la política de privacidad: tus atletas (también los de salud que consientan), los externos y quienes usen tu página pública.

3. Instrucciones. El Encargado trata los datos solo para darte el servicio, según este texto y lo que configures. Si una instrucción le parece ilegal, te avisa. No los usa para fines propios, no los vende ni los cede, y ni él ni sus proveedores entrenan modelos de IA con ellos.

4. Confidencialidad de todas las personas autorizadas.

5. Seguridad del art. 32: cifrado en tránsito, acceso por fila, mínimo privilegio, IA sin identidad ni salud en Preparar la carrera, y registros técnicos sin contenido.

6. Subencargados. Autorizas los de la lista publicada en la política de privacidad: Supabase, Vercel, Anthropic (Anthropic Ireland y Anthropic, PBC), OpenAI, Resend cuando se active, los servicios push y, sin datos personales, los de mapas y tiempo. Cada cambio se avisa con 15 días, y puedes oponerte y darte de baja. Cada uno queda obligado con las mismas garantías.

7. Transferencias fuera del EEE solo con garantía del capítulo V (cláusulas tipo o Marco de Privacidad), apuntada por proveedor.

8. Derechos. Te ayuda a atenderlos. La plataforma da descarga y borrado. Lo que le llegue a él, te lo pasa en 5 días.

9. Brechas. Te avisa en menos de 48 h con lo necesario para la AEPD (72 h). También te ayuda con la EIPD y la consulta previa (arts. 33-36).

10. Fin. Al cerrar tu cuenta eliges que te devuelva (exportación) o que borre los datos en 30 días. Solo se queda bloqueado lo que exija la ley (LOPDGDD art. 33.3 y 33.4).

11. Auditoría. Te da la información para demostrar que cumple y te deja revisarlo.

12. Tú, como Responsable: tienes base para lo que metes, informas a tus atletas y a los externos (la política de la plataforma vale como tuya) y no metes datos que no hagan falta.

☐ Acepto el encargo del tratamiento en estas condiciones.

---

## Lo que queda fuera de este texto (y quién lo hace)

- **Usar datos reales para fines propios** (mejorar el motor con informes reales, estadística,
  el modelo de federaciones) haría a los titulares **responsables** (art. 28.10; LOPDGDD 33.2):
  no se hace. Mejorar el motor, solo con datos sintéticos o informes anonimizados exportados
  por el entrenador, por escrito (VALIDACION-DATOS §3, «lo conservador»).
- **La lista publicada de subencargados** es la del §6 de la política de privacidad de Nexo
  (`entrenos-atleta/app/privacidad`), que lleva otro agente.
- **Pegar la migración 39** y **aceptar el encargo** en Ajustes los hace el dueño (hasta
  pegarla nada lo exige; pegada, «Nuevo informe» avisa y la base no deja lanzar sin él).
