import { v4 as uuidv4 } from 'uuid';

export const mintId = (): string => uuidv4();
export const mintTraceId = (): string => `trace-${uuidv4()}`;
