import { BadRequestException, Body, Controller, Delete, Get, Injectable, Post, Req } from '@nestjs/common';
import { createCipheriv, createECDH, createHmac, createSign, randomBytes, createPrivateKey } from 'node:crypto';
import { Request } from 'express';
import { GuestAuthService } from './guest-auth.service.js';
import { DatabaseService } from './database.service.js';
import { PushSubscription } from './entities.js';

const b64u = (value: Buffer | string) => Buffer.from(value).toString('base64url');
function hkdfExpand(prk: Buffer, info: Buffer, length: number) {
  let block = Buffer.alloc(0); let output = Buffer.alloc(0);
  for (let i = 1; output.length < length; i++) {
    block = createHmac('sha256', prk).update(Buffer.concat([block, info, Buffer.from([i])])).digest();
    output = Buffer.concat([output, block]);
  }
  return output.subarray(0, length);
}
function joseSignature(signature: Buffer) {
  let offset = 3;
  const rLength = signature[offset++];
  const r = signature.subarray(offset, offset += rLength);
  offset++;
  const sLength = signature[offset++];
  const s = signature.subarray(offset, offset + sLength);
  const fixed = (part: Buffer) => {
    while (part.length > 32 && part[0] === 0) part = part.subarray(1);
    return Buffer.concat([Buffer.alloc(Math.max(0, 32 - part.length)), part]);
  };
  return Buffer.concat([fixed(r), fixed(s)]);
}

@Injectable()
export class PushService {
  constructor(private readonly db: DatabaseService) {}

  getPublicKey() { return process.env.VAPID_PUBLIC_KEY ?? ''; }

  async saveSubscription(guestId: string, input: any) {
    const endpoint = input?.endpoint;
    const p256dh = input?.keys?.p256dh;
    const auth = input?.keys?.auth;
    if (typeof endpoint !== 'string' || endpoint.length > 2048 || typeof p256dh !== 'string' || typeof auth !== 'string') {
      throw new BadRequestException('Некоректна push-підписка.');
    }
    const parsed = new URL(endpoint);
    const host = parsed.hostname;
    const allowedHost = host === 'fcm.googleapis.com' || host === 'web.push.apple.com' || host === 'push.services.mozilla.com' || host.endsWith('.push.services.mozilla.com') || host.endsWith('.notify.windows.com');
    if (parsed.protocol !== 'https:' || !allowedHost) throw new BadRequestException('Невідомий push-сервіс.');

    const repo = this.db.repo(PushSubscription);
    let record = await repo.findOneBy({ endpoint });
    if (record && record.guestId !== guestId) throw new BadRequestException('Ця підписка вже належить іншому профілю.');
    record ??= repo.create({ guestId, endpoint, p256dh, auth });
    record.p256dh = p256dh;
    record.auth = auth;
    await repo.save(record);
    return { ok: true };
  }

  async removeSubscription(guestId: string, endpoint: string) {
    if (endpoint) await this.db.repo(PushSubscription).delete({ guestId, endpoint });
    return { ok: true };
  }

  async notifyGuest(guestId: string | null | undefined, title: string, body: string, url: string) {
    if (!guestId) return { sent: 0, failed: 0, subscriptions: 0 };
    if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) {
      console.error('Push delivery skipped: VAPID keys are missing.');
      return { sent: 0, failed: 0, subscriptions: 0 };
    }
    try {
      const subscriptions = await this.db.repo(PushSubscription).findBy({ guestId });
      if (!subscriptions.length) return { sent: 0, failed: 0, subscriptions: 0 };
      const results = await Promise.all(subscriptions.map(async (subscription) => {
        try {
          await this.send(subscription, { title, body, url });
          return true;
        } catch (error) {
          const status = (error as { statusCode?: number }).statusCode;
          console.error('Push delivery failed', status ?? 'local-error', error instanceof Error ? error.message : error);
          if (status === 404 || status === 410) await this.db.repo(PushSubscription).delete({ id: subscription.id });
          return false;
        }
      }));
      const sent = results.filter(Boolean).length;
      return { sent, failed: results.length - sent, subscriptions: subscriptions.length };
    } catch (error) {
      console.error('Could not load push subscriptions', error);
      return { sent: 0, failed: 1, subscriptions: 0 };
    }
  }

  private async send(subscription: PushSubscription, payload: { title: string; body: string; url: string }) {
    const userPublic = Buffer.from(subscription.p256dh, 'base64url');
    const authSecret = Buffer.from(subscription.auth, 'base64url');
    const serverEcdh = createECDH('prime256v1');
    serverEcdh.generateKeys();
    const serverPublic = serverEcdh.getPublicKey();
    const sharedSecret = serverEcdh.computeSecret(userPublic);
    const authPrk = createHmac('sha256', authSecret).update(sharedSecret).digest();
    const info = Buffer.concat([Buffer.from('WebPush: info\0'), userPublic, serverPublic]);
    const ikm = hkdfExpand(authPrk, info, 32);
    const salt = randomBytes(16);
    const prk = createHmac('sha256', salt).update(ikm).digest();
    const cek = hkdfExpand(prk, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
    const nonce = hkdfExpand(prk, Buffer.from('Content-Encoding: nonce\0'), 12);
    const cipher = createCipheriv('aes-128-gcm', cek, nonce);
    const message = Buffer.concat([Buffer.from(JSON.stringify(payload)), Buffer.from([2])]);
    const encrypted = Buffer.concat([cipher.update(message), cipher.final(), cipher.getAuthTag()]);
    const recordSize = Buffer.alloc(4);
    recordSize.writeUInt32BE(4096);
    const body = Buffer.concat([salt, recordSize, Buffer.from([serverPublic.length]), serverPublic, encrypted]);

    const publicKey = process.env.VAPID_PUBLIC_KEY!;
    const privateBytes = Buffer.from(process.env.VAPID_PRIVATE_KEY!, 'base64url');
    const privateKey = createPrivateKey({
      key: Buffer.concat([Buffer.from('30310201010420', 'hex'), privateBytes, Buffer.from('a00a06082a8648ce3d030107', 'hex')]),
      format: 'der',
      type: 'sec1',
    });
    const origin = new URL(subscription.endpoint).origin;
    const header = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
    const claims = b64u(JSON.stringify({ aud: origin, exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60, sub: process.env.VAPID_SUBJECT ?? 'mailto:admin@example.com' }));
    const input = `${header}.${claims}`;
    const signer = createSign('SHA256');
    signer.update(input);
    const jwt = `${input}.${b64u(joseSignature(signer.sign(privateKey)))}`;
    const response = await fetch(subscription.endpoint, {
      method: 'POST',
      headers: {
        TTL: '86400',
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        Authorization: `vapid t=${jwt}, k=${publicKey}`,
      },
      body,
    });
    if (!response.ok) {
      const details = (await response.text()).slice(0, 250);
      throw Object.assign(new Error(`Push service ${response.status}${details ? `: ${details}` : ''}`), { statusCode: response.status });
    }
  }
}

@Controller('push')
export class PushController {
  constructor(private readonly auth: GuestAuthService, private readonly push: PushService) {}

  @Get('public-key') publicKey() { return { publicKey: this.push.getPublicKey() }; }

  @Post('subscriptions') async subscribe(@Req() request: Request, @Body() body: unknown) {
    return this.push.saveSubscription(await this.auth.guestIdFromRequest(request), body);
  }

  @Delete('subscriptions') async unsubscribe(@Req() request: Request, @Body() body: { endpoint?: string }) {
    return this.push.removeSubscription(await this.auth.guestIdFromRequest(request), body?.endpoint ?? '');
  }

}
