export declare const MeshoptDecoder: {
  supported: boolean;
  ready: Promise<void>;
  decodeVertexBuffer: (...a: any[]) => void;
  decodeIndexBuffer: (...a: any[]) => void;
  decodeIndexSequence: (...a: any[]) => void;
  decodeGltfBuffer: (...a: any[]) => void;
  useWorkers?: (n: number) => void;
  decodeGltfBufferAsync?: (...a: any[]) => Promise<Uint8Array>;
};
