import { ToastProvider } from '@playsync/ui';

import { DesignSystemPreview } from './preview';

export default function DesignSystemPage() {
  return (
    <ToastProvider>
      <DesignSystemPreview />
    </ToastProvider>
  );
}
