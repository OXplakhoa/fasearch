package com.springboot.fasearch.modules.payment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.test.util.ReflectionTestUtils;

import com.springboot.fasearch.modules.payment.client.VnpayCheckoutService;
import com.springboot.fasearch.modules.payment.client.VnpaySignatureVerifier;
import com.springboot.fasearch.modules.payment.controller.VnpayController;
import com.springboot.fasearch.modules.payment.dto.PaymentEventCommand;
import com.springboot.fasearch.modules.payment.entity.PaymentAttempt;
import com.springboot.fasearch.modules.payment.entity.PaymentProvider;
import com.springboot.fasearch.modules.payment.entity.ProviderEventOutcome;
import com.springboot.fasearch.modules.payment.entity.ProviderEventResult;
import com.springboot.fasearch.modules.payment.repository.PaymentAttemptRepository;
import com.springboot.fasearch.modules.payment.service.interfaces.PaymentAttemptService;

/** VNPay IPN/return params do not include vnp_CurrCode; a real sandbox IPN was rejected as "Invalid amount" (2026-11-25). */
class VnpayIpnAmountTest {
    private final PaymentAttemptService attempts = mock(PaymentAttemptService.class);
    private final PaymentAttemptRepository repository = mock(PaymentAttemptRepository.class);
    private final VnpaySignatureVerifier verifier = mock(VnpaySignatureVerifier.class);
    private VnpayController controller;

    @BeforeEach
    void setUp() {
        controller = new VnpayController(attempts, repository, mock(VnpayCheckoutService.class), verifier);
        ReflectionTestUtils.setField(controller, "tmnCode", "TESTTMN1");
        ReflectionTestUtils.setField(controller, "hashSecret", "secret");
        when(verifier.verify(anyMap(), anyString())).thenReturn(true);
        when(attempts.recordProviderEvent(any())).thenReturn(ProviderEventResult.APPLIED);
        PaymentAttempt attempt = mock(PaymentAttempt.class);
        when(attempt.getAmount()).thenReturn(new BigDecimal("365000.00"));
        when(repository.findByProviderAndProviderReference(PaymentProvider.VNPAY, "REF1")).thenReturn(Optional.of(attempt));
    }

    private Map<String, String> ipn(String amount) {
        Map<String, String> p = new HashMap<>();
        p.put("vnp_Amount", amount);
        p.put("vnp_TmnCode", "TESTTMN1");
        p.put("vnp_TxnRef", "REF1");
        p.put("vnp_TransactionNo", "15748157");
        p.put("vnp_ResponseCode", "00");
        p.put("vnp_TransactionStatus", "00");
        p.put("vnp_SecureHash", "x");
        return p;
    }

    @Test
    void ipnWithoutCurrencyCodeIsAcceptedWhenAmountMatches() {
        assertThat(controller.ipn(ipn("36500000"))).containsEntry("RspCode", "00");
        ArgumentCaptor<PaymentEventCommand> captor = ArgumentCaptor.forClass(PaymentEventCommand.class);
        verify(attempts).recordProviderEvent(captor.capture());
        assertThat(captor.getValue().providerEventId()).isEqualTo("REF1:15748157:00:00");
        assertThat(captor.getValue().outcome()).isEqualTo(ProviderEventOutcome.SUCCESS);
    }

    @Test
    void ipnReplayOrAlreadyConfirmedReturns02() {
        when(attempts.recordProviderEvent(any()))
                .thenReturn(ProviderEventResult.APPLIED)
                .thenReturn(ProviderEventResult.ALREADY_CONFIRMED);
        assertThat(controller.ipn(ipn("36500000"))).containsEntry("RspCode", "00");
        assertThat(controller.ipn(ipn("36500000")))
                .containsEntry("RspCode", "02")
                .containsEntry("Message", "Order already confirmed");
    }

    @Test
    void ipnWithInvalidSignatureReturns97() {
        when(verifier.verify(anyMap(), anyString())).thenReturn(false);
        assertThat(controller.ipn(ipn("36500000"))).containsEntry("RspCode", "97");
        verify(repository, never()).findByProviderAndProviderReference(any(), anyString());
        verify(attempts, never()).recordProviderEvent(any());
    }

