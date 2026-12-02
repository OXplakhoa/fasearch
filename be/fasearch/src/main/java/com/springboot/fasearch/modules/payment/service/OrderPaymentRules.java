package com.springboot.fasearch.modules.payment.service;

import com.springboot.fasearch.common.enums.OrderStatus;
import com.springboot.fasearch.common.enums.PaymentStatus;
import com.springboot.fasearch.common.enums.PaymentMethodType;
import com.springboot.fasearch.modules.order.entity.CheckoutPaymentMode;
import com.springboot.fasearch.modules.order.entity.Order;
import com.springboot.fasearch.modules.payment.entity.Invoice;
import com.springboot.fasearch.modules.payment.entity.PaymentProvider;

public final class OrderPaymentRules {

    private OrderPaymentRules() {}

    public static boolean hasValidSettlement(Order order, Invoice invoice) {
        if (invoice == null || invoice.getStatus() != PaymentStatus.PAID
                || order.getTotalAmount() == null || order.getTotalAmount().signum() < 0
                || invoice.getTotalActualPaid() == null
                || invoice.getTotalActualPaid().compareTo(order.getTotalAmount()) != 0) {
            return false;
        }
        if (order.getTotalAmount().signum() == 0) {
            return invoice.getPaymentMethodCode() == PaymentMethodType.CASH
                    && invoice.getCashReceived() != null && invoice.getCashReceived().signum() == 0;
        }
        CheckoutPaymentMode mode = order.getCheckoutPaymentMode();
        if (mode == null) return true;
        PaymentMethodType expectedMethod = switch (mode) {
            case COD -> PaymentMethodType.CASH;
            case STRIPE -> PaymentMethodType.STRIPE;
            case VNPAY -> PaymentMethodType.VNPAY_QR;
        };
        return invoice.getPaymentMethodCode() == expectedMethod;
    }

    public static boolean acceptsCod(Order order, boolean hasProviderAttempt) {
        return !order.isPos() && !hasProviderAttempt
                && (order.getCheckoutPaymentMode() == null || order.getCheckoutPaymentMode() == CheckoutPaymentMode.COD);
    }

    public static boolean acceptsProvider(Order order, PaymentProvider provider) {
        return !order.isPos() && (order.getCheckoutPaymentMode() == null
                || order.getCheckoutPaymentMode().name().equals(provider.name()));
    }

    public static boolean providerPayableStage(OrderStatus status) {
        return switch (status) {
            case PENDING, CONFIRMED, PACKING, SHIPPING -> true;
            default -> false;
        };
    }

    public static boolean canReconcile(Order order, Invoice invoice, boolean hasProviderAttempt) {
        return order.getStatus() == OrderStatus.COMPLETED && invoice == null
                && order.getCheckoutPaymentMode() == null && acceptsCod(order, hasProviderAttempt)
                && order.getTotalAmount() != null && order.getTotalAmount().signum() >= 0;
    }
}
