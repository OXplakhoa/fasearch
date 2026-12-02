package com.springboot.fasearch.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.inventory.entity.Inventory;
import com.springboot.fasearch.modules.inventory.repository.InventoryRepository;
import com.springboot.fasearch.modules.khuyenmai.dto.request.CartQuoteRequest;
import com.springboot.fasearch.modules.khuyenmai.dto.response.CartQuoteResponse;
import com.springboot.fasearch.modules.khuyenmai.service.interfaces.CheckoutBenefitService;
import com.springboot.fasearch.modules.notification.NotificationService;
import com.springboot.fasearch.modules.order.entity.CartItem;
import com.springboot.fasearch.modules.order.repository.CartItemRepository;
import com.springboot.fasearch.modules.order.repository.CartRepository;
import com.springboot.fasearch.modules.order.service.impl.CartServiceImpl;
import com.springboot.fasearch.modules.auth.repository.AccountRepository;
import com.springboot.fasearch.modules.product.entity.ProductVariant;
import com.springboot.fasearch.modules.product.repository.ProductRepository;
import com.springboot.fasearch.modules.product.repository.ProductVariantRepository;
import com.springboot.fasearch.modules.sale.service.SalePricingService;
import com.springboot.fasearch.modules.search.repository.FavoriteRepository;
import com.springboot.fasearch.modules.search.service.impl.FavoriteServiceImpl;
import com.springboot.fasearch.modules.user.entity.Customer;
import com.springboot.fasearch.modules.user.repository.UserRepository;
import com.springboot.fasearch.shared.history.HistoryNameLookup;

class DemoCommerceReadTest {

    @BeforeEach
    void authenticateDemoCustomer() {
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(
                "demo_customer", null, List.of(new SimpleGrantedAuthority("ROLE_CUSTOMER"),
                        new SimpleGrantedAuthority(SecurityUtils.DEMO_AUTHORITY))));
    }

    @AfterEach
    void clearAuthentication() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void demoCartIsEmptyAndCannotBeQuotedFromSharedData() {
        var carts = mock(CartRepository.class);
        var lines = mock(CartItemRepository.class);
        var customers = mock(UserRepository.class);
        when(customers.findByAccount_Username("demo_customer"))
                .thenReturn(Optional.of(Customer.builder().id(12L).build()));
        var service = new CartServiceImpl(carts, lines, customers, mock(ProductVariantRepository.class),
                mock(InventoryRepository.class), mock(CheckoutBenefitService.class),
                mock(SalePricingService.class), mock(HistoryNameLookup.class));

        var cart = service.getMyCart();

        assertThat(cart.getCartId()).isPositive();
        assertThat(cart.getItems()).isEmpty();
        assertThat(cart.getTotalItems()).isZero();
        assertThat(cart.getSubTotal()).isZero();
        assertThatThrownBy(() -> service.quote(new CartQuoteRequest()))
                .isInstanceOfSatisfying(AppException.class,
                        error -> assertThat(error.getErrorCode()).isEqualTo(ErrorCode.CART_EMPTY));
        verifyNoInteractions(carts, lines);
    }

    @Test
    void demoQuotePricesLocalItemsWithoutReadingOrWritingAnAccountCart() {
        var carts = mock(CartRepository.class);
        var lines = mock(CartItemRepository.class);
        var customers = mock(UserRepository.class);
        var variants = mock(ProductVariantRepository.class);
        var stock = mock(InventoryRepository.class);
        var pricing = mock(CheckoutBenefitService.class);
        var service = new CartServiceImpl(carts, lines, customers, variants, stock, pricing,
                mock(SalePricingService.class), mock(HistoryNameLookup.class));
        var variant = ProductVariant.builder().id(31L).build();
        when(variants.findPurchasableByIdIn(java.util.Set.of(31L))).thenReturn(List.of(variant));
        when(stock.findByVariantIdIn(java.util.Set.of(31L)))
                .thenReturn(List.of(Inventory.builder().variant(variant).availableStock(5).build()));
        var quote = CartQuoteResponse.builder().voucherCode("FREESHIP").freeShipping(true).build();
        when(pricing.quote(anyList(), isNull(), eq("FREESHIP"), eq(0))).thenAnswer(invocation -> {
            List<CartItem> preview = invocation.getArgument(0);
            assertThat(preview).singleElement().satisfies(line -> {
                assertThat(line.getVariant()).isSameAs(variant);
                assertThat(line.getQuantity()).isEqualTo(2);
                assertThat(line.getCart()).isNull();
            });
            return quote;
        });

        var request = new CartQuoteRequest();
        request.setVoucherCode("FREESHIP");
        request.setDemoItems(List.of(new CartQuoteRequest.DemoItem(31L, 2)));
        assertThat(service.quote(request)).isSameAs(quote);

        request.setDemoItems(List.of(new CartQuoteRequest.DemoItem(31L, 6)));
        assertCode(service, request, ErrorCode.INSUFFICIENT_STOCK);
        request.setDemoItems(List.of(new CartQuoteRequest.DemoItem(32L, 1)));
        assertCode(service, request, ErrorCode.CART_SKU_UNAVAILABLE);
        request.setDemoItems(List.of(new CartQuoteRequest.DemoItem(31L, 1), new CartQuoteRequest.DemoItem(31L, 2)));
        assertCode(service, request, ErrorCode.INVALID_REQUEST);

        request.setDemoItems(List.of(new CartQuoteRequest.DemoItem(31L, 2)));
        request.setSelectedSkuIds(List.of(31L));
        assertCode(service, request, ErrorCode.INVALID_REQUEST);
        request.setSelectedSkuIds(null);
        request.setRedeemedPoints(BigDecimal.ONE);
        assertCode(service, request, ErrorCode.INVALID_REQUEST);

        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(
                "customer", null, List.of(new SimpleGrantedAuthority("ROLE_CUSTOMER"))));
        request.setRedeemedPoints(BigDecimal.ZERO);
        assertCode(service, request, ErrorCode.INVALID_REQUEST);
        verifyNoInteractions(carts, lines, customers);
    }

    private static void assertCode(CartServiceImpl service, CartQuoteRequest request, ErrorCode expected) {
        assertThatThrownBy(() -> service.quote(request)).isInstanceOfSatisfying(AppException.class,
                error -> assertThat(error.getErrorCode()).isEqualTo(expected));
    }

    @Test
    void demoFavoritesAndFavoriteAlertsAreEmptyWithoutLoadingSharedData() {
        var favorites = mock(FavoriteRepository.class);
        var accounts = mock(AccountRepository.class);
        var db = mock(JdbcTemplate.class);
        var favoriteService = new FavoriteServiceImpl(favorites, accounts, mock(ProductRepository.class));

        assertThat(favoriteService.list("demo_customer", PageRequest.of(0, 10)).getContent()).isEmpty();
        assertThat(new NotificationService(db).alerts()).containsEntry("items", List.of());
        verifyNoInteractions(favorites, accounts, db);
    }
}
