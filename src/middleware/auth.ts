import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { appSettings } from '../config';
import { TokenClaims, UserRole } from '../models/types';
import { log } from '../utils/logger';

declare global {
    namespace Express {
        interface Request {
            user?: TokenClaims;
        }
    }
}

export function verifyIdentity(req: Request, res: Response, next: NextFunction): void {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
        res.status(401).json({
            code: 'UNAUTHORIZED',
            message: 'Missing or malformed Authorization header',
            requestId: req.requestId,
        });
        return;
    }

    try {
        const claims = jwt.verify(authHeader.slice(7), appSettings.tokenSecret) as TokenClaims;
        req.user = claims;
        next();
    } catch (err) {
        log.warn('Token check failed', {
            traceId: req.requestId,
            reason: err instanceof Error ? err.message : 'Unknown',
        });
        res.status(401).json({
            code: 'UNAUTHORIZED',
            message: 'Invalid or expired token',
            requestId: req.requestId,
        });
    }
}

export function requireRole(...acceptedRoles: UserRole[]) {
    return (req: Request, res: Response, next: NextFunction): void => {
        if (!req.user) {
            res.status(401).json({ code: 'UNAUTHORIZED', message: 'Authentication required', requestId: req.requestId });
            return;
        }
        if (!acceptedRoles.includes(req.user.role)) {
            log.warn('Access denied', {
                traceId: req.requestId,
                actorId: req.user.sub,
                actorRole: req.user.role,
                neededRoles: acceptedRoles,
            });
            res.status(403).json({
                code: 'FORBIDDEN',
                message: `Requires one of: ${acceptedRoles.join(', ')}`,
                requestId: req.requestId,
            });
            return;
        }
        next();
    };
}
