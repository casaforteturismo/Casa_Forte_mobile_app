const demoMode = process.env.EXPO_PUBLIC_DEMO_MODE === "true";
const defaultApiBaseUrl = process.env.EXPO_OS === "android"
  ? "http://10.0.2.2:3333"
  : "http://127.0.0.1:3333";

export const env = {
  demoMode,
  authProvider: process.env.EXPO_PUBLIC_AUTH_PROVIDER ?? "local",
  awsRegion: process.env.EXPO_PUBLIC_AWS_REGION ?? "us-east-1",
  cognitoUserPoolId: process.env.EXPO_PUBLIC_COGNITO_USER_POOL_ID ?? "",
  cognitoUserPoolClientId: process.env.EXPO_PUBLIC_COGNITO_USER_POOL_CLIENT_ID ?? "",
  apiBaseUrl: demoMode ? "https://demo.invalid" : process.env.EXPO_PUBLIC_API_BASE_URL ?? defaultApiBaseUrl,
  privacyPolicyUrl: process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL?.trim() ?? "",
  supportWhatsAppPhone: process.env.EXPO_PUBLIC_SUPPORT_WHATSAPP_PHONE ?? ""
};
