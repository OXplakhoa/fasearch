import { readFile, writeFile } from "node:fs/promises";
import { loadWards, provinces } from "../../../fe/src/lib/vietnam-address/units.ts";

const resource = new URL("../src/main/resources/shipping/vietnam-address.json", import.meta.url);
const areas = await Promise.all(provinces.map(async (province) => {
  const wards = await loadWards(province.code);
  if (!wards.length) throw new Error(`No wards for province ${province.code}`);
  return { ...province, wards: wards.map(({ name }) => name) };
}));
const generated = "[\n" + areas.map((area) => "  " + JSON.stringify(area)).join(",\n") + "\n]\n";
if (process.argv.includes("--check")) {
  if (await readFile(resource, "utf8") !== generated) {
    throw new Error("Shipping area resource is out of date. Regenerate it without --check.");
  }
} else {
  await writeFile(resource, generated);
}
