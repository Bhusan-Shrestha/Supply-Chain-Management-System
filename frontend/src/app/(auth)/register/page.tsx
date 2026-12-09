import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

export const metadata: Metadata = { title: 'Create an account' };

export default function RegisterPage() {
  redirect('/register/organization');
}
