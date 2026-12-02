package com.springboot.fasearch.modules.order.service.interfaces;

import com.springboot.fasearch.modules.order.dto.response.ShippingFeeRes;

public interface ShippingService {
    enum PinAreaMatch {
        /** Ward centre located and pin is within the allowed distance. */
        MATCHED,
        /** Ward centre located and pin is farther than the allowed distance. */
        MISMATCHED,
        /** Ward centre could not be located (disabled/error/no ward-level match). */
        UNKNOWN
    }

    ShippingFeeRes quote(Double latitude, Double longitude);

    PinAreaMatch matchPinToArea(String provinceName, String ward, double latitude, double longitude);
}
