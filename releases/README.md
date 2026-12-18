# Folder Rilis APK SIAP (Production VPS)

Letakkan file APK Android rilis final di folder ini dengan nama:

`SIAP_Aplikasi_Mobile.apk`

Setelah file diletakkan di VPS (misalnya via `scp` dari laptop ke `/opt/siap-app/releases/SIAP_Aplikasi_Mobile.apk`), staff dapat langsung mengunduh aplikasi dari browser HP tanpa Play Store melalui tautan:

`https://<domain-anda>/download/siap.apk`
(atau `http://<IP-VPS>/download/siap.apk` jika belum memakai domain).

Catatan: File `.apk` tidak di-commit ke Git (diabaikan oleh `.gitignore`).
