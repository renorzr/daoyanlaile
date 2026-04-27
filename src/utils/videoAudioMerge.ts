import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

async function fetchBuffer(url: string) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch media asset: ${url} (${response.status})`);
  }

  return Buffer.from(await response.arrayBuffer());
}

export async function mergeVideoWithAudio(videoUrl: string, audioUrl: string) {
  const tempDir = await mkdtemp(path.join(tmpdir(), "daoyanlaile-video-audio-"));
  const videoPath = path.join(tempDir, "source-video.mp4");
  const audioPath = path.join(tempDir, "source-audio");
  const outputPath = path.join(tempDir, "merged-video.mp4");

  try {
    const [videoBuffer, audioBuffer] = await Promise.all([fetchBuffer(videoUrl), fetchBuffer(audioUrl)]);
    await writeFile(videoPath, videoBuffer);
    await writeFile(audioPath, audioBuffer);

    await execFileAsync("ffmpeg", [
      "-y",
      "-i",
      videoPath,
      "-i",
      audioPath,
      "-map",
      "0:v:0",
      "-map",
      "1:a:0",
      "-c:v",
      "copy",
      "-c:a",
      "aac",
      "-shortest",
      outputPath,
    ]);

    return readFile(outputPath);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to merge video audio";
    throw new Error(`视频音效合成失败: ${message}`);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}
