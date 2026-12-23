/**
 * Backend Google Apps Script untuk Buku Setoran Digital Sampah Anorganik RW
 * Desa Sindangjawa, Kec. Dukupuntang, Kab. Cirebon.
 *
 * Cara pasang:
 * 1. Buka Google Sheets baru di akun Google resmi RW/Desa.
 * 2. Klik Extensions (Ekstensi) > Apps Script.
 * 3. Hapus isi lama, tempel seluruh file ini, lalu klik Save (Simpan).
 * 4. Klik Deploy > New deployment > Web app.
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. Salin URL /exec lalu tempel di menu "Rekap > Database Google Sheets" atau di config.js.
 */

// Opsional: isi teks acak agar hanya aplikasi yang tahu token ini yang bisa menulis data.
var SECRET_TOKEN = "";

var SHEET_NASABAH = "Nasabah";
var SHEET_HARGA = "Harga_Sampah";
var SHEET_TRANSAKSI = "Transaksi";

function ensureSheets_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  var nasabah = ss.getSheetByName(SHEET_NASABAH);
  if (!nasabah) {
    nasabah = ss.insertSheet(SHEET_NASABAH);
    nasabah.appendRow(["ID", "Nama Warga", "RT", "No HP", "Saldo Saat Ini (Rp)"]);
    nasabah.setFrozenRows(1);
    nasabah.getRange("A1:E1").setFontWeight("bold");
  }

  var harga = ss.getSheetByName(SHEET_HARGA);
  if (!harga) {
    harga = ss.insertSheet(SHEET_HARGA);
    harga.appendRow(["ID", "Nama Jenis Sampah", "Harga per Kg (Rp)", "Aktif"]);
    harga.setFrozenRows(1);
    harga.getRange("A1:D1").setFontWeight("bold");
  }

  var tx = ss.getSheetByName(SHEET_TRANSAKSI);
  if (!tx) {
    tx = ss.insertSheet(SHEET_TRANSAKSI);
    tx.appendRow([
      "ID",
      "Tanggal",
      "Jenis",
      "ID Nasabah",
      "Nama Nasabah",
      "RT",
      "Total Berat (kg)",
      "Total Nilai (Rp)",
      "Catatan",
      "Rincian JSON",
      "Dibuat Pada",
    ]);
    tx.setFrozenRows(1);
    tx.getRange("A1:K1").setFontWeight("bold");
  }

  return { nasabah: nasabah, harga: harga, tx: tx };
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function checkToken_(token) {
  if (!SECRET_TOKEN) return true;
  return String(token || "") === String(SECRET_TOKEN);
}

function readAll_() {
  var sheets = ensureSheets_();

  var mRows = sheets.nasabah.getDataRange().getValues().slice(1);
  var members = mRows
    .filter(function (r) { return r[0]; })
    .map(function (r) {
      return {
        id: String(r[0]),
        nama: String(r[1] || ""),
        rt: String(r[2] || ""),
        hp: String(r[3] || ""),
      };
    });

  var hRows = sheets.harga.getDataRange().getValues().slice(1);
  var catalog = hRows
    .filter(function (r) { return r[0]; })
    .map(function (r) {
      return {
        id: String(r[0]),
        nama: String(r[1] || ""),
        hargaPerKg: Number(r[2]) || 0,
        aktif: String(r[3]).toUpperCase() !== "TIDAK" && r[3] !== false,
      };
    });

  var tRows = sheets.tx.getDataRange().getValues().slice(1);
  var transactions = tRows
    .filter(function (r) { return r[0]; })
    .map(function (r) {
      var items = [];
      try {
        items = r[9] ? JSON.parse(String(r[9])) : [];
      } catch (e) {
        items = [];
      }
      var tanggalVal = r[1];
      if (tanggalVal instanceof Date) {
        tanggalVal = Utilities.formatDate(tanggalVal, Session.getScriptTimeZone(), "yyyy-MM-dd");
      }
      return {
        id: String(r[0]),
        tanggal: String(tanggalVal || ""),
        type: String(r[2] || "SETOR"),
        memberId: String(r[3] || ""),
        memberNama: String(r[4] || ""),
        memberRt: String(r[5] || ""),
        totalBeratKg: Number(r[6]) || 0,
        totalRp: Number(r[7]) || 0,
        catatan: String(r[8] || ""),
        items: items,
        createdAt: String(r[10] || ""),
      };
    });

  return { ok: true, members: members, catalog: catalog, transactions: transactions };
}

