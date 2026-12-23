/**
 * Logika akuntansi & utilitas murni untuk Buku Setoran Digital Sampah Anorganik RW.
 * Berjalan di browser (window.BankSampahLogic) dan Node.js (module.exports).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.BankSampahLogic = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function round2(n) {
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  }

  function parseWeightKg(raw) {
    if (raw === null || raw === undefined) return null;
    const cleaned = String(raw).trim().replace(/\s+/g, "").replace(",", ".");
    if (!cleaned || !/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
    const value = Number(cleaned);
    if (!Number.isFinite(value) || value <= 0 || value > 10000) return null;
    return round2(value);
  }

  function parseRupiah(raw) {
    if (raw === null || raw === undefined) return null;
    const cleaned = String(raw).trim().replace(/[^\d]/g, "");
    if (!cleaned) return null;
    const value = Number(cleaned);
    if (!Number.isSafeInteger(value) || value <= 0) return null;
    return value;
  }

  function formatRupiah(amount) {
    const num = Math.round(Number(amount) || 0);
    const abs = Math.abs(num);
    const formatted = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    return (num < 0 ? "-Rp " : "Rp ") + formatted;
  }

  function formatKg(kg) {
    const val = round2(Number(kg) || 0);
    if (Number.isInteger(val)) return `${val} kg`;
    return `${val.toFixed(2).replace(/0$/, "").replace(".", ",")} kg`;
  }

  function buildCatalogMap(catalog) {
    const map = new Map();
    for (const item of catalog || []) {
      map.set(item.id, item);
    }
    return map;
  }

  function validateDate(tanggal) {
    return typeof tanggal === "string" && /^\d{4}-\d{2}-\d{2}$/.test(tanggal.trim());
  }

  function buildDepositTransaction({
    id,
    tanggal,
    member,
    items,
    catalogMap,
    catatan = "",
    createdAt,
  }) {
    const errors = [];
    if (!validateDate(tanggal)) {
      errors.push({ field: "deposit-date", message: "Tanggal setoran wajib diisi." });
    }
    if (!member || !member.id) {
      errors.push({ field: "deposit-member", message: "Pilih nasabah terlebih dahulu." });
    }
    if (!Array.isArray(items) || items.length === 0) {
      errors.push({
        field: "deposit-items",
        message: "Tambahkan minimal 1 jenis sampah yang disetor.",
      });
    }

    const snapshots = [];
    let totalBeratKg = 0;
    let totalRp = 0;

    (items || []).forEach((row, index) => {
      const waste = catalogMap ? catalogMap.get(row.wasteId) : null;
      const weight = parseWeightKg(row.beratKg);
      if (!waste) {
        errors.push({
          field: row.wasteFieldId || `item-waste-${index}`,
          message: `Baris ${index + 1}: pilih jenis sampah.`,
        });
        return;
      }
      if (weight === null) {
        errors.push({
          field: row.weightFieldId || `item-weight-${index}`,
          message: `Baris ${index + 1}: berat harus angka lebih dari 0 (maks. 10.000 kg).`,
        });
        return;
      }
      // Snapshot nama & harga agar perubahan master harga tidak mengubah transaksi lama.
      const hargaPerKg = Math.round(Number(waste.hargaPerKg) || 0);
      const subtotalRp = Math.round(weight * hargaPerKg);
      snapshots.push({
        wasteId: waste.id,
        namaSampah: waste.nama,
        beratKg: weight,
        hargaPerKg,
        subtotalRp,
      });
      totalBeratKg = round2(totalBeratKg + weight);
      totalRp += subtotalRp;
    });

    if (errors.length > 0) {
      return { ok: false, errors, transaction: null };
    }

    return {
      ok: true,
      errors: [],
      transaction: {
        id: id || `TX-${Date.now()}`,
        type: "SETOR",
        tanggal: tanggal.trim(),
        memberId: member.id,
        memberNama: member.nama,
        memberRt: member.rt || "",
        items: snapshots,
        totalBeratKg,
        totalRp,
        catatan: String(catatan || "").trim(),
        createdAt: createdAt || new Date().toISOString(),
      },
    };
  }

  function buildWithdrawalTransaction({
    id,
    tanggal,
    member,
    nominalRp,
    currentBalanceRp,
    catatan = "",
    createdAt,
  }) {
    const errors = [];
    if (!validateDate(tanggal)) {
      errors.push({ field: "withdraw-date", message: "Tanggal penarikan wajib diisi." });
    }
    if (!member || !member.id) {
      errors.push({ field: "withdraw-member", message: "Pilih nasabah terlebih dahulu." });
    }
    const amount = parseRupiah(nominalRp);
    const balance = Math.round(Number(currentBalanceRp) || 0);
    if (amount === null) {
      errors.push({
        field: "withdraw-amount",
        message: "Nominal penarikan harus berupa angka lebih dari Rp 0.",
      });
    } else if (member && amount > balance) {
      errors.push({
        field: "withdraw-amount",
        message: `Nominal penarikan melebihi saldo warga (${formatRupiah(balance)}).`,
      });
    }

    if (errors.length > 0) {
      return { ok: false, errors, transaction: null };
    }

    return {
      ok: true,
      errors: [],
      transaction: {
        id: id || `TX-${Date.now()}`,
        type: "TARIK",
        tanggal: tanggal.trim(),
        memberId: member.id,
        memberNama: member.nama,
        memberRt: member.rt || "",
        items: [],
        totalBeratKg: 0,
        totalRp: amount,
        catatan: String(catatan || "").trim(),
        createdAt: createdAt || new Date().toISOString(),
      },
    };
  }

  function sortTransactionsChrono(transactions) {
    return [...(transactions || [])].sort((a, b) => {
      if (a.tanggal !== b.tanggal) return a.tanggal.localeCompare(b.tanggal);
      return String(a.createdAt || a.id).localeCompare(String(b.createdAt || b.id));
    });
  }

  function computeMemberBalances(members, transactions) {
    const byId = new Map();
    for (const m of members || []) {
      byId.set(m.id, {
        ...m,
        totalSetorRp: 0,
        totalTarikRp: 0,
        saldoRp: 0,
        totalBeratKg: 0,
        txCount: 0,
        ledger: [],
      });
    }

    const sorted = sortTransactionsChrono(transactions);
    for (const tx of sorted) {
      let entry = byId.get(tx.memberId);
      if (!entry) {
        entry = {
          id: tx.memberId,
          nama: tx.memberNama || "Warga",
          rt: tx.memberRt || "-",
          hp: "",
          totalSetorRp: 0,
          totalTarikRp: 0,
          saldoRp: 0,
          totalBeratKg: 0,
          txCount: 0,
          ledger: [],
        };
        byId.set(tx.memberId, entry);
      }

      const amount = Math.round(Number(tx.totalRp) || 0);
      if (tx.type === "SETOR") {
        entry.totalSetorRp += amount;
        entry.saldoRp += amount;
        entry.totalBeratKg = round2(entry.totalBeratKg + (Number(tx.totalBeratKg) || 0));
      } else if (tx.type === "TARIK") {
        entry.totalTarikRp += amount;
        entry.saldoRp -= amount;
      }
      entry.txCount += 1;
      entry.ledger.push({
        ...tx,
        saldoBerjalanRp: entry.saldoRp,
      });
    }

    const list = Array.from(byId.values()).sort((a, b) => {
      const rtCmp = String(a.rt || "").localeCompare(String(b.rt || ""));
      if (rtCmp !== 0) return rtCmp;
      return String(a.nama || "").localeCompare(String(b.nama || ""));
    });

    return { map: byId, list };
  }

  function canDeleteTransaction(transactions, txId) {
    const target = (transactions || []).find((t) => t.id === txId);
    if (!target) return { ok: false, reason: "Transaksi tidak ditemukan." };
    if (target.type === "TARIK") return { ok: true, reason: "" };

    const remaining = (transactions || []).filter((t) => t.id !== txId && t.memberId === target.memberId);
    const sorted = sortTransactionsChrono(remaining);
    let balance = 0;
    for (const tx of sorted) {
      balance += tx.type === "SETOR" ? Math.round(tx.totalRp) : -Math.round(tx.totalRp);
      if (balance < 0) {
        return {
          ok: false,
          reason:
            "Setoran ini tidak bisa dihapus karena saldo warga akan menjadi minus (sudah ada penarikan).",
        };
      }
    }
    return { ok: true, reason: "" };
  }

  function computeMonthlyRecap(transactions, members, yearMonth) {
    const isAll = !yearMonth || yearMonth === "ALL";
    const filtered = (transactions || [])
      .filter((tx) => isAll || String(tx.tanggal || "").startsWith(yearMonth))
      .sort((a, b) => {
        if (a.tanggal !== b.tanggal) return b.tanggal.localeCompare(a.tanggal);
        return String(b.createdAt || b.id).localeCompare(String(a.createdAt || a.id));
      });

    let totalBeratKg = 0;
    let totalSetorRp = 0;
    let totalTarikRp = 0;
    const activeMembers = new Set();
    const wasteAcc = new Map();

    for (const tx of filtered) {
      activeMembers.add(tx.memberId);
      if (tx.type === "SETOR") {
        totalSetorRp += Math.round(Number(tx.totalRp) || 0);
        totalBeratKg = round2(totalBeratKg + (Number(tx.totalBeratKg) || 0));
        for (const item of tx.items || []) {
          const prev = wasteAcc.get(item.wasteId) || {
            wasteId: item.wasteId,
            namaSampah: item.namaSampah,
            beratKg: 0,
            nilaiRp: 0,
          };
          prev.beratKg = round2(prev.beratKg + (Number(item.beratKg) || 0));
          prev.nilaiRp += Math.round(Number(item.subtotalRp) || 0);
          wasteAcc.set(item.wasteId, prev);
        }
      } else if (tx.type === "TARIK") {
        totalTarikRp += Math.round(Number(tx.totalRp) || 0);
      }
    }

    const perWaste = Array.from(wasteAcc.values())
      .map((w) => ({
        ...w,
        persenBerat: totalBeratKg > 0 ? round2((w.beratKg / totalBeratKg) * 100) : 0,
      }))
      .sort((a, b) => b.beratKg - a.beratKg);

    const { list: allBalances } = computeMemberBalances(members, transactions);
    const totalKasRp = allBalances.reduce((acc, m) => acc + m.saldoRp, 0);

    return {
      yearMonth: isAll ? "ALL" : yearMonth,
      totalBeratKg,
      totalSetorRp,
      totalTarikRp,
      selisihBulanRp: totalSetorRp - totalTarikRp,
      totalKasRp,
      activeMemberCount: activeMembers.size,
      perWaste,
      filteredTransactions: filtered,
    };
  }

  function escapeCsvCell(value) {
    let str = value === null || value === undefined ? "" : String(value);
    if (/^[=+\-@\t\r]/.test(str)) {
      str = "'" + str;
    }
    if (/[",\r\n]/.test(str)) {
      str = `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function toCsv(headers, rows) {
    const headerLine = headers.map(escapeCsvCell).join(",");
    const bodyLines = (rows || []).map((row) => row.map(escapeCsvCell).join(","));
    return "\uFEFF" + [headerLine, ...bodyLines].join("\r\n");
  }

  function createSeedData(referenceDate) {
    const base = referenceDate ? new Date(referenceDate) : new Date();
    const curY = base.getFullYear();
    const curM = base.getMonth();
    const fmt = (y, m, d) => {
      const dt = new Date(y, m, d);
      const yy = dt.getFullYear();
      const mm = String(dt.getMonth() + 1).padStart(2, "0");
      const dd = String(dt.getDate()).padStart(2, "0");
      return `${yy}-${mm}-${dd}`;
    };

    const members = [
      { id: "N-001", nama: "Ibu Siti Aminah", rt: "RT 01", hp: "081223450101" },
      { id: "N-002", nama: "Bpk. Darsono", rt: "RT 01", hp: "081223450102" },
      { id: "N-003", nama: "Ibu Nining Suryani", rt: "RT 02", hp: "081223450201" },
      { id: "N-004", nama: "Bpk. Casmita", rt: "RT 02", hp: "081223450202" },
      { id: "N-005", nama: "Ibu Tati Rohayati", rt: "RT 03", hp: "081223450301" },
      { id: "N-006", nama: "Bpk. Slamet Riyadi", rt: "RT 04", hp: "081223450401" },
    ];

    const catalog = [
      { id: "S-PET", nama: "Botol Plastik (PET)", hargaPerKg: 3500, aktif: true },
      { id: "S-GELAS", nama: "Gelas Plastik Bersih", hargaPerKg: 4000, aktif: true },
      { id: "S-KARDUS", nama: "Kardus / Karton", hargaPerKg: 2000, aktif: true },
      { id: "S-KERTAS", nama: "Kertas / Koran / Buku", hargaPerKg: 1500, aktif: true },
      { id: "S-KALENG", nama: "Kaleng Aluminium", hargaPerKg: 12000, aktif: true },
      { id: "S-BESI", nama: "Besi Tua", hargaPerKg: 4500, aktif: true },
      { id: "S-KACA", nama: "Botol Kaca / Beling", hargaPerKg: 500, aktif: true },
    ];

    const catalogMap = buildCatalogMap(catalog);
    const txDefs = [
      {
        id: "TX-SEED-01",
        tanggal: fmt(curY, curM - 1, 5),
        member: members[0],
        items: [
          { wasteId: "S-PET", beratKg: 2.5 },
          { wasteId: "S-KARDUS", beratKg: 4 },
        ],
        catatan: "Setoran awal bulan lalu",
        createdAt: `${fmt(curY, curM - 1, 5)}T08:30:00.000Z`,
      },
      {
        id: "TX-SEED-02",
        tanggal: fmt(curY, curM - 1, 10),
        member: members[2],
        items: [
          { wasteId: "S-KALENG", beratKg: 1.2 },
          { wasteId: "S-GELAS", beratKg: 1.5 },
        ],
        catatan: "Kaleng minuman bersih",
        createdAt: `${fmt(curY, curM - 1, 10)}T09:15:00.000Z`,
      },
      {
        id: "TX-SEED-03",
        tanggal: fmt(curY, curM - 1, 18),
        member: members[4],
        items: [{ wasteId: "S-BESI", beratKg: 5 }],
        catatan: "Pagar bekas",
        createdAt: `${fmt(curY, curM - 1, 18)}T10:00:00.000Z`,
      },
      {
        id: "TX-SEED-04",
        tanggal: fmt(curY, curM, 2),
        member: members[0],
        items: [{ wasteId: "S-PET", beratKg: 3 }],
        catatan: "Botol sudah dipilah",
        createdAt: `${fmt(curY, curM, 2)}T08:10:00.000Z`,
      },
      {
        id: "TX-SEED-05",
        tanggal: fmt(curY, curM, 4),
        member: members[1],
        items: [
          { wasteId: "S-KARDUS", beratKg: 6.5 },
          { wasteId: "S-KERTAS", beratKg: 3 },
        ],
        catatan: "Kardus toko",
        createdAt: `${fmt(curY, curM, 4)}T09:45:00.000Z`,
      },
      {
        id: "TX-SEED-06",
        tanggal: fmt(curY, curM, 6),
        member: members[3],
        items: [
          { wasteId: "S-KACA", beratKg: 8 },
          { wasteId: "S-KALENG", beratKg: 0.75 },
        ],
        catatan: "",
        createdAt: `${fmt(curY, curM, 6)}T10:20:00.000Z`,
      },
      {
        id: "TX-SEED-07",
        tanggal: fmt(curY, curM, 8),
        member: members[5],
        items: [
          { wasteId: "S-GELAS", beratKg: 2 },
          { wasteId: "S-PET", beratKg: 1.5 },
        ],
        catatan: "Setoran rutin RW 02",
        createdAt: `${fmt(curY, curM, 8)}T14:00:00.000Z`,
      },
    ];

    const transactions = txDefs.map((d) => buildDepositTransaction({ ...d, catalogMap }).transaction);

    const withdrawal = buildWithdrawalTransaction({
      id: "TX-SEED-08",
      tanggal: fmt(curY, curM, 9),
      member: members[0],
      nominalRp: 10000,
      currentBalanceRp: 27250,
      catatan: "Ambil tabungan sebagian",
      createdAt: `${fmt(curY, curM, 9)}T16:00:00.000Z`,
    }).transaction;
    transactions.push(withdrawal);

    return { members, catalog, transactions };
  }

  return {
    round2,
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
    escapeCsvCell,
    toCsv,
    createSeedData,
  };
});
