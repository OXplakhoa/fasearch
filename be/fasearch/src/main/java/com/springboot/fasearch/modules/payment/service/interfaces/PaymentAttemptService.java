package com.springboot.fasearch.modules.payment.service.interfaces;

import com.springboot.fasearch.modules.payment.dto.PaymentEventCommand;
import com.springboot.fasearch.modules.payment.dto.request.PaymentAttemptCreateReq;
import com.springboot.fasearch.modules.payment.dto.response.PaymentAttemptRes;
import com.springboot.fasearch.modules.payment.entity.ProviderEventResult;

public interface PaymentAttemptService {
    PaymentAttemptRes create(PaymentAttemptCreateReq request);
    PaymentAttemptRes get(Long id);
    ProviderEventResult recordProviderEvent(PaymentEventCommand command);
    PaymentAttemptRes attachProviderSession(Long id, String reference, String checkoutUrl);
}
