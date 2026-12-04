// General information about each field of study, shown on the departments page when the admin
// hasn't written its own description yet. It describes the subject (what students learn, where
// graduates work) — not facts about this college. Matched by the department's name.

/** Groups for the filter chips on the departments page. */
export const DEPARTMENT_GROUPS = [
  { id: "industry", label: "ช่างอุตสาหกรรม", accent: "#e8863f" },
  { id: "business", label: "พาณิชยกรรม / ธุรกิจ", accent: "#2f7fc1" },
  { id: "home", label: "คหกรรม / อาหาร", accent: "#c0892b" },
];

/** "Help me choose" quiz: what the visitor likes, and how they like to work. */
export const DEPARTMENT_QUIZ = [
  {
    question: "ชอบทำอะไรมากที่สุด?",
    key: "tag",
    options: [
      { id: "machine", icon: "wrench", label: "ซ่อม ประกอบเครื่องยนต์ / เครื่องจักร" },
      { id: "electric", icon: "bolt", label: "ไฟฟ้า และอิเล็กทรอนิกส์" },
      { id: "computer", icon: "laptop", label: "คอมพิวเตอร์ และเขียนโปรแกรม" },
      { id: "build", icon: "hardhat", label: "ก่อสร้าง และเขียนแบบ" },
      { id: "business", icon: "chart", label: "ตัวเลข การเงิน ค้าขาย" },
      { id: "office", icon: "folder", label: "งานเอกสาร และงานบริการ" },
      { id: "cook", icon: "chef", label: "ทำอาหาร ขนม งานฝีมือ" },
      { id: "creative", icon: "palette", label: "ออกแบบ และทำสื่อ" },
    ],
  },
  {
    question: "อยากทำงานแบบไหน?",
    key: "style",
    options: [
      { id: "hands", icon: "hammer", label: "ลงมือทำ ได้จับเครื่องมือจริง" },
      { id: "screen", icon: "monitor", label: "ทำงานกับคอมพิวเตอร์" },
      { id: "people", icon: "users", label: "พบปะ พูดคุยกับผู้คน" },
    ],
  },
  {
    question: "ตอนเรียน ชอบวิชาไหนที่สุด?",
    key: "subject",
    options: [
      { id: "math", icon: "calculator", label: "คณิตศาสตร์", tags: ["business", "electric", "build"] },
      { id: "science", icon: "flask", label: "วิทยาศาสตร์", tags: ["electric", "machine", "computer"] },
      { id: "computer", icon: "keyboard", label: "คอมพิวเตอร์", tags: ["computer", "creative"] },
      { id: "art", icon: "brush", label: "ศิลปะ", tags: ["creative", "build", "cook"] },
      { id: "work", icon: "hammer", label: "การงานอาชีพ", tags: ["machine", "build", "cook"] },
      { id: "language", icon: "message", label: "ภาษา และสังคม", tags: ["office", "business"] },
    ],
  },
  {
    question: "อนาคตอยากทำงานที่ไหน?",
    key: "place",
    options: [
      { id: "factory", icon: "factory", label: "โรงงาน / อู่ซ่อม", tags: ["machine", "electric"] },
      { id: "site", icon: "hardhat", label: "ไซต์ก่อสร้าง / งานออกแบบอาคาร", tags: ["build"] },
      { id: "office", icon: "building", label: "ออฟฟิศ / บริษัท", tags: ["office", "business"] },
      { id: "tech", icon: "rocket", label: "บริษัทไอที / เทคโนโลยี", tags: ["computer", "electric"] },
      { id: "food", icon: "utensils", label: "ร้านอาหาร / โรงแรม", tags: ["cook"] },
      { id: "own", icon: "bag", label: "เปิดกิจการ / ขายออนไลน์", tags: ["business", "creative", "cook"] },
    ],
  },
  {
    question: "เพื่อน ๆ บอกว่าคุณเป็นคนแบบไหน?",
    key: "trait",
    options: [
      { id: "fixer", icon: "puzzle", label: "ชอบแก้ปัญหา ซ่อมของเก่ง", tags: ["machine", "electric", "computer"] },
      { id: "careful", icon: "ruler", label: "ละเอียด รอบคอบ เป๊ะ", tags: ["business", "build", "office"] },
      { id: "creative", icon: "bulb", label: "ช่างคิด มีไอเดียใหม่ ๆ", tags: ["creative", "cook", "computer"] },
      { id: "social", icon: "smile", label: "เข้ากับคนง่าย ชอบช่วยเหลือ", tags: ["office", "business"], style: "people" },
    ],
  },
];

