import type { Request } from 'express';

export type AuthPrincipal = { userId: string; sessionId: string };
export type AuthenticatedRequest = Request & { principal: AuthPrincipal };
