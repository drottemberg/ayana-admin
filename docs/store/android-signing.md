# Signature Android — Ayana One

- Application Google Play : `club.ayana.one` (compte Skoolroom).
- Clé de téléversement d'origine : `~/.ayana/store-signing/club.ayana.one-upload.jks`.
- Alias dans le keystore : `upload`.
- Mot de passe du keystore et de la clé : Trousseau macOS, service `club.ayana.one.play-upload`, compte `damienrottemberg`. Le mot de passe n'est pas conservé dans ce dépôt.
- Empreinte SHA-256 du certificat de téléversement : `2A:33:80:CA:3F:F9:E7:62:BF:1D:D2:21:08:47:C5:B2:6D:29:68:4D:48:67:2B:D0:62:E1:CF:0E:1D:AA:1C:2D`.

Le build Android 2 et le build Android 3 ont été signés avec cette clé. Pour une nouvelle version, augmenter `versionCode` dans `android/app/build.gradle`, exécuter `npm run cap:sync:production`, générer l'AAB avec `cd android && ./gradlew bundleRelease`, puis signer `android/app/build/outputs/bundle/release/app-release.aab` avec le keystore et l'alias ci-dessus. Vérifier l'empreinte du fichier signé avec `keytool -printcert -jarfile <fichier.aab>` avant l'envoi à Google Play.

Ne pas réinitialiser la clé de téléversement Google Play tant que ce keystore et son mot de passe sont disponibles.
