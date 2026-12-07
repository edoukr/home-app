/** Shown at once while the month loads: the band and quiet blank rows. Flat paint, no spinner. */
export default function Loading() {
  return (
    <main className="month-screen" aria-busy="true" data-testid="expenses-loading">
      <header className="room-header" data-paint="ochre">
        <h1>חדר עבודה</h1>
      </header>
      <ul className="expense-list loading-rows" aria-hidden="true">
        {[0, 1, 2, 3, 4].map((i) => (
          <li key={i} className="loading-row" />
        ))}
      </ul>
    </main>
  );
}
