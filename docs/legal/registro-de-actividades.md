# Registro de actividades de tratamiento (RGPD art. 30)

> Borrador, 23-oct-2026; **revisado el 1-nov-2026** (auditoría legal) y el **14-dic-2026** (la IA pasa a Claude: `cambio-encargado-ia-2026-12.md`). Es obligatorio
> aunque no haya empleados, porque se tratan datos de salud de forma no ocasional
> (art. 30.5). Dos registros: el del entrenador (responsable) y el de los titulares
> (encargado). Se guardan y se enseñan a la AEPD si los pide. Revisar cada vez que
> cambie lo que trata la app. Los nombres salen de `entrenos-atleta/lib/legal/titular.ts`.
> Para que sea definitivo falta lo de [`PENDIENTE-responsable.md`](PENDIENTE-responsable.md)
> (completarlo y fecharlo el responsable).

## A. Registro del RESPONSABLE (el entrenador)

**Responsable**: Borja Langarica Gines · contacto: oficiososia@gmail.com · NIF y
domicilio: [pendiente, lo rellena el responsable] · Delegado de protección de datos:
probablemente no obligatorio (art. 37.1: no hay tratamiento a gran escala de
categorías especiales ni es la actividad principal de una autoridad) — **a decidir
por el responsable con el asesor**.

| Actividad | Finalidad | Base legal | Interesados | Datos | Destinatarios | Transferencias | Conservación |
|---|---|---|---|---|---|---|---|
| **1. Planificación y seguimiento del entrenamiento** | Planificar, prescribir y ajustar el entrenamiento; comparar lo planificado con lo hecho | Ejecución de la relación de entrenamiento (art. 6.1.b) | Atletas | Identidad, contacto, fecha de nacimiento, sexo, foto, perfil deportivo, umbrales, entrenamientos planificados y realizados (con GPS), RPE, sensaciones y notas | Encargado y sus subencargados (`proveedores.md`) | EE. UU. (Supabase como empresa, Vercel, OpenAI, Anthropic) con Marco de Privacidad o cláusulas tipo | Mientras siga con el entrenador y **12 meses** tras la baja (purga diaria); antes, si el atleta borra su cuenta |
| **2. Datos de salud** | No prescribir lo que pueda dañar; adaptar la carga | **Consentimiento explícito** (art. 9.2.a), con tutor si < 14 años (LOPDGDD art. 7) | Atletas | Lesiones, restricciones, peso, ciclo menstrual, notas de salud | Encargado y subencargados; a la IA (**Anthropic**, y el texto de las búsquedas en la metodología a **OpenAI**) solo con el consentimiento aparte `ia_salud` (ver actividad 3) | Igual | Hasta que se retire el consentimiento o se borre la ficha; si no, como la actividad 1 |
| **3. Asistente de IA** | Ayudar al entrenador a preparar, explicar y contestar | Relación de entrenamiento (art. 6.1.b); para los datos de salud, consentimiento explícito **aparte y opcional** `ia_salud` (art. 9.2.a; `lib/consentimientos/textos.ts`, nombra a OpenAI y Anthropic), que se hace cumplir en `lib/consentimientos/ia-salud.ts`; para datos de Garmin, consentimiento explícito aparte (acuerdo de Garmin §15.10) | Atletas, entrenador | Perfil **con salud** (`get_athlete_profile`), plan, resumen de actividades, últimos 12 mensajes del chat, RPE/sensación/nota (`draft.ts`); lo que pregunta el entrenador; en Nexo, la frase del buscador de «Dónde entrenar» (≤300 caracteres) | **Anthropic** (desde el 14-dic-2026: copiloto, borradores, generadores y el buscador de Nexo; además servidor MCP y mantenimiento); **OpenAI** solo el dictado por voz del entrenador y los embeddings de las búsquedas en la metodología | EE. UU. (Anthropic Ireland, Limited contrata; cláusulas tipo de su DPA) | Conversaciones: hasta que el entrenador las borra (**sin plazo automático**: a decidir); en Anthropic, 30 días por defecto según su política de retención; en OpenAI, según su DPA |
| **4. Plataformas conectadas** | Traer actividades y llevar entrenos al reloj | Consentimiento del atleta al conectar (art. 6.1.a); puede desconectar cuando quiera | Atletas | Actividades, ficheros .FIT, tokens de acceso | intervals.icu y Garmin cuando haya alta (terceros independientes, a petición del atleta) | EE. UU. | Tokens: se borran al desconectar; actividades: como la actividad 1 |
| **5. Ubicación y sitios del tiempo** | Previsión y ajuste por calor; instalaciones y rutas cercanas | **Función que pide el usuario** (art. 6.1.b) | Atletas | (a) Hasta **5 sitios guardados** (`athlete_weather_places`): nombre y coordenadas a 2 decimales; (b) posición del dispositivo **solo** con «Usar mi ubicación» activo en ese dispositivo (preferencia en `localStorage`, `nexo.tiempo.usarMiUbicacion`), a 2 decimales en la cookie `nexo_tiempo_donde` (30 min); (c) posición puntual al pulsar «buscar cerca» en «Dónde entrenar», no se guarda | Open-Meteo (coordenada, sin identidad), Overpass, BRouter, IGN; teselas de OSM (IP del atleta) | Suiza y Reino Unido (adecuación) | (a) Hasta que el atleta los borre (Ajustes › Tus sitios para el tiempo) o borre la cuenta; (b) 30 min; (c) solo la consulta |
| **6. Mensajería coach↔atleta** | Que entrenador y atleta hablen dentro de la plataforma | Relación de entrenamiento (art. 6.1.b) | Atletas, entrenador | Textos, **fotos y audios** (bucket privado, URLs firmadas de 1 h) | Encargado, Supabase; Anthropic solo los textos si el entrenador pide un borrador (OpenAI hasta el 14-dic-2026) | EE. UU. | Como la actividad 1 (12 meses tras la baja); con la cuenta si se borra antes |
| **7. Avisos push** | Avisar de entrenos y de mensajes del entrenador | Función que pide el usuario (art. 6.1.b) | Atletas | Suscripción técnica (`push_subscriptions`: endpoint y claves); el payload lleva el texto del mensaje, cifrado | Servicio push del navegador (Apple, Google, Mozilla), que no puede leerlo | EE. UU. | Hasta que se desactivan los avisos o se borra la cuenta |
| **8. Alta del atleta** | Crear la ficha y probar el consentimiento | Relación de entrenamiento (6.1.b); consentimiento de salud (9.2.a) | Atletas, tutores | Cuestionario del alta; versión y fecha del consentimiento | Encargado, Supabase | — | Cuestionario: **30 días** desde que se crea la ficha; prueba del consentimiento (fecha, versión, tutor y estado): mientras exista la ficha; el borrado completo (atleta, entrenador o purga a los 12 meses de la baja) la borra también (`rgpd_borrar_atleta`, migración 20261101180000) |

