import { advanceStageAction } from "./actions";
import { CloseSheetButton } from "./close-sheet-button";
import { PendingButton } from "./pending-button";

/**
 * The one-tap stage button under the title. Finishing with open tasks or to-buy items asks first:
 * tick the open tasks, or leave it as it is. Unbought to-buy items are never counted as spent.
 * `from` is the stage the button was drawn for: a repeated tap does nothing (#1675).
 */
export function StageButton({ projectId, from, label, finishing, openText, hasTasks, hasBuys }: { projectId: string; from: string; label: string; finishing: boolean; openText: string; hasTasks: boolean; hasBuys: boolean }) {
  if (finishing && openText !== "") {
    return (
      <details className="stage-sheet" data-testid="stage-sheet">
        <summary className="button">{label}</summary>
        <p>{openText}</p>
        {hasBuys && <p data-testid="stage-sheet-money">מה שלא נקנה לא ייספר כהוצאה</p>}
        {hasTasks && (
          <form action={advanceStageAction}>
            <input type="hidden" name="id" value={projectId} />
            <input type="hidden" name="from" value={from} />
            <input type="hidden" name="markAll" value="true" />
            <PendingButton className="button">כן, לסיים ולסמן הכול</PendingButton>
          </form>
        )}
        <form action={advanceStageAction}>
          <input type="hidden" name="id" value={projectId} />
          <input type="hidden" name="from" value={from} />
          <PendingButton className="button button-quiet">{hasTasks ? "כן, לסיים בלי לסמן" : "כן, לסיים"}</PendingButton>
        </form>
        <CloseSheetButton label="לא, להשאיר" />
      </details>
    );
  }
  return (
    <form action={advanceStageAction} className="stage-form">
      <input type="hidden" name="id" value={projectId} />
      <input type="hidden" name="from" value={from} />
      <PendingButton className="button" testId="stage-button">{label}</PendingButton>
    </form>
  );
}
