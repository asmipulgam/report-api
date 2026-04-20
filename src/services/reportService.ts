import { db } from '../models/store';
import {
    Report, ReportEntry, ReportMetrics, ReportStatus,
    ReportSnapshot, ChangeRecord, TokenClaims,
    EntryPriority, EntryCategory, PageInfo,
} from '../models/types';
import { NewReportPayload, EditReportPayload, ReportQueryParams } from '../validation/reportSchemas';
import { mintId } from '../utils/id';
import { scrubDeep } from '../utils/sanitize';
import { scheduleTask } from '../utils/asyncQueue';
import { RouteError } from '../utils/appError';

const priorityRank: Record<EntryPriority, number> = {
    low: 1, medium: 2, high: 3, critical: 4,
};

const legalTransitions: Record<ReportStatus, ReportStatus[]> = {
    draft: ['submitted'],
    submitted: ['draft', 'approved'],
    approved: ['archived'],
    archived: [],
};

function deriveMetrics(items: ReportEntry[]): ReportMetrics {
    const totalSpend = items.reduce((sum, i) => sum + i.amount, 0);
    const count = items.length;
    const avgSpend = count > 0 ? totalSpend / count : 0;

    const urgentCount = items.filter(
        (i) => i.priority === 'high' || i.priority === 'critical',
    ).length;

    const byCategory: Record<string, number> = {};
    for (const item of items) {
        byCategory[item.category] = (byCategory[item.category] || 0) + item.amount;
    }

    let spendTrend: ReportMetrics['spendTrend'] = 'stable';
    if (count >= 4) {
        const chronological = [...items].sort((a, b) => a.entryDate.localeCompare(b.entryDate));
        const halfway = Math.floor(chronological.length / 2);
        const earlyAvg = chronological.slice(0, halfway).reduce((s, i) => s + i.amount, 0) / halfway;
        const lateAvg = chronological.slice(halfway).reduce((s, i) => s + i.amount, 0) / (count - halfway);
        if (lateAvg > earlyAvg * 1.1) { spendTrend = 'increasing'; }
        else if (lateAvg < earlyAvg * 0.9) { spendTrend = 'decreasing'; }
    }

    return {
        totalSpend,
        lineItemCount: count,
        averageSpend: avgSpend,
        urgentItemCount: urgentCount,
        spendByCategory: byCategory,
        spendTrend,
    };
}

export function buildReport(payload: NewReportPayload, actor: TokenClaims): Report {
    const cleaned = scrubDeep(payload);

    if (db.lookupByBusinessKey(cleaned.businessKey)) {
        throw new RouteError(409, 'DUPLICATE_BUSINESS_KEY',
            `A report with businessKey "${cleaned.businessKey}" already exists`);
    }

    const now = new Date().toISOString();
    const reportId = mintId();

    const lineItems: ReportEntry[] = cleaned.lineItems.map((li) => ({
        ...li,
        entryId: mintId(),
        createdAt: now,
        updatedAt: now,
    }));

    const report: Report = {
        reportId,
        title: cleaned.title,
        description: cleaned.description,
        businessKey: cleaned.businessKey,
        currentStatus: 'draft',
        department: cleaned.department,
        ownerId: actor.sub,
        lineItems,
        discussion: [],
        files: [],
        labels: cleaned.labels ?? [],
        revision: 1,
        createdAt: now,
        updatedAt: now,
    };

    db.persistReport(report);

    db.recordChange({
        recordId: mintId(),
        reportId,
        actorId: actor.sub,
        actionType: 'create',
        happenedAt: now,
    });

    scheduleTask('report.created.notification', {
        reportId,
        title: report.title,
        department: report.department,
        createdBy: actor.username,
    });

    return report;
}

