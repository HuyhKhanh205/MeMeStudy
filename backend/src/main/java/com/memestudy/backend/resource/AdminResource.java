package com.memestudy.backend.resource;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.memestudy.backend.db.DatabaseManager;
import com.memestudy.backend.model.ApiResponse;
import com.memestudy.backend.model.UserDto;
import com.memestudy.backend.security.AccountGuard;
import com.memestudy.backend.store.AdminStore;
import com.memestudy.backend.store.AuditLog;
import com.memestudy.backend.store.ExamSettingsStore;
import com.memestudy.backend.store.InMemoryStore;
import com.memestudy.backend.store.TeacherStore;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.HeaderParam;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.PUT;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.core.HttpHeaders;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Chức năng chỉ dành cho quản trị viên (/api/admin).
 *
 * <pre>
 * GET  /admin/stats                         → số liệu toàn hệ thống
 * GET  /admin/users?role=&status=&q=&page=  → danh sách tài khoản
 * GET  /admin/users/{id}                    → chi tiết tài khoản
 * POST /admin/users { fullName, username, role } → tạo giáo viên / quản trị (mật khẩu tạm trả một lần)
 * PUT  /admin/users/{id}/status { status }  → duyệt (ACTIVE) / khoá (LOCKED)
 * PUT  /admin/users/{id}/role { role }      → đổi vai trò USER / TEACHER / ADMIN
 * POST /admin/users/{id}/reset-password     → mật khẩu tạm mới (trả một lần)
 * GET  /admin/seasons                       → đợt thi + vòng + bài của vòng
 * POST /admin/seasons { id, name, startDate, endDate, description?, copyFrom? }
 * PUT  /admin/seasons/{id} { name, startDate, endDate, description? }
 * POST /admin/seasons/{id}/activate         → chọn đợt đang diễn ra
 * PUT  /admin/rounds/{id} { title, description, durationMinutes, locked }
 * PUT  /admin/rounds/{id}/settings { openAt, closeAt, scorePolicy, reviewPolicy, ..., preventScreenshot, maxLeaves }
 *      → áp dụng cho mọi bài của vòng
 * GET  /admin/audit?actorId=&action=&before=&limit= → nhật ký thao tác
 * </pre>
 */
