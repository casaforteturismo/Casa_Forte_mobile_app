import * as cdk from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";
import { CasaForteTravelStack } from "../lib/casa-forte-travel-stack.js";

const defaultAllowedOrigins = (stage: string) =>
  stage === "prod" ? ["https://admin.example.com"] : ["*"];

const synthTemplate = (
  stage = "dev",
  allowedOrigins = defaultAllowedOrigins(stage),
  context: Record<string, unknown> = {}
) => {
  const cacheKey = `${stage}:${allowedOrigins.join(",")}:${JSON.stringify(context)}`;
  const cached = templateCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const app = new cdk.App({ context });
  const stack = new CasaForteTravelStack(app, `CasaForteTravel-${stage}`, {
    stage,
    allowedOrigins,
    env: {
      account: "111111111111",
      region: "us-east-1"
    }
  });

  const template = Template.fromStack(stack);
  templateCache.set(cacheKey, template);

  return template;
};

const templateCache = new Map<string, Template>();

describe("CasaForteTravelStack", () => {
  it("exposes token activation publicly while protecting invitation resends", () => {
    const template = synthTemplate();
    template.hasResourceProperties("AWS::ApiGatewayV2::Route", {
      RouteKey: "POST /auth/activate", AuthorizationType: "NONE"
    });
    template.hasResourceProperties("AWS::ApiGatewayV2::Route", {
      RouteKey: "POST /users/{userId}/activation-email", AuthorizationType: "JWT"
    });
    for (const method of ["GET", "PUT"]) {
      template.hasResourceProperties("AWS::ApiGatewayV2::Route", {
        RouteKey: `${method} /users/{userId}/profile`, AuthorizationType: "JWT"
      });
    }
    template.hasResourceProperties("AWS::ApiGatewayV2::Stage", {
      RouteSettings: { "POST /auth/activate": { ThrottlingBurstLimit: 10, ThrottlingRateLimit: 5 } }
    });
    template.hasResourceProperties("AWS::Lambda::Function", {
      FunctionName: "casa-forte-create-user-dev", Timeout: 45,
      Environment: { Variables: Match.objectLike({ NODE_ENV: "production" }) }
    });
  });

  it("references SMTP credentials through a secret and rejects insecure activation origins", () => {
    const smtpArn = "arn:aws:secretsmanager:us-east-1:111111111111:secret:smtp-config-abcdef";
    const template = synthTemplate("dev", ["https://portal.example.test"], {
      clientActivationBaseUrl: "https://portal.example.test", smtpConfigSecretArn: smtpArn,
      clientIosAppUrl: "https://ios.example.test/install",
      clientAndroidAppUrl: "https://android.example.test/install"
    });
    template.hasResourceProperties("AWS::Lambda::Function", {
      FunctionName: "casa-forte-resend-client-activation-dev",
      Environment: { Variables: Match.objectLike({
        CLIENT_ACTIVATION_BASE_URL: "https://portal.example.test",
        SMTP_CONFIG_SECRET_ID: smtpArn,
        CLIENT_IOS_APP_URL: "https://ios.example.test/install",
        CLIENT_ANDROID_APP_URL: "https://android.example.test/install"
      }) }
    });
    expect(() => synthTemplate("dev", ["*"], { clientActivationBaseUrl: "http://localhost:3333" })).toThrow(/HTTPS/);
    expect(JSON.stringify(template.toJSON())).not.toContain("SMTP_PASSWORD");
  });

  it("creates the single-table DynamoDB model with expected keys and GSIs", () => {
    const template = synthTemplate();

    template.hasResourceProperties("AWS::DynamoDB::Table", {
      BillingMode: "PAY_PER_REQUEST",
      KeySchema: [
        { AttributeName: "PK", KeyType: "HASH" },
        { AttributeName: "SK", KeyType: "RANGE" }
      ],
      TimeToLiveSpecification: {
        AttributeName: "ttl",
        Enabled: true
      },
      PointInTimeRecoverySpecification: {
        PointInTimeRecoveryEnabled: true
      },
      GlobalSecondaryIndexes: Match.arrayWith([
        Match.objectLike({ IndexName: "GSI1" }),
        Match.objectLike({ IndexName: "GSI2" }),
        Match.objectLike({ IndexName: "GSI3" })
      ])
    });
  });

  it("creates private encrypted S3 buckets for documents and admin web", () => {
    const template = synthTemplate();

    template.resourceCountIs("AWS::S3::Bucket", 2);
    template.allResourcesProperties("AWS::S3::Bucket", {
      BucketEncryption: {
        ServerSideEncryptionConfiguration: [
          {
            ServerSideEncryptionByDefault: {
              SSEAlgorithm: "aws:kms",
              KMSMasterKeyID: Match.anyValue()
            }
          }
        ]
      },
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true,
        BlockPublicPolicy: true,
        IgnorePublicAcls: true,
        RestrictPublicBuckets: true
      },
      VersioningConfiguration: {
        Status: "Enabled"
      }
    });
  });

  it("creates a rotating KMS key for storage encryption", () => {
    const template = synthTemplate();

    template.hasResourceProperties("AWS::KMS::Key", {
      EnableKeyRotation: true
    });
  });

  it("creates Cognito groups and a JWT-protected itinerary route", () => {
    const template = synthTemplate();

    template.hasResourceProperties("AWS::Cognito::UserPoolGroup", {
      GroupName: "CLIENT"
    });
    template.hasResourceProperties("AWS::Cognito::UserPoolGroup", {
      GroupName: "SELLER"
    });
    template.hasResourceProperties("AWS::Cognito::UserPoolGroup", {
      GroupName: "ADMIN"
    });

    template.hasResourceProperties("AWS::ApiGatewayV2::Authorizer", {
      AuthorizerType: "JWT",
      IdentitySource: ["$request.header.Authorization"]
    });

    template.hasResourceProperties("AWS::ApiGatewayV2::Route", {
      AuthorizationType: "JWT",
      RouteKey: "POST /trips/{tripId}/itineraries"
    });

    template.hasResourceProperties("AWS::Cognito::UserPoolClient", {
      AllowedOAuthFlows: Match.absent(),
      AllowedOAuthFlowsUserPoolClient: false,
      CallbackURLs: Match.absent()
    });
  });

  it("does not seed a test Cognito user by default", () => {
    const template = synthTemplate();

    template.resourcePropertiesCountIs("Custom::AWS", {
      Create: Match.serializedJson(
        Match.objectLike({
          action: "adminCreateUser"
        })
      )
    }, 0);
  });

  it("can seed a dev test client user when explicitly enabled", () => {
    const template = synthTemplate("dev", ["*"], {
      seedTestUser: true,
      testUserEmail: "cliente.teste@example.com",
      testUserPassword: "InfraFixture#2026"
    });
    const synthesized = JSON.stringify(template.toJSON());

    template.resourceCountIs("Custom::AWS", 3);
    template.hasResourceProperties("AWS::IAM::Policy", {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: Match.arrayWith([
              "cognito-idp:AdminAddUserToGroup",
              "cognito-idp:AdminCreateUser",
              "cognito-idp:AdminSetUserPassword"
            ])
          })
        ])
      }
    });

    expect(synthesized).toContain("cliente.teste@example.com");
    expect(synthesized).toContain("cliente-teste-dev");
    expect(synthesized).toContain("adminCreateUser");
    expect(synthesized).toContain("adminSetUserPassword");
    expect(synthesized).toContain("adminAddUserToGroup");

    template.hasOutput("DevTestClientEmail", {
      Value: "cliente.teste@example.com"
    });
    template.hasOutput("DevTestClientUsername", {
      Value: "cliente-teste-dev"
    });
  });

  it("requires a password matching the dev test user policy", () => {
    expect(() =>
      synthTemplate("dev", ["*"], {
        seedTestUser: true,
        testUserEmail: "cliente.teste@example.com",
        testUserPassword: "fraca"
      })
    ).toThrow("Context testUserPassword must satisfy the Cognito password policy");
  });

  it("rejects test user seeding in production", () => {
    expect(() =>
      synthTemplate("prod", ["https://admin.example.com"], {
        seedTestUser: true,
        testUserEmail: "cliente.teste@example.com",
        testUserPassword: "InfraFixture#2026"
      })
    ).toThrow("Test user seeding is only allowed outside production.");
  });

  it("configures the itinerary Lambda with required environment variables", () => {
    const template = synthTemplate();

    template.hasResourceProperties("AWS::Lambda::Function", {
      FunctionName: "casa-forte-create-itinerary-dev",
      Runtime: "nodejs24.x",
      Architectures: ["arm64"],
      Environment: {
        Variables: {
          TABLE_NAME: Match.anyValue(),
          DOCUMENTS_BUCKET_NAME: Match.anyValue(),
          USER_POOL_ID: Match.anyValue(),
          USER_POOL_CLIENT_ID: Match.anyValue()
        }
      }
    });
  });

  it("creates JWT-protected trips and documents routes", () => {
    const template = synthTemplate();

    for (const routeKey of [
      "GET /trips",
      "GET /users",
      "GET /trips/{tripId}/documents",
      "POST /trips/{tripId}/documents/upload-url",
      "POST /trips/{tripId}/documents/{documentId}/download-url",
      "POST /trips/{tripId}/documents/{documentId}/status",
      "DELETE /trips/{tripId}/documents/{documentId}",
      "GET /integrations/flights/{flightNumber}/status",
      "GET /integrations/airports",
      "GET /integrations/carriers"
    ]) {
      template.hasResourceProperties("AWS::ApiGatewayV2::Route", {
        AuthorizationType: "JWT",
        RouteKey: routeKey
      });
    }
  });

  it("grants the user listing Lambda read access to Cognito groups", () => {
    const template = synthTemplate();

    template.hasResourceProperties("AWS::Lambda::Function", {
      FunctionName: "casa-forte-list-users-dev"
    });
    template.hasResourceProperties("AWS::IAM::Policy", {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: "cognito-idp:ListUsersInGroup"
          })
        ])
      }
    });
  });

  it("creates the FlightAware secret and flight status Lambda", () => {
    const template = synthTemplate();

    template.hasResourceProperties("AWS::SecretsManager::Secret", {
      Name: "casa-forte/dev/flightaware/api-key"
    });

    template.hasResourceProperties("AWS::Lambda::Function", {
      FunctionName: "casa-forte-get-flight-status-dev",
      Runtime: "nodejs24.x",
      Environment: {
        Variables: Match.objectLike({
          FLIGHTAWARE_API_KEY_SECRET_ID: Match.anyValue(),
          FLIGHTAWARE_BASE_URL: "https://aeroapi.flightaware.com/aeroapi/"
        })
      }
    });

    template.hasOutput("FlightAwareApiKeySecretName", {
      Value: Match.anyValue()
    });
  });

  it("creates the Skyscanner secret and search Lambdas", () => {
    const template = synthTemplate();

    template.hasResourceProperties("AWS::SecretsManager::Secret", {
      Name: "casa-forte/dev/skyscanner/api-key"
    });

    for (const functionName of [
      "casa-forte-search-airports-dev",
      "casa-forte-list-carriers-dev"
    ]) {
      template.hasResourceProperties("AWS::Lambda::Function", {
        FunctionName: functionName,
        Runtime: "nodejs24.x",
        Environment: {
          Variables: Match.objectLike({
            SKYSCANNER_API_KEY_SECRET_ID: Match.anyValue(),
            SKYSCANNER_BASE_URL: "https://partners.api.skyscanner.net/apiservices/v3/"
          })
        }
      });
    }

    template.hasOutput("SkyscannerApiKeySecretName", {
      Value: Match.anyValue()
    });
  });

  it("keeps API CORS limited to supported methods and headers", () => {
    const template = synthTemplate();

    template.hasResourceProperties("AWS::ApiGatewayV2::Api", {
      CorsConfiguration: {
        AllowMethods: ["OPTIONS", "GET", "POST", "PUT", "DELETE"],
        AllowHeaders: ["authorization", "content-type", "x-amz-date", "x-amz-security-token"]
      }
    });
  });

  it("configures document upload review and S3 POST support", () => {
    const app = new cdk.App();
    const stack = new CasaForteTravelStack(app, "CasaForteTravel-review", {
      stage: "dev",
      allowedOrigins: ["https://portal.example.com"],
      requireDocumentReview: true,
      env: {
        account: "111111111111",
        region: "us-east-1"
      }
    });
    const template = Template.fromStack(stack);

    template.hasResourceProperties("AWS::Lambda::Function", {
      FunctionName: "casa-forte-update-document-status-dev",
      Environment: {
        Variables: Match.objectLike({
          REQUIRE_DOCUMENT_REVIEW: "true"
        })
      }
    });

    template.hasResourceProperties("AWS::S3::Bucket", {
      CorsConfiguration: {
        CorsRules: Match.arrayWith([
          Match.objectLike({
            AllowedMethods: Match.arrayWith(["POST"])
          })
        ])
      }
    });
  });

  it("configures API access logs and a Lambda error alarm", () => {
    const template = synthTemplate();

    template.hasResourceProperties("AWS::ApiGatewayV2::Stage", {
      AccessLogSettings: {
        DestinationArn: Match.anyValue(),
        Format: Match.stringLikeRegexp("requestId")
      }
    });

    template.hasResourceProperties("AWS::CloudWatch::Alarm", {
      Threshold: 1,
      EvaluationPeriods: 1,
      TreatMissingData: "notBreaching"
    });
  });

  it("rejects wildcard CORS origins in production", () => {
    const app = new cdk.App();

    expect(
      () =>
        new CasaForteTravelStack(app, "CasaForteTravel-prod", {
          stage: "prod",
          allowedOrigins: ["*"],
          env: {
            account: "111111111111",
            region: "us-east-1"
          }
        })
    ).toThrow("Production allowedOrigins must not include wildcard '*'.");
  });

  it("retains stateful resources in production", () => {
    const template = synthTemplate("prod").toJSON();
    const resources = template.Resources as Record<string, { Type: string; DeletionPolicy?: string }>;

    const statefulResources = Object.values(resources).filter((resource) =>
      ["AWS::DynamoDB::Table", "AWS::S3::Bucket"].includes(resource.Type)
    );

    expect(statefulResources).not.toHaveLength(0);
    expect(statefulResources.every((resource) => resource.DeletionPolicy === "Retain")).toBe(true);
  });
});
