// Only the binding used by this app. Keep Workers globals out of the browser build.
declare module "cloudflare:workers" {
  export interface WorkersAI {
    run(model: string, input: Record<string, unknown>): Promise<string | {
      response?: unknown;
      text?: string;
      result?: { response?: unknown; text?: string };
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    }>;
  }
  export const env: { AI?: WorkersAI };
}
