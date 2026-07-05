import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CAMERA_FOV } from '../config/constants';

/**
 * 相机 + OrbitControls 管理
 * 阶段一职责：初始化相机和控制器，提供自动定位到地图中心的方法
 */
export class CameraManager {
  public readonly camera: THREE.PerspectiveCamera;
  public readonly controls: OrbitControls;

  constructor(domElement: HTMLElement) {
    // 创建透视相机
    const aspect = domElement.clientWidth / domElement.clientHeight || 16 / 9;
    this.camera = new THREE.PerspectiveCamera(CAMERA_FOV, aspect, 0.1, 2000);
    this.camera.position.set(0, 120, 120);

    // 轨道控制器
    this.controls = new OrbitControls(this.camera, domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;

    // 限制视角范围（防止看到地图底部）
    this.controls.maxPolarAngle = Math.PI / 2 - 0.05;
    this.controls.minDistance = 20;
    this.controls.maxDistance = 500;
  }

  /**
   * 根据地图尺寸自动定位相机
   *
   * 地图在 XZ 水平面，相机从 +Y 方向俯瞰。
   * 核心公式：distance = (mapSize / 2) / tan(fov/2) / fillRatio
   *
   * @param mapCenter 地图中心世界坐标（XZ 平面，y=0）
   * @param mapSize   地图归一化尺寸
   */
  repositionForMap(mapCenter: THREE.Vector3, mapSize: number): void {
    const fovRad = (this.camera.fov * Math.PI) / 180;
    // fillRatio=1.15 让地图几乎填满视野（>1 意味着轻微裁切边缘）
    const distance = (mapSize / 2) / Math.tan(fovRad / 2) / 1.5;

    // 相机在 +Y 方向（上方），略偏后(+Z)偏右(+X)，俯瞰地图
    const height = distance;
    const offsetX = distance * 0;
    const offsetZ = distance * 0.75;

    this.camera.position.set(
      0, // mapCenter.x + offsetX,
      height,
      mapCenter.z + offsetZ
    );
    this.controls.target.copy(mapCenter);
    this.controls.update();

    console.log(`[Camera] 定位完成: pos=(${this.camera.position.x.toFixed(1)}, ${this.camera.position.y.toFixed(1)}, ${this.camera.position.z.toFixed(1)}), target=(${mapCenter.x.toFixed(1)}, ${mapCenter.y.toFixed(1)}, ${mapCenter.z.toFixed(1)}), dist=${distance.toFixed(1)}`);
  }

  /** 更新控制器状态（每帧调用） */
  update(): void {
    this.controls.update();
  }

  /** 窗口 resize 时更新长宽比 */
  onResize(width: number, height: number): void {
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    this.controls.dispose();
  }
}
