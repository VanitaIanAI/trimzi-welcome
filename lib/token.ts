//lib/token.ts

import crypto from 'crypto';

const SECRET = process.env.CANCEL_TOKEN_SECRET!;
const absoluteTimestamp = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

export function signCancelToken(payload: { eventId: string; uid?: string }, appointmentStart: string | null | undefined) {
  const match = typeof appointmentStart === 'string' ? absoluteTimestamp.exec(appointmentStart) : null;
  const exp = match ? Date.parse(match[0]) : NaN;
  const midnight = new Date(`${match?.[1]}T00:00:00Z`);
  if (!Number.isFinite(exp) || exp <= Date.now() || !Number.isFinite(midnight.getTime()) ||
      midnight.toISOString().slice(0, 10) !== match?.[1]) {
    throw new Error('A valid future appointment start is required for the cancellation link.');
  }
  const data = { ...payload, exp, expiresAtStart: true };
  const base = Buffer.from(JSON.stringify(data)).toString('base64url');
  const sig = crypto.createHmac('sha256', SECRET).update(base).digest('base64url');
  return `${base}.${sig}`;
}

export function verifyCancelToken(token: string) {
  try {
    const [base, sig] = token.split('.');
    const expected = crypto.createHmac('sha256', SECRET).update(base).digest('base64url');
    if (sig !== expected) return null;
    const data = JSON.parse(Buffer.from(base, 'base64url').toString());
    const now = Date.now();
    // Previously issued tokens keep the inclusive boundary they were signed with.
    if (!Number.isFinite(data.exp) || now > data.exp || (data.expiresAtStart === true && now === data.exp)) return null;
    return data;
  } catch {
    return null;
  }
}
