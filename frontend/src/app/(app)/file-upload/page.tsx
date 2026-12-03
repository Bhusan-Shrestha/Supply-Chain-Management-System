'use client';

import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@/lib/zod-resolver';
import { z } from 'zod';
import { Upload, Plus, X } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Sheet, SheetBody, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useCan } from '@/providers/auth';

const fileSchema = z.object({
  id: z.string(),
  organizationId: z.string(),
  purpose: z.string(),
  filename: z.string(),
  contentType: z.string(),
  sizeBytes: z.number(),
  uploadedAt: z.string(),
});

type File = z.infer<typeof fileSchema>;

const prepareFileSchema = z.object({
  purpose: z.enum(['payment_proof', 'invoice', 'receipt', 'other']),
  filename: z.string().min(1).max(255),
  contentType: z.string().min(1),
  sizeBytes: z.number().positive(),
});

type PrepareFileInput = z.input<typeof prepareFileSchema>;

export default function FileUploadPage() {
  const [files, setFiles] = useState<File[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const canCreate = useCan('file.upload');

  const prepareForm = useForm<PrepareFileInput>({
    resolver: zodResolver(prepareFileSchema),
    defaultValues: { purpose: 'payment_proof', filename: '', contentType: 'application/pdf', sizeBytes: 0 },
    mode: 'onTouched',
  });

  const { register, handleSubmit, reset, formState } = prepareForm;
  const { errors, isSubmitting } = formState;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<File[]>('/files', z.array(fileSchema));
      setFiles(res);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const onPrepare = handleSubmit(async (values) => {
    setFormError(null);
    setPreparing(true);
    try {
      await api.post('/files/prepare', values);
      reset();
      setModalOpen(false);
      await load();
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError('Unable to prepare upload');
    } finally {
      setPreparing(false);
    }
  });

  if (loading) return <div className="py-12 text-center text-sm text-ink-soft">Loading files...</div>;

  return (
    <div>
      <PageHeader
        title="File Uploads"
        description="Prepare and manage file uploads for payment proofs and other documents."
        actions={
          canCreate && (
            <Button onClick={() => setModalOpen(true)}>
              <Plus className="mr-1.5 size-4" /> Prepare Upload
            </Button>
          )
        }
      />

      {failure && <Alert tone="danger">{failure.title}</Alert>}

      {files.length === 0 ? (
        <EmptyState icon={Upload} title="No files">
          Uploaded files appear here after preparation.
        </EmptyState>
      ) : (
        <div className="rounded-sm border border-rail bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-rail bg-sunken/40 text-xs font-semibold uppercase tracking-wider text-ink-soft">
              <tr>
                <th className="px-5 py-3.5">Filename</th>
                <th className="px-5 py-3.5">Purpose</th>
                <th className="px-5 py-3.5">Content Type</th>
                <th className="px-5 py-3.5 text-right">Size</th>
                <th className="px-5 py-3.5">Uploaded</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rail">
              {files.map((file) => (
                <tr key={file.id}>
                  <td className="px-5 py-3.5 font-mono text-xs">{file.filename}</td>
                  <td className="px-5 py-3.5 text-ink-soft">{file.purpose}</td>
                  <td className="px-5 py-3.5 text-ink-soft">{file.contentType}</td>
                  <td className="px-5 py-3.5 text-right font-mono text-xs">
                    {(file.sizeBytes / 1024).toFixed(1)} KB
                  </td>
                  <td className="px-5 py-3.5 text-xs text-ink-soft">
                    {formatDateTime(file.uploadedAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-sm border border-rail-strong bg-surface shadow-xl">
            <SheetHeader className="flex flex-row items-center justify-between">
              <div>
                <SheetTitle>Prepare File Upload</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">
                  Reserve an upload slot for a file. You will receive a signed URL to complete the upload.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-sm p-1.5 text-ink-soft hover:bg-sunken hover:text-ink"
                aria-label="Close"
              >
                <X className="size-4" />
              </button>
            </SheetHeader>

            <SheetBody>
              {formError && <Alert tone="danger" className="mb-4">{formError}</Alert>}
              <form onSubmit={onPrepare} noValidate className="space-y-4">
                <Field label="Purpose">
                  {(c) => (
                    <select {...c} {...register('purpose')} className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink">
                      <option value="payment_proof">Payment Proof</option>
                      <option value="invoice">Invoice</option>
                      <option value="receipt">Receipt</option>
                      <option value="other">Other</option>
                    </select>
                  )}
                </Field>
                <Field label="Filename">
                  {(c) => (
                    <Input {...c} placeholder="e.g. payment-proof-001.pdf" {...register('filename')} required />
                  )}
                </Field>
                <Field label="Content Type">
                  {(c) => (
                    <Input {...c} placeholder="application/pdf" {...register('contentType')} required />
                  )}
                </Field>
                <Field label="Size (bytes)">
                  {(c) => (
                    <Input {...c} type="number" min={1} {...register('sizeBytes', { valueAsNumber: true })} required />
                  )}
                </Field>
                <SheetFooter className="border-t border-rail pt-4 flex justify-end gap-3">
                  <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" loading={isSubmitting || preparing}>
                    Prepare upload
                  </Button>
                </SheetFooter>
              </form>
            </SheetBody>
          </div>
        </div>
      )}
    </div>
  );
}
