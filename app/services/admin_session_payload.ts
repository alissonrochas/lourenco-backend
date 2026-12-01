import type User from '#models/user'

export function adminSessionPayload(user: User) {
  return {
    ok: true,
    user: {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      setupCompleted: Boolean(user.setupCompletedAt),
    },
  }
}
