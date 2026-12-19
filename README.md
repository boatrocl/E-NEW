# E-NEW

เว็บแอปนับแคลอรีธีม retro pixel art ใช้ได้ทั้งมือถือและคอม ภาษาไทยเป็นหลัก

- ถ่ายรูปอาหาร แล้ว AI บอกแคลอรี โปรตีน คาร์บ ไขมัน (ใช้ Claude API)
- หรือเลือกเมนูไทย ~90 รายการ แล้วกดเลือกปริมาณ (ครึ่งจาน / 1 จาน / พิเศษ / 2 จาน) ไม่ต้องพิมพ์ตัวเลข
- บันทึกการกินเก็บไว้ในเครื่องของผู้ใช้แต่ละคน (localStorage) ยังไม่มีระบบล็อกอิน

![desktop](docs/screenshot-desktop.jpg)

## รันบนเครื่อง

```
npm install
npm start
```

เปิด http://localhost:5173 (มือถือที่ต่อ Wi-Fi เดียวกันเปิด `http://<IP เครื่องนี้>:5173` ได้)

## เปิดฟีเจอร์ถ่ายรูป (AI)

คัดลอก `.env.example` เป็น `.env` แล้วใส่ `ANTHROPIC_API_KEY=...` (สร้าง key ที่ Claude Console) จากนั้นรีสตาร์ต
ไม่มี key ก็ยังเลือกเมนูได้ตามปกติ ถ้าอยากลองหน้าผลจากรูปโดยไม่ใช้ AI จริง ตั้ง `MOCK_AI=1`

## Deploy บน Vercel

1. Import repo นี้ใน Vercel (Framework Preset: **Other**, ไม่ต้องตั้ง build command)
2. ไปที่ Settings > Environment Variables แล้วเพิ่ม
   - `ANTHROPIC_API_KEY` = key ของคุณ (ถ้าไม่ใส่ แอปยังใช้ได้ แต่ปุ่มถ่ายรูปจะปิด)
   - `RATE_LIMIT_PER_HOUR` = จำนวนรูปต่อชั่วโมงต่อ IP (ค่าเริ่มต้น 20) ใส่หรือไม่ใส่ก็ได้
   - หรือ `MOCK_AI=1` ถ้าอยากเปิดให้เทสหน้าตาโดยไม่เสียค่า AI
3. Deploy

ไฟล์ใน `public/` เป็นหน้าเว็บ ส่วน `api/status.mjs` และ `api/analyze.mjs` เป็น Vercel Functions
ข้อควรรู้: เมื่อเปิดสาธารณะ ใครก็ส่งรูปมาได้และค่า AI จะคิดกับ key ของคุณ ควรตั้ง spend limit ใน Claude Console ไว้ด้วย

## โครงสร้าง

| ไฟล์ | หน้าที่ |
|---|---|
| `public/foods.js` | รายการอาหารไทยและค่าโภชนาการโดยประมาณ (แก้/เพิ่มเมนูที่นี่) |
| `public/app.js` | หน้าจอทั้งหมด |
| `public/icons.js` | ไอคอนพิกเซล 12x12 (ไม่ใช้ emoji) |
| `lib/core.mjs` | ส่งรูปไปวิเคราะห์กับ Claude + rate limit (ใช้ร่วมกันทั้งเครื่องและ Vercel) |
| `server.mjs` | เซิร์ฟเวอร์สำหรับรันบนเครื่อง |
| `api/*.mjs` | Vercel Functions |
| `scripts/build-fonts.mjs` | สร้างไฟล์ฟอนต์ใน `public/fonts` (`npm run fonts`) |

## ฟอนต์

- [Pixelify Sans](https://fonts.google.com/specimen/Pixelify+Sans) สำหรับตัวอังกฤษและตัวเลข (SIL OFL 1.1)
- [GNU Unifont](https://unifoundry.com/unifont/) ตัดเฉพาะอักษรไทยและอังกฤษ สำหรับภาษาไทย (SIL OFL 1.1)

ค่าแคลอรีทั้งหมดเป็นค่าประมาณ ไม่ใช่คำแนะนำทางการแพทย์
