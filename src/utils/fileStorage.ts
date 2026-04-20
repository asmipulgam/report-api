import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import { appSettings } from '../config';

const hmacSecret = appSettings.tokenSecret;

export interface WriteResult {
    fullPath: string;
    byteSize: number;
}

export function writeToDisk(fileName: string, contents: Buffer): WriteResult {
    const folder = path.resolve(appSettings.fileUpload.diskPath);
    if (!fs.existsSync(folder)) {
        fs.mkdirSync(folder, { recursive: true });
    }

    const fullPath = path.join(folder, fileName);
    fs.writeFileSync(fullPath, contents);

    return { fullPath, byteSize: contents.length };
}

export function mintDownloadToken(
    reportId: string,
    attachmentId: string,
): { signedToken: string; validUntil: string } {
    const validUntil = new Date(
        Date.now() + appSettings.downloadLinkMinutes * 60_000,
    ).toISOString();

    const rawPayload = `${reportId}:${attachmentId}:${validUntil}`;
    const signature = crypto.createHmac('sha256', hmacSecret).update(rawPayload).digest('hex');

    const signedToken = Buffer.from(`${rawPayload}:${signature}`).toString('base64url');
    return { signedToken, validUntil };
}

export function checkDownloadToken(
    signedToken: string,
): { reportId: string; attachmentId: string } | null {
    try {
        const decoded = Buffer.from(signedToken, 'base64url').toString('utf-8');
        const chunks = decoded.split(':');
        if (chunks.length !== 4) { return null; }

        const [reportId, attachmentId, validUntil, givenSig] = chunks;

        const rawPayload = `${reportId}:${attachmentId}:${validUntil}`;
        const expectedSig = crypto.createHmac('sha256', hmacSecret).update(rawPayload).digest('hex');
        if (givenSig !== expectedSig) { return null; }

        if (new Date(validUntil) < new Date()) { return null; }

        return { reportId, attachmentId };
    } catch {
        return null;
    }
}
