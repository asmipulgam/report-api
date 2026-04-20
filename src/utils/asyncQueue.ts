import { BackgroundTask, TaskStatus } from '../models/types';
import { db } from '../models/store';
import { mintId } from './id';
import { log } from './logger';
import { appSettings } from '../config';

type TaskRunner = (payload: Record<string, unknown>) => Promise<void>;

const registeredRunners = new Map<string, TaskRunner>();

export function onTaskType(taskType: string, runner: TaskRunner): void {
    registeredRunners.set(taskType, runner);
}

export function scheduleTask(taskType: string, payload: Record<string, unknown>): BackgroundTask {
    const now = new Date().toISOString();
    const task: BackgroundTask = {
        taskId: mintId(),
        taskType,
        taskPayload: payload,
        taskStatus: 'pending',
        runCount: 0,
        retryLimit: appSettings.jobQueue.retryLimit,
        createdAt: now,
        updatedAt: now,
    };

    db.persistTask(task);
    log.info('Task scheduled', { taskId: task.taskId, taskType });

    setImmediate(() => executeTask(task.taskId));
    return task;
}

async function executeTask(taskId: string): Promise<void> {
    const task = db.lookupTask(taskId);
    if (!task || task.taskStatus === 'completed' || task.taskStatus === 'deadLetter') {
        return;
    }

    const runner = registeredRunners.get(task.taskType);
    if (!runner) {
        log.error('No runner for task type', { taskId, taskType: task.taskType });
        markTask(task, 'deadLetter', 'No runner registered');
        return;
    }

    task.taskStatus = 'processing';
    task.runCount += 1;
    task.updatedAt = new Date().toISOString();
    db.persistTask(task);

    try {
        await runner(task.taskPayload);
        markTask(task, 'completed');
        log.info('Task finished', { taskId, taskType: task.taskType });
    } catch (err) {
        const failReason = err instanceof Error ? err.message : 'Unknown error';
        log.error('Task blew up', { taskId, taskType: task.taskType, attempt: task.runCount, failReason });

        if (task.runCount >= task.retryLimit) {
            markTask(task, 'deadLetter', failReason);
            log.warn('Task shelved in dead letter', { taskId });
        } else {
            markTask(task, 'pending', failReason);
            const backoffMs = appSettings.jobQueue.retryBaseMs * Math.pow(2, task.runCount - 1);
            setTimeout(() => executeTask(taskId), backoffMs);
        }
    }
}

function markTask(task: BackgroundTask, newStatus: TaskStatus, failReason?: string): void {
    task.taskStatus = newStatus;
    task.updatedAt = new Date().toISOString();
    if (failReason) { task.lastFailure = failReason; }
    db.persistTask(task);
}
