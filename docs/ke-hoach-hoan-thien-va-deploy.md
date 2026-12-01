# Rà soát chức năng chưa hoàn thiện & kế hoạch deploy — MeMeStudy

> Ngày rà soát: 26/11/2026 · Nhánh `Khanh-AI-Gemini-TaiDe` (commit `b41e312`) · Người rà: Khánh (có AI hỗ trợ)
> **Cập nhật 26/11: đã sửa L1–L5** (mục 2.1, có kết quả kiểm tra ở mục 2.2). **Đã có `Dockerfile` + `eas.json`** (mục 3.3, chạy thử ở mục 3.7). **Cập nhật 30/11: đã sửa nốt L6, L7 và dọn dẹp mục 2.4** (kết quả ở mục 2.5); **sửa thêm lỗ hổng phân quyền** (mục 2.6); **sửa lỗi nộp bài + thêm ảnh/audio cho câu hỏi** (mục 2.7); **giao diện giáo viên tối giản + bảng điểm học sinh** (mục 2.8); **cài đặt đề thi** (mục 2.9).
> Đi kèm: [bao-cao-tien-do.md](bao-cao-tien-do.md) · [ke-hoach-tong-the.md](ke-hoach-tong-the.md) · [ai-basic.md](ai-basic.md)

## 1. Tóm tắt

- **Còn thiếu 2 yêu cầu bắt buộc**: *Build & phân phối qua internet* (chưa có `eas.json`, APK, bản web hay backend online) và *Chạy trên thiết bị thật* (chưa có minh chứng).
- **Các lỗi cần sửa trước khi deploy (L1–L5) đã sửa xong ngày 26/11**, gồm:
  - Bài làm có thể "nộp thành công" mà không được lưu.
  - Ai cũng giả được tài khoản giáo viên bằng `mock-token-N`.
- **Chức năng còn dở**: Admin chưa thêm/sửa/xoá câu hỏi và vòng thi, chỉ có tải đề bằng Gemini; README đã cũ. (Lint đã sạch từ 30/11.)
- **Hướng deploy đề xuất**:
  - Backend Java (Docker) + MariaDB/MySQL trên một dịch vụ cloud có HTTPS.
  - App Android: APK qua **EAS Build**, có link tải.
  - Bản web: **EAS Hosting**.
  - Sửa nhanh qua **EAS Update**.

## 2. Chức năng chưa hoàn thiện & hướng giải quyết

Mức độ: 🔴 phải làm trước khi deploy/nộp · 🟠 nên làm · 🟢 nếu còn thời gian.

### 2.1. Lỗi / rủi ro trong code hiện có

| # | Vấn đề | Mức | Bằng chứng | Hướng giải quyết |
| --- | --- | --- | --- | --- |
| L1 ✅ | **Nộp bài "thành công" nhưng không lưu DB.** `ExamScreen` gọi thẳng `mockApi.startAttempt/submitAttempt`. Khi backend lỗi hoặc mất mạng, hai hàm này **lặng lẽ** chuyển sang chấm điểm trên máy: học sinh vẫn thấy điểm nhưng bài không vào MariaDB, tải lại app là mất. | 🔴 | `frontend/src/services/mock/index.ts` (các khối `catch { // Fallback ... }`), `screens/user/ExamScreen.tsx:170` | Ở chế độ backend thật thì **bỏ fallback**: lỗi mạng → báo lỗi và cho bấm "Nộp lại", giữ đáp án trong state. Màn Làm bài chuyển sang `attemptService` / RTK Query (`useStartAttemptMutation`, `useSubmitAttemptMutation` đã có sẵn trong `store/api.ts` nhưng chưa dùng). Chỉ chế độ `EXPO_PUBLIC_USE_MOCK=true` mới chấm cục bộ. |
| L2 ✅ | **Giả mạo tài khoản**: backend chấp nhận token `mock-token-<id>` không cần chữ ký. Ai gửi `mock-token-3` cũng thành giáo viên, có thể tạo hoặc xoá đề. | 🔴 | `backend/.../security/JwtUtil.java` | Mặc định từ chối `mock-token-`. Chỉ chấp nhận khi chạy ở máy **và** đặt `ALLOW_MOCK_TOKEN=true`; ở `APP_ENV=production` thì không bao giờ chấp nhận. |
| L3 ✅ | **Khoá ký JWT viết cứng** trong mã nguồn đã đưa lên GitHub, nên ai cũng tự ký được token hợp lệ. | 🔴 | `JwtUtil.SECRET` | Đọc từ biến môi trường `JWT_SECRET` (≥ 32 byte). Thiếu thì dùng khoá cũ **chỉ khi chạy ở máy** và in cảnh báo. Ở `APP_ENV=production`, thiếu hoặc quá ngắn thì backend không khởi động. |
| L4 ✅ | **Mất DB thì âm thầm chuyển sang lưu trong RAM.** Trên server, sai cấu hình DB sẽ khiến dữ liệu mất mỗi lần khởi động lại mà không ai biết. | 🟠 | `DatabaseManager` (log "tự chuyển sang lưu dữ liệu trong bộ nhớ") | Biến `APP_ENV=production` trên server: không kết nối được DB thì dừng hẳn. Mất DB giữa chừng thì API trả 503 (`DatabaseRequiredFilter`) và tự kết nối lại sau ≤ 10 giây. `/api/health` trả trạng thái DB. |
| L5 ✅ | Đường dẫn script SQL có ổ đĩa cứng của máy Thi (`E:/HK7/...`); trên server không tìm thấy file nên không tự tạo bảng. | 🟠 | `DatabaseManager.java:122-125` | Thêm biến `DB_INIT_SCRIPT`, bỏ đường dẫn tuyệt đối. Docker image copy `database/memestudy_mariadb.sql` vào đúng chỗ. **Thêm:** script có `CREATE DATABASE memestudy` / `USE memestudy`, nay được bỏ qua để luôn nạp vào đúng database trong `DB_URL`; kiểm tra bảng theo database hiện tại chứ không cố định tên `memestudy`. |
| L6 ✅ | CORS mở `*` kèm `Allow-Credentials: true`. Trình duyệt không chấp nhận cặp này; hiện không lỗi vì app dùng header Bearer chứ không dùng cookie. | 🟢 | `filter/CorsFilter.java` | Đã bỏ `Allow-Credentials`. Đặt `CORS_ORIGINS` thì chỉ các origin trong danh sách mới gọi được API từ trình duyệt; không đặt thì vẫn `*`. |
| L7 ✅ | Lint: 9 lỗi + 17 cảnh báo (luật React Hooks). | 🟠 | `npx expo lint` | Đã sửa hết: **0 lỗi, 0 cảnh báo** (mục 2.5). |

### 2.2. Đã sửa L1–L5 (26/11/2026) — file thay đổi & kết quả kiểm tra

| Lỗi | File |
| --- | --- |
| L1 | `frontend/src/services/mock/index.ts` (bỏ chấm cục bộ khi `USE_MOCK=false`), `frontend/src/screens/user/ExamScreen.tsx` (giữ id lượt thi để nộp lại, xử lý 409, thông báo "Chưa nộp được bài") |
| L2, L3 | `backend/.../security/JwtUtil.java`, `backend/.../config/AppConfig.java` (mới) |
| L4 | `backend/.../db/DatabaseManager.java`, `backend/.../filter/DatabaseRequiredFilter.java` (mới), `backend/.../resource/HealthResource.java`, `backend/.../TomcatServer.java` |
| L5 | `backend/.../db/DatabaseManager.java` |

Kết quả kiểm tra (backend + MariaDB thật trên máy Khánh, app web ở chế độ backend thật):

- **Backend: 26/26 trường hợp đạt.**
  - Chạy ở máy như cũ.
  - `mock-token` bị trả 401, và chỉ được chấp nhận khi bật `ALLOW_MOCK_TOKEN`.
  - Token ký bằng khoá cũ bị từ chối sau khi đổi `JWT_SECRET`.
  - Production thiếu hoặc `JWT_SECRET` quá ngắn → backend dừng; sai mật khẩu DB → backend dừng.
  - Database **mới tinh, chạy từ thư mục khác, tài khoản DB không có quyền `CREATE DATABASE`** → tự nạp bảng, đăng nhập, làm và nộp bài đều được.
  - Khoá tài khoản DB giữa chừng → API và `/health` trả 503, đăng nhập không rơi về dữ liệu RAM; mở khoá → tự kết nối lại.
  - Database `memestudy` thật không bị đụng tới.
