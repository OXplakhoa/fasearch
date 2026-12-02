package com.springboot.fasearch.modules.auth.entity;

import java.time.LocalDateTime;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * Ma OTP 6 chu so dat lai mat khau. Chi luu salt + HMAC-SHA256 hash, toi da 5 lan nhap sai.
 */
@Entity
@Table(name = "password_reset_otp")
@Getter
@Setter
@AllArgsConstructor
@NoArgsConstructor
@Builder
public class PasswordResetOtp {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "ma_otp")
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "ma_tk", nullable = false)
    private Account account;

    @Column(name = "email", length = 100, nullable = false)
    private String email;

    @Column(name = "code_salt", length = 64, nullable = false)
    private String codeSalt;

    @Column(name = "code_hash", length = 64, nullable = false)
    private String codeHash;

    @Builder.Default
    @Column(name = "failed_attempts", nullable = false)
    private int failedAttempts = 0;

    @Column(name = "het_han", nullable = false)
    private LocalDateTime expiresAt;

    @Column(name = "da_dung")
    private LocalDateTime usedAt;

    @Column(name = "ngay_tao", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "ip_yeu_cau", length = 64)
    private String requestIp;

    @PrePersist
    void ensureCreatedAt() {
        if (createdAt == null) {
            createdAt = LocalDateTime.now();
        }
    }
}
