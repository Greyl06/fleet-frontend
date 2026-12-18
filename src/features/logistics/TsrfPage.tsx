import { useCallback } from 'react';
import { useAuth } from '@/features/auth';
import { useActivityLog } from '@/features/activity';
import { useToast } from '@/components/ui/toast';
import { PublishedTsrfForm } from '@/features/form-builder/PublishedTsrfForm';
import type { TSRFFormData } from './tsrfFormData';

export function TsrfPage() {
  const { currentUser } = useAuth();
  const { addLog } = useActivityLog();
  const { success: toastSuccess } = useToast();
  const userName = currentUser?.name || 'System';

  const handleSubmit = useCallback(
    (data: TSRFFormData) => {
      addLog({
        module: 'TSRF',
        action: 'Submitted',
        subject: `TSRF - ${data.projectName}`,
        description: `TSRF submitted by ${currentUser?.department || 'Unknown Dept'} for "${data.projectName}" with ${data.stops.length} stops.`,
        severity: 'info',
        user: userName,
      });
      toastSuccess(`TSRF created for "${data.projectName}" with ${data.stops.length} stops.`);
    },
    [addLog, userName, currentUser?.department, toastSuccess],
  );

  return (
    <div className="animate-fade-in">
      <PublishedTsrfForm onSubmit={handleSubmit} />
    </div>
  );
}
