/** WMM (worker wmm, entrypoint WmmRPC): só os métodos usados aqui. */
interface WmmRpc {
  listTools(): Promise<unknown>;
  callTool(name: string, args?: Record<string, unknown>): Promise<unknown>;
  generateSpeech(input: {
    text: string;
    title?: string;
    voiceName?: string;
    languageCode?: string;
    style?: string;
    rewriteForSpeech?: boolean;
    workspaceId?: string;
  }): Promise<unknown>;
  generateImage(input: { prompt: string; title?: string; model?: string; workspaceId?: string }): Promise<unknown>;
}


/** Segredo do link de envio de arquivo (src/envio.ts). */
interface Env {
  ENVIO_ARQUIVOS_KEY?: string;
}
declare namespace Cloudflare {
  interface Env {
    ENVIO_ARQUIVOS_KEY?: string;
  }
}
