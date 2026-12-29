import type { TagProvider } from "../types.js";

// TODO: gọi Gemini vision (@google/genai), ép output theo taxonomy bằng responseJsonSchema.
export const geminiProvider: TagProvider = {
  async tag() { throw new Error("not implemented"); },
};
