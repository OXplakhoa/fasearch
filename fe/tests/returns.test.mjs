import { test } from 'node:test';
import { fetchOwnLoyaltyHistory } from '../src/lib/benefits-client.ts';
import assert from 'node:assert/strict';
import { applyWithdrawnReturn, formatReturnActionError, isReturnConflictError, recoverAdminReturnActionError, returnApi, returnStatuses, returnReasons } from '../src/lib/return-client.ts';
import { createTranslator } from '../src/i18n/translate.ts';
import { loyaltyHistoryAmount, loyaltyActionLabel } from '../src/lib/benefits.ts';
import { hasPermission, routePermission } from '../src/lib/admin-roles.ts';
import { jsonResponse, withFetch } from './helpers/fetch-mock.mjs';
import { JSDOM } from 'jsdom';
import { act, createElement } from 'react';
import { registerNextAlias } from './helpers/next-alias.mjs';

test('returns transport preserves server refusal and never manufactures success', () =>
  withFetch(
    async () => jsonResponse({ success: false, message: 'Đơn đã hết hạn.' }, 400),
    async () => {
      await assert.rejects(() => returnApi('/api/customer-commerce/returns', {}), /Đơn đã hết hạn/);
      globalThis.fetch = async () => jsonResponse({ success: true, result: { refundAmount: 80000, refundId: 're_a' } });
      assert.deepEqual(await returnApi('/api/admin/returns/1/refund', {}), { refundAmount: 80000, refundId: 're_a' });
    },
  ));
test('return ledger debits and credits have the correct sign and Vietnamese labels',()=>{
 assert.deepEqual(loyaltyHistoryAmount('RETURN_REVERSE',17),{text:'−17 điểm',direction:'down'});
 assert.deepEqual(loyaltyHistoryAmount('RETURN_REDEEM',10),{text:'+10 điểm',direction:'up'});
 assert.deepEqual(loyaltyHistoryAmount('RETURN_REVERSE',0),{text:'0 điểm',direction:'flat'});
 assert.equal(loyaltyActionLabel('RETURN_REVERSE'),'Thu hồi điểm đơn trả');
 assert.equal(loyaltyActionLabel('RETURN_REDEEM'),'Hoàn điểm đã đổi');
});
test('return route and refund action require their separate permissions',()=>{
 assert.equal(routePermission('/quan-tri/doi-tra'),'RETURN_VIEW');
 assert.equal(hasPermission('STAFF',['RETURN_VIEW','RETURN_PROCESS'],'RETURN_REFUND'),false);
 assert.equal(hasPermission('ADMIN',[],'RETURN_REFUND'),true);
 assert.equal(hasPermission('CUSTOMER',['RETURN_REFUND'],'RETURN_REFUND'),false);
 assert.equal(Object.keys(returnStatuses).length,6);assert.equal(Object.keys(returnReasons).length,5);
});

test('loyalty history accepts return credits, debits and zero deductions from a shortfall', () =>
  withFetch(
    async () => {
      const content = ['RETURN_REVERSE', 'RETURN_REDEEM', 'RETURN_REVERSE'].map((type, i) => ({
        entryId: i + 1, type, points: i === 2 ? 0 : 10, orderId: 89, occurredAt: '2026-11-09T18:00:00',
      }));
      return jsonResponse({ success: true, result: { content, pageNumber: 0, pageSize: 20, totalElements: 3, totalPages: 1, last: true } });
    },
    async () => {
      const page = await fetchOwnLoyaltyHistory('');
      assert.equal(page.data.length, 3);
      assert.equal(page.data[2].points, 0);
    },
  ));

