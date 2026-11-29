import { createContext, useContext } from 'react'

export type MemberShellAccount = {
  username: string
  unreadNotifications?: number
  avatarUrl?: string
  isAdmin?: boolean
  onSignOut?: () => void
  signingOut?: boolean
}

export const MemberShellAccountContext = createContext<
  MemberShellAccount | undefined
>(undefined)

export function useMemberShellAccount() {
  return useContext(MemberShellAccountContext)
}
