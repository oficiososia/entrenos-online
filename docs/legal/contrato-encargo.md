# Contrato de encargo del tratamiento (RGPD art. 28)

> Borrador, 23/24-oct-2026. Se firma entre el entrenador (responsable) y los dos
> co-titulares de la plataforma (encargado). Sin lucro: no hay precio. Que lo revise un asesor.
> Los datos de las partes salen de `entrenos-atleta/lib/legal/titular.ts`.

---

**En [lugar], a [fecha]**

**De una parte**, [Nombre y apellidos del entrenador], con DNI [·], domicilio en [·],
en adelante **el RESPONSABLE**.

**De otra parte**, [Nombre y apellidos 1], con NIF [NIF 1], y [Nombre y apellidos 2],
con NIF [NIF 2], domiciliados en [·], que actúan conjuntamente con la marca OficiosOsIA
y responden solidariamente de este contrato, en adelante **el ENCARGADO**. Correo:
oficiososia@gmail.com.

## 1. Objeto

El ENCARGADO pone a disposición del RESPONSABLE la plataforma **Entrenos** (aplicación
del entrenador y aplicación del atleta) y, para ello, trata por su cuenta los datos
personales de los atletas del RESPONSABLE y del propio RESPONSABLE. El servicio es
**gratuito**: este contrato no tiene contraprestación económica.

## 2. Qué se trata

- **Interesados**: los atletas del RESPONSABLE (incluidos menores, con el
  consentimiento de sus padres o tutores si tienen menos de 14 años) y el propio
  RESPONSABLE.
- **Datos**: identidad y contacto; perfil deportivo y umbrales; **datos de salud**
  (lesiones, peso, ciclo menstrual, notas de salud; categoría especial, art. 9);
  entrenamientos planificados y realizados, con ruta GPS; ubicación puntual;
  mensajes; conversaciones con el asistente de IA; datos técnicos de sesión y avisos;
  lo que llega de las plataformas que conecta el atleta (intervals.icu y, cuando haya
  alta, Garmin) y el histórico de TrainingPeaks que importe el RESPONSABLE.
- **Operaciones**: recogida, registro, conservación, consulta, cálculo (zonas, carga,
  comparación plan-hecho), comunicación al RESPONSABLE, envío de entrenos a las
  plataformas que el atleta conecte, y supresión.
- **Finalidad**: única y exclusivamente que el RESPONSABLE pueda planificar y seguir
  el entrenamiento de sus atletas.

## 3. Duración

Mientras el RESPONSABLE use la plataforma. Al terminar, el ENCARGADO **devuelve** al
RESPONSABLE los datos en un formato de uso común si se lo pide en el plazo de 30 días
y después **los suprime**, incluidas las copias, salvo lo que una ley obligue a
conservar (bloqueado).

## 4. Obligaciones del ENCARGADO

1. Tratar los datos **solo según las instrucciones documentadas** del RESPONSABLE
   (este contrato y lo que el RESPONSABLE configure en la plataforma) y avisarle si
   una instrucción le parece contraria a la ley.
2. **No usarlos para fines propios**, no venderlos, no cederlos y no usarlos para
   entrenar modelos de inteligencia artificial.
3. **Confidencialidad** de toda persona autorizada a acceder a ellos.
4. **Seguridad** adecuada al riesgo (art. 32): cifrado en tránsito, control de acceso
   por fila en la base de datos (cada usuario ve solo lo suyo), credenciales de
   plataformas conectadas fuera del alcance de los usuarios, copias de seguridad del
   proveedor, mínimo privilegio y registro de cambios del código.
5. **Subencargados**: el RESPONSABLE autoriza a los de `proveedores.md` (Supabase,
   Vercel, OpenAI y los de mapas y meteorología). Para añadir o cambiar alguno, el
   ENCARGADO avisa con **15 días** de antelación y el RESPONSABLE puede oponerse. Cada
   subencargado queda obligado por un contrato con garantías equivalentes.
6. **Transferencias** fuera del EEE solo con las garantías del capítulo V del RGPD
   (cláusulas contractuales tipo o Marco de Privacidad de Datos UE-EE. UU.).
7. **Ayudar al RESPONSABLE** a atender los derechos de los atletas (acceso,
   rectificación, supresión, oposición, limitación, portabilidad): si una solicitud
   llega al ENCARGADO, se la pasa en **5 días**.
8. **Brechas**: avisar al RESPONSABLE **sin dilación y en menos de 48 horas** desde
   que tenga conocimiento, con lo necesario para que el RESPONSABLE pueda notificar a
   la AEPD en 72 horas (procedimiento en `brechas.md`).
9. Ayudar en la **evaluación de impacto** (`evaluacion-de-impacto.md`) y llevar su
   propio **registro de actividades** como encargado (`registro-de-actividades.md`).
10. Poner a disposición del RESPONSABLE la información necesaria para demostrar el
    cumplimiento y permitir **auditorías** razonables.
11. **Integraciones de terceros**: cumplir las condiciones de las plataformas que el
    atleta conecta. En particular, con Garmin: no redistribuir sus datos a terceros,
    no usarlos en el asistente de IA sin el consentimiento explícito del atleta y
    borrarlos cuando el atleta lo pida al desconectar.

## 5. Obligaciones del RESPONSABLE

1. Tener base legal para los datos que trata y, para los de **salud**, el
   **consentimiento explícito** del atleta (o de su tutor si tiene menos de 14 años),
   que la plataforma recoge en el alta.
2. Informar a sus atletas con la **política de privacidad** de la plataforma, que el
   RESPONSABLE hace suya.
3. Usar la plataforma conforme a sus términos y no introducir datos que no necesite.
4. Llevar su **registro de actividades** como responsable (plantilla en
   `registro-de-actividades.md`).

## 6. Ley aplicable

Ley española y RGPD. Juzgados de [ciudad].

**El RESPONSABLE** _________________  **El ENCARGADO** _________________
