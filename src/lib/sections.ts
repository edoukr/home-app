import type { Paint } from "./route-look";

export type Section = {
  slug: string;
  /** The room name: the title on the floor plan and the h1 of the room page. */
  title: string;
  /** Where the room's door leads. */
  href: string;
  /** Small line on the floor plan: what is inside. */
  holds: string;
  /** One line: what you'll do here. */
  purpose: string;
  /** Paint color token for the room. */
  paint: Paint;
  /** Shows the shared to-do list until the real section is built. */
  todo?: boolean;
};

/** The home is 4 rooms. Everything lives in one of them. */
export const SECTIONS: readonly Section[] = [
  {
    slug: "work",
    title: "משרד",
    href: "/expenses",
    holds: "הוצאות · תקציב · חשבונות",
    purpose: "רושמים הוצאה בכמה נגיעות ורואים לאן הכסף הולך.",
    paint: "ochre",
  },
  {
    slug: "kitchen",
    title: "מטבח",
    href: "/inventory",
    holds: "מלאי · קניות · ארוחות",
    purpose: "יודעים מה יש בבית, מה עומד להיגמר ואיפה קונים.",
    paint: "sage",
  },
  {
    slug: "service",
    title: "שירות",
    href: "/chores",
    holds: "מטלות · פרויקטים · ספר הבית",
    purpose: "מטלות הבית, פרויקטים ומה צריך תחזוקה.",
    paint: "rose",
  },
  {
    slug: "smart-home",
    title: "בית חכם",
    href: "/smart-home",
    holds: "מכשירים · תרחישים",
    purpose: "שולטים באורות, במזגנים ובתרחישים של הבית ממקום אחד.",
    paint: "lilac",
  },
];

export function findSection(slug: string): Section | undefined {
  return SECTIONS.find((s) => s.slug === slug);
}
