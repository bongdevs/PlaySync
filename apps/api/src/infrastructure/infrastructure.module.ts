import { Global, Module } from '@nestjs/common';
import { MailProvider, SmtpMailProvider } from './mail.provider.js';
import { FakePaymentProvider, PaymentProvider } from './payment.provider.js';
import { LocalStorageProvider, StorageProvider } from './storage.provider.js';

@Global()
@Module({
  providers: [
    SmtpMailProvider,
    LocalStorageProvider,
    FakePaymentProvider,
    { provide: MailProvider, useExisting: SmtpMailProvider },
    { provide: StorageProvider, useExisting: LocalStorageProvider },
    { provide: PaymentProvider, useExisting: FakePaymentProvider },
  ],
  exports: [MailProvider, StorageProvider, PaymentProvider],
})
export class InfrastructureModule {}
