// "คุณคือน้องปลาทูสาขาไหน?" — the department personality game on the departments page.
// 8 questions about you, then 3 "deep dive" questions between your top 4 departments,
// then (only when two are still neck and neck) one deciding question. The result is one of
// 16 departments, each with its own Nong Platoo picture in /mascots/departments/.
// Pure data + functions: the page keeps a small quiz object and asks quizStage() what to show.

/**
 * The 16 departments a player can be. `match` finds the department on the site (its name in the
 * building data); electronics and IT share one site department, so both open the same page.
 * dims: [ลงมือทำ −1 … +1 คิดวางแผน, เครื่องมือ −1 … +1 ผู้คน, ตามแบบแผน −1 … +1 สร้างสรรค์]
 */
export const QUIZ_DEPARTMENTS = {
  auto: { name: "ช่างยนต์", img: "automotive", color: "#e2574c", match: /ช่างยนต์/, nick: "นักซิ่งหัวใจช่าง",
    about: "คุณเป็นคนลงมือทำ ไม่กลัวมือเลอะ เห็นอะไรพังต้องขอลองซ่อมก่อน และรักรถเหมือนเพื่อนคนหนึ่ง",
    traits: ["ลงมือทำมากกว่าพูด", "แก้ปัญหาเฉพาะหน้าเก่ง", "อดทน ไม่ยอมแพ้ง่าย"], likes: ["รถยนต์ มอเตอร์ไซค์", "แต่งรถ ดัดแปลงของ", "เสียงเครื่องยนต์"],
    acts: ["ฟังเสียงเครื่องยนต์แล้วรู้ว่าเสียตรงไหน", "เปลี่ยนน้ำมันเครื่อง ดูแลรถเอง", "ดัดแปลงรถให้แรงและสวยขึ้น"],
    jobs: ["ช่างซ่อมรถยนต์", "ช่างศูนย์บริการ", "เปิดอู่ของตัวเอง"], dims: [-0.9, -0.7, -0.1] },
  mach: { name: "ช่างกลโรงงาน", img: "machine-shop", color: "#5b7083", match: /ช่างกลโรงงาน/, nick: "นักสร้างชิ้นงานเป๊ะระดับมิล",
    about: "คุณเป็นคนใจเย็น มีสมาธิ ชอบงานที่ต้องแม่นยำ และภูมิใจทุกครั้งที่ได้เห็นชิ้นงานที่ทำด้วยมือตัวเอง",
    traits: ["ละเอียด เป๊ะทุกมิลลิเมตร", "ใจเย็น สมาธิดี", "ภูมิใจในงานฝีมือ"], likes: ["เครื่องจักร", "ชิ้นส่วนโลหะ", "การวัดและคำนวณขนาด"],
    acts: ["กลึงเหล็กให้เป็นชิ้นส่วนเครื่องจักร", "ควบคุมเครื่อง CNC ให้ตัดชิ้นงานเอง", "วัดชิ้นงานให้แม่นระดับมิลลิเมตร"],
    jobs: ["ช่างกลโรงงาน", "ช่างควบคุมเครื่อง CNC", "ช่างโรงงานผลิตชิ้นส่วน"], dims: [-0.5, -0.9, -0.6] },
  weld: { name: "ช่างเชื่อมโลหะ", img: "welding", color: "#f07c22", match: /เชื่อม/, nick: "สายแกร่ง หัวใจเหล็ก",
    about: "คุณเป็นคนกล้า แข็งแกร่ง มือนิ่ง ชอบงานที่ท้าทายและได้สร้างของชิ้นใหญ่ที่แข็งแรงทนทาน",
    traits: ["กล้าและอดทน", "มือนิ่ง โฟกัสเก่ง", "ทำงานหนักได้"], likes: ["งานเหล็ก", "ประกายไฟ", "สร้างโครงสร้างใหญ่ ๆ"],
    acts: ["เชื่อมเหล็กทำโครงหลังคาหรือประตู", "ต่อเรือหรือสร้างโครงสร้างขนาดใหญ่", "ประดิษฐ์เฟอร์นิเจอร์เหล็กเท่ ๆ"],
    jobs: ["ช่างเชื่อม", "ช่างโครงสร้างเหล็ก", "ช่างในอู่ต่อเรือ"], dims: [-0.9, -0.8, 0] },
  elec: { name: "ไฟฟ้ากำลัง", img: "electrical", color: "#c99700", match: /ไฟฟ้ากำลัง/, nick: "ผู้พิทักษ์พลังงาน",
    about: "คุณเป็นคนรอบคอบ มีเหตุผล ทำอะไรต้องปลอดภัยไว้ก่อน และเป็นคนที่ทุกคนไว้ใจให้ดูแลเรื่องสำคัญ",
    traits: ["รอบคอบ ปลอดภัยไว้ก่อน", "คิดอย่างมีเหตุผล", "รับผิดชอบสูง"], likes: ["ไฟฟ้า พลังงาน", "ซ่อมเครื่องใช้ไฟฟ้า", "โซลาร์เซลล์"],
    acts: ["เดินสายไฟและติดตั้งปลั๊กในบ้าน", "ซ่อมพัดลม มอเตอร์ เครื่องใช้ไฟฟ้า", "ติดตั้งโซลาร์เซลล์บนหลังคา"],
    jobs: ["ช่างไฟฟ้า", "ช่างซ่อมบำรุงในโรงงาน", "ผู้รับเหมางานไฟฟ้า"], dims: [-0.3, -0.8, -0.5] },
  etro: { name: "อิเล็กทรอนิกส์", img: "electronics", color: "#16a085", match: /อิเล็กทรอนิกส์/, nick: "นักไขวงจรจิ๋ว",
    about: "คุณเป็นคนช่างสังเกต ชอบทดลอง ชอบรู้ว่าของรอบตัวทำงานได้ยังไง และอดทนกับงานชิ้นเล็กที่ต้องละเอียด",
    traits: ["ช่างสังเกต", "ชอบทดลองของใหม่", "อดทนกับงานละเอียด"], likes: ["วงจร แกดเจ็ต", "วิทยาศาสตร์", "ของเล่นไฮเทค"],
    acts: ["บัดกรีแผงวงจรให้ไฟ LED ติด", "ประกอบลำโพงหรือแกดเจ็ตเอง", "ซ่อมมือถือและอุปกรณ์อิเล็กฯ"],
    jobs: ["ช่างอิเล็กทรอนิกส์", "ช่างเทคนิคในโรงงาน", "ช่างซ่อมอุปกรณ์"], dims: [-0.2, -0.9, 0.1] },
  it: { name: "เทคโนโลยีสารสนเทศ", img: "it", color: "#2f6fe0", match: /เทคโนโลยีสารสนเทศ/, nick: "นักโค้ดสายครีเอท",
    about: "คุณเป็นคนคิดเป็นระบบ เรียนรู้ของใหม่เร็ว และชอบใช้ไอเดียกับเทคโนโลยีแก้ปัญหาให้ง่ายขึ้น",
    traits: ["คิดเป็นระบบ", "เรียนรู้ของใหม่เร็ว", "ชอบแก้ปัญหาด้วยไอเดีย"], likes: ["เขียนโปรแกรม", "แอป เว็บไซต์", "เทคโนโลยีใหม่ ๆ"],
    acts: ["เขียนโปรแกรมหรือสร้างเว็บไซต์", "ทำแอปหรือเกมเป็นของตัวเอง", "ดูแลระบบเครือข่ายและ Wi-Fi"],
    jobs: ["นักพัฒนาโปรแกรม", "นักพัฒนาเว็บ", "เจ้าหน้าที่ไอที"], dims: [0.6, -0.4, 0.6] },
  comp: { name: "เทคนิคคอมพิวเตอร์", img: "computer", color: "#7b4dff", match: /คอมพิวเตอร์/, nick: "หมอคอมประจำแก๊ง",
    about: "คุณเป็นคนที่เพื่อนเรียกหาเวลาคอมมีปัญหา คล่องมือ แก้ปัญหาไว และสนุกกับการอัปเกรดของให้แรงขึ้น",
    traits: ["ใจดี ชอบช่วยเพื่อน", "คล่องมือ", "แก้ปัญหาไว"], likes: ["ประกอบคอม", "เกมมิ่งเกียร์", "ฮาร์ดแวร์สเปกแรง"],
    acts: ["ประกอบคอมสเปกแรงด้วยตัวเอง", "ลงโปรแกรม แก้คอมค้างให้เพื่อน", "เดินสาย LAN ต่อเน็ตทั้งห้อง"],
    jobs: ["ช่างเทคนิคคอมพิวเตอร์", "ผู้ดูแลระบบเครือข่าย", "ไอทีซัพพอร์ต"], dims: [-0.2, -0.5, -0.1] },
  mech: { name: "เมคคาทรอนิกส์และหุ่นยนต์", img: "mechatronics", color: "#0b8bd9", match: /เมคคาทรอนิกส์|หุ่นยนต์/, nick: "นักประดิษฐ์แห่งอนาคต",
    about: "คุณเป็นคนชอบความท้าทาย ช่างฝัน และเก่งเรื่องเอาหลายอย่างมารวมกันจนกลายเป็นสิ่งประดิษฐ์ใหม่",
    traits: ["ชอบความท้าทาย", "ผสมผสานหลายศาสตร์เก่ง", "ช่างฝัน ช่างคิด"], likes: ["หุ่นยนต์", "ระบบอัตโนมัติ", "แข่งขันสิ่งประดิษฐ์"],
    acts: ["สร้างหุ่นยนต์ไปแข่งขัน", "เขียนโปรแกรมให้เครื่องจักรทำงานเอง", "ประกอบโดรนหรือรถบังคับ"],
    jobs: ["ช่างระบบอัตโนมัติ", "ช่างซ่อมบำรุงเครื่องจักร", "ผู้ควบคุมหุ่นยนต์ในโรงงาน"], dims: [0, -0.8, 0.6] },
  cons: { name: "ช่างก่อสร้าง", img: "construction", color: "#d98e04", match: /ก่อสร้าง/, nick: "ผู้สร้างเมือง",
    about: "คุณเป็นผู้นำโดยธรรมชาติ วางแผนเก่ง ไม่กลัวแดดไม่กลัวเหนื่อย และอยากเห็นสิ่งที่ตัวเองสร้างตั้งตระหง่าน",
    traits: ["เป็นผู้นำ", "วางแผนเก่ง", "ลุยงานกลางแจ้งได้"], likes: ["บ้าน อาคาร", "งานกลางแจ้ง", "ออกแบบพื้นที่"],
    acts: ["ควบคุมการสร้างบ้านทั้งหลัง", "ผสมปูน ก่ออิฐ ฉาบผนัง", "คำนวณวัสดุและราคาก่อสร้าง"],
    jobs: ["ช่างก่อสร้าง", "ผู้ควบคุมงาน", "ผู้รับเหมา"], dims: [-0.4, 0.1, -0.2] },
  draft: { name: "เขียนแบบเครื่องกล", img: "drafting", color: "#1f8a70", match: /เขียนแบบ/, nick: "นักออกแบบสายเป๊ะ",
    about: "คุณเป็นคนจินตนาการภาพ 3 มิติในหัวได้เก่ง มีหัวศิลปะผสมความแม่นยำ ชอบงานที่ทั้งสวยและใช้งานได้จริง",
    traits: ["จินตนาการภาพ 3 มิติเก่ง", "ละเอียดและแม่นยำ", "มีหัวศิลปะ"], likes: ["วาดรูป เขียนแบบ", "โปรแกรม CAD / 3D", "โมเดล"],
    acts: ["เขียนแบบชิ้นส่วนเครื่องจักร", "ออกแบบชิ้นงานด้วยโปรแกรม 3 มิติ", "ปริ้นต์ชิ้นงานด้วยเครื่องพิมพ์ 3D"],
    jobs: ["ช่างเขียนแบบ", "ผู้ช่วยวิศวกร", "นักออกแบบชิ้นส่วน"], dims: [0.5, -0.7, 0.3] },
  acc: { name: "การบัญชี", img: "accounting", color: "#2e7d4f", match: /บัญชี/, nick: "นักบริหารเงินตัวจริง",
    about: "คุณเป็นคนรอบคอบ ซื่อสัตย์ และเป็นระเบียบ เงินทุกบาทต้องรู้ว่าไปไหน ทุกคนไว้ใจให้ถือเงินกองกลาง",
    traits: ["รอบคอบ ไม่พลาดง่าย", "ซื่อสัตย์ ไว้ใจได้", "เป็นระเบียบ"], likes: ["ตัวเลข", "วางแผนการเงิน", "ความเรียบร้อย"],
    acts: ["ทำบัญชีรายรับรายจ่ายให้ร้านค้า", "คำนวณกำไร ขาดทุน และภาษี", "วางแผนเก็บเงินและลงทุน"],
    jobs: ["พนักงานบัญชี", "เจ้าหน้าที่การเงิน", "ผู้ช่วยผู้สอบบัญชี"], dims: [0.9, -0.1, -0.8] },
  mkt: { name: "การตลาดและธุรกิจค้าปลีก", img: "marketing", color: "#e0457b", match: /การตลาด|ค้าปลีก/, nick: "นักขายพลังบวก",
    about: "คุณเป็นคนพูดเก่ง มั่นใจ เข้าใจคน และมองเห็นโอกาสที่คนอื่นมองข้าม ไปที่ไหนก็มีเพื่อนใหม่",
    traits: ["พูดเก่ง มั่นใจ", "เข้าใจความต้องการของคน", "มองเห็นโอกาส"], likes: ["ค้าขาย", "เทรนด์ ช้อปปิ้ง", "พูดคุยกับผู้คน"],
    acts: ["ขายของให้ลูกค้าประทับใจจนกลับมาซื้อซ้ำ", "คิดโปรโมชั่นให้ร้านขายดี", "บริหารร้านค้าหรือมินิมาร์ทของตัวเอง"],
    jobs: ["พนักงานขาย", "ผู้จัดการร้าน", "เจ้าของธุรกิจ"], dims: [-0.2, 0.9, 0.5] },
  off: { name: "การจัดการสำนักงาน", img: "office", color: "#8e44ad", match: /จัดการสำนักงาน/, nick: "ผู้ประสานสิบทิศ",
    about: "คุณเป็นคนเป็นระเบียบ สื่อสารดี ใจเย็น และช่วยเหลือคนอื่นเสมอ เรื่องวุ่น ๆ ถ้าถึงมือคุณเป็นต้องเรียบร้อย",
    traits: ["เป็นระเบียบ", "สื่อสารดี", "ใจเย็น ชอบช่วยเหลือ"], likes: ["จัดการเอกสาร", "จัดงาน จัดกิจกรรม", "ต้อนรับผู้คน"],
    acts: ["จัดตารางนัดและเอกสารให้เป๊ะ", "ต้อนรับแขกและประสานงานทุกฝ่าย", "ใช้ Word, Excel ได้คล่องมือ"],
    jobs: ["เจ้าหน้าที่ธุรการ", "เลขานุการ", "พนักงานต้อนรับ"], dims: [0.6, 0.8, -0.6] },
  dig: { name: "เทคโนโลยีธุรกิจดิจิทัล", img: "digital-business", color: "#0092b0", match: /ธุรกิจดิจิทัล/, nick: "ครีเอเตอร์สายธุรกิจ",
    about: "คุณเป็นคนทันเทรนด์ ครีเอทีฟ และคิดแบบเจ้าของกิจการ อยากเปลี่ยนไอเดียกับโซเชียลให้กลายเป็นรายได้",
    traits: ["ทันเทรนด์", "ครีเอทีฟ", "คิดแบบเจ้าของกิจการ"], likes: ["โซเชียลมีเดีย", "ขายของออนไลน์", "ตัดต่อ ทำกราฟิก"],
    acts: ["ไลฟ์ขายของออนไลน์", "ทำคอนเทนต์และตัดต่อคลิปให้ปัง", "ออกแบบโพสต์และสร้างแบรนด์"],
    jobs: ["นักการตลาดดิจิทัล", "Content Creator", "เจ้าของร้านออนไลน์"], dims: [0.2, 0.5, 0.9] },
  home: { name: "คหกรรมศาสตร์", img: "home-economics", color: "#d9579a", match: /คหกรรม/, nick: "นักสร้างสรรค์สายฝีมือ",
    about: "คุณเป็นคนมีหัวศิลปะ ประณีต และอ่อนโยน ชอบเปลี่ยนของธรรมดาให้สวยน่ารักด้วยฝีมือของตัวเอง",
    traits: ["มีหัวศิลปะ", "ประณีต ใส่ใจรายละเอียด", "อ่อนโยน ใจดี"], likes: ["งานฝีมือ", "ตัดเย็บ แฟชั่น", "ตกแต่งให้สวย"],
    acts: ["ตัดเย็บเสื้อผ้าเป็นของตัวเอง", "จัดดอกไม้ ห่อของขวัญ", "ตกแต่งสถานที่จัดงานให้สวย"],
    jobs: ["ช่างตัดเย็บ", "นักจัดดอกไม้", "ผู้ประกอบการงานฝีมือ"], dims: [-0.6, 0.3, 0.8] },
  food: { name: "อาหารและโภชนาการ", img: "food", color: "#ef6c1f", match: /อาหาร/, nick: "เชฟหัวใจอร่อย",
    about: "คุณเป็นคนคล่องแคล่ว ช่างสังเกตเรื่องรสชาติ และมีความสุขที่สุดตอนเห็นคนอื่นกินอาหารฝีมือคุณอย่างอร่อย",
    traits: ["คล่องแคล่ว", "ช่างสังเกตเรื่องรสชาติ", "ชอบทำให้คนอื่นมีความสุข"], likes: ["ทำอาหาร", "เบเกอรี่ ขนม", "ชิมของอร่อย"],
    acts: ["ทำอาหารจานเด็ดเลี้ยงทุกคน", "อบขนมและเบเกอรี่", "เปิดร้านอาหารหรือคาเฟ่ของตัวเอง"],
    jobs: ["พ่อครัว แม่ครัว", "เจ้าของร้านอาหาร", "ฝ่ายอาหารโรงแรม"], dims: [-0.7, 0.6, 0.6] },
};
export const QUIZ_IDS = Object.keys(QUIZ_DEPARTMENTS);
export const QUIZ_AXES = [["ลงมือทำ", "คิดวางแผน"], ["เครื่องมือ", "ผู้คน"], ["ตามแบบแผน", "สร้างสรรค์"]];

