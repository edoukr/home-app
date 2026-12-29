import { advanceStageAction } from "./actions";
import { CloseSheetButton } from "./close-sheet-button";

/**
 * The one-tap stage button under the title. Finishing with open tasks or to-buy items asks first:
 * tick the open tasks, or leave it as it is. Unbought to-buy items are never counted as spent.
 */
export function StageButton({ projectId, label, finishing, openText, hasTasks, hasBuys }: { projectId: string; label: string; finishing: boolean; openText: string; hasTasks: boolean; hasBuys: boolean }) {
  if (finishing && openText !== "") {
    return (
      <details className="stage-sheet" data-testid="stage-sheet">
        <summary className="button">{label}</summary>
        <div className="stage-sheet-body">
          <p>{openText}</p>
          {hasBuys && <p data-testid="stage-sheet-money">מה שלא נקנה לא ייספר כהוצאה</p>}
          {hasTasks && (
            <form action={advanceStageAction}>
              <input type="hidden" name="id" value={projectId} />
              <input type="hidden" name="markAll" value="true" />
              <button type="submit" className="button">כן, לסיים ולסמן הכול</button>
            </form>
          )}
          <form action={advanceStageAction}>
            <input type="hidden" name="id" value={projectId} />
            <button type="submit" className="button button-quiet">{hasTasks ? "כן, לסיים בלי לסמן" : "כן, לסיים"}</button>
          </form>
          <CloseSheetButton label="לא, להשאיר" />
        </div>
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