**Medidas de seguridad**: las del contrato de encargo (cifrado en tránsito, control de
acceso por fila, ficheros en buckets privados con URLs firmadas, credenciales fuera
del alcance de los usuarios, mínimo privilegio, copias del proveedor).

**Derechos**: en la app (Ajustes: «Descargar mis datos», «Borrar mi cuenta») y por
correo a oficiososia@gmail.com; respuesta en un mes (art. 12.3).

## B. Registro del ENCARGADO (los titulares)

**Encargado**: Miguel Benito Castellanos y Pablo Antonio Candela Córcoles
(OficiosOsIA), co-titulares · contacto: oficiososia@gmail.com · NIF y domicilio:
[pendiente, lo rellenan los titulares].

| Por cuenta de | Categorías de tratamiento | Subencargados | Transferencias | Medidas |
|---|---|---|---|---|
| Borja Langarica Gines | Las actividades 1 a 8 del registro A | Supabase, Vercel (funciones en Dublín), OpenAI, Anthropic, servicios push; sin identidad: Open-Meteo, OSM (teselas: IP), Overpass, BRouter, IGN (detalle en `proveedores.md`) | EE. UU. con Marco de Privacidad o cláusulas tipo [VERIFICAR cuál por proveedor]; Suiza y Reino Unido por adecuación | Igual que A |

Y una actividad propia de los titulares:

| Actividad | Finalidad | Base legal | Datos | Conservación |
|---|---|---|---|---|
| Cuentas de entrenador | Dar acceso a la plataforma | Relación de uso (art. 6.1.b) | Nombre, correo del entrenador | Mientras use la plataforma |
