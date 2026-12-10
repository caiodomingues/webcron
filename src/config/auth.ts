export const authConfig = {
  apiKeys: (process.env.API_KEYS ?? "")
    .split(",")
    .map((key) => key.trim())
    .filter(Boolean),
};
