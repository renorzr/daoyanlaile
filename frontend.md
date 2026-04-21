你是一个资深前端工程师，请基于我提供的 React + Tailwind UI Demo (`ux.jsx`)，实现一个“AI短剧生成系统”的前端应用。

## 一、目标

将当前纯 UI Demo 改造成：

可交互 + 有状态 + 可调用后端 API 的完整前端。

保留 `ux.jsx` 的页面流程与整体布局：

* 顶部步骤：`script` / `setup` / `storyboard` / `timeline` / `export`
* `StoryboardPage` 仍采用左侧分镜列表 + 右侧详情面板布局

重点页面是：`StoryboardPage`

---

## 二、技术要求

* React（函数组件）
* TailwindCSS
* 状态管理：Zustand
* 异步请求：fetch
* 结构清晰，可扩展

---

## 三、页面与交互基线（基于 `ux.jsx`）

### 1. ScriptPage

* 左侧剧本 textarea
* 右侧展示 AI 解析结果：人物、场景
* 当前阶段允许先使用 mock 数据

### 2. SetupPage

* 展示人物卡片与场景卡片
* 保持 `ux.jsx` 当前信息结构

### 3. StoryboardPage

必须升级为真正可交互的业务页：

* 左侧：分镜列表
* 右侧：当前分镜详情
* 详情区包含：
  * 分镜描述
  * 场景选择
  * 人物列表
  * 图片候选区
  * 视频候选区

### 4. TimelinePage

* 继续保留时间线预览页
* 每个 shot 的缩略资源优先级：
  1. `selectedVideoId`
  2. `selectedImageId`
  3. 空状态占位

### 5. ExportPage

* 暂保留导出按钮 UI
* 不要求接真实导出接口

---

## 四、核心数据结构（必须严格遵守）

前端资源模型需要兼容后端异步任务接口，不能再使用 `string[]`。

```ts
type Asset = {
  id: string
  taskId?: string
  url: string
  status: 'pending' | 'running' | 'done' | 'failed'
  progress: number
}

type Shot = {
  id: number
  text: string
  sceneId: number
  characterIds: number[]

  images: Asset[]
  videos: Asset[]

  selectedImageId?: string
  selectedVideoId?: string
}

type Character = {
  id: number
  name: string
  desc: string
  img: string
}

type Scene = {
  id: number
  desc: string
  img: string
}
```

---

## 五、状态管理要求（必须用 Zustand）

不要像 `ux.jsx` 里那样把整个 `selected shot object` 放在组件内部；必须只保存单一状态源。

推荐 store 结构：

```ts
type StoryboardState = {
  shots: Shot[]
  scenes: Scene[]
  characters: Character[]
  selectedShotId: number

  selectShot: (id: number) => void
  updateShotText: (shotId: number, text: string) => void
  updateShotScene: (shotId: number, sceneId: number) => void

  addImageAsset: (shotId: number, asset: Asset) => void
  updateImageAsset: (shotId: number, assetId: string, patch: Partial<Asset>) => void
  removeImageAsset: (shotId: number, assetId: string) => void
  selectImageAsset: (shotId: number, assetId: string) => void

  addVideoAsset: (shotId: number, asset: Asset) => void
  updateVideoAsset: (shotId: number, assetId: string, patch: Partial<Asset>) => void
  removeVideoAsset: (shotId: number, assetId: string) => void
  selectVideoAsset: (shotId: number, assetId: string) => void

  generateImage: (shotId: number) => Promise<void>
  generateVideo: (shotId: number) => Promise<void>
}
```

要求：

* `selectedShotId` 存在 store 中
* 当前 shot 通过 `shots.find(...)` 推导，不保留副本
* 所有分镜编辑结果都必须回写 store

---

## 六、后端接口契约（必须按此接入）

### 1. 生成图片

`POST /api/generate-image`

请求：

```json
{
  "shotText": "男主站在路灯下",
  "scene": "夜晚城市街道，霓虹灯",
  "characters": ["黑发，冷峻，穿风衣"]
}
```

响应：

```json
{
  "taskId": "xxx"
}
```

### 2. 生成视频

`POST /api/generate-video`

请求：

