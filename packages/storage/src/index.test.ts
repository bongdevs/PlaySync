import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import {
  LocalObjectStore,
  ObjectNotFoundError,
  S3ObjectStore,
  createObjectStore,
} from './index.js';

const roots: string[] = [];

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe('local object store', () => {
  it('writes, reads and idempotently deletes objects', async () => {
    const root = await mkdtemp(join(tmpdir(), 'playsync-storage-'));
    roots.push(root);
    const store = new LocalObjectStore(root);

    await store.put('org/a/logo.png', new Uint8Array([1, 2, 3]));
    expect([...(await store.get('org/a/logo.png'))]).toEqual([1, 2, 3]);
    await store.delete('org/a/logo.png');
    await store.delete('org/a/logo.png');
    await expect(store.get('org/a/logo.png')).rejects.toBeInstanceOf(ObjectNotFoundError);
  });

  it('refuses keys that escape the root', async () => {
    const store = new LocalObjectStore(join(tmpdir(), 'playsync-storage-root'));
    await expect(store.put('../outside', new Uint8Array())).rejects.toThrow(/escapes/);
  });
});

describe('S3-compatible object store', () => {
  const config = {
    bucket: 'uploads',
    region: 'auto',
    forcePathStyle: true,
    keyPrefix: '/production/',
  };

  function recordingClient(body?: Uint8Array) {
    const commands: unknown[] = [];
    return {
      commands,
      client: {
        send: (command: unknown) => {
          commands.push(command);
          if (command instanceof GetObjectCommand) {
            if (!body)
              return Promise.reject(Object.assign(new Error('gone'), { name: 'NoSuchKey' }));
            return Promise.resolve({ Body: { transformToByteArray: () => Promise.resolve(body) } });
          }
          return Promise.resolve({});
        },
      } as never,
    };
  }

  it('prefixes keys and maps put, get and delete to S3 commands', async () => {
    const { client, commands } = recordingClient(new Uint8Array([9]));
    const store = new S3ObjectStore(config, client);

    await store.put('org/a.png', new Uint8Array([9]), 'image/png');
    expect([...(await store.get('org/a.png'))]).toEqual([9]);
    await store.delete('org/a.png');

    const [put, get, remove] = commands as [
      PutObjectCommand,
      GetObjectCommand,
      DeleteObjectCommand,
    ];
    expect(put).toBeInstanceOf(PutObjectCommand);
    expect(put.input).toMatchObject({
      Bucket: 'uploads',
      Key: 'production/org/a.png',
      ContentType: 'image/png',
    });
    expect(get.input.Key).toBe('production/org/a.png');
    expect(remove).toBeInstanceOf(DeleteObjectCommand);
  });

  it('reports missing objects and rejects traversal keys', async () => {
    const store = new S3ObjectStore(config, recordingClient().client);
    await expect(store.get('missing.png')).rejects.toBeInstanceOf(ObjectNotFoundError);
    await expect(store.put('../x', new Uint8Array())).rejects.toThrow(/Invalid storage key/);
  });

  it('chooses the store from configuration', () => {
    expect(
      createObjectStore({ driver: 'local', localRoot: tmpdir(), publicBaseUrl: 'x' }),
    ).toBeInstanceOf(LocalObjectStore);
    expect(() =>
      createObjectStore({ driver: 's3', localRoot: tmpdir(), publicBaseUrl: 'x' }),
    ).toThrow(/S3_/);
  });
});
