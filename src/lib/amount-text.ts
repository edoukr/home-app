import { parseAmountToAgorot } from "@/lib/expenses";

const CURRENCY = /(?:₪|ש"ח|ש״ח|שח|ש'ח|שקלים|שקל|nis|ils)/gi;

/** An amount a model (or a person) wrote ("40", 40, "12,5", "₪40", "40 שקל") as shekels text, or "" when it is not a usable amount. */
export function amountText(value: unknown): string {
  const raw = typeof value === "number" ? String(value) : typeof value === "string" ? value.replace(CURRENCY, "").trim() : "";
  const agorot = parseAmountToAgorot(raw);
  if (agorot === undefined) return "";
  const shekels = agorot / 100;
  return Number.isInteger(shekels) ? String(shekels) : shekels.toFixed(2).replace(/0$/, "");
}
