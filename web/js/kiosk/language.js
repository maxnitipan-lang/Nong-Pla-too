import { placeEn } from "/shared/placeNamesEn.js";
import { CAMPUS_BUILDINGS } from "/shared/campus.js";
import { withDepartmentInfo } from "/shared/departmentInfo.js";
import { COLLEGE_FACTS as facts } from "/shared/collegeFacts.js";

const dict = new Map();
function pairs(block) {
  for (const line of block.trim().split("\n")) {
    const [th, en] = line.split("|");
    if (th && en) dict.set(th, en);
  }
}
pairs(`
วิทยาลัยเทคนิคสมุทรสงคราม|Samut Songkhram Technical College
เมนูหลัก|Main menu
แชต|Chat
คุยกับน้องปลาทู|Chat with Nong Platoo
ถามน้องปลาทู|Ask Platoo
ถามต่อ|Ask again
แชตเต็มจอ|Full chat
ปิดแชต|Close chat
สาขาวิชา|Programs
ข่าวสาร|News
บริการ|Services
จบการใช้งาน|End session
จบการใช้งาน?|End session?
แล้วพบกันใหม่ค่ะ|See you soon!
ระบบจะล้างบทสนทนาและจุดหมายในอีก 20 วินาที|This chat and your destination will clear in 20 seconds.
ยังใช้งานอยู่ไหมคะ?|Are you still there?
ใช้งานต่อ|Keep using
ปิด|Close
โหมดมืด|Dark mode
เปลี่ยนเป็นโหมดมืด|Switch to dark mode
เปลี่ยนเป็นโหมดสว่าง|Switch to light mode
เปิดเสียงอ่านข้อความ|Read answers aloud
ปิดเสียงอ่านข้อความ|Mute replies
เสียงเปิด|Sound on
เสียงปิด|Sound off
คำตอบนี้ช่วยได้ไหมคะ|Was this helpful?
แตะหรือพิมพ์ถามได้เลย|Tap or type to ask
แตะเพื่อพูด|Tap to talk
พูดจบแล้ว|Finish
กำลังฟังอยู่ค่ะ|Listening
กำลังแปลงเสียง|Transcribing
กำลังค้นหาข้อมูล|Looking it up
กำลังค้นหาข้อมูลให้ค่ะ…|Looking it up…
กำลังอ่านคำตอบ|Speaking
หยุดพูด|Stop speaking
หยุด|Stop
ตอบจากข้อมูลพื้นฐานของวิทยาลัย|Answering from basic college info
ไม่มีอินเทอร์เน็ต · ตอบเรื่องพื้นฐาน|Offline · basic answers only
ถามต่อได้เลยค่ะ|Ask me anything else
น้องปลาทู|Nong Platoo
ผู้ช่วยประชาสัมพันธ์ AI|AI campus assistant
สวัสดีค่ะ หนู|Hi, I’m\u0020
ผู้ช่วยประชาสัมพันธ์วิทยาลัยเทคนิคสมุทรสงคราม|Your guide to Samut Songkhram Technical College
วันนี้ให้หนูช่วยอะไรคะ?|How can I help you today?
สมัครเรียนอย่างไร?|How do I apply?
มีสาขาอะไรบ้าง?|What can I study?
เปิดแผนที่กันค่ะ|Explore the map
แตะเลือกอาคารที่อยากไป|Tap a building to visit
ติดต่อได้อย่างไร?|How can I get in touch?
พิมพ์ถามน้องปลาทูได้เลยค่ะ|Ask Nong Platoo anything…
พิมพ์คำถาม|Type a question
ส่งคำถาม|Send question
ส่ง|Send
กลับแชต|Back to chat
คำถามแนะนำ|Suggestions
ล้างแชต|Clear chat
มีประโยชน์|Helpful
ยังไม่ตรงคำถาม|Not quite
ขอบคุณสำหรับความคิดเห็นค่ะ|Thank you for your feedback.
ใช้ไมโครโฟนไม่ได้ ตรวจสิทธิ์ไมค์ หรือพิมพ์คำถามได้เลยค่ะ|Check microphone access or type your question.
บริการวิทยาลัย|Campus services
สมัครเรียน|Admissions
สาขาและหลักสูตร|Programs and courses
ข่าวและกิจกรรม|News and events
ข่าวสารและกิจกรรม|News and events
ขณะนี้ยังไม่มีข่าวในระบบ|There are no news items available right now.
ดูประกาศล่าสุดบนมือถือ|Read the latest news on your phone
ดูประกาศล่าสุดบนเว็บวิทยาลัย|See the latest notices on the college website
อ่านข่าวเต็มบนเว็บวิทยาลัย|Read the full story on the college website
ข่าวทั้งหมด|All news
ข้อความใหม่|New messages
โทรศัพท์|Phone
อีเมล|E-mail
เว็บไซต์|Website
ที่อยู่|Address
สอบถามการสมัคร วันรับสมัคร และเอกสารที่ต้องใช้ ได้ที่งานทะเบียน|Ask the registration office about applying, dates and documents.
ทางไปงานทะเบียน|Way to registration
อ่านประวัติ|Read the history
ติดตั้งแอปน้องปลาทู|Install the Nong Platoo app
เปิดจากหน้าจอโฮมได้ทันที|Open it straight from your home screen
ติดตั้ง|Install
เปิดกล้องแล้วสแกน QR เพื่ออ่านข่าวจากเว็บไซต์วิทยาลัยเทคนิคสมุทรสงคราม|Scan the QR code with your camera to open the college news page.
QR ข่าวสารวิทยาลัย|College news QR code
ติดต่อวิทยาลัย|Contact the college
เวลาทำการ|Office hours
เวลาทำการกี่โมง?|When is the college open?
รู้จักวิทยาลัย|About the college
ประวัติวิทยาลัย|Tell me about the college
เกมเลือกสาขา|Program quiz
เว็บไซต์วิทยาลัย|College website
ค้นหาอาคาร ห้อง สาขา|Search campus
ค้นหาสถานที่|Find a place
สถานที่ในวิทยาลัย|Campus directory
ผลการค้นหา|Search results
สายอุตสาหกรรม|Industrial technology
พาณิชยกรรม/คหกรรม/สามัญ|Business, home and general studies
ส่วนกลาง-กิจกรรม|Shared spaces and activities
บริหาร-สนับสนุน|Administration and support
หมุนชม|Orbit
จุดเริ่มต้น|Start
เปิดแผนที่|Open map
ดูบนแผนที่|Show on map
แผนที่งานทะเบียน|Registration map
แผนที่วิทยาลัย 3D|3D campus map
แผนที่วิทยาลัย 2D|2D campus map
ควบคุมมุมมองแผนที่|Map controls
เลื่อนขึ้น|Pan up
เลื่อนลง|Pan down
เลื่อนซ้าย|Pan left
เลื่อนขวา|Pan right
ซูมเข้า|Zoom in
ซูมออก|Zoom out
หมุนซ้าย|Rotate left
หมุนขวา|Rotate right
มองจากด้านบน|Overhead view
คืนมุมมองเริ่มต้น|Reset camera
กำลังเปิดแผนที่…|Loading map…
โหลดผังไม่สำเร็จ เลือกสถานที่จากรายชื่อได้ค่ะ|Unable to load the map. Select a place from the list.
เปิด 3D ไม่ได้ สลับกลับมาใช้แผนที่ 2D แล้วค่ะ|3D unavailable. Switched to the 2D map.
ไม่พบสถานที่ ลองใช้ชื่อสั้น ๆ เช่น ทะเบียน หรือ ห้องสมุด|No matches. Try “registration” or “library”.
เลือกสถานที่ในอาคารนี้|Choose a place in this building
กลับรายชื่อทั้งหมด|All places
เลือกจุดเริ่มต้น|Choose a starting point
ยังไม่มีข้อมูลทางเดินถึงทางเข้าจุดนี้ ลองสอบถามประชาสัมพันธ์ค่ะ|No mapped route to this entrance. Ask at the information desk.
ข้อมูลสถานที่|Place details
กลับไปที่รายการ|Back to list
กลับไปที่สาขาวิชา|Back to departments
ดูเส้นทาง|Directions
ส่งไปมือถือ|Send to phone
สแกนด้วยมือถือ|Scan with your phone
แตะเริ่มนำทาง แล้วเดินตามแผนที่ได้เลย|Tap Start GPS navigation and follow the route.
มือถือจะนำทางให้ระหว่างเดิน|Your phone guides you as you walk.
ขยาย QR|Enlarge QR
แชร์ผ่าน QR|Share QR
อนุญาตให้ใช้ตำแหน่ง แล้วเดินตามเส้นสีน้ำเงิน น้องปลาทูจะไปกับคุณค่ะ|Allow location access and follow the blue line. Platoo will ride along with you.
สแกนแล้วเดินตามบนมือถือ|Scan to navigate on your phone
เปิดกล้องมือถือ สแกน QR แล้วแตะลิงก์|Scan the QR code with your camera and open the link.
แตะ “เริ่มนำทางด้วย GPS” แล้วอนุญาตตำแหน่ง|Tap “Start GPS navigation” and allow location access.
เดินตามเส้นสีน้ำเงินและฟังเสียงบอกทาง|Follow the blue line and listen for directions.
เริ่มนำทางด้วย GPS|Start GPS navigation
ตามตำแหน่งของฉัน|Follow my location
ความคืบหน้า|Route progress
ลองอีกครั้ง|Try again
ตำแหน่งของคุณ|Your location
เปิดจุดหมายบนมือถือ|Open on your phone
เปิดลิงก์|Open link
ฝั่งเหนือ|North entrance
ฝั่งใต้|South entrance
ฝั่งตะวันออก|East entrance
ฝั่งตะวันตก|West entrance
เรียนรู้จากการลงมือทำ|Learn by doing
ค้นพบสาขาที่เหมาะกับคุณ|Find your program
สำรวจหลักสูตรสายอาชีพที่ตอบโจทย์อนาคต พร้อมห้องปฏิบัติการและอุปกรณ์จริง|Explore vocational programs with hands-on training in our workshops and labs.
เกมทายสาขา|Program quiz
คุณคือน้องปลาทูสาขาไหน?|Which program suits you?
ตอบ 11 ข้อ ใช้เวลาประมาณ 2 นาที|11 questions in about 2 minutes
เริ่มเล่น|Start quiz
กลุ่มสาขา|Program groups
ทั้งหมด|All
ช่างอุตสาหกรรม|Industrial technology
พาณิชยกรรม / ธุรกิจ|Business
คหกรรม / อาหาร|Home economics and food
ดูข้อมูล|Details
ดูสาขาวิชาทั้งหมด|All programs
ปวช.|Certificate
ปวส.|Diploma
ป.ตรี|Bachelor’s
จบ ม.3|After grade 9
จบ ม.6 / ปวช.|After grade 12 or certificate
จบ ปวส.|After diploma
สนใจเรียนสาขานี้|Interested in this program?
ไปที่งานทะเบียน|Find the registration office
ดูประกาศรับสมัครบนเว็บวิทยาลัย|College admissions notices
จบแล้วทำงานอะไรได้|Career options
ทักษะที่ได้|Skills
กิจกรรม|Activities
เปิดสอนระดับไหน|Qualifications
หลักสูตรที่เปิดสอนทั้งหมด|All available programs
ปิดข้อมูลสาขา|Close program details
สวัสดีค่ะ หนูน้องปลาทู|Hi, I’m Nong Platoo.
ผู้ช่วยนำทางและประชาสัมพันธ์ วิทยาลัยเทคนิคสมุทรสงคราม|Campus guide of Samut Songkhram Technical College
แตะหน้าจอเพื่อเริ่มใช้งาน|Tap the screen to start
ใช้บนมือถือก็ได้|Use it on your phone
สแกนเพื่อเปิดแอปน้องปลาทู นำทางด้วย GPS ได้ทั้งวิทยาลัย|Scan to open Nong Platoo and walk anywhere on campus with GPS
QR เปิดแอปน้องปลาทูบนมือถือ|QR code: open Nong Platoo on your phone
`);

