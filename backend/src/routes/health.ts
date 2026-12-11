import { Router } from 'express';
import { pool } from '../db/postgres.js';

const router: Router = Router();

/** The one health check Docker uses: the app is up and the database answers. */
router.get('/health/ready', (_req, res, next) => {
  pool.query('SELECT 1').then(
    () => res.json({ status: 'ok', database: 'connected' }),
    next,
  );
});

export default router;
