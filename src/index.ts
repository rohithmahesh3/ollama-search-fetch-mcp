#!/usr/bin/env node

/**
 * MCP stdio server exposing Ollama web_search and web_fetch as tools.
 *
 * Environment:
 * - OLLAMA_API_KEY (optional): if set, will be used as Authorization Bearer token.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { Ollama, type WebSearchResponse, type WebFetchResponse } from "ollama";
import { z } from "zod";

// ---------------------------------------------------------------------------
// Extended response types
// ---------------------------------------------------------------------------

/**
 * The ollama-js client's WebSearchResult only declares `content`,
 * but the Ollama API actually returns `title`, `url`, and `content` per result.
 * We define the full shape here so callers receive all available fields.
 */
interface WebSearchResult {
  title: string;
  url: string;
  content: string;
}

interface FullWebSearchResponse {
  results: WebSearchResult[];
}

// ---------------------------------------------------------------------------
// Ollama client setup
// ---------------------------------------------------------------------------

const ollamaHeaders: Record<string, string> = {};
if (process.env.OLLAMA_API_KEY) {
  ollamaHeaders["Authorization"] = `Bearer ${process.env.OLLAMA_API_KEY}`;
}

const client = new Ollama({ headers: ollamaHeaders });

// ---------------------------------------------------------------------------
// MCP server
// ---------------------------------------------------------------------------

const server = new McpServer({
  name: "ollama-search-fetch",
  version: "1.0.1",
});

// --- web_search tool --------------------------------------------------------

server.registerTool(
  "web_search",
  {
    description: "Perform a web search using Ollama's hosted search API.",
    inputSchema: z.object({
      query: z
        .string()
        .describe("The search query to run."),
      max_results: z
        .number()
        .int()
        .min(1)
        .max(10)
        .default(3)
        .describe("Maximum number of results to return (default: 3, max: 10)."),
    }),
  },
  async ({ query, max_results }) => {
    try {
      const res: FullWebSearchResponse = await client.webSearch({
        query,
        maxResults: max_results,
      }) as FullWebSearchResponse;

      return {
        content: [{ type: "text" as const, text: JSON.stringify(res, null, 2) }],
      };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        content: [{ type: "text" as const, text: JSON.stringify({ error: message }) }],
        isError: true,
      };
    }
  },
);

// --- web_fetch tool ---------------------------------------------------------

server.registerTool(
  "web_fetch",
  {
    description: "Fetch the content of a web page for the provided URL.",
    inputSchema: z.object({
      url: z
        .string()
        .describe("The absolute URL to fetch."),
    }),
  },
  async ({ url }) => {
    try {
      const res: WebFetchResponse = await client.webFetch({ url });

      return {
        content: [{ type: "text" as const, text: JSON.stringify(res, null, 2) }],
      };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        content: [{ type: "text" as const, text: JSON.stringify({ error: message }) }],
        isError: true,
      };
    }
  },
);

// ---------------------------------------------------------------------------
// Start the server
// ---------------------------------------------------------------------------

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("ollama-search-fetch MCP server running on stdio");
}

main().catch((error) => {
  console.error("Fatal error in main():", error);
  process.exit(1);
});