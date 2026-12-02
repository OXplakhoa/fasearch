ALTER TABLE don_hang
    ADD COLUMN checkout_payment_mode VARCHAR(10) CHECK (checkout_payment_mode IN ('COD', 'STRIPE', 'VNPAY')),
    ADD COLUMN fulfillment_stop VARCHAR(20) CHECK (fulfillment_stop IN ('FAILED_DELIVERY', 'PAID_CANCELLATION'));

ALTER TABLE order_return
    ADD COLUMN fulfillment_stop VARCHAR(20) CHECK (fulfillment_stop IN ('FAILED_DELIVERY', 'PAID_CANCELLATION'));

CREATE UNIQUE INDEX uq_fulfillment_stop_refund ON order_return(order_id) WHERE fulfillment_stop IS NOT NULL;
