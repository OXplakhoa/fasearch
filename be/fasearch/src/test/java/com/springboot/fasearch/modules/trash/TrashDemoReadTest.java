package com.springboot.fasearch.modules.trash;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.time.LocalDateTime;
import java.util.Collections;
import java.util.List;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import com.springboot.fasearch.modules.product.repository.ProductRepository;
import com.springboot.fasearch.modules.publish.service.impl.AiSyncOutboxService;
import com.springboot.fasearch.modules.trash.repository.TrashRepository;
import com.springboot.fasearch.modules.trash.service.impl.TrashServiceImpl;
import com.springboot.fasearch.security.SecurityUtils;

class TrashDemoReadTest {
    @AfterEach
    void clearSecurityContext() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void demoCanReadCatalogTrashWithoutActorOrReason() {
        var repository = mock(TrashRepository.class);
        var deletedAt = LocalDateTime.of(2026, 11, 28, 12, 0);
        when(repository.findDeletedCategories(0, 20)).thenReturn(Collections.singletonList(
                new Object[] {42L, "Sample category", deletedAt, "Private reason", "private_operator"}));
        var service = new TrashServiceImpl(repository, mock(ProductRepository.class), mock(AiSyncOutboxService.class));
        var request = PageRequest.of(0, 20);

        var operator = service.listDeletedCategories(request).getContent().getFirst();
        assertThat(operator.getDeletedBy()).isEqualTo("private_operator");
        assertThat(operator.getDeleteReason()).isEqualTo("Private reason");

        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated("demo", null, List.of(
                        new SimpleGrantedAuthority("ROLE_STAFF"), new SimpleGrantedAuthority(SecurityUtils.DEMO_AUTHORITY))));
        var demo = service.listDeletedCategories(request).getContent().getFirst();
        assertThat(demo.getName()).isEqualTo("Sample category");
        assertThat(demo.getDeletedAt()).isEqualTo(deletedAt);
        assertThat(demo.getDeletedBy()).isNull();
        assertThat(demo.getDeleteReason()).isNull();
    }
}
