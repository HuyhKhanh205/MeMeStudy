package com.memestudy.backend.db;

import com.memestudy.backend.config.AppConfig;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import org.mindrot.jbcrypt.BCrypt;

/**
 * Quản lý kết nối JDBC tới MariaDB (database: memestudy).
 * Tự động đọc cấu hình từ db.properties hoặc biến môi trường (DB_URL, DB_USER, DB_PASSWORD),
 * và tự động khởi tạo bảng + dữ liệu từ database/memestudy_mariadb.sql nếu database mới tạo còn trống.
 */
public class DatabaseManager {

    private static String dbUrl =
            "jdbc:mariadb://localhost:3306/memestudy?useUnicode=true&characterEncoding=UTF-8&createDatabaseIfNotExist=true";
    private static String dbUser = "root";
    private static String dbPassword = "123456";
    private static volatile boolean initialized = false;
    private static volatile boolean mariaDbAvailable = false;
    private static volatile long lastAttemptMs = 0;
    private static final long RETRY_INTERVAL_MS = 10_000;

    static {
        loadConfig();
        initDatabase();
    }

    private static void loadConfig() {
        try {
            Class.forName("org.mariadb.jdbc.Driver");
        } catch (ClassNotFoundException e) {
            System.err.println("[MariaDB] Không tìm thấy org.mariadb.jdbc.Driver: " + e.getMessage());
        }

        Properties props = new Properties();
        try (InputStream in = DatabaseManager.class.getClassLoader().getResourceAsStream("db.properties")) {
            if (in != null) {
                props.load(in);
                dbUrl = props.getProperty("db.url", dbUrl).trim();
                dbUser = props.getProperty("db.user", dbUser).trim();
                dbPassword = props.getProperty("db.password", dbPassword).trim();
            }
        } catch (Exception ignored) {
        }

        // Cấu hình riêng từng máy (mật khẩu MariaDB) — file db.local.properties nằm trong .gitignore,
        // đè lên db.properties (file này được commit nên KHÔNG ghi mật khẩu thật vào đó).
        String dir = System.getProperty("user.dir");
        for (File local : new File[] { new File(dir, "db.local.properties"), new File(dir, "backend/db.local.properties") }) {
            if (local.isFile()) {
                Properties localProps = new Properties();
                try (InputStreamReader r = new InputStreamReader(new FileInputStream(local), StandardCharsets.UTF_8)) {
                    localProps.load(r);
                    dbUrl = localProps.getProperty("db.url", dbUrl).trim();
                    dbUser = localProps.getProperty("db.user", dbUser).trim();
                    dbPassword = localProps.getProperty("db.password", dbPassword).trim();
                    System.out.println("[MariaDB] Loaded local DB config from " + local.getAbsolutePath());
                } catch (Exception e) {
                    System.err.println("[MariaDB] Cannot read " + local + ": " + e.getMessage());
                }
                break;
            }
        }

        String envUrl = System.getenv("DB_URL");
        String envUser = System.getenv("DB_USER");
        String envPass = System.getenv("DB_PASSWORD");
        if (envUrl != null && !envUrl.isBlank()) dbUrl = envUrl.trim();
        if (envUser != null && !envUser.isBlank()) dbUser = envUser.trim();
        if (envPass != null) dbPassword = envPass;
    }

    public static Connection getConnection() throws SQLException {
        try {
            return DriverManager.getConnection(dbUrl, dbUser, dbPassword);
        } catch (SQLException e) {
            // Mất kết nối giữa chừng → đánh dấu chưa sẵn sàng để lần sau thử kết nối lại.
            // Ở chế độ production, DatabaseRequiredFilter sẽ trả 503 thay vì để dữ liệu rơi vào RAM.
            mariaDbAvailable = false;
            throw e;
        }
    }

    /**
     * Gọi trong {@code catch} của mỗi truy vấn trong InMemoryStore. Ở chế độ production: trả 503 cho
     * request hiện tại thay vì để code phía sau lặng lẽ đọc/ghi dữ liệu tạm trong RAM (mất khi khởi động lại).
     * Chạy ở máy thì không làm gì (giữ cách cũ: lỗi DB → dùng dữ liệu trong bộ nhớ).
     */
    public static void failIfProduction(Exception e) {
        if (!AppConfig.isProduction()) {
            return;
        }
        throw new WebApplicationException(e, Response.status(Response.Status.SERVICE_UNAVAILABLE)
                .type(MediaType.APPLICATION_JSON)
                .entity(Map.of("message", "Máy chủ tạm thời không truy cập được cơ sở dữ liệu. Vui lòng thử lại sau."))
                .build());
    }

