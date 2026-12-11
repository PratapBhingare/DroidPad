export {};
declare global {
  interface Window {
    droidpad: {
      getInitial(): Promise<any>;
      getPairingInfo(address: string): Promise<any>;
      refreshCode(address: string): Promise<any>;
      onConnection(callback: (data: any) => void): () => void;
      onPairing(callback: (data: any) => void): () => void;
      onLog(callback: (line: string) => void): () => void;
      onControllerState(callback: (state: any) => void): () => void;
    };
  }
}
