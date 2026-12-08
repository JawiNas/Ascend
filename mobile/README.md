# Ascend for Android and iPhone

The phone apps wrap the Ascend web app in a native shell (Capacitor). The
screens, PDF merger and exports run on the phone; AI requests go to the hosted
Ascend server (`https://ascend-snowy-phi.vercel.app` by default), which holds
the API key. Saved CVs, applications and the story bank stay on the phone.

## Getting the apps

Every push to `main` that changes the app rebuilds both apps on GitHub's
build servers and publishes them on the repository's **Releases** page under
**"Ascend apps — latest build"**.

### Android
1. On the phone, open the release page and tap `Ascend-android.apk`.
2. When asked, allow your browser to "Install unknown apps", then tap Install.
3. Later builds install over the old one and keep your data (all builds are
   signed with the same key, `android-debug.keystore`).

To publish on Google Play you need a private release key instead — create one
in Android Studio (Build → Generate Signed Bundle) and never commit it.

### iPhone and iPad
- **Easiest:** open the Ascend website in Safari → Share → **Add to Home
  Screen**. It installs as an app with its own icon and works offline for the
  merger and saved documents.
- **Sideload the native app:** install `Ascend-ios-unsigned.ipa` with
  Sideloadly or AltStore on a Mac or PC. They sign it with your Apple ID
  (free accounts must re-sign every 7 days).
- **App Store / TestFlight:** needs an Apple Developer account ($99/year) and a
  Mac. On the Mac: `cd mobile && npm install && npx cap add ios && npm run ios`,
  then in Xcode choose your team under Signing & Capabilities and use
  Product → Archive.

## Building yourself

```
cd mobile
npm install
npx cap add android      # or: npx cap add ios
npm run android          # opens Android Studio (or: npm run ios → Xcode)
```

Point the app at a different server with
`ASCEND_API_URL=https://your-site.vercel.app npm run prepare-www`.

The app ID is `com.jawinas.ascend` (in `capacitor.config.json`). Change it
before publishing to a store if you prefer another.
