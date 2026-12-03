import type { Metadata } from 'next';
import { RegisterChoice } from '@/features/auth/register-choice';

export const metadata: Metadata = { title: 'Create an account' };

export default function RegisterPage() {
  return (
    <div className="max-w-md">
      <RegisterChoice />
    </div>
  );
}
