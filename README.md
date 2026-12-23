# Buku Setoran Digital Sampah Anorganik RW — Desa Sindangjawa

Aplikasi web ringan (HTML, CSS, Vanilla JS tanpa build step) untuk pencatatan setoran sampah anorganik, buku tabungan warga, daftar harga pengepul, dan rekap bulanan di **Desa Sindangjawa, Kec. Dukupuntang, Kab. Cirebon**.

## Fitur Utama
* **Setor / Tarik Cepat:** multi-jenis sampah dalam satu setoran, tombol **Warga baru** langsung dari form, snapshot harga historis agar setoran lama tidak berubah saat harga naik/turun, dan validasi saldo penarikan.
* **Nasabah & Buku Tabungan:** pencarian warga, filter RT, saldo berjalan tiap transaksi, serta cetak buku warga.
* **Daftar Harga Sampah:** tambah, ubah harga per kg, dan aktif/nonaktifkan jenis sampah.
* **Rekap Bulanan & Ekspor:** komposisi jenis sampah, ekspor **CSV** (UTF-8 BOM, aman Excel), backup JSON, dan cetak laporan resmi RW.
* **Mode Hybrid Database:** langsung berjalan dengan `localStorage` + data contoh; siap disinkronkan ke **Google Sheets** melalui `apps-script/Code.gs`.

## Cara Pakai & Uji Lokal
* Buka langsung `index.html` di browser (HP atau laptop).
* Jalankan self-check logika akuntansi:
  ```bash
  node tests/logic.test.js
  ```

Panduan serah terima dan koneksi Google Sheets tersedia di [`PANDUAN-SETUP.md`](PANDUAN-SETUP.md).
