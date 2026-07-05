import { Clock } from 'three';
import { Scene } from './core/Scene';
import { CameraManager } from './core/Camera';
import { Renderer } from './core/Renderer';
import { ChinaMap } from './map/ChinaMap';

/**
 * 应用主类 — 阶段三版本
 *
 * 职责：组装 Scene / Camera / Renderer / ChinaMap，
 *       启动渲染循环，管理鼠标交互事件，渲染省份标签（CSS2D）
 */
export class App {
  private scene!: Scene;
  private camera!: CameraManager;
  private renderer!: Renderer;
  private chinaMap!: ChinaMap;
  private container!: HTMLElement;
  private clock: Clock = new Clock();
  private animFrameId: number = 0;

  async init(): Promise<void> {
    this.container = document.querySelector<HTMLElement>('.map-area')!;
    if (!this.container) throw new Error('找不到 .map-area 容器');

    // 1. 初始化 Three.js 基础设施（含光照）
    this.scene = new Scene();
    this.camera = new CameraManager(this.container);
    this.renderer = new Renderer(this.container);

    // 2. 加载并构建中国地图（含立体效果）
    this.chinaMap = new ChinaMap();
    const success = await this.chinaMap.load();
    if (!success) {
      console.error('地图加载失败');
      return;
    }

    // 3. 加入场景
    this.scene.add(this.chinaMap.group);
    // 阶段三：加入省份标签
    this.scene.add(this.chinaMap.labelManager.group);

    // 4. 自动定位相机
    const mapCenter = this.chinaMap.getMapCenter();
    this.camera.repositionForMap(mapCenter, ChinaMap.NORMALIZED_SIZE);

    // 5. 绑定鼠标交互事件（阶段二）
    this.bindPointerEvents();

    // 6. 启动渲染循环
    this.startRenderLoop();

    // 7. 监听窗口 resize
    window.addEventListener('resize', this.onWindowResize.bind(this));

    console.log('[App] 初始化完成');
  }

  /** 渲染循环 */
  private startRenderLoop(): void {
    const tick = () => {
      this.animFrameId = requestAnimationFrame(tick);

      this.camera.update();

      // 阶段二：每帧更新 hover 状态
      this.chinaMap.updateHover(this.camera.camera);

      this.renderer.render(this.scene, this.camera.camera);
    };
    tick();
  }

  /** 绑定鼠标事件（用于 raycaster 交互） */
  private bindPointerEvents(): void {
    this.container.addEventListener('pointermove', (e: PointerEvent) => {
      this.chinaMap.updateMousePosition(e.clientX, e.clientY, this.container);
    });
  }

  /** 窗口 resize 处理 */
  private onWindowResize(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;

    this.camera.onResize(w, h);
    this.renderer.onResize(w, h);
  }

  dispose(): void {
    cancelAnimationFrame(this.animFrameId);
    window.removeEventListener('resize', this.onWindowResize.bind(this));
    this.renderer.dispose();
    this.camera.dispose();
  }
}
