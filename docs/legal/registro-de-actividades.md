# Registro de actividades de tratamiento (RGPD art. 30)

> Borrador, 23-oct-2026. Es obligatorio aunque no haya empleados, porque se tratan
> datos de salud de forma no ocasional (art. 30.5). Dos registros: el del entrenador
> (responsable) y el del titular (encargado). Se guardan y se enseñan a la AEPD si los
> pide. Revisar cada vez que cambie lo que trata la app.

## A. Registro del RESPONSABLE (el entrenador)

**Responsable**: [Nombre y apellidos del entrenador] · contacto: oficiososia@gmail.com · Delegado de protección
de datos: no obligatorio (art. 37: no hay tratamiento a gran escala ni es su actividad
principal) [confirmar con el asesor].

| Actividad | Finalidad | Base legal | Interesados | Datos | Destinatarios | Transferencias | Conservación |
|---|---|---|---|---|---|---|---|
| **1. Planificación y seguimiento del entrenamiento** | Planificar, prescribir y ajustar el entrenamiento; comparar lo planificado con lo hecho | Ejecución de la relación de entrenamiento (art. 6.1.b) | Atletas | Identidad, contacto, fecha de nacimiento, sexo, perfil deportivo, umbrales, entrenamientos planificados y realizados (con GPS), mensajes | Encargado (titular) y sus subencargados | EE. UU. (Vercel, OpenAI) con cláusulas tipo / Marco de Privacidad | Mientras dure la relación y después lo necesario para el histórico deportivo; supresión a petición |
| **2. Datos de salud** | No prescribir lo que pueda dañar; adaptar la carga | **Consentimiento explícito** (art. 9.2.a), con tutor si < 14 años (LOPDGDD art. 7) | Atletas | Lesiones, restricciones, peso, ciclo menstrual, notas de salud | Encargado y subencargados | Igual | Hasta que se retire el consentimiento o termine la relación |
| **3. Asistente de IA** | Ayudar al entrenador a preparar y explicar sesiones | Relación de entrenamiento (art. 6.1.b); para datos de Garmin, **consentimiento explícito** aparte (acuerdo de Garmin §15.10) | Atletas, entrenador | Perfil, plan y resumen de lo entrenado; lo que pregunta el entrenador | OpenAI (subencargado) | EE. UU. | Conversaciones: mientras el entrenador no las borre; OpenAI según su DPA |
| **4. Plataformas conectadas** | Traer actividades y llevar entrenos al reloj | Consentimiento del atleta al conectar (art. 6.1.a) | Atletas | Actividades, ficheros .FIT, tokens de acceso | intervals.icu y Garmin cuando haya alta (terceros independientes, a petición del atleta) | EE. UU. | Hasta que el atleta desconecte y pida borrar; tokens: se borran al desconectar |
| **5. Ubicación puntual** | Instalaciones cercanas y tiempo | Interés legítimo / petición del atleta (art. 6.1.f / 6.1.b) | Atletas | Municipio o coordenada que el atleta da | Open-Meteo, OpenStreetMap (sin identidad) | — | No se guarda más allá de la consulta [VERIFICAR en código] |

**Medidas de seguridad**: las del contrato de encargo (cifrado en tránsito, control de
acceso por fila, credenciales fuera del alcance de los usuarios, mínimo privilegio,
copias del proveedor).

## B. Registro del ENCARGADO (el titular)

**Encargado**: [Nombre y apellidos 1] y [Nombre y apellidos 2] (OficiosOsIA), co-titulares · contacto: oficiososia@gmail.com.

| Por cuenta de | Categorías de tratamiento | Subencargados | Transferencias | Medidas |
|---|---|---|---|---|
| [Nombre del entrenador] | Las actividades 1 a 5 del registro A | Supabase (UE), Vercel (EE. UU., funciones en UE), OpenAI (EE. UU.); Open-Meteo, CARTO/OSM, BRouter, IGN sin identidad | EE. UU. con cláusulas tipo / Marco de Privacidad | Igual que A |

Y una actividad propia del titular:

| Actividad | Finalidad | Base legal | Datos | Conservación |
|---|---|---|---|---|
| Cuentas de entrenador | Dar acceso a la plataforma | Relación de uso (art. 6.1.b) | Nombre, correo del entrenador | Mientras use la plataforma |
