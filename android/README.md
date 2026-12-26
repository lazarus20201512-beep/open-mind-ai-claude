# OPEN MIND AI Android app (v0.3.0)

Native Android client built with Kotlin and Jetpack Compose.

## Build
1. Install Android Studio (Hedgehog or newer) with Android SDK 35 and JDK 17.
2. Open this `android/` folder as a project.
3. Allow Gradle sync.
4. Select Build > Build Bundle(s) / APK(s) > Build APK(s).
5. APK output: `app/build/outputs/apk/debug/app-debug.apk`.

## Connect to backend
- Android emulator: default `http://10.0.2.2:8000`.
- Physical Android phone: set the backend URL in Settings to `http://YOUR_SERVER_LAN_IP:8000`.
- Phone and server must be on the same trusted Wi-Fi network for a LAN connection.
- For public deployment, use HTTPS and secure server authentication. Do not expose the development backend directly to the internet.

The app supports chat, conversation creation, model selection, and backend connection settings. The server must be running and configured with an OpenAI-compatible AI provider.
