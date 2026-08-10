# Notación "tipo TP" — comparación y propuesta (SOLO INVESTIGACIÓN)

**Pregunta del coach**: *"hay que trabajar en que los entrenamientos sean
tipo TP, porque verlos así no me gusta"* — sobre la notación que ve en la
escalera de peldaños (`5×(200mZ4 + r=15") + r=100m`).

**Alcance de este documento**: comparar nuestra notación con el modelo real
del Structured Workout Builder de TrainingPeaks y proponer opciones. **No se
ha tocado la notación del catálogo** — es doctrina del coach (cómo escribe
sus entrenos desde hace 2 años), no un detalle de formato que un agente deba
decidir solo. La decisión es suya.

---

## 1. Qué encaja distinto (verificado, con fuente)

El Structured Workout Builder de TP **no es un campo de texto que se parsea**:
es un editor visual de arrastrar-y-soltar. El coach arrastra plantillas de
bloque (`Warm up`, `Active`, `Recovery`, `Cool down`, `Repeat`/`Two-Three Step
Repeat`, `Ramp Up`, `Ramp Down`) al lienzo, y por cada bloque rellena
duración-o-distancia + un tipo de intensidad (fuentes: [Structured Workout
Builder](https://help.trainingpeaks.com/hc/en-us/articles/235164967-Structured-Workout-Builder),
confirmado también en `formato.md` §2.3/§3.2 de este mismo directorio, con la
misma fuente oficial). Para natación específicamente: bloques por distancia o
duración, con el pace objetivo como **% de Threshold Speed (CSS)**, y el
descanso como un bloque `Recovery` con pace en cero ([Structured Swim Workouts
FAQ](https://help.trainingpeaks.com/hc/en-us/articles/9121983425421-Structured-Swim-Workouts-FAQ)).

| Eje | Nuestra notación (catálogo) | TP Structured Workout Builder |
|---|---|---|
| Forma de entrada | Texto compacto, una línea: `5×(200mZ4 + r=15") + r=100m` | Formulario visual: bloques arrastrados, un campo por bloque |
| Repeticiones | Prefijo `Nx` + paréntesis agrupando hijos | Bloque `Repeat`/`Two-Three Step Repeat` con su propio contador; cada hijo es un bloque visual aparte |
| Intensidad | Código de zona (`Z4`) — abstracción **nuestra** | Un TIPO (`% FTP` / `% Threshold HR` / `% Max HR` / `% Threshold Pace`(CSS) / `RPE`) + un **número** — TP no conoce "Z4" |
| Descanso | `r=15"` / `r=100m` inline, mismo símbolo comprimido | Bloque `Recovery` propio, con su propia duración/pace (pace=0 en nado) |
| Drills de natación | Vía `mode`/`stroke`/`equipment` en el paso — se ve en la notación (`crol nado palas`) | No existen como concepto — solo renombrar el bloque a mano |
| Unidad de distancia | Metros siempre | Metros o yardas (configurable por el atleta) |

## 2. La fricción real, concreta

El coach lee `5×(200mZ4 + r=15")` y para meterlo en el Builder de TP tiene
que, A MANO: (1) crear un bloque `Repeat` con "5"; (2) dentro, un bloque
`Active` de 200m con tipo `% Threshold Pace` — y **calcular él mismo** qué %
corresponde a Z4, porque nuestro texto da la ZONA, no el número; (3) un
bloque `Recovery` de 15" con pace en cero. El paso que más fricción añade es
el (2): estamos pidiéndole una conversión mental que YA hacemos internamente
para otra cosa (ver §3).

## 3. Lo que ya existe y podría reutilizarse (sin implementarlo aquí)

`lib/export/trainingpeaks.ts` ya calcula exactamente ese %: `resolveZoneLabel`
+ `DEFAULT_ZONE_DEFINITIONS` producen `"Z4 (94-105% umbral)"` para el CSV y el
texto de `sessionToPlainText`. El formateador de laps
(`lib/workouts/trainingpeaks-format.ts` → `structureToTrainingPeaksLaps`, el
que alimenta "Copiar bloques") **no usa esa tabla hoy** — solo imprime la
zona seca (`Z4`, o `PZ4` para potencia, tras el fix de esta misma sesión).

## 4. Opciones (para que decida el coach — ninguna implementada)

1. **Añadir el % junto a la zona** en "Copiar bloques": `200m Z4 (94-105%
   CSS)`. Cambio acotado — reutiliza `DEFAULT_ZONE_DEFINITIONS`, ya probada
   y usada en el CSV — pero altera visualmente TODA la notación del catálogo
   (afecta también a lo que ve en la escalera, no solo lo que se copia).
2. **Mantener la zona en el catálogo/escalera** (así es su doctrina, no
   cambia) **pero generar el % SOLO al copiar** para TP — el catálogo se ve
   como siempre, el texto pegable sale con el número listo para teclear.
   Cambio más quirúrgico: solo toca `structureToTrainingPeaksLaps`, no la
   escalera.
3. **No tocar el %, dar la estructura del bloque más parecida a TP** en el
   texto copiado — separar visualmente warm-up/active/recovery/cool-down con
   la MISMA palabra que usa TP (ya lo hicimos para calentamiento/principal/
   vuelta a la calma esta sesión), para que la transcripción bloque-a-bloque
   sea más directa aunque la intensidad siga en zona.
4. **Combinación de 2 y 3.**

**Recomendación tentativa (no aplicada)**: la opción 2 dan mayor beneficio
por menor riesgo — no toca la escalera (la vara del coach), y hace el
"Copiar bloques" objetivamente más rápido de teclear en TP. Pero es una
decisión de producto/doctrina, no técnica: cambiar qué ve el coach al copiar
merece su OK explícito antes de tocar código.

## 5. Fuentes

- [Structured Workout Builder](https://help.trainingpeaks.com/hc/en-us/articles/235164967-Structured-Workout-Builder) — bloques, campos, drag-and-drop.
- [Structured Swim Workouts FAQ](https://help.trainingpeaks.com/hc/en-us/articles/9121983425421-Structured-Swim-Workouts-FAQ) — CSS, bloque Recovery en nado.
- [Structured Workout Builder FAQ](https://help.trainingpeaks.com/hc/en-us/articles/115003760832-Structured-Workout-Builder-FAQ)
- `docs/specs/trainingpeaks-export/formato.md` §2.3, §3.1, §3.2 (mismo repo, ya citaba estas mismas fuentes con más detalle del modelo de datos).
- Código propio: `lib/export/trainingpeaks.ts` (`resolveZoneLabel`, `DEFAULT_ZONE_DEFINITIONS`), `lib/workouts/trainingpeaks-format.ts` (`structureToTrainingPeaksLaps`).
