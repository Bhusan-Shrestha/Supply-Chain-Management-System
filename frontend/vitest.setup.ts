import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Vitest does not expose globals, so Testing Library cannot clean up after itself.
afterEach(() => cleanup());

// The app installs these in its providers. Tests render forms without the providers.
import '@/lib/zod-messages';