@Path("/admin")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class AdminResource {

    private static final Pattern USERNAME = Pattern.compile("^[A-Za-z0-9._-]{3,50}$");
    private static final Pattern SEASON_ID = Pattern.compile("^\\d{4}-\\d{4}$");
    private static final Set<String> ROLES = Set.of("USER", "TEACHER", "ADMIN");

    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class UserRequest {
        private String fullName;
        private String username;
        private String role;
        private String status;
        public String getFullName() { return fullName; }
        public void setFullName(String v) { fullName = v; }
        public String getUsername() { return username; }
        public void setUsername(String v) { username = v; }
        public String getRole() { return role; }
        public void setRole(String v) { role = v; }
        public String getStatus() { return status; }
        public void setStatus(String v) { status = v; }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class SeasonRequest {
        private String id;
        private String name;
        private String startDate;
        private String endDate;
        private String description;
        private String copyFrom;
        public String getId() { return id; }
        public void setId(String v) { id = v; }
        public String getName() { return name; }
        public void setName(String v) { name = v; }
        public String getStartDate() { return startDate; }
        public void setStartDate(String v) { startDate = v; }
        public String getEndDate() { return endDate; }
        public void setEndDate(String v) { endDate = v; }
        public String getDescription() { return description; }
        public void setDescription(String v) { description = v; }
        public String getCopyFrom() { return copyFrom; }
        public void setCopyFrom(String v) { copyFrom = v; }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class RoundRequest {
        private String title;
        private String description;
        private Integer durationMinutes;
        private Boolean locked;
        public String getTitle() { return title; }
        public void setTitle(String v) { title = v; }
        public String getDescription() { return description; }
        public void setDescription(String v) { description = v; }
        public Integer getDurationMinutes() { return durationMinutes; }
        public void setDurationMinutes(Integer v) { durationMinutes = v; }
        public Boolean getLocked() { return locked; }
        public void setLocked(Boolean v) { locked = v; }
    }

    private static Response error(Response.Status status, String message) {
        return Response.status(status).entity(ApiResponse.error(message)).build();
    }

    private static Response ok(Object data) {
        return Response.ok(ApiResponse.ok(data)).build();
    }

    /** null nếu là admin và có database; ngược lại Response lỗi. */
    private static Response guard(String authHeader) {
        Response denied = ExamResource.requireAdmin(authHeader);
        if (denied != null) return denied;
        if (!DatabaseManager.isMariaDbAvailable()) {
            return error(Response.Status.SERVICE_UNAVAILABLE, "Chưa kết nối được MariaDB.");
        }
        return null;
    }

    private static Response failed(String what, Exception e) {
        System.err.println("[Admin] " + what + " error: " + e.getMessage());
        return error(Response.Status.INTERNAL_SERVER_ERROR, "Có lỗi khi " + what + ".");
    }

    private static String clean(String s, int max) {
        String t = s == null ? "" : s.trim().replaceAll("\\s+", " ");
        return t.length() > max ? t.substring(0, max) : t;
    }

    // ------------------------------------------------------------ Thống kê

    @GET
    @Path("/stats")
    public Response stats(@HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        Response g = guard(authHeader);
        if (g != null) return g;
        try {
            return ok(AdminStore.stats());
        } catch (Exception e) {
            return failed("đọc thống kê", e);
        }
    }

    // ------------------------------------------------------------ Tài khoản

    @GET
    @Path("/users")
    public Response users(@QueryParam("role") String role, @QueryParam("status") String status, @QueryParam("q") String q,
                          @QueryParam("page") Integer page, @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        Response g = guard(authHeader);
        if (g != null) return g;
        try {
            return ok(AdminStore.users(role, status, q, page == null ? 0 : page));
        } catch (Exception e) {
            return failed("đọc danh sách tài khoản", e);
        }
    }

    @GET
    @Path("/users/{id:\\d+}")
    public Response user(@PathParam("id") int id, @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        Response g = guard(authHeader);
        if (g != null) return g;
        try {
            Map<String, Object> u = AdminStore.userDetail(id);
            return u == null ? error(Response.Status.NOT_FOUND, "Không tìm thấy tài khoản.") : ok(u);
        } catch (Exception e) {
            return failed("đọc tài khoản", e);
        }
    }

    @POST
    @Path("/users")
    public Response createUser(UserRequest body, @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        Response g = guard(authHeader);
        if (g != null) return g;
        String fullName = clean(body == null ? null : body.getFullName(), 120);
        String username = body == null || body.getUsername() == null ? "" : body.getUsername().trim();
        String role = body == null || body.getRole() == null ? "TEACHER" : body.getRole().trim().toUpperCase();
        if (fullName.length() < 2) return error(Response.Status.BAD_REQUEST, "Họ tên từ 2 ký tự.");
        if (!USERNAME.matcher(username).matches()) {
            return error(Response.Status.BAD_REQUEST, "Tên đăng nhập 3–50 ký tự, chỉ gồm chữ không dấu, số, dấu . _ -");
        }
        if (!"TEACHER".equals(role) && !"ADMIN".equals(role)) {
            return error(Response.Status.BAD_REQUEST, "Chỉ tạo tài khoản giáo viên hoặc quản trị (học sinh tự đăng ký / tạo theo lớp).");
        }
        if (InMemoryStore.findByUsername(username) != null) return error(Response.Status.CONFLICT, "Tên đăng nhập đã tồn tại.");
        try {
            String password = AdminStore.newPassword();
            UserDto created = InMemoryStore.registerUser(username, password, fullName, role, AccountGuard.ACTIVE);
            AuditLog.record(ExamResource.currentUser(authHeader), "user.create", "user", created.getId(),
                    role + " @" + username + " — " + fullName);
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("user", AdminStore.userDetail(created.getId()));
            out.put("password", password);
            return Response.status(Response.Status.CREATED).entity(ApiResponse.ok(out)).build();
        } catch (Exception e) {
            return failed("tạo tài khoản", e);
        }
    }

    /** Kiểm tra trước khi khoá / hạ quyền: không phải chính mình, không phải admin hoạt động cuối cùng. */
    private static Response protectAdmins(UserDto me, Map<String, Object> target, boolean removesAdmin) throws Exception {
        if (((Integer) target.get("id")) == me.getId()) {
            return error(Response.Status.BAD_REQUEST, "Không thể tự khoá hoặc tự đổi vai trò của chính mình.");
        }
        if (removesAdmin && "ADMIN".equals(target.get("role")) && "ACTIVE".equals(target.get("status"))
                && AdminStore.activeAdmins() <= 1) {
            return error(Response.Status.BAD_REQUEST, "Phải còn ít nhất một quản trị viên đang hoạt động.");
        }
        return null;
    }

    @PUT
    @Path("/users/{id:\\d+}/status")
    public Response setStatus(@PathParam("id") int id, UserRequest body,
                              @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        Response g = guard(authHeader);
        if (g != null) return g;
        String status = body == null || body.getStatus() == null ? "" : body.getStatus().trim().toUpperCase();
        if (!AccountGuard.ACTIVE.equals(status) && !AccountGuard.LOCKED.equals(status)) {
            return error(Response.Status.BAD_REQUEST, "Trạng thái là ACTIVE (duyệt / mở khoá) hoặc LOCKED (khoá).");
        }
        try {
            Map<String, Object> target = AdminStore.userDetail(id);
            if (target == null) return error(Response.Status.NOT_FOUND, "Không tìm thấy tài khoản.");
            UserDto me = ExamResource.currentUser(authHeader);
            Response p = protectAdmins(me, target, AccountGuard.LOCKED.equals(status));
            if (p != null) return p;
            String before = (String) target.get("status");
            AdminStore.setStatus(id, status);
            AccountGuard.invalidate(id);
            String action = AccountGuard.LOCKED.equals(status) ? "user.lock"
                    : AccountGuard.PENDING.equals(before) ? "user.approve" : "user.unlock";
            AuditLog.record(me, action, "user", id, "@" + target.get("username") + ": " + before + " → " + status);
            return ok(AdminStore.userDetail(id));
        } catch (Exception e) {
            return failed("đổi trạng thái tài khoản", e);
        }
    }

    @PUT
    @Path("/users/{id:\\d+}/role")
    public Response setRole(@PathParam("id") int id, UserRequest body,
                            @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        Response g = guard(authHeader);
        if (g != null) return g;
        String role = body == null || body.getRole() == null ? "" : body.getRole().trim().toUpperCase();
        if (!ROLES.contains(role)) return error(Response.Status.BAD_REQUEST, "Vai trò là USER, TEACHER hoặc ADMIN.");
        try {
            Map<String, Object> target = AdminStore.userDetail(id);
            if (target == null) return error(Response.Status.NOT_FOUND, "Không tìm thấy tài khoản.");
            UserDto me = ExamResource.currentUser(authHeader);
            Response p = protectAdmins(me, target, !"ADMIN".equals(role));
            if (p != null) return p;
            AdminStore.setRole(id, role);
            // Đổi sang giáo viên / quản trị bằng tay = đã được duyệt
            if (!"USER".equals(role) && AccountGuard.PENDING.equals(target.get("status"))) {
                AdminStore.setStatus(id, AccountGuard.ACTIVE);
            }
            AccountGuard.invalidate(id);
            AuditLog.record(me, "user.role", "user", id, "@" + target.get("username") + ": " + target.get("role") + " → " + role);
            return ok(AdminStore.userDetail(id));
        } catch (Exception e) {
            return failed("đổi vai trò", e);
        }
    }

    @POST
    @Path("/users/{id:\\d+}/reset-password")
    public Response resetPassword(@PathParam("id") int id, @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        Response g = guard(authHeader);
        if (g != null) return g;
        try {
            Map<String, Object> target = AdminStore.userDetail(id);
            if (target == null) return error(Response.Status.NOT_FOUND, "Không tìm thấy tài khoản.");
            String password = AdminStore.newPassword();
            AdminStore.setPassword(id, password);
            AuditLog.record(ExamResource.currentUser(authHeader), "user.reset-password", "user", id, "@" + target.get("username"));
            return ok(Map.of("password", password));
        } catch (Exception e) {
            return failed("đặt lại mật khẩu", e);
        }
    }

    // ------------------------------------------------------------ Đợt thi & vòng thi

    @GET
    @Path("/seasons")
    public Response seasons(@HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        Response g = guard(authHeader);
        if (g != null) return g;
        try {
            return ok(AdminStore.seasons());
        } catch (Exception e) {
            return failed("đọc đợt thi", e);
        }
    }

    @POST
    @Path("/seasons")
    public Response createSeason(SeasonRequest body, @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        Response g = guard(authHeader);
        if (g != null) return g;
        String id = body == null || body.getId() == null ? "" : body.getId().trim();
        String name = clean(body == null ? null : body.getName(), 120);
        if (!SEASON_ID.matcher(id).matches()) return error(Response.Status.BAD_REQUEST, "Mã đợt dạng 2027-2028.");
        if (name.isEmpty()) return error(Response.Status.BAD_REQUEST, "Hãy nhập tên đợt thi.");
        try {
            if (AdminStore.seasonExists(id)) return error(Response.Status.CONFLICT, "Đợt " + id + " đã có.");
            String copyFrom = body.getCopyFrom() == null || body.getCopyFrom().isBlank() ? null : body.getCopyFrom().trim();
            if (copyFrom != null && !AdminStore.seasonExists(copyFrom)) {
                return error(Response.Status.BAD_REQUEST, "Không có đợt " + copyFrom + " để nhân bản.");
            }
            AdminStore.createSeason(id, name, clean(body.getStartDate(), 20), clean(body.getEndDate(), 20),
                    clean(body.getDescription(), 500), copyFrom);
            AuditLog.record(ExamResource.currentUser(authHeader), "season.create", "season", id,
                    name + (copyFrom == null ? "" : " (nhân bản vòng từ " + copyFrom + ")"));
            return Response.status(Response.Status.CREATED).entity(ApiResponse.ok(AdminStore.seasons())).build();
        } catch (Exception e) {
            return failed("tạo đợt thi", e);
        }
    }

    @PUT
    @Path("/seasons/{id}")
    public Response updateSeason(@PathParam("id") String id, SeasonRequest body,
                                 @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        Response g = guard(authHeader);
        if (g != null) return g;
        String name = clean(body == null ? null : body.getName(), 120);
        if (name.isEmpty()) return error(Response.Status.BAD_REQUEST, "Hãy nhập tên đợt thi.");
        try {
            if (!AdminStore.seasonExists(id)) return error(Response.Status.NOT_FOUND, "Không tìm thấy đợt thi.");
            AdminStore.updateSeason(id, name, clean(body.getStartDate(), 20), clean(body.getEndDate(), 20),
                    clean(body.getDescription(), 500));
            AuditLog.record(ExamResource.currentUser(authHeader), "season.update", "season", id, name);
            return ok(AdminStore.seasons());
        } catch (Exception e) {
            return failed("sửa đợt thi", e);
        }
    }

    @POST
    @Path("/seasons/{id}/activate")
    public Response activateSeason(@PathParam("id") String id, @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        Response g = guard(authHeader);
        if (g != null) return g;
        try {
            if (!AdminStore.seasonExists(id)) return error(Response.Status.NOT_FOUND, "Không tìm thấy đợt thi.");
            AdminStore.activateSeason(id);
            AuditLog.record(ExamResource.currentUser(authHeader), "season.activate", "season", id, "Đợt đang diễn ra: " + id);
            return ok(AdminStore.seasons());
        } catch (Exception e) {
            return failed("chọn đợt đang diễn ra", e);
        }
    }

    @PUT
    @Path("/rounds/{id:\\d+}")
    public Response updateRound(@PathParam("id") int id, RoundRequest body,
                                @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        Response g = guard(authHeader);
        if (g != null) return g;
        String title = clean(body == null ? null : body.getTitle(), 180);
        int duration = body == null || body.getDurationMinutes() == null ? 15 : body.getDurationMinutes();
        if (title.isEmpty()) return error(Response.Status.BAD_REQUEST, "Hãy nhập tên vòng.");
        if (duration < 1 || duration > 180) return error(Response.Status.BAD_REQUEST, "Thời gian từ 1 đến 180 phút.");
        try {
            boolean locked = Boolean.TRUE.equals(body.getLocked());
            if (!AdminStore.updateRound(id, title, clean(body.getDescription(), 500), duration, locked)) {
                return error(Response.Status.NOT_FOUND, "Không tìm thấy vòng.");
            }
            AuditLog.record(ExamResource.currentUser(authHeader), locked ? "round.lock" : "round.update", "round", id,
                    title + (locked ? " — khoá với học sinh" : ""));
            return ok(AdminStore.seasons());
        } catch (Exception e) {
            return failed("sửa vòng thi", e);
        }
    }

    /**
     * Áp dụng một bộ cài đặt cho MỌI bài của vòng (lịch mở/đóng, xem điểm / xem lại, xáo trộn, ôn tập,
     * chống gian lận). Tên và thời gian làm của từng bài giữ nguyên; muốn chỉnh riêng một bài thì mở cài đặt bài đó.
     */
    @PUT
    @Path("/rounds/{id:\\d+}/settings")
    public Response updateRoundSettings(@PathParam("id") int id, ExamResource.SettingsRequest body,
                                        @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        Response g = guard(authHeader);
        if (g != null) return g;
        if (body == null) return error(Response.Status.BAD_REQUEST, "Thiếu dữ liệu cài đặt.");
        try {
            List<Map<String, Object>> exams = new ArrayList<>();
            for (Map<String, Object> e : InMemoryStore.listExams()) {
                if (((Integer) e.get("roundId")) == id && ((Integer) e.get("order")) > 0) exams.add(e);
            }
            if (exams.isEmpty()) return error(Response.Status.NOT_FOUND, "Vòng này chưa có bài nào.");
            List<ExamSettingsStore.Settings> all = new ArrayList<>();
            for (Map<String, Object> e : exams) {
                ExamResource.SettingsCheck c = ExamResource.buildSettings((Integer) e.get("id"), false, body);
                if (c.error() != null) return c.error();
                all.add(c.settings());
            }
            for (int i = 0; i < exams.size(); i++) {
                Map<String, Object> e = exams.get(i);
                TeacherStore.updateExam((Integer) e.get("id"), (String) e.get("title"),
                        (Integer) e.get("durationMinutes"), all.get(i));
            }
            AuditLog.record(ExamResource.currentUser(authHeader), "round.settings", "round", id,
                    "Cài đặt chung cho " + exams.size() + " bài"
                            + (Boolean.TRUE.equals(body.getPreventScreenshot()) ? " · chặn chụp màn hình" : "")
                            + (body.getMaxLeaves() != null && body.getMaxLeaves() > 0
                                    ? " · tự nộp khi rời app quá " + body.getMaxLeaves() + " lần" : ""));
            return ok(Map.of("updated", exams.size()));
        } catch (Exception e) {
            return failed("lưu cài đặt vòng", e);
        }
    }

    // ------------------------------------------------------------ Nhật ký

    @GET
    @Path("/audit")
    public Response audit(@QueryParam("actorId") Integer actorId, @QueryParam("action") String action,
                          @QueryParam("before") Integer before, @QueryParam("limit") Integer limit,
                          @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        Response g = guard(authHeader);
        if (g != null) return g;
        try {
            return ok(AuditLog.list(actorId, action, before, limit == null ? 50 : limit));
        } catch (Exception e) {
            return failed("đọc nhật ký", e);
        }
    }
}
