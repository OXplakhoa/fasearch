package com.springboot.fasearch.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;

import com.springboot.fasearch.common.softdelete.SoftDeleteRecorder;
import com.springboot.fasearch.config.JwtConfig;
import com.springboot.fasearch.modules.auth.mapper.AccountMapper;
import com.springboot.fasearch.modules.auth.repository.AccountRepository;
import com.springboot.fasearch.modules.auth.repository.RoleRepository;
import com.springboot.fasearch.modules.auth.service.impl.AuthServiceImpl;
import com.springboot.fasearch.modules.auth.service.impl.InMemoryRateLimiter;
import com.springboot.fasearch.modules.auth.service.impl.LoginAttemptGuard;
import com.springboot.fasearch.modules.auth.service.interfaces.EmailTokenService;
import com.springboot.fasearch.modules.inventory.mapper.InventoryMapper;
import com.springboot.fasearch.modules.inventory.repository.ExportReceiptRepository;
import com.springboot.fasearch.modules.inventory.repository.ImportReceiptRepository;
import com.springboot.fasearch.modules.inventory.repository.InventoryRepository;
import com.springboot.fasearch.modules.inventory.repository.ReceiptPostingRepository;
import com.springboot.fasearch.modules.inventory.repository.StocktakeRepository;
import com.springboot.fasearch.modules.inventory.service.impl.InventoryServiceImpl;
import com.springboot.fasearch.modules.inventory.service.impl.StockMutationService;
import com.springboot.fasearch.modules.khuyenmai.service.interfaces.CheckoutBenefitService;
import com.springboot.fasearch.modules.loyalty.service.interfaces.LoyaltyService;
import com.springboot.fasearch.modules.order.repository.CartItemRepository;
import com.springboot.fasearch.modules.order.repository.CartRepository;
import com.springboot.fasearch.modules.order.repository.CheckoutIdempotencyRepository;
import com.springboot.fasearch.modules.order.repository.OrderRepository;
import com.springboot.fasearch.modules.order.service.impl.OrderItemHistoryBuilder;
import com.springboot.fasearch.modules.order.service.impl.OrderServiceImpl;
import com.springboot.fasearch.modules.order.service.impl.OrderStatusHistory;
import com.springboot.fasearch.modules.order.service.interfaces.ShippingService;
import com.springboot.fasearch.modules.payment.repository.InvoiceRepository;
import com.springboot.fasearch.modules.payment.repository.PaymentAttemptRepository;
import com.springboot.fasearch.modules.payment.service.impl.CancelledOrderStripeExpiry;
import com.springboot.fasearch.modules.product.repository.ProductVariantRepository;
import com.springboot.fasearch.modules.returns.ReturnService;
import com.springboot.fasearch.modules.sale.service.SalePricingService;
import com.springboot.fasearch.modules.trash.service.impl.DeleteGuards;
import com.springboot.fasearch.modules.user.mapper.EmployeeMapper;
import com.springboot.fasearch.modules.user.mapper.UserMapper;
import com.springboot.fasearch.modules.user.repository.EmployeeRepository;
import com.springboot.fasearch.modules.user.repository.MembershipTierRepository;
import com.springboot.fasearch.modules.user.repository.UserRepository;
import com.springboot.fasearch.modules.user.service.impl.EmployeeServiceImpl;
import com.springboot.fasearch.modules.user.service.impl.UserServiceImpl;
import com.springboot.fasearch.shared.history.HistoryNameLookup;

class DemoSortScopeTest {

    @AfterEach
    void clear() {
        SecurityContextHolder.clearContext();
    }

