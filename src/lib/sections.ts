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
  paint: "ochre" | "sage" | "sky" | "rose";
  /** Shows the shared to-do list until the real section is built. */
  todo?: boolean;
};

/** The home is 4 rooms. Everything lives in one of them. */
export const SECTIONS: readonly Section[] = [
  {
    slug: "work",
    title: "משרד",
    href: "/expenses",
    holds: "הוצאות · תקציב · מגמות",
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
    slug: "workshop",
    title: "סדנה",
    href: "/projects",
    holds: "פרויקטים · בית חכם",
    purpose: "מתכננים פרויקטים לבית: משימות, מה לקנות ותמונות השראה.",
    paint: "sky",
  },
  {
    slug: "service",
    title: "שירות",
    href: "/chores",
    holds: "מטלות · תחזוקה",
    purpose: "מטלות הבית ומה צריך תחזוקה.",
    paint: "rose",
  },
];

/**
 * Not on the floor plan for now. To bring it back, move it into the plan
 * (inside סדנה) and give it a grid area in globals.css.
 */
const HIDDEN: readonly Section[] = [
  {
    slug: "smart-home",
    title: "בית חכם",
    href: "/smart-home",
    holds: "אורות · מזגנים · אוטומציות",
    purpose: "שולטים באורות, במזגנים ובאוטומציות של הבית ממקום אחד.",
    paint: "sky",
    todo: true,
  },
];

export function findSection(slug: string): Section | undefined {
  return [...SECTIONS, ...HIDDEN].find((s) => s.slug === slug);
}
