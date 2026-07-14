# Tài Xỉu — Chơi Cùng Bạn Bè (Demo Xu Ảo)

Bản gộp chung: **1 project duy nhất**, deploy **1 lần** lên Render, ra **1 link duy nhất** —
ai cũng dùng đúng link đó để vừa mở giao diện vừa chơi chung, không cần nhập địa chỉ server thủ công nữa.

Chỉ dùng xu ảo (bắt đầu với 100.000 xu/người) — không nạp/rút tiền thật.

## Cấu trúc

```
taixiu-app/
├── server.js          # Node.js + Express + Socket.IO — vừa phục vụ giao diện, vừa chạy game
├── package.json
├── .gitignore
└── public/
    └── index.html      # Giao diện chơi — tự động kết nối vào server đang chạy nó
```

## Chạy thử trên máy (localhost)

Mở Terminal trong VS Code (thư mục gốc `taixiu-app`):

```bash
npm install
npm start
```

Thấy dòng `Tai Xiu realtime app listening on port 3001` là chạy được. Mở trình duyệt vào:

```
http://localhost:3001
```

Giao diện tự kết nối, không cần nhập gì thêm.

## Đưa lên GitHub

Trong Terminal (thư mục gốc `taixiu-app`):

```bash
git init
git add .
git commit -m "Tai Xiu app"
git branch -M main
git remote add origin https://github.com/<ten-github-cua-ban>/taixiu-app.git
git push -u origin main
```

(Tạo repo trống tên `taixiu-app` trên GitHub trước khi chạy lệnh `push`.)

## Deploy lên Render

1. render.com → **New +** → **Web Service**
2. Chọn repo `taixiu-app` vừa push
3. Cấu hình:
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Instance Type**: Free
4. Vào tab **Environment** → thêm biến `ADMIN_KEY` = mật khẩu admin riêng của bạn (đừng dùng mặc định)
5. Bấm **Create/Deploy Web Service**, đợi build xong, lấy link dạng `https://ten-app.onrender.com`

Gửi **đúng 1 link đó** cho bạn bè — ai mở link cũng vào chung 1 phòng chơi, không cần cài gì thêm.

## Luật chơi (minh bạch)

- Server lắc 3 xúc xắc bằng `crypto.randomInt`, chỉ tính sau khi đóng vòng cược.
- **Tài**: tổng 11–17. **Xỉu**: tổng 4–10.
- **Bão** (3 xúc xắc giống nhau): cả Tài và Xỉu đều thua — luật phổ biến, áp dụng như nhau cho mọi người.
- Tỷ lệ ăn 1:1.

## Admin cộng/trừ xu

Bấm nút **⚙ Admin** trên giao diện → nhập mã admin (biến `ADMIN_KEY` bạn đặt) + tên người chơi
(đúng như họ đặt) + số xu (âm để trừ) → **Cộng xu**.

## Chưa có (ngoài phạm vi bản demo)

Nạp/rút tiền thật, JWT/2FA, admin dashboard doanh thu, database lưu trữ lâu dài — những phần này
cần giấy phép kinh doanh cá cược hợp pháp vì liên quan tiền thật nên không nằm trong bản chơi vui này.
Số dư hiện lưu trong bộ nhớ (RAM) — server restart thì mọi người về lại 100.000 xu.
