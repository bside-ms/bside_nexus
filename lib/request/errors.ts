// An error with a message for the user, like KeyActionError.
export class RequestActionError extends Error {
    public readonly status: number;

    public constructor(message: string, status = 400) {
        super(message);
        this.name = 'RequestActionError';
        this.status = status;
    }
}
