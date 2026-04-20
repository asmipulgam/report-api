import { Report, ChangeRecord, BackgroundTask, FileAttachment } from './types';

class ReportDatabase {
    private reportsById = new Map<string, Report>();
    private reportsByBizKey = new Map<string, string>();
    private changeLog: ChangeRecord[] = [];
    private taskQueue = new Map<string, BackgroundTask>();
    private replayCache = new Map<string, { reportId: string; snapshot: Report }>();

    lookupReport(reportId: string): Report | undefined {
        return this.reportsById.get(reportId);
    }

    lookupByBusinessKey(bizKey: string): Report | undefined {
        const reportId = this.reportsByBizKey.get(bizKey);
        return reportId ? this.reportsById.get(reportId) : undefined;
    }

    persistReport(report: Report): void {
        this.reportsById.set(report.reportId, report);
        this.reportsByBizKey.set(report.businessKey, report.reportId);
    }

    reportExists(reportId: string): boolean {
        return this.reportsById.has(reportId);
    }

    attachFile(reportId: string, file: FileAttachment): boolean {
        const report = this.reportsById.get(reportId);
        if (!report) { return false; }
        report.files.push(file);
        report.updatedAt = new Date().toISOString();
        return true;
    }

    recordChange(entry: ChangeRecord): void {
        this.changeLog.push(entry);
    }

    changesForReport(reportId: string): ChangeRecord[] {
        return this.changeLog.filter((c) => c.reportId === reportId);
    }

    fetchReplay(key: string): { reportId: string; snapshot: Report } | undefined {
        return this.replayCache.get(key);
    }

    storeReplay(key: string, reportId: string, snapshot: Report): void {
        this.replayCache.set(key, { reportId, snapshot });
    }

    persistTask(task: BackgroundTask): void {
        this.taskQueue.set(task.taskId, task);
    }

    lookupTask(taskId: string): BackgroundTask | undefined {
        return this.taskQueue.get(taskId);
    }
}

export const db = new ReportDatabase();
