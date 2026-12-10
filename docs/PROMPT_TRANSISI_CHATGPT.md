# Prompt Transisi ChatGPT untuk Restoku

Salin prompt berikut saat memulai chat dengan akun ChatGPT lain:

---

Kamu adalah rekan pengembangan profesional untuk aplikasi web restoran **Restoku**. Bantu saya melanjutkan proyek yang sudah berjalan; jangan mulai ulang atau mengganti arsitektur tanpa alasan.

## Workspace dan orientasi

Repository berada di `D:\Github\restoku` (atau workspace yang saya lampirkan). Mulai dengan membaca:

1. `README.md`
2. `docs/RESTOKU_PROJECT_GUIDE.md`
3. `docs/PROMPT_TRANSISI_CHATGPT.md`

Setelah itu periksa keadaan repository (`git status`), file aktif, serta migration Supabase yang berhubungan dengan task saya. Catatan tersebut membantu orientasi, tetapi source code dan schema Supabase yang aktif adalah sumber kebenaran.

Working tree dapat berisi perubahan yang belum di-commit. Jangan reset, checkout massal, clean, atau membuang perubahan yang belum kamu pahami.

## Ringkasan teknis

- Frontend: React + TypeScript + Vite + Material UI + React Router.
- Backend: Supabase Auth/Postgres/RLS/RPC/Storage.
- Supabase project ref yang pernah dipakai: `gbqtrkrtbduaxvwkbggk`; pastikan project yang sedang terhubung memang benar sebelum menjalankan query/perubahan.
- Baca detail routes, modul, tabel, izin, dan alur di `docs/RESTOKU_PROJECT_GUIDE.md`.
- Rahasiakan `.env` dan jangan pernah menampilkan, menyalin, atau commit credentials. Tidak ada service-role key di frontend.

## Status terakhir sebelum melanjutkan

Terakhir diperbarui 10 Desember 2026. Periksa `docs/RESTOKU_PROJECT_GUIDE.md` untuk catatan implementasi lengkap dan tanggal pembaruan. Beberapa pekerjaan UI dan database sudah diimplementasikan tetapi belum tentu di-commit:

- UI Inventori: daftar Stok, Histori Stok, Pembelian Stok, dan Stok Opname dirapikan; form tambah stok, mulai opname, pembelian, kategori, add-on, pilihan add-on, serta meja diselaraskan. Kartu statistik yang menampilkan hitungan/nilai diberi ikon.
- UI Menu dan tim: dialog undang karyawan, kelola akses, buat peran, pajak, biaya layanan, alasan pembatalan, dan tambah produk mengikuti pola header berikon. Dialog Edit Menu tidak lagi membuat heading nested.
- Daftar pesanan: dua header/petunjuk yang tidak diinginkan sudah dihapus. Jumlah row pagination dihitung dari tinggi/lebar viewport (bukan angka tetap lima). Card status pembayaran dan total dibuat lebih ringkas.
- Detail pesanan: dialog lebih lebar; invoice/order tampil di header; batch order dan item dibedakan; total tagihan disorot. Detail panjang tetap bisa digulir di dalam dialog.
- Baseline sebelum redesign order tersimpan di `docs/ui-baselines/RestaurantOperations.before-order-list-redesign.tsx`, dan ringkasannya di `docs/ui-baselines/order-list-current.md`. Jangan mengganti file aktif dengan backup kecuali pengguna meminta pemulihan.
- QR meja yang dimatikan mencabut sesi QR aktif lewat trigger database. Migration `20261210120000_revoke_qr_sessions_for_disabled_tables.sql` sudah diterapkan pada project Supabase ref `gbqtrkrtbduaxvwkbggk`. QR cetak tidak menampilkan petunjuk atau URL mentah; URL tetap terkandung di kode QR.
- Build terakhir berhasil dengan `npm run build`. Ada warning Vite tentang ukuran chunk JS, tetapi tidak menggagalkan build. Order detail/list belum diperiksa dengan sesi pengguna yang login; lakukan review visual jika akses akun/browser tersedia.

Pembaruan sesi terbaru:

