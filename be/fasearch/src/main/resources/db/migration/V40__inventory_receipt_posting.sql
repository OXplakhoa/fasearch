CREATE TABLE inventory_document_number (
    prefix VARCHAR(11) PRIMARY KEY,
    last_number BIGINT NOT NULL CHECK (last_number > 0)
);

INSERT INTO inventory_document_number (prefix, last_number)
SELECT left(code, 11), max(substring(code FROM 13)::bigint)
FROM (
    SELECT ma_phieu AS code FROM phieu_nhap_kho WHERE ma_phieu ~ '^NK-[0-9]{8}-[0-9]{1,18}$'
    UNION ALL
    SELECT ma_phieu FROM phieu_xuat_kho WHERE ma_phieu ~ '^XK-[0-9]{8}-[0-9]{1,18}$'
    UNION ALL
    SELECT ma_phieu FROM phieu_kiem_ke WHERE ma_phieu ~ '^KK-[0-9]{8}-[0-9]{1,18}$'
) AS documents
GROUP BY left(code, 11)
HAVING max(substring(code FROM 13)::bigint) > 0;

CREATE TABLE inventory_receipt_request (
    receipt_kind VARCHAR(2) NOT NULL CHECK (receipt_kind IN ('NK', 'XK')),
    request_key UUID NOT NULL,
    request_hash VARCHAR(64) NOT NULL,
    receipt_id BIGINT,
    PRIMARY KEY (receipt_kind, request_key)
);

-- Enforce the invariant on new writes without rewriting historical stock rows.
ALTER TABLE ton_kho ADD CONSTRAINT ck_ton_kho_quantities CHECK (
    so_luong_vat_ly >= 0
    AND so_luong_tam_giu BETWEEN 0 AND so_luong_vat_ly
    AND so_luong_kha_dung = so_luong_vat_ly::bigint - so_luong_tam_giu
) NOT VALID;
