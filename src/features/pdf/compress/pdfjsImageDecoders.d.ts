/** The parts of pdf.js's standalone image decoders the Compress PDF worker uses. */
declare module 'pdfjs-dist/image_decoders/pdf.image_decoders.mjs' {
  export class JpegImage {
    constructor(options?: { colorTransform?: number; decodeTransform?: number[] | null });
    height: number;
    numComponents: number;
    width: number;
    parse(data: Uint8Array): void;
    getData(options: { forceRGB?: boolean; height: number; isSourcePDF?: boolean; width: number }): Uint8ClampedArray;
  }

  export class JpxImage {
    static get instance(): JpxImage;
    static setOptions(options: { useWasm: boolean; useWorkerFetch: boolean; wasmUrl: string }): void;
    static parseImageProperties(data: Uint8Array): { componentsCount: number; height: number; width: number };
    decode(data: Uint8Array, options?: { numComponents?: number; reducePower?: number }): Promise<Uint8Array>;
  }
}
