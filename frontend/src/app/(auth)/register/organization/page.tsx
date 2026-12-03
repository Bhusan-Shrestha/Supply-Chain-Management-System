import type { Metadata } from 'next';
import { OrganizationRegisterForm } from '@/features/auth/organization-register-form';

export const metadata: Metadata = { title: 'Register your organization' };

export default function OrganizationRegisterPage() {
  return <OrganizationRegisterForm />;
}
