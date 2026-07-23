import { Injectable } from '@nestjs/common';

export type PaymentResult = { reference: string; status: 'SUCCEEDED' };
export abstract class PaymentProvider {
  abstract charge(amountMinor: number, idempotencyKey: string): Promise<PaymentResult>;
}

@Injectable()
export class FakePaymentProvider extends PaymentProvider {
  async charge(_amountMinor: number, idempotencyKey: string): Promise<PaymentResult> {
    return Promise.resolve({ reference: `fake_${idempotencyKey}`, status: 'SUCCEEDED' });
  }
}
