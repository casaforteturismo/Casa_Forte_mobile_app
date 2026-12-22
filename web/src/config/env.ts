const defaultLocalApiBaseUrl =
  typeof window !== "undefined" && !window.location.port.startsWith("517")
    ? window.location.origin
    : "http://127.0.0.1:3333";

export const env = {
  geocodingBaseUrl: import.meta.env.VITE_GEOCODING_BASE_URL ?? "https://photon.komoot.io",
  authProvider: import.meta.env.VITE_AUTH_PROVIDER ?? "local",
  awsRegion: import.meta.env.VITE_AWS_REGION ?? "us-east-1",
  cognitoUserPoolId: import.meta.env.VITE_COGNITO_USER_POOL_ID ?? "us-east-1_NdPk00MVJ",
  cognitoUserPoolClientId:
    import.meta.env.VITE_COGNITO_USER_POOL_CLIENT_ID ?? "44fk3gn1a6bg4nanpc1ajcpsn3",
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL ?? defaultLocalApiBaseUrl,
};
