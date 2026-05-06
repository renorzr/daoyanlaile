# 导演来了

一个本地运行的 AI 短剧制作工具，包含剧本解析、实体设定、参考图生成、按场景分镜拆解、分镜三图生成和视频生成。

## 演示视频

<iframe
  src="https://player.bilibili.com/player.html?bvid=BV1mcRtBZEGx&page=1"
  width="100%"
  height="480"
  scrolling="no"
  frameborder="no"
  allowfullscreen="true"
></iframe>

如果当前平台不支持嵌入播放器，可直接打开：<https://www.bilibili.com/video/BV1mcRtBZEGx>

## 核心能力

- 多短剧项目隔离
- 每个项目独立 SQLite 数据库
- 图片与视频统一上传到 S3-compatible 存储
- 剧本分阶段解析
  - 粗拆解人物/场景/道具
  - 道具入库
  - 人物与道具关系分析
  - 场景与人物/道具关系分析
- Setup 页面生成参考图
  - 道具
  - 人物
  - 场景
- Storyboard 页面按场景生成分镜
- 每个分镜支持三类图片
  - 参考图
  - 首帧
  - 尾帧
- 视频生成参数预览

## 技术栈

- 前端: React + Vite + Tailwind + Zustand
- 后端: Fastify + TypeScript
- 队列: BullMQ + Redis
- 数据库: better-sqlite3
- 图片生成:
  - OpenAI-compatible
  - Gemini SDK
- 视频生成: Kling OmniVideo
- 对象存储: S3-compatible

## 项目结构

- `src/web/`: 前端应用
- `src/routes/`: 后端 API
- `src/services/`: 业务服务与 prompt 组装
- `src/providers/`: 第三方模型调用封装
- `src/store/`: 项目状态、任务状态、持久化逻辑
- `src/db/`: 项目索引库与项目数据库管理

## 多项目机制

- 项目索引库: `data/projects.db`
- 每个项目独立库: `data/projects/<code>/app.db`
- 前端所有项目相关请求都会显式携带 `projectId`
- 右上角菜单支持:
  - 切换短剧项目
  - 新建短剧项目

新建项目字段:

- `code`: 短剧代号，只允许 `a-z`、`0-9`、`-`
- `name`: 短剧名称

## 运行要求

- Node.js 18+
- Redis
- S3-compatible 对象存储

## 安装

```bash
npm install
```

## 配置

复制 `.env.example` 为 `.env` 并填写。

最关键配置包括:

- OpenAI-compatible 文本/图片模型配置
- Gemini 图片模型配置
- Kling 视频配置
- S3-compatible 存储配置

### S3-compatible 配置

```env
S3_ENDPOINT=
S3_REGION=
S3_BUCKET=
S3_ACCESS_KEY_ID=
S3_SECRET_ACCESS_KEY=
S3_PUBLIC_BASE_URL=
S3_FORCE_PATH_STYLE=false
S3_PREFIX=short-drama
```

对象 key 会自动带项目代号前缀，例如:

```text
short-drama/<project-code>/images/...
short-drama/<project-code>/videos/...
```

### Aliyun OSS 示例

```env
S3_ENDPOINT=https://oss-cn-hangzhou.aliyuncs.com
S3_REGION=cn-hangzhou
S3_BUCKET=your-bucket
S3_ACCESS_KEY_ID=your-access-key-id
S3_SECRET_ACCESS_KEY=your-access-key-secret
S3_PUBLIC_BASE_URL=https://your-bucket.oss-cn-hangzhou.aliyuncs.com
S3_FORCE_PATH_STYLE=false
S3_PREFIX=short-drama
```

### DigitalOcean Spaces 示例

```env
S3_ENDPOINT=https://sgp1.digitaloceanspaces.com
S3_REGION=sgp1
S3_BUCKET=your-bucket
S3_ACCESS_KEY_ID=your-spaces-key
S3_SECRET_ACCESS_KEY=your-spaces-secret
S3_PUBLIC_BASE_URL=https://your-bucket.sgp1.digitaloceanspaces.com
S3_FORCE_PATH_STYLE=false
S3_PREFIX=short-drama
```

## 开发

启动后端:

```bash
npm run dev:server
```

启动前端:

```bash
npm run dev:web
```

## 构建

```bash
npm run build
```

## 当前工作流

1. 新建或切换短剧项目
2. 在 Script 页面输入剧本并执行分析
3. 在 Setup 页面调整人物/场景/道具描述并生成参考图
4. 在 Storyboard 页面按场景生成分镜
5. 为每个分镜分别生成:
   - 参考图
   - 首帧
   - 尾帧
6. 预览视频生成参数后生成视频

## 说明

- 新生成图片和视频默认走 S3-compatible 存储
- 旧的本地 `/assets` 路径目前仅保留兼容能力，不建议再依赖
