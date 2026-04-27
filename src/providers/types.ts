import type { Character, ImageJobInput, RoughScriptAnalysisResult, Scene, SceneDraft, ScriptAnalysisResult, ShotDraft, VideoAudioJobInput, VideoJobInput, Prop } from "../types.js";

export type ProviderTaskState = "queued" | "running" | "done" | "failed";

export type ProviderStatusResult = {
  status: ProviderTaskState;
  progress?: number;
  url?: string;
  audioUrl?: string;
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
  analyzePropsDetailed(script: string, roughProps: Prop[], roughCharacters: Character[], roughScenes: SceneDraft[]): Promise<Prop[]>;
  analyzeCharacters(script: string, roughCharacters: Character[], props: Prop[]): Promise<Character[]>;
  analyzeScenes(script: string, roughScenes: SceneDraft[], characters: Character[], props: Prop[]): Promise<SceneDraft[]>;
  analyzeSceneShots(script: string, scene: Scene, characters: Character[], props: Prop[], sceneEnvironment?: string): Promise<ShotDraft[]>;
}

export interface ImageProvider {
  submit(input: ImageJobInput): Promise<ProviderSubmitResult>;
  getStatus(taskId: string): Promise<ProviderStatusResult>;
}

export interface VideoProvider {
  submit(input: VideoJobInput): Promise<ProviderSubmitResult>;
  getStatus(taskId: string): Promise<ProviderStatusResult>;
}

export interface VideoAudioProvider {
  submit(input: VideoAudioJobInput & { videoUrl: string }): Promise<ProviderSubmitResult>;
  getStatus(taskId: string): Promise<ProviderStatusResult>;
}
