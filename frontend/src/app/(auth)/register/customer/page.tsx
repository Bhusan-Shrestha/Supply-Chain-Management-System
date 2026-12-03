import type { Metadata } from 'next';
import { CustomerRegisterForm } from '@/features/auth/customer-register-form';

export const metadata: Metadata = { title: 'Customer sign-up' };

export default function CustomerRegisterPage() {
  return (
    <div className="max-w-md">
      <CustomerRegisterForm />
    </div>
  );
}
