package com.memestudy.backend.resource;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.memestudy.backend.db.DatabaseManager;
import com.memestudy.backend.model.ApiResponse;
import com.memestudy.backend.model.UserDto;
import com.memestudy.backend.security.JwtUtil;
import com.memestudy.backend.store.AuditLog;
import com.memestudy.backend.store.ClassStore;
import com.memestudy.backend.store.InMemoryStore;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.DELETE;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.HeaderParam;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.PUT;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.HttpHeaders;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Lớp học (/api/classes).
 *
 * <pre>
 * Giáo viên / quản trị:
 *   GET    /classes                         → lớp của tôi (quản trị: mọi lớp)
 *   POST   /classes            { name }     → tạo lớp, sinh mã tham gia 6 ký tự
 *   GET    /classes/{id}                    → chi tiết: học sinh, đề đã giao
 *   PUT    /classes/{id}       { name }     → đổi tên
 *   DELETE /classes/{id}                    → xoá lớp (không xoá tài khoản học sinh)
 *   POST   /classes/{id}/code               → đổi mã tham gia
 *   DELETE /classes/{id}/members/{userId}   → bỏ học sinh khỏi lớp
 *   POST   /classes/{id}/students { names } → tạo tài khoản hàng loạt (trả mật khẩu một lần)
 * Học sinh:
 *   GET    /classes/mine                    → lớp của em
 *   POST   /classes/join       { code }     → vào lớp bằng mã
 *   DELETE /classes/mine/{id}               → rời lớp
 * </pre>
 */
