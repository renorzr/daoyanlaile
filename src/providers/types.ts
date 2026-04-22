import type { Character, ImageJobInput, RoughScriptAnalysisResult, Scene, ScriptAnalysisResult, ShotDraft, VideoJobInput, Prop } from "../types.js";

export type ProviderTaskState = "queued" | "running" | "done" | "failed";

export type ProviderStatusResult = {
  status: ProviderTaskState;
  progress?: number;
  url?: string;
  storageKey?: string;
  error?: string;
  raw?: unknown;
};

export type ProviderSubmitResult =
  | {
      mode: "immediate";
      url: string;
      storageKey?: string;
      raw?: unknown;
    }
  | {
      mode: "async";
      taskId: string;
      status?: ProviderTaskState;
      raw?: unknown;
    };

export interface ScriptProvider {
  analyzeScript(script: string): Promise<ScriptAnalysisResult>;
  analyzeScriptRough(script: string): Promise<RoughScriptAnalysisResult>;
  analyzePropsDetailed(script: string, roughProps: Prop[], roughCharacters: Character[], roughScenes: Scene[]): Promise<Prop[]>;
  analyzeCharacters(script: string, roughCharacters: Character[], props: Prop[]): Promise<Character[]>;
  analyzeScenes(script: string, roughScenes: Scene[], characters: Character[], props: Prop[]): Promise<Scene[]>;
  analyzeSceneShots(script: string, scene: Scene, characters: Character[], props: Prop[]): Promise<ShotDraft[]>;
}

export interface ImageProvider {
  submit(input: ImageJobInput): Promise<ProviderSubmitResult>;
  getStatus(taskId: string): Promise<ProviderStatusResult>;
}

export interface VideoProvider {
  submit(input: VideoJobInput): Promise<ProviderSubmitResult>;
  getStatus(taskId: string): Promise<ProviderStatusResult>;
}
