# TRITON для Android (Trusted Web Activity)

APK — це обгортка (TWA, Bubblewrap) навколо живого сайту
https://palmyrateamodesa.github.io/team-training/?src=home — тому оновлення сайту
доходять до додатка самі, а перевипускати APK потрібно лише при зміні іконки/назви/кольорів.

- Пакет: `ua.triton.team`. Конфіг: `twa-manifest.json` (без секретів).
- Завантаження: https://github.com/PalmyraTeamOdesa/team-training/releases/latest/download/triton.apk
- Повноекранний режим дає `https://palmyrateamodesa.github.io/.well-known/assetlinks.json`
  (репозиторій PalmyraTeamOdesa/PalmyraTeamOdesa.github.io). Там записано SHA-256 сертифіката підпису:
  `F2:09:8B:C2:4C:3D:37:79:C5:F3:0F:51:E3:1A:A1:39:23:73:CA:7F:0E:1E:B1:DB:9B:8A:EC:73:D2:F6:AC:52`
- Ключ підпису (keystore) і паролі зберігаються ПОЗА репозиторієм. Без цього ключа оновити
  встановлений APK неможливо — зробіть резервну копію.

## Як зібрати заново
1. JDK 17 + Android SDK (platform 36, build-tools 36.1.0), `npm i @bubblewrap/cli`.
2. `bubblewrap update --skipVersionUpgrade --manifest=android/twa-manifest.json`
   (піднімайте `appVersionCode`/`appVersion` для нового випуску).
3. `BUBBLEWRAP_KEYSTORE_PASSWORD=… BUBBLEWRAP_KEY_PASSWORD=… bubblewrap build --manifest=…`
4. Завантажте `app-release-signed.apk` як `triton.apk` у новий GitHub Release (позначений latest).
