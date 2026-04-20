import { onTaskType } from '../utils/asyncQueue';
import { log } from '../utils/logger';

export function wireUpNotifications(): void {
    onTaskType('report.created.notification', async (payload) => {
        const { reportId, title, department, createdBy } = payload as {
            reportId: string; title: string; department: string; createdBy: string;
        };

        if (Math.random() < 0.1) {
            throw new Error('Notification service temporarily unavailable (simulated)');
        }

        log.info('Notification dispatched', {
            eventType: 'report.created',
            reportId, title, department, createdBy,
            channel: 'email+slack (simulated)',
        });
    });
}
