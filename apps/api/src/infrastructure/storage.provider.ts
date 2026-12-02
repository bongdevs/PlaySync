import { Injectable } from '@nestjs/common';
import { getApiConfig } from '@playsync/config';
import { createObjectStore, type ObjectStore } from '@playsync/storage';

export abstract class StorageProvider {
  abstract put(key: string, data: Uint8Array, contentType?: string): Promise<void>;
  abstract get(key: string): Promise<Buffer>;
  abstract delete(key: string): Promise<void>;
}

/** Local disk or any S3-compatible bucket, chosen by `STORAGE_DRIVER`. */
@Injectable()
export class ConfiguredStorageProvider extends StorageProvider {
  private readonly store: ObjectStore = createObjectStore(getApiConfig().storage);

  put(key: string, data: Uint8Array, contentType?: string): Promise<void> {
    return this.store.put(key, data, contentType);
  }

  get(key: string): Promise<Buffer> {
    return this.store.get(key);
  }

  delete(key: string): Promise<void> {
    return this.store.delete(key);
  }
}
