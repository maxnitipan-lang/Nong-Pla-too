// P3-4 (QA 19 Dec): where a program is, always in one form: "อาคาร X (ชื่อ)".
// The building number comes from the building's own data (its name, or the description written
// from the 2569 campus map, "อาคาร 6 · …"). A building with no number in its data keeps its
// short name: no number is made up.

const NUMBER = /^อาคาร\s*(\d+)/;

/** "อาคาร 6 (ช่างยนต์)", "อาคาร 11 (ตึก ICT)", "อาคาร 10"; "โรงอาหาร" when there is no number. */
export function placeLabel(b) {
  if (!b) return "";
  const name = String(b.name ?? "").trim();
  const short = String(b.shortName ?? "").trim();
  const named = name.match(/^อาคาร\s*(\d+)\s*\(([^)]+)\)$/);
  if (named) return `อาคาร ${named[1]} (${named[2].trim()})`;
  const number = (name.match(NUMBER) ?? String(b.description ?? "").trim().match(NUMBER))?.[1];
  if (!number) return short || name;
  // "อาคาร 4 / พาณิชยกรรม" → "พาณิชยกรรม"; "อาคาร 10" → nothing to add.
  const rest = short.replace(NUMBER, "").replace(/^\s*[/·]\s*/, "").trim();
  return rest ? `อาคาร ${number} (${rest})` : `อาคาร ${number}`;
}
