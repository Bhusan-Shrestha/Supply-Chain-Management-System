// Test setup: ensure JWT_SECRET is set for config validation during tests.
// eslint-disable-next-line no-restricted-properties
process.env.JWT_SECRET ??= 'test-jwt-secret-minimum-32-characters-long';
