import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import * as THREE from "three";

const DEFAULT_FOV = 75;
const MIN_FOV = 30;
const MAX_FOV = 100;
const CAPTURE_WIDTH = 1600;
const CAPTURE_HEIGHT = 900;

function toDegrees(radians) {
  return (radians * 180) / Math.PI;
}

function normalizeYawDegrees(degrees) {
  const wrapped = ((degrees + 180) % 360 + 360) % 360 - 180;
  return Number(wrapped.toFixed(1));
}

const PanoramaViewer = forwardRef(function PanoramaViewer({ imageUrl, onViewChange }, ref) {
  const mountRef = useRef(null);
  const cameraRef = useRef(null);
  const rendererRef = useRef(null);
  const sceneRef = useRef(null);
  const velocityRef = useRef({ x: 0, y: 0 });
  const yawRef = useRef(0);
  const pitchRef = useRef(0);
  const fovRef = useRef(DEFAULT_FOV);
  const isDraggingRef = useRef(false);
  const lastPosRef = useRef({ x: 0, y: 0 });

  function emitViewChange() {
    onViewChange?.({
      yaw: normalizeYawDegrees(toDegrees(yawRef.current)),
      pitch: Number(toDegrees(pitchRef.current).toFixed(1)),
      fov: Number(fovRef.current.toFixed(1)),
    });
  }

  useImperativeHandle(ref, () => ({
    captureDataUrl() {
      const renderer = rendererRef.current;
      const scene = sceneRef.current;
      const camera = cameraRef.current;
      if (!renderer || !scene || !camera) {
        return undefined;
      }
      camera.rotation.y = yawRef.current;
      camera.rotation.x = pitchRef.current;
      camera.fov = fovRef.current;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);

      const exportCanvas = document.createElement("canvas");
      exportCanvas.width = CAPTURE_WIDTH;
      exportCanvas.height = CAPTURE_HEIGHT;
      const context = exportCanvas.getContext("2d");
      if (!context) {
        return undefined;
      }

      context.drawImage(renderer.domElement, 0, 0, CAPTURE_WIDTH, CAPTURE_HEIGHT);
      return exportCanvas.toDataURL("image/jpeg", 0.85);
    },
  }));

  useEffect(() => {
    if (!mountRef.current || !imageUrl) {
      return undefined;
    }

    const mountNode = mountRef.current;
    const scene = new THREE.Scene();
    sceneRef.current = scene;
    const camera = new THREE.PerspectiveCamera(DEFAULT_FOV, mountNode.clientWidth / mountNode.clientHeight, 1, 1100);
    camera.rotation.order = "YXZ";
    cameraRef.current = camera;
    yawRef.current = 0;
    pitchRef.current = 0;
    fovRef.current = DEFAULT_FOV;
    emitViewChange();

    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(mountNode.clientWidth, mountNode.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    rendererRef.current = renderer;
    mountNode.appendChild(renderer.domElement);

    const geometry = new THREE.SphereGeometry(500, 60, 40);
    geometry.scale(-1, 1, 1);
    const texture = new THREE.TextureLoader().load(imageUrl);
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshBasicMaterial({ map: texture });
    const mesh = new THREE.Mesh(geometry, material);
    scene.add(mesh);

    let animationFrameId = 0;
    const renderFrame = () => {
      animationFrameId = window.requestAnimationFrame(renderFrame);
      velocityRef.current.x *= 0.95;
      velocityRef.current.y *= 0.95;
      yawRef.current += velocityRef.current.x;
      pitchRef.current = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, pitchRef.current + velocityRef.current.y));
      camera.rotation.y = yawRef.current;
      camera.rotation.x = pitchRef.current;
      camera.fov = fovRef.current;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    };

    const handleResize = () => {
      if (!mountNode.clientWidth || !mountNode.clientHeight) {
        return;
      }
      camera.aspect = mountNode.clientWidth / mountNode.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(mountNode.clientWidth, mountNode.clientHeight);
    };

    renderFrame();
    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      window.cancelAnimationFrame(animationFrameId);
      scene.remove(mesh);
      geometry.dispose();
      material.dispose();
      texture.dispose();
      renderer.dispose();
      sceneRef.current = null;
      cameraRef.current = null;
      rendererRef.current = null;
      if (mountNode.contains(renderer.domElement)) {
        mountNode.removeChild(renderer.domElement);
      }
    };
  }, [imageUrl]);

  return (
    <div
      ref={mountRef}
      className="aspect-video w-full cursor-grab overflow-hidden rounded bg-black"
      onMouseDown={(event) => {
        isDraggingRef.current = true;
        lastPosRef.current = { x: event.clientX, y: event.clientY };
      }}
      onMouseUp={() => {
        isDraggingRef.current = false;
      }}
      onMouseLeave={() => {
        isDraggingRef.current = false;
      }}
      onMouseMove={(event) => {
        if (!isDraggingRef.current) {
          return;
        }
        const dx = event.clientX - lastPosRef.current.x;
        const dy = event.clientY - lastPosRef.current.y;
        velocityRef.current.x = dx * 0.002;
        velocityRef.current.y = dy * 0.002;
        lastPosRef.current = { x: event.clientX, y: event.clientY };
        yawRef.current += velocityRef.current.x;
        pitchRef.current = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, pitchRef.current + velocityRef.current.y));
        velocityRef.current.x = 0;
        velocityRef.current.y = 0;
        if (cameraRef.current) {
          cameraRef.current.rotation.y = yawRef.current;
          cameraRef.current.rotation.x = pitchRef.current;
          cameraRef.current.updateProjectionMatrix();
        }
        emitViewChange();
      }}
      onWheel={(event) => {
        event.preventDefault();
        fovRef.current = Math.max(MIN_FOV, Math.min(MAX_FOV, fovRef.current + event.deltaY * 0.05));
        if (cameraRef.current) {
          cameraRef.current.fov = fovRef.current;
          cameraRef.current.updateProjectionMatrix();
        }
        emitViewChange();
      }}
    />
  );
});

export default PanoramaViewer;
