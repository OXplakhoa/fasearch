import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildMovementQuery,
  buildRevenueQuery,
  buildTopQuery,
  formatMoneyOrUnknown,
  normalizeMonth,
  normalizeTopN,
  reportCsvName,
  reportExportAllowed,
  validateReportRange,
} from "../src/lib/reports.ts";
import {
  collectMovementExport,
  csvCell,
  csvText,
  fetchMovement,
  fetchRevenue,
  fetchTopProducts,
} from "../src/lib/reports-client.ts";
import {
  REPORT_PRESETS,
  addDays,
  computeDelta,
  daysBetween,
  groupPayments,
  presetOf,
  previousRange,
  topCategories,
} from "../src/lib/admin-reports-overview.ts";
import { hasPermission } from "../src/lib/admin-roles.ts";
import { envelope, jsonResponse, withFetch } from "./helpers/fetch-mock.mjs";

describe("validateReportRange & permissions", () => {
  it("accepts bounded ranges and rejects bad format, inverted, or oversize", () => {
    assert.equal(validateReportRange("2026-10-01", "2026-10-18").days, 18);
    assert.throws(() => validateReportRange("18/10/2026", "2026-10-18"), /YYYY-MM-DD/);
    assert.throws(() => validateReportRange("2026-10-18", "2026-10-01"), /trước hoặc bằng/);
    assert.throws(() => validateReportRange("2025-01-01", "2026-12-31"), /tối đa/);
  });

  it("report CSV needs DATA_EXPORT permission on top of REPORT_VIEW", () => {
    const can = (role, permissions) => reportExportAllowed((code) => hasPermission(role, permissions, code));
    assert.equal(can("ADMIN", []), true);
    assert.equal(can("STAFF", ["REPORT_VIEW"]), false);
    assert.equal(can("STAFF", ["REPORT_VIEW", "DATA_EXPORT"]), true);
    assert.equal(can("CUSTOMER", ["DATA_EXPORT"]), false);
  });
});

describe("report query builders & CSV helpers", () => {
  it("revenue pins period + HCMC day bounds + ALL channel", () => {
    const q = buildRevenueQuery({ tuNgay: "2026-10-01", denNgay: "2026-10-18", period: "WEEK" });
    assert.match(q, /period=WEEK/);
    assert.match(q, /startDate=2026-10-01/);
    assert.match(q, /channel=ALL/);
    assert.throws(() => buildRevenueQuery({ tuNgay: "2026-10-01", denNgay: "2026-10-18", period: "DECADE" }), /Chu kỳ/);
  });

  it("top pins type/limit with 1-100 bounds", () => {
    const q = buildTopQuery({ tuNgay: "2026-10-01", denNgay: "2026-10-18", type: "SLOW_MOVING", limit: 5 });
    assert.match(q, /type=SLOW_MOVING/);
    assert.match(q, /limit=5/);
    assert.throws(() => buildTopQuery({ tuNgay: "2026-10-01", denNgay: "2026-10-18", limit: 500 }), /Limit/);
    assert.equal(normalizeTopN(undefined), 10);
  });

  it("movement pins page/size/month/sku", () => {
    const q = buildMovementQuery({ tuNgay: "2026-10-01", denNgay: "2026-10-18", page: 1, size: 50, month: "10-2026", sku: "5" });
    assert.match(q, /page=1/);
    assert.match(q, /size=50/);
    assert.match(q, /month=10-2026/);
    assert.match(q, /sku=5/);
    assert.throws(() => buildMovementQuery({ tuNgay: "2026-10-01", denNgay: "2026-10-18", month: "2026-10" }), /MM-YYYY/);
    assert.equal(normalizeMonth(""), "");
  });

  it("csv name is safe and unknown stays unknown", () => {
    assert.equal(reportCsvName("doanh-thu", "2026-10-01", "2026-10-18"), "bao-cao-doanh-thu-2026-10-01-2026-10-18.csv");
    assert.equal(formatMoneyOrUnknown(null), "Chưa rõ");
    assert.equal(formatMoneyOrUnknown(150000), "150.000₫");
  });

  it("csvCell neutralizes formula injection and keeps genuine numbers", () => {
    assert.equal(csvCell("=SUM(A1:A2)"), "'=SUM(A1:A2)");
    assert.equal(csvCell("+123"), "'+123");
    assert.equal(csvCell("Vans Old Skool"), "Vans Old Skool");
    assert.equal(csvCell('a"b,c'), '"a""b,c"');
    assert.equal(csvCell(null), "");
    assert.equal(csvCell(-5), "-5");
    assert.equal(csvCell(-150000.5), "-150000.5");
    assert.equal(csvCell("-5"), "'-5");
    assert.equal(csvCell("Áo; thun"), '"Áo; thun"');
  });

  it("csvText uses the same Excel format as the BE exports: BOM + semicolon + CRLF, no sep= line", () => {
    const text = csvText(["Hạng", "Tên sản phẩm", "Doanh thu"], [[1, "Áo, thun", 150000], [2, "Quần", null]]);
    assert.ok(text.startsWith("\ufeffHạng;Tên sản phẩm;Doanh thu\r\n"));
    assert.ok(!text.includes("sep="));
    assert.equal(text.split("\r\n")[1], '1;"Áo, thun";150000');
    assert.equal(text.split("\r\n")[2], "2;Quần;");
  });
});

