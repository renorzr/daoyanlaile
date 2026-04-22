import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import ImagePreviewModal from "./components/ImagePreviewModal.jsx";
import ExportPage from "./pages/ExportPage.jsx";
import ScriptPage from "./pages/ScriptPage.jsx";
import SetupPage from "./pages/SetupPage.jsx";
import StoryboardPage from "./pages/StoryboardPage.jsx";
import TimelinePage from "./pages/TimelinePage.jsx";
import { useStoryboardStore } from "../store/storyboardStore.js";

function formatProjectTime(value) {
  if (!value) {
    return "";
  }

  try {
    return new Date(value).toLocaleString();
  } catch {
    return "";
  }
}

const APP_STEPS = ["script", "setup", "storyboard", "timeline", "export"];

function parseRoute(pathname) {
  const match = pathname.match(/^\/projects\/([^/]+)\/(script|setup|storyboard|timeline|export)(?:\/([^/]+))?(?:\/([^/]+))?$/);
  if (!match) {
    return { projectId: undefined, step: undefined, sceneId: undefined, shotId: undefined };
  }

  return {
    projectId: match[1],
    step: match[2],
    sceneId: match[3],
    shotId: match[4],
  };
}

function buildProjectPath(projectId, step, sceneId, shotId) {
  if (!projectId || !step) {
    return "/";
  }

  if (step === "storyboard") {
    return `/projects/${projectId}/storyboard${sceneId ? `/${sceneId}` : ""}${shotId ? `/${shotId}` : ""}`;
  }

  return `/projects/${projectId}/${step}`;
}