/** Part 1. kind "S" = a situation, "D" = asked straight. Each answer adds points to departments. */
export const QUIZ_QUESTIONS = [
  { kind: "S", text: "วันหยุดว่าง ๆ คุณมักจะ...", answers: [
    ["รื้อของเก่ามาซ่อมหรือดัดแปลง", { auto: 2, mach: 1, weld: 1, etro: 1, elec: 1 }],
    ["เล่นคอม ลองแอปหรือเกมใหม่ ๆ", { it: 2, comp: 2, dig: 1 }],
    ["ทำอาหาร ทำขนม หรือประดิษฐ์ของ", { food: 2, home: 2 }],
    ["ไปเดินตลาด เดินห้าง คุยกับคน", { mkt: 2, off: 1 }],
    ["วาดรูป ต่อเลโก้ หรือต่อโมเดล", { draft: 2, cons: 1, mech: 1, home: 1 }],
    ["ดูคลิปรีวิว ทำคลิปลงโซเชียล", { dig: 2, mkt: 1 }] ] },
  { kind: "D", text: "วิชาที่คุณชอบที่สุด?", answers: [
    ["คณิตศาสตร์", { acc: 2, draft: 1, cons: 1, elec: 1 }], ["วิทยาศาสตร์", { etro: 2, elec: 1, mech: 1 }],
    ["คอมพิวเตอร์", { it: 2, comp: 2, dig: 1 }], ["ศิลปะ", { home: 2, draft: 1, dig: 1 }],
    ["การงานอาชีพ", { auto: 1, mach: 1, weld: 1, food: 1, cons: 1 }], ["ภาษา / สังคม", { off: 2, mkt: 2 }] ] },
  { kind: "S", text: "ไปเที่ยวกับเพื่อน คุณคือคนที่...", answers: [
    ["ขับรถ แบกของ ซ่อมทุกอย่างที่พัง", { auto: 2, weld: 1, mach: 1 }], ["วางแผนเส้นทาง เก็บเงินกองกลาง", { acc: 2, off: 2 }],
    ["หาร้านเด็ด ทำอาหารให้ทุกคน", { food: 2 }], ["ถ่ายรูป ตัดคลิปลงโซเชียล", { dig: 2, it: 1 }],
    ["ต่อราคา ชวนคนแปลกหน้าคุย", { mkt: 2 }], ["ดูแลเน็ต มือถือ แบตสำรองของทุกคน", { comp: 2, etro: 1, elec: 1 }] ] },
  { kind: "S", text: "พัดลมที่บ้านไม่หมุน คุณจะ...", answers: [
    ["เปิดฝาดูมอเตอร์กับสายไฟเลย", { elec: 2, etro: 1, mech: 1 }], ["หาคลิปในเน็ตแล้วซ่อมตาม", { comp: 1, it: 1, etro: 1 }],
    ["ยกไปร้านซ่อม ต่อราคาให้ถูก", { mkt: 1, acc: 1 }], ["เอาชิ้นส่วนไปดัดแปลงเป็นของใหม่", { home: 1, mech: 1, weld: 1, draft: 1 }] ] },
  { kind: "D", text: "คุณชอบทำงานกับอะไรมากที่สุด?", answers: [
    ["เครื่องยนต์ รถ", { auto: 3 }], ["เหล็ก เครื่องจักร", { mach: 2, weld: 2 }],
    ["ไฟฟ้า วงจร", { elec: 2, etro: 2 }], ["คอม โปรแกรม หุ่นยนต์", { it: 2, comp: 2, mech: 2 }],
    ["บ้าน อาคาร แบบแปลน", { cons: 2, draft: 2 }], ["ตัวเลข เงิน เอกสาร", { acc: 2, off: 2 }],
    ["ลูกค้า โซเชียล การขาย", { mkt: 2, dig: 2 }], ["อาหาร ผ้า งานฝีมือ", { food: 2, home: 2 }] ] },
  { kind: "S", text: "ทำงานกลุ่ม คุณมักได้หน้าที่...", answers: [
    ["ลงมือทำชิ้นงานจริง", { mach: 1, weld: 1, auto: 1, mech: 1, cons: 1 }], ["ทำสไลด์ กราฟิก ตัดคลิป", { dig: 2, it: 1, draft: 1 }],
    ["คุมงบ จดรายรับรายจ่าย", { acc: 2 }], ["จัดตาราง แบ่งงาน ตามงาน", { off: 2, cons: 1 }],
    ["ออกไปพรีเซนต์ ขายไอเดีย", { mkt: 2 }], ["ตกแต่งงานให้สวย ทำของว่างเลี้ยงทีม", { home: 2, food: 1 }] ] },
  { kind: "S", text: "ได้เงินรางวัล 10,000 บาท คุณจะ...", answers: [
    ["แต่งรถ ซื้ออะไหล่", { auto: 2 }], ["ซื้อเครื่องมือช่างดี ๆ สักชุด", { weld: 1, mach: 1, cons: 1, elec: 1 }],
    ["อัปเกรดคอม ซื้ออุปกรณ์ไอที", { comp: 2, it: 1, etro: 1, mech: 1 }], ["เก็บออมไว้ก่อน", { acc: 2, off: 1 }],
    ["ลงทุนขายของออนไลน์", { dig: 2, mkt: 1 }], ["ซื้อเตาอบหรือจักรเย็บผ้า", { food: 1, home: 1 }] ] },
  { kind: "D", text: "อนาคตอยากทำงานที่ไหน?", answers: [
    ["อู่ซ่อม หรือโรงงาน", { auto: 1, mach: 1, weld: 1, elec: 1, mech: 1, etro: 1 }], ["ไซต์ก่อสร้าง / ห้องออกแบบ", { cons: 2, draft: 2 }],
    ["บริษัทไอที หรือทำงานที่บ้าน", { it: 2, comp: 1, dig: 1 }], ["ออฟฟิศ ธนาคาร", { acc: 2, off: 2 }],
    ["ร้านค้า ห้าง ธุรกิจของตัวเอง", { mkt: 2, dig: 1 }], ["ร้านอาหาร โรงแรม ห้องเสื้อ", { food: 2, home: 2 }] ] },
];