describe("reports adapters", () => {
  it("revenue GET summary/timeline/coverage without invented summaries", () => {
    const calls = [];
    return withFetch(
      async (url) => {
        calls.push(String(url));
        return jsonResponse(
          envelope({
            summary: { totalRevenue: 10407000, totalOrders: 6, averageOrderValue: 1734500, totalCogs: null, grossProfit: null },
            timeline: [{ date: "2026-11-01", revenue: 1000000, orders: 1 }],
            coverage: { paidInvoices: 6, excludedPending: 9, cogsNote: "no cost history" },
          }),
        );
      },
      async () => {
        const r = await fetchRevenue("period=DAY&startDate=2026-11-01&endDate=2026-11-03");
        assert.equal(r.summary.totalRevenue, 10407000);
        assert.equal(r.summary.totalCogs, null);
        assert.deepEqual(r.timeline, [{ date: "2026-11-01", revenue: 1000000, orders: 1 }]);
        assert.equal(r.coverage.excludedPending, 9);
        assert.ok(calls[0].includes("/api/admin/reports/revenue?"));
      },
    );
  });

  it("top-products preserves distinct IDs for identical names and movement keeps honest nulls", () =>
    withFetch(
      async (url) => {
        if (String(url).includes("top-products")) {
          return jsonResponse(
            envelope([
              { rank: 1, productId: 21, productName: "Áo", categoryName: "Áo", totalQuantitySold: 6, totalRevenue: 555, currentInventory: 14 },
              { rank: 2, productId: 22, productName: "Áo", categoryName: null, totalQuantitySold: 0, totalRevenue: 0, currentInventory: null },
            ]),
          );
        }
        return jsonResponse(
          envelope({
            content: [{ skuId: 1, productName: "Tee", color: "Đen", size: "M", barcode: "B1", openingStock: null, totalImport: null, totalSold: 2, totalDamaged: null, closingStock: 12 }],
            pageNumber: 0,
            pageSize: 20,
            totalElements: 1,
            totalPages: 1,
          }),
        );
      },
      async () => {
        const top = await fetchTopProducts("type=BEST_SELLER");
        assert.equal(top[0].productId, 21);
        assert.equal(top[1].productId, 22);
        assert.equal(top[1].currentInventory, null);

        const mov = await fetchMovement("page=0&size=20");
        assert.equal(mov.items[0].closingStock, 12);
        assert.equal(mov.items[0].openingStock, null);
        assert.equal(mov.items[0].totalImport, null);
        assert.equal(mov.items[0].totalDamaged, null);
        assert.equal(mov.items[0].totalSold, 2);
      },
    ));
});