- **App:**
  - Chặn yêu cầu nộp bài → hiện "Chưa nộp được bài", vẫn ở màn làm bài, đáp án còn nguyên.
  - Nộp lại khi máy chủ đã lưu nhưng mất phản hồi → dùng lại đúng lượt thi (không tạo lượt mới), DB chỉ có 1 bài.
  - Nộp lần nữa → máy chủ trả 409 → "Bài đã được nộp", về Trang chủ, điểm hiển thị đúng.
  - Nộp bình thường vẫn ra màn Kết quả.
  - Bài làm thử đã xoá khỏi DB sau khi test.
- `npx tsc --noEmit` sạch; lint giữ nguyên 9 lỗi / 17 cảnh báo cũ, không có lỗi mới (đã sửa hết ngày 30/11, xem mục 2.5).

Còn lưu ý:
- ~~Yêu cầu **đầu tiên** ngay sau khi DB rớt có thể vẫn trả dữ liệu từ RAM~~ — **đã sửa 30/11**: ở production, mọi truy vấn lỗi đều trả 503 ngay.
- `ensureDefaultPasswords` đặt lại mật khẩu `123456` cho 3 tài khoản demo mỗi lần khởi động. Khi deploy, đó là tài khoản demo công khai: không lưu dữ liệu thật vào đó.
- Script SQL và câu `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` là cú pháp **MariaDB**, nên khi deploy nên chọn **MariaDB** chứ không phải MySQL.

### 2.3. Chức năng còn thiếu

| # | Chức năng | Mức | Hiện trạng | Hướng giải quyết |
| --- | --- | --- | --- | --- |
| C1 | **Build & phân phối qua internet** (bắt buộc) | 🔴 | Chưa có gì | Xem mục 3. |
| C2 | **Chạy trên thiết bị thật** (bắt buộc) | 🔴 | Mới chạy web | Chạy Expo Go trên điện thoại (cùng Wi-Fi, dùng IP LAN), sau đó cài APK từ EAS. Chụp ảnh/quay video: dọc, ngang, tablet nếu có. |
| C3 | Admin thêm/sửa/xoá câu hỏi & vòng thi (FE-4) | 🟠 | Chỉ xem; tạo đề chỉ qua tải file bằng Gemini | Tận dụng trình sửa bản nháp của `ExamImportScreen`: thêm nút **"Soạn đề thủ công"** mở cùng màn với bản nháp rỗng (không gọi Gemini), và **"Sửa đề"** cho đề giáo viên (`PUT /exams/{id}`). Phần này đủ cho yêu cầu CRUD và tái dùng code có sẵn, không cần làm CRUD cho đề vòng thi gốc. |
| C4 ✅ | Giáo viên xem kết quả học sinh làm đề mình giao | 🟢 | **Đã làm 30/11** (mục 2.8) | `GET /exams/{id}` (bảng điểm, câu hỏi) + màn Chi tiết đề; `GET /teacher/overview` cho màn Tổng quan. |
| C5 | README | 🟠 | Vẫn mô tả Node/Express và `frontend/user`, `frontend/admin` | Viết lại: kiến trúc, cách chạy FE/BE/DB, biến môi trường, tài khoản demo, link APK/web, ảnh chụp. |

### 2.4. Dọn dẹp (🟢)

- ~~Thư mục `docs/` chưa được commit~~ ✅ đã commit (26/11).
- `backend/.idea/workspace.xml` (cấu hình IDE riêng từng máy): ✅ đã thêm vào `backend/.gitignore` (30/11). Vì file đang được Git theo dõi nên còn phải chạy `git rm --cached backend/.idea/workspace.xml` một lần (file trên máy vẫn giữ nguyên). **Báo Thi trước.**
- ✅ Bỏ `hibernate-core`, `hibernate-validator`, `expressly`, `h2` khỏi `pom.xml` (code không dùng) (30/11).
- ✅ Thêm `tomcat.*/` vào `backend/.gitignore` (30/11).
- Chưa có test tự động. Tối thiểu nên có một script smoke test API, xem mục 3.6.

### 2.5. Đã sửa L6, L7 + dọn dẹp (30/11/2026)

| Việc | File |
| --- | --- |
| L7: hết 9 lỗi lint (luật React Hooks / React Compiler):<br>• đọc/ghi `ref` trong lúc render → dùng `state` hoặc `useEffect`;<br>• gọi `setState` trong `useEffect` → chuyển vào sự kiện bấm;<br>• dùng `handleAutoSubmit` trước khi khai báo;<br>• gọi `Date.now()` khi render;<br>• gán `sharedValue.value` trong hook → dùng `.set()`.<br>Hết luôn 17 cảnh báo (import thừa, `exam` tạo lại mỗi lần render → `useMemo`, …). | `ExamScreen.tsx`, `components/motion.tsx`, `hooks/useCountdown.ts`, `App.tsx`, `HistoryScreen.tsx`, `ResultScreen.tsx`, `RoundListScreen.tsx`, `services/http.ts`, `services/mock/*.ts` |
| L6: CORS theo `CORS_ORIGINS`, bỏ `Allow-Credentials`, thêm `Vary: Origin` và `Max-Age` | `backend/.../filter/CorsFilter.java` |
| L4 (bổ sung): ở production, mọi truy vấn DB lỗi trong `InMemoryStore` trả **503** thay vì dùng dữ liệu RAM (12 chỗ) | `InMemoryStore.java`, `DatabaseManager.failIfProduction` |
| Dọn thư viện không dùng; `.gitignore` | `backend/pom.xml`, `backend/.gitignore` |

Kết quả kiểm tra:

- **Lint:** 0 lỗi, 0 cảnh báo. `tsc` sạch, `expo-doctor` 21/21, `expo export --platform android` build được.
- **Backend: 33/33 trường hợp đạt.**
  - 20 trường hợp của bộ kiểm tra L1–L5.
  - 6 trường hợp mất DB: nay trả 503 **ngay từ yêu cầu đầu tiên**.
  - 7 trường hợp CORS: không đặt biến → `*`; đặt biến → chỉ origin trong danh sách được phép, origin lạ bị chặn; preflight OPTIONS đúng; app điện thoại (không gửi `Origin`) vẫn gọi được.
- **Bộ thư viện giống trong Docker image** (`-DincludeScope=runtime`): còn 86 thư viện (~77 MB, trước là 103), chạy lại 20/20 trường hợp và AI giải thích (Gemini, 7 giây) đều đạt.
  - **Chưa build lại image** vì lúc kiểm tra Docker Desktop đang tắt. Dockerfile không đổi, nên lần build tới image sẽ nhẹ hơn.
- **App (web, chế độ mock):**
  - chuyển câu bằng thanh bước, đếm số câu đã làm;
  - audio tự dừng khi đổi câu;
  - bấm "Quay lại" giữa bài hiện "Thoát bài thi?", bấm huỷ thì ở lại;
  - đồng hồ đếm ngược chạy;
  - nộp bài → màn Kết quả đếm điểm đúng (10/100 với 1 câu đúng);
  - console không có lỗi.
  - **Chưa thử:** hết giờ tự nộp (phải chờ 15 phút).

### 2.6. Lỗ hổng quyền truy cập — tìm thấy và sửa 30/11/2026 (khi viết README)

| Lỗi | Mức | Đã sửa |
| --- | --- | --- |
| `GET /questions` **không cần đăng nhập**, trả toàn bộ câu hỏi **kèm đáp án đúng** | 🔴 | Chỉ giáo viên / quản trị: không token → 401, học sinh → 403 (`QuestionResource`) |
| 7 API **không có token thì coi là học sinh id 1**: `GET /attempts`, `GET /attempts/{id}/review`, `GET`/`PUT /auth/profile`, `PUT /auth/password`, `POST /rounds/{id}/attempts`, `GET /user-data`. Người lạ xem được bài làm và **sửa được hồ sơ** của học sinh này | 🔴 | Đều trả 401 khi thiếu hoặc sai token (`JwtUtil.requireUserId`) |
| `POST /attempts/{id}/submit` không có token vẫn nộp được bài của người khác | 🔴 | Trả 401; người khác nộp hộ → 403 |

Kết quả kiểm tra:

