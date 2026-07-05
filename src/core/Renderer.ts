import * as THREE from 'three';
import { CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer';

/**
 * 双渲染器封装
 * 阶段三新增：CSS2DRenderer 用于渲染省份名称标签
 */
export class Renderer {
  public readonly instance: THREE.WebGLRenderer;
  public readonly css2d: CSS2DRenderer;
  private readonly container: HTMLElement;

  constructor(container: HTMLElement) {
    this.container = container;

    // WebGL 渲染器（3D 场景）
    this.instance = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
    });
    const rect = container.getBoundingClientRect();
    this.instance.setSize(rect.width, rect.height);
    this.instance.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.instance.setClearColor(0x0a1628, 1);
    container.appendChild(this.instance.domElement);

    // CSS2D 渲染器（HTML 标签，覆盖在 canvas 上方）
    this.css2d = new CSS2DRenderer();
    this.css2d.setSize(rect.width, rect.height);
    this.css2d.domElement.style.position = 'absolute';
    this.css2d.domElement.style.top = '0';
    this.css2d.domElement.style.left = '0';
    this.css2d.domElement.style.pointerEvents = 'none';  /* 不阻挡鼠标事件透传到 canvas */
    container.appendChild(this.css2d.domElement);
  }

  /** 渲染一帧：WebGL + CSS2D */
  render(scene: THREE.Scene, camera: THREE.Camera): void {
    this.instance.render(scene, camera);
    this.css2d.render(scene, camera);
  }

  /** 窗口 resize 时更新两个渲染器尺寸 */
  onResize(width: number, height: number): void {
    this.instance.setSize(width, height);
    this.css2d.setSize(width, height);
  }

  /** 销毁资源 */
  dispose(): void {
    this.instance.dispose();
    if (this.instance.domElement.parentNode) {
      this.instance.domElement.parentNode.removeChild(this.instance.domElement);
    }
    if (this.css2d.domElement.parentNode) {
      this.css2d.domElement.parentNode.removeChild(this.css2d.domElement);
    }
  }
}
