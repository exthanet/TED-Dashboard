# ตัวเชื่อม TERO Dashboard กับ Claude (รุ่นในเครื่อง)

ใช้ขอรายงานที่ไม่มีใน dashboard โดยถามในแอป Claude

- อ่านอย่างเดียว ไม่มีรายได้ อ่าน `dashboardCache` จาก Firebase ชุดเดียวกับที่ dashboard เปิด ยอดจึงตรงกัน (อัปเดตตามรอบ sync)
- ถ้ายังไม่ได้ตั้ง key หรือต่อ Firebase ไม่ได้ จะใช้ backup ล่าสุดใน `backups/daily` และบอกในคำตอบ
- ตัวเชื่อมเป็นคนรวมยอด Claude เลือกว่าจะถามอะไรและเขียนคำตอบ ผลที่ถามจะถูกส่งให้ Claude
- ใช้ได้เฉพาะเครื่องที่มี key หรือ backup ห้ามแจก key ให้คนอื่น คนอื่นใช้ได้เมื่อย้ายตัวเชื่อมขึ้น server

## สร้าง key (ทำครั้งเดียว โดยผู้ดูแลโปรเจกต์)

1. Google Cloud Console > เลือกโปรเจกต์ Firebase ของ dashboard > IAM & Admin > Service Accounts > Create service account ชื่อ `claude-read`
2. ให้ role **Cloud Datastore Viewer** เพียงอันเดียว
3. เปิดบัญชีนั้น > Keys > Add key > Create new key > JSON
4. ย้ายไฟล์ไปที่ `.secrets/firebase-claude-read.json` ของโปรเจกต์หลัก (โฟลเดอร์นี้ไม่ขึ้น git)

key นี้อ่านได้ทั้งฐานข้อมูล รวมรายได้และ token ของระบบ sync ตัวเชื่อมขอเฉพาะ `masterData/meta` กับ `dashboardCache` แต่ไฟล์ต้องเก็บเป็นความลับ ถ้าหลุดให้ลบ key ใน Console ทันที ตัวเชื่อมไม่รับ key ของระบบ sync เพราะเขียนข้อมูลได้

## ติดตั้งในแอป Claude

1. `node scripts/build-claude-extension.mjs` ได้ไฟล์ `output/claude-connector/tero-dashboard.mcpb`
2. ในแอป Claude เปิด Settings > Extensions > Advanced settings > Install Extension แล้วเลือกไฟล์นั้น
3. เลือกไฟล์ key และโฟลเดอร์ `backups/daily` ของโปรเจกต์หลัก แล้วเปิดสวิตช์
4. เปิด dashboard ในเครื่อง กด "ถาม Claude" พิมพ์คำถาม แล้วกด "เปิดในแอป Claude" และกดส่งในแอป

## ไฟล์

- `lib/claude/reportQuery.ts` นับและจัดกลุ่ม
- `lib/claude/liveRows.ts` อ่านชุดข้อมูลย่อจาก Firebase
- `scripts/claude-connector.mjs` ตัวเชื่อม (`--check` ดูว่าอ่านจากที่ไหน)
- `lib/claude/askLink.ts`, `components/dashboard/sections/AskClaude.tsx` ปุ่มใน dashboard แสดงเฉพาะตอนรันในเครื่อง
- `tests/claude-connector.test.mjs`, `tests/claude-live.test.mjs`
