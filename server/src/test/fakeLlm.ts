import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export type Answer = (res: ServerResponse, req: IncomingMessage) => void;

export interface FakeLlm {
  url: string;
  /** Every request the fake model received. */
  calls: { authorization: string | undefined; path: string; body: Record<string, unknown> }[];
  close(): Promise<void>;
}

/** A stand-in OpenAI-compatible server; `answer` writes each response (or never does). */
export async function startFakeLlm(answer: Answer): Promise<FakeLlm> {
  const calls: FakeLlm["calls"] = [];
  const server = createServer((req, res) => {
    let text = "";
    req.on("data", (chunk) => {
      text += String(chunk);
    });
    req.on("end", () => {
      calls.push({
        authorization: req.headers.authorization,
        path: req.url ?? "",
        body: JSON.parse(text) as Record<string, unknown>,
      });
      answer(res, req);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}/v1`,
    calls,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

export const json =
  (status: number, body: unknown): Answer =>
  (res) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  };

export const completion = (content: string): { choices: { message: { content: string } }[] } => ({
  choices: [{ message: { content } }],
});
