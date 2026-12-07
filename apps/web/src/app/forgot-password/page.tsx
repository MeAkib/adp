import { Suspense } from 'react';

import { ForgotPasswordForm } from '@/components/auth/ForgotPasswordForm';

export default function Page() {
  // useSearchParams() needs a Suspense boundary
  return (
    <Suspense>
      <ForgotPasswordForm />
    </Suspense>
  );
}
