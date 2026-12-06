import { advanceStageAction } from "./actions";

/**
 * The one-tap stage button under the title. Finishing with open tasks or to-buy items asks first:
 * tick everything, or leave it as it is (no delete).
 */
export function StageButton({ projectId, label, finishing, openText }: { projectId: string; label: string; finishing: boolean; openText: string }) {
  if (finishing && openText !== "") {
    return (
      <details className="stage-sheet" data-testid="stage-sheet">
        <summary className="button">{label}</summary>
        <p>{openText}</p>
        <form action={advanceStageAction}>
          <input type="hidden" name="id" value={projectId} />
          <input type="hidden" name="markAll" value="true" />
          <button type="submit" className="button">לסמן הכול כבוצע</button>
        </form>
        <form action={advanceStageAction}>
          <input type="hidden" name="id" value={projectId} />
          <button type="submit" className="text-button">להשאיר</button>
        </form>
      </details>
    );
  }
  return (
    <form action={advanceStageAction} className="stage-form">
      <input type="hidden" name="id" value={projectId} />
      <button type="submit" className="button" data-testid="stage-button">{label}</button>
    </form>
  );
}