const info = {
  "mech-auto": "Building 6 · Automotive workshop",
  "electronics-it": "Building 7 · Electronics, IT and computer technology",
  "electrical-construction":
    "Building 8 · Electrical power on the left, construction on the right.",
  "ict-building":
    "Building 11 · Media and CVM on floor 1, welding on floor 2, mechatronics and robotics on floor 3 and ICT on floor 4.",
  "general-subjects":
    "Building 3 · The library is on the left on floor 1. The nurse and student welfare offices are on the right. General education is on floors 2–4.",
  commerce:
    "Building 4 · Business computing, marketing and retail, accounting and digital office management on floors 1 to 4, respectively.",
  "home-economics": "Building 5 · Home economics",
  "food-nutrition":
    "Building 13 · Food and nutrition. Restrooms next to the building.",
  "student-development":
    "Twin Gable Building · Student activities and meetings.",
  "building-85":
    "Floor 1 houses finance, accounting, assessments, curriculum and student activities. The college and deputy directors’ offices are on floor 2.",
  "ivec-central-5":
    "No. 18 · Central Vocational Institute 5 and curriculum development.",
  auditorium: "Auditorium 1 · Events and large meetings, next to the canteen.",
  canteen: "No. 17 · College canteen next to Auditorium 1.",
  "football-field": "No. 14 · Football field in the middle of campus.",
  "fix-it-center": "No. 22 · Community repair center near the entrance.",
  "school-bank": "Point A · School bank between buildings 7 and 8.",
  "plernfae-cafe": "Point B · Coffee and drinks near registration.",
  "activity-building": "Student clubs, activities and meetings.",
  "building-1": "Wooden building. No longer in use.",
  "parking-1": "Parking behind the guard post and Student Affairs.",
  "building-10":
    "Machine tools on floors 1–2, digital business on floor 3 and mechanical drafting on floor 4. Restrooms next to the building.",
  "construction-workshop":
    "Building 8 · Construction on the right, electrical power on the left.",
  "machine-shop":
    "Building 9 · Machine shop on floors 1, 2 and 4. Basic technical studies on floor 3. Restrooms nearby.",
  "personnel-registration":
    "No. 19 · Registration on the left, human resources in the middle and the provincial vocational office on the right. Shared restrooms.",
  "supplies-dept": "No. 21 · Procurement and facilities. Restrooms nearby.",
  "discipline-dept":
    "No. 0 · Student safety and public relations near the entrance.",
  "director-office": "No. 20 · Director’s office and general administration.",
};
for (const b of CAMPUS_BUILDINGS) {
  dict.set(b.description, info[b.id]);
  for (const n of [b.name, b.shortName])
    dict.set(n, placeEn(n)?.replace(/^the /, "") ?? n);
}

