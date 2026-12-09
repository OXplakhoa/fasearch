package com.springboot.fasearch.modules.product.repository;

import java.util.Collection;
import java.util.List;
import java.util.Set;
import java.util.Optional;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.springboot.fasearch.modules.product.entity.ProductVariant;

import jakarta.persistence.LockModeType;

public interface ProductVariantRepository extends JpaRepository<ProductVariant, Long>, JpaSpecificationExecutor<ProductVariant> {

    boolean existsByBarcode(String barcode);

    boolean existsByBarcodeAndIdNot(String barcode, Long id);

    Optional<ProductVariant> findByBarcode(String barcode);

    Optional<ProductVariant> findByBarcodeIgnoreCase(String barcode);

    @Query("""
            select v from ProductVariant v join fetch v.product p
            where locate(lower(:keyword), lower(p.productName)) > 0
               or locate(lower(:keyword), lower(v.color)) > 0
               or locate(lower(:keyword), lower(v.size)) > 0
               or locate(lower(:keyword), lower(v.barcode)) > 0
            order by v.id
            """)
    List<ProductVariant> searchForPos(@Param("keyword") String keyword, Pageable pageable);

    List<ProductVariant> findByProductId(Long productId);

    long countByProductIdAndIsDeletedFalse(Long productId);

    @Query("""
            select v from ProductVariant v join fetch v.product p where v.id in :ids
            and p.publicationStatus = com.springboot.fasearch.modules.publish.entity.PublicationStatus.PUBLISHED
            and p.status not in (com.springboot.fasearch.common.enums.ProductStatus.DRAFT,
                com.springboot.fasearch.common.enums.ProductStatus.DISCONTINUED)
            """)
    List<ProductVariant> findPurchasableByIdIn(@Param("ids") Collection<Long> ids);

    @Query(value = """
            select exists (
                select 1 from bien_the_sp v join san_pham p on p.ma_sp = v.ma_sp
                where v.ma_sku = :skuId and p.da_xoa = false and p.publication_status = 'PUBLISHED'
                and p.trang_thai <> 'DRAFT'
            )
            """, nativeQuery = true)
    boolean existsForPublishedProductIncludingHidden(@Param("skuId") Long skuId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select v from ProductVariant v where v.product.id = :productId order by v.id")
    List<ProductVariant> findByProductIdForUpdate(@Param("productId") Long productId);

    @Query(value = """
            select v.ma_sku from bien_the_sp v where v.ma_sku in (:skuIds)
            and (exists (select 1 from ct_don_hang d where d.ma_sku = v.ma_sku)
                or exists (select 1 from ton_kho i where i.ma_sku = v.ma_sku and i.da_xoa = false
                    and i.so_luong_tam_giu > 0))
            """, nativeQuery = true)
    Set<Long> findSkuIdsProtectedFromPublish(@Param("skuIds") Collection<Long> skuIds);

    @Query(value = "select exists (select 1 from bien_the_sp where upper(trim(ma_vach)) = :barcode)",
            nativeQuery = true)
    boolean existsByNormalizedBarcodeIncludingDeleted(@Param("barcode") String barcode);

    /** One query for a CSV batch: product, category and brand are fetched with the SKU. */
    @Query("select v from ProductVariant v join fetch v.product p left join fetch p.category left join fetch p.brand "
            + "where v.id in :ids")
    List<ProductVariant> findExportRowsByIdIn(@Param("ids") java.util.Collection<Long> ids);

    boolean existsByProductIdAndColorIgnoreCaseAndSizeIgnoreCase(Long productId, String color, String size);

    boolean existsByProductIdAndColorIgnoreCaseAndSizeIgnoreCaseAndIdNot(Long productId, String color, String size, Long id);

    /**
     * Mọi mã vạch hiện có cho lần nhập CSV, kể cả SKU đã xóa mềm: unique index vẫn giữ chỗ nên
     * không thể tạo SKU mới trùng mã. Cột: ma_sku, ma_vach, da_xoa.
     */
    @Query(value = "select ma_sku, ma_vach, da_xoa from bien_the_sp where ma_vach is not null",
            nativeQuery = true)
    List<Object[]> findImportBarcodeRows();

    /**
     * Ảnh chụp tên/màu/cỡ/mã vạch cho chứng từ cũ. SQL gốc nên KHÔNG bị
     * {@code @SQLRestriction} lọc: đơn, phiếu nhập/xuất và phiếu kiểm kê đã lập vẫn hiển thị
     * được tên SKU/sản phẩm kể cả khi SKU hoặc sản phẩm sau đó đã xóa mềm.
     * Cột: ma_sku, ten_sp, mau_sac, kich_co, ma_vach, hinh_anh_sp.
     */
    @Query(value = """
            select v.ma_sku, s.ten_sp, v.mau_sac, v.kich_co, v.ma_vach, s.hinh_anh_sp
            from bien_the_sp v
            left join san_pham s on s.ma_sp = v.ma_sp
            where v.ma_sku in (:skuIds)
            """, nativeQuery = true)
    java.util.List<Object[]> findHistorySnapshots(@Param("skuIds") java.util.Collection<Long> skuIds);

    /** SKU → product id, read natively so soft-deleted SKUs still resolve (order history links). */
    @Query(value = "select v.ma_sku, v.ma_sp from bien_the_sp v where v.ma_sku in (:skuIds)", nativeQuery = true)
    java.util.List<Object[]> findProductIdsBySkuIds(@Param("skuIds") java.util.Collection<Long> skuIds);
}
