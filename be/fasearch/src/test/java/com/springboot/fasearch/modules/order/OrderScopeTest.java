package com.springboot.fasearch.modules.order;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import org.junit.jupiter.api.Test;

import com.springboot.fasearch.modules.order.service.impl.OrderServiceImpl;

class OrderScopeTest {

    @Test
    void customerRoleIgnoresTheRequestedCustomer() {
        assertEquals(7L, OrderServiceImpl.scopedCustomerId(true, 7L, 99L));
        assertEquals(7L, OrderServiceImpl.scopedCustomerId(true, 7L, null));
    }

    @Test
    void staffMayFilterByCustomerOrSeeAll() {
        assertEquals(99L, OrderServiceImpl.scopedCustomerId(false, null, 99L));
        assertNull(OrderServiceImpl.scopedCustomerId(false, null, null));
    }
}
