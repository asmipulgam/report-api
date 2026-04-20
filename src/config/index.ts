export const appSettings = {
    serverPort: parseInt(process.env.PORT || '3000', 10),
    tokenSecret: process.env.JWT_SECRET || 'dev-secret-change-in-production',
    tokenLifespan: '1h',
    fileUpload: {
        maxSizeMb: 10,
        acceptedTypes: [
            'application/pdf',
            'image/png',
            'image/jpeg',
            'text/csv',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        ],
        diskPath: './uploads',
    },
    downloadLinkMinutes: 15,
    jobQueue: {
        retryLimit: 3,
        retryBaseMs: 1000,
    },
} as const;
