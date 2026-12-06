/**
 * Una idea de la carga (`ejemplosDeHidratos`): «… y un vaso de zumo: ≈ 100 g de hidratos», con
 * «≈ 100 g de hidratos» sin partirse; desde la segunda, con su «o» delante. Una versión de antes
 * («(≈ 100 g)»), tal cual. La pintan la tabla del plan y la calculadora (mejora 5).
 * NACE AQUÍ (6-dic, pintor único): la pinta `informe-carrera.tsx` y la app del atleta la copia tal cual.
 */
export function IdeaDeHidratos({ idea, primera }: { idea: string; primera: boolean }) {
  const m = /^([\s\S]*): (≈ \d+ g de hidratos)$/u.exec(idea);
  return (
    <span data-idea="">
      {primera ? "" : "o "}
      {m ? (
        <>
          {m[1]}: <span style={{ display: "inline", whiteSpace: "nowrap" }}>{m[2]}</span>
        </>
      ) : (
        idea
      )}
    </span>
  );
}
