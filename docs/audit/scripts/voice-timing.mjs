// Voice option timings (database READ-ONLY, so no clip is saved). Uses 2 Gemini TTS calls.
// A: whole answer through Gemini TTS · B: first sentence only · D: a clip already stored in the database.
await import("./readonly-db.mjs");
const root = new URL("../../../", import.meta.url);
const { synthesizeSpeech } = await import(new URL("server/voice.js", root).href);
const { GREETING_PHRASE } = await import(new URL("shared/speechText.js", root).href);
const whole = "สาขาวิชาช่างยนต์อยู่ที่อาคาร 6 ฝั่งทิศเหนือของวิทยาลัยครับ ใกล้กับอาคารอิเล็กทรอนิกส์และโรงจอดรถ ถ้าอยากไป แตะดูเส้นทางบนแผนที่ได้เลยครับ";
const first = "อยู่อาคาร 6 ครับ";
const secs = (wav) => ((wav.length - 44) / (24000 * 2)).toFixed(1);
async function time(label, text) {
  const t = performance.now();
  try {
    const wav = await synthesizeSpeech(text);
    console.log(`${label}: ${Math.round(performance.now() - t)} ms to get ${secs(wav)} s of audio (${text.length} chars)`);
  } catch (e) { console.log(`${label}: failed after ${Math.round(performance.now() - t)} ms — ${e.message}`); }
}
await time("D stored clip (greeting, from database)", GREETING_PHRASE);
await time("A whole answer (Gemini TTS)", whole);
await time("B first sentence only (Gemini TTS)", first);
process.exit(0);
