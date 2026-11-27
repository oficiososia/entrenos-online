# Lo que solo puede hacer el dueño (10-nov-2026)

> Sale de la auditoría [`AUDITORIA-CUMPLIMIENTO-2026-11-10.md`](AUDITORIA-CUMPLIMIENTO-2026-11-10.md)
> y del trabajo de derechos y textos del mismo día. Son firmas, paneles de terceros,
> datos personales de los titulares y decisiones: **ningún agente puede hacerlas**.
> La lista larga y anterior sigue en [`PENDIENTE-responsable.md`](PENDIENTE-responsable.md);
> esto es lo urgente, con el sitio exacto donde se hace. Al cerrar cada punto, márcalo
> con la fecha.
>
> Mientras los puntos 1, 2 y 6 no estén hechos, la política y los términos **no deben
> darse por definitivos** (llevan marcadores visibles `[POR COMPLETAR: …]` y cláusulas
> ⚖️ para el abogado).

## 1. Firmas (R-02)

- [ ] **Contrato de encargo** (art. 28 RGPD) entre el entrenador (responsable) y los dos
  titulares (encargados): [`contrato-encargo.md`](contrato-encargo.md). Faltan DNI/NIF,
  domicilios, lugar y fecha, y añadir la cláusula de propiedad intelectual del anexo A.7
  de la auditoría. Se firma en papel o con firma electrónica; guardar el PDF.
- [ ] **DPA de Supabase** — lo acepta el dueño de la organización en el panel:
  <https://supabase.com/dashboard/org/_/documents> (texto: <https://supabase.com/legal/dpa>).
- [ ] **DPA de Vercel** — se incorpora a sus términos; descargar y guardar la copia
  fechada: <https://vercel.com/legal/dpa>.
- [ ] **DPA de OpenAI** — <https://openai.com/policies/data-processing-addendum> (se
  firma con el formulario enlazado ahí, con la cuenta de la organización). Valorar pedir
  **retención cero** (recibe datos de salud si el atleta da el consentimiento de IA):
  <https://platform.openai.com/settings/organization/data-controls>.
- [ ] **DPA de Anthropic** — va dentro de sus términos comerciales:
  <https://www.anthropic.com/legal/commercial-terms>. Confirmar con qué cuenta o plan se
  usa Claude (Claude Code y el MCP) y que ese plan los incluye.
- [ ] **Garantía de cada transferencia a EE. UU.**: buscar a Supabase, Vercel, OpenAI y
  Anthropic en <https://www.dataprivacyframework.gov/list>; si alguno no está, que su DPA
  traiga cláusulas contractuales tipo. Apuntarlo en [`proveedores.md`](proveedores.md).

## 2. Paneles (S-02, S-06, T-02)

