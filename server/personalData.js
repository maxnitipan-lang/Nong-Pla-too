// Personal details a visitor may type ("โทรกลับ 081-234-5678", a 13-digit ID card number, their
// own email) are not needed to answer a campus question, so they are masked before the
// question goes to the AI provider. The college's own phone, fax and email stay as they are.

import { COLLEGE_FACTS } from "../shared/collegeFacts.js";

const digitsOf = text => text.replace(/\D/g, "");
const COLLEGE_NUMBERS = new Set([COLLEGE_FACTS.phone, COLLEGE_FACTS.fax].map(digitsOf));

/** 13-digit Thai ID, with or without dashes/spaces (1-2345-67890-12-3). */
const ID_CARD = /(?<!\d)\d[\s-]?\d{4}[\s-]?\d{5}[\s-]?\d{2}[\s-]?\d(?!\d)/g;
/** Thai phone numbers: 0X-XXX-XXXX, 0XX-XXX-XXXX, +66 …, with dashes, dots or spaces. */
const PHONE = /(?<![\d])(?:\+66[\s-]?|0)\d{1,2}[\s.-]?\d{3}[\s.-]?\d{3,4}(?!\d)/g;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

/** The text with personal phone numbers, ID card numbers and emails replaced by a label. */
export function maskPersonal(text) {
  return String(text ?? "")
    .replace(ID_CARD, "[เลขบัตรประชาชน]")
    .replace(PHONE, match => (COLLEGE_NUMBERS.has(digitsOf(match)) ? match : "[เบอร์โทร]"))
    .replace(EMAIL, match => (match.toLowerCase() === COLLEGE_FACTS.email ? match : "[อีเมล]"));
}
