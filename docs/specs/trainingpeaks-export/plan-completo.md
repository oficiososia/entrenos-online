# Llevar un PLAN entero a TrainingPeaks (no una sesión suelta)

**Fecha**: agosto 2026
**Pregunta**: el `.zwo` resuelve la SESIÓN — llega a la Workout Library con su
estructura. ¿Cómo llega el PLAN, es decir, las ~50-80 sesiones colocadas en las
fechas del calendario del atleta?
**Relación con los otros documentos**: [`formato.md`](formato.md) resolvió qué
fichero acepta TP y cómo se escribe; [`importacion.md`](importacion.md) resolvió
la dirección contraria (traer datos DE TP). Este cubre el último tramo: de la
biblioteca al calendario.

---

## 0. Resumen

TrainingPeaks **no tiene ninguna vía de auto-servicio que coloque un plan
entero en el calendario desde un fichero**. Ni CSV, ni un "importar plan". Lo
que sí tiene es un objeto propio —el **Training Plan**— que el entrenador monta
una vez y luego **aplica a un atleta anclando por fecha de inicio O de fin**.
Esa es la vía oficial, y anclar por fin encaja exactamente con nuestras
periodizaciones, que se construyen hacia atrás desde la carrera A.

Decisión: optimizamos el export para ESA vía. El zip del plan sale organizado
como se monta un Training Plan (carpeta por semana, ficheros nombrados
`S<semana>-D<día>`), con un índice que conserva las fechas reales por si el
entrenador prefiere arrastrar al calendario en vivo.

---

## 1. Las cuatro puertas

| Puerta | Qué es | Coste nuestro | Veredicto |
|---|---|---|---|
| **Training Plan + Apply Plan** | Montar el plan dentro de TP con los `.zwo` ya importados y aplicarlo al atleta por fecha de inicio/fin | 0 código; solo organizar el zip | **ELEGIDA.** Oficial, sin terceros, y se reutiliza en N atletas |
| **Puente CSV (TrainingDojo y similares)** | Un tercero coge un CSV y crea los workouts vía API de TP con el **bearer token de la sesión del propio usuario** | Casi 0 | **Anotada, no construida.** Funciona, pero no es una integración sancionada (ToS §18/§23) y depende de un tercero + de un token que caduca |
| **Puente partner (TrainerDay, AI Endurance)** | Nuestra app → su API (OAuth2, `POST /api/v1/calendar/events`) → su sync a TP | Media | **V2 si el entrenador pide el flujo automático.** Ellos sí son partner de TP; su sync a TP es diario, no instantáneo |
| **Partner API directa** | `POST /v2/workouts/plan` con fecha y atleta | Alta | **Descartada** — §23 de los ToU prohíbe usar el servicio para desarrollar un producto competidor, que es lo que somos (ver `importacion.md` §5) |

### 1.1 Cómo funciona el Training Plan de TP

- Un **Standard Training Plan** tiene semanas numeradas y días genéricos, **sin
  fechas**. El entrenador coloca ahí las sesiones de su Workout Library.
- **Apply Plan** lo vuelca sobre el calendario de uno o varios atletas, y deja
  elegir **fecha de inicio o fecha de fin**. Anclar por fin = el día de la
  competición.
- Un **Dynamic Training Plan** se edita sobre un calendario vivo y empuja los
  cambios a todos los atletas que lo tengan aplicado (útil para grupos).

### 1.2 El CSV que ya generábamos

Nuestro `TP_CSV_HEADER` (`day,sport,subtype,title,duration_minutes,tss,
description,phase`) coincide **exactamente** con la convención de CSV que comen
los puentes de terceros. TrainingPeaks **no tiene botón de importar CSV**, así
que ese fichero no entra solo: o lo lee un puente, o le sirve al entrenador como
hoja de cálculo. Diferencia a resolver si algún día se enchufa un puente: su
`day` es el **número de día del plan** (relativo a una fecha de inicio) y el
nuestro es fecha absoluta `YYYY-MM-DD`.

---

## 2. Lo implementado

`lib/export/plan-layout.ts` (puro, testeado) + `lib/export/zwo-export.ts`:

```
entrenos-plan-<plan>.zip
├── _LEEME.txt                  instrucciones de las dos vías
├── _INDICE.csv                 semana · día · fecha · tipo · fase · disciplina · sesión · fichero
├── S01-2026-09-07/
│   ├── S01-D2-mar-ciclismo-activar-y-recuperar-76-continuo-z1.zwo
│   ├── S01-D2-mar-natacion-desarrollo-2x-8x50-c-1-r-3-o-200z1.txt
│   └── S01-D2-mar-3-x-8-20-65-1rm-r-1m30.txt
└── S02-2026-09-14/
    └── S02-D4-jue-ciclismo-desarrollo-8x-60-z6-r-60-z1-40-z7.zwo
```

