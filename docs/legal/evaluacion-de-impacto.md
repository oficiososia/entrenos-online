# Evaluación de impacto en protección de datos (RGPD art. 35)

> Borrador, 23-oct-2026. La hace el responsable (el entrenador) con ayuda del
> encargado. Se revisa cuando cambie algo de lo de abajo (sobre todo al conectar
> Garmin directo y al ampliar lo que ve el asistente de IA).

## 1. ¿Hace falta?

La lista de la AEPD de tratamientos que requieren evaluación pide hacerla cuando se
cumplen **dos o más** criterios. Aquí se cumplen, como poco:

- **Categorías especiales**: datos de salud (lesiones, peso, ciclo menstrual).
- **Tecnologías nuevas**: un asistente de inteligencia artificial que lee datos del
  atleta.
- **Interesados vulnerables**: pueden ser menores.
- (Discutible) **Datos de localización**: rutas GPS de las actividades.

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
| ¿Se podría hacer con menos? | El asistente de IA recibe un **resumen**, no los streams ni el GPS. Lo de Garmin no entra en la IA sin consentimiento aparte |
| ¿Información a los interesados? | Política de privacidad pública, legible antes de registrarse |
| ¿Derechos? | Contacto único; desconexión de plataformas desde Ajustes; borrado a petición |
| ¿Transferencias? | EE. UU. (Vercel, OpenAI) con garantías del capítulo V |

## 4. Riesgos y medidas

| Riesgo | Probabilidad | Gravedad | Medidas | Riesgo residual |
|---|---|---|---|---|
| Acceso indebido a datos de salud de un atleta (otro atleta, un tercero) | Baja | Alta | Control de acceso por fila (RLS) en todas las tablas; las credenciales de plataformas solo por funciones protegidas; cada atleta ve solo lo suyo | Bajo |
| Filtración por una credencial del servidor | Baja | Alta | Claves en variables de entorno de Vercel, no en el código; mínimo privilegio; **pendiente**: cifrar los tokens de plataformas (hoy en claro en la base, protegidos por RLS) | Medio → Bajo al cifrarlos |
| El proveedor de IA reutiliza o retiene datos | Baja | Media | API de OpenAI (no entrena con datos de la API según sus condiciones); solo un resumen; DPA firmado; valorar retención cero | Bajo |
| La IA da un consejo dañino | Media | Media | Solo asiste al entrenador, que decide; los términos lo dicen | Bajo |
| Menor sin consentimiento de su tutor | Baja | Alta | El alta pide la fecha de nacimiento y, por debajo de 14 años, el nombre y la aceptación del tutor | Bajo |
| Ruta GPS revela el domicilio | Media | Media | Solo la ven el atleta y su entrenador; no se publica ni se comparte | Bajo |
| Una plataforma conectada cambia sus condiciones (p. ej. corta datos) | Media | Baja | Fuentes separadas en la base: se puede borrar o dejar de usar una sin perder las demás | Bajo |
| No poder demostrar el consentimiento | Media | Media | Guardar versión del texto y fecha (salud ya lo hace; lo nuevo, en la tabla `consentimientos`) | Bajo |

## 5. Conclusión

Con las medidas, el riesgo residual es **aceptable**. Pendientes que lo bajan más:
cifrar los tokens de las plataformas conectadas, firmar los DPA, y llevar todos los
consentimientos a la tabla única.

Firma del responsable: _________________ Fecha: __________