```json
{
  "imageUrl": "...",
  "shotText": "...",
  "scene": "..."
}
```

响应：

```json
{
  "taskId": "xxx"
}
```

### 3. 查询任务状态

`GET /api/task/:id`

响应：

```json
{
  "status": "pending",
  "progress": 0.2,
  "output": {
    "url": "..."
  }
}
```

注意：

* 前端不能假设生成接口直接返回 `url`
* 必须先拿到 `taskId`，再轮询任务状态

---

## 七、核心功能（重点）

### 1. 分镜选择

* 点击左侧分镜，切换 `selectedShotId`
* 当前选中分镜高亮

### 2. 分镜描述可编辑

* `textarea` 改为可编辑
* 修改后更新对应 shot 的 `text`

### 3. 场景选择

* `select` 改变 `sceneId`
* 更新 store 中对应 shot

### 4. 图片生成（核心）

点击“生成图片”按钮时：

1. 创建本地临时 `Asset`
2. 初始值：

```ts
{
  id: localId,
  url: '',
  status: 'pending',
  progress: 0
}
```

3. 插入到 `shot.images`
4. 调用 `POST /api/generate-image`
5. 拿到 `taskId` 后写回该 asset
6. 轮询 `GET /api/task/:taskId`
7. 任务状态变化时同步更新：
   * `pending` / `running` -> 更新 `status` 和 `progress`
   * `done` -> 写入 `url`、`status='done'`、`progress=1`
   * `failed` -> 标记失败

### 5. 图片选择

* 点击图片卡片 -> 设为 `selectedImageId`
* 选中项加 `ring-2`
* 不要在新图生成完成时自动覆盖用户当前选择

### 6. 图片删除

* hover 显示删除按钮
* 删除对应 image asset
* 若删除的是当前选中图片，需要清空 `selectedImageId`

### 7. 视频生成（结构同图片）

点击“生成视频”按钮时：

1. 必须要求当前 shot 已有 `selectedImageId`
2. 从选中的 image asset 读取 `url`
3. 创建临时 video asset
4. 调用 `POST /api/generate-video`
5. 轮询 `/api/task/:id`
6. 完成后写入 `shot.videos`

### 8. Loading 状态

* 生成中的 asset 显示 skeleton / loading 卡片
* 展示进度值
* 同类操作按钮在请求期间禁止重复点击

---

## 八、轮询要求

必须实现轮询，不要求 WebSocket。

建议规则：

* 轮询间隔：`1000ms`
* 单个任务完成或失败后立即停止轮询
* 页面切换不应丢失已在 store 中的任务状态
* 支持多个 asset 并行生成

可以封装为：

```ts
pollTask(taskId: string, onUpdate: (task) => void): Promise<void>
```

---

## 九、UI 增强要求

* 当前选中分镜：高亮
* 当前选中图片：`ring-2`
* 当前选中视频：同样高亮
* `pending` / `running` 状态：灰块 + spinner + progress
* `failed` 状态：失败文案 + 重试按钮（可选）
* hover 时显示删除按钮
* 未选中图片时，“生成视频”按钮禁用

---

## 十、代码结构要求

建议拆分：

* `pages/StoryboardPage.tsx`
* `components/storyboard/ShotList.tsx`
* `components/storyboard/ShotDetail.tsx`
* `components/storyboard/SceneSelector.tsx`
* `components/storyboard/CharacterList.tsx`
* `components/storyboard/ImagePanel.tsx`
* `components/storyboard/VideoPanel.tsx`
* `store/storyboardStore.ts`
* `lib/api.ts`
* `lib/pollTask.ts`

---

## 十一、不要做的事情

* 不要引入复杂 UI 库（如 antd）
* 不要写 class 组件
* 不要把业务状态放在组件内部
* 不要把任务轮询逻辑散落在多个组件里
* 不要假设生成接口同步返回资源 URL

---

## 十二、输出要求

请输出：

1. Zustand store 实现
2. `StoryboardPage` 完整实现
3. API 调用封装
4. 任务轮询封装
5. 必要组件拆分

确保：

* 保留 `ux.jsx` 的主页面结构
* `StoryboardPage` 可以直接联调异步后端
* 代码可直接运行
