import * as THREE from 'three';
import { BACKGROUND_COLOR } from '../config/constants';

/**
 * Three.js 场景封装 — 阶段二版本（带光照）
 */
export class Scene extends THREE.Scene {
  constructor() {
    super();
    this.background = new THREE.Color(BACKGROUND_COLOR);
    this.setupLights();
  }

  /**
   * 配置光照系统
   * MeshStandardMaterial 需要光照才能显示正确颜色和明暗
   */
  private setupLights(): void {
    // 环境光：提供基础亮度，确保暗部不会全黑
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
    this.add(ambientLight);

    // 主方向光：从右上方照射，产生立体感
    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
    directionalLight.position.set(50, 80, 30);
    this.add(directionalLight);

    // 补光：从左下方弱补光，减少过强阴影
    const fillLight = new THREE.DirectionalLight(0xffffff, 0.25);
    fillLight.position.set(-40, 20, -50);
    this.add(fillLight);
  }
}
