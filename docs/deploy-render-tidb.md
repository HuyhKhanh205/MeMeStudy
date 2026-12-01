# Deploy MeMeStudy lâu dài: Render (web + API) + TiDB Cloud (database) — miễn phí

Sau khi làm xong, MeMeStudy có **một link HTTPS cố định** (vd. `https://memestudy.onrender.com`):

- mở trên máy tính / iPhone / Android bằng trình duyệt là dùng được ngay (bản web);
- app Android (APK) gọi API ở `https://…/api`;
- không cần bật máy tính hay ngrok.

```
Trình duyệt / APK ── HTTPS ──► Render (Docker: Tomcat + Jersey + bản web Expo) ── TLS ──► TiDB Cloud Starter
                                         └──► Gemini API (key ở biến môi trường)
```

## Giới hạn của gói miễn phí (đã kiểm tra 01/12/2026)

| Dịch vụ | Miễn phí | Lưu ý |
| --- | --- | --- |
| **Render** Web Service `free` | 512 MB RAM, 750 giờ/tháng, 5 GB băng thông/tháng, không cần thẻ | **Ngủ sau 15 phút không có ai truy cập.** Lần mở đầu tiên sau đó chờ khoảng 1 phút để máy chủ khởi động lại. Vượt 5 GB băng thông thì service bị tạm dừng tới tháng sau. |
| **TiDB Cloud Starter** (tương thích MySQL) | 5 GiB dữ liệu, 50 triệu Request Unit/tháng, không cần thẻ | Bắt buộc TLS. Mỗi dòng tối đa 6 MB (vì vậy audio câu hỏi giới hạn 5 MB). |

> Trước buổi chấm / demo: mở link trước 2 phút cho máy chủ "thức dậy".

## Đã chuẩn bị sẵn trong repo

| File | Nội dung |
| --- | --- |
| `Dockerfile` | 3 bước: build bản web Expo (`EXPO_PUBLIC_API_URL=/api`) → biên dịch backend → image chạy chỉ có JRE, user không phải root, `APP_ENV=production`, JVM gọn cho 512 MB RAM. |
| `render.yaml` | Blueprint của Render: service `memestudy`, gói `free`, vùng Singapore, health check `/api/health`, tự sinh `JWT_SECRET`, hỏi `DB_URL` / `DB_USER` / `DB_PASSWORD` / `GOOGLE_API_KEY` khi tạo. |
| `scripts/chuyen-du-lieu-len-tidb.ps1` | Chép toàn bộ dữ liệu MariaDB ở máy (tài khoản, đề, câu hỏi, bài làm, lớp…) lên TiDB và đối chiếu số dòng từng bảng. |

Backend đã chạy thử trên TiDB v8.5 (Docker ở máy): toàn bộ 11 bộ kiểm tra (269 trường hợp) đều qua, kể cả khi bật pool kết nối.

## Bước 1 — Tạo database trên TiDB Cloud (Khánh)

1. Vào <https://tidbcloud.com>, đăng ký (có thể dùng tài khoản Google / GitHub).
2. **Create Cluster** → chọn **Starter** → Cloud Provider **AWS**, Region **Singapore (ap-southeast-1)** (cùng vùng với Render) → đặt tên `memestudy` → Create.
3. Mở cluster → nút **Connect**:
   - *Connect With*: **General**; ghi lại **HOST** (dạng `gateway01.ap-southeast-1.prod.aws.tidbcloud.com`), **PORT** `4000`, **USERNAME** (dạng `xxxxxxxx.root`);
   - bấm **Generate Password** → lưu mật khẩu vào trình quản lý mật khẩu (TiDB chỉ hiện một lần). **Không** dán vào file trong repo hay vào chat.

## Bước 2 — Chuyển dữ liệu đang có lên TiDB (Khánh, ở máy có MariaDB)

Chạy ở thư mục gốc repo (PowerShell). Script hỏi mật khẩu TiDB (gõ không hiện), tự tạo database `memestudy` trên TiDB:

```powershell
.\scripts\chuyen-du-lieu-len-tidb.ps1 -TidbHost <HOST> -TidbUser '<USERNAME>'
```

- Kết quả cuối: bảng đối chiếu số dòng từng bảng và dòng `== Xong: … số dòng khớp.`
- Chạy lại lần nữa (vd. sau khi có thêm dữ liệu ở máy) thì thêm `-Force` — **dữ liệu đang có trên TiDB sẽ bị ghi đè**.
- Nếu **bỏ qua bước này**: lần đầu khởi động, backend tự tạo bảng + dữ liệu mẫu (`user` / `teacher` / `admin`, mật khẩu `123456`).

## Bước 3 — Tạo service trên Render (Khánh)

