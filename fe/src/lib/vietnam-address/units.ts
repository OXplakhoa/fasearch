// Base dataset: Decision 19/2025/QĐ-TTg, appendices I and II, effective 2025-07-01.
// https://congbao.chinhphu.vn/van-ban/quyet-dinh-so-19-2025-qd-ttg-45430/57441.htm
// 2026 updates: Đồng Nai (30/2026/QH16 and 237/NQ-UBTVQH16, effective 2026-04-30),
// Quảng Ninh (36/2026/QH16, effective 2026-09-01), and Bắc Ninh (39/2026/QH16
// and 388/NQ-UBTVQH16, effective 2026-09-20).
// Checked 2026-11-30 against the National Statistics Office register:
// https://danhmuchanhchinh.nso.gov.vn/NghiDinh.aspx

export type AdministrativeUnit = { code: string; name: string };

export const provinces: readonly AdministrativeUnit[] = [
  { code: "01", name: "Thành phố Hà Nội" },
  { code: "04", name: "Tỉnh Cao Bằng" },
  { code: "08", name: "Tỉnh Tuyên Quang" },
  { code: "11", name: "Tỉnh Điện Biên" },
  { code: "12", name: "Tỉnh Lai Châu" },
  { code: "14", name: "Tỉnh Sơn La" },
  { code: "15", name: "Tỉnh Lào Cai" },
  { code: "19", name: "Tỉnh Thái Nguyên" },
  { code: "20", name: "Tỉnh Lạng Sơn" },
  { code: "22", name: "Thành phố Quảng Ninh" },
  { code: "24", name: "Thành phố Bắc Ninh" },
  { code: "25", name: "Tỉnh Phú Thọ" },
  { code: "31", name: "Thành phố Hải Phòng" },
  { code: "33", name: "Tỉnh Hưng Yên" },
  { code: "37", name: "Tỉnh Ninh Bình" },
  { code: "38", name: "Tỉnh Thanh Hóa" },
  { code: "40", name: "Tỉnh Nghệ An" },
  { code: "42", name: "Tỉnh Hà Tĩnh" },
  { code: "44", name: "Tỉnh Quảng Trị" },
  { code: "46", name: "Thành phố Huế" },
  { code: "48", name: "Thành phố Đà Nẵng" },
  { code: "51", name: "Tỉnh Quảng Ngãi" },
  { code: "52", name: "Tỉnh Gia Lai" },
  { code: "56", name: "Tỉnh Khánh Hòa" },
  { code: "66", name: "Tỉnh Đắk Lắk" },
  { code: "68", name: "Tỉnh Lâm Đồng" },
  { code: "75", name: "Thành phố Đồng Nai" },
  { code: "79", name: "Thành phố Hồ Chí Minh" },
  { code: "80", name: "Tỉnh Tây Ninh" },
  { code: "82", name: "Tỉnh Đồng Tháp" },
  { code: "86", name: "Tỉnh Vĩnh Long" },
  { code: "91", name: "Tỉnh An Giang" },
  { code: "92", name: "Thành phố Cần Thơ" },
  { code: "96", name: "Tỉnh Cà Mau" },
];

const wardLoaders = new Map(Object.entries({
  "01": () => import("./wards/01.json", { with: { type: "json" } }).then((module) => module.default),
  "04": () => import("./wards/04.json", { with: { type: "json" } }).then((module) => module.default),
  "08": () => import("./wards/08.json", { with: { type: "json" } }).then((module) => module.default),
  "11": () => import("./wards/11.json", { with: { type: "json" } }).then((module) => module.default),
  "12": () => import("./wards/12.json", { with: { type: "json" } }).then((module) => module.default),
  "14": () => import("./wards/14.json", { with: { type: "json" } }).then((module) => module.default),
  "15": () => import("./wards/15.json", { with: { type: "json" } }).then((module) => module.default),
  "19": () => import("./wards/19.json", { with: { type: "json" } }).then((module) => module.default),
  "20": () => import("./wards/20.json", { with: { type: "json" } }).then((module) => module.default),
  "22": () => import("./wards/22.json", { with: { type: "json" } }).then((module) => module.default),
  "24": () => import("./wards/24.json", { with: { type: "json" } }).then((module) => module.default),
  "25": () => import("./wards/25.json", { with: { type: "json" } }).then((module) => module.default),
  "31": () => import("./wards/31.json", { with: { type: "json" } }).then((module) => module.default),
  "33": () => import("./wards/33.json", { with: { type: "json" } }).then((module) => module.default),
  "37": () => import("./wards/37.json", { with: { type: "json" } }).then((module) => module.default),
  "38": () => import("./wards/38.json", { with: { type: "json" } }).then((module) => module.default),
  "40": () => import("./wards/40.json", { with: { type: "json" } }).then((module) => module.default),
  "42": () => import("./wards/42.json", { with: { type: "json" } }).then((module) => module.default),
  "44": () => import("./wards/44.json", { with: { type: "json" } }).then((module) => module.default),
  "46": () => import("./wards/46.json", { with: { type: "json" } }).then((module) => module.default),
  "48": () => import("./wards/48.json", { with: { type: "json" } }).then((module) => module.default),
  "51": () => import("./wards/51.json", { with: { type: "json" } }).then((module) => module.default),
  "52": () => import("./wards/52.json", { with: { type: "json" } }).then((module) => module.default),
  "56": () => import("./wards/56.json", { with: { type: "json" } }).then((module) => module.default),
  "66": () => import("./wards/66.json", { with: { type: "json" } }).then((module) => module.default),
  "68": () => import("./wards/68.json", { with: { type: "json" } }).then((module) => module.default),
  "75": () => import("./wards/75.json", { with: { type: "json" } }).then((module) => module.default),
  "79": () => import("./wards/79.json", { with: { type: "json" } }).then((module) => module.default),
  "80": () => import("./wards/80.json", { with: { type: "json" } }).then((module) => module.default),
  "82": () => import("./wards/82.json", { with: { type: "json" } }).then((module) => module.default),
  "86": () => import("./wards/86.json", { with: { type: "json" } }).then((module) => module.default),
  "91": () => import("./wards/91.json", { with: { type: "json" } }).then((module) => module.default),
  "92": () => import("./wards/92.json", { with: { type: "json" } }).then((module) => module.default),
  "96": () => import("./wards/96.json", { with: { type: "json" } }).then((module) => module.default),
} satisfies Record<string, () => Promise<readonly AdministrativeUnit[]>>));

export function loadWards(provinceCode: string): Promise<readonly AdministrativeUnit[]> {
  return wardLoaders.get(provinceCode)?.() ?? Promise.resolve([]);
}
