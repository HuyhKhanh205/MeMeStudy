# API MeMeStudy

Backend Java 17 (Tomcat 10.1 nhúng + Jersey). Mã nguồn các endpoint: `backend/src/main/java/com/memestudy/backend/resource/`.

| Môi trường | Base URL |
| --- | --- |
| Server online | `https://memestudy.onrender.com/api` |
| Chạy ở máy | `http://localhost:8080/api` |

- Mọi API, trừ `/health`, `/auth/login`, `/auth/register` và `GET /media/{id}`, cần header `Authorization: Bearer <token>` (token lấy từ đăng nhập, hạn 7 ngày).
- Response thành công: `{ "data": ... }`; lỗi: `{ "message": "..." }` (đôi khi kèm `details`) với mã HTTP (400 dữ liệu sai, 401 chưa đăng nhập, 403 không có quyền, 404 không có, 409 xung đột, 503 mất database ở chế độ production).
- Phân quyền: học sinh (`USER`), giáo viên (`TEACHER`, phải được duyệt), quản trị (`ADMIN`). Giáo viên chỉ sửa / xoá / cài đặt đề mình tạo; bài của vòng thi chỉ quản trị viên sửa.
- Đáp án đúng và lời giải chỉ trả về cho học sinh khi đã nộp bài và giáo viên cho xem lại.

## Danh sách endpoint

| Method | Endpoint | Mô tả |
| --- | --- | --- |
| GET | `/health` | Trạng thái server và database |
| POST | `/auth/login`, `/auth/register` | Đăng nhập / đăng ký → `{ token, user }` |
| GET | `/auth/me` | Người dùng hiện tại |
| GET / PUT | `/auth/profile` | Xem / sửa hồ sơ |
| PUT | `/auth/password` | Đổi mật khẩu |
| GET | `/rounds`, `/rounds/{id}` | Danh sách / chi tiết vòng thi |
| POST | `/rounds/{roundId}/attempts?examId=&mode=` | Bắt đầu làm bài (`mode=practice` để ôn tập), máy chủ kiểm tra cài đặt đề; không trả đáp án đúng |
| PUT | `/attempts/{id}/draft` | Lưu nháp đáp án của lượt đang làm `{ answers, leaveCount }` — thoát giữa chừng rồi vào lại trong giờ thì làm tiếp; hết giờ không quay lại thì máy chủ tự nộp với bản nháp |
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
| PUT | `/admin/rounds/{id}/settings` | (Quản trị) Cài đặt chung cho mọi bài của vòng: lịch mở/đóng, xem điểm / xem lại, xáo trộn, ôn tập, chống gian lận (`preventScreenshot`, `maxLeaves`). Bài của vòng luôn hiện, 1 lần làm chính thức |
| GET | `/admin/audit` | (Quản trị) Nhật ký thao tác `?action=&actorId=&before=&limit=` |
| POST | `/media` | Giáo viên tải ảnh (≤ 3 MB) / audio (≤ 5 MB) dạng base64 → `{ url: "media:<id>" }`. Backend nhận dạng loại file theo nội dung |
| GET | `/media/{id}` | Trả file ảnh / audio (không cần token, hỗ trợ `Range` để tua audio) |
| POST | `/exams/import` | Gửi file đề (base64), AI tách câu hỏi, trả bản nháp |
| POST | `/exams/generate` | Gemini soạn đề theo chủ đề `{ topic, count, level?, listening?, notes? }` → bản nháp |
| DELETE | `/exams/{id}` | Xoá đề giáo viên đã tải lên |