Decisiones y por qué:

- **El número de semana es del PLAN, no del mesociclo** (1..N ordenadas por
  `week_start`): el entrenador monta UN Training Plan con las semanas de
  corrido, no uno por mesociclo.
- **`D<n>` cuenta desde el `week_start` del microciclo**, no desde el lunes —
  una semana que arranca en domingo numera 1..7 en el orden en que él la ve. Si
  la fecha cae fuera de su semana (dato incoherente) cae al día ISO en vez de
  inventar un "D9".
- **La fecha real no desaparece**: va en el nombre de la carpeta y en el
  índice. Sin ella, la vía B (arrastrar al calendario en vivo) sería un
  crucigrama.
- **`_INDICE.csv` lleva BOM UTF-8** — lo abre en Excel, y sin BOM Excel en
  Windows lee "Natación" como "NataciÃ³n". El CSV de TrainingPeaks NO lo lleva:
  ese lo consumen herramientas, y un BOM les rompe la primera columna.
- **El export de UNA semana no crea carpeta** (no añadiría información) pero
  conserva su número de semana del plan: `entrenos-S03-2026-08-10.zip`.
- **El título lleva la descripción** (`lib/workouts/workout-title.ts`). Un
  workout de catálogo no tiene nombre propio, solo su bloque: titularlo
  "Ciclismo · Desarrollo" hacía que en dos semanas del plan real salieran tres
  entrenos con el mismo nombre, y en la Workout Library de TP eso es una lista
  inservible. Igual con los libres, que salían todos como "Entrenamiento libre"
  (75 sesiones de fuerza en este plan).

## 2.1 Cuánto cruza realmente (plan Ironman Vitoria 2027, 38 semanas)

Medido sobre las 368 sesiones del plan real, no estimado:

| | Sesiones | % |
|---|---|---|
| `.zwo` (estructura importable) | 200 | 54% |
| `.txt` (solo texto) | 168 | 46% |

Y el desglose de lo que NO cruza: **75 fuerza** (entrenos libres, sin
disciplina), **74 natación** (TP no representa estilo/material/drills) y **19
carrera por distancia** (`24x800Z3`, `18x500Z3`: convertirlas exigiría
inventar una velocidad, el dato absoluto que por doctrina no exportamos).

Las dos primeras estaban asumidas; la tercera es la que duele, porque son
sesiones de calidad. Si se quisieran recuperar, la vía limpia es el
`Workout Structure Object` nativo de TP, que sí admite `Length.Unit = "Meter"`
con `IntensityTarget` en % del umbral — pero eso vive detrás de la Partner API
(§1), no del `.zwo`.

---

## 3. Pendiente de verificar en vivo

Sigue abierto lo que ya marcaba `formato.md`, y ahora se le suma un punto:

1. Que `<name>`/`<description>` del `.zwo` lleguen de verdad como
   Título/Descripción tras importar (es inferencia, no está documentado).
2. Que el import múltiple trague una carpeta de semana entera de una vez.
3. Cuánto cuesta realmente montar el Training Plan a mano para un plan de 12
   semanas — es el número que decide si merece la pena el puente de la puerta 3.

## 4. Fuentes

- [Import Planned Workouts into TrainingPeaks](https://help.trainingpeaks.com/hc/en-us/articles/32432105650573-Import-Planned-Workouts-into-TrainingPeaks)
- [How to apply a Training Plan to your Athlete(s)](https://help.trainingpeaks.com/hc/en-us/articles/204072574-How-to-apply-a-Training-Plan-to-your-Athlete-s)
- [How to create a new Training Plan (Coaches only)](https://help.trainingpeaks.com/hc/en-us/articles/204072514-How-to-create-a-new-Training-Plan-Coaches-only)
- [Dynamic Training Plans](https://help.trainingpeaks.com/hc/en-us/articles/204072414-Dynamic-Training-Plans)
- [TrainingDojo — bulk upload a TrainingPeaks](https://trainingdojo.app/blog/trainingpeaks-bulk-workout-upload) (puente de terceros, convención del CSV)
- [TrainerDay API](https://api.trainerday.com/) (`POST /api/v1/calendar/events`, OAuth2)
