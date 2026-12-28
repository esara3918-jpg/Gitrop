import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.gitrop.app',
  appName: 'git rop',
  webDir: 'dist',
  plugins: {
    // The Firebase JS SDK holds the session; the plugin only shows the native Google picker.
    FirebaseAuthentication: { skipNativeAuth: true, providers: ['google.com'] },
  },
  // Only compile the Google provider into the iOS app.
  experimental: {
    ios: { spm: { packageTraits: { '@capacitor-firebase/authentication': ['Google'] }, swiftToolsVersion: '6.1' } },
  },
};
export default config;
