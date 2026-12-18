# Evaluación de impacto en protección de datos (RGPD art. 35)

> Borrador, 23-oct-2026; **revisado el 1-nov-2026** (auditoría legal). La hace el
> responsable (Borja Langarica Gines) con ayuda del encargado. Se revisa cuando cambie
> algo de lo de abajo (sobre todo al conectar Garmin directo y al ampliar lo que ve el
> asistente de IA).
>
> **NO ESTÁ AL DÍA NI FIRMADA.** Esta revisión corrige lo que decía mal (que la IA
> recibe «solo un resumen») y añade tres tratamientos nuevos: **IA con datos de salud**,
> **ubicación guardada** (sitios del tiempo) y **chat con fotos y audios**. La
> valoración de riesgo de esos tres es una propuesta: la tiene que hacer suya, o
> corregir, y firmar el responsable (`PENDIENTE-responsable.md`).

## 1. ¿Hace falta?

La lista de la AEPD de tratamientos que requieren evaluación pide hacerla cuando se
cumplen **dos o más** criterios. Aquí se cumplen, como poco:

- **Categorías especiales**: datos de salud (lesiones, peso, ciclo menstrual).
- **Tecnologías nuevas**: un asistente de inteligencia artificial que lee datos del
  atleta.
- **Interesados vulnerables**: pueden ser menores.
- **Datos de localización**: rutas GPS de las actividades y, desde el 1-nov-2026,
  hasta 5 sitios del tiempo guardados por atleta (coordenadas a 2 decimales).
- **Comunicaciones**: chat coach↔atleta con fotos y notas de voz.

Conclusión: **hacerla** (aunque el volumen sea pequeño, decenas de atletas). Confirmar
con el asesor.

## 2. Descripción del tratamiento

Un entrenador planifica y sigue el entrenamiento de sus atletas con una plataforma de
dos aplicaciones. Detalle de datos, finalidades, bases y conservación en
`registro-de-actividades.md`; proveedores en `proveedores.md`.

## 3. Necesidad y proporcionalidad

| Pregunta | Respuesta |
|---|---|
| ¿Cada dato es necesario? | Perfil y umbrales: sí, para calcular zonas. Salud: sí, para no hacer daño; **opcional** y con consentimiento. Ciclo menstrual: solo si la atleta lo activa. GPS: viene con la actividad; útil para el análisis, no imprescindible |
| ¿Se podría hacer con menos? | El asistente de IA no recibe los streams ni el GPS, pero **sí el perfil con datos de salud** (lesiones, peso, ciclo: `lib/ai/tools.ts`, `get_athlete_profile`) y, al redactar respuestas, mensajes, RPE, sensaciones y notas (`lib/ai/messages/draft.ts`). Se podría hacer con menos: ver la decisión aplazada en `PENDIENTE-responsable.md`. Lo de Garmin no entra en la IA sin consentimiento aparte. Ubicación: el GPS del dispositivo solo con «Usar mi ubicación» activo; los sitios, a 2 decimales |
| ¿Información a los interesados? | Política de privacidad pública, legible antes de registrarse |
| ¿Derechos? | En la app: «Descargar mis datos» y «Borrar mi cuenta» (Ajustes); por correo, el resto; respuesta en un mes (art. 12.3); desconexión de plataformas desde Integraciones. Retirar el consentimiento de salud **no** se puede desde la app (solo por correo o al entrenador) |
| ¿Transferencias? | EE. UU. (Supabase como empresa, Vercel, OpenAI, Anthropic, servicios push) con garantías del capítulo V; Suiza (Open-Meteo) y Reino Unido (teselas de OSM) por adecuación |

## 4. Riesgos y medidas

| Riesgo | Probabilidad | Gravedad | Medidas | Riesgo residual |
|---|---|---|---|---|
| Acceso indebido a datos de salud de un atleta (otro atleta, un tercero) | Baja | Alta | Control de acceso por fila (RLS) en todas las tablas; las credenciales de plataformas solo por funciones protegidas; cada atleta ve solo lo suyo | Bajo |
| Filtración por una credencial del servidor | Baja | Alta | Claves en variables de entorno de Vercel, no en el código; mínimo privilegio; **pendiente**: cifrar los tokens de plataformas (hoy en claro en la base, protegidos por RLS) | Medio → Bajo al cifrarlos |
| El proveedor de IA reutiliza o retiene datos **de salud** | Baja | Alta | Desde el 14-dic-2026 la salud (solo con `ia_salud`) la lee **Claude, de Anthropic**: sus condiciones comerciales dicen que no entrena con el contenido del cliente y su DPA (cláusulas tipo) va incorporado; borra la API a los 30 días (hasta 2 años lo marcado por su política de uso). A **OpenAI** solo le llega, sin nombre, el texto de las búsquedas en la metodología; su **DPA sigue sin firmar**. Valorar retención cero en los dos; o sacar la salud de la IA | Medio → Bajo con DPA y retención cero |
| Datos de salud en la IA sin un consentimiento que la nombre | Alta (pasa hoy) | Alta | Ninguna todavía: decisión aplazada por el responsable (`PENDIENTE-responsable.md`) | **Alto** hasta que se decida |
| Los sitios guardados revelan dónde vive o entrena el atleta | Media | Media | Hasta 5, a 2 decimales (~1 km), RLS (solo el atleta los lee y escribe), se borran desde Ajustes o con la cuenta | Bajo |
| Fotos o audios del chat vistos por quien no debe | Baja | Media | Bucket privado, URLs firmadas de 1 h, borrado con la cuenta y a los 12 meses de la baja | Bajo |
| Pedir el GPS sin que el atleta lo haya pedido | Baja (corregido 1-nov-2026) | Baja | El GPS solo con «Usar mi ubicación» o tras un toque; el ajuste por calor de «Hoy» ya no lo pide al abrir la pantalla | Bajo |
| Las decisiones del entrenador (actividad 9) revelan datos del atleta fuera de la app | Baja | Media | Sin nombres en la fila (entrada estructurada, nunca el prompt); del borrador de mensajes solo métricas; RLS (solo su entrenador); el banco, seudonimizado, sin salud y fuera de git; 24 meses y 30 días lo no decidido; la salud se quita al retirar `ia_salud` | Bajo |
| La IA da un consejo dañino | Media | Media | Solo asiste al entrenador, que decide; los términos lo dicen | Bajo |
| Menor sin consentimiento de su tutor | Baja | Alta | El alta pide la fecha de nacimiento y, por debajo de 14 años, el nombre y la aceptación del tutor | Bajo |
| Ruta GPS revela el domicilio | Media | Media | Solo la ven el atleta y su entrenador; no se publica ni se comparte | Bajo |
| Una plataforma conectada cambia sus condiciones (p. ej. corta datos) | Media | Baja | Fuentes separadas en la base: se puede borrar o dejar de usar una sin perder las demás | Bajo |
| No poder demostrar el consentimiento | Media | Media | Guardar versión del texto y fecha (salud ya lo hace; lo nuevo, en la tabla `consentimientos`) | Bajo |

## 5. Conclusión

Con las medidas, el riesgo residual es **aceptable salvo uno**: los datos de salud
que hoy recibe la IA sin un consentimiento que la nombre (riesgo **alto** hasta que el
responsable decida). Pendientes que lo bajan más: decidir eso, firmar el contrato de
encargo y los DPA (con retención cero en OpenAI), cifrar los tokens de las plataformas
conectadas y llevar todos los consentimientos a la tabla única.

Firma del responsable: _________________ Fecha: __________
