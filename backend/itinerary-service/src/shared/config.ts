export const config = {
  tableName: process.env.TABLE_NAME ?? "TravelPlatformTable",
  documentsBucketName: process.env.DOCUMENTS_BUCKET_NAME ?? "documents",
  userPoolId: process.env.USER_POOL_ID ?? "us-east-1_local",
  userPoolClientId: process.env.USER_POOL_CLIENT_ID ?? "local-client",
  awsRegion: process.env.AWS_REGION ?? "us-east-1",
  requireDocumentReview: process.env.REQUIRE_DOCUMENT_REVIEW === "true",
  destinationImagesBaseUrl: process.env.DESTINATION_IMAGES_BASE_URL,
  flightAwareApiKey: process.env.FLIGHTAWARE_API_KEY,
  flightAwareApiKeySecretId: process.env.FLIGHTAWARE_API_KEY_SECRET_ID,
  flightAwareBaseUrl: process.env.FLIGHTAWARE_BASE_URL ?? "https://aeroapi.flightaware.com/aeroapi/",
  skyscannerApiKey: process.env.SKYSCANNER_API_KEY,
  skyscannerApiKeySecretId: process.env.SKYSCANNER_API_KEY_SECRET_ID,
  skyscannerBaseUrl:
    process.env.SKYSCANNER_BASE_URL ?? "https://partners.api.skyscanner.net/apiservices/v3/"
};