export default function App() {
  const [previewAsset, setPreviewAsset] = useState(null);
  const [isProjectMenuOpen, setIsProjectMenuOpen] = useState(false);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const loadProject = useStoryboardStore((state) => state.loadProject);
  const loadProjects = useStoryboardStore((state) => state.loadProjects);
  const createProject = useStoryboardStore((state) => state.createProject);
  const switchProject = useStoryboardStore((state) => state.switchProject);
  const isLoadingProject = useStoryboardStore((state) => state.isLoadingProject);
  const projects = useStoryboardStore((state) => state.projects);
  const currentProjectId = useStoryboardStore((state) => state.currentProjectId);
  const currentProjectMeta = useStoryboardStore((state) => state.currentProjectMeta);
  const route = parseRoute(location.pathname);
  const currentStep = route.step ?? "script";

  useEffect(() => {
    void (async () => {
      const project = await loadProjects();
      if (route.projectId) {
        if (project?.id) {
          await loadProject(route.projectId);
        }
      } else if (project?.id) {
        navigate(buildProjectPath(project.id, "script"), { replace: true });
      }
    })();
  }, [loadProject, loadProjects, navigate, route.projectId]);

  useEffect(() => {
    if (!projects.length) {
      return;
    }

    if (!route.projectId) {
      navigate(buildProjectPath(projects[0].id, "script"), { replace: true });
      return;
    }

    const targetProject = projects.find((project) => project.id === route.projectId);
    if (!targetProject) {
      navigate(buildProjectPath(projects[0].id, "script"), { replace: true });
      return;
    }

    if (currentProjectId !== route.projectId) {
      void switchProject(route.projectId);
    }
  }, [currentProjectId, navigate, projects, route.projectId, switchProject]);

  useEffect(() => {
    if (!previewAsset) {
      return undefined;
    }

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setPreviewAsset(null);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [previewAsset]);

  if (isLoadingProject) {
    return <div className="flex h-screen items-center justify-center text-sm text-gray-500">正在加载项目...</div>;
  }

  return (
    <div className="flex h-screen flex-col bg-white text-gray-900">
      <div className="flex items-center justify-between gap-4 border-b p-4">
        <div className="flex gap-4">
          {APP_STEPS.map((item) => (
            <button
              key={item}
              onClick={() => navigate(buildProjectPath(currentProjectId, item))}
              className={`rounded px-3 py-1 capitalize ${
                currentStep === item ? "bg-black text-white" : "bg-gray-200"
              }`}
            >
              {item}
            </button>
          ))}
        </div>
        <div className="relative">
          <button type="button" className="rounded border px-3 py-2 text-sm" onClick={() => setIsProjectMenuOpen((value) => !value)}>
            {currentProjectMeta ? `${currentProjectMeta.name} (${currentProjectMeta.code})` : "选择短剧项目"}
          </button>
          {isProjectMenuOpen ? (
            <div className="absolute right-0 top-11 z-20 min-w-72 rounded border bg-white p-2 shadow-lg">
              <div className="mb-2 text-xs font-medium text-gray-500">短剧项目</div>
              <div className="max-h-72 space-y-1 overflow-auto">
                {projects.map((project) => (
                  <button
                    key={project.id}
                    type="button"
                    className={`block w-full rounded px-3 py-2 text-left text-sm ${
                      currentProjectId === project.id ? "bg-black text-white" : "hover:bg-gray-100"
                    }`}
                    onClick={() => {
                      setIsProjectMenuOpen(false);
                      navigate(buildProjectPath(project.id, currentStep === "storyboard" ? "storyboard" : currentStep || "script"));
                    }}
                  >
                    <div className="font-medium">{project.name}</div>
                    <div className={`text-xs ${currentProjectId === project.id ? "text-gray-200" : "text-gray-500"}`}>{project.code}</div>
                    <div className={`mt-0.5 text-[11px] ${currentProjectId === project.id ? "text-gray-300" : "text-gray-400"}`}>
                      最近更新：{formatProjectTime(project.updatedAt)}
                    </div>
                  </button>
                ))}
                {projects.length === 0 ? <div className="px-3 py-2 text-sm text-gray-500">还没有短剧项目</div> : null}
              </div>
              <button
                type="button"
                className="mt-2 w-full rounded bg-black px-3 py-2 text-sm text-white"
                onClick={() => {
                  setIsProjectMenuOpen(false);
                  setIsCreateModalOpen(true);
                }}
              >
                新建短剧项目
              </button>
            </div>
          ) : null}
        </div>
      </div>

        <div className="flex-1 overflow-hidden">
        {currentStep === "script" && <ScriptPage />}
        {currentStep === "setup" && <SetupPage onPreviewImage={setPreviewAsset} />}
        {currentStep === "storyboard" && (
          <StoryboardPage
            onPreviewImage={setPreviewAsset}
            routeSceneId={route.sceneId}
            routeShotId={route.shotId}
            onNavigate={(sceneId, shotId) => navigate(buildProjectPath(currentProjectId, "storyboard", sceneId, shotId))}
          />
        )}
        {currentStep === "timeline" && <TimelinePage />}
        {currentStep === "export" && <ExportPage />}
      </div>

      <ImagePreviewModal asset={previewAsset} onClose={() => setPreviewAsset(null)} />
      <CreateProjectModal
        open={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onCreate={async (payload) => {
          const project = await createProject(payload);
          navigate(buildProjectPath(project.id, "script"));
          setIsCreateModalOpen(false);
        }}
      />
    </div>
  );
}

function CreateProjectModal({ open, onClose, onCreate }) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!open) {
    return null;
  }

  const normalizedCode = code.trim().toLowerCase();
  const codeError =
    normalizedCode && !/^[a-z0-9-]+$/.test(normalizedCode)
      ? "短剧代号只能包含小写字母、数字和短横线"
      : "";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded bg-white p-4" onClick={(event) => event.stopPropagation()}>
        <h3 className="mb-3 text-lg font-semibold">新建短剧项目</h3>
        <div className="space-y-3">
          <label className="block">
            <div className="mb-1 text-sm font-medium">短剧代号</div>
            <input className="w-full rounded border px-3 py-2" value={code} onChange={(event) => setCode(event.target.value)} placeholder="例如 battle-bamboo" />
            <div className="mt-1 text-xs text-gray-500">仅支持小写字母、数字和短横线，用于数据库目录和 S3 项目前缀。</div>
            {codeError ? <div className="mt-1 text-xs text-red-600">{codeError}</div> : null}
          </label>
          <label className="block">
            <div className="mb-1 text-sm font-medium">短剧名称</div>
            <input className="w-full rounded border px-3 py-2" value={name} onChange={(event) => setName(event.target.value)} placeholder="例如 山林奇遇" />
          </label>
          {error ? <div className="text-sm text-red-600">{error}</div> : null}
          <div className="flex justify-end gap-2">
            <button type="button" className="rounded border px-3 py-2 text-sm" onClick={onClose}>取消</button>
            <button
              type="button"
              className="rounded bg-black px-3 py-2 text-sm text-white disabled:bg-gray-300"
              disabled={isSubmitting}
              onClick={async () => {
                setError("");
                setIsSubmitting(true);
                try {
                  if (codeError) {
                    throw new Error(codeError);
                  }

                  await onCreate({ code: normalizedCode, name: name.trim() });
                  setCode("");
                  setName("");
                } catch (err) {
                  setError(err instanceof Error ? err.message : "创建项目失败");
                } finally {
                  setIsSubmitting(false);
                }
              }}
            >
              {isSubmitting ? "创建中..." : "创建"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
