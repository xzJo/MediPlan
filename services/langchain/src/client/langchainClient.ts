// services/langchain/src/client/langchainClient.ts
import { ChatOpenAI } from "@langchain/openai";

export const makeOpenAIClient = () => {
  const client = new ChatOpenAI({
    apiKey: process.env.OPENAI_API_KEY!,
    configuration: {
      baseURL: process.env.OPENAI_BASE_URL,
    },
    model: process.env.OPENAI_MODEL || "gpt-6.2-sol",
    modelKwargs: { max_completion_tokens: 2048 },
    timeout: 60_000,
  });

  return client;
};
