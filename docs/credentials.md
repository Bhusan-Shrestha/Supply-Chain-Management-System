# Local development accounts

Demo accounts are not created unless `backend/.env` has `SEED_DEMO_USERS=true`, `NODE_ENV=development` and a `DEMO_USER_PASSWORD` of at least 10 characters. Seeding only inserts missing accounts. Never enable it on a reachable deployment.

| Email | Organization | Type |
|---|---|---|
| `manufacturer@scms.test` | Himalayan Foods Pvt. Ltd. | manufacturer |
| `wholesaler@scms.test` | Kathmandu Wholesale Hub | wholesaler |
| `retailer@scms.test` | Valley Retail Mart | retailer |

Then run `node scripts/seed-demo.mjs` with `SEED_PASSWORD` set to the same password to add demo data. Everything it creates is dated today; to spread the demo records over the past 10 days, run `scripts/backdate-demo.sql` afterwards:

```bash
docker compose --env-file backend/.env exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < scripts/backdate-demo.sql
```

Real accounts are created at `/register/organization` and need email verification (locally the mail is in Mailpit, http://localhost:8025).

| Service | URL |
|---|---|
| Frontend | http://localhost:3000 |
| Backend API | http://localhost:4000 |
| Mailpit | http://localhost:8025 (SMTP 1025) |
| Object storage | http://localhost:9000 (console 9001) |
| PostgreSQL / MongoDB | localhost:5432 / localhost:27017 |

Database and storage passwords are whatever you put in `.env` and `backend/.env`.
