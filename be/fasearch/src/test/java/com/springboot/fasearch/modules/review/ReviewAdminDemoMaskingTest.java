package com.springboot.fasearch.modules.review;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.List;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import com.springboot.fasearch.modules.auth.entity.Account;
import com.springboot.fasearch.modules.auth.repository.AccountRepository;
import com.springboot.fasearch.modules.product.entity.Product;
import com.springboot.fasearch.modules.product.repository.ProductRepository;
import com.springboot.fasearch.modules.review.dto.response.ReviewRes;
import com.springboot.fasearch.modules.review.entity.ProductReview;
import com.springboot.fasearch.modules.review.repository.ProductReviewRepository;
import com.springboot.fasearch.modules.review.service.impl.ReviewServiceImpl;
import com.springboot.fasearch.modules.user.entity.Customer;
import com.springboot.fasearch.modules.user.repository.UserRepository;
import com.springboot.fasearch.security.SecurityUtils;

class ReviewAdminDemoMaskingTest {

    @AfterEach
    void clearAuth() {
        SecurityContextHolder.clearContext();
    }

    private static ReviewServiceImpl serviceWith(List<ProductReview> rows) {
        ProductReviewRepository reviews = mock(ProductReviewRepository.class);
        UserRepository users = mock(UserRepository.class);
        Account author = Account.builder().id(77L).username("buyer").build();
        Customer customer = Customer.builder().id(55L).account(author).firstName("Nguyễn").lastName("Văn An").build();
        when(reviews.adminSearch(isNull(), isNull(), any(Pageable.class)))
                .thenReturn(new PageImpl<>(rows));
        when(users.findByAccount_IdIn(any())).thenReturn(List.of(customer));
        return new ReviewServiceImpl(reviews, mock(ProductRepository.class), mock(AccountRepository.class), users);
    }

    private static List<ProductReview> sampleReviews() {
        Account author = Account.builder().id(77L).username("buyer").build();
        Product product = Product.builder().id(10L).productName("Áo sơ mi Oxford").build();
        ProductReview hidden = ProductReview.builder()
                .id(1L).product(product).account(author).rating(1)
                .title("Spam có SĐT").body("Liên hệ 0901234567").replyBody("Đã xử lý").repliedAt(java.time.LocalDateTime.now()).hidden(true).hiddenReason("Chứa số điện thoại")
                .verifiedPurchase(true).build();
        ProductReview visible = ProductReview.builder()
                .id(2L).product(product).account(author).rating(5)
                .title("Rất ổn").body("Form đẹp").hidden(false).hiddenReason(null)
                .verifiedPurchase(true).build();
        return List.of(hidden, visible);
    }

    @Test
    void adminListMasksHiddenBodyTitleAndHiddenReasonForDemoSession() {
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated("demo_manager", null,
                        List.of(new SimpleGrantedAuthority("ROLE_STAFF"),
                                new SimpleGrantedAuthority(SecurityUtils.DEMO_AUTHORITY))));

        List<ReviewRes> result = serviceWith(sampleReviews()).adminList(null, null, 0, 20).getContent();
        assertEquals(2, result.size());

        ReviewRes hidden = result.get(0);
        assertTrue(hidden.getHidden());
        assertNull(hidden.getTitle());
        assertNull(hidden.getBody());
        assertNull(hidden.getHiddenReason());
        assertNull(hidden.getReplyBody());
        assertEquals("Áo sơ mi Oxford", hidden.getProductName());

        ReviewRes visible = result.get(1);
        assertFalse(visible.getHidden());
        assertEquals("Rất ổn", visible.getTitle());
        assertEquals("Form đẹp", visible.getBody());
        assertNull(visible.getHiddenReason());
    }

    @Test
    void adminListPreservesModerationTextForNormalStaff() {
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated("real_staff", null,
                        List.of(new SimpleGrantedAuthority("ROLE_STAFF"))));

        List<ReviewRes> result = serviceWith(sampleReviews()).adminList(null, null, 0, 20).getContent();
        ReviewRes hidden = result.get(0);
        assertEquals("Spam có SĐT", hidden.getTitle());
        assertEquals("Liên hệ 0901234567", hidden.getBody());
        assertEquals("Chứa số điện thoại", hidden.getHiddenReason());
        assertEquals("Đã xử lý", hidden.getReplyBody());
    }
}
