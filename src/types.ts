export type TaskType = "image" | "video" | "video_audio" | "script" | "scene_shots";

export type TaskStatus = "pending" | "running" | "done" | "failed";

export type TaskInput = Record<string, unknown>;

export type Asset = {
  id: string;
  taskId?: string;
  url?: string;
  storageKey?: string;
  status: TaskStatus;
  progress: number;
  kind?: "reference" | "generated";
  hasAudio?: boolean;
  shotImageType?: "reference" | "first_frame" | "last_frame";
};

export type Task = {
  id: string;
  projectId: string;
  type: TaskType;
  assetId?: string;
  status: TaskStatus;
  progress: number;
  message?: string;
  input: TaskInput;
  output?: Record<string, unknown>;
  error?: string;
  provider?: "openai" | "gemini" | "kling";
  providerModel?: string;
  providerBaseUrl?: string;
  providerTaskId?: string;
  providerStatus?: string;
  createdAt: number;
  updatedAt: number;
};

export type ProjectMeta = {
  id: string;
  code: string;
  name: string;
  dbPath: string;
  createdAt: number;
  updatedAt: number;
};

export type Character = {
  id: number;
  name: string;
  desc: string;
  img?: string;
  referenceImages?: Asset[];
  selectedReferenceImageId?: string;
  propIds?: number[];
};

export type Environment = {
  id: number;
  name: string;
  desc: string;
  lastPanoramaDescription?: string;
  panoramaImages?: Asset[];
  selectedPanoramaImageId?: string;
  referenceImages?: Asset[];
  selectedReferenceImageId?: string;
};

export type Scene = {
  id: number;
  name?: string;
  desc: string;
  environmentId?: number;
  img?: string;
  characterIds?: number[];
  propIds?: number[];
};

export type SceneDraft = {
  id: number;
  name?: string;
  desc: string;
  environmentDesc: string;
  img?: string;
  characterIds?: number[];
  propIds?: number[];
};

export type Prop = {
  id: number;
  name: string;
  desc: string;
  img?: string;
  referenceImages?: Asset[];
  selectedReferenceImageId?: string;
};

export type ShotDraft = {
  id: number;
  order?: number;
  description: string;
  dialogue: string;
  camera: string;
  referenceFrameDescription?: string;
  firstFrameDescription?: string;
  lastFrameDescription?: string;
  sceneId: number;
  characterIds: number[];
  propIds: number[];
};

export type ScriptAnalysisResult = {
  characters: Character[];
  scenes: SceneDraft[];
  props: Prop[];
  shots: ShotDraft[];
};

export type RoughScriptAnalysisResult = {
  characters: Character[];
  scenes: SceneDraft[];
  props: Prop[];
};

export type ProjectShot = {
  id: number;
  order: number;
  description: string;
  dialogue: string;
  camera: string;
  referenceFrameDescription: string;
  firstFrameDescription: string;
  lastFrameDescription: string;
  sceneId: number;
  characterIds: number[];
  propIds: number[];
  environmentImageIds: string[];
  images: Asset[];
  videos: Asset[];
  selectedReferenceImageId?: string;
  selectedVideoId?: string;
  selectedFirstFrameImageId?: string;
  selectedLastFrameImageId?: string;
  useLastFrameAsFirstFrameReference: boolean;
  useFirstFrameAsLastFrameReference: boolean;
  videoImageMode: "reference" | "frame_pair";
  videoMode: "std" | "pro";
  videoDuration: string;
  videoAspectRatio: "16:9" | "9:16" | "1:1";
  videoSound: "on" | "off";
  videoPrompt: string;
};

export type ProjectState = {
  scriptText: string;
  styleGuide: string;
  environments: Environment[];
  characters: Character[];
  scenes: Scene[];
  props: Prop[];
  shots: ProjectShot[];
};

export type ImageJobInput = {
  projectCode?: string;
  styleGuide?: string;
  shotText: string;
  scene: string;
  characters: string[];
  props: string[];
  referenceImages?: Array<{
    imageUrl: string;
    storageKey?: string;
    mimeType?: string;
    role: "environment" | "character" | "prop" | "shot";
    name?: string;
    desc?: string;
  }>;
};

export type VideoJobInput = {
  projectCode?: string;
  prompt: string;
  styleGuide?: string;
  mode?: "std" | "pro";
  duration?: string;
  aspectRatio?: "16:9" | "9:16" | "1:1";
  sound?: "on" | "off";
  imageList?: Array<{
    imageUrl: string;
    storageKey?: string;
    role: "reference" | "first_frame" | "end_frame";
    name?: string;
  }>;
};

export type VideoAudioJobInput = {
  projectCode?: string;
  shotId: number;
  videoAssetId: string;
  soundEffectPrompt?: string;
};
