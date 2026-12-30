import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.dashpie.workspace',
  appName: 'Dashpie',
  webDir: 'dist',
  server: { androidScheme: 'https' },
  plugins: {
    SplashScreen: {
      launchShowDuration: 450,
      launchAutoHide: true,
      backgroundColor: '#090A0B',
      showSpinner: false,
    },
    StatusBar: { style: 'LIGHT' },
  },
};

export default config;
