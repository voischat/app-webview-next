declare class CompoUint8Array {
    private compoArrays?;
    private lengthList;
    constructor(compoArrays?: Uint8Array | undefined, lengthList?: number[]);
    putArrays(arrayList: Uint8Array[]): void;
    putArray(array: Uint8Array): void;
    getCompoArray(): Uint8Array | null;
    getCompoLengthList(): number[];
    parseArrayList(): Uint8Array[] | null;
}
export default CompoUint8Array;
