import xss from 'xss';

export function scrubText(raw: string): string {
    return xss(raw.trim());
}

export function scrubDeep<T>(input: T): T {
    if (typeof input === 'string') {
        return scrubText(input) as unknown as T;
    }
    if (Array.isArray(input)) {
        return input.map(scrubDeep) as unknown as T;
    }
    if (input !== null && typeof input === 'object') {
        const cleaned: Record<string, unknown> = {};
        for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
            cleaned[key] = scrubDeep(val);
        }
        return cleaned as T;
    }
    return input;
}
