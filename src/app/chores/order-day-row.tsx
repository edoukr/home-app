import { getDb } from "@/lib/db";
import { orderChoreMissing } from "@/lib/chores";
import { restoreOrderAction } from "./actions";

/** In the שירות "⋯" sheet, only after "הזמנת סופר" was deleted: a way to get the order day back. */
export async function OrderDayRow() {
  if (!(await orderChoreMissing(getDb()))) return null;
  return (
    <section className="sheet-group" aria-label="הזמנת סופר">
      <h3>הזמנת סופר</h3>
      <ul>
        <li>
          <form action={restoreOrderAction}>
            <button type="submit" className="sheet-row" aria-label="להחזיר את יום הזמנת סופר (ימי שני)" data-testid="restore-order">
              <span>
                יום הזמנת סופר
                <small>ימי שני</small>
              </span>
              <span aria-hidden="true">להחזיר</span>
            </button>
          </form>
        </li>
      </ul>
    </section>
  );
}
