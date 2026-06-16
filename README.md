# Dashboard Pengeringan Kopi

Web dummy lokal untuk menampilkan:

- grafik dan data real time suhu DHT22
- grafik dan data real time kelembapan DHT22
- data real time berat loadcell
- status tingkat kekeringan kopi
- status sistem pengeringan

## Jalankan Lokal

```powershell
python -m http.server 8099 --bind 127.0.0.1
```

Lalu buka `http://127.0.0.1:8099`.

## Konfigurasi ThingSpeak

Dashboard membaca data dari endpoint:

```text
https://api.thingspeak.com/channels/{CHANNEL_ID}/feeds.json
```

Mapping field bawaan ada di `app.js`:

```js
fieldMap: {
  weight: "field1",
  temperature: "field2",
  humidity: "field3",
  dryness: "field4",
  system: "field5"
}
```

Field yang dipakai:

- `field1`: berat loadcell
- `field2`: suhu DHT22
- `field3`: kelembapan DHT22
- `field4`: status kekeringan kopi, misalnya `Basah`, `Cukup kering`, `Kering siap disimpan`, `Terlalu kering`
- `field5`: status sistem, misalnya `Idle`, `Proses pengeringan`, `Pengeringan selesai`

Jika `field4` kosong, dashboard menghitung status kekeringan dari kelembapan dan berat sebagai fallback.

## Penyesuaian Tampilan

- Warna background utama ada di `styles.css` pada bagian `:root` (`--bg`, `--surface`, `--surface-strong`, `--coffee`) dan properti `body background`.
- Logo CORDY sekarang ada di `index.html` pada elemen `.brand-area`, `.brand-lockup`, `.brand-bean`, dan `.brand-tagline`; semua gaya visualnya diatur di `styles.css` pada selector dengan nama yang sama.
- Mode simulasi sudah dihapus dari `app.js`; kalau nanti ingin mengubah status koneksi saat belum ada `Channel ID`, cari fungsi `refreshData()` dan `setConnectionState()`.
- Kalau kamu ingin logo dan biji kopi tampil paling presisi, pakai file aset SVG/PNG asli lalu gantikan bagian logo CSS ini dengan `<img>` atau `<svg>` inline.
