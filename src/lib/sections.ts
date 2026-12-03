export type Section = {
  slug: string;
  title: string;
  /** The room this section lives in on the floor plan. */
  room: string;
  /** One line: what you'll do here. */
  purpose: string;
  /** Paint color token for the room. */
  paint: "ochre" | "sage" | "sky" | "rose";
  /** Shows the shared to-do list until the real section is built. */
  todo?: boolean;
};

export const SECTIONS: readonly Section[] = [
  {
    slug: "expenses",
    title: "הוצאות",
    room: "משרד",
    purpose: "רושמים הוצאה בכמה נגיעות ורואים לאן הכסף הולך.",
    paint: "ochre",
  },
  {
    slug: "inventory",
    title: "מלאי",
    room: "מזווה",
    purpose: "יודעים מה יש בבית, מה עומד להיגמר ואיפה קונים.",
    paint: "sage",
    todo: true,
  },
  {
    slug: "projects",
    title: "פרויקטים",
    room: "סטודיו",
    purpose: "מתכננים פרויקטים לבית: משימות, מה לקנות ותמונות השראה.",
    paint: "sky",
    todo: true,
  },
  {
    slug: "smart-home",
    title: "בית חכם",
    room: "סלון",
    purpose: "שולטים באורות ובדוד ממקום אחד.",
    paint: "rose",
    todo: true,
  },
];

export function findSection(slug: string): Section | undefined {
  return SECTIONS.find((s) => s.slug === slug);
}
