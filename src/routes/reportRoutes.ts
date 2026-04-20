import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import * as fs from 'fs';
import { verifyIdentity, requireRole } from '../middleware/auth';
import { newReportShape, editReportShape, reportQueryShape } from '../validation/reportSchemas';
import * as reports from '../services/reportService';
import { db } from '../models/store';
import { mintId } from '../utils/id';
import { appSettings } from '../config';
import { writeToDisk, mintDownloadToken, checkDownloadToken } from '../utils/fileStorage';
import { FileAttachment, ChangeRecord } from '../models/types';
import { RouteError } from '../utils/appError';
import { log } from '../utils/logger';

const router = Router();

const uploader = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: appSettings.fileUpload.maxSizeMb * 1024 * 1024 },
});

router.post('/',
    verifyIdentity,
    requireRole('editor', 'admin'),
    (req: Request, res: Response, next: NextFunction) => {
        try {
            const validated = newReportShape.parse(req.body);
            const report = reports.buildReport(validated, req.user!);
            res.status(201).header('Location', `/api/reports/${report.reportId}`).json(report);
        } catch (err) { next(err); }
    },
);

router.get('/:id',
    verifyIdentity,
    requireRole('reader', 'editor', 'admin'),
    (req: Request, res: Response, next: NextFunction) => {
        try {
            const queryParams = reportQueryShape.parse(req.query);
            const result = reports.fetchReport(req.params.id, queryParams);

            const envelope: Record<string, unknown> = { data: result.body };
            if (result.pageInfo) { envelope.pageInfo = result.pageInfo; }
            res.json(envelope);
        } catch (err) { next(err); }
    },
);

router.put('/:id',
    verifyIdentity,
    requireRole('editor', 'admin'),
    (req: Request, res: Response, next: NextFunction) => {
        try {
            const validated = editReportShape.parse(req.body);

            const replayKey = req.headers['idempotency-key'] as string | undefined;
            if (replayKey) {
                const cached = db.fetchReplay(replayKey);
                if (cached && cached.reportId === req.params.id) {
                    log.info('Replaying cached response', { traceId: req.requestId, replayKey });
                    res.json({ data: cached.snapshot });
                    return;
                }
            }

            const ifMatchHeader = req.headers['if-match'] as string | undefined;
            const expectedRevision = ifMatchHeader ? parseInt(ifMatchHeader, 10) : undefined;

            const revised = reports.reviseReport(req.params.id, validated, req.user!, expectedRevision);

            if (replayKey) {
                db.storeReplay(replayKey, req.params.id, revised);
            }

            res.header('ETag', String(revised.revision)).json({ data: revised });
        } catch (err) { next(err); }
    },
);

router.post('/:id/attachment',
    verifyIdentity,
    requireRole('editor', 'admin'),
    uploader.single('file'),
    (req: Request, res: Response, next: NextFunction) => {
        try {
            const targetReportId = req.params.id;
            if (!db.reportExists(targetReportId)) {
                throw new RouteError(404, 'NOT_FOUND', `Report ${targetReportId} not found`);
            }
            if (!req.file) {
                throw new RouteError(400, 'NO_FILE', 'No file provided');
            }

            if (!(appSettings.fileUpload.acceptedTypes as readonly string[]).includes(req.file.mimetype)) {
                throw new RouteError(415, 'UNSUPPORTED_FILE_TYPE',
                    `"${req.file.mimetype}" not allowed. Accepted: ${appSettings.fileUpload.acceptedTypes.join(', ')}`);
            }

            const fileId = mintId();
            const safeDiskName = `${targetReportId}_${fileId}_${Date.now()}`;
            const writeResult = writeToDisk(safeDiskName, req.file.buffer);

            const fileRecord: FileAttachment = {
                attachmentId: fileId,
                diskName: safeDiskName,
                displayName: req.file.originalname,
                mimeType: req.file.mimetype,
                byteSize: writeResult.byteSize,
                diskPath: writeResult.fullPath,
                uploadedBy: req.user!.sub,
                uploadedAt: new Date().toISOString(),
            };

            db.attachFile(targetReportId, fileRecord);

            db.recordChange({
                recordId: mintId(),
                reportId: targetReportId,
                actorId: req.user!.sub,
                actionType: 'upload_attachment',
                happenedAt: fileRecord.uploadedAt,
                fieldChanges: [{ fieldName: 'attachment', oldValue: null, newValue: fileRecord.displayName }],
            } as ChangeRecord);

            const downloadLink = mintDownloadToken(targetReportId, fileId);

            res.status(201).json({
                data: {
                    attachmentId: fileRecord.attachmentId,
                    displayName: fileRecord.displayName,
                    mimeType: fileRecord.mimeType,
                    byteSize: fileRecord.byteSize,
                    uploadedAt: fileRecord.uploadedAt,
                    downloadUrl: `/api/reports/${targetReportId}/attachment/${fileId}/download?token=${downloadLink.signedToken}`,
                    downloadExpiresAt: downloadLink.validUntil,
                },
            });
        } catch (err) { next(err); }
    },
);

router.get('/:id/attachment/:attachmentId/download',
    (req: Request, res: Response, next: NextFunction) => {
        try {
            const rawToken = req.query.token as string;
            if (!rawToken) {
                throw new RouteError(400, 'MISSING_TOKEN', 'Download token is required');
            }

            const tokenData = checkDownloadToken(rawToken);
            if (!tokenData) {
                throw new RouteError(403, 'INVALID_TOKEN', 'Token is invalid or expired');
            }
            if (tokenData.reportId !== req.params.id || tokenData.attachmentId !== req.params.attachmentId) {
                throw new RouteError(403, 'TOKEN_MISMATCH', 'Token does not match requested resource');
            }

            const report = db.lookupReport(req.params.id);
            if (!report) { throw new RouteError(404, 'NOT_FOUND', 'Report not found'); }

            const fileRecord = report.files.find((f) => f.attachmentId === req.params.attachmentId);
            if (!fileRecord) { throw new RouteError(404, 'NOT_FOUND', 'Attachment not found'); }

            if (!fs.existsSync(fileRecord.diskPath)) {
                throw new RouteError(404, 'FILE_MISSING', 'File not found on storage');
            }

            res.setHeader('Content-Type', fileRecord.mimeType);
            res.setHeader('Content-Disposition', `attachment; filename="${fileRecord.displayName}"`);
            fs.createReadStream(fileRecord.diskPath).pipe(res);
        } catch (err) { next(err); }
    },
);

export default router;
