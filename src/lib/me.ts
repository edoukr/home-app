// The personal page "שלי": one person's own photo, name, connections and home buttons.
// Everything here is about the signed-in person only. Nothing compares the two people (PRODUCT.md rules 3 and 4).

import type { Db } from "@/lib/db";
import { loadGmailView, type GmailView } from "@/lib/gmail-accounts";
import { cleanHidden, type HomeAction } from "@/lib/home-actions";
import type { Line } from "@/lib/manage";
import { claudeConnected } from "@/lib/mcp-connection";
import { loadRiseupAccount } from "@/lib/riseup-run";
import { ageText, buildConnections, failText, fromText, loadRuns, type ConnectionLine } from "@/lib/sync-history";
import { SOURCE_NAMES } from "@/lib/sync-log";
import { cleanTheme, type Theme } from "@/lib/theme";
import { firstName, type User } from "@/lib/users";

/** Hosts a profile photo may come from: Google account photos only. */
const PHOTO_HOST = /(^|\.)googleusercontent\.com$/;

/** The photo URL when it is an https Google account photo, else "" (show the letter instead). */
export function avatarUrl(image: string | null | undefined): string {
  try {
    const url = new URL(image ?? "");
    return url.protocol === "https:" && PHOTO_HOST.test(url.hostname) ? url.href : "";
  } catch {
    return "";
  }
}

/** The first letter of a name, for a person without a photo. */
export function initialOf(name: string): string {
  return Array.from(name.trim())[0]?.toUpperCase() ?? "";
}

/** The newest of these lines, or undefined. */
function newest(lines: readonly ConnectionLine[]): ConnectionLine | undefined {
  return [...lines].sort((a, b) => b.lastAt.localeCompare(a.lastAt))[0];
}

/** A connection line as a row on my page: no name in the title, it is mine. */
function rowOf(c: ConnectionLine, href: string, now: Date): Line {
  return {
    key: c.source,
    title: SOURCE_NAMES[c.source],
    text: c.streak ? `${failText(c.source, c.streak.result)} ${fromText(c.streak.startIso, now)}` : `עודכן ${ageText(c.lastAt, now)}`,
    href,
    failed: c.failed,
  };
}

const GMAIL_TEXT: Record<GmailView["state"], string> = {
  connected: "מחובר · עוד לא עודכן",
  reauth: "צריך לחבר מחדש",
  none: "לא מחובר",
};

export type MyConnectionsInput = {
  lines: readonly ConnectionLine[];
  email: string;
  /** RiseUp is set up for the house. */
  riseupOn: boolean;
  /** Email of the person who owns the house's RiseUp token. */
  riseupOwner: string;
  gmail: GmailView["state"];
  now: Date;
};

/**
 * My connections: RiseUp only when the house's token is mine (one account for the house), then my Gmail.
 * The other person's connections are never here; ניהול's "צריך טיפול" still says when theirs broke.
 */
export function myConnections({ lines, email, riseupOn, riseupOwner, gmail, now }: MyConnectionsInput): Line[] {
  const me = email.toLowerCase();
  const rows: Line[] = [];
  if (riseupOn && riseupOwner.toLowerCase() === me) {
    const line = newest(lines.filter((c) => c.source === "riseup"));
    rows.push(line ? rowOf(line, "/settings/riseup", now) : { key: "riseup", title: SOURCE_NAMES.riseup, text: "עוד לא עודכן", href: "/settings/riseup", failed: false });
  }
  const mail = lines.find((c) => c.source === "gmail" && c.owner?.toLowerCase() === me);
  rows.push(mail ? rowOf(mail, "/settings/gmail", now) : { key: "gmail", title: SOURCE_NAMES.gmail, text: GMAIL_TEXT[gmail], href: "/settings/gmail", failed: false });
  return rows;
}

export type MeView = {
  /** My shown name. */
  name: string;
  connections: Line[];
  hidden: HomeAction[];
  /** My saved look: light, dark or like the phone. */
  theme: Theme;
  /** My own Claude holds a working token (Claude connector). */
  claude: boolean;
};

/** Everything "שלי" shows, read in one parallel step. */
export async function loadMeView(db: Db, email: string, sessionName: string | null | undefined, riseupOn: boolean, now: Date = new Date()): Promise<MeView> {
  const [user, runs, gmail, riseup, claude] = await Promise.all([
    db.repo<User>("users").get(email),
    loadRuns(db),
    loadGmailView(db, email),
    riseupOn ? loadRiseupAccount(db) : { owner: "", name: "" },
    claudeConnected(db, email, now),
  ]);
  return {
    name: firstName(sessionName || user?.name, email, user?.displayName),
    connections: myConnections({ lines: buildConnections(runs, now), email, riseupOn, riseupOwner: riseup.owner, gmail: gmail.state, now }),
    hidden: cleanHidden(user?.homeHidden),
    theme: cleanTheme(user?.theme),
    claude,
  };
}
