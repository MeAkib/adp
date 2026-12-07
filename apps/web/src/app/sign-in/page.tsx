import { Suspense } from 'react';

import { SignInForm } from '@/components/auth/SignInForm';

export default function Page() {
  // useSearchParams() needs a Suspense boundary
  return (
    <Suspense>
      <SignInForm />
    </Suspense>
  );
}
