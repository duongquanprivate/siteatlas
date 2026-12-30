import type { TagProvider } from "../types.js";

// TODO: gọi Anthropic vision, ép output theo taxonomy (tool use / JSON schema).
export const claudeProvider: TagProvider = {
  async tag() { throw new Error("not implemented"); },
};
