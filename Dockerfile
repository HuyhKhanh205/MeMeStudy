# MeMeStudy: backend (Java 17 + Tomcat 10.1 nhúng + Jersey) + bản web (Expo) trong MỘT image —
# web ở "/", API ở "/api" (cùng một địa chỉ, không cần CORS). Dùng để deploy (Render / Railway / VPS).
# Build ở thư mục gốc repo vì image cần frontend/, backend/ và database/memestudy_mariadb.sql:
#   docker build -t memestudy .
#   docker run -p 8090:8080 --env-file <file-bien-moi-truong> memestudy
# Biến môi trường cần đặt: xem docs/deploy-render-tidb.md.

# ---------- Bước 0: build bản web (Expo export) ----------
FROM node:22-bookworm-slim AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
# API tương đối: web gọi /api trên chính địa chỉ đang mở → chạy được dưới mọi domain
ENV EXPO_PUBLIC_API_URL=/api \
    EXPO_PUBLIC_USE_MOCK=false \
    CI=1
RUN npx expo export --platform web --output-dir dist --clear

# ---------- Bước 1: biên dịch backend + gom thư viện ----------
FROM maven:3.9-eclipse-temurin-17 AS build
WORKDIR /build

# Tải trước phần lớn thư viện (được cache, chỉ tải lại khi pom.xml đổi)
COPY backend/pom.xml .
RUN mvn -B -q dependency:go-offline

COPY backend/src ./src
RUN mvn -B -q compile dependency:copy-dependencies \
        -DincludeScope=runtime -DoutputDirectory=target/lib

# ---------- Bước 2: image chạy (chỉ JRE, không có Maven / Node / mã nguồn) ----------
FROM eclipse-temurin:17-jre
WORKDIR /app

# Không chạy bằng root
RUN useradd --system --create-home --uid 10001 memestudy

COPY --from=build /build/target/classes ./classes
COPY --from=build /build/target/lib ./lib
# Trang dự phòng khi không có bản web
COPY backend/src/main/webapp ./src/main/webapp
# Script tạo bảng + dữ liệu mẫu, tự nạp khi database còn trống
COPY database/memestudy_mariadb.sql ./database/memestudy_mariadb.sql
# Bản web (backend phục vụ ở "/" khi có WEB_DIR)
COPY --from=web /web/dist ./web

RUN mkdir -p target/tomcat && chown -R memestudy:memestudy /app
USER memestudy

# Mặc định chạy chế độ production: bắt buộc có JWT_SECRET + database, chặn mock-token.
# Các biến bí mật (JWT_SECRET, DB_URL, DB_USER, DB_PASSWORD, GOOGLE_API_KEY) đặt ở dịch vụ deploy, KHÔNG ghi vào đây.
ENV APP_ENV=production \
    PORT=8080 \
    DB_INIT_SCRIPT=/app/database/memestudy_mariadb.sql \
    WEB_DIR=/app/web

EXPOSE 8080

# Gói miễn phí của Render chỉ có 512 MB RAM: heap tối đa 55%, SerialGC + stack nhỏ cho gọn bộ nhớ
CMD ["java", "-XX:MaxRAMPercentage=55", "-XX:+UseSerialGC", "-Xss512k", "-XX:TieredStopAtLevel=1", \
     "-Dfile.encoding=UTF-8", "-cp", "classes:lib/*", "com.memestudy.backend.TomcatServer"]