- **20/20 trường hợp phân quyền đạt:**
  - không token / token sai chữ ký → 401;
  - học sinh có token dùng bình thường;
  - giáo viên nộp hộ bài → 403;
  - hồ sơ và mật khẩu của học sinh id 1 không bị đổi;
  - database không đổi.
- **Các bộ kiểm tra cũ vẫn đạt:** 20 + 6 + 7 trường hợp.
- **App web với backend thật:**
  - đăng nhập, Trang chủ, tải lại trang vẫn giữ phiên, xem kết quả, Lịch sử, AI giải thích đều bình thường;
  - token mock cũ còn trong trình duyệt bị từ chối, app đưa về màn đăng nhập đúng như mong muốn.

**Chưa sửa (hạn chế đã biết):** `GET /user-data` vẫn gửi đáp án đúng cho học sinh, vì app tự tính phần xem lại bài trên máy. Điểm vẫn do backend chấm. Muốn sửa triệt để cần đổi màn Làm bài / Kết quả sang lấy đáp án từ `/attempts/{id}/review` sau khi nộp.

### 2.7. Lỗi "nộp bài không được" + ảnh / audio cho câu hỏi (30/11/2026)

**Nguyên nhân lỗi nộp bài.** App chỉ tạo lượt thi trên máy chủ **lúc bấm nộp**, còn máy chủ kiểm tra vòng thi theo trạng thái **chung** trong bảng `rounds`, không theo tiến độ của từng học sinh như app. Vì vậy học sinh làm xong bài mới bị báo lỗi trong 3 trường hợp:

| Trường hợp | Máy chủ trả về (trước khi sửa) |
| --- | --- |
| Ôn lại bài của đợt 2025–2026 (Lịch sử → Kết quả → Làm lại) | 404 "Không tìm thấy vòng thi" (`findRoundById` chỉ tìm trong đợt 2026–2027) |
| Học sinh mới làm **đề giáo viên giao** ở vòng chưa mở với mình (nút ở Trang chủ không kiểm tra khoá) | 400 "Vòng thi này chưa mở" |
| Vòng mở theo app nhưng bảng `rounds` ghi `LOCKED` / `is_open = 0` | 400 "Vòng thi này chưa mở" |

**Đã sửa:**

- **Cùng một quy tắc ở backend và app** (`InMemoryStore.checkCanStartExam`, `getRoundsForUser`, mock `startAttempt`):
  - đề giáo viên giao: luôn làm được;
  - bài đã làm: luôn ôn lại được, kể cả của đợt đã kết thúc;
  - còn lại: theo tiến độ riêng của học sinh.
- **`findRoundById` tìm ở mọi đợt.**
- **Màn Làm bài tạo lượt thi ngay khi mở bài.** Bài không làm được thì báo luôn và quay lại, không đợi tới lúc nộp. Nộp mà máy chủ báo 404 (ví dụ backend vừa khởi động lại) thì tự tạo lượt mới và nộp lại một lần.

**Ảnh / audio cho câu hỏi:**

- **Lưu trữ:** bảng mới `question_media` (MEDIUMBLOB trong MariaDB, để file không mất khi container trên cloud khởi động lại). Database cũ tự được thêm bảng khi backend khởi động. Câu hỏi lưu `image_url` / `audio_url` dạng `media:<id>`.
- **API:**
  - `POST /media` (giáo viên): nhận dạng loại file theo **nội dung** (JPG/PNG/GIF/WEBP, MP3/M4A/AAC/WAV/OGG/WEBM), chặn file khác (ví dụ HTML giả làm ảnh), giới hạn ảnh 3 MB và audio 10 MB.
  - `GET /media/{id}`: hỗ trợ `Range`, có `nosniff` và cache lâu dài.
  - Tạo đề chỉ nhận `media:<id>` có thật và đúng loại; xoá đề thì xoá file theo.
- **App:**
  - Màn soạn đề (`ExamImportScreen` + `components/exam/DraftQuestionCard.tsx`): soạn thủ công không cần file, thêm câu, sửa từng lựa chọn (2–4), lời giải, thêm / đổi / bỏ ảnh (`expo-image-picker`, nén 0.6) và audio (`expo-document-picker`), nghe thử (`components/AudioPlayer.tsx`).
  - Màn Làm bài: hiện ảnh thật (`expo-image`) và phát audio thật (`expo-audio`, hook `hooks/useAudioClip.ts`) kèm thanh tiến độ. Dữ liệu mẫu cũ vẫn dùng emoji và audio giả lập.
  - Tiêu đề đề giáo viên giao hiện tên đề thay cho "Bài 0".
- **Quyền app:** plugin `expo-audio` tắt ghi âm và phát nền; `expo-image-picker` tắt camera và micro. Bản Android chỉ xin `MODIFY_AUDIO_SETTINGS`, quyền đọc/ghi bộ nhớ và `INTERNET`.

**Kết quả kiểm tra (backend thật + MariaDB):**

- **Bảng kiểm tra từng bài:**
  - vòng 1–2 và bài đợt cũ đã làm bắt đầu được;
  - vòng 3 bị chặn kèm lý do.
- **Học sinh mới (tài khoản tạm, đã xoá sau khi thử): 9/9 trường hợp đạt.**
  - đề giáo viên giao làm được dù vòng đang khoá;
  - vòng khoá và bài đợt cũ chưa làm bị chặn đúng.
- **Media: 21/21 trường hợp đạt:**
  - 401 / 403;
  - nhận dạng WAV dù khai sai mime;
  - HTML giả → 415, ảnh > 3 MB → 413;
  - Range 206 / 416;
  - chặn gắn media sai loại hoặc không tồn tại;
  - loại câu LISTENING / IMAGE / TEXT đúng;
  - xoá đề xoá luôn file.
- **Các bộ kiểm tra cũ vẫn đạt:** 20 + 20 + 6 + 7 trường hợp.
- **App web:**
  - giáo viên soạn tay đề 2 câu: câu 1 có audio (nghe thử chạy), câu 2 có ảnh; bị chặn khi còn lựa chọn trống; tạo đề thành công;
  - học sinh mở đề: lượt thi được tạo ngay khi mở; nghe audio thật (tải theo Range, 206); ảnh 320×200 hiển thị; nộp bài 100/100.
  - Đề thử đã xoá, database về như cũ.
- `tsc` / lint sạch, `expo-doctor` 21/21, `expo export --platform android` build được.
- **Chưa thử:** trên điện thoại thật (chọn ảnh từ thư viện, phát audio qua loa), build lại Docker image (Docker Desktop đang tắt).

### 2.8. Giao diện giáo viên tối giản (30/11/2026)

**Điều hướng:** `navigation/TeacherNavigator.tsx` thay cho `AdminStack` cũ.
- 4 tab dưới, icon Ionicons nét mảnh: **Tổng quan**, **Đề thi**, **Câu hỏi**, **Tài khoản**.
- Màn **Soạn đề mới** và **Chi tiết đề** mở đè lên tab. Tạo đề xong thì mở thẳng chi tiết đề vừa tạo.

**Phong cách:** khác hẳn giao diện "game" của học sinh.
- Nền xám rất nhạt, khung trắng viền mảnh, một màu nhấn (indigo), không emoji / animation.
- Điểm tô màu theo mức: ≥ 80 xanh, ≥ 50 vàng, còn lại đỏ.
- Nội dung tối đa 960px, canh giữa: điện thoại xếp 2×2 ô số liệu, máy tính 4 ô một hàng.
- Bộ component dùng chung ở `components/teacher/ui.tsx` (Page, StatTile, RowGroup / Row, Badge, ScoreBadge, Segmented, SearchBox, EmptyState…) và `components/teacher/QuestionPreview.tsx`.

**Các màn:**
- **Tổng quan:** lời chào, nút "Soạn đề mới", 4 số liệu, 8 bài nộp gần đây (chạm để mở đề).
- **Đề thi:** lọc Đề giáo viên giao / Bài của vòng thi, tìm kiếm; mỗi đề hiện số câu, thời gian, hạn, số bài nộp và điểm trung bình.
- **Chi tiết đề:**
  - 4 số liệu; tab **Kết quả** (xếp hạng học sinh: điểm, số câu đúng, thời gian làm, lúc nộp) và tab **Câu hỏi** (ảnh, audio, đáp án đúng, lời giải);
  - "Xoá đề này" dạng chữ đỏ nhỏ, có hộp xác nhận.
