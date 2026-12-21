# Timeweb Cloud staging

This deployment is a separate staging environment. It must not replace the Vercel
Production project or reuse its Redis namespace.

## Deployment model

- Timeweb App Platform deploys this repository using the root `Dockerfile`.
- The image is built with Node.js 24 and the repository-pinned pnpm 11.20.0.
- The build runs the existing `pnpm run build` script, including service-worker generation.
- The runtime starts Next.js directly with Node.js. It does not run pnpm or install dependencies on container startup.
- The container listens on `0.0.0.0:3000` and declares `EXPOSE 3000`.
- Use a separate managed Valkey database for staging. Do not connect this environment to Production Redis.

## Create the staging resources

1. In Timeweb Cloud, create a managed Valkey cluster in the same region as the App Platform application. Valkey is Redis-protocol compatible. Version 8.1 is the suggested starting point for this staging environment.
2. Create or select one private network and attach both the Valkey cluster and the App Platform application to it. A public database IP is not required when private connectivity is used.
3. In App Platform, create an application from the GitHub repository and select the dedicated deployment branch `deploy/timeweb-staging` after it has been created from the merged deployment PR.
4. Select Dockerfile as the deployment type, leave the project directory at the repository root, and disable automatic deployment until the first manual staging deployment has been reviewed.
5. Choose a server size appropriate for a Next.js production build and runtime. Review CPU and memory usage in the App Platform dashboard after the initial build and during browser testing; increase resources if they approach their limits.
6. Set the health-check path to `/`. The application home page is used as the HTTP readiness check.
7. Deploy only after the environment variables below have been configured.

Timeweb's Dockerfile deployment requires an `EXPOSE` declaration so App Platform can detect the container port. The platform publishes the application through its HTTPS endpoint.

## Environment variables

Set these in the Timeweb App Platform environment-variable panel:

| Variable | Value |
| --- | --- |
| `TOURNAMENT_TV_REDIS_URL` | Full private Valkey connection URL from Timeweb, including username/password if provided |
| `TOURNAMENT_TV_REDIS_KEY_PREFIX` | `twosevencall:tv:staging` |

Use the connection URL exactly as provided by Timeweb, including its `redis://` or `rediss://` scheme. The application accepts both schemes.

Do not set `VERCEL` or `VERCEL_ENV` on this deployment. The application will use its TCP Redis client and connect to Valkey through `TOURNAMENT_TV_REDIS_URL`.

The key prefix is required to keep staging data separate from Production and local development. Do not reuse the Production prefix.

The container sets `NODE_ENV=production`, `PORT=3000`, `HOSTNAME=0.0.0.0`, and `NEXT_TELEMETRY_DISABLED=1` itself. Build-time dependency installation runs with `CI=true`.

## First-deployment verification

After deployment, verify:

1. The deployment log shows the production build completing and the Next.js server becoming ready.
2. The public application URL returns HTTP 200.
3. The application can create a tournament TV stream using the managed Valkey connection.
4. A separate browser context can view the TV stream.
5. A phone can connect to the mobile remote and submit a command.
6. Two organizer tabs cannot both publish, and control can be transferred after the active lease expires.
7. Reconnect, manager reload, and terminal tournament behavior work as expected.

A successful page response alone does not prove that Redis-backed TV and remote features are working.

## Official Timeweb documentation

- [Deploy from Dockerfile](https://timeweb.cloud/docs/apps/deploying-with-dockerfile)
- [Create a managed database cluster](https://timeweb.cloud/docs/dbaas/dbaas-create)
- [Connect to Valkey](https://timeweb.cloud/docs/dbaas/valkey/connect-to-database)
