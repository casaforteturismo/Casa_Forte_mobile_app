import * as path from "node:path";
import * as cdk from "aws-cdk-lib";
import { Duration, RemovalPolicy, Stack, type StackProps } from "aws-cdk-lib";
import * as apigatewayv2 from "aws-cdk-lib/aws-apigatewayv2";
import * as authorizers from "aws-cdk-lib/aws-apigatewayv2-authorizers";
import * as integrations from "aws-cdk-lib/aws-apigatewayv2-integrations";
import * as cloudwatch from "aws-cdk-lib/aws-cloudwatch";
import * as cognito from "aws-cdk-lib/aws-cognito";
import * as customResources from "aws-cdk-lib/custom-resources";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as iam from "aws-cdk-lib/aws-iam";
import * as kms from "aws-cdk-lib/aws-kms";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as nodeLambda from "aws-cdk-lib/aws-lambda-nodejs";
import * as logs from "aws-cdk-lib/aws-logs";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as secretsmanager from "aws-cdk-lib/aws-secretsmanager";
import { Construct } from "constructs";

const repositoryRoot = path.resolve(process.cwd(), "..");
const testPasswordPattern = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{12,}$/;

const isContextEnabled = (scope: Construct, key: string) => {
  const value = scope.node.tryGetContext(key);
  return value === true || value === "true";
};

const getContextString = (scope: Construct, key: string) => {
  const value = scope.node.tryGetContext(key);
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
};

export type CasaForteTravelStackProps = StackProps & {
  stage: string;
  allowedOrigins: string[];
  requireDocumentReview?: boolean;
};