- **Câu hỏi:** tìm theo nội dung / đáp án / tên đề, lọc Chữ / Hình / Nghe, chạm để mở đầy đủ.
- **Tài khoản:** thông tin, đổi mật khẩu (kiểm tra độ dài và nhập lại), đăng xuất có xác nhận.

**Backend:**
- `GET /teacher/overview`, `GET /exams/{id}` (`TeacherStore`); `GET /exams` có thêm `submissionCount`, `averageScore`.
- Chỉ tính bài làm chính thức của học sinh (bỏ lượt ôn tập, bỏ tài khoản giáo viên).
- Các bài mẫu của vòng chưa có câu riêng: hiện đúng số câu học sinh thực sự làm (10) thay vì "0 câu".

**Kiểm tra:**
- **API:** đúng số liệu; học sinh → 403, không token → 401, đề không có → 404.
- **Bộ kiểm tra cũ vẫn đạt:** 20 + 20 + 21 + 9 trường hợp.
- **App web (backend thật), khổ 390px và 1280px:**
  - duyệt đủ 4 tab, lọc và tìm đề / câu hỏi;
  - chi tiết đề 9001: bảng điểm và 5 câu hỏi;
  - đổi mật khẩu báo lỗi khi nhập lại không khớp (không đổi thật);
  - đăng xuất: hộp xác nhận, bấm Hủy thì ở lại;
  - soạn tay một đề thử → tự mở chi tiết đề → xoá đề (đề thử đã xoá; đề 9001 và bài làm của giáo viên không bị đụng tới).
- `tsc` / lint sạch.
- **Chưa thử:** trên điện thoại thật.

### 2.9. Cài đặt đề thi — quản lý từ cơ bản đến nâng cao (30/11/2026)

**Dữ liệu:** bảng mới `exam_settings` (database cũ tự được thêm bảng khi backend khởi động).
- Đề không có dòng cài đặt dùng mặc định, giữ nguyên cách hoạt động cũ: luôn hiện, không giới hạn giờ, làm 1 lần, xem điểm và xem lại ngay, cho ôn tập.
- Thời điểm lưu dạng epoch ms; nhãn hiển thị theo giờ Việt Nam.

**Các cài đặt** (màn `ExamSettingsScreen`, API `PUT /exams/{id}/settings`):

| Nhóm | Cài đặt |
| --- | --- |
| Cơ bản | Tên đề, thời gian làm bài (1–180 phút), ẩn / hiện với học sinh |
| Lịch | Giờ mở đề, giờ đóng đề (hạn nộp; nhãn "Hạn …" ở trang chủ học sinh cập nhật theo) |
| Kết quả | Xem điểm: ngay / sau khi đóng đề / không cho xem. Xem lại đáp án & lời giải: ngay / sau khi đóng đề / từ một thời điểm / không cho xem (không sớm hơn lúc được xem điểm) |
| Nâng cao | Số lần làm tối đa 1–10 (chỉ tính bài chính thức), xáo trộn câu hỏi, xáo trộn đáp án, cho ôn tập sau khi nộp |
| Thao tác | Ẩn / hiện nhanh, nhân bản đề (`POST /exams/{id}/duplicate`, bản sao ẩn, sao cả ảnh / audio), cho một học sinh làm lại (`DELETE /exams/{id}/attempts/{attemptId}`) |

Bài của vòng thi chỉ chỉnh được thời gian, kết quả, xáo trộn và ôn tập; vẫn luôn hiện và mở theo tiến độ vòng.

**Máy chủ áp dụng cho học sinh** (`StudentView`, `checkCanStartExam`):
- **Bắt đầu bài chính thức:** đề phải đang hiện, trong giờ mở, chưa dùng hết số lần làm.
- **Ôn tập:** giáo viên phải cho ôn tập và đã tới lúc xem lại bài; đề giáo viên giao phải làm chính thức trước.
- **Chế độ làm bài** (chính thức / ôn tập) chốt lúc bắt đầu, không tin giá trị app gửi lúc nộp.
- **Chưa tới lúc xem điểm:** kết quả trả về có `scoreHidden` và điểm bị che; điểm thật vẫn lưu, giáo viên vẫn thấy.
- **Chưa tới lúc xem lại:** `reviewHidden`; `/attempts/{id}/review` và AI giải thích trả 403.
- **`/user-data`:**
  - đề ẩn bị bỏ khỏi danh sách đề giao;
  - mỗi đề kèm trạng thái, giờ mở / đóng, số lần đã làm;
  - **đáp án / lời giải chỉ gửi cho câu thuộc đề đã nộp và được xem lại.** Như vậy đã sửa luôn hạn chế cũ "đáp án nằm sẵn trong dữ liệu gửi về app".

**App học sinh:**
- **Thẻ đề giao:** "Hạn …", "x/y lần", "Mở lúc …" / "Đã đóng" (khoá nút), "Đã nộp · chờ công bố điểm", "Làm lần 2 →".
- **Màn Làm bài:** xáo trộn câu và đáp án, chỉ chặn khi đã hết lượt làm.
- **Màn Kết quả:** "Điểm sẽ được công bố lúc …", khoá phần xem lại kèm thời điểm mở.
- **Lịch sử và Vòng thi:** hiện "Chờ công bố".
- **Sửa thêm:**
  - danh sách rỗng từ máy chủ giờ được áp dụng (trước đây app giữ danh sách cũ);
  - điểm vòng ở Lịch sử không còn cộng đề giáo viên giao.

**Kiểm tra:**
- **Cài đặt đề: 46/46 trường hợp API đạt** (`settings_test.py`):
  - kiểm tra dữ liệu, 403 với học sinh;
  - ẩn đề, hẹn giờ mở, đổi thời gian;
  - chưa nộp → không lộ đáp án; che điểm khi nộp, điểm thật vẫn trong DB, giáo viên thấy điểm;
  - xem lại / AI giải thích → 403; ôn tập bị chặn trước giờ xem lại;
  - lần 2 / lần 3 với giới hạn 2 lần; cho làm lại;
  - đóng đề → học sinh thấy điểm và đáp án, không làm chính thức được nhưng ôn tập được;
  - xem điểm ngay nhưng xem lại sau; tắt ôn tập;
  - nhân bản (kể cả bài của vòng).
- **Các bộ kiểm tra cũ vẫn đạt** (2 trường hợp đổi sang `mode=practice` vì luật mới: bài đã làm thì làm lại phải ở chế độ ôn tập).
- **App web (backend thật, khổ 390px):**
  - giáo viên chỉnh cài đặt (thời gian 15 phút, hạn +1 giờ, điểm và xem lại sau khi đóng, 2 lần, xáo câu); đoạn tóm tắt "Học sinh sẽ…" đúng; lưu xong Chi tiết đề hiện nhãn;
  - học sinh thấy "15 phút · Hạn … · 0/2 lần", làm bài với đồng hồ 15 phút;
  - Kết quả hiện "Điểm sẽ được công bố lúc …" và khoá xem lại; Trang chủ "1/2 lần · Đã nộp · chờ công bố điểm · Làm lần 2"; Lịch sử "Chờ công bố";
  - giáo viên ẩn đề → thẻ biến mất khỏi Trang chủ.
  - Đề thử đã xoá.
- `tsc` / lint sạch, `expo export --platform android` build được.
- **Chưa thử:** trên điện thoại thật; chế độ mock chỉ hỗ trợ một phần (nhân bản và cho làm lại cần backend).

### 2.10. Tính năng mở rộng — giai đoạn 1 (30/11/2026)

Làm theo danh sách "tính năng dự án khác có mà MeMeStudy chưa có". Giai đoạn 1 gồm các tính năng không cần tài khoản dịch vụ bên ngoài.

