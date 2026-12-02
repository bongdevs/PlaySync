import { Global, Module } from '@nestjs/common';
import { MailProvider, SmtpMailProvider } from './mail.provider.js';
import { FakePaymentProvider, PaymentProvider } from './payment.provider.js';
import { ConfiguredStorageProvider, StorageProvider } from './storage.provider.js';

@Global()
@Module({
  providers: [
    SmtpMailProvider,
    ConfiguredStorageProvider,
    FakePaymentProvider,
    { provide: MailProvider, useExisting: SmtpMailProvider },
    { provide: StorageProvider, useExisting: ConfiguredStorageProvider },
    { provide: PaymentProvider, useExisting: FakePaymentProvider },
  ],
  exports: [MailProvider, StorageProvider, PaymentProvider],
})
export class InfrastructureModule {}
