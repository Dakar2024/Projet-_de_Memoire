import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  forgotPasswordFn,
  getAvatarFn,
  removeAvatarFn,
  setAvatarFn,
  getSessionFn,
  resendVerificationFn,
  resetPasswordFn,
  signInFn,
  signOutFn,
  signUpFn,
  updateProfileFn,
  verifyEmailFn,
} from './server'
import type { ProfileUpdateInput, SignInInput, SignUpInput } from '@/shared/api/contracts'

export const sessionQuery = queryOptions({
  queryKey: ['auth', 'session'],
  queryFn: () => getSessionFn(),
  staleTime: 60_000,
})

export function useSignIn() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: SignInInput) => signInFn({ data }),
    onSuccess: (result) => {
      if (result.ok) queryClient.invalidateQueries({ queryKey: sessionQuery.queryKey })
    },
  })
}

export function useSignUp() {
  return useMutation({ mutationFn: (data: SignUpInput) => signUpFn({ data }) })
}

export function useForgotPassword() {
  return useMutation({ mutationFn: (email: string) => forgotPasswordFn({ data: { email } }) })
}

export function useSignOut() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => signOutFn(),
    onSuccess: () => queryClient.setQueryData(sessionQuery.queryKey, null),
  })
}

export function useResendVerification() {
  return useMutation({ mutationFn: (email: string) => resendVerificationFn({ data: { email } }) })
}

export function useVerifyEmail() {
  return useMutation({ mutationFn: (token: string) => verifyEmailFn({ data: { token } }) })
}

export function useResetPassword() {
  return useMutation({
    mutationFn: (data: { token: string; password: string }) => resetPasswordFn({ data }),
  })
}

export function useUpdateProfile() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: ProfileUpdateInput) => updateProfileFn({ data }),
    onSuccess: (result) => {
      if (result.ok) queryClient.setQueryData(sessionQuery.queryKey, result.user)
    },
  })
}

export const avatarQuery = queryOptions({
  queryKey: ['auth', 'avatar'],
  queryFn: () => getAvatarFn(),
  staleTime: 5 * 60_000,
})

/** `null` removes the picture; a data URL is sent as a photo, anything else as a preset icon id. */
export function useSaveAvatar() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (value: string | null) =>
      value === null
        ? removeAvatarFn()
        : setAvatarFn({ data: value.startsWith('data:image/') ? { image: value } : { preset: value } }),
    onSuccess: (result) => {
      if (result.ok) queryClient.setQueryData(avatarQuery.queryKey, result.avatar)
    },
  })
}
