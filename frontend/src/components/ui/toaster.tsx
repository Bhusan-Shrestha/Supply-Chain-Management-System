'use client';

import { Toast } from '@/components/ui/toast';
import { useToast } from '@/components/ui/use-toast';

export function Toaster() {
  const { toasts } = useToast();
  return (
    <div className="pointer-events-none fixed inset-x-0 top-5 z-[100] flex max-h-[45vh] w-full flex-col-reverse p-4 sm:bottom-5 sm:left-auto sm:right-5 sm:top-auto sm:max-w-[420px]">
      {toasts.map(function ({ id, title, description, action, ...props }) {
        return (
          <div key={id} className="pointer-events-auto mb-3">
            <Toast id={id} title={title} description={description} action={action} {...props} />
          </div>
        );
      })}
    </div>
  );
}
