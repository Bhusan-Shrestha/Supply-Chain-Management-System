import { ShieldAlert } from 'lucide-react';
import { EmptyState } from '@/components/ui/empty-state';

export default function Forbidden() {
  return (
    <EmptyState icon={ShieldAlert} title="You do not have access to this page" className="py-16">
      Ask an administrator in your organization to add the permission, then reload.
    </EmptyState>
  );
}