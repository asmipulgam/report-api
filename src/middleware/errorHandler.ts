import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { log } from '../utils/logger';
import { ErrorEnvelope } from '../models/types';
import { RouteError } from '../utils/appError';

export function catchAllErrors(
    err: Error,
    req: Request,
    res: Response,
    _next: NextFunction,
): void {
    const traceId = req.requestId;

    if (err instanceof ZodError) {
        const envelope: ErrorEnvelope = {
            code: 'VALIDATION_ERROR',
            message: 'Request validation failed',
            fieldErrors: err.errors.map((e) => ({
                fieldPath: e.path.join('.'),
                reason: e.message,
                errorCode: e.code,
            })),
            requestId: traceId,
        };
        res.status(400).json(envelope);
        return;
    }

    if (err instanceof RouteError) {
        res.status(err.httpStatus).json({
            code: err.errorCode,
            message: err.message,
            requestId: traceId,
        } as ErrorEnvelope);
        return;
    }

    log.error('Unexpected failure', { traceId, errorMessage: err.message, stackTrace: err.stack });
    res.status(500).json({
        code: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred',
        requestId: traceId,
    } as ErrorEnvelope);
}
