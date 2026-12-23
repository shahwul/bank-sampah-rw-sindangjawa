const assert = require("node:assert/strict");
const {
  parseWeightKg,
  parseRupiah,
  formatRupiah,
  formatKg,
  buildCatalogMap,
  buildDepositTransaction,
  buildWithdrawalTransaction,
  computeMemberBalances,
  canDeleteTransaction,
  computeMonthlyRecap,
  toCsv,
  createSeedData,
} = require("../logic.js");

// 1. parseWeightKg
assert.equal(parseWeightKg("2,5"), 2.5);
assert.equal(parseWeightKg(" 1.25 "), 1.25);
assert.equal(parseWeightKg("3"), 3);
assert.equal(parseWeightKg("0"), null);
assert.equal(parseWeightKg("-1"), null);
assert.equal(parseWeightKg("abc"), null);
assert.equal(parseWeightKg("10001"), null);

// 2. parseRupiah & formatters
assert.equal(parseRupiah("Rp 12.500"), 12500);
assert.equal(parseRupiah("0"), null);
assert.equal(formatRupiah(12500), "Rp 12.500");
assert.equal(formatRupiah(-5000), "-Rp 5.000");
assert.equal(formatKg(1.25), "1,25 kg");
assert.equal(formatKg(2), "2 kg");

// 3. Multi-item deposit & historical price immutability
const members = [{ id: "M1", nama: "Ibu Ani", rt: "RT 01", hp: "" }];
const catalog = [
  { id: "PET", nama: "Botol Plastik", hargaPerKg: 3500, aktif: true },
  { id: "KRD", nama: "Kardus", hargaPerKg: 2000, aktif: true },
];
const catalogMap = buildCatalogMap(catalog);

const dep = buildDepositTransaction({
  id: "TX-1",
  tanggal: "2026-12-01",
  member: members[0],
  items: [
    { wasteId: "PET", beratKg: "2,5" },
    { wasteId: "KRD", beratKg: "3" },
  ],
  catalogMap,
  createdAt: "2026-12-01T08:00:00Z",
});
assert.equal(dep.ok, true);
assert.equal(dep.transaction.totalBeratKg, 5.5);
assert.equal(dep.transaction.totalRp, 14750);

// Mutate master price after deposit -> existing transaction must stay unchanged
catalog[0].hargaPerKg = 5000;
const balAfterPriceChange = computeMemberBalances(members, [dep.transaction]);
assert.equal(balAfterPriceChange.map.get("M1").saldoRp, 14750);
assert.equal(dep.transaction.items[0].hargaPerKg, 3500);

// 4. Withdrawal validation (exact allowed, overdraft blocked)
const badWd = buildWithdrawalTransaction({
  id: "TX-2",
  tanggal: "2026-12-02",
  member: members[0],
  nominalRp: "15000",
  currentBalanceRp: 14750,
});
assert.equal(badWd.ok, false);
assert.match(badWd.errors[0].message, /melebihi saldo/);

const okWd = buildWithdrawalTransaction({
  id: "TX-2",
  tanggal: "2026-12-02",
  member: members[0],
  nominalRp: "14750",
  currentBalanceRp: 14750,
  createdAt: "2026-12-02T09:00:00Z",
});
assert.equal(okWd.ok, true);

// 5. Running balance order & delete guard
const ledgerResult = computeMemberBalances(members, [okWd.transaction, dep.transaction]);
const ledger = ledgerResult.map.get("M1").ledger;
assert.equal(ledger[0].saldoBerjalanRp, 14750);
assert.equal(ledger[1].saldoBerjalanRp, 0);
assert.equal(canDeleteTransaction([dep.transaction, okWd.transaction], "TX-1").ok, false);
assert.equal(canDeleteTransaction([dep.transaction, okWd.transaction], "TX-2").ok, true);

// 6. Monthly recap & seed data consistency
const seed = createSeedData(new Date(2026, 11, 15));
assert.equal(seed.members.length, 6);
assert.equal(seed.catalog.length, 7);
assert.equal(seed.transactions.length, 8);
const recap = computeMonthlyRecap(seed.transactions, seed.members, "2026-12");
assert.ok(recap.totalBeratKg > 0);
assert.ok(recap.totalSetorRp > 0);
const sumPct = recap.perWaste.reduce((s, w) => s + w.persenBerat, 0);
assert.ok(sumPct >= 99.5 && sumPct <= 100.5, `Expected ~100%, got ${sumPct}`);

// 7. CSV export BOM, escaping, and formula-injection guard
const csv = toCsv(["Nama", "Catatan"], [["=CMD()", 'Tes, "kutip"']]);
assert.ok(csv.startsWith("\uFEFF"), "CSV must start with UTF-8 BOM");
assert.ok(csv.includes("'=CMD()"), "Formula cell must be neutralized");
assert.ok(csv.includes('"Tes, ""kutip"""'), "Quotes and commas must be escaped");

console.log("ALL TESTS PASSED (7/7 groups)");
