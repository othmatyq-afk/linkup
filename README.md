# VibeLink

A tiny Android app for two cousins. Press one button on your phone and your cousin's phone vibrates. They can do the same to you.

- Mehdi uses the Samsung Galaxy A16
- Othmane uses the Samsung Galaxy A06
- Native Kotlin + Jetpack Compose, dark minimalist UI
- No account, no Firebase file, no paid API

## How it works

```
 Phone A (Mehdi)                    ntfy.sh (free relay)                 Phone B (Othmane)
 SEND VIBRATION ── HTTPS POST ───►  private topic "vl<128-bit secret>" ──► foreground service
                                                                           (open SSE stream)
                                                                           ├─ vibrates (USAGE_ALARM)
                                                                           ├─ optional notification
 "Delivered" ◄── ack message ◄─────────────────────────────────────────────┘
```

* **Identity.** On first launch each phone picks Mehdi or Othmane (one time). The other person is automatically "your cousin".
* **Pairing.** One phone taps *Generate code* and shows a random 6-digit code. The other phone types it. During that handshake the phones swap a random 128-bit secret. The code works once and expires after 10 minutes.
* **Security.** After pairing, all messages go to a private topic whose name contains the 128-bit secret. Nobody can send vibrations without it. The 6-digit code is only used for the short handshake. *Disconnect* deletes the secret on both phones.
* **Receiving.** A foreground service keeps one HTTPS stream open. When a message arrives it vibrates the phone directly (alarm vibration usage so it also works with the screen off) and optionally shows a banner.
* **Patterns.** Buzz, Double, Triple, Heartbeat, SOS. Duration 100 to 2000 ms in Settings. The sender chooses pattern and duration.
* **History.** Last 100 sent and received vibrations, with a "Delivered" mark when the other phone confirmed.

## Honest limitations (read this)

1. **No Google push (FCM).** Real FCM needs a Firebase project and a server holding a secret key, which is not "free and zero setup". VibeLink uses its own always-on connection instead. It is reliable when the app is allowed to run in the background, but Samsung's battery manager can kill it. Do these once on **both** phones:
   * Open VibeLink > Settings > Reliability > Battery > **Fix** > Allow.
   * Samsung: Settings > Battery > Background usage limits > Never auto sleeping apps > add VibeLink.
   * Open Recent apps, tap the VibeLink icon at the top of its card, choose **Keep open**.
   * Allow notifications when asked (Android 13+).
2. **Do Not Disturb / vibration off.** If the phone is in Silent with system vibration off, or a strict Do Not Disturb mode, Android can still suppress vibration.
3. **Vibration strength** follows the phone's system vibration intensity. The A06 has a simpler motor than the A16, so patterns feel less crisp there.
4. **Public relay.** ntfy.sh is a free public service. The free tier allows about 250 messages per day per IP, plenty for two cousins. Messages are small JSON and contain no personal data.
5. A vibration sent while the other phone has no internet is not delivered later (on purpose, so you do not get a buzz storm hours later).

## Install (easy way, no Android Studio)

The APK is built automatically by GitHub.

1. On each phone open the download link (from the repo's **Releases** page, file `VibeLink.apk`):
   `https://github.com/othmatyq-afk/linkup/releases/download/latest/VibeLink.apk`
2. Chrome asks to download the file. Tap **Download anyway**.
3. Open the downloaded file. Android says "For your security, your phone is not allowed to install unknown apps from this source". Tap **Settings**, switch **Allow from this source** on, go back, tap **Install**.
4. If Play Protect says "Unsafe app blocked", tap **More details** > **Install anyway**. It warns because the app is not from the Play Store. You built it yourselves.
5. Open VibeLink. First screen: pick **Mehdi** (Galaxy A16) or **Othmane** (Galaxy A06).
6. Pair: on one phone tap **Generate code**, on the other open **Enter code** and type it. Done.

### Sharing the APK with your cousin

Send him the same link (WhatsApp, Messenger, anything). Or download `VibeLink.apk` on your phone and send the file. Or use Samsung Quick Share / Bluetooth.

## Build it yourself

### Option A: GitHub builds it for you (no setup)

Push this folder to a GitHub repository on branch `vibelink-app`. The workflow in `.github/workflows/build.yml` builds the APK in about 4 minutes and publishes it as release `latest`. You can also run it by hand: repo > **Actions** > **Build VibeLink APK** > **Run workflow**.

### Option B: Android Studio

1. Install Android Studio (free) from developer.android.com/studio.
2. **File > Open** and choose this folder. Wait for "Gradle sync" to finish (first time downloads a few hundred MB).
3. **Build > Build Bundle(s) / APK(s) > Build APK(s)**.
4. Click **locate** in the popup. The file is `app/build/outputs/apk/debug/app-debug.apk`.

Or from a terminal with JDK 17 and the Android SDK installed: `./gradlew assembleDebug`.

### Install over USB (optional)

On the phone: Settings > About phone > Software information > tap **Build number** 7 times, then Settings > Developer options > **USB debugging** on. Plug in the cable and run `adb install -r app-debug.apk`.

## Updating

Every build is signed with the same committed debug key (`app/debug.keystore`), so a new APK installs over the old one and keeps your pairing. That key is only for testing builds and is public on purpose.

## Backend configuration

None. ntfy.sh needs no account or key. If you ever want your own relay, self-host ntfy and change `BASE` in `app/src/main/java/com/vibelink/app/Net.kt`.

## Project layout

```
app/src/main/java/com/vibelink/app/
  MainActivity.kt   entry point
  Screens.kt        profile pick, pairing, main, settings, history
  Components.kt     buttons, cards, animated send button
  Theme.kt          colors
  Pairing.kt        code handshake, sending, unpair
  Net.kt            ntfy publish + auto-reconnecting SSE client
  LinkService.kt    foreground service + boot receiver
  Vibes.kt          vibration patterns and playback
  Notifs.kt         notification channels
  Store.kt          local storage (profile, secret, settings, history)
  Models.kt         shared state
```