    /** Chưa kết nối được thì thử lại, nhưng tối đa mỗi {@link #RETRY_INTERVAL_MS} một lần. */
    public static boolean isMariaDbAvailable() {
        if (!initialized
                || (!mariaDbAvailable && System.currentTimeMillis() - lastAttemptMs >= RETRY_INTERVAL_MS)) {
            initDatabase();
        }
        return mariaDbAvailable;
    }

    public static synchronized void initDatabase() {
        if (initialized && mariaDbAvailable) return;
        initialized = true;
        lastAttemptMs = System.currentTimeMillis();

        try (Connection conn = getConnection()) {
            mariaDbAvailable = true;
            boolean hasUsersTable = false;
            // Dùng đúng database trong DB_URL (trên cloud thường không tên là "memestudy")
            try (ResultSet rs = conn.getMetaData().getTables(conn.getCatalog(), null, "users", null)) {
                if (rs.next()) {
                    hasUsersTable = true;
                }
            }

            if (!hasUsersTable) {
                System.out.println("[MariaDB] Database '" + conn.getCatalog() + "' chưa có bảng, đang tự động nạp memestudy_mariadb.sql...");
                runSqlSeedScript(conn);
            }

            // Đảm bảo mật khẩu của 3 tài khoản mặc định (user, admin, teacher) luôn là BCrypt hợp lệ của "123456"
            ensureDefaultPasswords(conn);
            System.out.println("[MariaDB] Kết nối thành công tới: " + dbUrl);
        } catch (Exception e) {
            mariaDbAvailable = false;
            System.err.println("[MariaDB] Chưa kết nối được database (" + e.getMessage() + ") — " + describeTarget()
                    + (AppConfig.isProduction()
                            ? ". Kiểm tra DB_URL / DB_USER / DB_PASSWORD."
                            : ". Đảm bảo MariaDB đang chạy ở cổng 3306 và kiểm tra db.local.properties."));
            logRealCauseBehindPool();
        }
    }

    /** "máy chủ host:port, database x, tài khoản y" — để soát lỗi gõ nhầm (không in mật khẩu). */
    private static String describeTarget() {
        java.util.regex.Matcher m = java.util.regex.Pattern
                .compile("^jdbc:[a-z]+://([^/?]+)/?([^?]*)").matcher(dbUrl == null ? "" : dbUrl.trim());
        boolean ok = m.find();
        String hostPort = ok ? m.group(1) : "? (DB_URL phải bắt đầu bằng jdbc:mariadb://)";
        String db = ok && !m.group(2).isEmpty() ? m.group(2) : "(không ghi)";
        return "máy chủ " + hostPort + ", database " + db + ", tài khoản " + dbUser
                + (dbPassword == null || dbPassword.isEmpty() ? " (mật khẩu trống)" : "");
    }

    /**
     * Có pool (pool=true trong DB_URL) thì driver chỉ báo "No connection available within the specified time",
     * che mất lỗi thật (sai mật khẩu, tường lửa, chưa có database, lỗi TLS...). Thử nối trực tiếp một lần để in lỗi thật.
     */
    private static void logRealCauseBehindPool() {
        if (dbUrl == null || !dbUrl.toLowerCase(java.util.Locale.ROOT).contains("pool=true")) return;
        String direct = dbUrl.replaceAll("(?i)pool=true", "pool=false");
        direct += (direct.contains("?") ? "&" : "?") + "connectTimeout=15000";
        try (Connection c = DriverManager.getConnection(direct, dbUser, dbPassword)) {
            System.err.println("[MariaDB] Nối trực tiếp (không pool) THÀNH CÔNG → lỗi nằm ở cấu hình pool trong DB_URL.");
        } catch (Exception e) {
            StringBuilder sb = new StringBuilder("[MariaDB] Lỗi thật khi nối trực tiếp: ");
            Throwable t = e;
            for (int i = 0; t != null && i < 4; i++, t = t.getCause()) {
                if (i > 0) sb.append(" ← ");
                sb.append(t.getClass().getSimpleName()).append(": ").append(t.getMessage());
            }
            System.err.println(sb);
        }
    }

