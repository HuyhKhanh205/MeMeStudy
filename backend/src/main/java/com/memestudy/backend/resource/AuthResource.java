package com.memestudy.backend.resource;

import com.memestudy.backend.model.ApiResponse;
import com.memestudy.backend.model.AttemptResultDto;
import com.memestudy.backend.model.UserDto;
import com.memestudy.backend.security.JwtUtil;
import com.memestudy.backend.store.InMemoryStore;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.HeaderParam;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.PUT;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.HttpHeaders;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.mindrot.jbcrypt.BCrypt;

/**
 * REST Resource xử lý Đăng nhập, Đăng ký, Thông tin người dùng hiện tại (/me)
 * và Hồ sơ cá nhân (/profile) phục vụ LoginScreen, RegisterScreen, AuthProvider và ProfileScreen (FE-6).
 */
@Path("/auth")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class AuthResource {

    /** Đếm đăng nhập sai liên tiếp theo tên đăng nhập (để ghi nhật ký khi bị dò mật khẩu). */
    private static final java.util.Map<String, Integer> FAILED_LOGINS = new java.util.concurrent.ConcurrentHashMap<>();

    public static class LoginPayload {
        private String username;
        private String password;

        public String getUsername() {
            return username;
        }

        public void setUsername(String username) {
            this.username = username;
        }

        public String getPassword() {
            return password;
        }

        public void setPassword(String password) {
            this.password = password;
        }
    }

    public static class RegisterPayload {
        private String username;
        private String password;
        private String fullName;
        private String role;

        public String getUsername() {
            return username;
        }

        public void setUsername(String username) {
            this.username = username;
        }

        public String getPassword() {
            return password;
        }

        public void setPassword(String password) {
            this.password = password;
        }

        public String getFullName() {
            return fullName;
        }

        public void setFullName(String fullName) {
            this.fullName = fullName;
        }

        public String getRole() {
            return role;
        }

        public void setRole(String role) {
            this.role = role;
        }
    }

    @POST
    @Path("/login")
    public Response login(LoginPayload body) {
        if (body == null
                || body.getUsername() == null
                || body.getUsername().isBlank()
                || body.getPassword() == null
                || body.getPassword().isEmpty()) {
            return Response.status(Response.Status.BAD_REQUEST)
                    .entity(ApiResponse.error("Vui lòng nhập tên đăng nhập và mật khẩu."))
                    .build();
        }

        InMemoryStore.AccountRecord account = InMemoryStore.findByUsername(body.getUsername());
        if (account == null || !BCrypt.checkpw(body.getPassword(), account.getPasswordHash())) {
            String key = body.getUsername().trim().toLowerCase();
            int fails = FAILED_LOGINS.merge(key, 1, Integer::sum);
            if (fails == 5 || (fails > 5 && fails % 10 == 0)) {
                com.memestudy.backend.store.AuditLog.record(null, "auth.failed-logins", "user", null,
                        "@" + key + " đăng nhập sai " + fails + " lần liên tiếp");
            }
            return Response.status(Response.Status.UNAUTHORIZED)
                    .entity(ApiResponse.error("Sai tên đăng nhập hoặc mật khẩu."))
                    .build();
        }

        FAILED_LOGINS.remove(body.getUsername().trim().toLowerCase());
        UserDto user = account.getUser();
        if (com.memestudy.backend.security.AccountGuard.LOCKED.equalsIgnoreCase(user.getStatus())) {
            return Response.status(Response.Status.FORBIDDEN)
                    .entity(ApiResponse.error("Tài khoản đã bị khoá. Liên hệ quản trị viên."))
                    .build();
        }
        String token = JwtUtil.generateToken(user);

        Map<String, Object> authData = new HashMap<>();
        authData.put("token", token);
        authData.put("user", user);
        return Response.ok(ApiResponse.ok(authData)).build();
    }

    @POST
    @Path("/register")
    public Response register(RegisterPayload body) {
        if (body == null
                || body.getFullName() == null
                || body.getFullName().isBlank()
                || body.getUsername() == null
                || body.getUsername().trim().length() < 3
                || body.getPassword() == null
                || body.getPassword().length() < 6) {
            return Response.status(Response.Status.BAD_REQUEST)
                    .entity(ApiResponse.error("Thông tin đăng ký không hợp lệ (username >= 3 ký tự, mật khẩu >= 6 ký tự)."))
                    .build();
        }

        if (InMemoryStore.findByUsername(body.getUsername()) != null) {
            return Response.status(Response.Status.CONFLICT)
                    .entity(ApiResponse.error("Tên đăng nhập đã tồn tại."))
                    .build();
        }

        // Đăng ký công khai: học sinh dùng ngay; giáo viên chờ quản trị viên duyệt; KHÔNG ai tự tạo được ADMIN
        String role = body.getRole() == null ? "USER" : body.getRole().trim().toUpperCase();
        if ("ADMIN".equals(role)) {
            return Response.status(Response.Status.BAD_REQUEST)
                    .entity(ApiResponse.error("Không thể tự đăng ký tài khoản quản trị."))
                    .build();
        }
        boolean teacher = "TEACHER".equals(role);
        UserDto user = InMemoryStore.registerUser(
                body.getUsername(),
                body.getPassword(),
                body.getFullName(),
                teacher ? "TEACHER" : "USER",
                teacher ? com.memestudy.backend.security.AccountGuard.PENDING : com.memestudy.backend.security.AccountGuard.ACTIVE
        );
        String token = JwtUtil.generateToken(user);

        Map<String, Object> authData = new HashMap<>();
        authData.put("token", token);
        authData.put("user", user);
        return Response.status(Response.Status.CREATED).entity(ApiResponse.ok(authData)).build();
    }

    @GET
    @Path("/me")
    public Response me(@HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        Integer userId = JwtUtil.parseUserIdFromHeader(authHeader);
        UserDto user = InMemoryStore.findUserById(userId);
        if (user == null) {
            return Response.status(Response.Status.UNAUTHORIZED)
                    .entity(ApiResponse.error("Phiên đăng nhập đã hết hạn."))
                    .build();
        }
        if (com.memestudy.backend.security.AccountGuard.LOCKED.equalsIgnoreCase(user.getStatus())) {
            return Response.status(Response.Status.FORBIDDEN)
                    .entity(ApiResponse.error("Tài khoản đã bị khoá. Liên hệ quản trị viên."))
                    .build();
        }
        com.memestudy.backend.security.AccountGuard.invalidate(user.getId()); // "Kiểm tra lại" thấy ngay khi vừa được duyệt
        return Response.ok(ApiResponse.ok(user)).build();
    }

    @GET
    @Path("/profile")
    public Response profile(@HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        UserDto user = InMemoryStore.findUserById(JwtUtil.requireUserId(authHeader));
        if (user == null) {
            return Response.status(Response.Status.UNAUTHORIZED)
                    .entity(ApiResponse.error("Phiên đăng nhập đã hết hạn."))
                    .build();
        }

        List<AttemptResultDto> results = InMemoryStore.getResultsForUser(user.getId());
        Map<Integer, Integer> roundScores = new HashMap<>();
        for (AttemptResultDto r : results) {
            roundScores.put(r.getRoundId(), roundScores.getOrDefault(r.getRoundId(), 0) + r.getScore());
        }
        int attemptCount = roundScores.size();
        Double averageScore = null;
        if (attemptCount > 0) {
            double sum = 0;
            for (int roundScore : roundScores.values()) {
                sum += roundScore;
            }
            averageScore = Math.round((sum / attemptCount) * 10.0) / 10.0;
        }

        Map<String, Object> profileData = new HashMap<>();
        profileData.put("user", user);
        profileData.put("attemptCount", attemptCount);
        profileData.put("averageScore", averageScore);
        profileData.put("results", results);
        return Response.ok(ApiResponse.ok(profileData)).build();
    }

    public static class UpdateProfilePayload {
        private String fullName;
        private String gender;
        private String birthDate;
        private String className;

        public String getFullName() {
            return fullName;
        }

        public void setFullName(String fullName) {
            this.fullName = fullName;
        }

        public String getGender() {
            return gender;
        }

        public void setGender(String gender) {
            this.gender = gender;
        }

        public String getBirthDate() {
            return birthDate;
        }

        public void setBirthDate(String birthDate) {
            this.birthDate = birthDate;
        }

        public String getClassName() {
            return className;
        }

        public void setClassName(String className) {
            this.className = className;
        }
    }

    public static class ChangePasswordPayload {
        private String currentPassword;
        private String newPassword;

        public String getCurrentPassword() {
            return currentPassword;
        }

        public void setCurrentPassword(String currentPassword) {
            this.currentPassword = currentPassword;
        }

        public String getNewPassword() {
            return newPassword;
        }

        public void setNewPassword(String newPassword) {
            this.newPassword = newPassword;
        }
    }

    @PUT
    @Path("/profile")
    public Response updateProfile(
            UpdateProfilePayload body,
            @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader
    ) {
        if (body == null || body.getFullName() == null || body.getFullName().isBlank()) {
            return Response.status(Response.Status.BAD_REQUEST)
                    .entity(ApiResponse.error("Họ và tên không được để trống."))
                    .build();
        }

        int targetUserId = JwtUtil.requireUserId(authHeader);

        UserDto updated = InMemoryStore.updateUserProfile(
                targetUserId,
                body.getFullName(),
                body.getGender(),
                body.getBirthDate(),
                body.getClassName()
        );
        if (updated == null) {
            return Response.status(Response.Status.NOT_FOUND)
                    .entity(ApiResponse.error("Không tìm thấy người dùng."))
                    .build();
        }
        return Response.ok(ApiResponse.ok(updated)).build();
    }

    @PUT
    @Path("/password")
    public Response changePassword(
            ChangePasswordPayload body,
            @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader
    ) {
        if (body == null
                || body.getCurrentPassword() == null
                || body.getCurrentPassword().isEmpty()
                || body.getNewPassword() == null
                || body.getNewPassword().length() < 6) {
            return Response.status(Response.Status.BAD_REQUEST)
                    .entity(ApiResponse.error("Vui lòng nhập mật khẩu hiện tại và mật khẩu mới (tối thiểu 6 ký tự)."))
                    .build();
        }

        int targetUserId = JwtUtil.requireUserId(authHeader);

        boolean ok = InMemoryStore.changeUserPassword(
                targetUserId,
                body.getCurrentPassword(),
                body.getNewPassword()
        );
        if (!ok) {
            return Response.status(Response.Status.BAD_REQUEST)
                    .entity(ApiResponse.error("Mật khẩu hiện tại không đúng."))
                    .build();
        }
        Map<String, Object> res = new HashMap<>();
        res.put("success", true);
        return Response.ok(ApiResponse.ok(res)).build();
    }
}