pairs(`
หน้าแรก|Home
รับสมัคร|Admissions
รางวัล|Awards
ข่าวก่อนหน้า|Previous stories
ข่าวถัดไป|Next stories
รายการข่าว|News list
กลับรายการข่าว|Back to news
ดูข่าวบนมือถือ|News on your phone
ก|A
ข|B
ค|C
ง|D
จ|E
ฉ|F
ช|G
ซ|H
บทสนทนาและจุดหมายของคุณจะถูกล้างออกจากหน้าจอนี้|Your chat and destination will be cleared from this screen.
ศูนย์ CVM|CVM Center
ห้องประชุม CVM|CVM meeting room
งานศูนย์ดิจิทัลและสื่อสารองค์กร (งานสื่อ)|Digital media and communications
ศูนย์เทคโนโลยีสารสนเทศ (ICT)|ICT Center
ห้องสมุด|Library
ห้องพยาบาล|Nurse’s office
งานวิทยบริการและเทคโนโลยีการศึกษา|Academic resources and educational technology
งานสวัสดิการนักเรียน นักศึกษา|Student welfare
สามัญสัมพันธ์|General education
สาขาวิชาคอมพิวเตอร์ธุรกิจ|Business computing
ห้องโสตทัศนศึกษา|Audiovisual room
การตลาด|Marketing
ธุรกิจค้าปลีก|Retail
การจัดการสำนักงานดิจิทัล|Digital office management
การจัดการสำนักงานธุรกิจดิจิทัล|Digital business office management
ห้องสุขา|Restrooms
อาคารจั่วคู่|Twin Gable Building
งานการเงิน|Finance
งานการบัญชี|Accounting
งานวัดผลและประเมินผล|Assessment
งานพัฒนาหลักสูตรและการจัดการเรียนรู้|Curriculum development
งานกิจกรรมนักเรียน นักศึกษา|Student activities
ห้องประชุม อวท.|Vocational students’ association meeting room
ห้องรองผู้อำนวยการ|Deputy directors’ offices
สำนักงานวิทยาลัย|College office
งานพัฒนายุทธศาสตร์แผนงานและงบประมาณ|Planning and budgeting
งานมาตรฐานและการประกันคุณภาพการศึกษา|Quality assurance
งานส่งเสริมการวิจัย นวัตกรรมและสิ่งประดิษฐ์|Research and innovation
งานส่งเสริมธุรกิจและการเป็นผู้ประกอบการ|Business and entrepreneurship
งานติดตามและประเมินผลการอาชีวศึกษา|Vocational assessment
งานครูที่ปรึกษาและการแนะแนว|Counseling
งานโครงการพิเศษและการบริการชุมชน|Community services
งานอาชีวศึกษาระบบทวิภาคี|Dual vocational training
สำนักงานสถาบันการอาชีวศึกษาภาคกลาง 5|Central Vocational Institute 5
งานพัฒนาหลักสูตรสายเทคโนโลยีหรือสายปฏิบัติการ|Technology and applied curriculum development
ศูนย์ซ่อมสร้างเพื่อชุมชน|Community repair center
ร้านกาแฟ|Coffee shop
พื้นที่จัดกิจกรรมนักเรียนนักศึกษาและชมรม|Student activities and clubs
อาคารไม้ (ยกเลิกการใช้งาน)|Wooden building (closed)
แผนกวิชา / หน่วยงาน|Departments and offices
โรงจอดรถ (หลังป้อมยาม / งานปกครอง)|Parking behind the guard post
แผนกวิชาเครื่องมือกล (ช่างกล)|Machine tools
ห้องประชุมแม่พิมพ์|Die and mold meeting room
ห้องเรียนช่างกลโรงงาน|Machine shop classroom
ห้องประชุม MC3|MC3 meeting room
แผนกวิชาเทคนิคพื้นฐาน|Basic technical studies
งานทะเบียน|Registration
งานบริหารและพัฒนาทรัพยากรบุคคล|Human resources
สำนักงานอาชีวศึกษาจังหวัดสมุทรสงคราม|Provincial vocational office
งานพัสดุ|Supplies
งานอาคารสถานที่|Facilities
งานปกครองและความปลอดภัยนักเรียน นักศึกษา|Student affairs and safety
ฝ่ายปกครอง|Student affairs
งานประชาสัมพันธ์|Public relations
ห้องผู้อำนวยการ|Director’s office
งานบริหารทั่วไป|General administration
ช่างไฟฟ้ากำลัง|Electrical power
เทคนิคเครื่องกล|Mechanical technology
อิเล็กทรอนิกส์|Electronics
เทคโนโลยีอิเล็กทรอนิกส์|Electronic technology
เทคโนโลยีสารสนเทศ|Information technology
เทคโนโลยีคอมพิวเตอร์|Computer technology
เทคโนโลยีการสื่อสารโทรคมนาคม|Telecommunications
ไฟฟ้า|Electrical technology
การบริหารงานคหกรรมศาสตร์|Home economics management
ช่างเขียนแบบเครื่องกล|Mechanical drafting
เทคนิคการผลิต|Production technology
การจัดการธุรกิจค้าปลีก|Retail management
เทคโนโลยีแม่พิมพ์ (ทล.บ.)|Mold technology (B.Tech.)
เทคโนโลยีธุรกิจดิจิทัล (ทล.บ.)|Digital business (B.Tech.)
เครื่องกลและยานยนต์|Mechanical and automotive
พลังงานไฟฟ้าและอิเล็กทรอนิกส์|Electrical power and electronics
พลังงานไฟฟ้าและอิเล็กทรอนิกส์ / ซอฟต์แวร์และการประยุกต์|Electronics and software
ฮาร์ดแวร์|Hardware
อุตสาหกรรมการผลิต|Manufacturing
เมคคาทรอนิกส์ หุ่นยนต์ และระบบอัตโนมัติ|Mechatronics, robotics and automation
การเงินและบัญชี|Finance and accounting
การจัดการ|Management
การประดิษฐ์|Crafts
การประกอบและบริการอาหาร|Culinary services
ธุรกิจดิจิทัล และพาณิชย์อิเล็กทรอนิกส์|Digital business and e-commerce
อุตสาหกรรมก่อสร้าง|Construction
`);
// English course summaries and lists follow the bundled department catalog.
const courses = `
automotive|Automotive|Diagnose engines and service transmissions and electrical systems.|Auto mechanic,Service technician,Workshop owner|Engine repair,Vehicle electrics,Maintenance
electronics|Electronics and IT|Build circuits, program controllers and install networks.|Electronics technician,IT specialist,Industrial technician|Circuit assembly,Controller programming,Network setup
computer-technician|Computer Technology|Assemble and repair computers, write programs and manage networks.|Computer technician,Network administrator,Developer|Computer repair,Networking,Programming
electrical-power|Electrical Power|Install electrical systems, service motors and work with controls.|Electrician,Maintenance technician,Electrical contractor|Wiring,Motor repair,Control systems
welding|Welding|Practice electric and gas welding, drawing interpretation and metal forming.|Welder,Steel fabricator,Shipyard technician|Welding,Technical drawings,Sheet metal
mechatronics|Mechatronics and Robotics|Connect sensors, program controllers and operate industrial robots.|Automation technician,Machine technician,Robot operator|PLC programming,Automation,Robot control
retail|Marketing and Retail|Plan sales campaigns, manage stores and reach customers online.|Sales associate,Store manager,Online retailer|Customer service,Digital marketing,Inventory management
accounting|Accounting|Keep financial records, prepare accounts and use accounting software.|Accountant,Finance officer,Audit assistant|Bookkeeping,Taxation,Accounting software
office-management|Office Management|Prepare documents and coordinate office services using digital tools.|Administrator,Secretary,Receptionist|Documentation,Office software,Coordination
home-economics|Home Economics|Practice cooking, sewing, crafts and floral design.|Food entrepreneur,Tailor,Florist|Cooking and baking,Sewing,Crafts and flowers
food-nutrition|Food and Nutrition|Prepare meals and baked goods with a focus on nutrition and food hygiene.|Chef,Restaurant owner,Hotel catering staff|Cooking,Baking,Nutrition and hygiene
digital-business|Digital Business|Create digital media, manage business data and run an online store.|Graphic designer,IT officer,Digital marketer|Graphic design,Data management,E-commerce
mechanical-drafting|Mechanical Drafting|Read mechanical drawings and design parts with CAD software.|Drafter,Engineering assistant,Parts designer|CAD,Mechanical drawings,Parts design
construction|Construction|Read building plans, practice concrete work and estimate project costs.|Builder,Site supervisor,Contractor|Blueprints,Concrete work,Cost estimation
machine-shop|Machine Shop|Machine parts using lathes, milling machines and CNC equipment.|Machinist,CNC operator,Production technician|Turning and milling,CNC operation,Inspection
`
  .trim()
  .split("\n");
