# Hướng dẫn cài MeMeStudy trên điện thoại

Server: **https://memestudy.onrender.com** (gói miễn phí: ngủ sau 15 phút không ai dùng — lần mở đầu chờ khoảng 1 phút).

## Android — cài file APK

1. Trên điện thoại Android, mở trang build: **https://expo.dev/accounts/huynhminhkhanh/projects/memestudy/builds/a5e34b1f-515b-42ec-9a74-1d73a0bd078e** → bấm **Install** (hoặc quét mã QR trên trang đó bằng camera). Tải thẳng file: https://expo.dev/artifacts/eas/c1yvDTa6keiTyx3fMTvwNBQc2In4ahUGORR9Tm4qdwc.apk
   - Bản 1.0.0 (versionCode 2), build ngày 01/12/2026, gọi server `https://memestudy.onrender.com/api`.
2. Tải file `.apk` → mở file. Lần đầu Android hỏi **"Cho phép cài ứng dụng từ nguồn này"** → bật cho trình duyệt / ứng dụng Tệp → **Cài đặt**.
3. Google Play Protect có thể cảnh báo "ứng dụng không xác định" (vì app không qua Play Store) → **Vẫn cài đặt** / **Cài đặt mà không quét**.
4. Mở **MeMeStudy** (biểu tượng chú cú nền tím) → đăng nhập.

Cập nhật bản mới: cài file APK mới đè lên bản cũ (giữ nguyên dữ liệu vì dữ liệu nằm trên server).

## iPhone / iPad — dùng như app qua Safari (miễn phí)

iOS không cài được file APK, và cài app iOS thật (TestFlight / App Store) cần tài khoản **Apple Developer 99 USD/năm**. Thay vào đó dùng bản web, thêm vào màn hình chính để mở như một app:

1. Mở **Safari** (bắt buộc Safari, không dùng Chrome/Zalo/Messenger) → vào **https://memestudy.onrender.com** → chờ trang hiện màn đăng nhập.
2. Bấm nút **Chia sẻ** (ô vuông có mũi tên lên, ở thanh dưới hoặc trên).
3. Kéo xuống chọn **Thêm vào MH chính** (*Add to Home Screen*) → tên **MeMeStudy** → **Thêm**.
4. Trên màn hình chính có biểu tượng **chú cú nền tím** → chạm để mở: app chạy **toàn màn hình**, không có thanh địa chỉ Safari, giữ đăng nhập.

Mẹo:
- Nếu mở link từ Zalo / Messenger: bấm **⋯** → **Mở bằng trình duyệt / Safari** rồi làm từ bước 2.
- Biểu tượng hiện ảnh chụp trang thay vì chú cú: xoá biểu tượng đó, mở lại link trong Safari, chờ trang tải xong rồi thêm lại.
- Xoay ngang được; iPad dùng tốt với màn hình lớn.
- Bài nghe không có tiếng: tắt chế độ im lặng (nút gạt bên hông iPhone) và tăng âm lượng, rồi bấm phát lại.

Những gì khác so với app Android:
| Tính năng | iPhone (web) | Android (APK) |
| --- | --- | --- |
| Làm bài, luyện tập, Cú AI, sổ tay, bảng xếp hạng, lớp học | Có | Có |
| Giáo viên / quản trị: soạn đề, chọn ảnh câu hỏi | Có | Có |
| Chặn chụp màn hình khi thi (`preventScreenshot`) | Không (trình duyệt không cho chặn) | Có |
| Đếm số lần rời app khi thi | Có (khi chuyển tab / về màn hình chính) | Có |

## Máy tính

Mở **https://memestudy.onrender.com** bằng Chrome / Edge / Safari. Chrome / Edge có biểu tượng **Cài đặt ứng dụng** trên thanh địa chỉ để mở như app riêng.

## Khi muốn có app iOS thật (tuỳ chọn, tốn phí)

1. Đăng ký **Apple Developer Program** (99 USD/năm).
2. `npx eas-cli@latest build -p ios --profile preview` — EAS tự tạo chứng chỉ; với bản `internal` cần đăng ký UDID từng iPhone (`npx eas-cli@latest device:create`).
3. Hoặc `npx eas-cli@latest submit -p ios` lên **TestFlight** rồi mời người thử qua email.
