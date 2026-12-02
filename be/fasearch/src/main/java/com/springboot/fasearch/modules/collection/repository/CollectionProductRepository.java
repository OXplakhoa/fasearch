package com.springboot.fasearch.modules.collection.repository;

import java.util.Collection;
import java.util.List;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.springboot.fasearch.modules.collection.entity.CollectionProduct;
import com.springboot.fasearch.modules.product.entity.Product;

public interface CollectionProductRepository extends JpaRepository<CollectionProduct, CollectionProduct.Key> {

    @Query(value = "select p from Product p join CollectionProduct cp on cp.productId = p.id"
            + " left join fetch p.category left join fetch p.brand where cp.collectionId = :collectionId"
            + " and p.publicationStatus = com.springboot.fasearch.modules.publish.entity.PublicationStatus.PUBLISHED"
            + " order by cp.sortOrder asc, p.id asc",
            countQuery = "select count(p) from Product p, CollectionProduct cp where cp.collectionId = :collectionId"
            + " and cp.productId = p.id and p.publicationStatus = com.springboot.fasearch.modules.publish.entity.PublicationStatus.PUBLISHED")
    Page<Product> findPublishedProducts(@Param("collectionId") Long collectionId, Pageable pageable);

    @Query("select cp.productId from CollectionProduct cp where cp.collectionId = :collectionId order by cp.sortOrder asc, cp.productId asc")
    List<Long> findProductIds(@Param("collectionId") Long collectionId);

    @Modifying
    @Query("delete from CollectionProduct cp where cp.collectionId = :collectionId")
    void deleteByCollectionId(@Param("collectionId") Long collectionId);

    @Query("select count(p) from Product p where p.id in :ids")
    long countExisting(@Param("ids") Collection<Long> ids);
}
