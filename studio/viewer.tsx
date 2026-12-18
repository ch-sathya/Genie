import { useEffect, useRef } from "react";
import {
  WebGLRenderer,
  PerspectiveCamera,
  HemisphereLight,
  Scene,
  DirectionalLight,
  AnimationMixer,
  Clock,
  Mesh,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
export function Viewer({ src }: { src: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = ref.current!;
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ alpha: true, antialias: true });
    } catch {
      host.textContent = "WebGL unavailable. Download the GLB to view it.";
      return;
    }
    const scene = new Scene(),
      camera = new PerspectiveCamera(45, host.clientWidth / 340, 0.01, 5000);
    camera.position.set(5, 4, 7);
    const controls = new OrbitControls(camera, renderer.domElement);
    const light = new DirectionalLight(0xffffff, 3);
    light.position.set(2, 4, 3);
    scene.add(new HemisphereLight(0xffffff, 0x666699, 1.6), light);
    renderer.setSize(host.clientWidth, 340);
    host.append(renderer.domElement);
    let disposed = false;
    new GLTFLoader().load(src, (model) => {
      if (disposed) return;
      scene.add(model.scene);
      const mixer = new AnimationMixer(model.scene),
        clock = new Clock();
      for (const clip of model.animations) mixer.clipAction(clip).play();
      renderer.setAnimationLoop(() => {
        mixer.update(clock.getDelta());
        controls.update();
        renderer.render(scene, camera);
      });
    });
    return () => {
      disposed = true;
      renderer.setAnimationLoop(null);
      controls.dispose();
      scene.traverse((node) => {
        if (node instanceof Mesh) {
          node.geometry.dispose();
          for (const m of [node.material].flat()) m.dispose();
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [src]);
  return (
    <div ref={ref} className="scene" aria-label="Interactive 3D preview" />
  );
}
