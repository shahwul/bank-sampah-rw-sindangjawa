# Panduan Setup & Serah Terima — Bank Sampah RW Sindangjawa

Aplikasi **Buku Setoran Digital Sampah Anorganik RW** (Desa Sindangjawa, Kec. Dukupuntang, Kab. Cirebon) dibuat tanpa instalasi rumit: cukup buka file `index.html` atau host gratis di internet.

---

## 1. Pakai Langsung (Mode Lokal / Tanpa Internet)
1. Buka file `index.html` di Chrome/Edge (HP atau laptop).
2. Aplikasi langsung berisi data contoh warga Desa Sindangjawa dan menyimpan semua perubahan di browser (`localStorage`).
3. Bila ingin mengubah nama unit/RW default, edit file `config.js`.

> **Penting:** Data lokal hanya tersimpan di satu perangkat/browser. Untuk pemakaian rutin pengurus RW, hubungkan ke Google Sheets (langkah 2) atau rutin ekspor CSV/JSON.

---

## 2. Hubungkan ke Google Sheets (5 Menit, Gratis)
Gunakan **akun Google khusus RW/Desa** (jangan akun pribadi mahasiswa KKN).

1. Buat **Google Sheets** baru di Google Drive (misal: `Buku Kas Bank Sampah RW 02`).
2. Klik menu **Ekstensi (Extensions) → Apps Script**.
3. Hapus kode bawaan, lalu *copy-paste* seluruh isi file [`apps-script/Code.gs`](apps-script/Code.gs). Klik **Simpan**.
4. *(Opsional keamanan)* Ubah baris `var SECRET_TOKEN = "";` menjadi kode rahasia singkat jika diinginkan.
5. Klik **Deploy → New deployment**:
   - Pilih tipe: **Web app**
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
   - Klik **Deploy**, izinkan akses, lalu **salin URL** yang berakhiran `/exec`.
6. Buka aplikasi web → tab **Rekap** → bagian **Database Google Sheets**:
   - Tempel URL `/exec` (+ token jika diisi) → klik **Simpan Pengaturan**.
   - Untuk pengisian awal dari data yang sudah ada di HP/laptop, klik **Unggah Semua Data Lokal ke Sheets**.
7. Tab `Nasabah`, `Harga_Sampah`, dan `Transaksi` akan terbuat otomatis di Google Sheets lengkap dengan kolom **Saldo Saat Ini (Rp)**.

*(Alternatif permanen: tempel URL `/exec` ke `appsScriptUrl` di `config.js` sebelum di-upload agar semua HP pengurus langsung tersambung.)*

---

## 3. Online-kan Gratis Rp0 (Akses dari HP Warga/Pengurus)
Pilih salah satu:
- **Cloudflare Pages / Netlify Drop:** upload folder `bank-sampah-rw` (drag-and-drop).
- **GitHub Pages:** push folder ini ke repo GitHub → Settings → Pages → aktifkan branch `main`.

Setelah terbuka di HP, pilih menu browser **Tambahkan ke Layar Utama (Add to Home Screen)** agar terasa seperti aplikasi.

---

## 4. Rutinitas Akhir Bulan Pengurus RW
1. Buka tab **Rekap** → pilih bulan laporan.
2. Klik **CSV Transaksi** dan **CSV Saldo** untuk arsip Excel.
3. Klik **Cetak** untuk mencetak laporan resmi bertanda tangan Pengurus & Ketua RW.
