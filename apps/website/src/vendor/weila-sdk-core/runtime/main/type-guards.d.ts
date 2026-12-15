export type JsonValue = JsonValue[] | boolean | null | number | string | {
    [key: string]: JsonValue;
};
declare function isRecord(value: unknown): value is Record<string, JsonValue>;
declare function isString(value: unknown): value is string;
declare function isNumber(value: unknown): value is number;
declare function isCallable(value: unknown): value is (...args: unknown[]) => unknown;
export { isCallable, isNumber, isRecord, isString };