1. Đẩy code lên GitHub (nhánh có `render.yaml`, vd. `main` sau khi merge).
2. Vào <https://dashboard.render.com>, đăng nhập bằng **GitHub** → cho Render quyền đọc repo MeMeStudy.
3. **New → Blueprint** → chọn repo → chọn **nhánh** → Render đọc `render.yaml` và hiện service `memestudy`.
4. Điền 4 biến được hỏi:

   | Biến | Giá trị |
   | --- | --- |
   | `DB_URL` | `jdbc:mariadb://<HOST>:4000/memestudy?sslMode=verify-full&pool=true&maxPoolSize=8&minPoolSize=0&maxIdleTime=300&useUnicode=true&characterEncoding=UTF-8` |
   | `DB_USER` | `<USERNAME>` (dạng `xxxxxxxx.root`) |
   | `DB_PASSWORD` | mật khẩu TiDB ở bước 1 |
   | `GOOGLE_API_KEY` | key Gemini (nên tạo **key riêng cho server** ở Google AI Studio). Bỏ trống thì AI dùng lời giải có sẵn / chấm tự luận theo từ khoá. |

   - `sslMode=verify-full`: bắt buộc mã hoá và kiểm tra chứng chỉ TiDB (Let's Encrypt — Java tin sẵn).
   - `pool=true…`: giữ sẵn tối đa 8 kết nối, không phải bắt tay TLS lại ở mỗi truy vấn (một lần mở Trang chủ cần khoảng 15 truy vấn).
5. **Apply** → Render build image (lần đầu khoảng 10 phút) rồi chạy. Theo dõi ở tab **Logs**; thấy `[MariaDB] Kết nối thành công tới: jdbc:mariadb://…` là xong.
6. Link của service hiện ở đầu trang (dạng `https://memestudy.onrender.com` hoặc `https://memestudy-xxxx.onrender.com` nếu tên đã có người dùng).

Từ đó, mỗi lần **push lên nhánh đã chọn**, Render tự build và deploy lại. Biến môi trường sửa ở tab **Environment** của service, không sửa trong `render.yaml`.

## Bước 4 — Kiểm tra sau mỗi lần deploy

1. `https://<link>/api/health` → `"database": "connected"`.
2. Mở `https://<link>` trên máy tính và trên iPhone (Safari): đăng nhập học sinh, giáo viên, quản trị.
3. Học sinh làm và nộp một bài → tải lại trang → Lịch sử còn bài vừa nộp.
4. Luyện theo chủ đề → Từ vựng → một chủ đề: có câu hỏi, chấm ngay.
5. Giáo viên tạo đề có câu tự luận ngắn; học sinh làm, nhận nhận xét của AI.
6. Đổi mật khẩu các tài khoản mẫu (`admin`, `teacher`, `user` — mật khẩu `123456`) trước khi gửi link cho người khác: quản trị viên → Người dùng → Đặt lại mật khẩu.

## Bước 5 — App Android (APK) dùng server mới

1. Sửa `frontend/eas.json`, profile `preview`: `"EXPO_PUBLIC_API_URL": "https://<link>/api"`.
2. Build theo mục 3.5 bước 5 của `docs/ke-hoach-hoan-thien-va-deploy.md` (`npx eas-cli@latest build -p android --profile preview`).

iPhone dùng bản web (Safari → Chia sẻ → **Thêm vào MH chính** để có biểu tượng như app).

## Sự cố thường gặp

| Hiện tượng | Nguyên nhân / cách xử lý |
| --- | --- |
| Mở link chờ lâu rồi mới vào | Service đang ngủ (gói free). Chờ khoảng 1 phút. |
| Deploy **Failed**, log: `No connection available within the specified time (… 30,000 ms)` rồi `APP_ENV=production nhưng không kết nối được database → dừng backend` | Đây là thông báo của pool, che lỗi thật. Ngay dưới có dòng `[MariaDB] Lỗi thật khi nối trực tiếp: …` (từ 01/12/2026) — đọc dòng đó:<br>• `Connect timed out` → TiDB chặn IP của Render: TiDB Cloud → cluster → **Networking** → Public Endpoint phải **Enabled** và firewall cho phép mọi IP (Allow all / `0.0.0.0`–`255.255.255.255`); nếu lúc bấm Connect đã thêm "Current IP" thì chỉ còn máy bạn vào được;<br>• `Unknown database 'memestudy'` → chưa chạy bước 2 (hoặc chạy lỗi);<br>• `Access denied` → sai `DB_USER` / `DB_PASSWORD`;<br>• lỗi `SSL` / `certificate` → sai HOST trong `DB_URL`.<br>Dòng log cũng in máy chủ / database / tài khoản đang dùng (không in mật khẩu) để soát gõ nhầm. |
| Log: `Chưa kết nối được MariaDB (... Access denied ...)` | Sai `DB_USER` / `DB_PASSWORD`. Username TiDB có tiền tố dạng `xxxxxxxx.root`. |
| Log: lỗi SSL / certificate | `DB_URL` thiếu hoặc sai host; phải dùng đúng HOST trong nút Connect (khớp chứng chỉ). |
| Log: `Unknown database 'memestudy'` | Chưa chạy bước 2, hoặc tên database trong `DB_URL` khác `-TidbDatabase`. Tạo database: chạy bước 2, hoặc trên TiDB Cloud → SQL Editor: `CREATE DATABASE memestudy;` |
| Service bị dừng, log `Out of memory` | Vượt 512 MB RAM. Báo lại để giảm heap (`-XX:MaxRAMPercentage` trong `Dockerfile`). |
| Tải audio báo "quá lớn" | Giới hạn 5 MB (TiDB không nhận dòng > 6 MB). Nén mp3 128 kbps hoặc cắt ngắn. |
| Đăng nhập xong bị đẩy ra sau mỗi lần deploy | `JWT_SECRET` bị đổi. Đừng sửa biến này sau khi đã chạy. |

## Kết quả kiểm tra trước khi deploy (01/12/2026, ở máy)

- **TiDB v8.5** (Docker, giống TiDB Cloud Starter): `scripts/chuyen-du-lieu-len-tidb.ps1` chép 19–21 bảng từ database thử, số dòng khớp từng bảng; file dump tạm bị xoá.
- **11 bộ kiểm tra tự động (269 trường hợp)** chạy với backend nối TiDB: đều qua, cả khi không và có `pool=true`. Log backend không có lỗi SQL (TiDB hỗ trợ `ADD COLUMN IF NOT EXISTS`, khoá ngoại, `ON DUPLICATE KEY UPDATE`).
- **TiDB từ chối dòng > 6 MB** (lỗi 8025) → hạ giới hạn audio của câu hỏi từ 10 MB xuống **5 MB** (backend `MediaStore` + app `DraftQuestionCard`).
- **Pool kết nối:** một lần mở Trang chủ (`/user-data`) cần 15 kết nối khi không có pool; bật pool thì dùng lại kết nối, trung bình 174 ms → 111 ms ngay cả ở máy (qua mạng + TLS chênh lệch còn lớn hơn).
- **Chứng chỉ TLS của TiDB Cloud** (vùng Singapore): chuỗi Let's Encrypt → ISRG Root X1, truststore mặc định của Java chấp nhận → `sslMode=verify-full` không cần file CA.
- **Chạy như production** (`APP_ENV=production`, `JWT_SECRET` ngẫu nhiên, bản web build với `/api`, heap 282 MB như container 512 MB): `/api/health` = connected, web ở `/`, link sâu trả về app, `mock-token` → 401; 300 request đồng thời từ 10 luồng (3 vai trò) xong trong 1,6 giây, p95 129 ms; bộ nhớ thực của JVM khoảng 240 MB.
- **`docker build` cả image:** thành công, image 781 MB (`npm ci` 983 gói, `expo export` web khoảng 1 phút, Maven khoảng 2 phút). Trong image: chạy bằng user `memestudy` (không phải root), Java 17.0.21, có thư mục `web/`, **không** có file `.env` / `*.local.properties`.
- **Container giả lập gói free của Render** (`--memory=512m --cpus=0.1`, nối TiDB qua mạng Docker, `pool=true`):
  - khởi động tới khi `/api/health` báo `connected`: **21–22 giây**; lúc chờ dùng khoảng **100 MB RAM**;
  - **11 bộ kiểm tra chạy thẳng vào container: 267/269 qua.** 2 trường hợp hỏng đều ở `short_practice_test` ("diễn đạt khác nhưng cùng nghĩa → AI chấm đúng"): container thử **không có key Gemini** nên chấm dự phòng theo từ khoá — đúng thiết kế; trên Render đặt `GOOGLE_API_KEY` thì AI chấm (2 trường hợp này qua ở các lần chạy có key);
  - RAM cao nhất trong cả đợt kiểm tra **153 MB**, sau tải **165 MB** / 512 MB; không bị OOM, không khởi động lại;
  - tốc độ (0,1 CPU): một người dùng — đăng nhập ~0,7 giây (BCrypt), Trang chủ `/user-data` ~200 ms, các API khác < 10 ms; 10 người cùng lúc (200 request) — trung vị 0,4 giây, p95 2,1 giây;
  - bản web build trong Docker: đăng nhập quản trị vào Tổng quan, console không lỗi.
- Đã xoá container / mạng Docker thử; database thật `memestudy` không bị đụng tới (dữ liệu thử lấy từ bản sao lưu).