for (const row of courses) {
  const [key, title, description, jobs, skills] = row.split("|");
  const d = CAMPUS_BUILDINGS.flatMap(b => b.departments ?? [])
    .map(withDepartmentInfo)
    .find(x => x.logo?.endsWith("/" + key + ".jpg"));
  if (!d) continue;
  dict.set(d.name, title);
  dict.set(d.name.replace(/^สาขาวิชา|^สาขา/, ""), title);
  if (d.description) {
    dict.set(d.description, description);
    dict.set(d.description.split(/ ฝึก| เน้น/)[0], description);
  }
  d.careers?.forEach(
    (name, i) => !dict.has(name) && dict.set(name, jobs.split(",")[i])
  );
  d.skills?.forEach((name, i) => dict.set(name, skills.split(",")[i]));
}
// Strings the review of 14 Dec 2569 found still in Thai in English mode.
pairs(`
แผนที่|Map
ต้องเตรียมเอกสารอะไรบ้าง?|What documents do I need?
ค่าเทอมเท่าไหร่?|How much are the fees?
จบแล้วทำงานอะไรได้บ้าง?|What jobs can graduates do?
งานทะเบียนอยู่ที่ไหน?|Where is the Registration Office?
ห้องน้ำอยู่ไหน?|Where is the restroom?
ที่จอดรถอยู่ตรงไหน?|Where can I park?
หยุดนำทาง|Stop directions
ปิดเสียงบอกทาง|Mute directions
เปิดเสียงบอกทาง|Speak directions
กำลังโหลดข่าวล่าสุด…|Loading the latest news…
น้องปลาทูเป็น AI อาจตอบผิดได้ · เรื่องสำคัญ เช่น การสมัคร โปรดตรวจกับวิทยาลัยอีกครั้ง|Nong Platoo is an AI and can make mistakes. Please check important things, such as applying, with the college.
`);
// College facts shown on the services page (shared/collegeFacts.js), in English.
dict.set(facts.address, "89 Moo 12, Ekkachai Road, Lat Yai, Mueang, Samut Songkhram 75000");
dict.set(facts.officeHours, facts.officeHours.replace(/\s*น\.$/, ""));
dict.set("ก่อตั้งเมื่อ " + facts.founded, "Founded 18 April 1941");
dict.set(facts.identity, "Good skills and good character, guided by the Sufficiency Economy Philosophy");
export function english(text) {
  const t = text.trim();
  if (!/[ก-๙]/.test(t)) return text;
  if (/^\d+ รายการ$/.test(t))
    return t.replace("รายการ", t === "1 รายการ" ? "story" : "stories");
  if (dict.has(t)) return dict.get(t);
  // News dates such as "19 ต.ค. 69" (Buddhist year, two digits) → "19 Oct 2026".
  const date = t.match(/^(\d{1,2}) (ม\.ค\.|ก\.พ\.|มี\.ค\.|เม\.ย\.|พ\.ค\.|มิ\.ย\.|ก\.ค\.|ส\.ค\.|ก\.ย\.|ต\.ค\.|พ\.ย\.|ธ\.ค\.) (\d{2})$/);
  if (date) {
    const months = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
    const en = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return `${date[1]} ${en[months.indexOf(date[2])]} ${2500 + Number(date[3]) - 543}`;
  }
  if (/^ข้อ \d+ \//.test(t)) return t.replace("ข้อ", "Question");
  if (/^เจาะลึก \d+\//.test(t)) return t.replace("เจาะลึก", "Follow-up");
  if (t.startsWith("สแกนเพื่อเปิด "))
    return "Scan to open this destination and start navigation on your phone.";
  if (t.startsWith("สอบถามการสมัครเรียน"))
    return "Ask Registration about dates and required documents. Office hours are 08:00–16:30.";
  if (t.startsWith("จากรายงานหลักสูตร"))
    return "Based on the college catalog dated May 14, 2024.";
  if (t.startsWith("ดูที่ตั้ง "))
    return (
      "Show " +
      english(
        t.replace(/^ดูที่ตั้ง /, "").replace(/ ชั้น (\d+)$/, " · ชั้น $1")
      )
    );
  if (t.startsWith("กลุ่มอาชีพ: "))
    return "Career group · " + english(t.split(": ")[1]);
  if (t.startsWith("โทร ")) return "Call " + facts.phone;
  if (t.includes(" · ")) return t.split(" · ").map(english).join(" · ");
  if (t.includes(", ")) return t.split(", ").map(english).join(", ");
  if (t.startsWith("สาขาวิชา") && t.length > 8)
    return english(t.replace(/^สาขาวิชา/, ""));
  // "อาคาร 6 (ช่างยนต์)" (placeLabel) → "Building 6 (Automotive)".
  const numbered = t.match(/^อาคาร (\d+) \((.+)\)$/);
  if (numbered) {
    const inner = english(numbered[2]);
    return /[ก-๙]/.test(inner) ? (placeEn(t) ?? `Building ${numbered[1]}`) : `Building ${numbered[1]} (${inner})`;
  }
  if (t.match(/^อาคาร \d+ ฝั่ง/))
    return (
      "Building " +
      t.split(" ")[1] +
      (t.includes("ซ้าย") ? " (left)" : " (right)")
    );
  const label = t
    .replace(/^ชั้น (.+)$/, "Floor $1")
    .replace(/^(\d+) แห่ง$/, "$1 places")
    .replace(/^(\d+) ชั้น$/, "$1 floors")
    .replace(/^(\d+) สาขา$/, "$1 programs")
    .replace(/^ข้อมูลห้อง$/, "Rooms")
    .replace(/^(\d+) เมตร$/, "$1 m")
    .replace(/^เดินประมาณ (\d+) นาที$/, "$1 min walk");
  return label !== t ? label : (placeEn(t) ?? t);
}
export const isEnglish = () =>
  typeof document !== "undefined" && document.documentElement.lang === "en";

import { QUIZ_DEPARTMENTS, QUIZ_QUESTIONS } from "/shared/departmentQuiz.js";
pairs(`
บทสนทนา|Conversation
ระดับ ปวช. (จบ ม.3)|Certificate (after grade 9)
ระดับ ปวส. (จบ ม.6 / ปวช.)|Diploma (after grade 12 or certificate)
ระดับปริญญาตรี ทล.บ. (จบ ปวส.)|Bachelor of Technology (after diploma)
อุตสาหกรรม|Industry
พาณิชยกรรม/บริหารธุรกิจ|Commerce and business
การเลขานุการ|Secretarial studies
คหกรรม|Home economics
อุตสาหกรรมอาหาร|Food industry
อุตสาหกรรมดิจิทัลและเทคโนโลยีสารสนเทศ|Digital technology and IT
ซอฟต์แวร์และการประยุกต์|Software and applications
เทคโนโลยีแม่พิมพ์|Mold technology
ปริญญาตรีสายเทคโนโลยี|Bachelor of Technology
เทคนิคคอมพิวเตอร์|Computer technology
การตลาดและธุรกิจค้าปลีก|Marketing and retail
อัปเดตจากวิทยาลัย|College updates
ข่าวและประกาศจากเว็บไซต์วิทยาลัย เรียงจากใหม่ไปเก่า|Latest announcements from the college website
อ่านข่าวนี้บนมือถือ|Read on your phone
สแกนด้วยกล้องมือถือเพื่อเปิดข่าวเต็มบนเว็บวิทยาลัย|Scan to read the full article on the college website.
ดูข่าวทั้งหมดบนมือถือ|All news on your phone
สแกนเพื่อเปิดหน้าข่าวของเว็บวิทยาลัย|Scan to open the college news page.
ปิดข่าว|Close article
ประกาศจากวิทยาลัย|College announcements
ประกาศ|Announcements
ประชาสัมพันธ์|Public relations
ข่าวประชาสัมพันธ์|Public relations
ใหม่|New
ย้อนกลับ|Back
ตอบคำถามสนุก ๆ ไม่มีถูกผิด แล้วมาดูว่าคุณเป็นคนแบบไหน ชอบอะไร และเป็นน้องปลาทูสาขาไหนใน 16 สาขา|Choose what feels right to you. Discover your strengths and see which of 16 fields fits you best.
ช่วง 1|Part 1
ช่วง 2|Part 2
รู้จักตัวคุณ 8 ข้อ|8 questions about you
เจาะลึก 3 ข้อ|3 follow-up questions
จบ|Finish
เจอน้องปลาทูของคุณ|Meet your match
เริ่มเลย|Start
ใช้เวลาประมาณ 2 นาที|About two minutes
ถามตรง ๆ|Your preference
สถานการณ์|Scenario
เจาะลึก! เหลือ 4 สาขาที่ลุ้นอยู่|Four fields left
เลือกข้อที่ใช่คุณที่สุด|Pick the best fit.
ข้อตัดสิน! คุณสูสีอยู่ 2 สาขา|Two fields are tied
ข้อนี้ตัดสินเลยว่าคุณเป็นน้องปลาทูสาขาไหน|One final choice will decide your match.
ถ้าโตขึ้นต้องเลือก อยากเป็นอะไรมากกว่ากัน?|Which career would you prefer?
ถ้าได้ลองทำจริง ๆ 1 วัน อยากทำอะไรที่สุด?|Which would you try for a day?
งานไหนที่ทำแล้วคุณน่าจะภูมิใจที่สุด?|Which would make you proudest?
ข้อไหนฟังแล้วตื่นเต้นที่สุด?|Which sounds most exciting?
คุณคือ...|Your match
สแกนโหลดการ์ดเป็นรูป|Save your result card
สแกนด้วยมือถือ แล้วกด "บันทึกรูปลงมือถือ" ได้เลย|Scan with your phone and choose the save button.
คุณเป็นคน...|Your strengths
คุณชอบ...|You enjoy
สไตล์ของคุณ|Your style
สาขาที่ใช่สำหรับคุณ|Your program
ดูสาขา|View program
ไปที่สาขา|Show on map
อันดับ 2 ของคุณคือ|Your next match is
ลองแวะดูสาขานี้ด้วยก็ได้นะ|Take a look at this program, too.
ลองเล่นเอง|Take the quiz
เล่นอีกครั้ง|Try again
ดูสาขาทั้งหมด|All programs
ลงมือทำ|Hands-on
คิดวางแผน|Planning
เครื่องมือ|Tools
ผู้คน|People
ตามแบบแผน|Structured
สร้างสรรค์|Creative
`);
const questions = `
What do you do on a day off?|Repair or repurpose old things|Try new apps and games|Cook, bake or make crafts|Go shopping and talk to people|Draw or build models|Watch reviews or make videos
Which subject do you enjoy most?|Math|Science|Computing|Art|Practical skills|Languages or social studies
On a trip with friends, you…|Drive, carry things and fix problems|Plan the route and handle money|Find places to eat or cook|Take photos and edit videos|Bargain and meet new people|Keep everyone’s devices connected
Your fan stops working. What do you do?|Check the motor and wiring|Find a repair video|Negotiate with a repair shop|Reuse the parts in a new project
What would you most like to work with?|Engines and vehicles|Metal and machinery|Electricity and circuits|Computers, software and robots|Buildings and plans|Numbers, money and documents|Customers, social media and sales|Food, textiles and crafts
What is your role in a group project?|Make the product|Create slides, graphics or videos|Track the budget|Coordinate tasks and schedules|Present and pitch ideas|Decorate and bring snacks
You win 10,000 baht. What do you do?|Customize my vehicle|Buy a good set of tools|Upgrade my computer|Save it|Invest in an online shop|Buy an oven or sewing machine
Where would you like to work?|Garage or factory|Construction site or design studio|Tech company or home office|Office or bank|Shop, mall or my own business|Restaurant, hotel or fashion studio
`
  .trim()
  .split("\n");
QUIZ_QUESTIONS.forEach((q, i) => {
  const line = questions[i].split("|");
  dict.set(q.text, line[0]);
  q.answers.forEach(([s], k) => dict.set(s, line[k + 1]));
});
const profiles = `
auto|The mechanic|Diagnose engine sounds,Service a car,Customize a vehicle|Practical,Resourceful,Persistent|Cars and motorcycles,Customization,Engine sounds|Mechanic,Service technician,Garage owner
mach|The precision maker|Turn metal parts,Program a CNC machine,Measure a component|Precise,Focused,Skilled with tools|Machines,Metal parts,Measurements|Machinist,CNC operator,Parts technician
weld|The metalworker|Weld a steel frame,Build a ship,Make steel furniture|Resilient,Steady hands,Hardworking|Metalwork,Sparks,Large structures|Welder,Steel fabricator,Shipyard worker
elec|The energy expert|Wire a house,Repair appliances,Install solar panels|Careful,Logical,Responsible|Energy,Appliance repair,Solar power|Electrician,Maintenance worker,Contractor
etro|The circuit detective|Solder an LED circuit,Build a speaker,Repair electronics|Observant,Curious,Patient|Circuits,Science,High-tech gadgets|Electronics technician,Factory technician,Repair specialist
it|The creative coder|Build a website,Create an app or game,Manage Wi-Fi|Systematic,Quick to learn,Inventive|Coding,Apps and websites,New technology|Developer,Web developer,IT specialist
comp|The computer doctor|Build a PC,Troubleshoot a computer,Connect a local network|Helpful,Dexterous,Quick to solve problems|Building PCs,Gaming gear,Hardware|Computer technician,Network administrator,IT support
mech|The inventor|Build a competition robot,Automate a machine,Assemble a drone|Adventurous,Versatile,Imaginative|Robots,Automation,Invention contests|Automation technician,Machine technician,Robot operator
cons|The builder|Supervise a house build,Lay bricks,Estimate costs|Leadership,Planning,Outdoor skills|Buildings,Outdoor work,Spatial design|Builder,Site supervisor,Contractor
draft|The designer|Draw mechanical parts,Design in 3D,Print a 3D model|Spatial thinking,Precision,Artistic flair|Drawing,CAD and 3D,Models|Drafter,Engineering assistant,Parts designer
acc|The money manager|Keep a shop’s books,Calculate profits and taxes,Plan investments|Careful,Trustworthy,Organized|Numbers,Financial planning,Order|Accountant,Finance officer,Audit assistant
mkt|The salesperson|Earn loyal customers,Plan a promotion,Run a shop|Confident,Empathetic,Entrepreneurial|Sales,Shopping trends,Conversation|Salesperson,Store manager,Business owner
off|The coordinator|Manage appointments,Welcome visitors,Use Word and Excel|Organized,Communicative,Calm|Documents,Events,Hospitality|Administrator,Secretary,Receptionist
dig|The digital creator|Sell online via livestream,Make short videos,Build a brand|Trend-aware,Creative,Business-minded|Social media,Online sales,Graphics and video|Digital marketer,Content creator,Online retailer
home|The craft artist|Sew an outfit,Arrange flowers,Decorate an event|Artistic,Meticulous,Kind|Crafts,Fashion,Decoration|Tailor,Florist,Craft entrepreneur
food|The chef|Cook a signature dish,Bake desserts,Open a cafe|Agile,Sensitive to flavors,Caring|Cooking,Baking,Tasting food|Chef,Restaurant owner,Hotel catering
`
  .trim()
  .split("\n");
for (const row of profiles) {
  const [id, nick, acts, traits, likes, jobs] = row.split("|"),
    d = QUIZ_DEPARTMENTS[id];
  dict.set(d.nick, nick);
  const name = english(d.name);
  dict.set("น้องปลาทู" + d.name, "Platoo · " + name);
  dict.set("สาขาวิชา" + d.name, name);
  dict.set(
    d.about,
    "You enjoy " +
      likes
        .toLowerCase()
        .split(",")
        .join(", ")
        .replace(/, ([^,]+)$/, " and $1") +
      "."
  );
  dict.set(
    "จบไปเป็น: " + d.jobs.join(" · "),
    "Careers · " + jobs.split(",").join(" · ")
  );
  for (const [keys, values] of [
    [d.acts, acts],
    [d.traits, traits],
    [d.likes, likes],
    [d.jobs, jobs],
  ]) {
    const entries = values.split(",");
    keys.forEach((key, j) => {
      if (!dict.has(key)) dict.set(key, entries[j]);
    });
  }
}

// Keep the rendered controls and camera alive during language switches.
// Store Thai text only on live UI nodes. Never translate a visitor's messages.
export function installLanguage(root, app) {
  const button = root.querySelector("#language");
  const original = new WeakMap();
  const attrs = ["aria-label", "title", "placeholder", "alt"];
  function localize(node, key, value) {
    if (!value) return;
    const saved = original.get(node) ?? {};
    if (saved[key]?.en === value && isEnglish()) return;
    const th = saved[key]?.en === value ? saved[key].th : value;
    const text = th.trim();
    const en =
      node.parentElement?.dataset?.en && !key
        ? node.parentElement.dataset.en
        : th.replace(text, () => english(text));
    if (en !== th) {
      saved[key] = { en, th };
      original.set(node, saved);
    }
    const result = isEnglish() ? en : th;
    if (result !== value) {
      if (key) node.setAttribute(key, result);
      else node.nodeValue = result;
    }
  }
  function visit(node) {
    if (node.nodeType === 3) {
      if (
        !node.parentElement?.closest(".mine,.reply,svg,style,script,#language,#attractLang")
      )
        localize(node, "", node.nodeValue);
      return;
    }
    if (node.nodeType === 1) {
      if (node.matches("svg,style,script,#language,#attractLang,.mine,.reply")) return;
      for (const attr of attrs)
        if (node.hasAttribute(attr))
          localize(node, attr, node.getAttribute(attr));
    }
    for (const child of node.childNodes) visit(child);
  }
  const observer = new MutationObserver(records => {
    if (!isEnglish()) return;
    for (const m of records) {
      if (m.type === "attributes")
        localize(
          m.target,
          m.attributeName,
          m.target.getAttribute(m.attributeName)
        );
      else if (m.type === "characterData") visit(m.target);
      else for (const node of m.addedNodes) visit(node);
    }
  });
  function apply(en) {
    document.documentElement.lang = en ? "en" : "th";
    root.host.dataset.lang = en ? "en" : "th";
    button.textContent = en ? "TH" : "EN";
    button.lang = en ? "th" : "en";
    button.title = en ? "เปลี่ยนเป็นภาษาไทย" : "Switch to English";
    button.setAttribute("aria-label", button.title);
    visit(root);
    visit(app);
  }
  let lang;
  try {
    lang = localStorage.getItem("kioskLanguage");
  } catch {}
  apply(lang === "en");
  for (const node of [root, app])
    observer.observe(node, {
      attributes: true,
      attributeFilter: attrs,
      subtree: true,
      childList: true,
      characterData: true,
    });
  /** Switch to English (true) or Thai (false), and keep the choice. */
  function set(en) {
    apply(en);
    try {
      localStorage.setItem("kioskLanguage", document.documentElement.lang);
    } catch {}
  }
  button.onclick = () => set(!isEnglish());
  return { set };
}
export function englishAnswer(q) {
  const query = q.toLowerCase();
  const website = "https://" + facts.website;
  if (/apply|admission|enroll/.test(query))
    return {
      text:
        "Contact Registration for application dates and documents. Call " +
        facts.phone +
        " during office hours (08:00–16:30).",
      id: "personnel-registration",
    };
  if (/program|study|courses|major|department/.test(query))
    return {
      text: "Explore industrial technology, business, home economics and food programs.",
      view: "departments",
    };
  if (/hours|open|contact|phone|address|about|college history/.test(query))
    return {
      text:
        "Samut Songkhram Technical College\n89 Moo 12, Ekkachai Road, Lat Yai, Mueang, Samut Songkhram 75000\n08:00–16:30 · " +
        facts.phone +
        "\n" +
        facts.email +
        "\n" +
        website,
      id: "discipline-dept",
    };
  if (/news|events/.test(query))
    return { text: "Check the latest college announcements.", view: "news" };
  if (/map/.test(query))
    return {
      text: "Tap a building to see its details or directions.",
      view: "map",
    };
  if (/^(hi|hello|hey)\b/.test(query))
    return {
      text: "Hi, I’m Nong Platoo. Ask me about a building, a program or admissions.",
    };
  const key = query
    .replace(
      /^(where (is|are)|how (can|do) i get to|take me to|directions to|find)\s+(the )?/,
      ""
    )
    .replace(/[?!.]/g, "")
    .trim();
  const b =
    key &&
    CAMPUS_BUILDINGS.find(
      b =>
        [b.name, b.shortName].some(n =>
          english(n).toLowerCase().includes(key)
        ) ||
        (key === "registration office" && b.id === "personnel-registration")
    );
  if (b) return { text: english(b.name) + "\n" + info[b.id], id: b.id };
  return {
    text: "I couldn’t find that in the local guide. Try a shorter place name or check campus services.",
    view: "services",
  };
}