| # | Tính năng | Backend | App |
| --- | --- | --- | --- |
| 1 | **Máy chủ giữ giờ + chống gian lận** | Hạn bài theo thời gian của đề; thời gian làm bài tính ở máy chủ (bỏ qua số app gửi); nộp trễ quá 30 giây → `lateSeconds`; lưu `leaveCount`; cài đặt `preventScreenshot`, `maxLeaves` | Đếm số lần rời app (AppState), quá `maxLeaves` thì tự nộp; chặn chụp màn hình (expo-screen-capture, chỉ trên điện thoại); bảng điểm hiện "nộp trễ", "rời app N lần" |
| 2 | **Câu nghe giọng máy (TTS)** | Nhận `audioUrl = "tts:<câu tiếng Anh>"`; câu nghe mẫu cũ (`*.mp3` không có file) tự đổi sang `tts:` lấy câu trong ngoặc kép của lời giải | `useAudioClip` đọc bằng expo-speech (en-US); thẻ soạn câu có "Gõ lời đọc (giọng máy)" |
| 3 | **Thống kê từng câu, xuất Excel, nhận xét** | `questionStats` trong chi tiết đề (tỉ lệ đúng, bỏ trống, số em chọn từng đáp án); `PUT /exams/{id}/attempts/{attemptId}/comment` | Câu khó / % đúng trên từng câu; "Xuất Excel" (CSV có BOM, chia sẻ hoặc tải xuống); chạm dòng bảng điểm để nhận xét; học sinh thấy nhận xét ở màn Kết quả |
| 4 | **Sửa đề sau khi tạo** | `PUT /exams/{id}/questions` thay toàn bộ câu trong một transaction, cập nhật số câu, xoá ảnh / audio không còn dùng; chỉ đề giáo viên (bài của vòng → 404) | Màn `ExamEditScreen` (nút "Sửa câu hỏi" ở Chi tiết đề); hỏi lại nếu đề đã có bài nộp |
| 5 | **Gemini soạn đề theo chủ đề** | `POST /exams/generate { topic, count ≤ 30, level?, listening?, notes? }`, dùng chung khuôn JSON + bộ làm sạch với đọc file; mọi câu đánh dấu "cần kiểm tra"; câu nghe trả `tts:` | Khung "Hoặc: Gemini soạn đề theo chủ đề" ở màn Soạn đề → bản nháp như khi đọc file |
| 6 | **Lớp học** | Bảng `classes`, `class_members`, `exam_classes`; mã tham gia 6 ký tự (bỏ O/0/I/1); tạo tài khoản hàng loạt (tên đăng nhập bỏ dấu + số, mật khẩu 6 số, BCrypt, chỉ trả một lần); đề gắn lớp → chỉ học sinh trong lớp thấy và làm được (`/user-data` + `checkCanStartExam`) | Tab **Lớp** (danh sách, tạo lớp), Chi tiết lớp (mã, học sinh, tạo tài khoản + xuất Excel, đề đã giao, đổi tên / xoá), "Giao cho lớp" ở Cài đặt đề; học sinh "Lớp của em" ở tab Cá nhân |
| 7 | **XP, chuỗi ngày, bảng xếp hạng, sổ tay lỗi sai** | `ProgressStore`: XP = câu đúng ×10 (ôn tập ×2) + ôn lỗi đúng ×3; chuỗi ngày theo giờ VN; `/progress/leaderboard` (lớp / cả trường, tuần / tất cả, đồng điểm đồng hạng); sổ tay Leitner 5 hộp (1, 3, 7, 14 ngày), chỉ câu đã được xem lại; bảng `mistake_reviews`, `mistake_sync`, `study_days` | Bỏ số liệu giả (120 xu, 5 ngày); trang chủ hiện "Cấp N · X XP"; màn **Sổ tay lỗi sai** và **Bảng xếp hạng** mở từ Trang chủ |

**Kiểm tra API** (mỗi bộ tự tạo và tự xoá dữ liệu thử, không đụng đề 9001):
- Bước 1 (giờ + chống gian lận): hạn bài theo thời gian đề, bỏ qua thời gian app gửi, lưu số lần rời app, đánh dấu nộp trễ — đạt.
- Bước 2 (TTS): 9 câu nghe mẫu đổi sang `tts:`; lời đọc rỗng → 400 — đạt.
- Bước 3: thống kê câu, nhận xét (403 với học sinh, 404 khi sai đề) — 8/8.
- Bước 4 (`step4_test.py`): sửa đề — 13/13 (403/401/400/404, ảnh cũ bị xoá, điểm cũ giữ nguyên, học sinh thấy đề mới).
- Bước 5 (`step5_test.py`): 13/13, gồm **một lần gọi Gemini thật** (4 câu, 4 lựa chọn, có 1 câu nghe `tts:`, bản nháp tạo đề được).
- Bước 6 (`step6_test.py`): lớp học — 32/32 (mã sai, vào lớp không phân biệt hoa thường, tạo tài khoản và đăng nhập được, đề riêng lớp ẩn với học sinh ngoài lớp và chặn khi bắt đầu, đổi mã, rời lớp, xoá lớp).
- Bước 7 (`step7_test.py`): 24/24 (XP khớp dữ liệu, ôn sai về hộp 1, ôn đúng lên hộp và +3 XP, hộp 5 → thuộc, bảng xếp hạng chỉ học sinh, chưa vào lớp → cả trường, 403 khi học sinh xem lớp khác).

**Chạy lại toàn bộ bộ kiểm tra sau giai đoạn 1:**

```
settings_test   46/46     deploy_test   20/20     auth_test   20/20
newuser_test     9/9      media_test    21/21     cors_test    7/7
db_drop_test     6/6      step3_test     8/8      step4_test  13/13
step6_test      32/32     step7_test    24/24
step1_test --quick  7/9  (2 trường hợp "nộp trễ" cần chờ 95 giây, bỏ qua ở chế độ --quick; chạy đủ thì đạt)
```

- **App web (backend thật, khổ 390px):**
  - giáo viên: tab Lớp → tạo lớp (mã 6 ký tự) → tạo 2 tài khoản từ danh sách có số thứ tự "1. …" (bỏ số, tên đăng nhập không dấu, mật khẩu hiện một lần); "Giao cho lớp" ở Cài đặt đề hiện nút lưu khi đổi lựa chọn;
  - học sinh: Trang chủ "Cấp 4 · 680 XP", "1 ngày liên tiếp", 2 nút Sổ tay lỗi sai / Bảng xếp hạng; sổ tay 6 câu ở hộp 1, ôn câu nghe (giọng máy) đúng → xanh, "+3 XP · lên hộp 2" kèm lời giải; bảng xếp hạng tuần 123 XP, đồng điểm đồng hạng, nhắc "chưa vào lớp"; tab Cá nhân nhập mã chữ thường → "Vào lớp thành công";
  - **sửa thêm:** dòng bảng điểm (chạm để nhận xét) chứa nút "Cho làm lại" → web báo lỗi `<button>` lồng nhau. Đã chuyển "Cho làm lại" vào ô thao tác mở ra khi chạm dòng.
  - Dữ liệu thử đã xoá; database về đúng số liệu ban đầu.
- `tsc` / lint sạch.
- **Lưu ý:** học sinh vào lớp thì "Lớp" trong hồ sơ đổi thành tên lớp vừa vào (lớp vào sau cùng).
- **Chưa thử:** trên điện thoại thật (chặn chụp màn hình, giọng đọc TTS, chia sẻ file CSV). Chế độ mock không hỗ trợ lớp học / sổ tay / bảng xếp hạng.

**Giai đoạn sau** (cần tài khoản dịch vụ hoặc việc lớn): đăng nhập Google, quên mật khẩu qua email (SMTP), Sentry, thông báo đẩy (cần dev build / FCM), chế độ thi trực tiếp kiểu Kahoot, chấm phát âm, thêm dạng câu hỏi, tài khoản phụ huynh, offline, CI/CD, giới hạn tần suất gọi API, đa ngôn ngữ, giao diện tối, admin quản lý giáo viên, ma trận đề / thẻ độ khó, AI chấm tự luận, gợi ý bài học.

### 2.11. Ôn tập nhanh / luyện theo chủ đề + câu tự luận ngắn AI chấm (01/12/2026)

**Lỗi cũ:** "Luyện theo chủ đề" chỉ mở lại nguyên một bài của vòng 2 (4 chủ đề đều trỏ về bài 201–203, không lọc câu); "Ôn theo vòng" chỉ chuyển sang danh sách vòng.