/** Part 2: one question per round; the answers are the finalists' `acts[round]`. */
export const QUIZ_DEEP_PROMPTS = ["ถ้าได้ลองทำจริง ๆ 1 วัน อยากทำอะไรที่สุด?", "งานไหนที่ทำแล้วคุณน่าจะภูมิใจที่สุด?", "ข้อไหนฟังแล้วตื่นเต้นที่สุด?"];
export const QUIZ_FINALISTS = 4;
export const QUIZ_TOTAL = QUIZ_QUESTIONS.length + QUIZ_DEEP_PROMPTS.length;

const DEEP_POINTS = 0.35; // one deep-dive pick ≈ a third of a perfect part 1
const TIE_POINTS = 0.2;
const TIE_GAP = 0.1; // closer than this after part 2 → ask the deciding question

// The most part 1 can give each department, so ones with fewer options aren't disadvantaged.
const MAX = Object.fromEntries(
  QUIZ_IDS.map((id) => [id, QUIZ_QUESTIONS.reduce((s, q) => s + Math.max(0, ...q.answers.map(([, w]) => w[id] ?? 0)), 0)]),
);

/** A fresh game. `seed` only changes the order the deep-dive answers are shown in. */
export const newQuiz = (seed = Math.floor(Math.random() * 1000)) => ({ picks: [], deep: [], tie: null, seed });

