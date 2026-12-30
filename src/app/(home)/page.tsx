import { auth } from "@/auth";
import { withFrom } from "@/lib/nav";
import Link from "next/link";
import { after } from "next/server";
import { getDb, type Db } from "@/lib/db";
import { loadFirstNames, loadMyName, touchLastSeen } from "@/lib/users";
import { loadHomeInfo } from "@/lib/home-info";
import { loadAdminBadge } from "@/lib/admin";
import { countPending, pendingText } from "@/lib/bank-inbox";
import { riseupConfigured } from "@/lib/riseup";
import { HOME_MESSAGES, loadConnectLine, loadReconnectLine } from "@/lib/gmail-accounts";
import { loadHomePrefs } from "@/lib/home-actions";
import { dismissConnectLineAction } from "../gmail-prompt-actions";
import { FloorPlan } from "../floor-plan";
import { OneTimeNote } from "../one-time-note";
import { ReceiptPhoto } from "../capture/receipt-photo";
import { Avatar } from "../avatar";
import { ThemeSync } from "../theme-sync";

type Props = { searchParams: Promise<{ gmail?: string }> };

/** The reconnect line wins; the connect prompt only shows when there is nothing to reconnect. */
async function loadGmailLine(db: Db, email: string | null | undefined) {
  const reconnect = await loadReconnectLine(db, email);
  return { reconnect, connect: reconnect ? undefined : await loadConnectLine(db, email) };
}

async function loadAdminPart(db: Db, email: string) {
  const me = (await loadFirstNames(db, [email]))[email];
  return { badge: await loadAdminBadge(db, me) };
}

export default async function Home({ searchParams }: Props) {
  const session = await auth();
  const email = session?.user?.email;
  const db = getDb();
  // Nothing on screen needs it: write it after the page is sent.
  after(() => touchLastSeen(db, email));
  // Independent loads start together, so the page waits for the slowest one only.
  const [info, gmailLine, adminPart, pending, name, prefs, params] = await Promise.all([
    loadHomeInfo(db),
    loadGmailLine(db, email),
    email ? loadAdminPart(db, email) : { badge: [] },
    riseupConfigured() ? countPending(db) : 0,
    email ? loadMyName(db, email, session?.user?.name) : undefined,
    loadHomePrefs(db, email),
    searchParams,
  ]);
  const { reconnect, connect } = gmailLine;
  const badge = adminPart.badge;
  const message = HOME_MESSAGES[params.gmail ?? ""];
  const { hidden } = prefs;

  const show = (key: (typeof hidden)[number]) => !hidden.includes(key);

  return (
    <main>
      {email && <ThemeSync saved={prefs.theme} />}
      <div className="greeting-row">
        <h1 className="greeting" data-testid="home-greeting">{name ? `היי ${name}` : "היי"}</h1>
        {/* My own page: photo, name, connections, home buttons. */}
        <Link href="/me" className="greeting-me" aria-label="שלי" data-testid="home-me">
          <Avatar name={name ?? ""} image={session?.user?.image} />
        </Link>
      </div>
      {/* What needs you comes first, above the rooms. */}
      {pending > 0 && (
        <Link href="/expenses/inbox" className="inbox-strip" data-testid="home-inbox-strip">
          <span>{pendingText(pending)}</span>
          <span aria-hidden="true">←</span>
        </Link>
      )}
      {reconnect && (
        <p className="home-last" data-testid="gmail-reconnect">
          {reconnect.text} · <a href={reconnect.href} className="text-button">{reconnect.linkText} ←</a>
        </p>
      )}
      {connect && (
        <div className="home-last" data-testid="gmail-connect">
          <a href={connect.href} className="text-button">{connect.text} ←</a>
          {" · "}
          <form action={dismissConnectLineAction} style={{ display: "inline" }}>
            <button type="submit" className="text-button">{connect.dismissText}</button>
          </form>
        </div>
      )}
      {message && <OneTimeNote text={message} cleanPath="/" />}
      <FloorPlan info={info.rooms} meal={info.meal} />
      {hidden.length < 3 ? (
        <div className="home-quick" data-testid="home-quick">
          {show("expense") && <Link href={withFrom("/expenses/new", "/")} className="button">+ הוספת הוצאה</Link>}
          {show("shopping") && <Link href={withFrom("/inventory/shopping", "/")} className="button button-quiet">רשימת קניות</Link>}
          {show("receipt") && <ReceiptPhoto />}
        </div>
      ) : null}
      {info.lastExpenseParts && (
        <p className="home-last home-last-one" data-testid="last-expense">
          {"אחרונה: "}
          <bdi>{info.lastExpenseParts.name}</bdi> <bdi>{info.lastExpenseParts.amount}</bdi>
          {" · "}
          {info.lastExpenseParts.category && (
            <>
              <bdi>{info.lastExpenseParts.category}</bdi>
              {" · "}
            </>
          )}
          {info.lastExpenseParts.day}
        </p>
      )}
      <div className="home-footer">
        <span className="admin-links">
          <Link href="/settings" className="text-button">ניהול</Link>
          {badge.length > 0 && (
            <span data-testid="admin-badge" style={{ display: "contents" }}>
              {badge.map((b) => (
                <Link key={b.text} href={b.href} className="admin-badge">{b.text}</Link>
              ))}
            </span>
          )}
        </span>
      </div>
    </main>
  );
}