test('manual online methods use shop refund wording and require evidence before sending', async () => {
 const {refundMethodLabel, returnActionError, refundStatus}=await import('../src/lib/return-client.ts');
 for(const method of ['CASH','VNPAY','VNPAY_QR','BANK_TRANSFER','MOMO','E_WALLET']) {
  assert.equal(refundMethodLabel(method),'Hoàn thủ công qua cửa hàng');
  assert.match(returnActionError('refund','  ',method),/chứng từ/);
  assert.equal(returnActionError('refund','Chứng từ đã chi',method),'');
 }
 assert.equal(returnActionError('refund','','STRIPE'),'');
 assert.match(returnActionError('cancel',''),/lý do hủy/);
 assert.equal(returnStatuses.CANCELLED,'Đã hủy');
 assert.equal(refundStatus(240000,270000),'Đã hoàn một phần');
 assert.equal(refundStatus(270000,270000),'Đã hoàn tiền');
});
test('return BFF errors preserve actual business reason while generic commerce keeps its contract',async()=>{
 const {formatCommerceUpstreamError}=await import('../src/lib/customer-commerce.ts');
 const payload={code:1003,message:'Vui lòng ghi chú chứng từ hoàn tiền thủ công.'};
 assert.equal(formatCommerceUpstreamError(400,payload,true,true).body.message,payload.message);
 assert.equal(formatCommerceUpstreamError(400,payload,true).body.message,'Chưa thực hiện được. Kiểm tra lại thông tin rồi thử lại.');
 assert.equal(formatCommerceUpstreamError(502,{message:'Stripe từ chối hoàn tiền, thử lại'},true,true).body.message,'Stripe từ chối hoàn tiền, thử lại');
 assert.equal(formatCommerceUpstreamError(500,{message:'java.sql.password=secret'},true,true).body.message,'Dịch vụ đang bận. Thử lại sau.');
});
test('customer order notes render Vietnamese statuses and keep cancellation reasons without actor tokens',async()=>{
 const {parseCustomerOrderNote}=await import('../src/lib/order-recipient.ts');
 const parsed=parseCustomerOrderNote('[Người nhận: Nguyễn An - 0901234567] Giao buổi chiều | [PACKING]: Đang đóng gói | [SHIPPING]: Đã giao cho đơn vị vận chuyển | [HỦY ĐƠN - admin]: Khách đổi ý');
 assert.deepEqual(parsed.recipient,{name:'Nguyễn An',phone:'0901234567'});
 assert.equal(parsed.text,'Giao buổi chiều');
 assert.deepEqual(parsed.transitions,[{status:'PACKING',note:'Đang đóng gói'},{status:'SHIPPING',note:'Đã giao cho đơn vị vận chuyển'}]);
 assert.deepEqual(parsed.cancellations,['Khách đổi ý']);
});
test('customer withdraw sends POST JSON, preserves 409 conflict status, and BFF keeps business/demo error contracts', async () => {
 const { formatCommerceUpstreamError } = await import('../src/lib/customer-commerce.ts');
 let capturedUrl = '';
 let capturedInit = null;
 await withFetch(
  async (url, init) => {
   capturedUrl = String(url);
   capturedInit = init;
   return jsonResponse({ success: false, code: 409, message: 'Chỉ hủy được yêu cầu đang chờ duyệt.' }, 409);
  },
  async () => {
   await assert.rejects(
    () => returnApi('/api/customer-commerce/returns/21/withdraw', {}),
    (err) => err instanceof Error && err.status === 409 && /chờ duyệt/.test(err.message),
   );
   assert.equal(capturedUrl, '/api/customer-commerce/returns/21/withdraw');
   assert.equal(capturedInit?.method, 'POST');
   assert.equal(capturedInit?.body, '{}');
  },
 );
 const conflict = formatCommerceUpstreamError(409, { code: 409, message: 'Chỉ hủy được yêu cầu đang chờ duyệt.' }, true, true);
 assert.equal(conflict.status, 409);
 assert.equal(conflict.body.message, 'Chỉ hủy được yêu cầu đang chờ duyệt.');
 const demo = formatCommerceUpstreamError(403, { code: 4601, errorCode: 'DEMO_READ_ONLY', message: 'Tài khoản demo chỉ xem.' }, true, true);
 assert.equal(demo.status, 403);
 assert.equal(demo.body.code, 'DEMO_READ_ONLY');
});
test('applyWithdrawnReturn keeps eligible false until the server window check runs', () => {
 const base = {
  eligible: false,
  windowDays: 7,
  completedAt: '2020-01-01T00:00:00',
  partiallyReturned: false,
  paidAmount: 200000,
  refundedAmount: 0,
  lines: [{ skuId: 10, quantity: 1, remaining: 0 }],
  requests: [{ id: 21, status: 'PENDING' }, { id: 20, status: 'REJECTED' }],
 };
 const updated = applyWithdrawnReturn(base, { id: 21, status: 'CANCELLED', cancelledBy: 'CUSTOMER' });
 assert.equal(updated?.eligible, false);
 assert.equal(updated?.requests[0].status, 'CANCELLED');
 assert.equal(updated?.requests[1].status, 'REJECTED');
 assert.equal(applyWithdrawnReturn(null, { id: 21, status: 'CANCELLED' }), null);
});

