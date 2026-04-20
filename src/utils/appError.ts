export class RouteError extends Error {
    constructor(
        public readonly httpStatus: number,
        public readonly errorCode: string,
        readableMessage: string,
    ) {
        super(readableMessage);
        Object.setPrototypeOf(this, RouteError.prototype);
    }
}
