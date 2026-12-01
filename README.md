# 🦉 MeMeStudy

**Ứng dụng luyện thi tiếng Anh cho học sinh tiểu học theo phong cách trò chơi** — Android, iPhone (web) và máy tính.

Học sinh vượt qua từng **vòng thi**, luyện tập theo chủ đề, ôn lại câu sai và hỏi **Cú AI** vì sao mình sai. Giáo viên soạn đề (tải PDF/Word lên để AI tách câu hỏi, hoặc nhờ AI soạn theo chủ đề), giao cho lớp và theo dõi điểm từng em. Quản trị viên duyệt giáo viên, quản lý đợt thi và xem thống kê toàn hệ thống.

Bài tập lớn môn **Lập trình di động** · Nhóm: **Minh Khánh**, **Chìu Kim Thi**.

## Dùng thử ngay

| | Link | Ghi chú |
| --- | --- | --- |
| 🌐 **Web** (máy tính, iPhone, Android) | **https://memestudy.onrender.com** | iPhone: Safari → Chia sẻ → **Thêm vào MH chính** để dùng như app |
| 🤖 **APK Android** | [Trang build EAS (có mã QR)](https://expo.dev/accounts/huynhminhkhanh/projects/memestudy/builds/a5e34b1f-515b-42ec-9a74-1d73a0bd078e) | Bản 1.0.0, gọi server online |
| 💚 **Trạng thái server** | [/api/health](https://memestudy.onrender.com/api/health) | `"database":"connected"` là server chạy tốt |
| 📱 **Hướng dẫn cài đặt** | [docs/huong-dan-cai-dat.md](docs/huong-dan-cai-dat.md) | Android (APK), iPhone (web), máy tính |

> Server dùng gói miễn phí của Render: **ngủ sau 15 phút không có ai truy cập**, lần mở đầu tiên sau đó chờ khoảng 1 phút. Trước buổi demo nên mở link trước 1–2 phút.

## Mục lục

- [Tính năng](#tính-năng)
- [Kiến trúc & công nghệ](#kiến-trúc--công-nghệ)
- [Cấu trúc thư mục](#cấu-trúc-thư-mục)
- [Chạy dự án ở máy](#chạy-dự-án-ở-máy)
- [Tài khoản demo](#tài-khoản-demo)
- [Biến môi trường](#biến-môi-trường)
- [Deploy & build](#deploy--build)
- [Kiểm tra code](#kiểm-tra-code)
- [Hạn chế đã biết](#hạn-chế-đã-biết)
- [Tài liệu](#tài-liệu)

## Tính năng

### Học sinh
- **Vòng thi theo đợt:** mỗi vòng 3 bài × 10 câu; làm xong vòng trước mới mở vòng sau. Đồng hồ đếm ngược, hết giờ tự nộp; câu **nghe** (audio hoặc giọng máy đọc), câu **hình**, câu **tự luận ngắn** do AI chấm theo nghĩa.
- **Kết quả:** điểm thang 100, số sao, đáp án + lời giải từng câu, nút **"Hỏi Cú AI vì sao sai?"**, nhận xét của giáo viên.
- **Luyện tập:** ôn nhanh 10 câu ngẫu nhiên, hoặc theo chủ đề — **Từ vựng** (10 chủ đề), **Ngữ pháp** (8 thì / điểm ngữ pháp), Nghe, Hình ảnh, Tự luận; chấm ngay từng câu. Kho câu của mỗi chủ đề được Cú AI soạn thêm khi cần.
- **Sổ tay lỗi sai** ôn theo hộp Leitner (1 → 3 → 7 → 14 ngày), **XP / cấp độ / chuỗi ngày học**, **bảng xếp hạng** lớp / toàn trường.
- **Vào lớp bằng mã** để nhận đề giáo viên giao; lịch sử bài làm; hồ sơ, đổi mật khẩu.

### Giáo viên
- Tự đăng ký, **chờ quản trị viên duyệt**. Giao diện tối giản: Tổng quan · Đề thi · Lớp · Câu hỏi · Tài khoản.
- **Soạn đề** bằng 3 cách: tải **PDF / Word / ảnh** để Gemini tách câu hỏi · nhờ **Gemini soạn theo chủ đề** · soạn thủ công. Câu trắc nghiệm hoặc tự luận ngắn, gắn **ảnh / audio / lời đọc giọng máy**.
- **Cài đặt đề:** ẩn/hiện, giờ mở – đóng, số lần làm, xáo trộn câu/đáp án, khi nào cho xem điểm / xem lại, chống gian lận (chặn chụp màn hình, tự nộp khi rời app quá N lần), giao cho lớp nào.
- **Chi tiết đề:** bảng điểm từng học sinh, thống kê từng câu (tỉ lệ đúng, đáp án hay chọn), viết nhận xét, xuất Excel (CSV), sửa câu hỏi, nhân bản, cho làm lại.
- **Lớp học:** mã tham gia 6 ký tự, tạo tài khoản hàng loạt (mật khẩu ngẫu nhiên, xuất file phát cho học sinh).
- Chỉ sửa / xoá đề **của mình**; đề của giáo viên khác chỉ xem và nhân bản.

### Quản trị viên
- **Tổng quan hệ thống:** người dùng, bài nộp 14 ngày, học sinh hoạt động, lượt dùng AI, giáo viên / lớp tích cực.
- **Người dùng:** duyệt giáo viên, khoá / mở khoá (token cũ mất hiệu lực ngay), đổi vai trò, đặt lại mật khẩu, tạo tài khoản giáo viên / quản trị.
- **Đợt thi & vòng thi:** tạo đợt mới (nhân bản vòng + bài + câu hỏi), chọn đợt đang diễn ra, sửa vòng, tạm khoá vòng, sửa câu hỏi bài của vòng.
- **Nhật ký thao tác:** ai tạo / sửa / xoá đề, lớp, tài khoản, đợt thi; đăng nhập sai nhiều lần.

### Chung
- Giao diện học sinh kiểu trò chơi (mascot, confetti, sao, hiệu ứng chuyển câu), hỗ trợ xoay ngang, tablet, web.
- **Máy chủ quyết định mọi luật:** chấm điểm, giờ mở/đóng, số lần làm, che điểm; đáp án chỉ gửi về khi được phép xem lại.
- Chế độ **mock** chạy app không cần backend (để demo giao diện).

## Kiến trúc & công nghệ

```
 App Android (APK)  ─┐
 Web / iPhone (PWA) ─┼── HTTPS ──►  Backend Java (Tomcat + Jersey)  ── JDBC/TLS ──►  MariaDB / TiDB Cloud
 Expo Go (dev)      ─┘               phục vụ luôn bản web ở "/"         └──► Google Gemini (AI)
```

| Phần | Công nghệ |
| --- | --- |
| App (`frontend/`) | Expo SDK 57, React Native 0.86, React 19, TypeScript 6, React Navigation 7, Redux Toolkit + RTK Query, Axios, Tamagui, Reanimated 4, expo-audio, expo-speech, expo-secure-store |
| Backend (`backend/`) | Java 17, Apache Tomcat 10.1 (nhúng), Jersey (JAX-RS), JWT (jjwt), BCrypt, JDBC (MariaDB Connector/J) |
| Database (`database/`) | MariaDB 10.6+ ở máy · TiDB Cloud Starter (tương thích MySQL) khi deploy. Backend tự tạo bảng + dữ liệu mẫu khi database trống |
| AI | Google Gemini (`google-genai`): giải thích câu sai, đọc đề, soạn đề, chấm tự luận, soạn câu luyện tập. Hỗ trợ Claude (`anthropic-java`). Key chỉ nằm ở backend |
| Deploy | Docker (web + API trong một image) trên **Render**, database **TiDB Cloud**, APK qua **EAS Build** |

## Cấu trúc thư mục

```
MeMeStudy/
├── frontend/                   # App Expo (Android, iOS, web)
│   ├── src/
│   │   ├── screens/            # auth/ (đăng nhập, đăng ký, chờ duyệt) · user/ (học sinh) · admin/ (giáo viên + quản trị)
│   │   ├── navigation/         # RootNavigator chọn giao diện theo vai trò
│   │   ├── components/         # game/ (giao diện học sinh), teacher/ (giao diện tối giản), motion.tsx
│   │   ├── services/           # Gọi API (http.ts); mock/ = dữ liệu giả
│   │   ├── store/              # Redux Toolkit + RTK Query (api.ts)
│   │   └── hooks/ types/ theme/ utils/
│   ├── public/                 # index.html, manifest, biểu tượng cho bản web / iPhone
│   ├── app.json · eas.json     # Cấu hình app và build APK
│   └── .env.example
├── backend/                    # API Java 17
│   ├── src/main/java/com/memestudy/backend/
│   │   ├── TomcatServer.java   # Điểm chạy (main)
│   │   ├── resource/           # Endpoint /api/...
│   │   ├── store/ db/          # Truy vấn dữ liệu, kết nối database, migration
│   │   ├── ai/                 # Gemini / Claude
│   │   └── security/ filter/ config/ web/
│   ├── db.local.properties.example
│   └── ai.local.properties.example
├── database/                   # memestudy_mariadb.sql (bảng + dữ liệu mẫu)
├── docs/                       # Hướng dẫn cài đặt, deploy, API, báo cáo, kế hoạch
├── scripts/                    # demo-online.ps1, chuyen-du-lieu-len-tidb.ps1
├── Dockerfile                  # Image deploy: build web + backend
└── render.yaml                 # Blueprint của Render
```

## Chạy dự án ở máy

### Yêu cầu

| Phần mềm | Phiên bản | Dùng cho |
| --- | --- | --- |
| [Node.js](https://nodejs.org) | 22 trở lên | App (Expo) |
| [Java JDK](https://adoptium.net) | 17 trở lên | Backend |
| [MariaDB](https://mariadb.org/download/) | 10.6 trở lên (nhóm dùng 12.2) | Database |
| [IntelliJ IDEA](https://www.jetbrains.com/idea/) hoặc [Maven](https://maven.apache.org) 3.9 | | Chạy backend |
| [Expo Go](https://expo.dev/go) trên điện thoại | | Chạy app trên máy thật khi phát triển |

```powershell
git clone https://github.com/HuyhKhanh205/MeMeStudy.git
cd MeMeStudy
```

### Cách 1 — Chỉ xem giao diện (mock, không cần backend, ~5 phút)

```powershell
cd frontend
Copy-Item .env.example .env      # mặc định EXPO_PUBLIC_USE_MOCK=true
npm install
npx expo start                   # bấm w để mở web, hoặc quét QR bằng Expo Go
```

Chế độ mock không có lớp học, sổ tay lỗi sai, bảng xếp hạng, luyện tập theo chủ đề (cần backend).

### Cách 2 — Chạy đầy đủ (MariaDB + backend + app)

**Bước 1. Database.** Cài MariaDB, để dịch vụ chạy ở cổng `3306`. Không cần tạo bảng: lần đầu khởi động, backend tự tạo database `memestudy` và nạp `database/memestudy_mariadb.sql`. Khai báo mật khẩu `root` của MariaDB trong file riêng (đã có trong `.gitignore`):

```powershell
Copy-Item backend/db.local.properties.example backend/db.local.properties
# mở file và điền db.password=<mật khẩu root MariaDB>
```

**Bước 2. Backend** — chọn một cách:

- **IntelliJ IDEA:** mở thư mục `backend/`, chạy `TomcatServer.java` (nút ▶).
- **Maven** (trong thư mục `backend/`):
  ```powershell
  mvn compile exec:java
  ```

Mở **http://localhost:8080/api/health** — thấy `"database": "connected"` là xong (`"in-memory"` nghĩa là chưa nối được MariaDB, dữ liệu chỉ lưu tạm).

- **Bật AI** (Cú AI, đọc đề, soạn đề, chấm tự luận): lấy key miễn phí ở [Google AI Studio](https://aistudio.google.com/apikey), rồi
  ```powershell
  Copy-Item backend/ai.local.properties.example backend/ai.local.properties
  # điền GOOGLE_API_KEY=<key>
  ```
  Không có key app vẫn chạy: hiện lời giải có sẵn, chấm tự luận theo từ khoá.
- **Cổng 8080 bị chiếm:** đặt `$env:PORT="8090"` trước khi chạy và sửa `EXPO_PUBLIC_API_URL` tương ứng.

**Bước 3. App.** Trong `frontend/.env`:

```
EXPO_PUBLIC_API_URL=http://localhost:8080/api
EXPO_PUBLIC_USE_MOCK=false
```

```powershell
cd frontend
npm install
npx expo start --clear           # w = web · quét QR bằng Expo Go = điện thoại
```

**Chạy trên điện thoại thật (Expo Go):** điện thoại và máy tính chung Wi-Fi; đổi `localhost` thành IP LAN của máy (xem bằng `ipconfig`, vd. `http://192.168.1.10:8080/api`), rồi chạy lại `npx expo start --clear`.

### Cách 3 — Demo online từ máy tính (không cần deploy)

Backend phục vụ luôn bản web nên chỉ cần một địa chỉ. Ở thư mục gốc repo:

```powershell
.\scripts\demo-online.ps1          # lần đầu tự build web; sửa frontend xong thì thêm -Build
```

Mở http://localhost:8080. Cho máy khác / iPhone truy cập qua [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/) (miễn phí, không cần tài khoản):

```powershell
cloudflared tunnel --url http://localhost:8080
```

## Tài khoản demo

Dữ liệu mẫu có 3 tài khoản, mật khẩu đều là `123456`:

| Vai trò | Tên đăng nhập | Giao diện |
| --- | --- | --- |
| Học sinh | `user` | Trang chủ · Vòng thi · Lịch sử · Cá nhân |
| Giáo viên | `teacher` | Tổng quan · Đề thi · Lớp · Câu hỏi · Tài khoản |
| Quản trị | `admin` | Tổng quan hệ thống · Người dùng · Đợt thi · Đề thi · Tài khoản |

- **Chạy ở máy:** mỗi lần khởi động, backend đưa mật khẩu 3 tài khoản này về `123456` cho tiện demo.
- **Server online (`APP_ENV=production`):** mật khẩu đã đổi được giữ nguyên. **Hãy đổi mật khẩu 3 tài khoản này** (đăng nhập `admin` → Người dùng → Đặt lại mật khẩu) vì ai có link cũng thử được `123456`.

## Biến môi trường

**Backend** — đọc theo thứ tự: biến môi trường → `backend/*.local.properties` → `backend/src/main/resources/db.properties`.

| Biến | Khi nào cần | Ý nghĩa |
| --- | --- | --- |
| `PORT` | | Cổng HTTP, mặc định `8080` |
| `DB_URL`, `DB_USER`, `DB_PASSWORD` | Deploy | Kết nối database, vd. `jdbc:mariadb://host:3306/memestudy?useUnicode=true&characterEncoding=UTF-8` (TiDB Cloud: thêm `sslMode=verify-full`) |
| `APP_ENV` | Deploy | `production`: bắt buộc có `JWT_SECRET` + database (không nối được thì dừng), mất database trả 503, chặn token giả, không đặt lại mật khẩu tài khoản mẫu. Docker image đặt sẵn |
| `JWT_SECRET` | Deploy | Khoá ký token, ≥ 32 byte. Ở máy không đặt thì dùng khoá mặc định (chỉ để thử) |
| `GOOGLE_API_KEY` | Bật AI | Key Gemini (`GEMINI_API_KEY` là tên cũ, vẫn nhận) |
| `GEMINI_MODEL`, `GEMINI_GRADER_MODEL`, `GEMINI_PRACTICE_MODEL` | | Model cho giải thích / chấm tự luận / soạn câu luyện tập |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, `AI_PROVIDER` | | Dùng Claude thay Gemini cho phần giải thích |
| `WEB_DIR` | | Thư mục bản web đã build (`frontend/dist`) để backend phục vụ ở `/`. Docker image đặt sẵn |
| `CORS_ORIGINS` | | Domain bản web được gọi API (cách nhau bằng dấu phẩy). Không đặt = mọi domain |
| `DB_INIT_SCRIPT` | | Script SQL tự nạp khi database trống. Docker image đặt sẵn |
| `ALLOW_MOCK_TOKEN` | | `true` = chấp nhận `mock-token-N`, chỉ khi thử ở máy |

**App** — `frontend/.env` khi chạy ở máy, `env` của profile trong `frontend/eas.json` khi build. Giá trị `EXPO_PUBLIC_*` bị nhúng vào app nên **không đặt bí mật ở đây**.

| Biến | Ý nghĩa |
| --- | --- |
| `EXPO_PUBLIC_API_URL` | Địa chỉ backend, kết thúc bằng `/api` (bản web cùng server dùng `/api`) |
| `EXPO_PUBLIC_USE_MOCK` | `true` = dữ liệu giả, không gọi backend |

## Deploy & build

| Việc | Hướng dẫn |
| --- | --- |
| Web + API online (Render + TiDB Cloud, miễn phí) | [docs/deploy-render-tidb.md](docs/deploy-render-tidb.md) |
| Chép dữ liệu MariaDB ở máy lên TiDB | `.\scripts\chuyen-du-lieu-len-tidb.ps1 -TidbHost <host> -TidbUser '<user>'` |
| Cài app trên Android / iPhone | [docs/huong-dan-cai-dat.md](docs/huong-dan-cai-dat.md) |

- **Cập nhật server:** push / merge vào `main` → Render tự build Docker và deploy lại (~5–10 phút).
- **Build APK mới** (trong `frontend/`, cần tài khoản Expo):
  ```powershell
  npx eas-cli@latest login
  npx eas-cli@latest build -p android --profile preview
  ```
  Profile `preview` gọi server `https://memestudy.onrender.com/api`; profile `demo-mock` build APK chạy dữ liệu giả làm bản dự phòng.
- **Docker ở máy:**
  ```powershell
  docker build -t memestudy .
  docker run -p 8080:8080 --env-file <file-biến-môi-trường> memestudy
  ```

## Kiểm tra code

```powershell
cd frontend
npx tsc --noEmit      # kiểm tra kiểu TypeScript
npx expo lint         # ESLint
npx expo-doctor       # cấu hình / phiên bản thư viện Expo
```

## Hạn chế đã biết

- **Server gói miễn phí** ngủ sau 15 phút không dùng (lần mở đầu chờ ~1 phút); 0,1 CPU nên khi nhiều người dùng cùng lúc phản hồi chậm hơn (khoảng 0,4–2 giây).
- **Bản web / iPhone** không chặn được chụp màn hình khi thi (chỉ APK Android làm được).
- **Audio câu hỏi** tối đa 5 MB, ảnh tối đa 3 MB.
- **Dữ liệu mẫu:** bài vòng 1 và vòng 3 dùng lại bộ câu của bài vòng 2 — học sinh đã làm vòng 1 có thể đã gặp câu của vòng 2. Quản trị viên sửa câu hỏi bài của vòng ở tab Đợt thi.
- **Sửa câu hỏi của đề đã có bài nộp:** điểm cũ giữ nguyên nhưng không xem lại chi tiết từng câu của bài cũ (app hỏi trước khi lưu).
- **Chấm tự luận ngắn** chờ Gemini tối đa 12 giây; quá hạn hoặc không có key thì chấm theo từ khoá (ghi rõ trong nhận xét).
- **Giờ trên màn Cài đặt đề** theo giờ máy giáo viên; nhãn giờ do máy chủ tạo theo giờ Việt Nam.

## Tài liệu

| Tài liệu | Nội dung |
| --- | --- |
| [docs/huong-dan-cai-dat.md](docs/huong-dan-cai-dat.md) | Cài app trên Android, iPhone, máy tính |
| [docs/deploy-render-tidb.md](docs/deploy-render-tidb.md) | Deploy Render + TiDB Cloud, xử lý sự cố, kết quả kiểm tra |
| [docs/api.md](docs/api.md) | Danh sách API đầy đủ |
| [database/README.md](database/README.md) | Database và dữ liệu mẫu |
| [docs/ai-basic.md](docs/ai-basic.md) | Cú AI giải thích câu sai, AI đọc đề |
| [docs/ke-hoach-hoan-thien-va-deploy.md](docs/ke-hoach-hoan-thien-va-deploy.md) | Rà soát lỗi, nhật ký các đợt hoàn thiện và kiểm tra |
| [docs/bao-cao-tien-do.md](docs/bao-cao-tien-do.md) · [docs/ke-hoach-tong-the.md](docs/ke-hoach-tong-the.md) · [docs/ke-hoach-fe.md](docs/ke-hoach-fe.md) | Báo cáo tiến độ, kế hoạch |
| [frontend/AGENTS.md](frontend/AGENTS.md) | Quy ước code của app (cho người phát triển) |

## Nguồn đồ hoạ

Microsoft Fluent Emoji 3D (MIT), Ionicons (MIT), Google Fonts Baloo 2 / Nunito (OFL). Chi tiết trong [frontend/CREDITS.md](frontend/CREDITS.md).
