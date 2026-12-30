import type { Db } from "@/lib/db";
import { countPending } from "@/lib/bank-inbox";
import { loadBudgets, totalBudget } from "@/lib/budgets";
import { formatShekel } from "@/lib/expense-month";
import { withFrom } from "@/lib/nav";
import { listItems } from "@/lib/inventory";
import { loadSettings } from "@/lib/settings";
import { cleanHidden, type HomeAction } from "@/lib/home-actions";
import { userName, type Payer, type User } from "@/lib/users";
import type { Store } from "@/lib/stores";
import { listAccounts, type GmailAccount } from "@/lib/gmail-accounts";
import { buildConnections, failText, fromText, loadRuns, settleGmail, type ConnectionLine } from "@/lib/sync-history";
import { accountLabel, type Source } from "@/lib/sync-log";

/** At most this many lines in "צריך טיפול". */
export const MAX_ATTENTION = 3;

export type Line = {
  key: string;
  /** Bold. */
  title: string;
  /** Short state. */
  text: string;
  /** "" when nobody here can act on it. */
  href: string;
  failed: boolean;
};

export type ManageView = {
  attention: Line[];
  /** House settings, each with its current value. */
  home: Line[];
  /** Logs: things to look up, not to fix. */
  logs: Line[];
};

export function pendingLine(count: number): string {
  return count === 1 ? "תנועה אחת מהבנק לאישור" : `${count} תנועות מהבנק לאישור`;
}

/** "₪3,800", or "לא הוגדר" when no category has a budget. */
export function budgetText(totalAgorot: number): string {
  return totalAgorot > 0 ? formatShekel(totalAgorot) : "לא הוגדר";
}

/** "מזהירה 3 ימים לפני" */
export function warnText(soonDays: number): string {
  return soonDays === 1 ? "מזהירה יום אחד לפני" : `מזהירה ${soonDays} ימים לפני`;
}

const CONNECTION_HREF: Record<Source, string> = { riseup: "/settings/riseup", gmail: "/settings/gmail" };

/** A failing connection as an attention line, or undefined when it works. */
export function attentionLine(c: ConnectionLine, me: string, now: Date): Line | undefined {
  if (!c.streak) return undefined;
  const since = fromText(c.streak.startIso, now);
  const base = { key: c.key, failed: true };
  if (c.source === "riseup" && c.streak.result === "expired" && me && c.account && c.account !== me) {
    const who = accountLabel(c.account);
    return { ...base, title: `רייזאפ של ${who}`, text: `צריך טוקן חדש · רק ${who} יכול לחדש`, href: "" };
  }
  if (c.source === "riseup" && c.streak.result === "expired") {
    return { ...base, title: "רייזאפ", text: "צריך טוקן חדש", href: CONNECTION_HREF.riseup };
  }
  if (c.source === "gmail" && c.streak.result === "expired") {
    const mine = c.account === me;
    return {
      ...base,
      title: mine ? "המייל שלך" : `המייל של ${accountLabel(c.account)}`,
      text: mine ? `מנותק ${since}` : `מנותק ${since} · רק ${accountLabel(c.account)} יכול לחבר`,
      href: mine ? CONNECTION_HREF.gmail : "",
    };
  }
  return { ...base, title: c.title, text: `${failText(c.source, c.streak.result)} ${since}`, href: "/settings/syncs" };
}

/** Everything ניהול shows, in the order it shows it. `me` is the viewer's first name. */
export async function loadManageView(db: Db, me: string, now: Date = new Date()): Promise<ManageView> {
  return buildManageView(await fetchManageData(db), me, now);
}

export type ManageData = {
  runs: Awaited<ReturnType<typeof loadRuns>>;
  pending: number;
  accounts: GmailAccount[];
  stores: Store[];
  settings: Awaited<ReturnType<typeof loadSettings>>;
  itemCount: number;
  budgets: Awaited<ReturnType<typeof loadBudgets>>;
};

/** One parallel read of everything ניהול shows (no use history: the item row is only a count). */
export async function fetchManageData(db: Db): Promise<ManageData> {
  const [runs, pending, accounts, stores, settings, items, budgets] = await Promise.all([
    loadRuns(db),
    countPending(db),
    listAccounts(db),
    db.repo<Store>("stores").list(),
    loadSettings(db),
    listItems(db),
    loadBudgets(db),
  ]);
  return { runs, pending, accounts, stores, settings, itemCount: items.length, budgets };
}

/** The viewer's shown name, the people list and the viewer's hidden home buttons, from one users read. */
export function peopleFrom(users: readonly User[], email: string): { me: string; people: Payer[]; hidden: HomeAction[] } {
  const sorted = [...users].sort((a, b) => a.id.localeCompare(b.id));
  const mine = sorted.find((u) => u.id === email);
  return {
    me: userName(mine ?? { id: email, name: "" }),
    people: sorted.map((u) => ({ email: u.id, name: userName(u) })),
    hidden: cleanHidden(mine?.homeHidden),
  };
}

/** "14 פריטים". */
export function itemsText(n: number): string {
  return n === 1 ? "פריט אחד" : `${n} פריטים`;
}

export function buildManageView(data: ManageData, me: string, now: Date): ManageView {
  const { runs, pending, accounts, stores, settings, itemCount, budgets } = data;
  const lines = settleGmail(buildConnections(runs, now), accounts, now);
  const attention: Line[] = [];
  if (pending > 0) {
    attention.push({ key: "inbox", title: pendingLine(pending), text: "", href: withFrom("/expenses/inbox", "/settings"), failed: false });
  }
  for (const c of lines) {
    const line = attentionLine(c, me, now);
    if (line) attention.push(line);
  }
  return {
    attention: attention.slice(0, MAX_ATTENTION),
    home: [
      { key: "stores", title: "מקומות קנייה", text: String(stores.length), href: withFrom("/settings/stores", "/settings"), failed: false },
      { key: "budgets", title: "תקציב חודשי", text: budgetText(totalBudget(budgets)), href: withFrom("/expenses/budgets", "/settings"), failed: false },
      { key: "shopping", title: "רשימת קניות", text: warnText(settings.soonDays), href: "/settings/shopping", failed: false },
      {
        key: "learned",
        title: "פריטים במלאי",
        text: itemsText(itemCount),
        href: "/settings/learned",
        failed: false,
      },
    ],
    logs: [
      { key: "audit", title: "פעולות", text: "", href: "/settings/audit", failed: false },
      { key: "syncs", title: "היסטוריית עדכונים", text: "", href: "/settings/syncs", failed: false },
      { key: "monitoring", title: "ניטור", text: "", href: "/settings/monitoring", failed: false },
    ],
  };
}
