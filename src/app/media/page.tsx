import { BackLink } from "@/app/back-link";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { loadMedia, pageNow, TYPE_NAMES, type MediaView } from "@/lib/media";
import { safeFrom } from "@/lib/nav";
import { posterUrl } from "@/lib/tmdb";
import { requestAction } from "./actions";
import { Refresh } from "./refresh";

export const metadata = { title: "סרטים וסדרות" };

type Poster = { path: string | null; base: string | null };

function Cover({ path, base }: Poster) {
  const src = base ? posterUrl({ imageBase: base }, path) : null;
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img className="media-poster" src={src} alt="" width={46} height={69} loading="lazy" /> : <span className="media-poster" aria-hidden="true" />;
}

function Meta({ type, year }: { type: "movie" | "series"; year: number | null }) {
  return <small>{[TYPE_NAMES[type], year].filter(Boolean).join(" · ")}</small>;
}

function Results({ view, q }: { view: MediaView; q: string }) {
  if (view.search === "off") return <p className="media-note" data-testid="search-off">החיפוש עוד לא מחובר</p>;
  if (view.search === "error") return <p className="media-note" role="status">החיפוש לא הצליח. נסו שוב עוד רגע.</p>;
  if (view.search === "idle") return null;
  if (view.search.rows.length === 0) return <p className="media-note">לא נמצא כלום על &quot;{view.search.query}&quot;</p>;
  return (
    <ul className="ha-list" aria-label="תוצאות חיפוש" data-testid="results">
      {view.search.rows.map((r) => (
        <li key={`${r.type}-${r.tmdbId}`} className="ha-row media-row" data-testid="result">
          <Cover path={r.posterPath} base={view.imageBase} />
          <span className="ha-info">
            <strong>{r.title}</strong>
            <Meta type={r.type} year={r.year} />
          </span>
          {r.state === "have" && <span className="media-state">כבר יש</span>}
          {r.state === "requested" && <span className="media-state">ביקשתם</span>}
          {r.state === "can-request" && (
            <form action={requestAction}>
              <input type="hidden" name="q" value={q} />
              <input type="hidden" name="type" value={r.type} />
              <input type="hidden" name="tmdbId" value={r.tmdbId} />
              <input type="hidden" name="title" value={r.title} />
              <input type="hidden" name="year" value={r.year ?? ""} />
              <input type="hidden" name="posterPath" value={r.posterPath ?? ""} />
              <button type="submit" className="button media-ask" aria-label={`לבקש: ${r.title}`}>
                לבקש
              </button>
            </form>
          )}
        </li>
      ))}
    </ul>
  );
}

export default async function MediaPage(props: PageProps<"/media">) {
  await connection();
  const params = await props.searchParams;
  const from = safeFrom(params.from);
  const q = typeof params.q === "string" ? params.q.slice(0, 100) : "";
  const view = await loadMedia(getDb(), q, { now: pageNow(params.now) });

  return (
    <main>
      <BackLink href="/smart-home" from={from} />
      <header className="room-header" data-paint="lilac">
        <h1>סרטים וסדרות</h1>
        <p>מבקשים, ורואים מתי זה מוכן בטלוויזיה</p>
      </header>
      <Refresh />
      {view.offline && (
        <p className="media-note" role="status" data-testid="bridge-offline">
          {view.offline}
        </p>
      )}
      {params.bad && <p className="media-note" role="alert">הבקשה לא נשמרה. נסו שוב.</p>}
      <form method="get" className="media-search" role="search">
        <input type="search" name="q" defaultValue={q} placeholder="איזה סרט או סדרה?" aria-label="איזה סרט או סדרה?" enterKeyHint="search" />
        <button type="submit" className="button">
          חיפוש
        </button>
      </form>
      <Results view={view} q={q} />
      <section aria-labelledby="media-requests">
        <h2 className="section-title" id="media-requests">
          הבקשות שלנו
        </h2>
        {view.requests.length === 0 ? (
          <p className="media-note">עוד לא ביקשתם כלום</p>
        ) : (
          <ul className="ha-list" data-testid="requests">
            {view.requests.map((r) => (
              <li key={r.id} className="ha-row media-row" data-testid="request" data-status={r.status}>
                <Cover path={r.posterPath} base={view.imageBase} />
                <span className="ha-info">
                  <strong>{r.title}</strong>
                  <small>
                    {[TYPE_NAMES[r.type], r.year, r.when].filter(Boolean).join(" · ")}
                  </small>
                </span>
                <span className="media-state" data-testid="request-status">
                  {r.label}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