/**
 * Departments that best fit the quiz answers, best first (at most `limit`), each with `match`
 * (0–100 %). What you like most (question 1) counts most; the way you like to work counts next;
 * every other answer adds a little when it fits the department.
 */
export function suggestDepartments(departments, answers, limit = 3) {
  const optionOf = (q) => q.options.find((o) => o.id === answers[q.key]);
  let max = 0;
  const weights = [];
  for (const q of DEPARTMENT_QUIZ) {
    const o = optionOf(q);
    if (!o) continue;
    const w = q.key === "tag" ? 4 : q.key === "style" ? 2 : 1;
    weights.push([q, o, w]);
    max += w + (o.style ? 1 : 0);
  }
  return departments
    .map((entry) => {
      const d = entry.department ?? entry;
      let score = 0;
      for (const [q, o, w] of weights) {
        if (q.key === "style") score += d.style === o.id ? w : 0;
        else if ((o.tags ?? [o.id]).some((t) => d.tags?.includes(t))) score += w;
        if (o.style && d.style === o.style) score += 1;
      }
      return { entry, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => ({ ...x.entry, match: Math.round((100 * x.score) / Math.max(1, max)) }));
}

const INFO = [
  {
    match: /ช่างยนต์/,
    // Official programme names (www.sstc.ac.th/data_1545, 14 พ.ค. 2567)
    programmes: { "ปวช.": ["ช่างยนต์"], "ปวส.": ["เทคนิคเครื่องกล"] },
    careerGroup: "เครื่องกลและยานยนต์",
    logo: "/images/departments/automotive.jpg",
    icon: "car",
    group: "industry",
    tags: ["machine"],
    style: "hands",
    description: "เรียนเรื่องเครื่องยนต์ ระบบส่งกำลัง ระบบไฟฟ้ารถยนต์ และการตรวจซ่อมบำรุงรถยนต์ ฝึกปฏิบัติกับเครื่องยนต์และเครื่องมือจริง",
    skills: ["ตรวจซ่อมเครื่องยนต์", "ระบบไฟฟ้ารถยนต์", "บำรุงรักษารถยนต์"],
    careers: ["ช่างซ่อมรถยนต์", "ช่างเทคนิคศูนย์บริการ", "เปิดอู่ซ่อมรถของตัวเอง"],
  },
  {
    match: /อิเล็กทรอนิกส์|เทคโนโลยีสารสนเทศ/,
    // Official programme names (www.sstc.ac.th/data_1545, 14 พ.ค. 2567)
    programmes: { "ปวช.": ["อิเล็กทรอนิกส์","เทคโนโลยีสารสนเทศ"], "ปวส.": ["เทคโนโลยีอิเล็กทรอนิกส์","เทคโนโลยีสารสนเทศ","เทคโนโลยีการสื่อสารโทรคมนาคม"] },
    careerGroup: "พลังงานไฟฟ้าและอิเล็กทรอนิกส์ / ซอฟต์แวร์และการประยุกต์",
    logo: "/images/departments/electronics.jpg",
    icon: "plug",
    group: "industry",
    tags: ["electric","computer"],
    style: "hands",
    description: "มี 2 แนว: อิเล็กทรอนิกส์ เรียนวงจร ไมโครคอนโทรลเลอร์ ประกอบและซ่อมอุปกรณ์อิเล็กทรอนิกส์ · เทคโนโลยีสารสนเทศ (IT) เรียนเขียนโปรแกรม ระบบเครือข่าย ฐานข้อมูล และเว็บไซต์",
    skills: ["ประกอบและซ่อมวงจร", "เขียนโปรแกรมควบคุม", "ติดตั้งระบบเครือข่าย"],
    careers: ["ช่างอิเล็กทรอนิกส์", "เจ้าหน้าที่ไอที", "ช่างเทคนิคในโรงงาน"],
  },
  {
    match: /คอมพิวเตอร์/,
    // Official programme names (www.sstc.ac.th/data_1545, 14 พ.ค. 2567)
    programmes: { "ปวช.": ["ช่างเทคนิคคอมพิวเตอร์"], "ปวส.": ["เทคนิคคอมพิวเตอร์"] },
    careerGroup: "ฮาร์ดแวร์",
    logo: "/images/departments/computer-technician.jpg",
    icon: "laptop",
    group: "industry",
    tags: ["computer"],
    style: "screen",
    description: "เรียนฮาร์ดแวร์คอมพิวเตอร์ ระบบปฏิบัติการ เครือข่าย และการเขียนโปรแกรม ฝึกประกอบ ติดตั้ง และดูแลระบบคอมพิวเตอร์",
    skills: ["ประกอบและซ่อมคอมพิวเตอร์", "ดูแลระบบเครือข่าย", "เขียนโปรแกรม"],
    careers: ["ช่างเทคนิคคอมพิวเตอร์", "ผู้ดูแลระบบเครือข่าย", "นักพัฒนาโปรแกรม"],
  },
  {
    match: /ไฟฟ้ากำลัง/,
    // Official programme names (www.sstc.ac.th/data_1545, 14 พ.ค. 2567)
    programmes: { "ปวช.": ["ช่างไฟฟ้า"], "ปวส.": ["ไฟฟ้า"] },
    careerGroup: "พลังงานไฟฟ้าและอิเล็กทรอนิกส์",
    logo: "/images/departments/electrical-power.jpg",
    icon: "bolt",
    group: "industry",
    tags: ["electric"],
    style: "hands",
    description: "เรียนการเดินสายไฟฟ้าในอาคาร มอเตอร์ เครื่องกลไฟฟ้า และระบบควบคุมไฟฟ้า เน้นความปลอดภัยในการทำงานกับไฟฟ้า",
    skills: ["ติดตั้งไฟฟ้าในอาคาร", "ซ่อมมอเตอร์และเครื่องใช้ไฟฟ้า", "ระบบควบคุมไฟฟ้า"],
    careers: ["ช่างไฟฟ้า", "ช่างซ่อมบำรุงในโรงงาน", "ผู้รับเหมางานไฟฟ้า"],
  },
  {
    match: /เชื่อมโลหะ/,
    // Official programme names (www.sstc.ac.th/data_1545, 14 พ.ค. 2567)
    programmes: { "ปวช.": ["ช่างเชื่อมโลหะ"], "ปวส.": [] },
    careerGroup: "อุตสาหกรรมการผลิต",
    logo: "/images/departments/welding.jpg",
    icon: "flame",
    group: "industry",
    tags: ["machine","build"],
    style: "hands",
    description: "เรียนงานเชื่อมไฟฟ้า เชื่อมแก๊ส และงานโลหะแผ่น ฝึกอ่านแบบและขึ้นรูปชิ้นงานโลหะ",
    skills: ["เชื่อมไฟฟ้าและแก๊ส", "อ่านแบบงานโลหะ", "ขึ้นรูปโลหะแผ่น"],
    careers: ["ช่างเชื่อม", "ช่างโครงสร้างเหล็ก", "ช่างในอู่ต่อเรือหรือโรงงาน"],
  },
  {
    match: /เมคคาทรอนิกส์|หุ่นยนต์/,
    // Official programme names (www.sstc.ac.th/data_1545, 14 พ.ค. 2567)
    programmes: { "ปวช.": ["เมคคาทรอนิกส์และหุ่นยนต์"], "ปวส.": ["เมคคาทรอนิกส์และหุ่นยนต์"] },
    careerGroup: "เมคคาทรอนิกส์ หุ่นยนต์ และระบบอัตโนมัติ",
    logo: "/images/departments/mechatronics.jpg",
    icon: "bot",
    group: "industry",
    tags: ["machine","electric","computer"],
    style: "hands",
    description: "รวมงานกล ไฟฟ้า อิเล็กทรอนิกส์ และคอมพิวเตอร์เข้าด้วยกัน เรียนระบบอัตโนมัติ PLC เซนเซอร์ และหุ่นยนต์อุตสาหกรรม",
    skills: ["เขียนโปรแกรม PLC", "ติดตั้งเซนเซอร์และระบบอัตโนมัติ", "ควบคุมหุ่นยนต์"],
    careers: ["ช่างเทคนิคระบบอัตโนมัติ", "ช่างซ่อมบำรุงเครื่องจักร", "ผู้ควบคุมหุ่นยนต์ในโรงงาน"],
  },
  {
    match: /จัดการสำนักงาน/,
    // Official programme names (www.sstc.ac.th/data_1545, 14 พ.ค. 2567)
    programmes: { "ปวช.": ["การจัดการสำนักงานธุรกิจดิจิทัล"], "ปวส.": ["การจัดการสำนักงานธุรกิจดิจิทัล"] },
    careerGroup: "การจัดการ",
    logo: "/images/departments/office-management.jpg",
    icon: "folder",
    group: "business",
    tags: ["office"],
    style: "people",
    description: "เรียนงานธุรการ งานเอกสาร การใช้โปรแกรมสำนักงาน และการติดต่อประสานงาน",
    skills: ["จัดการเอกสาร", "ใช้โปรแกรมสำนักงาน", "ประสานงานและบริการ"],
    careers: ["เจ้าหน้าที่ธุรการ", "เลขานุการ", "พนักงานต้อนรับ"],
  },
  {
    match: /การตลาด|ค้าปลีก/,
    // Official programme names (www.sstc.ac.th/data_1545, 14 พ.ค. 2567)
    programmes: { "ปวช.": ["การตลาด","ธุรกิจค้าปลีก"], "ปวส.": ["การตลาด","การจัดการธุรกิจค้าปลีก"] },
    careerGroup: "การตลาด",
    logo: "/images/departments/retail.jpg",
    icon: "cart",
    group: "business",
    tags: ["business"],
    style: "people",
    description: "เรียนการขาย การตลาด การจัดการร้านค้า และการตลาดออนไลน์",
    skills: ["การขายและบริการลูกค้า", "การตลาดออนไลน์", "จัดการสินค้าและร้านค้า"],
    careers: ["พนักงานขาย", "ผู้จัดการร้าน", "เจ้าของธุรกิจออนไลน์"],
  },
  {
    match: /บัญชี/,
    // Official programme names (www.sstc.ac.th/data_1545, 14 พ.ค. 2567)
    programmes: { "ปวช.": ["การบัญชี"], "ปวส.": ["การบัญชี"] },
    careerGroup: "การเงินและบัญชี",
    logo: "/images/departments/accounting.jpg",
    icon: "calculator",
    group: "business",
    tags: ["business","office"],
    style: "screen",
    description: "เรียนการบันทึกบัญชี ภาษี การเงิน และโปรแกรมบัญชีคอมพิวเตอร์",
    skills: ["บันทึกและปิดบัญชี", "ภาษีอากร", "โปรแกรมบัญชี"],
    careers: ["พนักงานบัญชี", "เจ้าหน้าที่การเงิน", "ผู้ช่วยผู้สอบบัญชี"],
  },
  {
    match: /คหกรรม/,
    // Official programme names (www.sstc.ac.th/data_1545, 14 พ.ค. 2567)
    programmes: { "ปวช.": ["คหกรรมศาสตร์"], "ปวส.": ["การบริหารงานคหกรรมศาสตร์"] },
    careerGroup: "การประดิษฐ์",
    logo: "/images/departments/home-economics.jpg",
    icon: "shirt",
    group: "home",
    tags: ["cook","creative"],
    style: "hands",
    description: "เรียนงานอาหาร ขนม ผ้า การจัดดอกไม้ และงานประดิษฐ์ ฝึกทำชิ้นงานจริงเพื่อนำไปประกอบอาชีพได้",
    skills: ["ทำอาหารและขนม", "งานตัดเย็บ", "งานประดิษฐ์และจัดดอกไม้"],
    careers: ["ผู้ประกอบการร้านอาหาร", "ช่างตัดเย็บ", "นักจัดดอกไม้"],
  },
  {
    match: /อาหารและโภชนาการ/,
    // Official programme names (www.sstc.ac.th/data_1545, 14 พ.ค. 2567)
    programmes: { "ปวช.": ["อาหารและโภชนาการ"], "ปวส.": ["อาหารและโภชนาการ"] },
    careerGroup: "การประกอบและบริการอาหาร",
    logo: "/images/departments/food-nutrition.jpg",
    icon: "chef",
    group: "home",
    tags: ["cook"],
    style: "hands",
    description: "เรียนการประกอบอาหารไทยและนานาชาติ เบเกอรี่ โภชนาการ และสุขาภิบาลอาหาร",
    skills: ["ประกอบอาหาร", "เบเกอรี่", "โภชนาการและความสะอาดของอาหาร"],
    careers: ["พ่อครัว / แม่ครัว", "เจ้าของร้านอาหาร", "พนักงานโรงแรมฝ่ายอาหาร"],
  },
  {
    match: /ธุรกิจดิจิทัล/,
    // Official programme names (www.sstc.ac.th/data_1545, 14 พ.ค. 2567)
    programmes: { "ปวช.": ["เทคโนโลยีธุรกิจดิจิทัล"], "ปวส.": ["เทคโนโลยีธุรกิจดิจิทัล"], "ป.ตรี": ["เทคโนโลยีธุรกิจดิจิทัล (ทล.บ.)"] },
    careerGroup: "ธุรกิจดิจิทัล และพาณิชย์อิเล็กทรอนิกส์",
    logo: "/images/departments/digital-business.jpg",
    icon: "mobile",
    group: "business",
    tags: ["computer","creative","business"],
    style: "screen",
    description: "เรียนการใช้คอมพิวเตอร์ในธุรกิจ การออกแบบสื่อดิจิทัล การจัดการข้อมูล และธุรกิจออนไลน์",
    skills: ["ออกแบบกราฟิกและสื่อ", "จัดการข้อมูล", "ทำธุรกิจออนไลน์"],
    careers: ["นักออกแบบกราฟิก", "เจ้าหน้าที่คอมพิวเตอร์", "นักการตลาดดิจิทัล"],
  },
  {
    match: /เขียนแบบเครื่องกล/,
    // Official programme names (www.sstc.ac.th/data_1545, 14 พ.ค. 2567)
    programmes: { "ปวช.": ["ช่างเขียนแบบเครื่องกล"], "ปวส.": ["เขียนแบบเครื่องกล"] },
    careerGroup: "อุตสาหกรรมการผลิต",
    logo: "/images/departments/mechanical-drafting.jpg",
    icon: "ruler",
    group: "industry",
    tags: ["build","creative"],
    style: "screen",
    description: "เรียนการอ่านและเขียนแบบชิ้นส่วนเครื่องจักร ทั้งเขียนด้วยมือและโปรแกรม CAD",
    skills: ["เขียนแบบด้วย CAD", "อ่านแบบงานเครื่องกล", "ออกแบบชิ้นส่วน"],
    careers: ["ช่างเขียนแบบ", "ผู้ช่วยวิศวกร", "นักออกแบบชิ้นส่วน"],
  },
  {
    match: /ช่างก่อสร้าง|ก่อสร้าง/,
    // Official programme names (www.sstc.ac.th/data_1545, 14 พ.ค. 2567)
    programmes: { "ปวช.": ["ช่างก่อสร้าง"], "ปวส.": ["ช่างก่อสร้าง"] },
    careerGroup: "อุตสาหกรรมก่อสร้าง",
    logo: "/images/departments/construction.jpg",
    icon: "hardhat",
    group: "industry",
    tags: ["build"],
    style: "hands",
    description: "เรียนงานก่อสร้างอาคาร งานคอนกรีต งานไม้ การสำรวจ และการอ่านแบบก่อสร้าง",
    skills: ["อ่านแบบก่อสร้าง", "งานปูนและคอนกรีต", "ประมาณราคา"],
    careers: ["ช่างก่อสร้าง", "ผู้ควบคุมงาน", "ผู้รับเหมา"],
  },
  {
    match: /ช่างกลโรงงาน/,
    // Official programme names (www.sstc.ac.th/data_1545, 14 พ.ค. 2567)
    // ป.ตรี: Mold Technology is the Machine Shop department's bachelor's degree.
    programmes: { "ปวช.": ["ช่างกลโรงงาน"], "ปวส.": ["เทคนิคการผลิต"], "ป.ตรี": ["เทคโนโลยีแม่พิมพ์ (ทล.บ.)"] },
    careerGroup: "อุตสาหกรรมการผลิต",
    logo: "/images/departments/machine-shop.jpg",
    icon: "gear",
    group: "industry",
    tags: ["machine"],
    style: "hands",
    description: "เรียนการใช้เครื่องมือกล เช่น เครื่องกลึง เครื่องกัด และเครื่อง CNC เพื่อผลิตชิ้นส่วนโลหะ",
    skills: ["งานกลึงและกัด", "ใช้เครื่อง CNC", "วัดและตรวจสอบชิ้นงาน"],
    careers: ["ช่างกลโรงงาน", "ช่างควบคุมเครื่อง CNC", "ช่างในโรงงานผลิตชิ้นส่วน"],
  },
];

/** Fills in a department's empty description / skills / careers from the general information above. */
export function withDepartmentInfo(department) {
  const name = String(department?.name ?? "");
  const info = INFO.find((i) => i.match.test(name));
  if (!info) return department;
  return {
    ...department,
    description: department.description || info.description,
    skills: department.skills?.length ? department.skills : info.skills,
    careers: department.careers?.length ? department.careers : info.careers,
    logo: department.logo || info.logo,
    programmes: info.programmes,
    careerGroup: info.careerGroup,
    icon: department.icon || info.icon,
    group: department.group || info.group,
    tags: info.tags,
    style: info.style,
  };
}