test('isReturnConflictError and formatReturnActionError translate 409 and fallback messages', () => {
 const viT = createTranslator('vi');
 const enT = createTranslator('en');
 assert.equal(isReturnConflictError({ status: 409 }), true);
 assert.equal(isReturnConflictError({ status: 400 }), false);
 assert.equal(isReturnConflictError(null), false);
 assert.equal(isReturnConflictError(new Error('x')), false);

 const conflict = Object.assign(new Error('Yêu cầu này đã được khách hàng hủy.'), { status: 409 });
 assert.equal(formatReturnActionError(conflict, viT.text), 'Yêu cầu này đã được khách hàng hủy.');
 assert.equal(formatReturnActionError(conflict, enT.text), 'This request was already withdrawn by the customer.');
 assert.equal(formatReturnActionError(new Error(''), viT.text), 'Không xử lý được yêu cầu đổi/trả.');
 assert.equal(formatReturnActionError(null, enT.text), 'Unable to process your return request.');
});

test('recoverAdminReturnActionError refreshes selected and list on 409, selected-only on refund, neither on other errors', async () => {
 const enT = createTranslator('en');
 const messages = [];
 let selectedFetches = 0;
 let listFetches = 0;
 const applied = [];
 const updatedDetail = { id: 501, status: 'CANCELLED', cancelledBy: 'CUSTOMER' };

 const conflict = Object.assign(new Error('Yêu cầu này đã được khách hàng hủy.'), { status: 409 });
 await recoverAdminReturnActionError(conflict, 'approve', {
  translate: enT.text,
  onMessage: (m) => messages.push(m),
  refetchSelected: async () => { selectedFetches++; return updatedDetail; },
  onSelected: (d) => applied.push(d),
  refetchList: async () => { listFetches++; },
 });
 assert.deepEqual(messages, ['This request was already withdrawn by the customer.']);
 assert.equal(selectedFetches, 1);
 assert.equal(listFetches, 1);
 assert.deepEqual(applied, [updatedDetail]);

 selectedFetches = 0; listFetches = 0; applied.length = 0; messages.length = 0;
 await recoverAdminReturnActionError(Object.assign(new Error('Stripe từ chối'), { status: 502 }), 'refund', {
  translate: enT.text,
  onMessage: (m) => messages.push(m),
  refetchSelected: async () => { selectedFetches++; return updatedDetail; },
  onSelected: (d) => applied.push(d),
  refetchList: async () => { listFetches++; },
 });
 assert.equal(selectedFetches, 1);
 assert.equal(listFetches, 0);
 assert.deepEqual(applied, [updatedDetail]);

 selectedFetches = 0; listFetches = 0; applied.length = 0; messages.length = 0;
 await recoverAdminReturnActionError(Object.assign(new Error('Không hợp lệ'), { status: 400 }), 'approve', {
  translate: enT.text,
  onMessage: (m) => messages.push(m),
  refetchSelected: async () => { selectedFetches++; return updatedDetail; },
  onSelected: (d) => applied.push(d),
  refetchList: async () => { listFetches++; },
 });
 assert.equal(selectedFetches, 0);
 assert.equal(listFetches, 0);
 assert.deepEqual(applied, []);
});

