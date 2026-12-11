/**
 * Capacitor configuration for packaging SplitLedger into a native iOS App Store binary.
 * See docs/APP_STORE_GUIDE.md for step-by-step Xcode + TestFlight + App Store Connect instructions.
 */
const config = {
  appId: "com.splitledger.app",
  appName: "平帳 SplitLedger",
  webDir: "public",
  server: {
    // Point this to your deployed HTTPS production URL (e.g. https://splitledger.yourdomain.com)
    url: process.env.NEXT_PUBLIC_APP_URL || "https://your-production-domain.com",
    cleartext: false,
  },
  ios: {
    contentInset: "automatic",
    preferredContentMode: "mobile",
    allowsLinkPreview: false,
    scrollEnabled: true,
  },
};

export default config;
