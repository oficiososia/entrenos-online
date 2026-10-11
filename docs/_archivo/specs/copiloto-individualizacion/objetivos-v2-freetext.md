# Objetivos por periodo v2: texto libre por disciplina

> Estado: rediseno. Sustituye el catalogo cerrado de 7 (engram #1132) y la fila `obj` unica de
> `mockup/index.html`. Ancla: `foundation.md`, `diseno.md` §2.2/2.5, `parametros-y-variables.md`.

## 0. Por que cambia

El catalogo cerrado (`z2dev`, `umbral`, `durabilidad`, `tecnica`, `vo2max`, `fuerza`, `taper`)
asigna un objetivo a todo el plan. Un coach puede querer, en el mismo mesociclo, "en carrera
tiradas largas de resistencia a la fatiga", "en bici subir el umbral" y "en nado solo mantener":
una etiqueta unica pierde esa granularidad. Solucion: texto libre interpretado por el modelo, por
disciplina, mismo precedente que la alta conversacional y el dictado de biblioteca
(`project_dictado_voz_biblioteca`). El catalogo sobrevive como chips de sugerencia, no como menu.

## 1. Modelo

Un objetivo de periodo es la tupla `{ discipline: swim|bike|run, week_range: [from,to], free_text }`.
El coach selecciona el rango de semanas (igual que hoy) y, por cada disciplina que quiera dirigir,
escribe una frase; puede rellenar 1, 2 o las 3, las vacias siguen el enfasis base de fase/metodologia.
Ejemplos: Carrera "trabajar resistencia a la fatiga con tiradas largas"; Bici "subir el umbral,
meter algo de VO2max"; Nado "tecnica y aerobico, nada de series duras".

El texto no es el dato final: es input de una propuesta (Modo B, tool en §5). El modelo recibe
texto + contexto del atleta (metodologia, fase, limitador, nivel, umbrales, evento, prioridad) +
`methodology_zone_templates[metodologia][fase]` como rango valido, y devuelve delta de zona +
volumen + foco de sesion con rationale citado. Ejemplo, Carrera sem 9-12: "Enfasis en durabilidad:
sube Z2 largo y bloques Z4-Z5 en fatiga [Maunder 2021, doi:10.1007/s40279-021-01459-0]. Confianza
MODERADA: sin protocolo estandarizado de decoupling." No es un vector fijo: se genera y fundamenta
por peticion, con las mismas citas y confianza del resto del motor (`[evidencia solida]` /
`[heuristica]`). El texto exacto mueve matices que un enum no captura.

**Aceptacion.** La propuesta aparece como card (`FotoProposalCard`) con Aplicar / Aplicar desde
semana X / Descartar; nunca se aplica sola. Si se descarta, el texto queda como nota y el enfasis
vuelve al valor anterior. Editar un objetivo aceptado regenera una propuesta nueva; para un numero
puntual se usa edicion directa de celda (Modo A), que crea un override que el objetivo ya no mueve.

## 2. Hibrido: chips de sugerencia, no menu cerrado

El catalogo de 7 se reconvierte en chips bajo el textarea de cada disciplina. Pulsar un chip inserta
la frase, editable antes de enviar; el backend nunca ve un id de chip, siempre la frase resultante.
Ejemplos de chips: Nado "tecnica y aerobico" / "series de umbral"; Bici "subir el umbral" / "meter
VO2max"; Carrera "resistencia a la fatiga, tiradas largas" / "velocidad y economia".

## 3. Contrato con el motor

`emphasis_weights[disciplina][zona][semana] = base_template[zona] x phase_sequence_factor[fase] x
recovery_factor[recovery_cycle_weeks] x dial_modifier[dial] + period_objective_delta[disciplina]
[zona][semana]` (el ultimo termino es NUEVO).

**Sustituye, no multiplica.** Si hay objetivo aceptado para una disciplina en una semana, su
`zone_weight_delta` sustituye el `phase_sequence_factor` de esa disciplina en ese tramo, no se
aplican ambos: el factor de fase es heuristica generica, pero una instruccion explicita del coach ya
es la lectura de fase para esa disciplina. Multiplicar ambos duplicaria el sesgo ("subir umbral" ya
sube Z4; si el factor de build tambien lo sube, se sale del rango de la metodologia). Disciplinas
sin objetivo en el rango siguen con `phase_sequence_factor` normal.

**Precedencia** (el objetivo ocupa el escalon del catalogo de 7): edicion manual de celda (Modo A) >
objetivo de periodo aceptado (Modo B, por disciplina) > dial global (`volume_vs_intensity`,
`progresion_base_vs_especifico`, `enfasis_limitador`) > default del motor.

Un objetivo aceptado no borra un override previo (P0.1): solo recalcula lo no editado. Si el coach
edito a mano la semana 10 de carrera y acepta un objetivo semanas 9-12, la semana 10 conserva su
valor (marca de override, P0.2) y 9/11/12 toman el objetivo.

**Invariantes (no se relajan):** suma de pesos de zona = 100% por disciplina/semana (delta
normalizado a suma 0); tope de HIT/semana siempre se respeta (si el texto pide mas de lo que cabe,
se recorta y el rationale lo dice: "limitado a 2 sesiones HIT/sem por tope de metodologia"); floor
de 2% por zona aunque el texto diga "nada de Z1". El objetivo no mueve fases ni redistribuye horas
entre disciplinas (eso sigue siendo `shape_foto_distribution`/`adjust_plan_volume`); solo mueve zona
y volumen dentro de la disciplina y el rango de semanas.

## 4. UI en la foto transpuesta

Hoy hay una fila `k:'obj'` global entre "Competicion" y "Plan por disciplina" (`mockup/index.html`,
`rows()` ~L437), badge de color por semana. Se elimina; cada bloque de disciplina (Nado, Bici,
Carrera, ya existen) gana su propia fila `Objetivo` justo antes de sus filas de horas/sesiones.

**Seleccion:** clic en fila de cabecera + shift/drag para rango de semanas (barra `objbar` con
conteo, igual que hoy). El panel "Asignar objetivo · sem 9-12" abre tres bloques, uno por
disciplina, cada uno con textarea + chips (§2), y Cancelar / Generar propuestas al pie. El coach
rellena los bloques que quiera; al enviar se lanza `set_period_objective` por disciplina en
paralelo, generando 1-3 `FotoProposalCard` con Aplicar / Aplicar desde semana X / Descartar.

**Chip en la fila Objetivo** cuando hay uno aceptado en esa semana: texto truncado (~18 car.),
`title`/popover con rationale, color por disciplina (nado=`--accent`, bici=`--green`,
carrera=`--amber`). Semanas sin objetivo muestran `--`. Clic reabre el panel para editar.

**Migracion del mockup:** `OBJ` pasa a `SUGGESTED_CHIPS` (texto plano) por disciplina. La fila
`k:'obj'` se sustituye por `natObj`/`bikObj`/`runObj` antes de `natH`/`bikH`/`runH`. El dato pasa de
`w.obj` (enum) a `w.objSwim`/`w.objBike`/`w.objRun`: `{text, rationale, color} | null`.

## 5. Tool: `set_period_objective`

```typescript
set_period_objective({
  discipline: 'swim'|'bike'|'run', week_range: { from: number; to: number },
  free_text: string, plan_id: string,   // free_text: 1-280 caracteres
}) => {
  proposal: {
    discipline, week_range,
    zone_weight_delta: Record<'z1'|...|'z8', number>,  // pp, suma=0
    volume_delta_pct: number, session_focus: string,    // slug UI, no enum del motor
    rationale: string, confidence: 'alta'|'moderada'|'baja',
    clipped: boolean, clip_reason?: string,
  },
  preview: { zone_before, zone_after: Record<string, number>, eco_delta, weeks_affected: number },
}
```

No aplica nada por si sola; devuelve `proposal` + `preview` para decision del coach (§1). Si ya hay
un objetivo aceptado que se solapa, la nueva llamada lo reemplaza en las semanas solapadas y el
preview avisa ("sustituye objetivo previo 'series de umbral' en sem 9-10"). El texto se persiste
siempre, aceptado o no.

Tabla nueva `period_objectives(plan_id, discipline, week_from, week_to, free_text,
zone_weight_delta jsonb, volume_delta_pct, rationale, confidence, status
proposed|accepted|discarded, created_at, accepted_at)`.

**Que NO cambia:** el motor sigue anclado a `methodology_zone_templates`; los diales globales siguen
aplicando donde no hay objetivo; Aplicar/Aplicar desde semana X/Descartar es igual al resto del
copiloto; la edicion manual de celda sigue el escalon mas alto de precedencia.
