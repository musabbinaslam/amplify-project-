import type { ConfigContext, ExpoConfig } from 'expo/config';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Build-time settings come from environment variables (see .env.example) so the
 * same code builds dev, preview and store versions.
 *
 * APP_ENV=production switches the iOS push environment to production. A
 * TestFlight or App Store build without it registers for sandbox pushes and
 * never rings.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const isProduction = process.env.APP_ENV === 'production';
  const bundleId = process.env.APP_BUNDLE_ID || 'io.callsflow.app';
  const scheme = process.env.APP_SCHEME || 'callsflow';

  // Android needs the Firebase file for call pushes; only reference it once it exists
  // so a prebuild without it fails on the push step, not on a missing path.
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON || './google-services.json';
  const hasGoogleServices = fs.existsSync(path.resolve(__dirname, googleServicesFile));

  return {
    ...config,
    name: 'CallsFlow',
    slug: 'callsflow',
    owner: process.env.EXPO_OWNER || config.owner,
    version: '1.0.0',
    scheme,
    orientation: 'portrait',
    icon: './assets/icon.png',
    userInterfaceStyle: 'dark',
    backgroundColor: '#0e0e0e',
    ios: {
      bundleIdentifier: bundleId,
      supportsTablet: false,
      infoPlist: {
        ITSAppUsesNonExemptEncryption: false,
        NSPhotoLibraryUsageDescription:
          'CallsFlow uses your photos so you can add a profile picture or attach proof to a support request.',
        NSCameraUsageDescription: 'CallsFlow uses the camera so you can take a profile picture.',
      },
    },
    android: {
      package: bundleId,
      adaptiveIcon: {
        backgroundColor: '#0e0e0e',
        foregroundImage: './assets/android-icon-foreground.png',
        backgroundImage: './assets/android-icon-background.png',
        monochromeImage: './assets/android-icon-monochrome.png',
      },
      permissions: ['RECORD_AUDIO', 'POST_NOTIFICATIONS', 'BLUETOOTH_CONNECT'],
      ...(hasGoogleServices ? { googleServicesFile } : {}),
    },
    web: {
      favicon: './assets/favicon.png',
      bundler: 'metro',
      output: 'single',
    },
    plugins: [
      'expo-router',
      'expo-font',
      'expo-web-browser',
      'expo-sharing',
      [
        'expo-splash-screen',
        { image: './assets/splash-icon.png', imageWidth: 180, backgroundColor: '#0e0e0e' },
      ],
      [
        'expo-audio',
        { microphonePermission: 'CallsFlow uses the microphone for calls and to test your audio before going live.' },
      ],
      [
        '@twilio/voice-react-native-sdk',
        {
          microphoneUsageDescription:
            'CallsFlow uses the microphone for calls and to test your audio before going live.',
          apsEnvironment: isProduction ? 'production' : 'development',
        },
      ],
    ],
    experiments: { typedRoutes: false },
    // `eas init` saves the project ID into app.json; EAS_PROJECT_ID overrides it.
    extra: {
      ...config.extra,
      eas: process.env.EAS_PROJECT_ID ? { projectId: process.env.EAS_PROJECT_ID } : config.extra?.eas,
    },
  };
};
