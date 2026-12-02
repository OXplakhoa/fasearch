import type { Translator } from "../../i18n/translate.ts";
import { loadWards, provinces, type AdministrativeUnit } from "./units.ts";

export type AddressDraft = {
  street: string;
  province: AdministrativeUnit | null;
  ward: AdministrativeUnit | null;
  legacy?: true;
};

export const emptyAddress: AddressDraft = { street: "", province: null, ward: null };

export function composeAddress({ street, province, ward }: AddressDraft): string | null {
  const detail = street.trim();
  if (detail.length < 5 || !province || !ward) return null;
  const address = [detail, ward.name, province.name].join(", ");
  return address.length <= 255 ? address : null;
}

export async function readSavedAddress(saved: string | null | undefined): Promise<AddressDraft> {
  if (!saved) return emptyAddress;
  const legacy: AddressDraft = { ...emptyAddress, street: saved, legacy: true };
  const parts = saved.split(",");
  if (parts.length < 3) return legacy;
  const provinceName = parts.pop()?.trim().normalize("NFC");
  const wardName = parts.pop()?.trim().normalize("NFC");
  const province = provinces.find((entry) => entry.name === provinceName);
  if (!province) return legacy;
  const wards = await loadWards(province.code).catch(() => []);
  const ward = wards.find((entry) => entry.name === wardName);
  return ward ? { street: parts.join(",").trim(), province, ward } : legacy;
}

export function addressAreaChanged(previous: AddressDraft, next: AddressDraft): boolean {
  return previous.province?.code !== next.province?.code || previous.ward?.code !== next.ward?.code;
}

const provinceNames = new Set(provinces.map(({ name }) =>
  normalizeAddressSearch(name).replace(/^(tinh|thanh pho) /, ""),
));
const legacyProvinceAliases = new Set([
  "hcm", "tphcm", "hn", "ha giang", "yen bai", "bac kan", "vinh phuc", "hoa binh", "hai duong",
  "thai binh", "ha nam", "nam dinh", "quang binh", "quang nam", "binh dinh", "phu yen",
  "ninh thuan", "dak nong", "binh thuan", "binh phuoc", "binh duong", "ba ria vung tau",
  "long an", "tien giang", "ben tre", "tra vinh", "hau giang", "soc trang", "kien giang",
  "bac lieu", "thua thien hue",
]);

function streetWithoutLegacyArea(street: string): string {
  const parts = street.split(",");
  while (parts.length > 1) {
    const suffix = normalizeAddressSearch(parts[parts.length - 1]);
    const name = suffix.replace(/^(tinh|thanh pho|tp) /, "");
    if (suffix && !provinceNames.has(name) && !legacyProvinceAliases.has(name)
        && !/^(quan|huyen|thi xa|thi tran|phuong|xa|dac khu) /.test(suffix)) break;
    parts.pop();
  }
  // Preserve the input when stripping the suffix leaves no usable street.
  const detail = parts.join(",").trim();
  return detail.length >= 5 ? detail : street;
}

export function selectAddressProvince(address: AddressDraft, province: AdministrativeUnit): AddressDraft {
  if (address.province?.code === province.code) return address;
  const street = address.legacy ? streetWithoutLegacyArea(address.street) : address.street;
  return { street, province, ward: null };
}

export type AddressField = "province" | "ward" | "street";
export const addressFields: readonly AddressField[] = ["province", "ward", "street"];

export function addressRules(address: AddressDraft, t: Translator) {
  return {
    province: () => !address.province && t("Chọn tỉnh/thành phố."),
    ward: () => !address.ward && t("Chọn phường/xã."),
    street: () => {
      if (address.street.trim().length < 5) return t("Nhập số nhà, tên đường (ít nhất 5 ký tự).");
      return Boolean(address.province && address.ward && !composeAddress(address)) && t("Địa chỉ tối đa 255 ký tự.");
    },
  };
}

export function normalizeAddressSearch(value: string): string {
  return value.toLowerCase().normalize("NFD").replace(/\p{Mark}/gu, "")
    .replace(/đ/g, "d").replace(/[^a-z0-9]+/g, " ").trim();
}