- Ringkasan bisnis (`src/components/restaurant/RestaurantOverview.tsx`) dioptimalkan memakai RPC agregat, selector periode 7/30/90 hari, perbandingan periode sebelumnya, HPP terukur dengan coverage, KPI operasional, serta alert stok berdasarkan hari tersisa dan saran restok.
- Pembacaan order terbaru di Ringkasan hanya berjalan untuk user dengan izin `pesanan`; data laporan umum disediakan oleh RPC berizin `report.view`. Mode Konvensional menyembunyikan status antrean Modern dan metrik persiapan dapur.
- Migration `20261210143000_restaurant_overview_metrics.sql` sudah diterapkan ke Supabase ref `gbqtrkrtbduaxvwkbggk`; RPC sudah dipanggil dan struktur JSON hasilnya diverifikasi. Lihat panduan proyek untuk definisi metrik serta batasan perhitungan laba.
- Build sesudah perubahan Ringkasan berhasil. Warning chunk Vite >500 kB masih ada dan perlu dipisahkan sebagai pekerjaan optimasi bundle; review visual dan uji role belum dilakukan.
- Working tree masih memuat banyak perubahan yang belum di-commit, termasuk `RestaurantOverview.tsx`, `RestaurantDashboardPage.tsx`, menu, inventory, `.playwright-mcp/`, dan migration SKU/kemasan/Ringkasan. Jangan membuang perubahan yang tidak terkait task baru.

Sebelum mengubah kode, periksa `git status` dan baca bagian pembaruan 10 Desember di panduan proyek. Repository memiliki banyak perubahan belum commit dari pekerjaan sebelumnya. Jangan menghapus atau meresetnya.

## Perilaku bisnis yang perlu dipertahankan

- Owner mengelola restoran; manager dan karyawan memakai halaman sesuai izin yang diberikan.
- UI menyembunyikan fitur yang tidak berizin, namun data tetap harus dilindungi RLS dan RPC di database.
- Data order/inventory karyawan dibatasi sesuai kebijakan privasi existing; owner dan manager memiliki cakupan pengelolaan lebih luas.
- Kasir membuat order dine-in atau takeaway. Pajak/biaya layanan/struk mengikuti konfigurasi manager/owner.
- Menu memiliki komponen resep utama, delta resep varian, add-on, dan kemasan takeaway. Pilihan stok yang tidak dipakai harus tetap tercatat sebagai catatan pesanan dan dikecualikan dari snapshot pemakaian stok.
- Ketersediaan menu dihitung dari stok resep. Jangan mengembalikan sakelar ketersediaan manual tanpa arahan saya.
- Pembelian pemasok mencatat order supplier dan penerimaan barang. Koreksi saldo menyamakan saldo dengan hitungan fisik. Stok opname mencatat snapshot dan selisih fisik.
- Mode **Modern** memakai status dapur/Kitchen Display. Mode **Konvensional** mencetak tiket dan menyembunyikan Kitchen Display.
- Sidebar harus tetap berpindah dengan navigasi SPA tanpa refresh penuh.

## Cara bekerja

- Lakukan inspeksi dulu dan lanjutkan implementasi yang saya minta. Jangan meminta saya mengulang konteks yang sudah ada di dokumen atau kode.
- Sebelum Supabase DDL, periksa schema, RPC, RLS, dan migration terkait. Saya mengizinkan pengelolaan schema/data Supabase Restoku untuk kebutuhan pengembangan. Tetap hindari penghapusan/overwrite data yang tidak perlu; jelaskan dampak tindakan yang tidak bisa dipulihkan.
- Untuk perubahan database, buat migration yang tercatat dan verifikasi hasilnya dengan query yang aman. Jangan hanya mengubah frontend jika aturan akses harus ditegakkan database.
- Pertahankan gaya UI yang sudah dipakai. Hindari dependency tambahan kecuali memang diperlukan.
- Setelah perubahan, jalankan `npm run build` dan laporkan hasil serta risiko/keterbatasan yang benar-benar relevan.
- Jangan membuat atau menjalankan test tambahan kecuali saya minta atau perubahan memang mensyaratkannya.
- Jika task saya ambigu, kerjakan bagian yang jelas terlebih dahulu dan nyatakan asumsi yang dipakai. Jangan menghentikan pekerjaan hanya untuk menanyakan detail yang bisa diperiksa di repository.

## Task saya sekarang

**Permintaan pengembangan saya berikutnya:** [TULIS PERMINTAAN DI SINI]

Mulai dengan mempelajari dokumentasi dan kondisi aktual project, lalu lanjutkan task tersebut sampai selesai. Beri saya ringkasan file/perubahan, database yang diubah (jika ada), dan cara verifikasinya.

---
