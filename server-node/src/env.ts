// Everything about the server which is set by whoever runs it.
export const env = {
  port: Number(process.env["PORT"] ?? "") || 8080,
} as const;
