# คู่มือ TERO Digital Dashboard (ภาษาไทย)

คู่มือเลือกไฟล์ที่ต้องแก้: [โครงสร้างโปรเจกต์ภาษาไทย](PROJECT_STRUCTURE_TH.md)

## ภาพรวม

โปรเจกต์นี้เป็น React/Vinext Dashboard สำหรับวิเคราะห์ Performance ของรายการ TV และ Digital Platform รวมถึง Affiliate Program Report

## โครงสร้างไฟล์

- `app/dashboard.tsx` — ประกอบส่วนต่าง ๆ ของหน้าจอ
- `hooks/useDashboard.ts` — state, ตัวกรอง และคำสั่งจัดการข้อมูล
- `lib/dashboard/` — ชนิดข้อมูล สูตรคำนวณ และการแปลงข้อมูล
- `app/globals.css` — ลำดับนำเข้า CSS จาก `styles/`
- `components/dashboard/` — แยกเป็น sections, shared, charts รวมถึง Affiliate และ TV Zone Map
- `data/` — ไฟล์ข้อมูลในเครื่อง (master-data, affiliate, youtube-revenue) อยู่ใน `.gitignore` ไม่ขึ้นเว็บ
  เว็บอ่านข้อมูลจาก Firestore เท่านั้น; ข้อมูลใหม่นำเข้าผ่านปุ่มนำเข้าในหน้าเว็บ (admin)
- `scripts/` — สคริปต์รวม/แปลงข้อมูล
- `docs/` — คู่มือและ Data Dictionary

## รันในเครื่อง

`npm install` แล้วรัน `npm run dev` จากนั้นเปิด `http://localhost:5173`

## ตรวจสอบก่อนส่งงาน

รัน `npm test` เพื่อ Build โปรเจกต์และรัน UI tests ทั้งหมด

## อัปเดต Affiliate Data

KPI ใช้แถว `Total` จากไฟล์ต้นฉบับ ส่วน Content/Product table เป็นรายการ Top 500 และต้องดู Coverage ประกอบเสมอ สคริปต์หลักคือ `scripts/build-affiliate-data.cjs`

## TV Rating Zone Map

ระบบใช้ Segment ที่มีอยู่จริง ได้แก่ BKK, Urban, BKK & Urban และ Rural สีเข้มหมายถึง Rating สูงกว่า โซน BKK/Urban อาจทับซ้อนกันตามนิยามต้นฉบับ จึงห้ามนำไปบวกเป็นประชากรรวมโดยตรง

## หลักการแก้ไขโค้ด

- แก้ลำดับ UI ที่ `app/dashboard.tsx` และเนื้อหาแต่ละส่วนที่ `components/dashboard/sections/`
- แก้ Affiliate ที่ `components/dashboard/AffiliateReport.tsx`
- แก้หน้าค้นหา: การอ่านคำถามที่ `lib/dashboard/ask.ts` การคำนวณที่ `lib/dashboard/askAnswer.ts` หน้าจอที่ `components/dashboard/sections/AskSection.tsx`
- แก้หน้า TV Rating ที่ `components/dashboard/sections/TvRatingPage.tsx`
- แก้สี/spacing/layout ที่ `styles/`
- ก่อน commit ทุกครั้งให้รัน `npm test`

## กฎตัวกรอง (ใช้กับทุกหน้า รวมถึงหน้าใหม่)

- ทุกหน้าใช้ตัวกรอง **รายการ** (แถบบนสุด) และ **วันเดือนปี** ชุดเดียวกับหน้าภาพรวม ค่าที่เลือกตามไปทุกหน้า ห้ามสร้างตัวกรองรายการ/วันที่ของตัวเองในหน้า
- หน้าใหม่: เพิ่มชื่อหน้าใน `lib/dashboard/pageFilters.ts` ก่อน แล้วรับ `program`, `startDate`, `endDate` จาก `model` ใน `app/dashboard.tsx`
- ยกเว้น **ค้นหา** (ใช้ตามคำถาม), **ผู้ติดตาม** และ **เว็บไซต์** (เลือกช่วงวันในหน้าเอง): `own` ไม่มีตัวกรองกลาง
- ชนิด: `all` = ครบทุกตัวกรอง · `dates` = รายการ + วันเดือนปี · `month` = ข้อมูลมีเป็นรายเดือนเท่านั้น · `none` = ไม่มีข้อมูลให้กรอง
- `tests/page-filters.test.mjs` จะไม่ผ่านถ้าหน้าใหม่ไม่ได้ลงทะเบียน หรือมีตัวกรองวันที่ของตัวเอง

## เว็บไซต์ (GA4 + Search Console)

- sync รายวันอ่านรายชื่อเว็บจาก `syncSecrets/websites` แล้วเขียน `websiteStats/daily` (รายวันทุกเว็บ) และ `websiteStats/site-{id}` (รายการของแต่ละช่วง) และ `websiteStats/keywords-{id}-{ช่วง}` (คำค้น Google ทุกคำ) เบราว์เซอร์อ่านได้อย่างเดียว
- เว็บที่ดึงไม่สำเร็จจะใช้ข้อมูลเดิมต่อ และ sync ส่วนอื่นไม่หยุด
- ตัวเลข GA4 ไม่รวมประเทศใน `EXCLUDED_COUNTRIES` (`lib/integrations/websiteCollect.ts`) เพราะเป็นบอท ยอดดิบเก็บไว้ใน `rawViews` / `rawSessions`
- Site health / SEO / AEO: sync อ่านจาก Ahrefs API สัปดาห์ละครั้งต่อเว็บ (ราว 300 units) เมื่อมี GitHub Secret `AHREFS_API_KEY` แล้วเก็บใน `websiteStats/ahrefs-{id}` ถ้ายังไม่มี key ส่วนนี้จะไม่แสดง
- เพิ่มเว็บ: ให้สิทธิ์อ่าน GA4 และ Search Console กับ service account ของ sync แล้วรัน `scripts/website-stats.mjs --config=... --setup --write` · เว็บที่เป็นของรายการเดียวใส่ `program` (เช่น Hitzradio) · เว็บที่คนเข้าจากสิงคโปร์/จีนเป็นคนจริงใส่ `allCountries: true` · ห้ามใส่เลข GA4 property ใน repo