    private static void runSqlSeedScript(Connection conn) {
        // DB_INIT_SCRIPT: đường dẫn script khi deploy (vd. /app/database/memestudy_mariadb.sql);
        // chạy ở máy thì tự tìm theo thư mục chạy (backend/ hoặc gốc repo).
        List<File> candidates = new ArrayList<>();
        String configured = AppConfig.env("DB_INIT_SCRIPT");
        if (configured != null) {
            candidates.add(new File(configured));
        }
        candidates.add(new File("../database/memestudy_mariadb.sql"));
        candidates.add(new File("database/memestudy_mariadb.sql"));
        File sqlFile = null;
        for (File f : candidates) {
            if (f.isFile()) {
                sqlFile = f;
                break;
            }
        }
        if (sqlFile == null) {
            System.err.println("[MariaDB] Không tìm thấy memestudy_mariadb.sql để tự nạp (đã thử: " + candidates
                    + "). Đặt biến DB_INIT_SCRIPT trỏ tới file này.");
            return;
        }

        try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(new FileInputStream(sqlFile), StandardCharsets.UTF_8));
             Statement stmt = conn.createStatement()) {

            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = reader.readLine()) != null) {
                String trimmed = line.trim();
                if (trimmed.isEmpty() || trimmed.startsWith("--")) {
                    continue;
                }
                sb.append(line).append("\n");
                if (trimmed.endsWith(";")) {
                    String sql = sb.toString().trim();
                    sql = sql.substring(0, sql.length() - 1).trim();
                    sb.setLength(0);
                    // Bỏ qua CREATE DATABASE / USE trong script: luôn nạp vào đúng database ghi trong DB_URL
                    // (trên cloud database thường có tên khác và tài khoản không có quyền tạo database).
                    String head = sql.toUpperCase(java.util.Locale.ROOT);
                    if (head.startsWith("CREATE DATABASE") || head.startsWith("USE ")) {
                        continue;
                    }
                    if (!sql.isEmpty()) {
                        stmt.execute(sql);
                    }
                }
            }
            System.out.println("[MariaDB] Đã khởi tạo thành công toàn bộ bảng và dữ liệu từ: " + sqlFile.getAbsolutePath());
        } catch (Exception e) {
            System.err.println("[MariaDB] Lỗi khi chạy script SQL: " + e.getMessage());
        }
    }

    private static void ensureDefaultPasswords(Connection conn) {
        // Tự động bổ sung cột gender, birth_date, class_name nếu bảng users cũ chưa có (mặc định rỗng cho user mới)
        try (Statement st = conn.createStatement()) {
            st.executeUpdate("ALTER TABLE users ADD COLUMN IF NOT EXISTS gender VARCHAR(20) NOT NULL DEFAULT ''");
            st.executeUpdate("ALTER TABLE users ADD COLUMN IF NOT EXISTS birth_date VARCHAR(20) NOT NULL DEFAULT ''");
            st.executeUpdate("ALTER TABLE users ADD COLUMN IF NOT EXISTS class_name VARCHAR(50) NOT NULL DEFAULT ''");
        } catch (Exception ignored) {
        }

        // Bảng ảnh / audio của câu hỏi (thêm 30/11/2026) — tạo cho database cũ chưa có
        try (Statement st = conn.createStatement()) {
            st.executeUpdate("CREATE TABLE IF NOT EXISTS question_media ( "
                    + "  id INT AUTO_INCREMENT PRIMARY KEY, "
                    + "  kind VARCHAR(10) NOT NULL, "
                    + "  mime_type VARCHAR(100) NOT NULL, "
                    + "  file_name VARCHAR(255) DEFAULT NULL, "
                    + "  size_bytes INT NOT NULL, "
                    + "  data MEDIUMBLOB NOT NULL, "
                    + "  uploaded_by INT DEFAULT NULL, "
                    + "  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP "
                    + ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
        } catch (Exception e) {
            System.err.println("[MariaDB] Không tạo được bảng question_media: " + e.getMessage());
        }

        // Bảng cài đặt đề (thêm 30/11/2026): ẩn/hiện, lịch mở/đóng, số lần làm, chính sách xem điểm / xem lại...
        try (Statement st = conn.createStatement()) {
            st.executeUpdate(com.memestudy.backend.store.ExamSettingsStore.DDL);
        } catch (Exception e) {
            System.err.println("[MariaDB] Không tạo được bảng exam_settings: " + e.getMessage());
        }
        // Lớp học (thêm 30/11/2026): lớp + mã tham gia, học sinh trong lớp, đề giao cho lớp
        // Tiến độ (thêm 30/11/2026): sổ tay lỗi sai (Leitner) + ngày học cho chuỗi ngày
        try (Statement st = conn.createStatement()) {
            st.executeUpdate(com.memestudy.backend.store.PracticeStore.DDL);
        } catch (Exception e) {
            System.err.println("[MariaDB] Không tạo được bảng practice_sessions: " + e.getMessage());
        }
        // Quản trị: nhật ký thao tác + đếm lượt dùng AI
        // Lượt thi đang làm (tiếp tục sau khi thoát giữa chừng / máy chủ khởi động lại)
        try (Statement st = conn.createStatement()) {
            st.executeUpdate(com.memestudy.backend.store.ActiveAttemptStore.DDL);
        } catch (Exception e) {
            System.err.println("[MariaDB] Bảng active_attempts: " + e.getMessage());
        }
        for (String sql : new String[] { com.memestudy.backend.store.AuditLog.DDL, com.memestudy.backend.store.AiUsage.DDL }) {
            try (Statement st = conn.createStatement()) {
                st.executeUpdate(sql);
            } catch (Exception e) {
                System.err.println("[MariaDB] Bảng quản trị: " + e.getMessage());
            }
        }
        for (String sql : com.memestudy.backend.store.PracticeBank.DDL) {
            try (Statement st = conn.createStatement()) {
                st.executeUpdate(sql);
            } catch (Exception e) {
                System.err.println("[MariaDB] Kho câu luyện tập: " + e.getMessage());
            }
        }
        for (String sql : com.memestudy.backend.store.ProgressStore.DDL) {
            try (Statement st = conn.createStatement()) {
                st.executeUpdate(sql);
            } catch (Exception e) {
                System.err.println("[MariaDB] Không tạo được bảng tiến độ: " + e.getMessage());
            }
        }
        for (String sql : com.memestudy.backend.store.ClassStore.DDL) {
            try (Statement st = conn.createStatement()) {
                st.executeUpdate(sql);
            } catch (Exception e) {
                System.err.println("[MariaDB] Không tạo được bảng lớp học: " + e.getMessage());
            }
        }
        for (String sql : com.memestudy.backend.store.ExamSettingsStore.MIGRATIONS) {
            try (Statement st = conn.createStatement()) {
                st.executeUpdate(sql);
            } catch (Exception e) {
                System.err.println("[MariaDB] Migration lỗi (" + sql + "): " + e.getMessage());
            }
        }

        try (PreparedStatement ps = conn.prepareStatement(
                "SELECT id, password_hash FROM users WHERE username IN ('user', 'admin', 'teacher')")) {
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    int id = rs.getInt("id");
                    String hash = rs.getString("password_hash");
                    // Production (server public): KHÔNG ghi đè mật khẩu đã đổi — chỉ sửa khi chuỗi băm hỏng
                    // (không phải BCrypt, vd dữ liệu mẫu cũ). Chạy ở máy: luôn đưa về "123456" cho tiện demo.
                    boolean wellFormed = hash != null && hash.matches("^\\$2[aby]\\$\\d{2}\\$[./A-Za-z0-9]{53}$");
                    boolean valid;
                    if (AppConfig.isProduction()) {
                        valid = wellFormed;
                    } else {
                        valid = false;
                        try {
                            valid = wellFormed && BCrypt.checkpw("123456", hash);
                        } catch (Exception ignored) {
                        }
                    }
                    if (!valid) {
                        String newHash = BCrypt.hashpw("123456", BCrypt.gensalt());
                        try (PreparedStatement up = conn.prepareStatement(
                                "UPDATE users SET password_hash = ? WHERE id = ?")) {
                            up.setString(1, newHash);
                            up.setInt(2, id);
                            up.executeUpdate();
                        }
                    }
                }
            }
        } catch (Exception ignored) {
        }
    }
}
