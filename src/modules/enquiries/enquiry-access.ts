import { UserRole } from '../../generated/prisma/enums.js';
import type { AuthenticatedUser } from '../auth/auth.utils.js';

export type Actor = Pick<AuthenticatedUser, 'id' | 'role'>;

/**
 * Who is looking at a conversation. buyer and agent are its two participants;
 * admin covers admin and superAdmin, who can read every thread but not write.
 */
export type ViewerSide = 'buyer' | 'agent' | 'admin';

export const isAdmin = (actor: Actor) =>
  actor.role === UserRole.admin || actor.role === UserRole.superAdmin;

/** The viewer's side in this enquiry, or null if they may not see it. */
export function sideOf(actor: Actor, enquiry: { userId: string; agentId: string }): ViewerSide | null {
  if (enquiry.userId === actor.id) return 'buyer';
  if (enquiry.agentId === actor.id) return 'agent';
  if (isAdmin(actor)) return 'admin';
  return null;
}
