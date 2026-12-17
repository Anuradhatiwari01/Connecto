'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { CenteredCard } from '@/components/shell/CenteredCard';
import { SignOutForm } from '@/components/shell/SignOutForm';
import { ME_KEY } from '@/features/auth/use-me';
import { ApiError } from '@/lib/api/errors';
import { useCreateOrganization } from './use-create-organization';

const schema = z.object({
  // The same limits as the API, so most mistakes are caught before a request is sent.
  name: z
    .string()
    .trim()
    .min(1, 'Enter a name for your organization.')
    .max(100, 'Use 100 characters or fewer.'),
});
type FormValues = z.infer<typeof schema>;

/** What to tell the person when the API refuses. Messages say what to do, not what failed inside. */
export function messageForCreateError(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Something went wrong. Try again.';
  switch (error.status) {
    case 0:
      return error.message;
    case 403:
      return 'Your email address is not verified yet. Verify it with your sign-in provider, then try again.';
    case 409:
      return 'You already belong to an organization. Loading it now.';
    case 400:
      return error.message;
    default:
      return 'Something went wrong. Try again.';
  }
}

/**
 * Shown after the first sign in when the person has no organization. Someone who was invited
 * never sees it: the API links them to the organization that invited them on that first request.
 */
export function CreateOrganizationScreen() {
  const queryClient = useQueryClient();
  const create = useCreateOrganization();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { name: '' } });

  const onSubmit = handleSubmit(({ name }) =>
    create.mutate(name, {
      onError: (error) => {
        // Already a member (another tab, or just invited): reload the profile and carry on.
        if (error instanceof ApiError && error.status === 409) {
          void queryClient.invalidateQueries({ queryKey: ME_KEY });
        }
      },
    }),
  );

  const fieldError = errors.name?.message;
  const requestError = create.isError ? messageForCreateError(create.error) : undefined;

  return (
    <CenteredCard title="Welcome to Connecto">
      <p>
        Create your organization to get started. If a colleague invited you, sign in with the email
        address they used and you will be taken straight in.
      </p>

      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <div className="space-y-2">
          <label htmlFor="organization-name" className="block font-semibold text-purple-800">
            Organization name
          </label>
          <input
            id="organization-name"
            type="text"
            autoComplete="organization"
            aria-invalid={fieldError ? true : undefined}
            aria-describedby={fieldError ? 'organization-name-error' : undefined}
            className="glass-strong min-h-12 w-full rounded-input px-4 text-base text-ink placeholder:text-ink-muted"
            placeholder="Riverside Clinic"
            {...register('name')}
          />
          {fieldError && (
            <p
              id="organization-name-error"
              role="alert"
              className="text-sm font-medium text-danger"
            >
              {fieldError}
            </p>
          )}
        </div>

        {requestError && (
          <p role="alert" className="text-sm font-medium text-danger">
            {requestError}
          </p>
        )}

        <button
          type="submit"
          disabled={create.isPending}
          className="inline-flex min-h-11 items-center rounded-pill bg-[image:var(--grad-primary)] px-6 font-semibold text-white shadow-btn transition-[filter] duration-150 ease-out hover:brightness-110 active:scale-[0.98] disabled:opacity-50"
        >
          {create.isPending ? 'Creating...' : 'Create organization'}
        </button>
      </form>

      <SignOutForm>
        <button
          type="submit"
          className="min-h-11 rounded-pill px-2 text-sm font-medium text-purple-700 underline underline-offset-4"
        >
          Sign out
        </button>
      </SignOutForm>
    </CenteredCard>
  );
}
