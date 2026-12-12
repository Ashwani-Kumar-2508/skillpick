process.on("message", () => process.send(process.memoryUsage().rss / 1048576));