@Path("/classes")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class ClassResource {

    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class NameRequest {
        private String name;
        public String getName() { return name; }
        public void setName(String name) { this.name = name; }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class JoinRequest {
        private String code;
        public String getCode() { return code; }
        public void setCode(String code) { this.code = code; }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class StudentsRequest {
        private List<String> names;
        public List<String> getNames() { return names; }
        public void setNames(List<String> names) { this.names = names; }
    }

    private static Response error(Response.Status status, String message) {
        return Response.status(status).entity(ApiResponse.error(message)).build();
    }

    private static Response noDb() {
        return DatabaseManager.isMariaDbAvailable() ? null
                : error(Response.Status.SERVICE_UNAVAILABLE, "Chưa kết nối được MariaDB nên chưa dùng được lớp học.");
    }

    private static Response serverError(String what, Exception e) {
        System.err.println("[MariaDB] class " + what + " error: " + e.getMessage());
        return error(Response.Status.INTERNAL_SERVER_ERROR, "Có lỗi khi " + what + ".");
    }

    private static UserDto user(String authHeader) {
        return InMemoryStore.findUserById(JwtUtil.requireUserId(authHeader));
    }

    /** Tên lớp đã làm sạch, hoặc null nếu không hợp lệ. */
    private static String cleanName(NameRequest body) {
        String n = body == null || body.getName() == null ? "" : body.getName().trim().replaceAll("\\s+", " ");
        return n.isEmpty() || n.length() > 80 ? null : n;
    }

    /** null nếu được quản lý lớp; ngược lại là Response lỗi. */
    private static Response guard(String authHeader, int classId) throws Exception {
        Response denied = ExamResource.requireTeacher(authHeader);
        if (denied != null) return denied;
        Response db = noDb();
        if (db != null) return db;
        if (ClassStore.ownerOf(classId) == null) return error(Response.Status.NOT_FOUND, "Không tìm thấy lớp.");
        if (!ClassStore.canManage(user(authHeader), classId)) {
            return error(Response.Status.FORBIDDEN, "Lớp này của giáo viên khác.");
        }
        return null;
    }

    // ------------------------------------------------------------ Giáo viên

    @GET
    public Response list(@HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        Response denied = ExamResource.requireTeacher(authHeader);
        if (denied != null) return denied;
        Response db = noDb();
        if (db != null) return db;
        try {
            return Response.ok(ApiResponse.ok(ClassStore.list(user(authHeader)))).build();
        } catch (Exception e) {
            return serverError("đọc danh sách lớp", e);
        }
    }

    @POST
    public Response create(NameRequest body, @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        Response denied = ExamResource.requireTeacher(authHeader);
        if (denied != null) return denied;
        Response db = noDb();
        if (db != null) return db;
        String name = cleanName(body);
        if (name == null) return error(Response.Status.BAD_REQUEST, "Tên lớp từ 1 đến 80 ký tự.");
        try {
            AuditLog.record(ExamResource.currentUser(authHeader), "class.create", "class", null, name);
            return Response.status(Response.Status.CREATED)
                    .entity(ApiResponse.ok(ClassStore.create(user(authHeader).getId(), name))).build();
        } catch (Exception e) {
            return serverError("tạo lớp", e);
        }
    }

    @GET
    @Path("/{id:\\d+}")
    public Response detail(@PathParam("id") int id, @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        try {
            Response g = guard(authHeader, id);
            if (g != null) return g;
            return Response.ok(ApiResponse.ok(ClassStore.detail(id))).build();
        } catch (Exception e) {
            return serverError("đọc lớp", e);
        }
    }

    @PUT
    @Path("/{id:\\d+}")
    public Response rename(@PathParam("id") int id, NameRequest body,
                           @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        try {
            Response g = guard(authHeader, id);
            if (g != null) return g;
            String name = cleanName(body);
            if (name == null) return error(Response.Status.BAD_REQUEST, "Tên lớp từ 1 đến 80 ký tự.");
            ClassStore.rename(id, name);
            return Response.ok(ApiResponse.ok(ClassStore.detail(id))).build();
        } catch (Exception e) {
            return serverError("đổi tên lớp", e);
        }
    }

    @DELETE
    @Path("/{id:\\d+}")
    public Response delete(@PathParam("id") int id, @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        try {
            Response g = guard(authHeader, id);
            if (g != null) return g;
            ClassStore.delete(id);
            AuditLog.record(ExamResource.currentUser(authHeader), "class.delete", "class", id, null);
            return Response.ok(ApiResponse.ok(Map.of("deleted", id))).build();
        } catch (Exception e) {
            return serverError("xoá lớp", e);
        }
    }

    @POST
    @Path("/{id:\\d+}/code")
    public Response regenerateCode(@PathParam("id") int id, @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        try {
            Response g = guard(authHeader, id);
            if (g != null) return g;
            return Response.ok(ApiResponse.ok(Map.of("code", ClassStore.regenerateCode(id)))).build();
        } catch (Exception e) {
            return serverError("đổi mã lớp", e);
        }
    }

    @DELETE
    @Path("/{id:\\d+}/members/{userId:\\d+}")
    public Response removeMember(@PathParam("id") int id, @PathParam("userId") int userId,
                                 @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        try {
            Response g = guard(authHeader, id);
            if (g != null) return g;
            if (!ClassStore.removeMember(id, userId)) {
                return error(Response.Status.NOT_FOUND, "Học sinh không có trong lớp.");
            }
            AuditLog.record(ExamResource.currentUser(authHeader), "class.remove-member", "class", id, "Bỏ học sinh " + userId);
            return Response.ok(ApiResponse.ok(ClassStore.detail(id))).build();
        } catch (Exception e) {
            return serverError("bỏ học sinh khỏi lớp", e);
        }
    }

    @POST
    @Path("/{id:\\d+}/students")
    public Response bulkCreate(@PathParam("id") int id, StudentsRequest body,
                               @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        try {
            Response g = guard(authHeader, id);
            if (g != null) return g;
            List<String> names = new ArrayList<>();
            if (body != null && body.getNames() != null) {
                for (String n : body.getNames()) {
                    if (n != null && !n.isBlank()) names.add(n.trim());
                }
            }
            if (names.isEmpty()) return error(Response.Status.BAD_REQUEST, "Chưa có tên học sinh nào.");
            if (names.size() > ClassStore.MAX_BULK) {
                return error(Response.Status.BAD_REQUEST, "Mỗi lần tạo tối đa " + ClassStore.MAX_BULK + " tài khoản.");
            }
            for (String n : names) {
                if (n.length() < 2 || n.length() > 120) {
                    return error(Response.Status.BAD_REQUEST, "Tên \"" + n + "\" phải từ 2 đến 120 ký tự.");
                }
            }
            String className = (String) ClassStore.detail(id).get("name");
            List<Map<String, Object>> created = ClassStore.bulkCreateStudents(id, className, names);
            AuditLog.record(ExamResource.currentUser(authHeader), "class.bulk-students", "class", id, "Tạo " + created.size() + " tài khoản học sinh");
            return Response.status(Response.Status.CREATED).entity(ApiResponse.ok(created)).build();
        } catch (Exception e) {
            return serverError("tạo tài khoản học sinh", e);
        }
    }

    // ------------------------------------------------------------ Học sinh

    @GET
    @Path("/mine")
    public Response mine(@HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        int userId = JwtUtil.requireUserId(authHeader);
        if (!DatabaseManager.isMariaDbAvailable()) return Response.ok(ApiResponse.ok(List.of())).build();
        try {
            return Response.ok(ApiResponse.ok(ClassStore.mine(userId))).build();
        } catch (Exception e) {
            return serverError("đọc lớp của em", e);
        }
    }

    @POST
    @Path("/join")
    public Response join(JoinRequest body, @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        int userId = JwtUtil.requireUserId(authHeader);
        Response db = noDb();
        if (db != null) return db;
        String code = body == null || body.getCode() == null ? "" : body.getCode().replaceAll("\\s", "");
        if (code.length() < 4 || code.length() > 12) return error(Response.Status.BAD_REQUEST, "Mã lớp gồm 6 ký tự.");
        try {
            Map<String, Object> joined = ClassStore.join(userId, code);
            if (joined == null) return error(Response.Status.NOT_FOUND, "Mã lớp không đúng. Hãy hỏi lại thầy cô nhé.");
            return Response.ok(ApiResponse.ok(joined)).build();
        } catch (Exception e) {
            return serverError("vào lớp", e);
        }
    }

    @DELETE
    @Path("/mine/{id:\\d+}")
    public Response leave(@PathParam("id") int id, @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        int userId = JwtUtil.requireUserId(authHeader);
        Response db = noDb();
        if (db != null) return db;
        try {
            if (!ClassStore.removeMember(id, userId)) return error(Response.Status.NOT_FOUND, "Em không ở lớp này.");
            return Response.ok(ApiResponse.ok(ClassStore.mine(userId))).build();
        } catch (Exception e) {
            return serverError("rời lớp", e);
        }
    }
}