export function reviseReport(
    reportId: string,
    payload: EditReportPayload,
    actor: TokenClaims,
    expectedRevision?: number,
): Report {
    const report = db.lookupReport(reportId);
    if (!report) {
        throw new RouteError(404, 'NOT_FOUND', `Report ${reportId} not found`);
    }

    if (expectedRevision !== undefined && expectedRevision !== report.revision) {
        throw new RouteError(409, 'VERSION_CONFLICT',
            `Expected revision ${expectedRevision} but found ${report.revision}. Re-fetch and retry.`);
    }

    if (report.currentStatus === 'approved') {
        if (actor.role !== 'admin') {
            throw new RouteError(403, 'APPROVAL_LOCK', 'Approved reports can only be modified by admins');
        }
        if (payload.currentStatus && payload.currentStatus !== 'archived') {
            throw new RouteError(422, 'INVALID_TRANSITION', 'Approved reports can only be transitioned to archived');
        }
        const touchedFields = Object.keys(payload).filter((k) => k !== 'currentStatus');
        if (touchedFields.length > 0) {
            throw new RouteError(422, 'APPROVAL_LOCK', 'Only status can be changed on approved reports (to archived)');
        }
    }

    if (report.currentStatus === 'archived') {
        throw new RouteError(422, 'REPORT_ARCHIVED', 'Archived reports cannot be modified');
    }

    if (payload.currentStatus && payload.currentStatus !== report.currentStatus) {
        const allowed = legalTransitions[report.currentStatus];
        if (!allowed.includes(payload.currentStatus)) {
            throw new RouteError(422, 'INVALID_TRANSITION',
                `Cannot go from "${report.currentStatus}" to "${payload.currentStatus}". Allowed: ${allowed.join(', ') || 'none'}`);
        }
    }

    const cleaned = scrubDeep(payload);
    const now = new Date().toISOString();
    const diffs: NonNullable<ChangeRecord['fieldChanges']> = [];

    if (cleaned.title !== undefined && cleaned.title !== report.title) {
        diffs.push({ fieldName: 'title', oldValue: report.title, newValue: cleaned.title });
        report.title = cleaned.title;
    }
    if (cleaned.description !== undefined && cleaned.description !== report.description) {
        diffs.push({ fieldName: 'description', oldValue: report.description, newValue: cleaned.description });
        report.description = cleaned.description;
    }
    if (cleaned.department !== undefined && cleaned.department !== report.department) {
        diffs.push({ fieldName: 'department', oldValue: report.department, newValue: cleaned.department });
        report.department = cleaned.department;
    }
    if (cleaned.currentStatus !== undefined && cleaned.currentStatus !== report.currentStatus) {
        diffs.push({ fieldName: 'currentStatus', oldValue: report.currentStatus, newValue: cleaned.currentStatus });
        report.currentStatus = cleaned.currentStatus;
    }
    if (cleaned.labels !== undefined) {
        diffs.push({ fieldName: 'labels', oldValue: report.labels, newValue: cleaned.labels });
        report.labels = cleaned.labels;
    }
    if (cleaned.lineItems !== undefined) {
        const freshItems: ReportEntry[] = cleaned.lineItems.map((li) => ({
            ...li, entryId: mintId(), createdAt: now, updatedAt: now,
        }));
        diffs.push({ fieldName: 'lineItems', oldValue: `${report.lineItems.length} items`, newValue: `${freshItems.length} items` });
        report.lineItems = freshItems;
    }

    report.revision += 1;
    report.updatedAt = now;
    db.persistReport(report);

    db.recordChange({
        recordId: mintId(),
        reportId,
        actorId: actor.sub,
        actionType: 'update',
        happenedAt: now,
        fieldChanges: diffs,
    });

    return report;
}

export interface FetchReportResult {
    body: Record<string, unknown>;
    pageInfo?: PageInfo;
}

export function fetchReport(reportId: string, query: ReportQueryParams): FetchReportResult {
    const report = db.lookupReport(reportId);
    if (!report) {
        throw new RouteError(404, 'NOT_FOUND', `Report ${reportId} not found`);
    }

    if (query.view === 'compact') {
        const stats = deriveMetrics(report.lineItems);
        const snapshot: ReportSnapshot = {
            reportId: report.reportId,
            title: report.title,
            currentStatus: report.currentStatus,
            department: report.department,
            totalSpend: stats.totalSpend,
            lineItemCount: stats.lineItemCount,
            createdAt: report.createdAt,
            updatedAt: report.updatedAt,
        };
        return { body: snapshot as unknown as Record<string, unknown> };
    }

    const visibleSections = query.include
        ? query.include.split(',').map((s) => s.trim().toLowerCase())
        : ['lineItems', 'discussion', 'metrics', 'files'];

    let items = [...report.lineItems];
    if (query.filterPriority) {
        items = items.filter((i) => i.priority === query.filterPriority);
    }
    if (query.filterCategory) {
        items = items.filter((i) => i.category === (query.filterCategory as EntryCategory));
    }

    items.sort((a, b) => {
        let cmp = 0;
        switch (query.sortBy) {
            case 'amount': cmp = a.amount - b.amount; break;
            case 'priority': cmp = priorityRank[a.priority] - priorityRank[b.priority]; break;
            default: cmp = a.entryDate.localeCompare(b.entryDate); break;
        }
        return query.sortDirection === 'asc' ? cmp : -cmp;
    });

    const totalItems = items.length;
    const { itemsPage, itemsPerPage } = query;
    const totalPages = Math.ceil(totalItems / itemsPerPage);
    const pageSlice = items.slice((itemsPage - 1) * itemsPerPage, itemsPage * itemsPerPage);

    const responseBody: Record<string, unknown> = {
        reportId: report.reportId,
        title: report.title,
        description: report.description,
        businessKey: report.businessKey,
        currentStatus: report.currentStatus,
        department: report.department,
        ownerId: report.ownerId,
        labels: report.labels,
        revision: report.revision,
        createdAt: report.createdAt,
        updatedAt: report.updatedAt,
    };

    if (visibleSections.includes('lineitems')) { responseBody.lineItems = pageSlice; }
    if (visibleSections.includes('discussion')) { responseBody.discussion = report.discussion; }
    if (visibleSections.includes('metrics')) { responseBody.metrics = deriveMetrics(report.lineItems); }
    if (visibleSections.includes('files')) {
        responseBody.files = report.files.map((f) => ({
            attachmentId: f.attachmentId,
            displayName: f.displayName,
            mimeType: f.mimeType,
            byteSize: f.byteSize,
            uploadedBy: f.uploadedBy,
            uploadedAt: f.uploadedAt,
        }));
    }

    return {
        body: responseBody,
        pageInfo: { currentPage: itemsPage, pageSize: itemsPerPage, totalItems, totalPages },
    };
}