    @Test
    void ipnWithInvalidMerchantOrBlankConfiguredTmnReturns99() {
        Map<String, String> wrongTmn = ipn("36500000");
        wrongTmn.put("vnp_TmnCode", "OTHER_TMN");
        assertThat(controller.ipn(wrongTmn)).containsEntry("RspCode", "99");

        ReflectionTestUtils.setField(controller, "tmnCode", "   ");
        Map<String, String> blankTmn = ipn("36500000");
        blankTmn.put("vnp_TmnCode", "   ");
        assertThat(controller.ipn(blankTmn)).containsEntry("RspCode", "99");
        verify(attempts, never()).recordProviderEvent(any());
    }

    @Test
    void ipnWithUnknownTxnRefReturns01() {
        Map<String, String> p = ipn("36500000");
        p.put("vnp_TxnRef", "UNKNOWN_REF");
        assertThat(controller.ipn(p)).containsEntry("RspCode", "01");
        verify(attempts, never()).recordProviderEvent(any());
    }

    @Test
    void ipnWithNonVndCurrencyIsRejected() {
        Map<String, String> p = ipn("36500000");
        p.put("vnp_CurrCode", "USD");
        assertThat(controller.ipn(p)).containsEntry("RspCode", "04");
        verify(attempts, never()).recordProviderEvent(any());
    }

    @Test
    void ipnWithWrongAmountIsRejected() {
        assertThat(controller.ipn(ipn("36400000"))).containsEntry("RspCode", "04");
        verify(attempts, never()).recordProviderEvent(any());
    }

    @Test
    void ipnWithNonNumericAmountReturns04() {
        assertThat(controller.ipn(ipn("abc"))).containsEntry("RspCode", "04");
        verify(attempts, never()).recordProviderEvent(any());
    }

    @Test
    void ipnWithPendingStatusDoesNotEmitFailureAndUsesRobustEventId() {
        Map<String, String> p = ipn("36500000");
        p.put("vnp_TransactionNo", "   ");
        p.put("vnp_ResponseCode", "00");
        p.put("vnp_TransactionStatus", "01");
        assertThat(controller.ipn(p)).containsEntry("RspCode", "00");
        ArgumentCaptor<PaymentEventCommand> captor = ArgumentCaptor.forClass(PaymentEventCommand.class);
        verify(attempts).recordProviderEvent(captor.capture());
        assertThat(captor.getValue().outcome()).isEqualTo(ProviderEventOutcome.PENDING);
        assertThat(captor.getValue().providerEventId()).isEqualTo("REF1:NONE:00:01");
    }

    @Test
    void ipnRequiresBoth00ResponseCodeAnd00TransactionStatusForSuccess() {
        Map<String, String> failed = ipn("36500000");
        failed.put("vnp_TransactionNo", "0");
        failed.put("vnp_ResponseCode", "24");
        failed.put("vnp_TransactionStatus", "02");
        assertThat(controller.ipn(failed)).containsEntry("RspCode", "00");

        Map<String, String> mismatch = ipn("36500000");
        mismatch.put("vnp_TransactionNo", "15748158");
        mismatch.put("vnp_ResponseCode", "07");
        mismatch.put("vnp_TransactionStatus", "00");
        assertThat(controller.ipn(mismatch)).containsEntry("RspCode", "00");

        ArgumentCaptor<PaymentEventCommand> captor = ArgumentCaptor.forClass(PaymentEventCommand.class);
        verify(attempts, org.mockito.Mockito.times(2)).recordProviderEvent(captor.capture());
        assertThat(captor.getAllValues().get(0).outcome()).isEqualTo(ProviderEventOutcome.FAILURE);
        assertThat(captor.getAllValues().get(0).providerEventId()).isEqualTo("REF1:0:24:02");
        assertThat(captor.getAllValues().get(1).outcome()).isEqualTo(ProviderEventOutcome.FAILURE);
        assertThat(captor.getAllValues().get(1).providerEventId()).isEqualTo("REF1:15748158:07:00");
    }
}
