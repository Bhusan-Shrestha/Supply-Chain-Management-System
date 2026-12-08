import { Lock } from 'lucide-react';
import { EmptyState } from '@/components/ui/empty-state';
import Link from 'next/link';
import { Button } from '@/components/ui/button';

export default function Unauthorized() {
  return (
    <EmptyState icon={Lock} title="Sign in required" className="py-16">
      You need to sign in to access this page.
      <div className="mt-6">
        <Button asChild size="lg">
          <Link href="/login">Sign in</Link>
        </Button>
      </div>
    </EmptyState>
  );
}