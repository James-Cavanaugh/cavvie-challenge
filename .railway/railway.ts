import { bucket, defineRailway, github, postgres, preserve, project, service } from "railway/iac";

// The Railway project. `railway config plan` previews a change to this file and `railway config apply` makes it.
// Pushing to main deploys the app, but never applies this file.
export default defineRailway(() => {
  const Postgres = postgres("Postgres", { region: "sfo", volume: { alerts: { usage: { "100": {}, "80": {}, "95": {} } }, allowOnlineResize: true, region: "sfo", sizeMB: 5000 } });
  Postgres.deploy = { multiRegionConfig: { sfo: { numReplicas: 1 } } };
  Postgres.networking = { privateNetworkEndpoint: "postgres" };

  // Photos and backups. The app's own disk is wiped on every deploy.
  const appPhotos = bucket("app-photos", { region: "sjc" });

  const web = service("web", {
    source: github("James-Cavanaugh/cavvie-challenge", { branch: "main" }),
    build: { builder: "DOCKERFILE", dockerfilePath: "Dockerfile" },
    healthcheck: "/api/health",
    healthcheckTimeout: 120,
    // One copy only: live updates and rate limits live in that one process.
    replicas: { sfo: 1 },
    env: {
      FLASK_SQLALCHEMY_DATABASE_URI: "${{Postgres.DATABASE_URL}}",
      FLASK_S3_BUCKET: "${{app-photos.BUCKET}}",
      FLASK_S3_ENDPOINT_URL: "${{app-photos.ENDPOINT}}",
      FLASK_S3_REGION: "${{app-photos.REGION}}",
      FLASK_S3_ACCESS_KEY_ID: "${{app-photos.ACCESS_KEY_ID}}",
      FLASK_S3_SECRET_ACCESS_KEY: "${{app-photos.SECRET_ACCESS_KEY}}",
      FLASK_VAPID_SUBJECT: "https://${{RAILWAY_PUBLIC_DOMAIN}}",
      FLASK_SESSION_COOKIE_SECURE: "true",
      FLASK_REMEMBER_COOKIE_SECURE: "true",
      FLASK_PROXY_FIX: "1",
      FLASK_CLIENT_IP_HEADER: "X-Real-IP",
      PORT: "8000",
      // Secrets are set in Railway. preserve() keeps them out of this file.
      FLASK_SECRET_KEY: preserve(),
      FLASK_VAPID_PUBLIC_KEY: preserve(),
      FLASK_VAPID_PRIVATE_KEY: preserve(),
    },
  });

  return project("cavvie-challenge", {
    variables: { managed: true },
    resources: [web, Postgres, appPhotos],
  });
});
