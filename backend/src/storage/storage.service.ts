import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { ConflictException, HttpException, Injectable, PayloadTooLargeException } from '@nestjs/common';
import { addAbortSignal, type Readable } from 'node:stream';
import { StorageUnavailableException } from '../common/http';

@Injectable()
export class StorageService {
  private instance?: { client: S3Client; bucket: string };

  private connection() {
    if (this.instance) return this.instance;
    const { S3_ENDPOINT: endpoint, S3_REGION: region, S3_BUCKET: bucket, S3_ACCESS_KEY_ID: accessKeyId, S3_SECRET_ACCESS_KEY: secretAccessKey } = process.env;
    if (!endpoint || !region || !bucket || !accessKeyId || !secretAccessKey) throw new StorageUnavailableException();
    const client = new S3Client({
      endpoint, region, credentials: { accessKeyId, secretAccessKey }, forcePathStyle: true,
      requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED', maxAttempts: 2,
      requestHandler: { connectionTimeout: 2500, requestTimeout: 6000, throwOnRequestTimeout: true },
    });
    return this.instance = { client, bucket };
  }

  private async request<T>(work: (client: S3Client, bucket: string) => Promise<T>): Promise<T> {
    try {
      const { client, bucket } = this.connection();
      return await work(client, bucket);
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new StorageUnavailableException();
    }
  }

  upload(key: string, body: Buffer, contentType: string, cacheControl?: string) {
    return this.request(async (client, Bucket) => {
      await client.send(new PutObjectCommand({ Bucket, Key: key, Body: body, ContentType: contentType, CacheControl: cacheControl }));
    });
  }

  delete(key: string, signal?: AbortSignal) {
    return this.request(async (client, Bucket) => {
      await client.send(new DeleteObjectCommand({ Bucket, Key: key }), { abortSignal: signal });
    });
  }

  presignUpload(key: string, contentType: string, size: number, expiresIn: number, createOnly = false) {
    const requiredHeaders = ['content-type', 'content-length'];
    if (createOnly) requiredHeaders.push('if-none-match');
    return this.request((client, Bucket) => getSignedUrl(client, new PutObjectCommand({
      Bucket, Key: key, ContentType: contentType, ContentLength: size,
      ...(createOnly && { IfNoneMatch: '*' }),
    }), { expiresIn, signableHeaders: new Set(requiredHeaders) }));
  }

  presignDownload(key: string, expiresIn: number, privateImageType?: string) {
    return this.request((client, Bucket) => getSignedUrl(client, new GetObjectCommand({
      Bucket, Key: key,
      ...(privateImageType && {
        ResponseCacheControl: 'private, no-store', ResponseContentType: privateImageType, ResponseContentDisposition: 'inline',
      }),
    }), { expiresIn }));
  }

  head(key: string, signal?: AbortSignal) {
    return this.request(async (client, Bucket) => {
      try {
        const { ContentLength, ContentType, ETag } = await client.send(new HeadObjectCommand({ Bucket, Key: key }), { abortSignal: signal });
        return { size: ContentLength, contentType: ContentType, etag: ETag };
      } catch (error) {
        if (httpStatus(error) === 404) return null;
        throw error;
      }
    });
  }

  async exists(key: string) {
    return (await this.head(key)) !== null;
  }

  download(key: string, maxBytes: number, ifMatch?: string, signal?: AbortSignal) {
    return this.request(async (client, Bucket) => {
      try {
        const { Body, ContentLength } = await client.send(new GetObjectCommand({ Bucket, Key: key, IfMatch: ifMatch }), { abortSignal: signal });
        if (!Body) throw new StorageUnavailableException();
        const stream = signal ? addAbortSignal(signal, Body as Readable) : Body as Readable;
        try {
          if (ContentLength !== undefined && ContentLength > maxBytes) throw new PayloadTooLargeException('Tệp vượt giới hạn kích thước.');
          const chunks: Buffer[] = [];
          let size = 0;
          for await (const chunk of stream) {
            const bytes = Buffer.from(chunk);
            size += bytes.length;
            if (size > maxBytes) throw new PayloadTooLargeException('Tệp vượt giới hạn kích thước.');
            chunks.push(bytes);
          }
          return Buffer.concat(chunks, size);
        } finally {
          stream.destroy();
        }
      } catch (error) {
        if (httpStatus(error) === 404) return null;
        if (httpStatus(error) === 412) throw new ConflictException('Tệp đã thay đổi trong lúc kiểm tra. Hãy tải ảnh lại.');
        throw error;
      }
    });
  }
}

function httpStatus(error: unknown) {
  return (error as { $metadata?: { httpStatusCode?: number } } | undefined)?.$metadata?.httpStatusCode;
}
