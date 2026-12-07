import { LEVEL_LABEL, ltr } from "./export.ts";
import type { House } from "./model.ts";
import type { Recommendation, RoomSignal } from "./recommend.ts";
import type { PathModel } from "./signal.ts";

const dbm = (v: number) => ltr(`${Math.round(v)} dBm`);

/**
 * Plain Hebrew summary (Markdown): signal per room, weak spots, and where to
 * add access points, with the model's fit so the numbers can be trusted or not.
 */
export function buildReport(house: House, model: PathModel, rooms: RoomSignal[], recs: Recommendation[], target = -67): string {
  const name = new Map(house.rooms.map((r) => [r.id, r.name]));
  const lines: string[] = [];
  lines.push(`# קליטת Wi-Fi: ${house.name}`, "");
  lines.push(`יעד: ${dbm(target)} ומעלה בכל חדר (מספיק לשיחות וידאו וסטרימינג).`, "");

  lines.push("## לפי חדר", "", "| חדר | חציון | הכי חלש | מתחת ליעד | רמה |", "|---|---|---|---|---|");
  for (const r of rooms) {
    lines.push(`| ${r.name} | ${dbm(r.median)} | ${dbm(r.min)} | ${Math.round(r.weakShare * 100)}% | ${LEVEL_LABEL[r.level]} |`);
  }
  lines.push("");

  const weak = rooms.filter((r) => r.median < target);
  lines.push("## נקודות חלשות", "");
  if (!weak.length) lines.push("אין. כל החדרים מעל היעד.");
  for (const r of weak) {
    const kind = house.rooms.find((x) => x.id === r.room)!.kind;
    const why = kind === "safe-room" ? " קירות בטון מזוין חוסמים את רוב האות." : "";
    lines.push(`- **${r.name}**: חציון ${dbm(r.median)}, ${Math.round(r.weakShare * 100)}% מהחדר מתחת ליעד.${why}`);
  }
  lines.push("");

  lines.push("## המלצות", "");
  if (!recs.length) lines.push("אין צורך בנקודת גישה נוספת.");
  recs.forEach((r, i) => {
    const where = `(${r.position[0].toFixed(1)}, ${r.position[1].toFixed(1)}) מ'`;
    if (r.kind === "wired-ap") {
      lines.push(
        `${i + 1}. **נקודת גישה קווית ב${name.get(r.room)}** ${where}. כבל רשת מהראוטר (או נקודת רשת קיימת), נקודת גישה על התקרה או גבוה על הקיר. ` +
          `Mesh אלחוטי לא יעבוד כאן: הוא היה מקבל רק ${dbm(r.backhaul)} דרך הבטון. צפי: ${dbm(r.before)} ← ${dbm(r.after)}.`,
      );
    } else {
      lines.push(
        `${i + 1}. **יחידת Mesh ב${name.get(r.room)}** ${where}. האות מהרשת הקיימת שם ${dbm(r.backhaul)}, מספיק לחיבור בין היחידות. ` +
          `משפר ${r.fixedCells} משבצות; חציון באזורים החלשים ${dbm(r.before)} ← ${dbm(r.after)}.`,
      );
    }
  });
  lines.push("");

  lines.push("## עד כמה לסמוך על המספרים", "");
  lines.push(
    `המודל: אובדן לפי מרחק (מקדם ${model.n}) ועוד אובדן קבוע לכל קיר, מותאם ל-${house.samples.length} מדידות. ` +
      `סטייה ממוצעת: ${model.rmse.toFixed(1)} dB. ליד נקודות מדידה המפה צמודה למדידה; רחוק מהן זו הערכה.`,
  );
  return lines.join("\n") + "\n";
}
