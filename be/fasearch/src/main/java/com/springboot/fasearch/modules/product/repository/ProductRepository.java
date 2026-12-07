package com.springboot.fasearch.modules.product.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import jakarta.persistence.LockModeType;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

import com.springboot.fasearch.modules.product.entity.Product;

public interface ProductRepository extends JpaRepository<Product, Long>, JpaSpecificationExecutor<Product> {

    long countByCategory_IdAndIsDeletedFalse(Long categoryId);

    /**
     * Sản phẩm liên quan trong MỘT truy vấn: cùng danh mục trước, rồi cùng thương hiệu; chỉ hàng đang bán
     * (PUBLISHED + ACTIVE, có ít nhất một SKU còn tồn khả dụng). Category/brand được fetch cùng để mapper không N+1.
     */
    @Query("select p from Product p left join fetch p.category c left join fetch p.brand b "
            + "where p.id <> :id and p.status = com.springboot.fasearch.common.enums.ProductStatus.ACTIVE "
            + "and p.publicationStatus = com.springboot.fasearch.modules.publish.entity.PublicationStatus.PUBLISHED "
            + "and (c.id = :categoryId or b.id = :brandId) "
            + "and exists (select 1 from Inventory i where i.variant.product = p and i.variant.isDeleted = false "
            + "and i.isDeleted = false and i.availableStock > 0) "
            + "order by case when c.id = :categoryId then 0 else 1 end, case when b.id = :brandId then 0 else 1 end, p.id desc")
    java.util.List<Product> findRelated(@Param("id") Long id, @Param("categoryId") Long categoryId,
            @Param("brandId") Long brandId, org.springframework.data.domain.Pageable pageable);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select p from Product p where p.id = :id")
    Optional<Product> findByIdForUpdate(@Param("id") Long id);

    @Query("""
            select p from Product p left join fetch p.brand
            where p.id in :ids
              and p.isDeleted = false
              and p.publicationStatus = com.springboot.fasearch.modules.publish.entity.PublicationStatus.PUBLISHED
              and p.status in (com.springboot.fasearch.common.enums.ProductStatus.ACTIVE,
                               com.springboot.fasearch.common.enums.ProductStatus.OUT_OF_STOCK)
            """)
    List<Product> findLiveByIdIn(@Param("ids") Collection<Long> ids);

    /** Product ids that have at least one non-deleted variant with positive available stock. */
    @Query("""
            select distinct v.product.id from Inventory i join i.variant v
            where v.product.id in :ids
              and v.isDeleted = false
              and i.isDeleted = false
              and i.availableStock > 0
            """)
    List<Long> findInStockProductIdsByIdIn(@Param("ids") Collection<Long> ids);

    /**
     * Một truy vấn gộp cho tìm kiếm AI: chỉ trả sản phẩm đang bán thật
     * (chưa xóa mềm, PUBLISHED, ACTIVE, có ít nhất một biến thể còn tồn kho khả dụng).
     */
    @Query("""
            select p from Product p left join fetch p.brand
            where p.id in :ids
              and p.isDeleted = false
              and p.publicationStatus = com.springboot.fasearch.modules.publish.entity.PublicationStatus.PUBLISHED
              and p.status = com.springboot.fasearch.common.enums.ProductStatus.ACTIVE
              and exists (select 1 from Inventory i join i.variant v
                          where v.product = p and v.isDeleted = false
                            and i.isDeleted = false and i.availableStock > 0)
            """)
    List<Product> findLiveInStockByIdIn(@Param("ids") Collection<Long> ids);

    /**
     * Toàn bộ khóa nhận diện sản phẩm cho lần nhập CSV, kể cả hàng đã xóa mềm.
     * Cột: ma_sp, ten_sp, ma_danh_muc, ma_thuong_hieu, model_code, da_xoa.
     */
    @Query(value = "select ma_sp, ten_sp, ma_danh_muc, ma_thuong_hieu, model_code, da_xoa from san_pham",
            nativeQuery = true)
    List<Object[]> findImportIdentityRows();

    /** Màu của các biến thể còn hàng, theo thứ tự biến thể: [productId, color]. */
    @Query("""
            select v.product.id, v.color from Inventory i join i.variant v
            where v.product.id in :ids and v.isDeleted = false
              and i.isDeleted = false and i.availableStock > 0
            order by v.id
            """)
    List<Object[]> findInStockColorsByProductIdIn(@Param("ids") Collection<Long> ids);

    /**
     * Batch keyset các sản phẩm đang xuất bản hợp lệ để lập chỉ mục AI:
     * chưa xóa mềm, publication_status = 'PUBLISHED', và không ở trạng thái mất hết biến thể.
     * Cột: [ma_sp, publication_version].
     */
    @Query(value = """
            select p.ma_sp, p.publication_version
            from san_pham p
            where p.da_xoa = false
              and p.publication_status = 'PUBLISHED'
              and p.ma_sp > :afterId
              and (
                  not exists (select 1 from bien_the_sp v2 where v2.ma_sp = p.ma_sp)
                  or exists (select 1 from bien_the_sp v where v.ma_sp = p.ma_sp and v.da_xoa = false)
              )
            order by p.ma_sp asc
            limit :limit
            """, nativeQuery = true)
    List<Object[]> findPublishedSyncBatch(@Param("afterId") Long afterId, @Param("limit") int limit);

    @Query(value = "select p.publication_version from san_pham p where p.ma_sp = :productId", nativeQuery = true)
    Optional<Long> findPublicationVersionIncludingDeleted(@Param("productId") Long productId);
}
