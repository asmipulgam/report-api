import { z } from 'zod';

const validCategories = ['travel', 'supplies', 'services', 'equipment', 'other'] as const;
const validPriorities = ['low', 'medium', 'high', 'critical'] as const;

const lineItemShape = z.object({
    description: z.string().min(1).max(500),
    amount: z.number().positive().finite(),
    currency: z.string().length(3).toUpperCase(),
    category: z.enum(validCategories),
    priority: z.enum(validPriorities),
    entryDate: z.string().datetime({ message: 'Must be ISO 8601' }),
    notes: z.string().max(2000).optional(),
});

export const newReportShape = z.object({
    title: z.string().min(1).max(200),
    description: z.string().min(1).max(5000),
    businessKey: z.string().min(1).max(50).regex(
        /^[A-Z]{2,5}-\d{4}-\d{1,6}$/,
        { message: 'Must match pattern like RPT-2024-0042' },
    ),
    department: z.string().min(1).max(100),
    lineItems: z.array(lineItemShape).min(1, 'At least one line item is required'),
    labels: z.array(z.string().min(1).max(50)).max(20).optional().default([]),
});

export type NewReportPayload = z.infer<typeof newReportShape>;

export const editReportShape = z.object({
    title: z.string().min(1).max(200).optional(),
    description: z.string().min(1).max(5000).optional(),
    department: z.string().min(1).max(100).optional(),
    currentStatus: z.enum(['draft', 'submitted', 'approved', 'archived']).optional(),
    lineItems: z.array(lineItemShape).min(1).optional(),
    labels: z.array(z.string().min(1).max(50)).max(20).optional(),
});

export type EditReportPayload = z.infer<typeof editReportShape>;

export const reportQueryShape = z.object({
    view: z.enum(['full', 'compact']).optional().default('full'),
    include: z.string().optional(),
    itemsPage: z.coerce.number().int().positive().optional().default(1),
    itemsPerPage: z.coerce.number().int().positive().max(100).optional().default(20),
    sortBy: z.enum(['entryDate', 'amount', 'priority']).optional().default('entryDate'),
    sortDirection: z.enum(['asc', 'desc']).optional().default('desc'),
    filterPriority: z.enum(validPriorities).optional(),
    filterCategory: z.enum(validCategories).optional(),
});

export type ReportQueryParams = z.infer<typeof reportQueryShape>;