**Ôn tập nhanh / luyện theo chủ đề** (`PracticeStore`, `/practice/*`, màn `PracticeScreen`):
- 10 câu: trộn ngẫu nhiên ("Ôn nhanh") hoặc theo chủ đề — Nghe (câu LISTENING), Hình ảnh (IMAGE), Tự luận ngắn, Ngữ pháp / Từ vựng (câu chữ, tách theo dấu hiệu chỗ trống, chia động từ…).
- Chỉ lấy câu của bài vòng thi + câu thuộc đề học sinh đã được xem lại; bỏ đề giao cho lớp khác.
- Chấm ngay từng câu (đáp án, lời giải, nhận xét AI với câu tự luận); câu sai vào sổ tay lỗi sai; xong phiên lưu `practice_sessions`, +2 XP mỗi câu đúng (tính cả vào bảng xếp hạng tuần).

**Câu tự luận ngắn** (`answer_type = 'SHORT'`, đáp án mẫu `answer_text`, mỗi dòng một cách đúng):
- Giáo viên chọn "Trắc nghiệm / Tự luận ngắn" trên thẻ soạn câu (soạn đề, sửa đề); xem trước có nhãn "Tự luận" + đáp án mẫu; thống kê câu không tính câu đã gõ là bỏ trống; nhân bản đề giữ dạng câu.
- Học sinh gõ câu trả lời ở màn Làm bài, Luyện tập, Sổ tay lỗi sai; máy chủ không gửi đáp án mẫu trước khi được xem lại.
- `ShortAnswerGrader`: trống → sai; khớp đáp án mẫu (bỏ hoa thường, dấu câu) hoặc sai chính tả nhỏ (giống ≥ 85%) → đúng; còn lại gửi **một lượt** cho Gemini chấm theo nghĩa kèm nhận xét tiếng Việt (câu trả lời của học sinh được đánh dấu là dữ liệu, không làm theo yêu cầu bên trong).
- Kết quả lưu `attempt_answers.answer_text / feedback`; màn Kết quả hiện "Bạn trả lời", nhận xét, đáp án mẫu.

**Sự cố tìm ra khi thử:** nộp bài có câu tự luận mất 12–40 giây. Nguyên nhân: model mặc định `gemini-3.6-flash` đang **hết hạn mức (429)** với khoá hiện tại, SDK tự thử lại nhiều lần. Đã xử lý:
- bộ chấm dùng model riêng `gemini-3.5-flash-lite` (1–5 giây; đổi bằng `GEMINI_GRADER_MODEL`), suy nghĩ mức MINIMAL;
- giới hạn cứng 12 giây, quá hạn → chấm dự phòng theo từ khoá (≥ 50% từ chính, không lệch phủ định), nhận xét ghi "(máy chấm theo từ khoá)";
- làm nóng kết nối Gemini khi backend khởi động; app chờ tối đa 30 giây với các yêu cầu có chấm AI.
- **Lưu ý:** "Cú AI giải thích", Gemini đọc file và soạn đề vẫn dùng `GEMINI_MODEL` (mặc định `gemini-3.6-flash`) nên có thể chậm / lỗi 429 cho tới khi hạn mức hồi lại; có thể đặt `GEMINI_MODEL=gemini-3.5-flash-lite` trong `backend/ai.local.properties`.

**Kiểm tra:**
- `short_practice_test.py`: 32 trường hợp — thiếu đáp án mẫu → 400; học sinh không thấy đáp án mẫu trước khi nộp; "School Canten!" (sai chính tả) đúng; diễn đạt khác cùng nghĩa → AI chấm đúng; "green" ≠ "blue" sai, có nhận xét; điểm 3/4 = 75; lịch sử + xem lại có câu trả lời, nhận xét, đáp án mẫu; thống kê; luyện nghe 3 câu đều là câu nghe, không lộ đáp án, chấm ngay, 409 khi trả lời lại, 400 câu ngoài phiên, 404 phiên của người khác; câu sai vào sổ tay; tổng kết +2 XP; luyện tự luận "It is blue" khớp "blue"; ôn sổ tay câu tự luận bằng chữ → lên hộp 2. Database như cũ.
- App web (backend thật, 390px): làm đề có 2 câu tự luận + 1 trắc nghiệm, màn Kết quả hiện câu trả lời / nhận xét / đáp án mẫu; Luyện tự luận: "so our teeth don't get dirty and we stay healthy" và "we have lunch at our school's cafeteria" được AI chấm đúng (2–3 giây); Ôn nhanh trắc nghiệm chấm ngay; giáo viên xem trước câu tự luận và đổi dạng câu ở màn Sửa câu hỏi. Console không lỗi. Đề thử đã xoá.

**Từ vựng theo chủ đề, ngữ pháp theo thì (01/12, bổ sung):** chọn Từ vựng → danh sách 10 chủ đề; chọn Ngữ pháp → 8 thì / điểm ngữ pháp (`PracticeBank`, `GET /practice/catalog`, `POST /practice/start { topic, sub }`). Mỗi mục có kho câu riêng (`practice_questions`); kho dưới 20 câu thì Gemini (`gemini-3.5-flash-lite`, đổi bằng `GEMINI_PRACTICE_MODEL`) soạn thêm 12 câu bám sát mục đó và lưu lại. Đo: soạn 10–12 câu mất 3–4 giây; `practice_bank_test.py` — danh mục 10 / 8 mục, câu đúng chủ đề (vd "Con vật nào kêu be be…", "I ____ at home yesterday" → was), không lộ đáp án, chấm ngay có lời giải, database đề / câu / bài làm như cũ. App web: Từ vựng → Gia đình (Cú AI soạn mới, 3,3 giây), Ngữ pháp → Hiện tại tiếp diễn (3 giây).

**Sự cố khi chạy lại bộ kiểm tra (01/12):** script `settings_test.py` (viết khi database chỉ có đề 9001) xoá mọi đề giáo viên trừ 9001 → mất 2 đề giáo viên tạo hôm đó: 9002 "Ôn tập nghe tiếng Anh" (1 câu, 1 bài nộp) và 9003 "Ôn tập Unit 5: Challenge - Thì Hiện tại đơn" (10 câu). MariaDB không bật binlog nên không khôi phục từ database được.
- Đã lấy lại nội dung 11 câu (lựa chọn, lời đọc giọng máy), tên, hạn nộp, cài đặt từ bộ nhớ app web đang mở, tạo lại đúng mã 9002 / 9003 với cài đặt cũ, giao lại 9002 cho lớp 5A - 2026.
- **Không lấy lại được:** lời giải và bài nộp (100 điểm) của 9002; đáp án đúng được suy ra từ nội dung câu / lời đọc (bản trích: `khoi-phuc-de-9002-9003.json`) — giáo viên nên xem lại.
- Đã sửa các script kiểm tra: chỉ xoá đề do chính test tạo; sao lưu rồi trả lại dữ liệu thật (cài đặt bài 202, sổ tay / XP / luyện tập của tài khoản `user`); không còn giả định database trống. Chạy lại: dữ liệu trước và sau giống hệt nhau.
- **Khuyến nghị:** bật binlog hoặc sao lưu định kỳ (`mariadb-dump memestudy > backup.sql`) trước khi chạy test trên database đang dùng thật; tốt nhất chạy test trên database riêng.

### 2.12. Tách vai trò Quản trị viên (01/12/2026)

**Vấn đề:** ADMIN dùng chung giao diện / quyền với giáo viên; `POST /auth/register` nhận `role` từ app nên ai cũng tự tạo được tài khoản ADMIN / TEACHER; giáo viên sửa / xoá được đề của nhau; đợt thi đang chạy ghi cứng `'2026-2027'`.

