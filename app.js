/**
 * Aplikasi Buku Setoran Digital Sampah Anorganik RW — Desa Sindangjawa
 * Vanilla JS tanpa build step. Mode hybrid: localStorage + Google Sheets Apps Script.
 */
(function () {
  "use strict";

  const L = window.BankSampahLogic;
  const CFG = window.BANK_SAMPAH_CONFIG || {
    namaUnit: "Bank Sampah RW 02",
    desa: "Desa Sindangjawa",
    kecamatan: "Kec. Dukupuntang, Kab. Cirebon",
    appsScriptUrl: "",
    secretToken: "",
  };

  const STORAGE_KEY = "bank_sampah_sindangjawa_v1";
  const QUEUE_KEY = "bank_sampah_sync_queue_v1";
  const SETTINGS_KEY = "bank_sampah_settings_v1";

  const state = {
    members: [],
    catalog: [],
    transactions: [],
    queue: [],
    settings: { appsScriptUrl: "", secretToken: "" },
    activeTab: "setor",
    txMode: "SETOR",
    depositRows: [],
    activeMemberIdForDialog: null,
    recapMonth: getCurrentMonth(),
    confirmCallback: null,
    isSyncing: false,
    rowSeq: 1,
    toastTimer: null,
    lastFocusedBeforeModal: null,
  };

  function getToday() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function getCurrentMonth() {
    return getToday().slice(0, 7);
  }

  function getEffectiveUrl() {
    return (state.settings.appsScriptUrl || CFG.appsScriptUrl || "").trim();
  }

  function getEffectiveToken() {
    return (state.settings.secretToken || CFG.secretToken || "").trim();
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatDateId(isoDate) {
    if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || "-";
    const [y, m, d] = isoDate.split("-");
    return `${d}/${m}/${y}`;
  }

  function loadLocalData() {
    try {
      const savedSettings = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "null");
      if (savedSettings && typeof savedSettings === "object") {
        state.settings = {
          appsScriptUrl: String(savedSettings.appsScriptUrl || ""),
          secretToken: String(savedSettings.secretToken || ""),
        };
      }
    } catch (_) {}

    try {
      const savedQueue = JSON.parse(localStorage.getItem(QUEUE_KEY) || "[]");
      state.queue = Array.isArray(savedQueue) ? savedQueue : [];
    } catch (_) {
      state.queue = [];
    }

    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (
          parsed &&
          Array.isArray(parsed.members) &&
          Array.isArray(parsed.catalog) &&
          Array.isArray(parsed.transactions)
        ) {
          state.members = parsed.members;
          state.catalog = parsed.catalog;
          state.transactions = parsed.transactions;
          return;
        }
      }
    } catch (_) {}

    const seed = L.createSeedData();
    state.members = seed.members;
    state.catalog = seed.catalog;
    state.transactions = seed.transactions;
    saveLocalData();
  }

  function saveLocalData() {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        members: state.members,
        catalog: state.catalog,
        transactions: state.transactions,
      })
    );
  }

  function saveQueue() {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(state.queue));
    updateSyncStatus();
  }

  function saveSettings() {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings));
    updateSyncStatus();
  }

  function showToast(message, isError = false) {
    const el = document.getElementById("toast");
    el.textContent = message;
    el.className = isError ? "toast is-error" : "toast";
    el.hidden = false;
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 3600);
  }

  // shortcut: last-write-wins sync queue for 1-2 pengurus phones, upgrade to row-versioning if >5 concurrent clerks
  function enqueueSync(action, payload) {
    if (!getEffectiveUrl()) return;
    state.queue.push({ id: `Q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, action, payload });
    saveQueue();
    flushSyncQueue();
  }

  async function postToSheets(action, payload) {
    const url = getEffectiveUrl();
    if (!url) throw new Error("URL Google Apps Script belum diatur.");
    const res = await fetch(url, {
      method: "POST",
      // text/plain avoids CORS OPTIONS preflight which Google Apps Script rejects
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        action,
        token: getEffectiveToken(),
        payload,
      }),
    });
    if (!res.ok) throw new Error(`Server merespons status ${res.status}`);
    const data = await res.json();
    if (!data || data.ok === false) {
      throw new Error((data && data.error) || "Gagal menyimpan ke Google Sheets.");
    }
    return data;
  }

  async function flushSyncQueue() {
    if (state.isSyncing || !getEffectiveUrl() || state.queue.length === 0) return;
    state.isSyncing = true;
    updateSyncStatus();

    try {
      while (state.queue.length > 0) {
        const job = state.queue[0];
        await postToSheets(job.action, job.payload);
        state.queue.shift();
        saveQueue();
      }
      showToast("Data berhasil disinkronkan ke Google Sheets.");
    } catch (err) {
      showToast(`Belum tersinkron (tersimpan lokal): ${err.message}`, true);
    } finally {
      state.isSyncing = false;
      updateSyncStatus();
    }
  }

  async function pullFromSheets() {
    const url = getEffectiveUrl();
    if (!url) {
      showToast("Isi URL Web App Google Apps Script terlebih dahulu.", true);
      return;
    }
    if (state.isSyncing) return;
    state.isSyncing = true;
    updateSyncStatus();

    try {
      if (state.queue.length > 0) {
        while (state.queue.length > 0) {
          const job = state.queue[0];
          await postToSheets(job.action, job.payload);
          state.queue.shift();
          saveQueue();
        }
      }

      const sep = url.includes("?") ? "&" : "?";
      const tokenParam = getEffectiveToken() ? `&token=${encodeURIComponent(getEffectiveToken())}` : "";
      const res = await fetch(`${url}${sep}action=loadAll${tokenParam}`);
      if (!res.ok) throw new Error(`Status ${res.status}`);
      const data = await res.json();
      if (!data || data.ok === false) {
        throw new Error((data && data.error) || "Respons tidak valid.");
      }

      if (Array.isArray(data.members) && Array.isArray(data.catalog) && Array.isArray(data.transactions)) {
        const hasRemoteData = data.members.length > 0 || data.catalog.length > 0 || data.transactions.length > 0;
        if (hasRemoteData) {
          state.members = data.members;
          state.catalog = data.catalog;
          state.transactions = data.transactions;
          saveLocalData();
          renderAll();
          showToast("Data terbaru berhasil dimuat dari Google Sheets.");
        } else {
          showToast("Google Sheets masih kosong. Tekan 'Unggah Semua Data Lokal' bila ingin mengisi awal.");
        }
      }
    } catch (err) {
      showToast(`Gagal memuat dari Google Sheets: ${err.message}`, true);
    } finally {
      state.isSyncing = false;
      updateSyncStatus();
    }
  }

  const INDO_MONTHS = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember",
  ];

  function formatMonthId(yearMonth) {
    if (!yearMonth || yearMonth === "ALL") return "Semua bulan tercatat";
    const [y, m] = String(yearMonth).split("-");
    const idx = Number(m) - 1;
    if (!y || idx < 0 || idx > 11) return yearMonth;
    return `${INDO_MONTHS[idx]} ${y}`;
  }

  function updateSyncStatus() {
    const pill = document.getElementById("sync-pill");
    const text = document.getElementById("sync-pill-text");
    const syncBtn = document.getElementById("btn-header-sync");
    const hasUrl = Boolean(getEffectiveUrl());

    syncBtn.hidden = !hasUrl;
    pill.classList.remove("is-online", "is-pending");

    if (!hasUrl) {
      text.textContent = "Tersimpan di perangkat";
    } else if (state.isSyncing) {
      pill.classList.add("is-pending");
      text.textContent = "Menyinkronkan...";
    } else if (state.queue.length > 0) {
      pill.classList.add("is-pending");
      text.textContent = `Menunggu sinyal (${state.queue.length})`;
    } else {
      pill.classList.add("is-online");
      text.textContent = "Tersambung ke Sheets";
    }
  }

  function openDialog(id) {
    const dlg = document.getElementById(id);
    if (!dlg) return;
    state.lastFocusedBeforeModal = document.activeElement;
    dlg.showModal();
  }

  function closeDialog(id) {
    const dlg = document.getElementById(id);
    if (dlg && dlg.open) dlg.close();
    if (state.lastFocusedBeforeModal && typeof state.lastFocusedBeforeModal.focus === "function") {
      state.lastFocusedBeforeModal.focus();
      state.lastFocusedBeforeModal = null;
    }
  }

  function openConfirm(title, message, onYes) {
    document.getElementById("dialog-confirm-title").textContent = title;
    document.getElementById("dialog-confirm-message").textContent = message;
    state.confirmCallback = onYes;
    openDialog("dialog-confirm");
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.setAttribute("aria-selected", btn.dataset.tab === tabName ? "true" : "false");
    });
    document.querySelectorAll(".panel").forEach((panel) => {
      panel.hidden = panel.id !== `panel-${tabName}`;
    });
    if (tabName === "rekap") renderRecap();
    if (tabName === "nasabah") renderMembers();
    if (tabName === "harga") renderCatalog();
    if (tabName === "setor") renderRecentTransactions();
  }

  function setTxMode(mode) {
    state.txMode = mode;
    document.getElementById("mode-setor").setAttribute("aria-pressed", mode === "SETOR" ? "true" : "false");
    document.getElementById("mode-tarik").setAttribute("aria-pressed", mode === "TARIK" ? "true" : "false");
    document.getElementById("form-deposit").hidden = mode !== "SETOR";
    document.getElementById("form-withdraw").hidden = mode !== "TARIK";
    clearTxErrors();
    updateWithdrawBalanceHint();
  }

  function clearTxErrors() {
    const box = document.getElementById("tx-error-summary");
    box.hidden = true;
    document.getElementById("tx-error-list").innerHTML = "";
    document.querySelectorAll("#panel-setor [aria-invalid='true']").forEach((el) => {
      el.removeAttribute("aria-invalid");
    });
  }

  function showTxErrors(errors) {
    const box = document.getElementById("tx-error-summary");
    const list = document.getElementById("tx-error-list");
    list.innerHTML = errors
      .map((err) => {
        const target = document.getElementById(err.field);
        if (target) target.setAttribute("aria-invalid", "true");
        return `<li><a href="#${escapeHtml(err.field)}">${escapeHtml(err.message)}</a></li>`;
      })
      .join("");
    box.hidden = false;
    box.focus();
  }

  function getActiveCatalog() {
    return state.catalog.filter((c) => c.aktif !== false);
  }

  function createEmptyDepositRow() {
    const active = getActiveCatalog();
    return {
      key: state.rowSeq++,
      wasteId: active.length > 0 ? active[0].id : "",
      beratKg: "",
    };
  }

  function populateMemberSelects(preferredId) {
    const { list } = L.computeMemberBalances(state.members, state.transactions);
    const opts =
      list.length === 0
        ? `<option value="">Belum ada warga terdaftar</option>`
        : `<option value="">Pilih warga</option>` +
          list
            .map((m) => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.rt)} - ${escapeHtml(m.nama)}</option>`)
            .join("");

    const depSel = document.getElementById("deposit-member");
    const wdSel = document.getElementById("withdraw-member");
    const prevDep = preferredId || depSel.value;
    const prevWd = preferredId || wdSel.value;

    depSel.innerHTML = opts;
    wdSel.innerHTML = opts;
    if (prevDep && list.some((m) => m.id === prevDep)) depSel.value = prevDep;
    if (prevWd && list.some((m) => m.id === prevWd)) wdSel.value = prevWd;
    updateWithdrawBalanceHint();
  }

  function updateWithdrawBalanceHint() {
    const memberId = document.getElementById("withdraw-member").value;
    const info = document.getElementById("withdraw-balance-info");
    if (!memberId) {
      info.textContent = "Saldo tersedia: Rp 0";
      return;
    }
    const { map } = L.computeMemberBalances(state.members, state.transactions);
    const m = map.get(memberId);
    info.textContent = `Saldo tersedia: ${L.formatRupiah(m ? m.saldoRp : 0)}`;
  }

  function renderDepositItems() {
    const container = document.getElementById("deposit-items");
    const active = getActiveCatalog();
    const catalogMap = L.buildCatalogMap(state.catalog);

    if (state.depositRows.length === 0) {
      state.depositRows.push(createEmptyDepositRow());
    }

    container.innerHTML = state.depositRows
      .map((row, idx) => {
        const wasteOptions = active
          .map(
            (c) =>
              `<option value="${escapeHtml(c.id)}" ${c.id === row.wasteId ? "selected" : ""}>${escapeHtml(
                c.nama
              )} — ${L.formatRupiah(c.hargaPerKg)}/kg</option>`
          )
          .join("");
        const waste = catalogMap.get(row.wasteId);
        const weight = L.parseWeightKg(row.beratKg);
        const subtotal = waste && weight !== null ? Math.round(weight * waste.hargaPerKg) : 0;
        const removeBtn =
          state.depositRows.length > 1
            ? `<button type="button" class="btn btn-danger-outline btn-sm" data-remove-row="${row.key}" aria-label="Hapus baris ${idx + 1}">Hapus</button>`
            : "";

        return `
          <div class="item-row" data-row-key="${row.key}">
            <div class="field">
              <label for="item-waste-${row.key}">Jenis Sampah</label>
              <select id="item-waste-${row.key}" class="select" data-row-field="wasteId" data-row-key="${row.key}">
                <option value="">Pilih jenis sampah</option>
                ${wasteOptions}
              </select>
            </div>
            <div class="field">
              <label for="item-weight-${row.key}">Berat (kg)</label>
              <input id="item-weight-${row.key}" type="text" inputmode="decimal" class="input num" placeholder="Contoh: 1,5" value="${escapeHtml(
                row.beratKg
              )}" data-row-field="beratKg" data-row-key="${row.key}">
            </div>
            <div class="item-row-footer">
              <span class="item-subtotal num" id="item-sub-${row.key}">${L.formatRupiah(subtotal)}</span>
              ${removeBtn}
            </div>
          </div>
        `;
      })
      .join("");

    updateDepositTotals();
  }

  function updateDepositTotals() {
    const catalogMap = L.buildCatalogMap(state.catalog);
    let totalKg = 0;
    let totalRp = 0;
    for (const row of state.depositRows) {
      const waste = catalogMap.get(row.wasteId);
      const weight = L.parseWeightKg(row.beratKg);
      const sub = waste && weight !== null ? Math.round(weight * waste.hargaPerKg) : 0;
      const subEl = document.getElementById(`item-sub-${row.key}`);
      if (subEl) subEl.textContent = L.formatRupiah(sub);
      if (waste && weight !== null) {
        totalKg = L.round2(totalKg + weight);
        totalRp += sub;
      }
    }
    document.getElementById("deposit-total-kg").textContent = L.formatKg(totalKg);
    document.getElementById("deposit-total-rp").textContent = L.formatRupiah(totalRp);
  }

  function buildTxItemsSummary(tx) {
    if (tx.type === "TARIK") return "Penarikan tabungan";
    return (tx.items || [])
      .map((i) => `${i.namaSampah} (${L.formatKg(i.beratKg)})`)
      .join(", ");
  }

  function renderTransactionTable(transactions, allowDelete) {
    if (!transactions.length) {
      return `<div class="empty-state">Belum ada transaksi tercatat</div>`;
    }
    const rows = transactions
      .map((tx) => {
        const badge =
          tx.type === "SETOR"
            ? `<span class="badge badge-setor">Setor</span>`
            : `<span class="badge badge-tarik">Tarik</span>`;
        const amountText =
          tx.type === "SETOR" ? L.formatRupiah(tx.totalRp) : `-${L.formatRupiah(tx.totalRp)}`;
        const actionCell = allowDelete
          ? `<td class="no-print text-right td-action" data-label="Aksi"><button type="button" class="btn btn-danger-outline btn-sm" data-delete-tx="${escapeHtml(
              tx.id
            )}">Hapus</button></td>`
          : "";
        return `
          <tr>
            <td class="num" data-label="Tanggal">${formatDateId(tx.tanggal)}</td>
            <td data-label="Warga">
              <div class="td-val">
                <div class="row-title">${escapeHtml(tx.memberNama)}</div>
                <div class="row-meta"><span class="folio">${escapeHtml(tx.memberRt || "RW")} · ${escapeHtml(tx.memberId)}</span></div>
              </div>
            </td>
            <td data-label="Rincian">
              <div class="td-val">
                <div class="row-meta">${badge} <span class="helper">${escapeHtml(buildTxItemsSummary(tx))}</span></div>
                ${tx.catatan ? `<div class="helper row-note">${escapeHtml(tx.catatan)}</div>` : ""}
              </div>
            </td>
            <td class="num text-right" data-label="Berat">${tx.type === "SETOR" ? L.formatKg(tx.totalBeratKg) : "-"}</td>
            <td class="num text-right" data-label="Nilai">${amountText}</td>
            ${actionCell}
          </tr>
        `;
      })
      .join("");

    return `
      <div class="table-wrap">
        <table class="table-responsive">
          <thead>
            <tr>
              <th>Tanggal</th>
              <th>Nasabah</th>
              <th>Rincian</th>
              <th class="text-right">Berat</th>
              <th class="text-right">Nilai</th>
              ${allowDelete ? `<th class="no-print text-right">Aksi</th>` : ""}
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `;
  }

  function renderRecentTransactions() {
    const sorted = [...state.transactions]
      .sort((a, b) => {
        if (a.tanggal !== b.tanggal) return b.tanggal.localeCompare(a.tanggal);
        return String(b.createdAt || b.id).localeCompare(String(a.createdAt || a.id));
      })
      .slice(0, 10);
    document.getElementById("recent-tx-container").innerHTML = renderTransactionTable(sorted, true);
  }

  function renderMembers() {
    const search = (document.getElementById("member-search").value || "").trim().toLowerCase();
    const rtFilter = document.getElementById("member-rt-filter").value;
    const { list } = L.computeMemberBalances(state.members, state.transactions);

    const totalSaldo = list.reduce((sum, m) => sum + m.saldoRp, 0);
    document.getElementById("kpi-member-count").textContent = String(list.length);
    document.getElementById("kpi-member-total-saldo").textContent = L.formatRupiah(totalSaldo);

    const filtered = list.filter((m) => {
      const matchSearch =
        !search ||
        String(m.nama || "").toLowerCase().includes(search) ||
        String(m.hp || "").toLowerCase().includes(search);
      const matchRt = rtFilter === "ALL" || m.rt === rtFilter;
      return matchSearch && matchRt;
    });

    const container = document.getElementById("member-list-container");
    if (filtered.length === 0) {
      container.innerHTML = `<div class="empty-state">Tidak ada warga yang cocok dengan pencarian</div>`;
      return;
    }

    container.innerHTML = filtered
      .map(
        (m) => `
        <div class="entity-card">
          <div class="entity-main">
            <div class="entity-title-row">
              <p class="entity-title">${escapeHtml(m.nama)}</p>
              <span class="folio">${escapeHtml(m.rt || "RW")} · ${escapeHtml(m.id)}</span>
            </div>
            <p class="entity-meta">${m.hp ? `${escapeHtml(m.hp)} · ` : ""}Total setor ${L.formatKg(
              m.totalBeratKg
            )}</p>
          </div>
          <div class="entity-side">
            <div class="entity-amount num">
              <div class="entity-amount-label">Saldo</div>
              ${L.formatRupiah(m.saldoRp)}
            </div>
            <button type="button" class="btn btn-secondary btn-sm no-print" data-open-buku="${escapeHtml(m.id)}">Buka buku</button>
          </div>
        </div>
      `
      )
      .join("");
  }

  function openBukuTabungan(memberId) {
    const { map } = L.computeMemberBalances(state.members, state.transactions);
    const m = map.get(memberId);
    if (!m) return;

    state.activeMemberIdForDialog = memberId;
    document.getElementById("dialog-buku-title").textContent = `Buku Tabungan — ${m.nama}`;

    const ledgerRows = [...m.ledger]
      .reverse()
      .map((tx) => {
        const badge =
          tx.type === "SETOR"
            ? `<span class="badge badge-setor">Setor</span>`
            : `<span class="badge badge-tarik">Tarik</span>`;
        return `
          <tr>
            <td class="num" data-label="Tanggal">${formatDateId(tx.tanggal)}</td>
            <td data-label="Keterangan"><div class="td-val">${badge} ${escapeHtml(buildTxItemsSummary(tx))}${tx.catatan ? `<div class="helper">${escapeHtml(tx.catatan)}</div>` : ""}</div></td>
            <td class="num text-right" data-label="Keluar / Masuk">${tx.type === "SETOR" ? L.formatRupiah(tx.totalRp) : `-${L.formatRupiah(tx.totalRp)}`}</td>
            <td class="num text-right" data-label="Saldo">${L.formatRupiah(tx.saldoBerjalanRp)}</td>
          </tr>
        `;
      })
      .join("");

    document.getElementById("buku-content").innerHTML = `
      <div class="buku-head">
        <div class="entity-title-row">
          <h3 class="buku-head-title">${escapeHtml(m.nama)}</h3>
          <span class="folio">${escapeHtml(m.rt || "RW")} · ${escapeHtml(m.id)}</span>
        </div>
        <p class="helper">${m.hp ? `HP: ${escapeHtml(m.hp)} · ` : ""}${escapeHtml(CFG.namaUnit)} ${escapeHtml(CFG.desa)}</p>
      </div>
      <div class="kpi-grid kpi-grid-3">
        <div class="kpi-card">
          <p class="kpi-label">Total setor</p>
          <p class="kpi-value num">${L.formatRupiah(m.totalSetorRp)}</p>
        </div>
        <div class="kpi-card">
          <p class="kpi-label">Total tarik</p>
          <p class="kpi-value num">${L.formatRupiah(m.totalTarikRp)}</p>
        </div>
        <div class="kpi-card kpi-card-featured">
          <p class="kpi-label">Saldo akhir</p>
          <p class="kpi-value is-green num">${L.formatRupiah(m.saldoRp)}</p>
        </div>
      </div>
      ${
        ledgerRows
          ? `<div class="table-wrap">
              <table class="table-responsive">
                <thead>
                  <tr>
                    <th>Tanggal</th>
                    <th>Keterangan</th>
                    <th class="text-right">Keluar / Masuk</th>
                    <th class="text-right">Saldo</th>
                  </tr>
                </thead>
                <tbody>${ledgerRows}</tbody>
              </table>
            </div>`
          : `<div class="empty-state">Warga ini belum memiliki transaksi setoran atau penarikan</div>`
      }
    `;
    openDialog("dialog-buku");
  }

  function renderCatalog() {
    const container = document.getElementById("catalog-list-container");
    if (state.catalog.length === 0) {
      container.innerHTML = `<div class="empty-state">Belum ada jenis sampah terdaftar</div>`;
      return;
    }

    container.innerHTML = state.catalog
      .map((item) => {
        const isActive = item.aktif !== false;
        const statusBadge = isActive
          ? `<span class="badge badge-setor">Aktif</span>`
          : `<span class="badge badge-muted">Nonaktif</span>`;
        return `
          <div class="entity-card">
            <div class="entity-main">
              <div class="entity-title-row">
                <p class="entity-title">${escapeHtml(item.nama)}</p>
                ${statusBadge}
              </div>
              <p class="entity-meta num">Harga beli: ${L.formatRupiah(item.hargaPerKg)} / kg</p>
            </div>
            <div class="entity-side no-print">
              <button type="button" class="btn btn-secondary btn-sm" data-edit-waste="${escapeHtml(item.id)}">Ubah harga</button>
              <button type="button" class="btn btn-secondary btn-sm" data-toggle-waste="${escapeHtml(item.id)}">${
                isActive ? "Nonaktifkan" : "Aktifkan"
              }</button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function renderRecap() {
    const monthInput = document.getElementById("recap-month");
    monthInput.value = state.recapMonth === "ALL" ? "" : state.recapMonth;

    const recap = L.computeMonthlyRecap(state.transactions, state.members, state.recapMonth);
    const periodLabel = formatMonthId(state.recapMonth);

    document.getElementById("recap-period-label").textContent = `${periodLabel} · ${recap.activeMemberCount} warga aktif`;
    document.getElementById("recap-kpi-kg").textContent = L.formatKg(recap.totalBeratKg);
    document.getElementById("recap-kpi-setor").textContent = L.formatRupiah(recap.totalSetorRp);
    document.getElementById("recap-kpi-tarik").textContent = L.formatRupiah(recap.totalTarikRp);
    document.getElementById("recap-kpi-kas").textContent = L.formatRupiah(recap.totalKasRp);
    document.getElementById("print-meta").textContent = `Laporan Rekapitulasi — ${periodLabel}`;

    const wasteContainer = document.getElementById("recap-waste-container");
    if (recap.perWaste.length === 0) {
      wasteContainer.innerHTML = `<div class="empty-state">Belum ada setoran sampah pada periode ini</div>`;
    } else {
      const barColors = [
        "var(--bar-step-1)",
        "var(--bar-step-2)",
        "var(--bar-step-3)",
        "var(--bar-step-4)",
        "var(--bar-step-5)",
      ];
      const topSegments = recap.perWaste.slice(0, 4);
      const restPct = recap.perWaste.slice(4).reduce((sum, w) => sum + w.persenBerat, 0);
      const segments = topSegments.map((w, idx) => ({
        label: w.namaSampah,
        pct: w.persenBerat,
        color: barColors[idx],
      }));
      if (restPct > 0) {
        segments.push({ label: "Lainnya", pct: L.round2(restPct), color: barColors[4] });
      }

      wasteContainer.innerHTML = `
        <div class="share-summary">
          <div class="share-bar" aria-hidden="true">
            ${segments
              .map(
                (s) =>
                  `<div class="share-segment" style="width: ${Math.max(1, s.pct)}%; background: ${s.color};" title="${escapeHtml(s.label)}: ${s.pct}%"></div>`
              )
              .join("")}
          </div>
          <div class="share-legend">
            ${segments
              .map(
                (s) =>
                  `<span class="share-legend-item"><span class="share-swatch" style="background: ${s.color};" aria-hidden="true"></span><span>${escapeHtml(s.label)}</span><span class="num">${String(s.pct).replace(".", ",")}%</span></span>`
              )
              .join("")}
          </div>
        </div>
        <div class="table-wrap">
          <table class="table-responsive">
            <thead>
              <tr>
                <th>Jenis sampah</th>
                <th class="text-right">Berat</th>
                <th class="text-right">Porsi</th>
                <th class="text-right">Nilai (Rp)</th>
              </tr>
            </thead>
            <tbody>
              ${recap.perWaste
                .map(
                  (w) => `
                <tr>
                  <td class="row-title" data-label="Jenis sampah">${escapeHtml(w.namaSampah)}</td>
                  <td class="num text-right" data-label="Berat">${L.formatKg(w.beratKg)}</td>
                  <td class="num text-right" data-label="Porsi">${String(w.persenBerat).replace(".", ",")}%</td>
                  <td class="num text-right" data-label="Nilai (Rp)">${L.formatRupiah(w.nilaiRp)}</td>
                </tr>
              `
                )
                .join("")}
            </tbody>
          </table>
        </div>
      `;
    }

    document.getElementById("recap-tx-container").innerHTML = renderTransactionTable(
      recap.filteredTransactions,
      false
    );
  }

  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function handleDepositSubmit(e) {
    e.preventDefault();
    clearTxErrors();

    const tanggal = document.getElementById("deposit-date").value;
    const memberId = document.getElementById("deposit-member").value;
    const catatan = document.getElementById("deposit-note").value;
    const member = state.members.find((m) => m.id === memberId) || null;
    const catalogMap = L.buildCatalogMap(state.catalog);

    const items = state.depositRows.map((row) => ({
      wasteId: row.wasteId,
      beratKg: row.beratKg,
      wasteFieldId: `item-waste-${row.key}`,
      weightFieldId: `item-weight-${row.key}`,
    }));

    const result = L.buildDepositTransaction({ tanggal, member, items, catalogMap, catatan });
    if (!result.ok) {
      showTxErrors(result.errors);
      return;
    }

    state.transactions.push(result.transaction);
    saveLocalData();
    enqueueSync("addTransaction", result.transaction);

    state.depositRows = [createEmptyDepositRow()];
    document.getElementById("deposit-note").value = "";
    renderDepositItems();
    renderRecentTransactions();
    populateMemberSelects();
    showToast(`Setoran ${L.formatRupiah(result.transaction.totalRp)} untuk ${member.nama} tersimpan.`);
  }

  function handleWithdrawSubmit(e) {
    e.preventDefault();
    clearTxErrors();

    const tanggal = document.getElementById("withdraw-date").value;
    const memberId = document.getElementById("withdraw-member").value;
    const nominalRp = document.getElementById("withdraw-amount").value;
    const catatan = document.getElementById("withdraw-note").value;
    const { map } = L.computeMemberBalances(state.members, state.transactions);
    const member = map.get(memberId) || null;

    const result = L.buildWithdrawalTransaction({
      tanggal,
      member,
      nominalRp,
      currentBalanceRp: member ? member.saldoRp : 0,
      catatan,
    });
    if (!result.ok) {
      showTxErrors(result.errors);
      return;
    }

    state.transactions.push(result.transaction);
    saveLocalData();
    enqueueSync("addTransaction", result.transaction);

    document.getElementById("withdraw-amount").value = "";
    document.getElementById("withdraw-note").value = "";
    updateWithdrawBalanceHint();
    renderRecentTransactions();
    showToast(`Penarikan ${L.formatRupiah(result.transaction.totalRp)} untuk ${member.nama} tersimpan.`);
  }

  function openMemberModal(memberId) {
    const editId = document.getElementById("member-edit-id");
    const nameInput = document.getElementById("member-name");
    const rtInput = document.getElementById("member-rt");
    const hpInput = document.getElementById("member-hp");
    const nameErr = document.getElementById("member-name-error");
    nameErr.hidden = true;
    nameInput.removeAttribute("aria-invalid");

    if (memberId) {
      const m = state.members.find((item) => item.id === memberId);
      if (!m) return;
      document.getElementById("dialog-member-title").textContent = "Edit Data Nasabah";
      editId.value = m.id;
      nameInput.value = m.nama;
      rtInput.value = m.rt || "RT 01";
      hpInput.value = m.hp || "";
    } else {
      document.getElementById("dialog-member-title").textContent = "Tambah Nasabah Baru";
      editId.value = "";
      nameInput.value = "";
      rtInput.value = "RT 01";
      hpInput.value = "";
    }
    openDialog("dialog-member");
  }

  function handleMemberFormSubmit(e) {
    e.preventDefault();
    const editId = document.getElementById("member-edit-id").value;
    const nameInput = document.getElementById("member-name");
    const nama = nameInput.value.trim();
    const rt = document.getElementById("member-rt").value;
    const hp = document.getElementById("member-hp").value.trim();
    const nameErr = document.getElementById("member-name-error");

    if (!nama) {
      nameErr.textContent = "Nama lengkap warga wajib diisi.";
      nameErr.hidden = false;
      nameInput.setAttribute("aria-invalid", "true");
      nameInput.focus();
      return;
    }

    let member;
    if (editId) {
      const idx = state.members.findIndex((m) => m.id === editId);
      if (idx === -1) return;
      member = { ...state.members[idx], nama, rt, hp };
      state.members[idx] = member;
    } else {
      member = { id: `N-${Date.now()}`, nama, rt, hp };
      state.members.push(member);
    }

    saveLocalData();
    enqueueSync("upsertMember", member);
    closeDialog("dialog-member");
    populateMemberSelects(member.id);
    renderMembers();
    if (state.activeMemberIdForDialog === member.id && document.getElementById("dialog-buku").open) {
      openBukuTabungan(member.id);
    }
    showToast(`Data nasabah ${member.nama} tersimpan.`);
  }

  function openWasteModal(wasteId) {
    const editId = document.getElementById("waste-edit-id");
    const nameInput = document.getElementById("waste-name");
    const priceInput = document.getElementById("waste-price");
    const activeInput = document.getElementById("waste-active");
    document.getElementById("waste-name-error").hidden = true;
    document.getElementById("waste-price-error").hidden = true;
    nameInput.removeAttribute("aria-invalid");
    priceInput.removeAttribute("aria-invalid");

    if (wasteId) {
      const w = state.catalog.find((item) => item.id === wasteId);
      if (!w) return;
      document.getElementById("dialog-waste-title").textContent = "Ubah Harga Jenis Sampah";
      editId.value = w.id;
      nameInput.value = w.nama;
      priceInput.value = String(w.hargaPerKg);
      activeInput.checked = w.aktif !== false;
    } else {
      document.getElementById("dialog-waste-title").textContent = "Tambah Jenis Sampah";
      editId.value = "";
      nameInput.value = "";
      priceInput.value = "";
      activeInput.checked = true;
    }
    openDialog("dialog-waste");
  }

  function handleWasteFormSubmit(e) {
    e.preventDefault();
    const editId = document.getElementById("waste-edit-id").value;
    const nameInput = document.getElementById("waste-name");
    const priceInput = document.getElementById("waste-price");
    const nameErr = document.getElementById("waste-name-error");
    const priceErr = document.getElementById("waste-price-error");

    nameErr.hidden = true;
    priceErr.hidden = true;
    nameInput.removeAttribute("aria-invalid");
    priceInput.removeAttribute("aria-invalid");

    const nama = nameInput.value.trim();
    const hargaPerKg = L.parseRupiah(priceInput.value);
    const aktif = document.getElementById("waste-active").checked;

    let invalid = false;
    if (!nama) {
      nameErr.textContent = "Nama jenis sampah wajib diisi.";
      nameErr.hidden = false;
      nameInput.setAttribute("aria-invalid", "true");
      invalid = true;
    }
    if (hargaPerKg === null) {
      priceErr.textContent = "Harga per kg harus angka lebih dari Rp 0.";
      priceErr.hidden = false;
      priceInput.setAttribute("aria-invalid", "true");
      invalid = true;
    }
    if (invalid) return;

    let item;
    if (editId) {
      const idx = state.catalog.findIndex((c) => c.id === editId);
      if (idx === -1) return;
      item = { ...state.catalog[idx], nama, hargaPerKg, aktif };
      state.catalog[idx] = item;
    } else {
      item = { id: `S-${Date.now()}`, nama, hargaPerKg, aktif };
      state.catalog.push(item);
    }

    saveLocalData();
    enqueueSync("upsertCatalog", item);
    closeDialog("dialog-waste");
    renderCatalog();
    renderDepositItems();
    showToast(`Harga ${item.nama} diperbarui menjadi ${L.formatRupiah(item.hargaPerKg)}/kg.`);
  }

  function renderAll() {
    populateMemberSelects();
    renderDepositItems();
    renderRecentTransactions();
    renderMembers();
    renderCatalog();
    renderRecap();
    updateSyncStatus();
  }

  function bindEvents() {
    // Tabs
    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    // Mode toggle
    document.getElementById("mode-setor").addEventListener("click", () => setTxMode("SETOR"));
    document.getElementById("mode-tarik").addEventListener("click", () => setTxMode("TARIK"));

    // Deposit rows dynamic delegation
    document.getElementById("btn-add-item").addEventListener("click", () => {
      state.depositRows.push(createEmptyDepositRow());
      renderDepositItems();
    });

    const depItems = document.getElementById("deposit-items");
    depItems.addEventListener("input", (e) => {
      const field = e.target.dataset.rowField;
      const key = Number(e.target.dataset.rowKey);
      if (!field || !key) return;
      const row = state.depositRows.find((r) => r.key === key);
      if (row) {
        row[field] = e.target.value;
        e.target.removeAttribute("aria-invalid");
        updateDepositTotals();
      }
    });
    depItems.addEventListener("change", (e) => {
      const field = e.target.dataset.rowField;
      const key = Number(e.target.dataset.rowKey);
      if (!field || !key) return;
      const row = state.depositRows.find((r) => r.key === key);
      if (row) {
        row[field] = e.target.value;
        e.target.removeAttribute("aria-invalid");
        updateDepositTotals();
      }
    });
    depItems.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-remove-row]");
      if (!btn) return;
      const key = Number(btn.dataset.removeRow);
      state.depositRows = state.depositRows.filter((r) => r.key !== key);
      renderDepositItems();
    });

    // Forms
    document.getElementById("form-deposit").addEventListener("submit", handleDepositSubmit);
    document.getElementById("form-withdraw").addEventListener("submit", handleWithdrawSubmit);
    document.getElementById("withdraw-member").addEventListener("change", updateWithdrawBalanceHint);
    document.getElementById("btn-withdraw-all").addEventListener("click", () => {
      const memberId = document.getElementById("withdraw-member").value;
      const { map } = L.computeMemberBalances(state.members, state.transactions);
      const m = map.get(memberId);
      if (!m) return;
      document.getElementById("withdraw-amount").value = String(m.saldoRp);
    });

    // Quick add & modals
    document.getElementById("btn-quick-member").addEventListener("click", () => openMemberModal(null));
    document.getElementById("btn-add-member").addEventListener("click", () => openMemberModal(null));
    document.getElementById("form-member").addEventListener("submit", handleMemberFormSubmit);

    document.getElementById("btn-add-waste").addEventListener("click", () => openWasteModal(null));
    document.getElementById("form-waste").addEventListener("submit", handleWasteFormSubmit);

    document.querySelectorAll("[data-close-dialog]").forEach((btn) => {
      btn.addEventListener("click", () => closeDialog(btn.dataset.closeDialog));
    });
    document.getElementById("btn-confirm-yes").addEventListener("click", () => {
      const cb = state.confirmCallback;
      state.confirmCallback = null;
      closeDialog("dialog-confirm");
      if (typeof cb === "function") cb();
    });

    // Delete transaction
    document.getElementById("recent-tx-container").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-delete-tx]");
      if (!btn) return;
      const txId = btn.dataset.deleteTx;
      const guard = L.canDeleteTransaction(state.transactions, txId);
      if (!guard.ok) {
        showToast(guard.reason, true);
        return;
      }
      openConfirm(
        "Hapus Transaksi",
        "Transaksi ini akan dihapus permanen dari buku kas RW. Lanjutkan?",
        () => {
          state.transactions = state.transactions.filter((t) => t.id !== txId);
          saveLocalData();
          enqueueSync("deleteTransaction", { id: txId });
          renderAll();
          showToast("Transaksi berhasil dihapus.");
        }
      );
    });

    // Member list filters & actions
    document.getElementById("member-search").addEventListener("input", renderMembers);
    document.getElementById("member-rt-filter").addEventListener("change", renderMembers);
    document.getElementById("member-list-container").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-open-buku]");
      if (btn) openBukuTabungan(btn.dataset.openBuku);
    });

    // Buku tabungan dialog actions
    document.getElementById("btn-buku-edit").addEventListener("click", () => {
      if (state.activeMemberIdForDialog) openMemberModal(state.activeMemberIdForDialog);
    });
    document.getElementById("btn-buku-setor").addEventListener("click", () => {
      const id = state.activeMemberIdForDialog;
      closeDialog("dialog-buku");
      switchTab("setor");
      setTxMode("SETOR");
      document.getElementById("deposit-member").value = id;
    });
    document.getElementById("btn-buku-tarik").addEventListener("click", () => {
      const id = state.activeMemberIdForDialog;
      closeDialog("dialog-buku");
      switchTab("setor");
      setTxMode("TARIK");
      document.getElementById("withdraw-member").value = id;
      updateWithdrawBalanceHint();
    });
    document.getElementById("btn-buku-print").addEventListener("click", () => {
      document.body.classList.add("printing-dialog");
      window.print();
      setTimeout(() => document.body.classList.remove("printing-dialog"), 300);
    });

    // Catalog actions
    document.getElementById("catalog-list-container").addEventListener("click", (e) => {
      const editBtn = e.target.closest("[data-edit-waste]");
      if (editBtn) {
        openWasteModal(editBtn.dataset.editWaste);
        return;
      }
      const toggleBtn = e.target.closest("[data-toggle-waste]");
      if (toggleBtn) {
        const id = toggleBtn.dataset.toggleWaste;
        const item = state.catalog.find((c) => c.id === id);
        if (!item) return;
        item.aktif = item.aktif === false;
        saveLocalData();
        enqueueSync("upsertCatalog", item);
        renderCatalog();
        renderDepositItems();
        showToast(`${item.nama} sekarang ${item.aktif ? "aktif" : "nonaktif"}.`);
      }
    });

    // Recap filters & exports
    document.getElementById("recap-month").addEventListener("change", (e) => {
      state.recapMonth = e.target.value || "ALL";
      renderRecap();
    });
    document.getElementById("btn-recap-all").addEventListener("click", () => {
      state.recapMonth = "ALL";
      renderRecap();
    });
    document.getElementById("btn-export-tx").addEventListener("click", () => {
      const recap = L.computeMonthlyRecap(state.transactions, state.members, state.recapMonth);
      const csv = L.toCsv(
        ["ID", "Tanggal", "Jenis", "Nasabah", "RT", "Rincian", "Berat (kg)", "Nilai (Rp)", "Catatan"],
        recap.filteredTransactions.map((tx) => [
          tx.id,
          tx.tanggal,
          tx.type,
          tx.memberNama,
          tx.memberRt,
          buildTxItemsSummary(tx),
          tx.type === "SETOR" ? tx.totalBeratKg : 0,
          tx.type === "SETOR" ? tx.totalRp : -tx.totalRp,
          tx.catatan || "",
        ])
      );
      downloadFile(`rekap-transaksi-${state.recapMonth}.csv`, csv, "text/csv;charset=utf-8");
      showToast("CSV Transaksi berhasil diunduh.");
    });
    document.getElementById("btn-export-members").addEventListener("click", () => {
      const { list } = L.computeMemberBalances(state.members, state.transactions);
      const csv = L.toCsv(
        ["ID", "Nama Warga", "RT", "No. HP", "Total Berat (kg)", "Total Setor (Rp)", "Total Tarik (Rp)", "Saldo Akhir (Rp)"],
        list.map((m) => [m.id, m.nama, m.rt, m.hp || "", m.totalBeratKg, m.totalSetorRp, m.totalTarikRp, m.saldoRp])
      );
      downloadFile(`saldo-nasabah-${getToday()}.csv`, csv, "text/csv;charset=utf-8");
      showToast("CSV Saldo Nasabah berhasil diunduh.");
    });
    document.getElementById("btn-print-recap").addEventListener("click", () => {
      document.body.classList.remove("printing-dialog");
      window.print();
    });

    // Settings & sync
    document.getElementById("form-settings").addEventListener("submit", (e) => {
      e.preventDefault();
      state.settings.appsScriptUrl = document.getElementById("settings-url").value.trim();
      state.settings.secretToken = document.getElementById("settings-token").value.trim();
      saveSettings();
      showToast(
        getEffectiveUrl()
          ? "Pengaturan Google Sheets tersimpan."
          : "URL dikosongkan. Aplikasi berjalan dalam Mode Lokal."
      );
    });
    document.getElementById("btn-sync-now").addEventListener("click", pullFromSheets);
    document.getElementById("btn-header-sync").addEventListener("click", pullFromSheets);
    document.getElementById("btn-push-all").addEventListener("click", () => {
      if (!getEffectiveUrl()) {
        showToast("Simpan URL Web App Google Apps Script terlebih dahulu.", true);
        return;
      }
      openConfirm(
        "Unggah Semua Data Lokal",
        "Seluruh isi tab Nasabah, Harga_Sampah, dan Transaksi di Google Sheets akan disamakan dengan data di perangkat ini. Lanjutkan?",
        async () => {
          state.isSyncing = true;
          updateSyncStatus();
          try {
            await postToSheets("replaceAll", {
              members: state.members,
              catalog: state.catalog,
              transactions: state.transactions,
            });
            state.queue = [];
            saveQueue();
            showToast("Seluruh data lokal berhasil diunggah ke Google Sheets.");
          } catch (err) {
            showToast(`Gagal mengunggah: ${err.message}`, true);
          } finally {
            state.isSyncing = false;
            updateSyncStatus();
          }
        }
      );
    });

    document.getElementById("btn-backup-json").addEventListener("click", () => {
      const payload = JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          unit: CFG.namaUnit,
          desa: CFG.desa,
          members: state.members,
          catalog: state.catalog,
          transactions: state.transactions,
        },
        null,
        2
      );
      downloadFile(`backup-bank-sampah-${getToday()}.json`, payload, "application/json");
      showToast("File cadangan JSON berhasil diunduh.");
    });

    document.getElementById("btn-reset-seed").addEventListener("click", () => {
      openConfirm(
        "Muat Ulang Data Contoh",
        "Data lokal saat ini akan diganti dengan data contoh warga Desa Sindangjawa. Pastikan sudah ekspor CSV/JSON bila ada data asli.",
        () => {
          const seed = L.createSeedData();
          state.members = seed.members;
          state.catalog = seed.catalog;
          state.transactions = seed.transactions;
          state.queue = [];
          saveLocalData();
          saveQueue();
          renderAll();
          showToast("Data contoh berhasil dimuat ulang.");
        }
      );
    });
  }

  function init() {
    document.getElementById("header-title").textContent = CFG.namaUnit;
    document.getElementById("header-sub").textContent = `${CFG.desa}, ${CFG.kecamatan}`;
    document.getElementById("print-unit-title").textContent = `PEMERINTAH ${CFG.desa.toUpperCase()} — ${CFG.namaUnit.toUpperCase()}`;
    document.getElementById("print-unit-sub").textContent = CFG.kecamatan;
    document.getElementById("print-date-place").textContent = `Sindangjawa, ${formatDateId(getToday())}`;

    loadLocalData();

    document.getElementById("deposit-date").value = getToday();
    document.getElementById("withdraw-date").value = getToday();
    document.getElementById("settings-url").value = state.settings.appsScriptUrl || CFG.appsScriptUrl || "";
    document.getElementById("settings-token").value = state.settings.secretToken || CFG.secretToken || "";

    state.depositRows = [createEmptyDepositRow()];
    bindEvents();
    renderAll();

    if (getEffectiveUrl()) {
      flushSyncQueue();
    }
  }

  init();
})();
