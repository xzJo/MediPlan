// services/langchain/src/client/langchainClient.ts
import { ChatOpenAI } from "@langchain/openai";

export const makeDeepSeekClient = () => {
  const client = new ChatOpenAI({
    apiKey: process.env.OPENAI_API_KEY!,
    configuration: {
      baseURL: process.env.OPENAI_BASE_URL,
    },
    model: process.env.OPENAI_MODEL || "gpt-4-turbo",
    temperature: 0, // deterministic for JSON parsing
    maxTokens: 2048,
    timeout: 60_000,
  });

  return client;
};
