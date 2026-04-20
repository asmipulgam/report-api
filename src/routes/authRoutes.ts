import { Router, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { appSettings } from '../config';
import { UserRole } from '../models/types';

const router = Router();

const testAccounts: Record<string, { userId: string; displayName: string; role: UserRole; secret: string }> = {
    admin: { userId: 'user-001', displayName: 'admin', role: 'admin', secret: 'admin123' },
    editor: { userId: 'user-002', displayName: 'editor', role: 'editor', secret: 'editor123' },
    reader: { userId: 'user-003', displayName: 'reader', role: 'reader', secret: 'reader123' },
};

router.post('/token', (req: Request, res: Response) => {
    const { username, password } = req.body as { username?: string; password?: string };

    if (!username || !password) {
        res.status(400).json({ code: 'VALIDATION_ERROR', message: 'username and password required' });
        return;
    }

    const account = testAccounts[username];
    if (!account || account.secret !== password) {
        res.status(401).json({ code: 'INVALID_CREDENTIALS', message: 'Bad username or password' });
        return;
    }

    const signedToken = jwt.sign(
        { sub: account.userId, username: account.displayName, role: account.role },
        appSettings.tokenSecret,
        { expiresIn: appSettings.tokenLifespan },
    );

    res.json({
        token: signedToken,
        expiresIn: appSettings.tokenLifespan,
        user: { id: account.userId, username: account.displayName, role: account.role },
    });
});

export default router;