function recalculateBalances_(sheets) {
  var tRows = sheets.tx.getDataRange().getValues().slice(1);
  var saldoMap = {};
  tRows.forEach(function (r) {
    if (!r[0]) return;
    var memberId = String(r[3] || "");
    var type = String(r[2] || "");
    var nilai = Number(r[7]) || 0;
    if (!saldoMap[memberId]) saldoMap[memberId] = 0;
    saldoMap[memberId] += type === "TARIK" ? -nilai : nilai;
  });

  var mRange = sheets.nasabah.getDataRange();
  var mValues = mRange.getValues();
  for (var i = 1; i < mValues.length; i++) {
    var id = String(mValues[i][0] || "");
    if (!id) continue;
    sheets.nasabah.getRange(i + 1, 5).setValue(saldoMap[id] || 0);
  }
}

function findRowById_(sheet, id) {
  var values = sheet.getDataRange().getValues();
  for (var i = 1; i < values.length; i++) {
    if (String(values[i][0]) === String(id)) return i + 1;
  }
  return -1;
}

function doGet(e) {
  try {
    var params = (e && e.parameter) || {};
    if (!checkToken_(params.token)) {
      return jsonResponse_({ ok: false, error: "Token tidak valid." });
    }
    var action = params.action || "ping";
    if (action === "loadAll") {
      return jsonResponse_(readAll_());
    }
    ensureSheets_();
    return jsonResponse_({ ok: true, message: "API Bank Sampah RW siap digunakan." });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err) });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    if (!checkToken_(body.token)) {
      return jsonResponse_({ ok: false, error: "Token tidak valid." });
    }
    var action = body.action;
    var p = body.payload || {};
    var sheets = ensureSheets_();

    if (action === "upsertMember") {
      var mRow = findRowById_(sheets.nasabah, p.id);
      var mData = [p.id, p.nama, p.rt || "", p.hp || "", 0];
      if (mRow > 0) {
        sheets.nasabah.getRange(mRow, 1, 1, 4).setValues([[p.id, p.nama, p.rt || "", p.hp || ""]]);
      } else {
        sheets.nasabah.appendRow(mData);
      }
      recalculateBalances_(sheets);
      return jsonResponse_({ ok: true });
    }

    if (action === "upsertCatalog") {
      var hRow = findRowById_(sheets.harga, p.id);
      var aktifLabel = p.aktif === false ? "TIDAK" : "YA";
      if (hRow > 0) {
        sheets.harga.getRange(hRow, 1, 1, 4).setValues([[p.id, p.nama, Number(p.hargaPerKg) || 0, aktifLabel]]);
      } else {
        sheets.harga.appendRow([p.id, p.nama, Number(p.hargaPerKg) || 0, aktifLabel]);
      }
      return jsonResponse_({ ok: true });
    }

    if (action === "addTransaction") {
      if (findRowById_(sheets.tx, p.id) < 0) {
        sheets.tx.appendRow([
          p.id,
          p.tanggal,
          p.type,
          p.memberId,
          p.memberNama,
          p.memberRt || "",
          Number(p.totalBeratKg) || 0,
          Number(p.totalRp) || 0,
          p.catatan || "",
          JSON.stringify(p.items || []),
          p.createdAt || new Date().toISOString(),
        ]);
      }
      recalculateBalances_(sheets);
      return jsonResponse_({ ok: true });
    }

    if (action === "deleteTransaction") {
      var delRow = findRowById_(sheets.tx, p.id);
      if (delRow > 0) {
        sheets.tx.deleteRow(delRow);
      }
      recalculateBalances_(sheets);
      return jsonResponse_({ ok: true });
    }

    if (action === "replaceAll") {
      if (sheets.nasabah.getLastRow() > 1) {
        sheets.nasabah.deleteRows(2, sheets.nasabah.getLastRow() - 1);
      }
      if (sheets.harga.getLastRow() > 1) {
        sheets.harga.deleteRows(2, sheets.harga.getLastRow() - 1);
      }
      if (sheets.tx.getLastRow() > 1) {
        sheets.tx.deleteRows(2, sheets.tx.getLastRow() - 1);
      }

      (p.members || []).forEach(function (m) {
        sheets.nasabah.appendRow([m.id, m.nama, m.rt || "", m.hp || "", 0]);
      });
      (p.catalog || []).forEach(function (c) {
        sheets.harga.appendRow([c.id, c.nama, Number(c.hargaPerKg) || 0, c.aktif === false ? "TIDAK" : "YA"]);
      });
      (p.transactions || []).forEach(function (t) {
        sheets.tx.appendRow([
          t.id,
          t.tanggal,
          t.type,
          t.memberId,
          t.memberNama,
          t.memberRt || "",
          Number(t.totalBeratKg) || 0,
          Number(t.totalRp) || 0,
          t.catatan || "",
          JSON.stringify(t.items || []),
          t.createdAt || new Date().toISOString(),
        ]);
      });
      recalculateBalances_(sheets);
      return jsonResponse_({ ok: true });
    }

    return jsonResponse_({ ok: false, error: "Aksi tidak dikenal: " + action });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}