**Đã làm:**
- **Tài khoản:** cột `users.status` (ACTIVE / PENDING / LOCKED). Đăng ký: học sinh ACTIVE, giáo viên PENDING (màn "Đang chờ duyệt", nút Kiểm tra lại), ADMIN → 400. `AccountGuard` kiểm tra trạng thái ở mọi request có token (cache 30 giây, xoá cache khi admin đổi) → tài khoản bị khoá mất quyền ngay. `requireAdmin`.
- **Phân quyền đề (`ExamAccess`):** người tạo = `teacher_assignments.teacher_id`; giáo viên chỉ quản lý đề mình tạo; bài của vòng chỉ quản trị viên; 6 endpoint ghi dữ liệu trả 403 khi không có quyền; danh sách / chi tiết đề có `ownerId`, `ownerName`, `canManage`; app có lọc "Đề của tôi" và ẩn nút sửa. Quản trị viên sửa được câu hỏi bài của vòng.
- **Quản lý tài khoản (`/admin/users`):** danh sách / chi tiết, tạo giáo viên / quản trị (mật khẩu tạm một lần), duyệt, khoá / mở khoá, đổi vai trò, đặt lại mật khẩu; chặn tự khoá / tự hạ quyền và khoá admin cuối cùng.
- **Đợt thi & vòng thi:** đợt đang diễn ra lấy theo `seasons.status = 'ACTIVE'`; cột mới `rounds.admin_locked` (cột `is_open` cũ bị cập nhật tự động theo tiến độ nên không dùng làm công tắc); tạo đợt mới có nhân bản vòng + bài + câu hỏi; chọn đợt đang diễn ra; vòng bị khoá thì học sinh không làm / ôn được (đề giáo viên giao không bị ảnh hưởng).
- **Thống kê (`/admin/stats`)** + bảng `ai_usage` đếm lượt gọi Gemini (giải thích, đọc đề, soạn đề, chấm tự luận, soạn câu luyện tập).
- **Nhật ký (`audit_log`, `/admin/audit`):** thao tác đề, lớp, tài khoản, đợt / vòng, đăng nhập sai ≥ 5 lần liên tiếp; không ghi mật khẩu.
- **App:** `AdminNavigator` 5 tab (Tổng quan, Người dùng, Đợt thi, Đề thi, Tài khoản) + Chi tiết tài khoản, Sửa vòng, Nhật ký, Lớp học, Ngân hàng câu hỏi; dùng lại màn đề / lớp của giáo viên.

**Kiểm tra (trên database RIÊNG `memestudy_test`, dựng từ bản sao lưu — database thật không bị đụng tới):**
- `admin_test.py`: 53/53 — đăng ký ADMIN bị chặn, giáo viên chờ duyệt bị 403 rồi được duyệt; tạo giáo viên + mật khẩu tạm; đặt lại mật khẩu; tự khoá / tự đổi vai trò bị chặn; giáo viên khác sửa / xoá / cài đặt đề → 403, người tạo / admin → 200, giáo viên sửa bài vòng → 403, nhân bản đề người khác → bản sao thuộc mình; khoá tài khoản → token cũ 403 + không đăng nhập được; khoá vòng → học sinh thấy khoá và không làm được; tạo đợt mới (nhân bản đủ câu), kích hoạt → học sinh thấy vòng mới, trả lại đợt cũ; thống kê khớp SQL; nhật ký đủ thao tác, không có mật khẩu.
- Phát hiện khi viết test: khôi phục bảng `rounds` bằng xoá + chèn lại làm database xoá dây chuyền đề / câu hỏi (ON DELETE CASCADE) — đã đổi sang khôi phục bằng UPDATE (`safe_db.UpdateSnapshot`); may là chạy trên database riêng.
- App web (backend trỏ `memestudy_test`, 390px): admin xem Tổng quan → Người dùng (Chờ duyệt) → chi tiết → màn Đang chờ duyệt của giáo viên → duyệt → Kiểm tra lại vào giao diện giáo viên; giáo viên thấy "Đề của …" không có nút sửa; Đợt thi, Sửa vòng, Nhật ký; console không lỗi.
- Bộ kiểm tra cũ chạy lại trên `memestudy_test` qua `run_on_testdb.py`.

**Lưu ý dữ liệu:** đề 9002 / 9003 khôi phục hôm nay được gán cho tài khoản `teacher`; nếu đề gốc do giáo viên khác tạo, quản trị viên có thể nhân bản cho đúng người hoặc sửa `teacher_assignments.teacher_id`.

## 3. Kế hoạch deploy

> **Cập nhật 01/12/2026:** đã chọn **Render (web + API, gói free) + TiDB Cloud Starter (database)** — làm theo [deploy-render-tidb.md](deploy-render-tidb.md). Phần dưới là kế hoạch ban đầu, giữ lại để tham khảo.

### 3.1. Kiến trúc mục tiêu

```
Điện thoại (APK) ─┐
                  ├── HTTPS ──► Backend Java (Docker, Tomcat embed, cổng $PORT) ──► MariaDB/MySQL (managed)
Trình duyệt (web) ┘                       │
   ▲ EAS Hosting                          └──► Gemini API (key ở biến môi trường)
```

- **Bắt buộc HTTPS**: bản APK release của Android mặc định chặn `http://` (cleartext), và bản web chạy trên `https://` không gọi được API `http://` (mixed content). Các dịch vụ cloud bên dưới đều cấp HTTPS sẵn.
- `EXPO_PUBLIC_API_URL` được **nhúng vào bundle lúc build**. Đổi URL backend thì phải build lại APK, hoặc phát hành bản sửa qua `eas update`.

### 3.2. Chọn nơi chạy backend + DB

| Phương án | Ưu điểm | Nhược điểm | Khi nào dùng |
| --- | --- | --- | --- |
| **A. Railway** (đề xuất): backend deploy từ Dockerfile trong repo, MariaDB cùng project | Một nơi quản lý cả hai, có HTTPS và biến môi trường, tự deploy khi push | Gói miễn phí/credit có giới hạn, cần kiểm tra giá hiện tại | Bản nộp chính |
| B. Render (Web Service từ Docker) + DB MariaDB ngoài (Railway, Aiven…) | Dễ dùng | Gói free ngủ khi không có truy cập, lần gọi đầu chậm; DB phải đăng ký riêng | Nếu Railway không dùng được |
| C. VPS (Docker Compose: backend + MariaDB + Caddy cho HTTPS) | Toàn quyền, không ngủ | Phải tự quản trị, cần tên miền | Nếu nhóm có sẵn VPS |
| D. Chạy trên laptop + Cloudflare Tunnel / ngrok | Nhanh nhất, miễn phí | Tắt máy là mất; URL ngẫu nhiên có thể đổi | **Phương án dự phòng** ngày demo |

> Trước khi tạo tài khoản, xem lại giá/gói miễn phí hiện tại của dịch vụ được chọn. Khánh chốt dịch vụ; không tạo gói trả phí khi chưa cả nhóm đồng ý.

### 3.3. Thay đổi code cần làm trước khi deploy

| Việc | File |
| --- | --- |
| ~~Sửa L1–L5 ở mục 2.1~~ ✅ Đã xong 26/11 | xem mục 2.2 |
| ✅ `Dockerfile` (multi-stage): bước build dùng `maven:3.9-eclipse-temurin-17`; image chạy dùng `eclipse-temurin:17-jre`, user không phải root, có sẵn `APP_ENV=production` và `DB_INIT_SCRIPT`. `.dockerignore` loại trừ `frontend/`, `docs/`, `target/`, `.idea/`, `*.local.properties` và `.env`. | `Dockerfile`, `.dockerignore` ở gốc repo |
| ✅ `app.json`: `android.package` và `ios.bundleIdentifier` = `com.memestudy.app` (đặt một lần, **đừng đổi** sau khi đã phát APK, vì đổi rồi điện thoại sẽ coi là app khác) | `frontend/app.json` |
| ✅ `eas.json`. Profile `preview`: APK, `distribution: internal`, `autoIncrement` (EAS tự tăng `versionCode` để cài đè bản cũ), `EXPO_PUBLIC_USE_MOCK=false`. Profile `demo-mock` kế thừa `preview` nhưng `USE_MOCK=true` (bản dự phòng không cần server). **`EXPO_PUBLIC_API_URL` đang là địa chỉ giữ chỗ `https://doi-thanh-url-backend.invalid/api`: phải đổi thành URL backend thật trước khi build `preview`.** | `frontend/eas.json` |
| ✅ Cài `expo-font` (thiếu, `expo-doctor` cảnh báo app có thể crash ngoài Expo Go) và cập nhật `expo` lên `~57.0.34`. `expo-doctor` đạt 21/21. | `frontend/package.json`, `app.json` (plugin `expo-font`) |
| `expo-updates` để dùng EAS Update (`npx expo install expo-updates`, `eas update:configure`) | `frontend/` |

### 3.4. Biến môi trường trên server

