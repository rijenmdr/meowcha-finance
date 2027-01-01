// Provider-neutral object storage contract. Only server code may import this.
export interface StorageAdapter {
  upload(key: string, data: ArrayBuffer, contentType: string): Promise<void>;
  // Returns null when the object doesn't exist.
  read(key: string): Promise<ArrayBuffer | null>;
  move(fromKey: string, toKey: string): Promise<void>;
  delete(keys: string[]): Promise<void>;
}
