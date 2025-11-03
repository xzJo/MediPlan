// services/langchain/src/client/langchainClient.ts
import { ChatOpenAI } from "@langchain/openai";

export const makeDeepSeekClient = () => {
  const client = new ChatOpenAI({
    apiKey: process.env.DEEPSEEK_API_KEY!,
    configuration: {
      baseURL: process.env.DEEPSEEK_BASE_URL,
    },
    model: process.env.DEEPSEEK_MODEL || "deepseek-r1",
    temperature: 0, // deterministic for JSON parsing
    maxTokens: 2048,
    timeout: 60_000,
  });

  return client;
};
