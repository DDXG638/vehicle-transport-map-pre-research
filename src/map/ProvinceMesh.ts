import * as THREE from 'three';
import {
  PROVINCE_COLOR,
  PROVINCE_SIDE_COLOR,
  HOVER_EMISSIVE_COLOR,
  BORDER_COLOR,
  EXTRUDE_BEVEL_ENABLED,
  EXTRUDE_BEVEL_THICKNESS,
  EXTRUDE_BEVEL_SIZE,
  EXTRUDE_BEVEL_SEGMENTS,
} from '../config/constants';
import type { ProvinceProperties } from '../config/constants';

/**
 * 单个省份 → 挤出立体网格 + 边线 + 交互状态
 *
 * 几何体在 XZ 水平平面上，挤出沿 Y 轴向上。
 * 阶段二：ExtrudeGeometry + MeshStandardMaterial + hover 高亮
 */
export class ProvinceMesh extends THREE.Group {
  /** 省份名称 */
  public readonly name: string;

  /** 填充网格（ExtrudeGeometry） */
  private fillMesh: THREE.Mesh;

  /** 顶面材质引用（用于 hover 变色） */
  private topMaterial: THREE.MeshStandardMaterial;

  /** 原始自发光色（用于 hover 恢复） */
  private originalEmissive: THREE.Color = new THREE.Color(0x000000);

  constructor(shape: THREE.Shape, properties: ProvinceProperties) {
    super();

    // ExtrudeGeometry：挤出立体效果
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: 3,                    // 先给一个默认值，后续归一化后 scale 会修正实际视觉高度
      bevelEnabled: EXTRUDE_BEVEL_ENABLED,
      bevelThickness: EXTRUDE_BEVEL_THICKNESS,
      bevelSize: EXTRUDE_BEVEL_SIZE,
      bevelSegments: EXTRUDE_BEVEL_SEGMENTS,
    });
    // 旋转到 XZ 水平面（+Z 为南方）
    geometry.rotateX(Math.PI / 2);

    // 顶面/侧面使用不同材质
    this.topMaterial = new THREE.MeshStandardMaterial({
      color: PROVINCE_COLOR,
      roughness: 0.7,
      metalness: 0.1,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });

    const sideMaterial = new THREE.MeshStandardMaterial({
      color: PROVINCE_SIDE_COLOR,
      roughness: 0.8,
      metalness: 0.05,
    });

    this.fillMesh = new THREE.Mesh(geometry, [this.topMaterial, sideMaterial]);
    this.add(this.fillMesh);

    // 边线（轮廓）— 只绘制顶面边缘
    const edges = new THREE.EdgesGeometry(geometry, 1);
    const lineMaterial = new THREE.LineBasicMaterial({
      color: BORDER_COLOR,
      transparent: true,
      opacity: 0.7,
    });
    const borderLines = new THREE.LineSegments(edges, lineMaterial);
    borderLines.position.y = 0.05;   // 微量偏移避免 z-fighting
    this.add(borderLines);

    this.name = properties.name;
    this.userData.properties = properties;
  }

  /** 设置高亮状态 */
  setHovered(hovered: boolean): void {
    if (hovered) {
      this.topMaterial.emissive.set(HOVER_EMISSIVE_COLOR);
      this.topMaterial.emissiveIntensity = 0.4;
    } else {
      this.topMaterial.emissive.copy(this.originalEmissive);
      this.topMaterial.emissiveIntensity = 0;
    }
  }

  /**
   * 应用地形纹理到顶面材质（阶段四）
   * @param texture 地形纹理实例
   */
  applyTerrainTexture(texture: THREE.Texture): void {
    this.topMaterial.map = texture;
    this.topMaterial.needsUpdate = true;
  }
}
