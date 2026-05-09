import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import fs from "fs";
import * as archiverModule from "archiver";

const archiver = ('default' in archiverModule ? archiverModule.default : archiverModule) as any;

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Add API route to download the whole project directory
  app.get("/api/download", (req, res) => {
    res.attachment("project.zip");
    const archive = typeof archiver === 'function' ? archiver("zip", { zlib: { level: 9 } }) : archiver.default("zip", { zlib: { level: 9 } });

    archive.on("error", (err) => {
      res.status(500).send({ error: err.message });
    });

    archive.pipe(res);

    // Append files from the root directory, ignoring node_modules and .git
    const rootPath = process.cwd();
    archive.glob("**/*", {
      cwd: rootPath,
      ignore: ["node_modules/**", "dist/**", ".git/**", ".idx/**"],
      dot: true
    });

    archive.finalize();
  });

  // API route for health
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok", version: "NEWEST" });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