describe("movement export paging", () => {
  const page = (number, totalPages, totalElements, items) => ({
    page: number,
    totalPages,
    totalElements,
    items,
    size: 100,
    coverage: {},
  });

  it("exports all pages of the requested scope", async () => {
    const calls = [];
    const pages = [page(0, 2, 3, [1, 2]), page(1, 2, 3, [3])];
    assert.deepEqual(
      await collectMovementExport(async (n) => {
        calls.push(n);
        return pages[n];
      }, 50),
      [1, 2, 3],
    );
    assert.deepEqual(calls, [0, 1]);
  });

  it("rejects oversized, changing, or incomplete exports", async () => {
    let calls = 0;
    await assert.rejects(
      collectMovementExport(async () => {
        calls++;
        return page(0, 51, 5001, [1]);
      }, 50),
      /quá nhiều/,
    );
    assert.equal(calls, 1);

    await assert.rejects(
      collectMovementExport(async (n) => (n === 0 ? page(0, 2, 3, [1, 2]) : page(1, 2, 4, [3])), 50),
      /thay đổi/,
    );
    await assert.rejects(collectMovementExport(async () => page(0, 1, 2, [1]), 50), /đủ dữ liệu/);
  });
});

describe("overview deltas, ranges & grouping", () => {
  it("computeDelta never divides by zero and handles up, down, flat", () => {
    assert.equal(computeDelta(5, 0).kind, "none");
    assert.equal(computeDelta(0, 0).kind, "none");
    assert.equal(computeDelta(5, null).kind, "none");
    assert.equal(computeDelta(5, undefined).pct, null);
    assert.deepEqual([computeDelta(150, 100).kind, computeDelta(150, 100).pct], ["up", 50]);
    assert.deepEqual([computeDelta(50, 100).kind, computeDelta(50, 100).pct], ["down", -50]);
    assert.equal(computeDelta(100, 100).kind, "flat");
    assert.equal(computeDelta(0, 100).pct, -100);
  });

  it("computes previous ranges and presets", () => {
    assert.deepEqual(previousRange("2026-11-03", "2026-11-04"), ["2026-11-01", "2026-11-02"]);
    assert.deepEqual(previousRange("2026-11-01", "2026-11-08"), ["2026-10-24", "2026-10-31"]);
    assert.equal(daysBetween("2026-11-01", "2026-11-08"), 7);
    assert.equal(addDays("2026-03-01", -1), "2026-02-28");
    assert.deepEqual(REPORT_PRESETS.find((p) => p.id === "7").range("2026-11-08"), ["2026-11-02", "2026-11-08"]);
    assert.deepEqual(REPORT_PRESETS.find((p) => p.id === "last-month").range("2026-11-08"), ["2026-10-01", "2026-10-31"]);
    assert.deepEqual(REPORT_PRESETS.find((p) => p.id === "last-month").range("2026-01-15"), ["2025-12-01", "2025-12-31"]);
    assert.equal(presetOf("2026-11-01", "2026-11-08", "2026-11-08"), "month");
    assert.equal(presetOf("2026-11-03", "2026-11-04", "2026-11-08"), "custom");
  });

  it("groups payments into at most 5 slices and keeps top 8 categories", () => {
    const rows = [
      { method: "CASH", invoices: 1, revenue: 100 },
      { method: "COD", invoices: 1, revenue: 50 },
      { method: "STRIPE", invoices: 1, revenue: 40 },
      { method: "VNPAY_QR", invoices: 1, revenue: 30 },
      { method: "MOMO", invoices: 1, revenue: 20 },
      { method: "OTHER", invoices: 1, revenue: 10 },
      { method: "ZALO", invoices: 1, revenue: 5 },
    ];
    const g = groupPayments(rows, 5);
    assert.deepEqual(
      g.map((s) => [s.method, s.revenue]),
      [["Tiền mặt", 150], ["Stripe", 40], ["VNPay", 30], ["Khác", 35]],
    );
    assert.equal(g.reduce((s, x) => s + x.invoices, 0), 7);

    const cats = Array.from({ length: 11 }, (_, i) => ({ categoryId: i, categoryName: `C${i}`, revenue: 100 - i, quantity: 1 }));
    const t = topCategories(cats, 8);
    assert.equal(t.length, 9);
    assert.equal(t[8].categoryName, "Khác");
    assert.equal(t[8].revenue, 92 + 91 + 90);
    assert.equal(topCategories(cats.slice(0, 3), 8).length, 3);
  });
});