test('admin returns modal displays line tierDiscount alongside voucher and points discounts', async (t) => {
 const { window } = new JSDOM('<div id="root"></div>', { url: 'https://admin.example.test/quan-tri/doi-tra?returnId=15' });
 t.after(() => window.close());
 window.HTMLDialogElement.prototype.showModal ??= function showModal() { this.open = true; };
 window.HTMLDialogElement.prototype.close ??= function close() { this.open = false; };
 for (const [key, value] of Object.entries({
  window,
  self: window,
  document: window.document,
  HTMLElement: window.HTMLElement,
  sessionStorage: window.sessionStorage,
  getComputedStyle: window.getComputedStyle.bind(window),
  IS_REACT_ACT_ENVIRONMENT: true,
 })) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, key);
  Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  t.after(() => {
   if (previous) Object.defineProperty(globalThis, key, previous);
   else Reflect.deleteProperty(globalThis, key);
  });
 }
 t.after(registerNextAlias({ components: true }));

 const [{ createRoot }, { AdminIdentityContext }, { default: ReturnsPage }] = await Promise.all([
  import('react-dom/client'),
  import('../src/components/admin-b/admin-frame.tsx'),
  import('../src/app/quan-tri/doi-tra/page.tsx'),
 ]);
 const container = window.document.getElementById('root');
 const root = createRoot(container);
 const detail = {
  id: 15,
  orderId: 7,
  orderCode: 'DH-7',
  customerName: 'Minh Anh',
  customerPhone: '0901234567',
  status: 'PENDING',
  reason: 'DEFECTIVE',
  note: null,
  rejectionReason: null,
  cancelReason: null,
  paidAmount: 399000,
  orderRefundedAmount: 0,
  createdAt: '2026-11-28T10:00:00',
  merchandiseAmount: 399000,
  shippingAmount: 0,
  refundAmount: 399000,
  refundMethod: 'CASH',
  refundId: null,
  earnedReverse: 0,
  redeemedReturn: 0,
  lines: [{
   skuId: 12,
   productName: 'Áo khoác linen',
   variantName: 'Be · M',
   quantity: 1,
   grossAmount: 420000,
   tierDiscount: 21000,
   voucherDiscount: 0,
   pointsDiscount: 0,
   refundAmount: 399000,
   restockQuantity: null,
  }],
  photos: [],
  history: [{ status: 'PENDING', occurredAt: '2026-11-28T10:00:00', note: null }],
 };
 try {
  await withFetch(async (url) => {
   if (url === '/api/admin/returns/15') return jsonResponse({ success: true, result: detail });
   if (String(url).startsWith('/api/admin/returns?')) {
    return jsonResponse({ success: true, result: { content: [], counts: [], totalElements: 0, totalPages: 0 } });
   }
   throw new Error(`Unexpected request: ${url}`);
  }, async () => {
   await act(async () => {
    root.render(createElement(AdminIdentityContext.Provider, { value: { id: 1, role: 'ADMIN', status: 'ACTIVE', isDemo: false } }, createElement(ReturnsPage)));
   });
   const cell = container.querySelector('.r1-detail tbody td[data-label="Giảm giá"]');
   assert.ok(cell, 'expected discount cell inside return detail modal');
   assert.match(cell.textContent ?? '', /Hạng thành viên:\s*21\.000 đ/);
   assert.match(cell.textContent ?? '', /Voucher:\s*0 đ/);
  });
 } finally {
  await act(() => root.unmount());
 }
});
