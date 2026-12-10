export const logConfig = {
  level: process.env.LOG_LEVEL || (process.env.NODE_ENV === "test" ? "silent" : "info"),
  pretty: process.env.NODE_ENV !== "production",
  prettyOptions: {
    colorize: true,
    translateTime: "SYS:standard",
    ignore: "pid,hostname",
  },
};
