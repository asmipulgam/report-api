export type ReportStatus = 'draft' | 'submitted' | 'approved' | 'archived';
export type EntryPriority = 'low' | 'medium' | 'high' | 'critical';
export type EntryCategory = 'travel' | 'supplies' | 'services' | 'equipment' | 'other';
export type UserRole = 'reader' | 'editor' | 'admin';

export interface ReportEntry {
    entryId: string;
    description: string;
    amount: number;
    currency: string;
    category: EntryCategory;
    priority: EntryPriority;
    entryDate: string;
    notes?: string;
    createdAt: string;
    updatedAt: string;
}

export interface ReportComment {
    commentId: string;
    authorId: string;
    body: string;
    postedAt: string;
}

export interface FileAttachment {
    attachmentId: string;
    diskName: string;
    displayName: string;
    mimeType: string;
    byteSize: number;
    diskPath: string;
    uploadedBy: string;
    uploadedAt: string;
}

export interface ReportMetrics {
    totalSpend: number;
    lineItemCount: number;
    averageSpend: number;
    urgentItemCount: number;
    spendByCategory: Record<string, number>;
    spendTrend: 'increasing' | 'decreasing' | 'stable';
}

export interface Report {
    reportId: string;
    title: string;
    description: string;
    businessKey: string;
    currentStatus: ReportStatus;
    department: string;
    ownerId: string;
    lineItems: ReportEntry[];
    discussion: ReportComment[];
    files: FileAttachment[];
    labels: string[];
    revision: number;
    createdAt: string;
    updatedAt: string;
}

export interface AppUser {
    userId: string;
    displayName: string;
    role: UserRole;
}

export interface TokenClaims {
    sub: string;
    username: string;
    role: UserRole;
    iat?: number;
    exp?: number;
}

export interface ChangeRecord {
    recordId: string;
    reportId: string;
    actorId: string;
    actionType: 'create' | 'update' | 'upload_attachment';
    happenedAt: string;
    fieldChanges?: {
        fieldName: string;
        oldValue: unknown;
        newValue: unknown;
    }[];
    idempotencyKey?: string;
}

export type TaskStatus = 'pending' | 'processing' | 'completed' | 'failed' | 'deadLetter';

export interface BackgroundTask {
    taskId: string;
    taskType: string;
    taskPayload: Record<string, unknown>;
    taskStatus: TaskStatus;
    runCount: number;
    retryLimit: number;
    lastFailure?: string;
    createdAt: string;
    updatedAt: string;
}

export interface ErrorEnvelope {
    code: string;
    message: string;
    fieldErrors?: FieldIssue[];
    requestId?: string;
}

export interface FieldIssue {
    fieldPath: string;
    reason: string;
    errorCode: string;
}

export interface PageInfo {
    currentPage: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
}

export interface ReportSnapshot {
    reportId: string;
    title: string;
    currentStatus: ReportStatus;
    department: string;
    totalSpend: number;
    lineItemCount: number;
    createdAt: string;
    updatedAt: string;
}