    private static void loginStaff(boolean demo) {
        List<SimpleGrantedAuthority> authorities = demo
                ? List.of(new SimpleGrantedAuthority("ROLE_STAFF"),
                        new SimpleGrantedAuthority(SecurityUtils.DEMO_AUTHORITY))
                : List.of(new SimpleGrantedAuthority("ROLE_STAFF"));
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated(
                        demo ? "demo_manager" : "real_staff", null, authorities));
    }

    private static void loginAdmin(boolean demo) {
        List<SimpleGrantedAuthority> authorities = demo
                ? List.of(new SimpleGrantedAuthority("ROLE_OWNER"),
                        new SimpleGrantedAuthority(SecurityUtils.DEMO_AUTHORITY))
                : List.of(new SimpleGrantedAuthority("ROLE_OWNER"));
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated(
                        demo ? "demo_admin" : "real_admin", null, authorities));
    }

    @Test
    @SuppressWarnings("unchecked")
    void customerListSanitizesSortForDemoAndNormalStaff() {
        UserRepository repo = mock(UserRepository.class);
        when(repo.findAll(any(Specification.class), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of()));
        UserServiceImpl service = new UserServiceImpl(
                repo, mock(AccountRepository.class), mock(MembershipTierRepository.class),
                mock(UserMapper.class), mock(LoyaltyService.class),
                mock(DeleteGuards.class), mock(SoftDeleteRecorder.class));

        loginStaff(true);
        service.getCustomers(
                PageRequest.of(0, 10, Sort.by(
                        Sort.Order.desc("accumulatePoint"),
                        Sort.Order.desc("heldPoints"),
                        Sort.Order.asc("phoneNumber"),
                        Sort.Order.asc("dob"))),
                null, null, null, null);
        service.getCustomers(
                PageRequest.of(0, 10, Sort.by(Sort.Order.asc("id"))),
                null, null, null, null);

        loginStaff(false);
        service.getCustomers(
                PageRequest.of(0, 10, Sort.by(Sort.Order.desc("accumulatePoint"))),
                null, null, null, null);
        service.getCustomers(
                PageRequest.of(0, 10, Sort.by(
                        Sort.Order.desc("heldPoints"),
                        Sort.Order.asc("account.password"))),
                null, null, null, null);

        ArgumentCaptor<Pageable> captor = ArgumentCaptor.forClass(Pageable.class);
        verify(repo, org.mockito.Mockito.times(4)).findAll(any(Specification.class), captor.capture());
        List<Pageable> passed = captor.getAllValues();

        assertEquals(Sort.by(Sort.Direction.DESC, "id"), passed.get(0).getSort());
        assertEquals(Sort.by(Sort.Direction.ASC, "id"), passed.get(1).getSort());
        assertEquals(Sort.by(Sort.Direction.DESC, "accumulatePoint"), passed.get(2).getSort());
        assertEquals(Sort.by(Sort.Direction.DESC, "id"), passed.get(3).getSort());
    }

    @Test
    @SuppressWarnings("unchecked")
    void employeeListSanitizesSortForDemoAndNormalStaff() {
        EmployeeRepository repo = mock(EmployeeRepository.class);
        when(repo.findAll(any(Specification.class), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of()));
        EmployeeServiceImpl service = new EmployeeServiceImpl(
                repo, mock(AccountRepository.class), mock(EmployeeMapper.class), mock(SoftDeleteRecorder.class));

        loginStaff(true);
        service.getEmployees(
                PageRequest.of(0, 10, Sort.by(
                        Sort.Order.asc("cccd"),
                        Sort.Order.asc("phoneNumber"),
                        Sort.Order.asc("dob"),
                        Sort.Order.asc("firstName"))),
                null);
        service.getEmployees(
                PageRequest.of(0, 10, Sort.by(Sort.Order.asc("id"))),
                null);

        loginStaff(false);
        service.getEmployees(
                PageRequest.of(0, 10, Sort.by(Sort.Order.asc("firstName"))),
                null);
        service.getEmployees(
                PageRequest.of(0, 10, Sort.by(Sort.Order.asc("cccd"))),
                null);

        ArgumentCaptor<Pageable> captor = ArgumentCaptor.forClass(Pageable.class);
        verify(repo, org.mockito.Mockito.times(4)).findAll(any(Specification.class), captor.capture());
        List<Pageable> passed = captor.getAllValues();

        assertEquals(Sort.by(Sort.Direction.DESC, "id"), passed.get(0).getSort());
        assertEquals(Sort.by(Sort.Direction.ASC, "id"), passed.get(1).getSort());
        assertEquals(Sort.by(Sort.Direction.ASC, "firstName"), passed.get(2).getSort());
        assertEquals(Sort.by(Sort.Direction.DESC, "id"), passed.get(3).getSort());
    }

    @Test
    @SuppressWarnings("unchecked")
    void orderListSanitizesSortAndBlocksNestedCustomerFields() {
        OrderRepository repo = mock(OrderRepository.class);
        when(repo.findAll(any(Specification.class), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of()));
        OrderServiceImpl service = new OrderServiceImpl(
                repo, mock(InvoiceRepository.class), mock(CartRepository.class),
                mock(CartItemRepository.class), mock(UserRepository.class), mock(EmployeeRepository.class),
                mock(InventoryRepository.class), mock(ProductVariantRepository.class),
                mock(CheckoutBenefitService.class), mock(ShippingService.class), mock(LoyaltyService.class),
                mock(CheckoutIdempotencyRepository.class), mock(CancelledOrderStripeExpiry.class),
                mock(OrderItemHistoryBuilder.class), mock(ApplicationEventPublisher.class),
                mock(SalePricingService.class), mock(PaymentAttemptRepository.class),
                mock(ReturnService.class), mock(OrderStatusHistory.class), new InMemoryRateLimiter());

        loginStaff(true);
        service.getOrders(
                PageRequest.of(0, 10, Sort.by(
                        Sort.Order.desc("customer.accumulatePoint"),
                        Sort.Order.asc("customer.phoneNumber"),
                        Sort.Order.asc("deliveryAddress"),
                        Sort.Order.asc("note"))),
                null, null, null, null, null, null, null);
        service.getOrders(
                PageRequest.of(0, 10, Sort.by(Sort.Order.asc("orderDate"))),
                null, null, null, null, null, null, null);

        loginStaff(false);
        service.getOrders(
                PageRequest.of(0, 10, Sort.by(Sort.Order.desc("customer.accumulatePoint"))),
                null, null, null, null, null, null, null);
        service.getOrders(
                PageRequest.of(0, 10, Sort.by(Sort.Order.desc("totalAmount"))),
                null, null, null, null, null, null, null);

        ArgumentCaptor<Pageable> captor = ArgumentCaptor.forClass(Pageable.class);
        verify(repo, org.mockito.Mockito.times(4)).findAll(any(Specification.class), captor.capture());
        List<Pageable> passed = captor.getAllValues();

        assertEquals(Sort.by(Sort.Direction.DESC, "orderDate"), passed.get(0).getSort());
        assertEquals(Sort.by(Sort.Direction.ASC, "orderDate"), passed.get(1).getSort());
        assertEquals(Sort.by(Sort.Direction.DESC, "orderDate"), passed.get(2).getSort());
        assertEquals(Sort.by(Sort.Direction.DESC, "orderDate"), passed.get(3).getSort());
    }

    @Test
    @SuppressWarnings("unchecked")
    void accountListSanitizesSortForDemoAndNormalAdmin() {
        AccountRepository repo = mock(AccountRepository.class);
        when(repo.findAll(any(Specification.class), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of()));
        AuthServiceImpl service = new AuthServiceImpl(
                repo, mock(RoleRepository.class), mock(UserRepository.class), mock(EmployeeRepository.class),
                mock(PasswordEncoder.class), mock(JwtProvider.class), mock(JwtConfig.class),
                mock(AccountMapper.class), mock(EmailTokenService.class), mock(DeleteGuards.class),
                mock(SoftDeleteRecorder.class), mock(RolePermissionResolver.class), mock(LoginAttemptGuard.class),
                mock(com.springboot.fasearch.modules.auth.repository.StaffRoleRepository.class));

        loginAdmin(true);
        service.getAccounts(PageRequest.of(0, 10, Sort.by(Sort.Order.asc("email"))), null, null, null, false, false);

        loginAdmin(false);
        service.getAccounts(PageRequest.of(0, 10, Sort.by(Sort.Order.asc("password"))), null, null, null, false, false);
        service.getAccounts(PageRequest.of(0, 10, Sort.by(Sort.Order.asc("username"))), null, null, null, false, false);

        ArgumentCaptor<Pageable> captor = ArgumentCaptor.forClass(Pageable.class);
        verify(repo, org.mockito.Mockito.times(3)).findAll(any(Specification.class), captor.capture());
        List<Pageable> passed = captor.getAllValues();

        assertEquals(Sort.by(Sort.Direction.DESC, "id"), passed.get(0).getSort());
        assertEquals(Sort.by(Sort.Direction.DESC, "id"), passed.get(1).getSort());
        assertEquals(Sort.by(Sort.Direction.ASC, "username"), passed.get(2).getSort());
    }

    @Test
    @SuppressWarnings("unchecked")
    void inventoryListsSanitizeSortAndBlockHiddenNotes() {
        InventoryRepository stockRepo = mock(InventoryRepository.class);
        ExportReceiptRepository exportRepo = mock(ExportReceiptRepository.class);
        StocktakeRepository stocktakeRepo = mock(StocktakeRepository.class);
        when(stockRepo.findAll(any(Specification.class), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of()));
        when(exportRepo.findAll(any(Specification.class), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of()));
        when(stocktakeRepo.findAll(any(Specification.class), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of()));

        InventoryServiceImpl service = new InventoryServiceImpl(
                stockRepo, mock(StockMutationService.class), mock(ReceiptPostingRepository.class),
                mock(ImportReceiptRepository.class), exportRepo, stocktakeRepo,
                mock(ProductVariantRepository.class), mock(InventoryMapper.class), mock(HistoryNameLookup.class));

        loginStaff(true);
        service.getExportReceipts(PageRequest.of(0, 10, Sort.by(Sort.Order.asc("note"))), null, null);
        service.getStocktakes(PageRequest.of(0, 10, Sort.by(Sort.Order.asc("note"))), null, null);
        service.getStockList(
                PageRequest.of(0, 10, Sort.by(
                        Sort.Order.asc("availableStock"),
                        Sort.Order.desc("variant.product.price"),
                        Sort.Order.desc("id"))),
                null, null, null, null);

        ArgumentCaptor<Pageable> exportCaptor = ArgumentCaptor.forClass(Pageable.class);
        verify(exportRepo).findAll(any(Specification.class), exportCaptor.capture());
        assertEquals(Sort.by(Sort.Direction.DESC, "id"), exportCaptor.getValue().getSort());

        ArgumentCaptor<Pageable> stocktakeCaptor = ArgumentCaptor.forClass(Pageable.class);
        verify(stocktakeRepo).findAll(any(Specification.class), stocktakeCaptor.capture());
        assertEquals(Sort.by(Sort.Direction.DESC, "id"), stocktakeCaptor.getValue().getSort());

        ArgumentCaptor<Pageable> stockCaptor = ArgumentCaptor.forClass(Pageable.class);
        verify(stockRepo).findAll(any(Specification.class), stockCaptor.capture());
        assertEquals(
                Sort.by(Sort.Order.asc("availableStock"), Sort.Order.desc("id")),
                stockCaptor.getValue().getSort());
    }
}
