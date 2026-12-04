// ESPEJO de entrenos-atleta/components/preparacion-carrera/idea-de-hidratos.tsx — idéntico. Nace en Nexo.
/**
 * Una idea de la carga (`ejemplosDeHidratos`): «… y un vaso de zumo: ≈ 100 g de hidratos», con
 * «≈ 100 g de hidratos» sin partirse; desde la segunda, con su «o» delante. Una versión de antes
 * («(≈ 100 g)»), tal cual. La pintan la tabla del plan y la calculadora (mejora 5).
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
