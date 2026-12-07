package com.springboot.fasearch.common.enums;

/**
 * Tầng tài khoản cố định trong hệ thống (bảng vai_tro).
 */
public enum RoleType {
    OWNER,        // Chủ cửa hàng: toàn quyền nghiệp vụ, tạo và gán Vai trò cho nhân viên
    SYSTEM_ADMIN, // Quản trị hệ thống: tài khoản, sao lưu, cấu hình, nhật ký hệ thống, sức khỏe AI
    STAFF,        // Nhân viên cửa hàng: quyền theo hợp các Vai trò được gán
    CUSTOMER      // Khách hàng mua sắm
}
