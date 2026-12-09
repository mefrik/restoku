# Acuan desain daftar pesanan sebelum redesign

Disimpan: 10 Desember 2026

## Cadangan untuk pemulihan

`RestaurantOperations.before-order-list-redesign.tsx` adalah salinan utuh komponen sebelum redesign daftar pesanan pada sesi ini. Untuk mengembalikan persis ke kondisi ini, salin file tersebut ke `src/components/restaurant/RestaurantOperations.tsx`.

## Tampilan saat ini

- Daftar pesanan ada di dalam panel putih dengan garis tepi krem dan sudut membulat.
- Navigasi status memakai tab horizontal dengan badge jumlah pesanan. Mode modern menampilkan status pembayaran dan alur dapur; mode konvensional menyembunyikan tab alur dapur.
- Setiap pesanan ditampilkan sebagai card satu baris, responsif menjadi susunan vertikal di layar kecil.
- Bagian kiri berisi ikon struk, nomor invoice, chip status pesanan dan item dapur, sumber order/nama pembuat, pelanggan, tipe layanan/meja, serta waktu.
- Bagian kanan menampilkan penanda LUNAS/BELUM LUNAS dan Grand Total.
- Card memiliki hover shadow, fokus keyboard, dan bisa dibuka dengan klik atau Enter/Space.
- Kondisi kosong menampilkan ikon struk dan penjelasan sesuai tab.

## Batas redesign

Desain baru akan mempertahankan struktur status dan informasi penting ini. Cadangan di atas menjadi titik pemulihan apabila tampilan baru kurang cocok.

## Perubahan desain terbaru

- Area pencarian kini memiliki judul dan deskripsi daftar yang jelas, dengan kolom pencarian di sisi kanan pada layar lebar.
- Panel tab memiliki judul, keterangan singkat, dan jumlah pesanan yang sedang ditampilkan.
- Status pembayaran kini memakai chip Lunas/Belum lunas dan nilai Grand Total ditempatkan dalam kotak ringkas. Informasi dan alur klik pesanan tetap dipertahankan.
- Judul dan petunjuk di atas tab dihilangkan sesuai permintaan. Jumlah kartu per halaman kini menyesuaikan tinggi viewport dan lebar layar, dengan pagination untuk daftar berikutnya.
- Detail pesanan memakai dialog lebar dengan header invoice, grup pesanan yang dibedakan visualnya, item yang lebih mudah dipindai, dan total tagihan yang ditonjolkan. Rincian panjang tetap dapat digulir di dalam dialog.

Jika tampilan baru tidak cocok, pulihkan komponen dari salinan cadangan di atas.
