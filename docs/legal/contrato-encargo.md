# Contrato de encargo del tratamiento (RGPD art. 28)

> Borrador, 23/24-oct-2026; nombres y subencargados al día el 1-nov-2026. Se firma
> entre el entrenador (responsable) y los dos co-titulares de la plataforma
> (encargado). Sin lucro: no hay precio. Que lo revise un asesor. Los datos de las
> partes salen de `entrenos-atleta/lib/legal/titular.ts`; DNI/NIF, domicilios, lugar y
> fecha **no están en ningún sitio** y los rellenan las partes.
>
> **SIN FIRMAR.** La política de privacidad dice que la relación «se rige por un
> contrato de encargo»: eso solo es cierto cuando esto esté firmado
> (`PENDIENTE-responsable.md`).

---

**En [lugar — PENDIENTE], a [fecha — PENDIENTE]**

**De una parte**, Borja Langarica Gines, con DNI [PENDIENTE], domicilio en
[PENDIENTE], en adelante **el RESPONSABLE**.

**De otra parte**, Miguel Benito Castellanos, con NIF [PENDIENTE], y Pablo Antonio
Candela Córcoles, con NIF [PENDIENTE], domiciliados en [PENDIENTE], que actúan conjuntamente con la marca OficiosOsIA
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
  entrenamientos planificados y realizados, con ruta GPS; sitios del tiempo guardados
  (hasta 5, coordenadas a 2 decimales) y ubicación puntual del dispositivo; mensajes
  con fotos y audios; conversaciones con el asistente de IA; datos técnicos de sesión y avisos;
  lo que llega de las plataformas que conecta el atleta (intervals.icu y, cuando haya
  alta, Garmin) y el histórico de TrainingPeaks que importe el RESPONSABLE.
- **Operaciones**: recogida, registro, conservación, consulta, cálculo (zonas, carga,
  comparación plan-hecho), comunicación al RESPONSABLE, envío de entrenos a las
  plataformas que el atleta conecte, y supresión.
- **Finalidad**: única y exclusivamente que el RESPONSABLE pueda planificar y seguir
  el entrenamiento de sus atletas.

## 3. Duración

Mientras el RESPONSABLE use la plataforma. Durante el contrato, los plazos de
conservación son los de la política de privacidad (histórico deportivo y chat: mientras
el atleta siga con el RESPONSABLE y 12 meses tras la baja; cuestionario del alta: 30
días, salvo la prueba del consentimiento; sitios del tiempo: hasta que el atleta los
borre o borre su cuenta), que la plataforma aplica con una purga diaria. Al terminar, el ENCARGADO **devuelve** al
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
   Vercel, OpenAI, Anthropic, los servicios push de Apple, Google y Mozilla, y los de
   mapas, rutas y meteorología: Open-Meteo, OpenStreetMap, Overpass, BRouter e IGN). Para añadir o cambiar alguno, el
   ENCARGADO avisa con **15 días** de antelación y el RESPONSABLE puede oponerse. Cada
   subencargado queda obligado por un contrato con garantías equivalentes.
6. **Transferencias** fuera del EEE solo con las garantías del capítulo V del RGPD
   (cláusulas contractuales tipo o Marco de Privacidad de Datos UE-EE. UU.).
7. **Ayudar al RESPONSABLE** a atender los derechos de los atletas (acceso,
   rectificación, supresión, oposición, limitación, portabilidad): si una solicitud
   llega al ENCARGADO, se la pasa en **5 días**, para que se conteste en el mes del
   art. 12.3. La plataforma ofrece al atleta «Descargar mis datos» y «Borrar mi
   cuenta» en la propia app.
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

Ley española y RGPD. Juzgados de Logroño.

**El RESPONSABLE** _________________  **El ENCARGADO** _________________
