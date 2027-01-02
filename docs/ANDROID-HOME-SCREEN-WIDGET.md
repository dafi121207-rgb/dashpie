# Android Home Screen Widget

## Requirement clarification

“Widget” has two separate meanings in Dashpie:

1. **Dashboard widgets** are configurable React components displayed inside the Dashpie app.
2. **Android Home Screen Widget** is a native launcher surface displayed outside the app, implemented using Android `AppWidgetProvider` and `RemoteViews`.

The second item is a distinct Android feature and must not be marked complete merely because the in-app dashboard widget library exists.

## Current native implementation

- Android launcher registration: `android/app/src/main/AndroidManifest.xml`
- Widget provider: `android/app/src/main/java/com/dashpie/workspace/DashpieHomeWidgetProvider.java`
- Capacitor bridge: `android/app/src/main/java/com/dashpie/workspace/DashpieWidgetPlugin.java`
- Native layout: `android/app/src/main/res/layout/widget_dashpie.xml`
- Widget metadata: `android/app/src/main/res/xml/dashpie_home_widget_info.xml`
- Workspace-to-widget updates: `src/platform/android.ts` and `src/App.tsx`

The first version shows open-task count, active-project count, and the nearest upcoming task/deadline. Tapping it launches Dashpie. The provider renders the last snapshot saved by the app; it does not independently run cloud sync while the app is closed.

## Physical-device acceptance gate

Before public release:
1. Install the signed APK on a physical Android device.
2. Long-press the launcher, open Widgets, and add Dashpie.
3. Confirm the widget is available in the launcher picker and renders after owner sign-in.
4. Change a task status or due date and verify the widget refreshes after the workspace snapshot refresh.
5. Force-stop and reopen Dashpie; verify the last widget snapshot remains available.
6. Tap the widget and verify Dashpie launches.
7. Test at least the supported launcher sizes/resizing and ensure text remains readable.

CI Android build success proves compilation only, not launcher/device behavior.