| Biến | Giá trị | Ghi chú |
| --- | --- | --- |
| `PORT` | do dịch vụ cấp | `TomcatServer` đã đọc sẵn |
| `DB_URL` | `jdbc:mariadb://<host>:<port>/memestudy?useUnicode=true&characterEncoding=UTF-8` | `DatabaseManager` đã đọc sẵn |
| `DB_USER`, `DB_PASSWORD` | lấy từ DB của dịch vụ | **Chỉ** đặt ở dashboard, không ghi vào file trong repo |
| `APP_ENV` | `production` | **Bắt buộc khi deploy**: đòi `JWT_SECRET`, đòi DB, chặn `mock-token` (L2–L4). Docker image **đã đặt sẵn** |
| `JWT_SECRET` | chuỗi ngẫu nhiên ≥ 32 byte | L3. Tạo bằng `openssl rand -base64 48` hoặc trình tạo mật khẩu |
| `DB_INIT_SCRIPT` | `/app/database/memestudy_mariadb.sql` | L5. Docker image **đã đặt sẵn**, không cần khai báo |
| `ALLOW_MOCK_TOKEN` | **không đặt** | Chỉ dùng ở máy khi cần test bằng `mock-token-N` |
| `GOOGLE_API_KEY` | key Gemini | Đã hỗ trợ. Nên tạo **key riêng cho server**, đặt giới hạn quota |
| `GEMINI_MODEL` | `gemini-3.6-flash` | Không bắt buộc |
| `CORS_ORIGINS` | `https://<tên>.expo.app` (nhiều domain thì cách nhau bằng dấu phẩy) | L6 ✅. Không đặt = cho mọi origin; đặt sau khi có domain bản web (bước 7) |

### 3.5. Các bước thực hiện

| Bước | Việc | Lệnh / thao tác | Người |
| --- | --- | --- | --- |
| 0 | Commit `docs/`, merge PR `Khanh-AI-Gemini-TaiDe` vào `main` | GitHub | Khánh |
| 1 | ~~Sửa L1–L5, test local~~ ✅ Đã xong 26/11; nhờ Thi đọc lại phần `ExamScreen` (Thi viết màn này) | — | Khánh |
| 2 | ~~Viết `Dockerfile`, build và chạy thử ở máy~~ ✅ Đã xong 26/11 (mục 3.7). Tự chạy lại: `docker build -t memestudy-api .` rồi `docker run -p 8090:8080 --env-file <file env, KHÔNG commit> memestudy-api` | Docker Desktop | Khánh |
| 3 | Tạo project trên dịch vụ đã chọn:<br>• thêm **MariaDB** (không dùng MySQL, xem 2.2);<br>• thêm service từ repo GitHub (dịch vụ tự nhận `Dockerfile` ở gốc repo);<br>• đặt các biến ở 3.4: ghép `DB_URL` dạng `jdbc:mariadb://<host nội bộ>:<port>/<tên database>?useUnicode=true&characterEncoding=UTF-8` từ thông tin kết nối mà dịch vụ cung cấp;<br>• health check path: `/api/health`;<br>• bật domain HTTPS. | Dashboard dịch vụ | Khánh |
| 4 | Kiểm tra server: `GET https://<backend>/api/health`, đăng nhập 2 vai trò, nộp 1 bài, AI giải thích, tải đề (mục 3.6) | Postman CLI / `curl` | Khánh |
| 5 | EAS (`eas.json` đã có, **không cần** `build:configure`):<br>① sửa `EXPO_PUBLIC_API_URL` trong `frontend/eas.json` thành `https://<domain backend>/api`;<br>② `npx eas-cli@latest login`;<br>③ `npx eas-cli@latest build -p android --profile preview`. Lần đầu CLI hỏi tạo project (tự ghi `extra.eas.projectId` vào `app.json`, nhớ commit) và tạo keystore Android: chọn để EAS tạo và giữ hộ;<br>④ build xong, EAS cho link + mã QR để tải APK. | `frontend/` | Khánh |
| 6 | Cài APK lên **điện thoại thật** từ link EAS, chạy hết luồng, chụp ảnh/quay video (đáp ứng luôn yêu cầu C2) | — | Cả hai |
| 7 | Bản web: đặt `EXPO_PUBLIC_API_URL` / `EXPO_PUBLIC_USE_MOCK` giống profile `preview`, chạy `npx expo export --platform web --clear` rồi `npx eas-cli@latest deploy --prod` (EAS Hosting). **Phải có `--clear`**: nếu không, Metro dùng lại cache cũ và giữ URL cũ (đã gặp khi thử 26/11). | `frontend/` | Thi |
| 8 | `npx expo install expo-updates` → `npx eas-cli@latest update:configure` → build lại APK một lần. Từ đó sửa JS chỉ cần `npx eas-cli@latest update --branch preview -m "..."` | `frontend/` | Khánh |
| 9 | README: link APK (trang build EAS), link web, link backend `/api/health`, tài khoản demo, ảnh chụp | `README.md` | Cả hai |
| 10 | Build thêm APK `demo-mock` làm bản dự phòng nếu server sập lúc chấm | `eas build --profile demo-mock` | Khánh |

Thứ tự gợi ý: bước 0–2 ngày 1; bước 3–5 ngày 2; bước 6–8 ngày 3; bước 9–10 ngày 4. Bước 1 có thể làm song song với C3/C5.

### 3.6. Smoke test sau mỗi lần deploy

1. `GET /api/health` trả 200 với `"database": "connected"`.
2. Đăng nhập học sinh; Trang chủ có vòng thi và đề giáo viên giao.
3. Làm và nộp một bài. **Tắt rồi mở lại app**, Lịch sử vẫn có bài vừa nộp (kiểm tra L1).
4. Hỏi Cú AI một câu sai: nhận được lời giải từ Gemini, không phải câu "chưa bật AI".
5. Đăng nhập giáo viên, tải một file đề mẫu, tạo đề, thấy đề bên học sinh, sau đó xoá đề.
6. Gọi API kèm `Authorization: Bearer mock-token-3` phải trả **401** (kiểm tra L2).
7. Xoay ngang điện thoại; mở bản web trên máy tính.

### 3.7. Kết quả chạy thử Dockerfile + eas.json (26/11/2026)

- **`docker build`**: thành công. Image gồm 103 thư viện, chạy bằng user `memestudy` (không phải root), không chứa file `*.local.properties` hay `.env`.
  - Image khá nặng (~840 MB trên Docker Desktop) vì còn `hibernate`, `h2` không dùng tới. **Đã bỏ ngày 30/11** (mục 2.5): còn 86 thư viện.
- **Chạy container như trên server**:
  - Thiết lập: `APP_ENV=production`, database mới tinh và tài khoản DB không có quyền `CREATE DATABASE`, nối tới MariaDB của máy qua `host.docker.internal`.
  - Thiếu `JWT_SECRET` → container dừng, log ghi rõ lý do.
  - Đủ biến → `/api/health` báo `connected`; backend tự nạp script SQL, đăng nhập được cả 2 vai trò; `mock-token` bị trả 401; làm và nộp bài lưu vào DB.
  - AI giải thích gọi Gemini từ trong container thành công (~24 giây; app chờ tối đa 45 giây).
  - Đã xoá container, file biến môi trường, tài khoản và database thử; database `memestudy` thật không đổi.
- **`eas.json`**: `eas config` cần đăng nhập Expo nên chưa chạy được. Thay vào đó đã `expo export --platform android` với đúng biến của `preview` và `demo-mock`: cả hai build được, bundle nhúng đúng URL (không còn `localhost:8080`).
- **Chưa làm** (cần tài khoản của nhóm): build APK thật trên EAS, tạo project trên Railway/Render.
- Trang gốc `/` của backend trả 404: Tomcat nhúng chỉ đăng ký `/api/*` (có từ trước, không ảnh hưởng app).

### 3.8. Rủi ro khi deploy

| Rủi ro | Cách xử lý |
| --- | --- |
| Server ngủ hoặc hết credit đúng lúc chấm | Bật server trước buổi chấm 10 phút; có APK `demo-mock` và phương án D (tunnel) |
| Gemini hết quota hoặc lỗi | Backend đã có lời giải có sẵn làm dự phòng; dùng key riêng cho server và theo dõi quota |
| Lộ key/mật khẩu | Chỉ đặt trong dashboard dịch vụ; `.dockerignore` loại trừ `*.local.properties` và `.env`; không dùng tiền tố `EXPO_PUBLIC_` cho bí mật |
| Đổi URL backend sau khi đã phát APK | Dùng domain cố định của dịch vụ; nếu buộc phải đổi thì `eas update` (bước 8) |
| Lỗi chỉ xuất hiện khi build release (font, ảnh, Reanimated) | Cài APK lên máy thật ngay ở bước 6, đừng để đến hôm nộp |
