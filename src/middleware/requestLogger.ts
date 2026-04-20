import { Request, Response, NextFunction } from 'express';
import { log } from '../utils/logger';

export function traceRequests(req: Request, res: Response, next: NextFunction): void {
    const startedAt = Date.now();

    res.on('finish', () => {
        log.info(`${req.method} ${req.path}`, {
            traceId: req.requestId,
            method: req.method,
            route: req.path,
            statusCode: res.statusCode,
            elapsedMs: Date.now() - startedAt,
            actorId: req.user?.sub,
        });
    });

    next();
}
