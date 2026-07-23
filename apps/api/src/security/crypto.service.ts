import { Injectable } from '@nestjs/common';
import { createHash, randomBytes, scrypt as callback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(callback);

@Injectable()
export class CryptoService {
  randomToken(bytes = 32): string {
    return randomBytes(bytes).toString('base64url');
  }

  hashToken(token: string): string {
    return createHash('sha256').update(token, 'utf8').digest('hex');
  }

  async hashPassword(password: string): Promise<string> {
    const salt = randomBytes(16);
    const derived = (await scrypt(password, salt, 64)) as Buffer;
    return `scrypt$${salt.toString('base64url')}$${derived.toString('base64url')}`;
  }

  async verifyPassword(password: string, stored: string): Promise<boolean> {
    const [algorithm, encodedSalt, encodedHash] = stored.split('$');
    if (algorithm !== 'scrypt' || !encodedSalt || !encodedHash) return false;
    const expected = Buffer.from(encodedHash, 'base64url');
    const actual = (await scrypt(
      password,
      Buffer.from(encodedSalt, 'base64url'),
      expected.length,
    )) as Buffer;
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }
}