/** Every department with its score (0…≈2), best first. */
export function quizScores(quiz, { withBonus = true } = {}) {
  const raw = Object.fromEntries(QUIZ_IDS.map((id) => [id, 0]));
  quiz.picks.forEach((pick, i) => {
    for (const [id, w] of Object.entries(QUIZ_QUESTIONS[i]?.answers[pick]?.[1] ?? {})) raw[id] += w;
  });
  const bonus = Object.fromEntries(QUIZ_IDS.map((id) => [id, 0]));
  if (withBonus) {
    for (const id of quiz.deep) bonus[id] += DEEP_POINTS;
    if (quiz.tie) bonus[quiz.tie] += TIE_POINTS;
  }
  return QUIZ_IDS.map((id) => [id, raw[id] / MAX[id] + bonus[id]]).sort((a, b) => b[1] - a[1] || QUIZ_IDS.indexOf(a[0]) - QUIZ_IDS.indexOf(b[0]));
}

/** The four departments still in the running after part 1. */
export const quizFinalists = (quiz) => quizScores(quiz, { withBonus: false }).slice(0, QUIZ_FINALISTS).map(([id]) => id);

/** Where the player is: a part 1 question, a deep-dive round, the deciding question, or the result. */
export function quizStage(quiz) {
  const n = quiz.picks.length;
  if (n < QUIZ_QUESTIONS.length) return { kind: "question", step: n, question: QUIZ_QUESTIONS[n] };
  const finalists = quizFinalists(quiz);
  const round = quiz.deep.length;
  if (round < QUIZ_DEEP_PROMPTS.length) {
    const order = finalists.map((_, i) => finalists[(i + quiz.seed + round) % finalists.length]);
    return { kind: "deep", step: n + round, round, prompt: QUIZ_DEEP_PROMPTS[round], finalists, options: order.map((id) => [id, QUIZ_DEPARTMENTS[id].acts[round]]) };
  }
  const scores = quizScores(quiz);
  if (!quiz.tie && scores[0][1] - scores[1][1] < TIE_GAP) {
    const pair = [scores[0][0], scores[1][0]];
    return { kind: "tie", step: QUIZ_TOTAL, pair: quiz.seed % 2 ? pair.reverse() : pair };
  }
  return { kind: "result", step: QUIZ_TOTAL, id: scores[0][0], second: scores[1][0], style: quizStyle(scores) };
}

