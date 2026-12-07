import { Suspense } from 'react';

import { SetPasswordForm } from '@/components/auth/SetPasswordForm';

export default function Page() {
  // useSearchParams() needs a Suspense boundary
  return (
    <Suspense>
      <SetPasswordForm />
    </Suspense>
  );
}
