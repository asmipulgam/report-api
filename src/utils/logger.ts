export type Severity = 'debug' | 'info' | 'warn' | 'error';

interface LogLine {
    timestamp: string;
    severity: Severity;
    message: string;
    traceId?: string;
    actorId?: string;
    [extra: string]: unknown;
}

function emit(line: LogLine): void {
    const raw = JSON.stringify(line);
    if (line.severity === 'error') {
        process.stderr.write(raw + '\n');
    } else {
        process.stdout.write(raw + '\n');
    }
}

function buildWriter(severity: Severity) {
    return (message: string, context?: Record<string, unknown>): void => {
        emit({ timestamp: new Date().toISOString(), severity, message, ...context });
    };
}

export const log = {
    debug: buildWriter('debug'),
    info: buildWriter('info'),
    warn: buildWriter('warn'),
    error: buildWriter('error'),
};