/** The player's answer to the current stage (an answer index for part 1, a department id otherwise). */
export function quizAnswer(quiz, value) {
  const stage = quizStage(quiz);
  if (stage.kind === "question") return { ...quiz, picks: [...quiz.picks, Number(value)] };
  if (stage.kind === "deep" && stage.finalists.includes(value)) return { ...quiz, deep: [...quiz.deep, value] };
  if (stage.kind === "tie" && stage.pair.includes(value)) return { ...quiz, tie: value };
  return quiz;
}

/** One step back. */
export function quizBack(quiz) {
  if (quiz.tie) return { ...quiz, tie: null };
  if (quiz.deep.length) return { ...quiz, deep: quiz.deep.slice(0, -1) };
  return { ...quiz, picks: quiz.picks.slice(0, -1) };
}

/** The three style bars (−1…+1), from the top three departments weighted by score. */
export function quizStyle(scores) {
  const top = scores.slice(0, 3);
  const sum = top.reduce((s, [, v]) => s + v, 0) || 1;
  return [0, 1, 2].map((axis) => top.reduce((s, [id, v]) => s + QUIZ_DEPARTMENTS[id].dims[axis] * v, 0) / sum);
}

/** The picture of a department (`small` = the 256 px thumbnail). */
export const quizImage = (id, small = false) => `/mascots/departments/${small ? "small/" : ""}${QUIZ_DEPARTMENTS[id].img}.webp`;

/** Index of the site department (from the building data) a quiz department stands for, or -1. */
export const quizEntryIndex = (entries, id) => entries.findIndex((e) => QUIZ_DEPARTMENTS[id].match.test(e.department?.name ?? ""));

/** A finished result as a short code for links and QR codes ("off.acc.12.-40.5": department, runner-up, style ×100). */
export const quizResultCode = (result) => [result.id, result.second, ...result.style.map((v) => Math.round(v * 100))].join(".");

/** Read a result code back; null if it is not one (so a bad link just opens the departments page). */
export function parseQuizResult(code) {
  const [id, second, ...nums] = String(code ?? "").split(".");
  const known = (key) => Object.hasOwn(QUIZ_DEPARTMENTS, key);
  if (!known(id) || !known(second) || id === second || nums.length !== 3) return null;
  const style = nums.map((n) => (/^-?\d{1,3}$/.test(n) ? Math.max(-1, Math.min(1, Number(n) / 100)) : NaN));
  if (style.some(Number.isNaN)) return null;
  return { kind: "result", step: QUIZ_TOTAL, id, second, style };
}
