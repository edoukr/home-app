import { addOrphanAction, dismissOrphanAction } from "./actions";

/** The question the app asks when no bank charge came for a receipt photo in 7 days. */
export function OrphanButtons({ id, total, store, back }: { id: string; total: string; store: string; back: string }) {
  return (
    <form className="orphan-buttons" data-testid="orphan-buttons">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="back" value={back} />
      <button type="submit" formAction={addOrphanAction} className="button" aria-label={`להוסיף הוצאה של ${total}: ${store}`}>
        להוסיף הוצאה של {total}
      </button>
      <button type="submit" formAction={dismissOrphanAction} className="button button-quiet" aria-label={`לא צריך: ${store}`}>
        לא צריך
      </button>
    </form>
  );
}