export class CasaForteTravelStack extends Stack {
  constructor(scope: Construct, id: string, props: CasaForteTravelStackProps) {
    super(scope, id, props);

    const isProd = props.stage === "prod";
    const removalPolicy = isProd ? RemovalPolicy.RETAIN : RemovalPolicy.DESTROY;

    if (isProd && props.allowedOrigins.includes("*")) {
      throw new Error("Production allowedOrigins must not include wildcard '*'.");
    }

    const storageKey = new kms.Key(this, "StorageKey", {
      alias: `alias/casa-forte-travel-storage-${props.stage}`,
      enableKeyRotation: true,
      removalPolicy
    });

    const table = new dynamodb.Table(this, "TravelPlatformTable", {
      tableName: `casa-forte-travel-${props.stage}`,
      partitionKey: { name: "PK", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "SK", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      encryption: dynamodb.TableEncryption.AWS_MANAGED,
      pointInTimeRecoverySpecification: {
        pointInTimeRecoveryEnabled: true
      },
      deletionProtection: isProd,
      timeToLiveAttribute: "ttl",
      removalPolicy
    });

    table.addGlobalSecondaryIndex({
      indexName: "GSI1",
      partitionKey: { name: "GSI1PK", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "GSI1SK", type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL
    });

    table.addGlobalSecondaryIndex({
      indexName: "GSI2",
      partitionKey: { name: "GSI2PK", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "GSI2SK", type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL
    });

    table.addGlobalSecondaryIndex({
      indexName: "GSI3",
      partitionKey: { name: "GSI3PK", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "GSI3SK", type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL
    });

    const documentsBucket = new s3.Bucket(this, "DocumentsBucket", {
      bucketName: `casa-forte-travel-documents-${props.stage}-${this.account}-${this.region}`,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.KMS,
      encryptionKey: storageKey,
      enforceSSL: true,
      versioned: true,
      removalPolicy,
      autoDeleteObjects: !isProd,
      cors: [
        {
          allowedMethods: [
            s3.HttpMethods.GET,
            s3.HttpMethods.HEAD,
            s3.HttpMethods.PUT,
            s3.HttpMethods.POST
          ],
          allowedOrigins: props.allowedOrigins,
          allowedHeaders: ["*"],
          exposedHeaders: ["ETag"]
        }
      ],
      lifecycleRules: [
        {
          id: "AbortIncompleteMultipartUploads",
          abortIncompleteMultipartUploadAfter: Duration.days(1)
        },
        {
          id: "ExpireNonCurrentDocumentVersions",
          noncurrentVersionExpiration: Duration.days(90)
        }
      ]
    });

    const adminWebBucket = new s3.Bucket(this, "AdminWebBucket", {
      bucketName: `casa-forte-travel-admin-${props.stage}-${this.account}-${this.region}`,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.KMS,
      encryptionKey: storageKey,
      enforceSSL: true,
      versioned: true,
      removalPolicy,
      autoDeleteObjects: !isProd
    });

    const flightAwareApiKeySecret = new secretsmanager.Secret(this, "FlightAwareApiKeySecret", {
      secretName: `casa-forte/${props.stage}/flightaware/api-key`,
      description: `API key da FlightAware AeroAPI para o ambiente ${props.stage}. Atualize este valor apos o deploy.`,
      encryptionKey: storageKey,
      generateSecretString: {
        passwordLength: 32,
        excludePunctuation: true
      },
      removalPolicy
    });

    const skyscannerApiKeySecret = new secretsmanager.Secret(this, "SkyscannerApiKeySecret", {
      secretName: `casa-forte/${props.stage}/skyscanner/api-key`,
      description: `API key da Skyscanner API para o ambiente ${props.stage}. Atualize este valor apos o deploy.`,
      encryptionKey: storageKey,
      generateSecretString: {
        passwordLength: 32,
        excludePunctuation: true
      },
      removalPolicy
    });

    const userPool = new cognito.UserPool(this, "UserPool", {
      userPoolName: `casa-forte-travel-${props.stage}`,
      selfSignUpEnabled: false,
      signInAliases: {
        email: true,
        username: true
      },
      standardAttributes: {
        email: {
          required: true,
          mutable: true
        },
        fullname: {
          required: false,
          mutable: true
        }
      },
      passwordPolicy: {
        minLength: 12,
        requireDigits: true,
        requireLowercase: true,
        requireSymbols: true,
        requireUppercase: true
      },
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
      mfa: isProd ? cognito.Mfa.REQUIRED : cognito.Mfa.OPTIONAL,
      mfaSecondFactor: {
        sms: false,
        otp: true
      },
      removalPolicy
    });

    const userPoolClient = new cognito.UserPoolClient(this, "MobileUserPoolClient", {
      userPool,
      userPoolClientName: `casa-forte-travel-mobile-${props.stage}`,
      authFlows: {
        userSrp: true,
        userPassword: true
      },
      disableOAuth: true,
      preventUserExistenceErrors: true,
      accessTokenValidity: Duration.minutes(60),
      idTokenValidity: Duration.minutes(60),
      refreshTokenValidity: Duration.days(30)
    });

    const clientGroup = new cognito.CfnUserPoolGroup(this, "ClientGroup", {
      userPoolId: userPool.userPoolId,
      groupName: "CLIENT",
      description: "Clientes que visualizam as proprias viagens e roteiros.",
      precedence: 30
    });

    new cognito.CfnUserPoolGroup(this, "SellerGroup", {
      userPoolId: userPool.userPoolId,
      groupName: "SELLER",
      description: "Vendedores que gerenciam a propria carteira de clientes.",
      precedence: 20
    });

    new cognito.CfnUserPoolGroup(this, "AdminGroup", {
      userPoolId: userPool.userPoolId,
      groupName: "ADMIN",
      description: "Administradores com acesso total ao sistema.",
      precedence: 10
    });

    const shouldSeedTestUser = isContextEnabled(this, "seedTestUser");

    if (shouldSeedTestUser) {
      if (isProd) {
        throw new Error("Test user seeding is only allowed outside production.");
      }

      const testUserEmail =
        getContextString(this, "testUserEmail") ?? `cliente.teste+${props.stage}@example.com`;
      const testUserPassword = getContextString(this, "testUserPassword");

      if (!testUserPassword || !testPasswordPattern.test(testUserPassword)) {
        throw new Error(
          "Context testUserPassword must satisfy the Cognito password policy: at least 12 characters with uppercase, lowercase, digit and symbol."
        );
      }

      this.createDevTestClientUser({
        stage: props.stage,
        userPool,
        clientGroup,
        username: `cliente-teste-${props.stage}`,
        email: testUserEmail,
        password: testUserPassword,
        removalPolicy
      });
    }

    const backendEnvironment = {
      TABLE_NAME: table.tableName,
      DOCUMENTS_BUCKET_NAME: documentsBucket.bucketName,
      USER_POOL_ID: userPool.userPoolId,
      USER_POOL_CLIENT_ID: userPoolClient.userPoolClientId,
      REQUIRE_DOCUMENT_REVIEW: String(props.requireDocumentReview ?? false)
    };
    const backendDepsLockFilePath = path.join(
      repositoryRoot,
      "backend/itinerary-service/package-lock.json"
    );
    const backendHandlersPath = path.join(
      repositoryRoot,
      "backend/itinerary-service/src/handlers"
    );

    const createBackendFunction = (
      constructId: string,
      functionName: string,
      handlerFileName: string,
      extraEnvironment: Record<string, string> = {}
    ) => {
      const logGroup = new logs.LogGroup(this, `${constructId}LogGroup`, {
        logGroupName: `/aws/lambda/${functionName}`,
        retention: logs.RetentionDays.ONE_MONTH,
        removalPolicy
      });

      const fn = new nodeLambda.NodejsFunction(this, constructId, {
        functionName,
        entry: path.join(backendHandlersPath, handlerFileName),
        depsLockFilePath: backendDepsLockFilePath,
        handler: "handler",
        runtime: lambda.Runtime.NODEJS_24_X,
        architecture: lambda.Architecture.ARM_64,
        memorySize: 256,
        timeout: Duration.seconds(12),
        logGroup,
        environment: {
          ...backendEnvironment,
          ...extraEnvironment
        },
        bundling: {
          target: "node20",
          sourceMap: true,
          minify: true,
          externalModules: []
        }
      });

      new cloudwatch.Alarm(this, `${constructId}ErrorsAlarm`, {
        metric: fn.metricErrors({
          period: Duration.minutes(5)
        }),
        threshold: 1,
        evaluationPeriods: 1,
        datapointsToAlarm: 1,
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
        alarmDescription: `Alerta quando a Lambda ${functionName} registra erros.`
      });

      return fn;
    };

    const createItineraryFunction = createBackendFunction(
      "CreateItineraryFunction",
      `casa-forte-create-itinerary-${props.stage}`,
      "createItinerary.ts"
    );

    const listTripsFunction = createBackendFunction(
      "ListTripsFunction",
      `casa-forte-list-trips-${props.stage}`,
      "listTrips.ts"
    );

    const upsertTripFunction = createBackendFunction(
      "UpsertTripFunction",
      `casa-forte-upsert-trip-${props.stage}`,
      "upsertTrip.ts"
    );

    const activationBaseUrl = getContextString(this, "clientActivationBaseUrl");
    if (activationBaseUrl) {
      const parsed = new URL(activationBaseUrl);
      if (parsed.protocol !== "https:" || parsed.origin !== activationBaseUrl || parsed.username || parsed.password) {
        throw new Error("clientActivationBaseUrl must be an HTTPS origin without credentials or a path.");
      }
    }
    const smtpSecretArn = getContextString(this, "smtpConfigSecretArn");
    const smtpSecret = smtpSecretArn
      ? secretsmanager.Secret.fromSecretCompleteArn(this, "SmtpConfigurationSecret", smtpSecretArn)
      : undefined;
    const invitationEnvironment = {
      NODE_ENV: "production",
      CLIENT_ACTIVATION_BASE_URL: activationBaseUrl ?? "",
      CLIENT_IOS_APP_URL: getContextString(this, "clientIosAppUrl") ?? "",
      CLIENT_ANDROID_APP_URL: getContextString(this, "clientAndroidAppUrl") ?? "",
      SMTP_CONFIG_SECRET_ID: smtpSecretArn ?? ""
    };
    const createUserFunction = createBackendFunction(
      "CreateUserFunction",
      `casa-forte-create-user-${props.stage}`,
      "createUser.ts",
      invitationEnvironment
    );
    (createUserFunction.node.defaultChild as lambda.CfnFunction).addPropertyOverride("Timeout", 45);

    const activateClientFunction = createBackendFunction(
      "ActivateClientFunction", `casa-forte-activate-client-${props.stage}`, "activateClient.ts",
      { NODE_ENV: "production" }
    );
    const resendClientActivationFunction = createBackendFunction(
      "ResendClientActivationFunction", `casa-forte-resend-client-activation-${props.stage}`,
      "resendClientActivation.ts", invitationEnvironment
    );
    (resendClientActivationFunction.node.defaultChild as lambda.CfnFunction).addPropertyOverride("Timeout", 45);
    smtpSecret?.grantRead(createUserFunction);
    smtpSecret?.grantRead(resendClientActivationFunction);

    const listUsersFunction = createBackendFunction(
      "ListUsersFunction",
      `casa-forte-list-users-${props.stage}`,
      "listUsers.ts"
    );

    const clientProfileFunction = createBackendFunction(
      "ClientProfileFunction",
      `casa-forte-client-profile-${props.stage}`,
      "clientProfile.ts"
    );

    const listTripDocumentsFunction = createBackendFunction(
      "ListTripDocumentsFunction",
      `casa-forte-list-trip-documents-${props.stage}`,
      "listTripDocuments.ts"
    );

    const createDocumentUploadUrlFunction = createBackendFunction(
      "CreateDocumentUploadUrlFunction",
      `casa-forte-create-document-upload-url-${props.stage}`,
      "createDocumentUploadUrl.ts"
    );

    const createDocumentDownloadUrlFunction = createBackendFunction(
      "CreateDocumentDownloadUrlFunction",
      `casa-forte-create-document-download-url-${props.stage}`,
      "createDocumentDownloadUrl.ts"
    );

    const updateDocumentStatusFunction = createBackendFunction(
      "UpdateDocumentStatusFunction",
      `casa-forte-update-document-status-${props.stage}`,
      "updateDocumentStatus.ts"
    );

    const updateTripTravelDetailsFunction = createBackendFunction(
      "UpdateTripTravelDetailsFunction",
      `casa-forte-update-trip-travel-details-${props.stage}`,
      "updateTripTravelDetails.ts"
    );

    const deleteTripDocumentFunction = createBackendFunction(
      "DeleteTripDocumentFunction",
      `casa-forte-delete-trip-document-${props.stage}`,
      "deleteTripDocument.ts"
    );

    const getFlightStatusFunction = createBackendFunction(
      "GetFlightStatusFunction",
      `casa-forte-get-flight-status-${props.stage}`,
      "getFlightStatus.ts",
      {
        FLIGHTAWARE_API_KEY_SECRET_ID: flightAwareApiKeySecret.secretArn,
        FLIGHTAWARE_BASE_URL: "https://aeroapi.flightaware.com/aeroapi/"
      }
    );

    const searchAirportsFunction = createBackendFunction(
      "SearchAirportsFunction",
      `casa-forte-search-airports-${props.stage}`,
      "searchAirports.ts",
      {
        SKYSCANNER_API_KEY_SECRET_ID: skyscannerApiKeySecret.secretArn,
        SKYSCANNER_BASE_URL: "https://partners.api.skyscanner.net/apiservices/v3/"
      }
    );

    const listCarriersFunction = createBackendFunction(
      "ListCarriersFunction",
      `casa-forte-list-carriers-${props.stage}`,
      "listCarriers.ts",
      {
        SKYSCANNER_API_KEY_SECRET_ID: skyscannerApiKeySecret.secretArn,
        SKYSCANNER_BASE_URL: "https://partners.api.skyscanner.net/apiservices/v3/"
      }
    );

    createItineraryFunction.addToRolePolicy(
      new iam.PolicyStatement({
        actions: [
          "dynamodb:GetItem",
          "dynamodb:BatchGetItem",
          "dynamodb:PutItem",
          "dynamodb:UpdateItem",
          "dynamodb:TransactWriteItems",
          "dynamodb:DescribeTable"
        ],
        resources: [table.tableArn]
      })
    );

    listTripsFunction.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["dynamodb:Query", "dynamodb:Scan"],
        resources: [table.tableArn, `${table.tableArn}/index/*`]
      })
    );

    upsertTripFunction.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["dynamodb:GetItem", "dynamodb:PutItem"],
        resources: [table.tableArn]
      })
    );
    upsertTripFunction.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["dynamodb:Query"],
        resources: [`${table.tableArn}/index/GSI1`]
      })
    );

    createUserFunction.addToRolePolicy(
      new iam.PolicyStatement({
        actions: [
          "cognito-idp:AdminAddUserToGroup",
          "cognito-idp:AdminCreateUser",
          "cognito-idp:AdminDeleteUser",
          "cognito-idp:AdminSetUserPassword"
        ],
        resources: [userPool.userPoolArn]
      })
    );

    createUserFunction.addToRolePolicy(new iam.PolicyStatement({
      actions: ["dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:DeleteItem"], resources: [table.tableArn]
    }));
    for (const fn of [activateClientFunction, resendClientActivationFunction]) {
      fn.addToRolePolicy(new iam.PolicyStatement({
        actions: ["dynamodb:GetItem", "dynamodb:UpdateItem"], resources: [table.tableArn]
      }));
      fn.addToRolePolicy(new iam.PolicyStatement({
        actions: ["cognito-idp:AdminGetUser", "cognito-idp:AdminListGroupsForUser"], resources: [userPool.userPoolArn]
      }));
    }
    activateClientFunction.addToRolePolicy(new iam.PolicyStatement({
      actions: ["cognito-idp:AdminSetUserPassword", "cognito-idp:AdminUpdateUserAttributes", "cognito-idp:ListUsers"], resources: [userPool.userPoolArn]
    }));

    listUsersFunction.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["cognito-idp:ListUsersInGroup"],
        resources: [userPool.userPoolArn]
      })
    );

    clientProfileFunction.addToRolePolicy(new iam.PolicyStatement({
      actions: ["cognito-idp:ListUsers", "cognito-idp:AdminListGroupsForUser"],
      resources: [userPool.userPoolArn]
    }));
    clientProfileFunction.addToRolePolicy(new iam.PolicyStatement({
      actions: ["dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:ConditionCheckItem"],
      resources: [table.tableArn],
      conditions: { "ForAllValues:StringLike": { "dynamodb:LeadingKeys": ["USER#*"] } }
    }));

    listTripDocumentsFunction.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["dynamodb:GetItem", "dynamodb:Query"],
        resources: [table.tableArn]
      })
    );

    createDocumentUploadUrlFunction.addToRolePolicy(
      new iam.PolicyStatement({
        actions: [
          "dynamodb:GetItem",
          "dynamodb:PutItem",
          "dynamodb:UpdateItem",
          "dynamodb:TransactWriteItems"
        ],
        resources: [table.tableArn]
      })
    );

    createDocumentDownloadUrlFunction.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["dynamodb:GetItem"],
        resources: [table.tableArn]
      })
    );

    updateDocumentStatusFunction.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["dynamodb:GetItem", "dynamodb:TransactWriteItems"],
        resources: [table.tableArn]
      })
    );

    updateTripTravelDetailsFunction.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["dynamodb:GetItem", "dynamodb:UpdateItem"],
        resources: [table.tableArn]
      })
    );

    deleteTripDocumentFunction.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["dynamodb:GetItem", "dynamodb:DeleteItem", "dynamodb:PutItem"],
        resources: [table.tableArn]
      })
    );

    documentsBucket.grantPut(createDocumentUploadUrlFunction);
    documentsBucket.grantRead(createDocumentDownloadUrlFunction);
    documentsBucket.grantRead(updateDocumentStatusFunction);
    documentsBucket.grantDelete(deleteTripDocumentFunction);
    flightAwareApiKeySecret.grantRead(getFlightStatusFunction);
    skyscannerApiKeySecret.grantRead(searchAirportsFunction);
    skyscannerApiKeySecret.grantRead(listCarriersFunction);

    const api = new apigatewayv2.HttpApi(this, "TravelHttpApi", {
      apiName: `casa-forte-travel-api-${props.stage}`,
      corsPreflight: {
        allowOrigins: props.allowedOrigins,
        allowMethods: [
          apigatewayv2.CorsHttpMethod.OPTIONS,
          apigatewayv2.CorsHttpMethod.GET,
          apigatewayv2.CorsHttpMethod.POST,
          apigatewayv2.CorsHttpMethod.PUT,
          apigatewayv2.CorsHttpMethod.DELETE
        ],
        allowHeaders: [
          "authorization",
          "content-type",
          "x-amz-date",
          "x-amz-security-token"
        ],
        maxAge: Duration.days(1)
      }
    });

    const apiAccessLogGroup = new logs.LogGroup(this, "TravelHttpApiAccessLogGroup", {
      logGroupName: `/aws/apigateway/casa-forte-travel-api-${props.stage}`,
      retention: logs.RetentionDays.ONE_MONTH,
      removalPolicy
    });

    new logs.CfnResourcePolicy(this, "TravelHttpApiAccessLogsResourcePolicy", {
      policyName: `casa-forte-travel-api-access-logs-${props.stage}`,
      policyDocument: JSON.stringify({
        Version: "2012-10-17",
        Statement: [
          {
            Effect: "Allow",
            Principal: {
              Service: "apigateway.amazonaws.com"
            },
            Action: ["logs:CreateLogStream", "logs:PutLogEvents"],
            Resource: `${apiAccessLogGroup.logGroupArn}:*`
          }
        ]
      })
    });

    const defaultStage = api.defaultStage?.node.defaultChild as
      | apigatewayv2.CfnStage
      | undefined;

    if (defaultStage) {
      defaultStage.routeSettings = {
        "POST /auth/activate": { ThrottlingBurstLimit: 10, ThrottlingRateLimit: 5 }
      };
      defaultStage.accessLogSettings = {
        destinationArn: apiAccessLogGroup.logGroupArn,
        format: JSON.stringify({
          requestId: "$context.requestId",
          sourceIp: "$context.identity.sourceIp",
          requestTime: "$context.requestTime",
          httpMethod: "$context.httpMethod",
          routeKey: "$context.routeKey",
          status: "$context.status",
          protocol: "$context.protocol",
          responseLength: "$context.responseLength",
          integrationError: "$context.integrationErrorMessage"
        })
      };
    }

    const jwtAuthorizer = new authorizers.HttpJwtAuthorizer(
      "CognitoJwtAuthorizer",
      `https://cognito-idp.${this.region}.amazonaws.com/${userPool.userPoolId}`,
      {
        jwtAudience: [userPoolClient.userPoolClientId]
      }
    );

    const addJwtRoute = (
      integrationId: string,
      routePath: string,
      methods: apigatewayv2.HttpMethod[],
      handler: lambda.IFunction
    ) => {
      api.addRoutes({
        path: routePath,
        methods,
        integration: new integrations.HttpLambdaIntegration(integrationId, handler),
        authorizer: jwtAuthorizer
      });
    };

    addJwtRoute(
      "ListTripsIntegration",
      "/trips",
      [apigatewayv2.HttpMethod.GET],
      listTripsFunction
    );

    addJwtRoute(
      "UpsertTripIntegration",
      "/trips",
      [apigatewayv2.HttpMethod.POST],
      upsertTripFunction
    );

    addJwtRoute(
      "CreateUserIntegration",
      "/users",
      [apigatewayv2.HttpMethod.POST],
      createUserFunction
    );

    addJwtRoute(
      "ListUsersIntegration",
      "/users",
      [apigatewayv2.HttpMethod.GET],
      listUsersFunction
    );
    addJwtRoute(
      "ResendClientActivationIntegration", "/users/{userId}/activation-email",
      [apigatewayv2.HttpMethod.POST], resendClientActivationFunction
    );
    addJwtRoute(
      "ClientProfileIntegration", "/users/{userId}/profile",
      [apigatewayv2.HttpMethod.GET, apigatewayv2.HttpMethod.PUT], clientProfileFunction
    );
    api.addRoutes({
      path: "/auth/activate", methods: [apigatewayv2.HttpMethod.POST],
      integration: new integrations.HttpLambdaIntegration("ActivateClientIntegration", activateClientFunction)
    });

    addJwtRoute(
      "ListTripDocumentsIntegration",
      "/trips/{tripId}/documents",
      [apigatewayv2.HttpMethod.GET],
      listTripDocumentsFunction
    );

    addJwtRoute(
      "CreateDocumentUploadUrlIntegration",
      "/trips/{tripId}/documents/upload-url",
      [apigatewayv2.HttpMethod.POST],
      createDocumentUploadUrlFunction
    );

    addJwtRoute(
      "CreateDocumentDownloadUrlIntegration",
      "/trips/{tripId}/documents/{documentId}/download-url",
      [apigatewayv2.HttpMethod.POST],
      createDocumentDownloadUrlFunction
    );

    addJwtRoute(
      "UpdateDocumentStatusIntegration",
      "/trips/{tripId}/documents/{documentId}/status",
      [apigatewayv2.HttpMethod.POST],
      updateDocumentStatusFunction
    );

    addJwtRoute(
      "UpdateTripTravelDetailsIntegration",
      "/trips/{tripId}/documents/{documentId}/extracted-details",
      [apigatewayv2.HttpMethod.POST],
      updateTripTravelDetailsFunction
    );

    addJwtRoute(
      "DeleteTripDocumentIntegration",
      "/trips/{tripId}/documents/{documentId}",
      [apigatewayv2.HttpMethod.DELETE],
      deleteTripDocumentFunction
    );

    addJwtRoute(
      "GetFlightStatusIntegration",
      "/integrations/flights/{flightNumber}/status",
      [apigatewayv2.HttpMethod.GET],
      getFlightStatusFunction
    );

    addJwtRoute(
      "SearchAirportsIntegration",
      "/integrations/airports",
      [apigatewayv2.HttpMethod.GET],
      searchAirportsFunction
    );

    addJwtRoute(
      "ListCarriersIntegration",
      "/integrations/carriers",
      [apigatewayv2.HttpMethod.GET],
      listCarriersFunction
    );

    api.addRoutes({
      path: "/trips/{tripId}/itineraries",
      methods: [apigatewayv2.HttpMethod.POST],
      integration: new integrations.HttpLambdaIntegration(
        "CreateItineraryIntegration",
        createItineraryFunction
      ),
      authorizer: jwtAuthorizer
    });

    new cdk.CfnOutput(this, "ApiBaseUrl", {
      value: api.apiEndpoint,
      description: "Base URL do API Gateway HTTP API."
    });

    new cdk.CfnOutput(this, "CognitoUserPoolId", {
      value: userPool.userPoolId,
      description: "Amazon Cognito User Pool ID."
    });

    new cdk.CfnOutput(this, "CognitoUserPoolClientId", {
      value: userPoolClient.userPoolClientId,
      description: "Amazon Cognito App Client ID usado pelo mobile."
    });

    new cdk.CfnOutput(this, "DynamoTableName", {
      value: table.tableName,
      description: "Nome da tabela DynamoDB single-table."
    });

    new cdk.CfnOutput(this, "DocumentsBucketName", {
      value: documentsBucket.bucketName,
      description: "Bucket privado para PDFs, vouchers e documentos."
    });

    new cdk.CfnOutput(this, "AdminWebBucketName", {
      value: adminWebBucket.bucketName,
      description: "Bucket privado para a interface web/admin."
    });

    new cdk.CfnOutput(this, "FlightAwareApiKeySecretName", {
      value: flightAwareApiKeySecret.secretName,
      description: "Nome do secret que armazena a API key da FlightAware AeroAPI."
    });

    new cdk.CfnOutput(this, "SkyscannerApiKeySecretName", {
      value: skyscannerApiKeySecret.secretName,
      description: "Nome do secret que armazena a API key da Skyscanner API."
    });
  }

  private createDevTestClientUser({
    stage,
    userPool,
    clientGroup,
    username,
    email,
    password,
    removalPolicy
  }: {
    stage: string;
    userPool: cognito.UserPool;
    clientGroup: cognito.CfnUserPoolGroup;
    username: string;
    email: string;
    password: string;
    removalPolicy: RemovalPolicy;
  }) {
    const customResourcePolicy = customResources.AwsCustomResourcePolicy.fromStatements([
      new iam.PolicyStatement({
        actions: [
          "cognito-idp:AdminAddUserToGroup",
          "cognito-idp:AdminCreateUser",
          "cognito-idp:AdminDeleteUser",
          "cognito-idp:AdminRemoveUserFromGroup",
          "cognito-idp:AdminSetUserPassword"
        ],
        resources: [userPool.userPoolArn]
      })
    ]);

    const userPhysicalId = `casa-forte-dev-test-client-${stage}-${username}-${email}`;
    const sdkService = "cognito-identity-provider";

    const createUser = new customResources.AwsCustomResource(this, "DevTestClientUser", {
      onCreate: {
        service: sdkService,
        action: "adminCreateUser",
        parameters: {
          UserPoolId: userPool.userPoolId,
          Username: username,
          MessageAction: "SUPPRESS",
          TemporaryPassword: password,
          UserAttributes: [
            { Name: "email", Value: email },
            { Name: "email_verified", Value: "true" },
            { Name: "name", Value: "Cliente Teste" }
          ]
        },
        physicalResourceId: customResources.PhysicalResourceId.of(userPhysicalId),
        ignoreErrorCodesMatching: "UsernameExistsException"
      },
      onDelete: {
        service: sdkService,
        action: "adminDeleteUser",
        parameters: {
          UserPoolId: userPool.userPoolId,
          Username: username
        },
        ignoreErrorCodesMatching: "UserNotFoundException"
      },
      installLatestAwsSdk: false,
      policy: customResourcePolicy,
      removalPolicy
    });

    const setPermanentPassword = new customResources.AwsCustomResource(
      this,
      "DevTestClientUserPassword",
      {
        onCreate: {
          service: sdkService,
          action: "adminSetUserPassword",
          parameters: {
            UserPoolId: userPool.userPoolId,
            Username: username,
            Password: password,
            Permanent: true
          },
          physicalResourceId: customResources.PhysicalResourceId.of(`${userPhysicalId}-password`)
        },
        onUpdate: {
          service: sdkService,
          action: "adminSetUserPassword",
          parameters: {
            UserPoolId: userPool.userPoolId,
            Username: username,
            Password: password,
            Permanent: true
          },
          physicalResourceId: customResources.PhysicalResourceId.of(`${userPhysicalId}-password`)
        },
        installLatestAwsSdk: false,
        policy: customResourcePolicy,
        removalPolicy
      }
    );
    setPermanentPassword.node.addDependency(createUser);

    const addToClientGroup = new customResources.AwsCustomResource(
      this,
      "DevTestClientUserGroup",
      {
        onCreate: {
          service: sdkService,
          action: "adminAddUserToGroup",
          parameters: {
            UserPoolId: userPool.userPoolId,
            Username: username,
            GroupName: "CLIENT"
          },
          physicalResourceId: customResources.PhysicalResourceId.of(`${userPhysicalId}-client-group`),
          ignoreErrorCodesMatching: "ResourceNotFoundException"
        },
        onUpdate: {
          service: sdkService,
          action: "adminAddUserToGroup",
          parameters: {
            UserPoolId: userPool.userPoolId,
            Username: username,
            GroupName: "CLIENT"
          },
          physicalResourceId: customResources.PhysicalResourceId.of(`${userPhysicalId}-client-group`),
          ignoreErrorCodesMatching: "ResourceNotFoundException"
        },
        onDelete: {
          service: sdkService,
          action: "adminRemoveUserFromGroup",
          parameters: {
            UserPoolId: userPool.userPoolId,
            Username: username,
            GroupName: "CLIENT"
          },
          ignoreErrorCodesMatching: "ResourceNotFoundException|UserNotFoundException"
        },
        installLatestAwsSdk: false,
        policy: customResourcePolicy,
        removalPolicy
      }
    );
    addToClientGroup.node.addDependency(setPermanentPassword);
    addToClientGroup.node.addDependency(clientGroup);

    new cdk.CfnOutput(this, "DevTestClientEmail", {
      value: email,
      description: "E-mail do usuario de teste CLIENT criado no ambiente dev."
    });

    new cdk.CfnOutput(this, "DevTestClientUsername", {
      value: username,
      description: "Username interno do usuario de teste CLIENT criado no ambiente dev."
    });
  }
}
