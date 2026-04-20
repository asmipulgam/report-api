import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { stampTraceId } from './middleware/requestId';
import { traceRequests } from './middleware/requestLogger';
import { catchAllErrors } from './middleware/errorHandler';
import reportRoutes from './routes/reportRoutes';
import authRoutes from './routes/authRoutes';
import { wireUpNotifications } from './services/notificationService';

const app = express();

app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '1mb' }));

app.use(stampTraceId);
app.use(traceRequests);

app.use('/api/auth', authRoutes);
app.use('/api/reports', reportRoutes);

app.get('/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.use(catchAllErrors);

wireUpNotifications();

export default app;
