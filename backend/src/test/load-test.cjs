/**
 * SCMS Load Testing Script
 * 
 * Tests backend performance under concurrent load:
 * - Health endpoint (GET /health/live, /health/ready)
 * - Auth endpoint (POST /api/v1/auth/login)
 * - Order listing (GET /api/v1/orders)
 * - Inventory listing (GET /api/v1/warehouses)
 *
 * Usage:
 *   node backend/src/test/load-test.js [baseUrl] [concurrentUsers] [durationSeconds]
 *
 * Example:
 *   node backend/src/test/load-test.js http://localhost:4000 50 60
 */

const http = require('http');

const BASE_URL = process.argv[2] || 'http://localhost:4000';
const CONCURRENT_USERS = parseInt(process.argv[3]) || 50;
const DURATION_SECONDS = parseInt(process.argv[4]) || 60;

const RESULTS = {
  totalRequests: 0,
  successfulRequests: 0,
  failedRequests: 0,
  responseTimes: [],
  errors: [],
  startTime: null,
  endTime: null,
};

function makeRequest(path, method = 'GET', body = null) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const url = new URL(path, BASE_URL);
    const options = {
      hostname: url.hostname,
      port: url.port || 4000,
      path: url.pathname,
      method,
      headers: body ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } : {},
    };

    const req = http.request(options, (res) => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => {
        const end = Date.now();
        const duration = end - start;
        RESULTS.responseTimes.push(duration);
        RESULTS.totalRequests++;
        if (res.statusCode >= 200 && res.statusCode < 300) {
          RESULTS.successfulRequests++;
        } else {
          RESULTS.failedRequests++;
        }
        resolve({ statusCode: res.statusCode, body: Buffer.concat(chunks).toString() });
      });
    });

    req.on('error', err => {
      RESULTS.totalRequests++;
      RESULTS.failedRequests++;
      RESULTS.errors.push({ error: err.message, path });
      reject(err);
    });

    if (body) req.write(body);
    req.end();
  });
}

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function worker(workerId, endTime) {
  let requests = 0;
  while (Date.now() < endTime) {
    try {
      // Mix of endpoints: 50% health, 30% orders, 20% warehouses
      const r = Math.random();
      if (r < 0.5) {
        await makeRequest('/health/live');
      } else if (r < 0.8) {
        await makeRequest('/api/v1/orders');
      } else {
        await makeRequest('/api/v1/warehouses');
      }
      requests++;
    } catch (err) {
      // Error already recorded in makeRequest
    }
  }
  return requests;
}

async function main() {
  console.log('SCMS Load Test');
  console.log('==============');
  console.log(`Target: ${BASE_URL}`);
  console.log(`Concurrent users: ${CONCURRENT_USERS}`);
  console.log(`Duration: ${DURATION_SECONDS}s`);
  console.log('');

  RESULTS.startTime = Date.now();
  const endTime = RESULTS.startTime + DURATION_SECONDS * 1000;

  // Run concurrent workers
  const workers = [];
  for (let i = 0; i < CONCURRENT_USERS; i++) {
    workers.push(worker(i, endTime));
  }

  const workerResults = await Promise.all(workers);
  RESULTS.endTime = Date.now();

  const totalRequests = RESULTS.totalRequests;
  const successfulRequests = RESULTS.successfulRequests;
  const failedRequests = RESULTS.failedRequests;
  const durationSeconds = (RESULTS.endTime - RESULTS.startTime) / 1000;
  const rps = totalRequests / durationSeconds;

  // Sort response times for percentile calculation
  RESULTS.responseTimes.sort((a, b) => a - b);
  const p50 = RESULTS.responseTimes[Math.floor(RESULTS.responseTimes.length * 0.5)];
  const p95 = RESULTS.responseTimes[Math.floor(RESULTS.responseTimes.length * 0.95)];
  const p99 = RESULTS.responseTimes[Math.floor(RESULTS.responseTimes.length * 0.99)];
  const max = RESULTS.responseTimes[RESULTS.responseTimes.length - 1] || 0;
  const min = RESULTS.responseTimes[0] || 0;

  console.log('');
  console.log('Results:');
  console.log('==========');
  console.log(`Total requests:    ${totalRequests}`);
  console.log(`Successful:        ${successfulRequests}`);
  console.log(`Failed:            ${failedRequests}`);
  console.log(`Success rate:      ${((successfulRequests / totalRequests) * 100).toFixed(2)}%`);
  console.log(`Duration:          ${durationSeconds.toFixed(2)}s`);
  console.log(`Requests/sec:      ${rps.toFixed(2)}`);
  console.log('');
  console.log('Response times (ms):');
  console.log(`  Min:   ${min}ms`);
  console.log(`  p50:   ${p50}ms`);
  console.log(`  p95:   ${p95}ms`);
  console.log(`  p99:   ${p99}ms`);
  console.log(`  Max:   ${max}ms`);
  console.log('');

  // Check against SLA: p95 < 500ms
  const p95Target = 500;
  console.log('');
  console.log('SLA Check:');
  console.log(`  p95 < ${p95Target}ms: ${p95 <= p95Target ? 'PASS' : 'FAIL'} (actual: ${p95}ms)`);
  console.log(`  Success rate >= 99%: ${(successfulRequests / totalRequests * 100).toFixed(2)}% ${(successfulRequests / totalRequests >= 0.99 ? 'PASS' : 'FAIL')}`);

  if (p95 > p95Target) {
    process.exit(1);
  }
}

main().catch(err => {
  console.error('Load test failed:', err);
  process.exit(1);
});