- [ ] **Protección de contraseñas filtradas** (HaveIBeenPwned) en Supabase Auth:
  <https://supabase.com/dashboard/project/nlxoxzvtykvjuzbwkubs/auth/protection>
  (guía: <https://supabase.com/docs/guides/auth/password-security>). De paso, bajar la
  caducidad del OTP por correo a ≤ 1 h en
  <https://supabase.com/dashboard/project/nlxoxzvtykvjuzbwkubs/auth/providers> (Email).
- [ ] **Región del proyecto** (se da por buena `eu-west-1`, Irlanda): verla en
  <https://supabase.com/dashboard/project/nlxoxzvtykvjuzbwkubs/settings/general> y
  apuntarla en `proveedores.md`.
- [ ] **`OPEN_METEO_API_KEY`** en las dos apps (sin ella, la API pública es de uso no
  comercial): Vercel › proyecto › Settings › Environment Variables, en
  <https://vercel.com/dashboard> (proyectos `entrenos-online` y `entrenos-atleta`).

## 3. Base de datos (aplicar a mano, en este orden)

En el editor SQL: <https://supabase.com/dashboard/project/nlxoxzvtykvjuzbwkubs/sql/new>.
Detalle de cada una en [`../entregables/aplicar-en-supabase/LEEME.md`](../entregables/aplicar-en-supabase/LEEME.md).

- [ ] `13-consentimientos.sql` — consentimientos en un sitio, IA aparte, prueba bloqueada 3 años al borrar.
- [ ] `14-derechos.sql` — al borrar un atleta, fuera del copiloto los mensajes con sus
  datos y su nombre; y la descarga completa lee las tablas que solo veía el entrenador.
- [ ] Después, desplegar las dos apps.

## 4. Decisiones (R-06, R-13)

- [ ] **Plazo general de las conversaciones del copiloto** (propuesta: 90 días). Hoy se
  borran solo las que citan a un atleta cuando se borra su ficha. La política lleva el
  marcador `[POR COMPLETAR: plazo del copiloto]` (§9). Cuando se decida, un agente lo
  añade a la purga (`lib/rgpd/plazos.ts` + `rgpd_purga`).
- [ ] **«Mandar una mejora»**: si los titulares usan las sugerencias para su propio
  producto, decidir si es instrucción del responsable (contrato) o tratamiento propio
  con interés legítimo; y su plazo (propuesta: 12 meses).
- [ ] **Ficheros que el cron no puede borrar** (decisión §5 de `PENDIENTE-responsable.md`).

## 5. Marca (M-01)

- [ ] **Búsqueda de «Nexo»** en clases 9, 41, 42 y 44 **antes** de publicar en tiendas o
  imprimir nada: TMview <https://www.tmdn.org/tmview/>, OEPM
  <https://consultas2.oepm.es/LocalizadorWeb/> y EUIPO <https://euipo.europa.eu/eSearch/>.
  Existe una marca muy conocida «Nexo» (nexo.com) en software y finanzas.

## 6. Datos del titular y abogado (L-01, §6 de la auditoría)

- [ ] **Datos del titular** para el aviso legal (LSSI art. 10): NIF de cada titular y
  domicilio. Se rellenan en `entrenos-atleta/lib/legal/titular.ts` (salen como
  `[POR COMPLETAR: …]` en `/aviso-legal`, `/privacidad` y `/terminos` hasta entonces) y
  en la web `OficiosOsIA/site/legal.html`. Nadie debe inventarlos.
- [ ] **Revisión del abogado** de: `entrenos-atleta/app/privacidad/page.tsx`,
  `app/terminos/page.tsx` y `app/aviso-legal/page.tsx` (cada fichero lleva arriba la
  lista de cláusulas ⚖️ y comentarios junto a cada una), los textos de consentimiento
  (`lib/consentimientos/textos.ts`), `contrato-encargo.md`,
  `registro-de-actividades.md` y `evaluacion-de-impacto.md`. Las 8 preguntas concretas
  están en la sección 6 de la auditoría.

## 7. Preparar la carrera — página pública (27-nov-2026)

Sale de [`preparar-carrera/CHECKLIST.md`](preparar-carrera/CHECKLIST.md) (§0, puntos DU y AB).
Mientras no estén hechos los marcados «bloquea», la página pública **no se enciende**.

- [ ] **DU-01** Decidir si la página pública pide el **peso** (recomendado: no; carga previa en g/kg con tabla por tramos). Bloquea.
- [ ] **DU-02** Decidir si pide el **historial digestivo** (recomendado: no; preguntar «hidratos que ya tomas en entrenos» en tramos). Bloquea.
- [ ] **DU-03** Elegir **proveedor de correo** del servicio y **dominio** propio para firmar los correos (SPF, DKIM, DMARC); preguntar antes de pagar. Bloquea.
- [ ] **DU-04** Elegir la **herramienta del correo comercial** (mejor la misma que DU-03) y aceptar su DPA. Bloquea el primer envío comercial.
- [ ] **DU-05** **OpenAI**: firmar el DPA, apagar compartir datos con OpenAI, pedir o descartar retención cero, valorar residencia en Europa y poner un **límite de gasto** mensual. Bloquea.
- [ ] **DU-06** **DPA de Supabase y Vercel** (los del §1) también cubren esta página: sin ellos no se abre. Bloquea.
- [ ] **DU-07** **Contrato de encargo**: añadir las actividades 11-13 (`preparar-carrera/REGISTRO.md`) y los subencargados nuevos, y firmarlo. Bloquea.
- [ ] **DU-08** **NIF y domicilio del entrenador** para el aviso legal, si el abogado dice que la página es actividad económica (AB-02).
- [ ] **DU-09** Elegir la **protección contra bots** (sin reCAPTCHA) y aceptar sus condiciones o DPA. Bloquea.
- [ ] **DU-10** Nexo: decidir si el informe usa el **peso** del atleta (exige versión nueva del consentimiento de salud, `preparar-carrera/TEXTOS.md` §7).
- [ ] **DU-11** **Firmar la EIPD** de `preparar-carrera/EIPD.md` (eligiendo versión A o B) y pasar las actividades 11-13 a `registro-de-actividades.md`. Bloquea.
- [ ] **DU-12** El entrenador **aprueba** plantillas, descargo y una muestra de 10 informes, y se decide **quién contesta** las peticiones de derechos (un mes). Bloquea.
- [ ] **DU-13** No usar «Nexo» en la página pública hasta la búsqueda de marca del §5.
- [ ] **Abogado**: llevarle `preparar-carrera/` con sus 12 preguntas (AB-01 a AB-12 de `CHECKLIST.md` §0); bloquean AB-01 (papeles), AB-02 (actividad económica y «sin ánimo de lucro»), AB-04 (dietista-nutricionista), AB-05 (edades), AB-11 (textos) y AB-12 (EIPD).
