import { Global, Module } from '@nestjs/common';
import { AccessGuard } from './access.guard.js';
import { CookieService } from './cookie.service.js';
import { CryptoService } from './crypto.service.js';
import { CsrfGuard } from './csrf.guard.js';
import { TokenService } from './token.service.js';

@Global()
@Module({
  providers: [AccessGuard, CookieService, CryptoService, CsrfGuard, TokenService],
  exports: [AccessGuard, CookieService, CryptoService, CsrfGuard, TokenService],
})
export class SecurityModule {}
