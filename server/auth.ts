import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { createRemoteJWKSet, jwtVerify } from 'jose';

const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
let firebaseProjectId = '';
if (fs.existsSync(configPath)) {
  try {
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    firebaseProjectId = typeof parsed.projectId === 'string' ? parsed.projectId : '';
  } catch {
    firebaseProjectId = '';
  }
}

const JWKS = createRemoteJWKSet(
  new URL(
    'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'
  )
);

export interface AuthenticatedRequest extends Request {
  ownerId: string;
  userEmail?: string;
  emailVerified?: boolean;
}

export async function verifyFirebaseBearerToken(token: string): Promise<{
  uid: string;
  email?: string;
  emailVerified: boolean;
  name?: string;
}> {
  if (!firebaseProjectId) {
    throw new Error('Firebase project ID is not configured.');
  }
  const { payload } = await jwtVerify(token, JWKS, {
    issuer: `https://securetoken.google.com/${firebaseProjectId}`,
    audience: firebaseProjectId,
  });

  const uid = typeof payload.sub === 'string' ? payload.sub : '';
  if (!uid) {
    throw new Error('Token missing subject identifier.');
  }

  return {
    uid,
    email: typeof payload.email === 'string' ? payload.email : undefined,
    emailVerified: payload.email_verified === true,
    name: typeof payload.name === 'string' ? payload.name : undefined,
  };
}

export async function attachWorkspaceIdentity(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authReq = req as AuthenticatedRequest;
  const authHeader = req.headers.authorization;

  if (!authHeader) {
    authReq.ownerId = 'guest';
    next();
    return;
  }

  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Invalid Authorization header format.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Bearer token is empty.' });
    return;
  }

  try {
    const verified = await verifyFirebaseBearerToken(token);
    authReq.ownerId = verified.uid;
    authReq.userEmail = verified.email;
    authReq.emailVerified = verified.emailVerified;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}
