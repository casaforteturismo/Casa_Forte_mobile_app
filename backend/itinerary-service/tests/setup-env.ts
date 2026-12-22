// Tests must never connect to a developer's real Neon database.
delete process.env.DATABASE_URL;
delete process.env.DATABASE_DIRECT_URL;
process.env.TABLE_NAME ??= "TravelPlatformTable";
process.env.DOCUMENTS_BUCKET_NAME ??= "documents";
process.env.USER_POOL_ID ??= "us-east-1_testpool";
process.env.USER_POOL_CLIENT_ID ??= "test-client";
process.env.AWS_REGION ??= "us-east-1";
