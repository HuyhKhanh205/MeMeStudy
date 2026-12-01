package com.memestudy.backend.security;

import com.memestudy.backend.model.ApiResponse;
import com.memestudy.backend.model.UserDto;
import com.memestudy.backend.store.InMemoryStore;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Kiểm tra trạng thái tài khoản ở MỖI request có token: tài khoản bị xoá / bị khoá thì token cũ (còn hạn)
 * cũng không dùng được nữa. Đọc từ database, có cache ngắn 30 giây; admin đổi trạng thái / vai trò thì
 * gọi {@link #invalidate(int)} để có hiệu lực ngay.
 */
public final class AccountGuard {

    public static final String ACTIVE = "ACTIVE";
    public static final String PENDING = "PENDING";
    public static final String LOCKED = "LOCKED";

    private static final long TTL_MS = 30_000;

    private record Entry(UserDto user, long at) {
    }

    private static final Map<Integer, Entry> CACHE = new ConcurrentHashMap<>();

    private AccountGuard() {
    }

    /** Người dùng hiện tại (đọc lại sau tối đa 30 giây), null nếu không tồn tại. */
    public static UserDto user(int userId) {
        Entry e = CACHE.get(userId);
        long now = System.currentTimeMillis();
        if (e != null && now - e.at() < TTL_MS) return e.user();
        UserDto u = InMemoryStore.findUserById(userId);
        if (u != null) CACHE.put(userId, new Entry(u, now));
        else CACHE.remove(userId);
        return u;
    }

    public static void invalidate(int userId) {
        CACHE.remove(userId);
    }

    /** 401 nếu tài khoản không còn, 403 nếu bị khoá. Trả về người dùng. */
    public static UserDto check(int userId) {
        UserDto u = user(userId);
        if (u == null) {
            throw new WebApplicationException(error(Response.Status.UNAUTHORIZED,
                    "Tài khoản không còn tồn tại. Hãy đăng nhập lại."));
        }
        if (LOCKED.equalsIgnoreCase(u.getStatus())) {
            throw new WebApplicationException(error(Response.Status.FORBIDDEN,
                    "Tài khoản đã bị khoá. Liên hệ quản trị viên."));
        }
        return u;
    }

    private static Response error(Response.Status status, String message) {
        return Response.status(status).type(MediaType.APPLICATION_JSON).entity(ApiResponse.error(message)).build();
    }
}
