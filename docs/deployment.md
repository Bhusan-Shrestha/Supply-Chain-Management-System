# Free deployment

Frontend on Vercel, API on Render, Postgres on Neon, MongoDB on Atlas, Redis on Upstash, files on
Backblaze B2, email on Resend, DNS on Cloudflare. Pick the Singapore region everywhere it is offered.

## Steps

1. **Neon**: create a project, copy the pooled connection string. The backend creates the tables on
   its first start. To do it yourself instead, paste the files in `backend/migrations` (001, 002, 003, in order)
   into the Neon SQL Editor.
2. **MongoDB Atlas**: create an M0 cluster and a database user. Under Network Access allow
   `0.0.0.0/0` (Render free has no fixed IP), so use a long random password.
3. **Backblaze B2**: create a **private** bucket, then an application key with Read and Write on it.
4. **Resend**: verify your domain and create an API key. Without a verified domain, new
   organizations cannot receive the verification code.
5. **Upstash**: create a Redis database and copy the `rediss://` URL into `REDIS_URL`. Optional:
   without it, login limits are counted in memory and reset when Render sleeps.
6. **Google sign-in** (optional): Google Cloud > Credentials > OAuth client ID, type Web. Add your
   Vercel address under Authorized JavaScript origins, and put the client ID in `GOOGLE_CLIENT_ID`
   on Render. No client secret or redirect URI is needed.
7. **Payments** (optional): Khalti test key from https://test-admin.khalti.com into `KHALTI_SECRET_KEY`. eSewa works with its public test merchant by default; for live payments set `ESEWA_PRODUCT_CODE`, `ESEWA_SECRET_KEY`, `ESEWA_FORM_URL` and `ESEWA_STATUS_URL`. Without them the defaults are the eSewa **test** merchant, so set all four before taking real money.
7b. **AI assistant** (optional): `NVIDIA_API_KEY` (https://build.nvidia.com) and/or `GEMINI_API_KEY` (https://aistudio.google.com/apikey). Without either the assistant answers "not configured".
7c. **Cloudflare**: DNS for your domain only. Add the records Resend and Vercel ask for.
8. Fill the `<...>` parts of `backend/.env.render` and `frontend/.env.vercel`. A fresh clone does not
   have them (they are gitignored): use the variable table below.
9. **Render**: New > Web Service from this repo. Language Docker, Dockerfile path `backend/Dockerfile`,
   **leave Root Directory empty** (the build reads files from the repo root), health check path `/health/ready`. Import `backend/.env.render`.
   Database migrations run by themselves at start.
10. **Vercel**: import the repo, root directory `frontend` (keep "Include source files outside of the Root Directory" on, the
   default: the frontend uses `packages/schemas`), import `frontend/.env.vercel`.
11. Put the final Vercel address into `FRONTEND_URL` and `CORS_ORIGIN` on Render and redeploy.

## Variables

| Where | Variables |
| --- | --- |
| Render | `NODE_ENV=production`, `TRUST_PROXY`, `DATABASE_URL`, `MONGODB_URL`, `JWT_SECRET` (32+ random characters), `JWT_ISSUER`, `JWT_AUDIENCE`, `FRONTEND_URL`, `CORS_ORIGIN`, `MAIL_HOST`, `MAIL_PORT`, `MAIL_USER`, `MAIL_PASSWORD`, `FROM_EMAIL`, `REDIS_URL`, `GOOGLE_CLIENT_ID`, `OBJECT_STORAGE_ENDPOINT`, `OBJECT_STORAGE_PORT`, `OBJECT_STORAGE_USE_SSL`, `OBJECT_STORAGE_REGION`, `OBJECT_STORAGE_BUCKET`, `OBJECT_STORAGE_ACCESS_KEY`, `OBJECT_STORAGE_SECRET_KEY`, `KHALTI_SECRET_KEY`, `KHALTI_HOST`, `ESEWA_PRODUCT_CODE`, `ESEWA_SECRET_KEY`, `ESEWA_FORM_URL`, `ESEWA_STATUS_URL`, `NVIDIA_API_KEY`, `GEMINI_API_KEY` |
| Vercel | `GATEWAY_URL` |

## Releasing a change

```bash
scripts/deploy.sh            # checks the branch you are on, merges it into main and pushes
scripts/deploy.sh --seed     # the same, then fills the live site with the demo data
```

Vercel and Render rebuild from `main`, and Render applies the files in `backend/migrations` when it
starts, so there is no SQL to run by hand. To only refresh the demo data:
`sh scripts/setup-live-demo.sh`.

## After the first deploy

- Render free sleeps after 15 minutes without traffic; the first request then takes about a minute.
  An uptime monitor (for example UptimeRobot, every 5 minutes, on `/api/v1/version`) keeps it awake.
- `frontend/vercel.json` renders pages in Singapore (`sin1`), next to the API and databases.
- `TRUST_PROXY` decides which address the rate limits count. Make a few wrong logins and check the
  `rate_limit_exceeded` log on Render: the `ip` should be yours. If it is a proxy address, raise the
  number by one. Never set it higher than needed, or visitors can fake their address.
- Do not set `SEED_DEMO_USERS` in production.
