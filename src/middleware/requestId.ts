import { Request, Response, NextFunction } from 'express';
import { mintTraceId } from '../utils/id';

declare global {
    namespace Express {
        interface Request {
            requestId: string;
        }
    }
}

export function stampTraceId(req: Request, res: Response, next: NextFunction): void {
    const traceId = (req.headers['x-request-id'] as string) || mintTraceId();
    req.requestId = traceId;
    res.setHeader('X-Request-Id', traceId);
    next();
}
