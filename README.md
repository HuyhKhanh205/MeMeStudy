# MeMeStudy

Ứng dụng luyện thi tiếng Anh cho học sinh tiểu học theo phong cách trò chơi: học sinh làm bài theo từng **vòng thi**, xem kết quả kèm giải thích và hỏi **Cú AI** vì sao mình sai. Giáo viên **tải đề PDF/Word lên**, AI tách thành câu hỏi trắc nghiệm để giao cho học sinh.

Bài tập lớn môn Lập trình di động. Nhóm: **Minh Khánh**, **Chìu Kim Thi**.

> **Link chạy thử:** sẽ cập nhật sau khi deploy lên Render + TiDB Cloud (xem [hướng dẫn deploy](docs/deploy-render-tidb.md)).
> - APK Android: _(link EAS Build)_
> - Bản web: _(link EAS Hosting)_
> - Backend: _(https://…/api/health)_

## Chức năng

**Học sinh**
- Đăng ký, đăng nhập. Phiên đăng nhập được lưu lại (SecureStore trên điện thoại, localStorage trên web).
- Trang chủ hiển thị:
  - đợt thi hiện tại;
  - 3 vòng thi với trạng thái đã xong / đang thi / khoá;
  - đề giáo viên giao;
  - tiến độ học tập.
- Mỗi vòng thi có 3 bài, mỗi bài 10 câu. Làm xong các bài thì mở khoá vòng tiếp theo. Bài đã làm có thể ôn lại, kể cả bài của đợt thi đã kết thúc.
- Màn làm bài:
  - đồng hồ đếm ngược, hết giờ tự nộp; **máy chủ tự tính thời gian làm bài và đánh dấu nộp trễ**;
  - câu hỏi nghe (phát audio thật hoặc **giọng máy đọc** câu tiếng Anh) và câu hỏi hình;
  - **chống gian lận** (nếu giáo viên bật): đếm số lần rời ứng dụng, quá số lần cho phép thì tự nộp; chặn chụp màn hình trên điện thoại;
  - hỏi lại khi bấm thoát giữa chừng;
  - nộp lỗi mạng thì giữ nguyên đáp án để nộp lại.
- Màn kết quả:
  - điểm (thang 100), số sao, thời gian làm;
  - đáp án và giải thích từng câu;
  - nút **"Hỏi Cú AI vì sao sai?"**.
- Lịch sử bài làm; **nhận xét của giáo viên** hiện ở màn Kết quả.
- **XP, cấp độ và chuỗi ngày học** tính thật từ bài đã làm (mỗi câu đúng +10 XP, ôn tập +2, ôn lỗi sai +3).
- **Ôn tập nhanh / luyện theo chủ đề:** 10 câu (ngẫu nhiên, hoặc theo Nghe / Hình ảnh / Tự luận ngắn; **Từ vựng → chọn chủ đề** (trường học, gia đình, động vật, sở thích, đồ ăn, thời tiết, cơ thể, nghề nghiệp, địa điểm, quần áo); **Ngữ pháp → chọn thì / điểm ngữ pháp** (hiện tại đơn, hiện tại tiếp diễn, quá khứ đơn, tương lai đơn, be going to, so sánh, can/must/should, giới từ) — mỗi mục có kho câu riêng, lần đầu Cú AI soạn câu và lưu lại), chấm ngay từng câu kèm đáp án và lời giải; câu sai tự vào sổ tay lỗi sai, mỗi câu đúng +2 XP. Chỉ lấy câu của bài vòng thi và đề đã được xem lại (không lộ đáp án đề chưa làm).
- **Câu tự luận ngắn:** học sinh gõ câu trả lời; **AI (Gemini) chấm theo nghĩa** so với đáp án mẫu (khác cách diễn đạt, sai chính tả nhỏ vẫn đúng) và nhận xét ngắn bằng tiếng Việt.
- **Sổ tay lỗi sai:** câu làm sai tự vào sổ, ôn lại theo hộp Leitner (đúng → gặp lại sau 1, 3, 7, 14 ngày; đúng ở hộp 5 là thuộc). Chỉ hiện câu thuộc đề đã được xem lại.
- **Bảng xếp hạng XP:** lớp em / cả trường, 7 ngày qua / từ trước tới nay.
- **Lớp của em:** nhập mã lớp thầy cô gửi để vào lớp và nhận đề giao riêng cho lớp.
- Hồ sơ cá nhân: sửa thông tin, đổi mật khẩu.

**Giáo viên**: giao diện tối giản (nền trắng, icon nét mảnh), 5 tab ở dưới. Giáo viên tự đăng ký phải **chờ quản trị viên duyệt**; **chỉ sửa / xoá / cài đặt đề mình tạo** (đề của người khác chỉ xem và nhân bản được):
- **Tổng quan:** số học sinh, số đề đã giao, số bài đã nộp, điểm trung bình, các bài nộp gần đây.
- **Đề thi:** lọc "Đề giáo viên giao" / "Bài của vòng thi" và tìm kiếm. Chạm vào đề để mở **Chi tiết đề**:
  - số liệu (trung bình, cao nhất, thấp nhất), **bảng điểm từng học sinh** (điểm, số câu đúng, thời gian làm, lúc nộp, nộp trễ, số lần rời ứng dụng);
  - chạm một dòng để **viết nhận xét** cho học sinh; **xuất bảng điểm ra Excel** (CSV);
  - xem trước câu hỏi kèm **thống kê từng câu** (tỉ lệ đúng, số em chọn từng đáp án, câu khó);
  - **sửa câu hỏi** sau khi tạo (thêm / bớt / sửa câu, ảnh, audio, lời đọc); xoá đề do giáo viên tạo.
- **Lớp:** tạo lớp (mỗi lớp có **mã tham gia 6 ký tự**, đổi mã được), xem học sinh kèm số bài và điểm trung bình, bỏ học sinh khỏi lớp, **tạo tài khoản hàng loạt** từ danh sách tên (mật khẩu ngẫu nhiên, xuất file Excel để phát cho học sinh).
- **Cài đặt đề** (mở từ Chi tiết đề):
  - **Cơ bản:** tên đề, thời gian làm bài, ẩn / hiện với học sinh.
  - **Lịch:** giờ mở đề, giờ đóng đề (hạn nộp).
  - **Kết quả:** học sinh xem điểm *ngay / sau khi đóng đề / không cho xem*; xem lại đáp án & lời giải *ngay / sau khi đóng đề / từ một thời điểm / không cho xem*.
  - **Nâng cao:** số lần làm tối đa (1–10), xáo trộn câu hỏi / đáp án, cho ôn tập sau khi nộp.
  - **Chống gian lận:** chặn chụp màn hình, tự nộp khi rời ứng dụng quá N lần.
  - **Giao cho lớp:** chọn lớp được làm đề; không chọn lớp nào thì mọi học sinh thấy đề.
  - Cuối màn có đoạn tóm tắt "Học sinh sẽ…" để kiểm tra nhanh.
  - Ngay trong Chi tiết đề còn có: ẩn / hiện nhanh, **nhân bản đề** (bản sao ở trạng thái ẩn), **cho một học sinh làm lại** (xoá bài làm của em đó).
  - Mọi luật đều do **máy chủ** kiểm tra:
    - đề ẩn hoặc ngoài giờ thì không làm được;
    - điểm chưa công bố thì bị che;
    - đáp án và lời giải chỉ gửi về app khi học sinh đã nộp và giáo viên cho xem lại.
- **Câu hỏi:** ngân hàng câu hỏi, tìm theo nội dung / đáp án / tên đề, lọc theo dạng Chữ / Hình / Nghe, chạm để xem đầy đủ.
- **Tài khoản:** thông tin, đổi mật khẩu, đăng xuất.
- **Soạn đề kiểm tra**, theo một trong ba cách:
  - tải file PDF, Word (`.docx`), ảnh chụp đề hoặc `.txt` lên để Gemini tách thành câu hỏi trắc nghiệm;
  - **nhờ Gemini soạn đề theo chủ đề** (nhập chủ đề, số câu, khối lớp, có / không câu nghe);
  - **soạn thủ công** từ đầu.

  Sau đó giáo viên:
  1. Chọn dạng câu: **trắc nghiệm** (2–4 lựa chọn, đáp án đúng) hoặc **tự luận ngắn** (đáp án mẫu, mỗi dòng một cách trả lời được chấp nhận — AI chấm theo nghĩa); sửa nội dung, lời giải; thêm hoặc xoá câu.
  2. **Gắn ảnh** (từ thư viện ảnh), **audio** (MP3/M4A/WAV…) hoặc **gõ lời đọc để máy đọc** (giọng tiếng Anh) cho từng câu: câu có audio / lời đọc thành câu nghe, câu có ảnh thành câu hình. Nghe thử được ngay trên màn soạn đề.
  3. Tạo bài kiểm tra; bài hiện ngay ở mục "Đề kiểm tra giáo viên giao" của học sinh.
- Xoá đề đã tải lên.

**Quản trị viên**: giao diện riêng, 5 tab:
- **Tổng quan:** số học sinh / giáo viên / bài nộp / đề, học sinh hoạt động 7 ngày, biểu đồ bài nộp 14 ngày, lượt dùng AI (Gemini) theo loại, giáo viên và lớp có nhiều bài nộp; lối tắt tới giáo viên chờ duyệt, Nhật ký, Lớp học, Ngân hàng câu hỏi.
- **Người dùng:** lọc Chờ duyệt / Giáo viên / Học sinh / Quản trị / Bị khoá, tìm kiếm; **duyệt giáo viên**, **khoá / mở khoá** (token cũ hết hiệu lực ngay), **đổi vai trò**, **đặt lại mật khẩu** (mật khẩu tạm hiện một lần), **tạo tài khoản giáo viên / quản trị**. Không tự khoá / hạ quyền chính mình, luôn còn ít nhất một quản trị viên.
- **Đợt thi:** chọn đợt đang diễn ra, **tạo đợt mới** (tuỳ chọn nhân bản vòng + bài + câu hỏi từ đợt hiện tại), sửa vòng (tên, mô tả, thời gian), **tạm khoá vòng** với mọi học sinh, sửa câu hỏi / cài đặt bài của vòng.
- **Đề thi:** quản lý mọi đề (kể cả của giáo viên khác).
- **Nhật ký thao tác:** ai tạo / sửa / xoá đề, lớp, tài khoản, đợt thi, đăng nhập sai nhiều lần — lọc theo nhóm.

**Khác**
- Giao diện kiểu trò chơi (Figma "Style A"), có animation: mascot, chuyển câu, confetti, sao, điểm đếm tăng.
- Responsive: xoay ngang, tablet, web.
- Chế độ **mock**: chạy app không cần backend, dùng để demo.

## Công nghệ

| Phần | Công nghệ |
| --- | --- |
| App (`frontend/`) | Expo SDK 57, React Native 0.86, TypeScript, React Navigation 7, **Tamagui** v3, **Redux Toolkit + RTK Query**, **Axios**, **Reanimated 4**, expo-secure-store, expo-document-picker |
| Backend (`backend/`) | Java 17, Apache Tomcat 10.1 (nhúng), Jersey (JAX-RS), JWT (jjwt), BCrypt, JDBC |
| Database (`database/`) | MariaDB (9 bảng, script tạo sẵn kèm dữ liệu mẫu) |
| AI | Google Gemini (`google-genai`) hoặc Claude (`anthropic-java`). API key chỉ nằm ở backend |
| Build / deploy | Docker (backend + bản web trong một image) trên Render, database TiDB Cloud (tương thích MySQL); EAS Build (APK) |

## Cấu trúc thư mục

```
MeMeStudy/
├── frontend/                 # App Expo (Android, iOS, web)
│   ├── src/
│   │   ├── screens/          # auth/ (Đăng nhập, Đăng ký) · user/ (Học sinh) · admin/ (Giáo viên: 4 tab + Soạn đề, Chi tiết đề)
│   │   ├── components/       # Component dùng chung, game/ (giao diện học sinh Style A), teacher/ (giao diện giáo viên tối giản), motion.tsx
│   │   ├── navigation/       # RootNavigator chọn AuthStack / UserTabs / TeacherNavigator theo vai trò
│   │   ├── services/         # Gọi API bằng axios (http.ts); mock/ = dữ liệu giả
│   │   ├── store/            # Redux Toolkit + RTK Query (api.ts)
│   │   ├── hooks/ types/ theme/ utils/
│   ├── eas.json              # Cấu hình build APK (EAS)
│   └── .env.example
├── backend/                  # API Java
│   ├── src/main/java/com/memestudy/backend/
│   │   ├── TomcatServer.java # Điểm chạy (main)
│   │   ├── resource/         # Các endpoint /api/...
│   │   ├── ai/               # AI giải thích câu sai, AI đọc đề
│   │   ├── db/ store/        # Kết nối MariaDB, truy vấn dữ liệu
│   │   ├── security/ filter/ config/
│   ├── ai.local.properties.example
│   └── db.local.properties.example
├── database/memestudy_mariadb.sql   # Tạo bảng + dữ liệu mẫu
├── docs/                     # Báo cáo, kế hoạch, hướng dẫn deploy, tài liệu AI
├── scripts/                  # demo-online.ps1, chuyen-du-lieu-len-tidb.ps1
├── Dockerfile                # Đóng gói backend + bản web để deploy
└── render.yaml               # Blueprint của Render
```

## Chạy nhanh (chế độ mock, không cần backend)

Cần **Node.js 22+**, và app **Expo Go** trên điện thoại nếu muốn chạy trên máy thật.

```powershell
cd frontend
Copy-Item .env.example .env      # mặc định EXPO_PUBLIC_USE_MOCK=true
npm install
npx expo start                   # quét QR bằng Expo Go, hoặc bấm w để mở bản web
```

## Chạy đầy đủ (MariaDB + backend + app)

Cần: **Node.js 22+**, **Java 17+**, **MariaDB 10.6+** (nhóm dùng 12.2), và **IntelliJ IDEA** hoặc **Maven 3.9**.

### 1. Database

Cài MariaDB và để dịch vụ chạy ở cổng `3306`. Không cần tạo bảng thủ công: khi khởi động, backend tự tạo database `memestudy` và nạp `database/memestudy_mariadb.sql` nếu database còn trống. Muốn tự nạp thì chạy:

```powershell
mysql -u root -p < database/memestudy_mariadb.sql
```

Nếu tài khoản `root` của MariaDB có mật khẩu, tạo file cấu hình riêng (đã nằm trong `.gitignore`) rồi điền `db.password`:

```powershell
Copy-Item backend/db.local.properties.example backend/db.local.properties
```

### 2. Backend

**Cách 1 – IntelliJ IDEA:** mở thư mục `backend/`, chạy `TomcatServer.java` (nút ▶).

**Cách 2 – Maven** (thư mục `backend/`):

```powershell
mvn compile exec:java
```

**Cách 3 – Docker** (thư mục gốc repo; cần tự đặt các biến ở mục [Biến môi trường](#biến-môi-trường)):

```powershell
docker build -t memestudy .
```

Backend chạy ở `http://localhost:8080/api`. Kiểm tra bằng `http://localhost:8080/api/health`: nếu có `"database": "connected"` là đã nối được MariaDB, còn `"in-memory"` nghĩa là chưa nối được và dữ liệu chỉ lưu tạm.

- **Cổng 8080 đã bị chương trình khác dùng?** Chạy backend ở cổng khác bằng biến `PORT`, ví dụ `$env:PORT="8090"` trong PowerShell, rồi sửa `EXPO_PUBLIC_API_URL` của app tương ứng.
- **Bật AI** (giải thích câu sai, đọc đề): tạo `backend/ai.local.properties` rồi điền `GOOGLE_API_KEY`. Key lấy miễn phí ở Google AI Studio. Không có key thì app vẫn chạy, chỉ hiện lời giải có sẵn.

  ```powershell
  Copy-Item backend/ai.local.properties.example backend/ai.local.properties
  ```

### 3. App

Trong `frontend/.env`, đặt:

```
EXPO_PUBLIC_API_URL=http://localhost:8080/api
EXPO_PUBLIC_USE_MOCK=false
```

```powershell
cd frontend
npm install
npx expo start --clear
```

**Chạy trên điện thoại thật:**
- Điện thoại và máy tính phải dùng chung Wi-Fi.
- Đổi `localhost` thành IP LAN của máy tính, ví dụ `http://192.168.1.10:8080/api`. Xem IP bằng lệnh `ipconfig`.
- Sau khi đổi `.env`, khởi động lại kèm `--clear` để Expo đọc giá trị mới.

## Tài khoản demo

Mật khẩu cả 3 tài khoản là `123456`. Backend tự đặt lại mật khẩu này mỗi lần khởi động, nên **không dùng các tài khoản này cho dữ liệu thật**.

| Vai trò | Tên đăng nhập | Vào màn |
| --- | --- | --- |
| Học sinh | `user` | Trang chủ, Vòng thi, Lịch sử, Cá nhân |
| Giáo viên | `teacher` | Tổng quan, Đề thi (bảng điểm học sinh), Câu hỏi, Tài khoản, Soạn đề |
| Quản trị | `admin` | Tổng quan hệ thống, Người dùng, Đợt thi, Đề thi, Tài khoản (Nhật ký, Lớp học, Câu hỏi) |

## Biến môi trường

**Backend.** Đọc theo thứ tự ưu tiên: biến môi trường → `backend/*.local.properties` → `backend/src/main/resources/db.properties`.

| Biến | Bắt buộc | Ý nghĩa |
| --- | --- | --- |
| `PORT` | | Cổng HTTP, mặc định `8080` |
| `DB_URL`, `DB_USER`, `DB_PASSWORD` | Khi deploy | Kết nối MariaDB, ví dụ `jdbc:mariadb://host:3306/memestudy?useUnicode=true&characterEncoding=UTF-8` |
| `APP_ENV` | Khi deploy | Đặt `production` để bật chế độ server (Docker image đặt sẵn):<br>• bắt buộc có `JWT_SECRET` và database;<br>• database lỗi thì trả 503 thay vì lưu tạm trong RAM;<br>• chặn token giả `mock-token-N`. |
| `JWT_SECRET` | Khi deploy | Khoá ký JWT, dài ít nhất 32 byte. Chạy ở máy mà không đặt thì dùng khoá mặc định, **chỉ để thử ở máy** |
| `GOOGLE_API_KEY` / `ANTHROPIC_API_KEY` | | Bật AI bằng Gemini hoặc Claude |
| `GEMINI_MODEL`, `ANTHROPIC_MODEL`, `AI_PROVIDER` | | Tuỳ chọn model / nhà cung cấp AI |
| `CORS_ORIGINS` | | Các domain bản web được gọi API, cách nhau bằng dấu phẩy. Không đặt thì cho phép mọi domain |
| `DB_INIT_SCRIPT` | | Đường dẫn script SQL để tự tạo bảng (Docker image đặt sẵn) |
| `ALLOW_MOCK_TOKEN` | | `true` = chấp nhận `mock-token-N`, chỉ dùng khi thử ở máy |

**App** (`frontend/.env`, hoặc `env` trong `frontend/eas.json` khi build). Giá trị `EXPO_PUBLIC_*` được nhúng vào app, nên **không đặt bí mật ở đây**.

| Biến | Ý nghĩa |
| --- | --- |
| `EXPO_PUBLIC_API_URL` | Địa chỉ backend, kết thúc bằng `/api` |
| `EXPO_PUBLIC_USE_MOCK` | `true` = dùng dữ liệu giả, không gọi backend |

## API

Base URL: `http://<host>:8080/api`. Mọi API, trừ đăng nhập và đăng ký, cần header `Authorization: Bearer <token>`.

| Method | Endpoint | Mô tả |
| --- | --- | --- |
| GET | `/health` | Trạng thái server và database |
| POST | `/auth/login`, `/auth/register` | Đăng nhập / đăng ký → `{ token, user }` |
| GET | `/auth/me` | Người dùng hiện tại |
| GET / PUT | `/auth/profile` | Xem / sửa hồ sơ |
| PUT | `/auth/password` | Đổi mật khẩu |
| GET | `/rounds`, `/rounds/{id}` | Danh sách / chi tiết vòng thi |
| POST | `/rounds/{roundId}/attempts?examId=&mode=` | Bắt đầu làm bài (`mode=practice` để ôn tập), máy chủ kiểm tra cài đặt đề; không trả đáp án đúng |
| POST | `/attempts/{id}/submit` | Nộp bài, chấm điểm (câu tự luận gửi `answerText`, AI chấm theo nghĩa) |
| GET | `/attempts` | Lịch sử bài làm |
| GET | `/attempts/{id}/review` | Xem lại đáp án |
| GET | `/user-data` | Dữ liệu tổng hợp cho các màn học sinh (kèm XP, cấp độ, chuỗi ngày) |
| GET | `/progress` | XP, cấp độ, chuỗi ngày học |
| GET | `/practice/topics` | Số câu luyện được theo chủ đề |
| GET | `/practice/catalog` | Chủ đề từ vựng + thì ngữ pháp (kèm số câu trong kho) |
| POST | `/practice/start` | Bắt đầu phiên luyện tập `{ topic: vocab\|grammar\|listening\|image\|short\|mixed, sub?, count? }` (`sub` = chủ đề từ vựng / thì) → câu hỏi (không có đáp án) |
| POST | `/practice/{sessionId}/answer` | Chấm ngay một câu `{ questionId, choiceId? , answerText? }` |
| POST | `/practice/{sessionId}/finish` | Kết thúc phiên, cộng XP |
| GET | `/progress/leaderboard?scope=class\|all&period=week\|all` | Bảng xếp hạng XP |
| GET | `/progress/mistakes` | Sổ tay lỗi sai: câu đến hạn ôn, số câu theo hộp |
| POST | `/progress/mistakes/{questionId}/review` | Chấm một câu ôn `{ choiceId }`, cập nhật hộp Leitner |
| GET / POST | `/classes` | Lớp của giáo viên / tạo lớp `{ name }` (sinh mã tham gia) |
| GET / PUT / DELETE | `/classes/{id}` | Chi tiết lớp (học sinh, đề đã giao) / đổi tên / xoá lớp |
| POST | `/classes/{id}/code` | Đổi mã tham gia |
| POST | `/classes/{id}/students` | Tạo tài khoản hàng loạt `{ names: [...] }` → tên đăng nhập + mật khẩu (chỉ trả một lần) |
| DELETE | `/classes/{id}/members/{userId}` | Bỏ học sinh khỏi lớp |
| GET | `/classes/mine` | Lớp của học sinh |
| POST | `/classes/join` | Học sinh vào lớp bằng mã `{ code }` |
| DELETE | `/classes/mine/{id}` | Học sinh rời lớp |
| GET | `/questions` | Danh sách câu hỏi (giáo viên) |
| GET | `/ai/status` | AI đã bật chưa |
| POST | `/ai/explain` | Cú AI giải thích câu sai |
| GET / POST | `/exams` | Danh sách đề (kèm số bài nộp, điểm trung bình) / tạo đề (giáo viên); câu hỏi có thể kèm `imageUrl` / `audioUrl` dạng `media:<id>` |
| GET | `/exams/{id}` | Chi tiết đề cho giáo viên: cài đặt, số liệu, bảng điểm học sinh, câu hỏi kèm đáp án |
| PUT | `/exams/{id}/settings` | Lưu cài đặt đề (tên, thời gian, ẩn/hiện, giờ mở/đóng, số lần, xem điểm, xem lại, xáo trộn, ôn tập, chống gian lận) |
| PUT | `/exams/{id}/questions` | Sửa câu hỏi của đề giáo viên (thay toàn bộ; điểm bài đã nộp giữ nguyên) |
| GET / PUT | `/exams/{id}/classes` | Đề giao cho lớp nào `{ classIds }` (rỗng = mọi học sinh) |
| PUT | `/exams/{id}/attempts/{attemptId}/comment` | Nhận xét của giáo viên cho một bài làm |
| POST | `/exams/{id}/duplicate` | Nhân bản đề → đề giáo viên mới, đang ẩn |
| DELETE | `/exams/{id}/attempts/{attemptId}` | Cho học sinh làm lại (xoá một bài làm) |
| GET | `/teacher/overview` | Số liệu màn Tổng quan của giáo viên |
| GET | `/admin/stats` | (Quản trị) Số liệu toàn hệ thống |
| GET / POST | `/admin/users` | (Quản trị) Danh sách tài khoản `?role=&status=&q=&page=` / tạo giáo viên, quản trị (mật khẩu tạm trả một lần) |
| GET | `/admin/users/{id}` | (Quản trị) Chi tiết tài khoản: lớp, bài làm, đề đã tạo |
| PUT | `/admin/users/{id}/status`, `/admin/users/{id}/role` | (Quản trị) Duyệt / khoá / mở khoá; đổi vai trò |
| POST | `/admin/users/{id}/reset-password` | (Quản trị) Đặt lại mật khẩu (trả mật khẩu tạm một lần) |
| GET / POST | `/admin/seasons` | (Quản trị) Đợt thi + vòng + bài / tạo đợt mới (`copyFrom` để nhân bản vòng) |
| PUT / POST | `/admin/seasons/{id}`, `/admin/seasons/{id}/activate` | (Quản trị) Sửa đợt / chọn đợt đang diễn ra |
| PUT | `/admin/rounds/{id}` | (Quản trị) Sửa vòng, `locked` = tạm khoá với mọi học sinh |
| GET | `/admin/audit` | (Quản trị) Nhật ký thao tác `?action=&actorId=&before=&limit=` |
| POST | `/media` | Giáo viên tải ảnh (≤ 3 MB) / audio (≤ 5 MB) dạng base64 → `{ url: "media:<id>" }`. Backend nhận dạng loại file theo nội dung |
| GET | `/media/{id}` | Trả file ảnh / audio (không cần token, hỗ trợ `Range` để tua audio) |
| POST | `/exams/import` | Gửi file đề (base64), AI tách câu hỏi, trả bản nháp |
| POST | `/exams/generate` | Gemini soạn đề theo chủ đề `{ topic, count, level?, listening?, notes? }` → bản nháp |
| DELETE | `/exams/{id}` | Xoá đề giáo viên đã tải lên |

## Build & deploy

Hướng dẫn từng bước: [docs/deploy-render-tidb.md](docs/deploy-render-tidb.md). Tóm tắt:

- **Web + API (miễn phí, lâu dài):** Render build `Dockerfile` ở gốc repo (bản web Expo + backend trong một image) theo `render.yaml`; database là **TiDB Cloud Starter** (tương thích MySQL, kết nối TLS). Chép dữ liệu đang có ở máy lên TiDB bằng `.\scripts\chuyen-du-lieu-len-tidb.ps1`. Gói free của Render ngủ sau 15 phút không dùng, lần mở đầu chờ khoảng 1 phút.
- **APK Android:**
  1. Sửa `EXPO_PUBLIC_API_URL` trong `frontend/eas.json` thành địa chỉ backend.
  2. Đăng nhập: `npx eas-cli@latest login`.
  3. Build: `npx eas-cli@latest build -p android --profile preview`.
  4. EAS trả về link và mã QR để tải APK.

  Profile `demo-mock` build ra APK chạy dữ liệu giả, dùng làm bản dự phòng.
- **Bản web:** đã nằm trong image Render (mở link service là dùng được). Muốn đặt riêng trên EAS Hosting: `npx expo export --platform web --clear` rồi `npx eas-cli@latest deploy --prod`.

## Demo online từ máy tính (dùng được trên iPhone)

Backend phục vụ luôn bản web (biến `WEB_DIR`), nên web và API dùng **chung một địa chỉ**. Chỉ cần mở địa chỉ đó cho iPhone / máy khác.

1. Bật MariaDB (có `backend/db.local.properties`). Build backend một lần trong IntelliJ.
2. PowerShell, ở thư mục gốc repo:
   ```powershell
   .\scripts\demo-online.ps1
   ```
   - Lần đầu tự build bản web vào `frontend/dist`. Sửa code frontend xong thì chạy lại với `-Build`.
   - Chạy ở chế độ production: bắt buộc có database, khoá JWT sinh ngẫu nhiên mỗi lần chạy (khởi động lại thì đăng nhập lại).
   - Mở thử: `http://localhost:8080`.
3. Mở cho iPhone, chọn một cách (đều miễn phí):
   - **Cloudflare Tunnel — link https từ mọi nơi, không cần tài khoản.** Cài một lần: `winget install --id Cloudflare.cloudflared`, rồi mở cửa sổ PowerShell khác: `cloudflared tunnel --url http://localhost:8080` → dùng link `https://….trycloudflare.com` nó in ra.
   - **Cùng mạng Wi-Fi:** iPhone mở `http://<IP máy tính>:8080` (xem IP bằng `ipconfig`). Lần đầu Windows hỏi tường lửa cho Java → chọn cho phép mạng Private. Không cần Internet nhưng một số tính năng web (giọng đọc, lưu đăng nhập an toàn) có thể bị hạn chế vì không có https.
4. Muốn dùng như app: Safari → nút Chia sẻ → **Thêm vào Màn hình chính**.

Lưu ý:
- Máy tính phải bật và chạy cả hai cửa sổ trong suốt buổi demo; link trycloudflare đổi mỗi lần chạy.
- Tài khoản demo mật khẩu `123456` ai có link cũng đăng nhập được → chỉ mở link khi demo.
- Bản web không có chặn chụp màn hình; câu nghe đọc bằng giọng của trình duyệt.

## Hạn chế đã biết

- ~~Đáp án đúng có trong dữ liệu gửi về app~~: **đã sửa 30/11**. `GET /user-data` chỉ gửi đáp án và lời giải của câu thuộc đề học sinh đã nộp, khi giáo viên cho xem lại.
- **Giờ trên màn Cài đặt đề** nhập theo giờ của máy giáo viên; nhãn giờ do máy chủ tạo dùng giờ Việt Nam.
- **Chưa sửa được câu hỏi của các vòng thi gốc.** Đề giáo viên tạo thì sửa được; muốn sửa bài của vòng, hãy nhân bản rồi sửa bản sao.
- **Sửa câu hỏi của đề đã có bài nộp:** điểm cũ giữ nguyên, nhưng chi tiết từng câu của bài cũ không xem lại được nữa (app hỏi lại trước khi lưu).
- **Chặn chụp màn hình** chỉ có tác dụng trên điện thoại (không có trên web).
- **Chấm tự luận ngắn** dùng model `gemini-3.5-flash-lite` (đổi bằng `GEMINI_GRADER_MODEL`), chờ tối đa 12 giây; quá hạn hoặc không có Gemini thì máy chấm dự phòng theo từ khoá (khớp ≥ 50% từ chính của đáp án mẫu) và ghi rõ trong nhận xét. Điểm đã chấm không tự chấm lại.
- **Lớp học, sổ tay lỗi sai, bảng xếp hạng** cần backend + MariaDB (chế độ mock chưa hỗ trợ).
- **File ảnh / audio tải lên rồi bỏ dở** (không tạo đề) vẫn nằm trong database. Xoá đề thì file của đề bị xoá theo.
- **Câu nghe của dữ liệu mẫu** dùng giọng máy đọc câu tiếng Anh lấy từ lời giải (không có file audio thật).
- **Tài khoản demo dùng mật khẩu công khai** `123456`.

## Kiểm tra code

```powershell
cd frontend
npx tsc --noEmit
npx expo lint
npx expo-doctor
```

## Tài liệu

- [Báo cáo tiến độ](docs/bao-cao-tien-do.md)
- [Kế hoạch tổng thể](docs/ke-hoach-tong-the.md) · [Kế hoạch frontend](docs/ke-hoach-fe.md)
- [AI basic: Cú AI giải thích câu sai, AI đọc đề](docs/ai-basic.md)
- [Rà soát lỗi và kế hoạch deploy](docs/ke-hoach-hoan-thien-va-deploy.md)
- [Database](database/README.md)

## Nguồn đồ hoạ

Microsoft Fluent Emoji 3D (MIT), Ionicons (MIT), Google Fonts Baloo 2 / Nunito (OFL). Chi tiết trong [frontend/CREDITS.md](frontend/CREDITS.md).
