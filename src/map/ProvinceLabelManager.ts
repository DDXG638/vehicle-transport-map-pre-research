import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer';
import { LABEL_OFFSET_Y } from '../config/constants';

/**
 * 省份标签数据
 */
interface LabelData {
  name: string;
  position: THREE.Vector3;
}

/**
 * 省份名称标签管理器
 *
 * 使用 CSS2DObject 实现始终面向相机的 HTML 标签，
 * 自动跟随 3D 地图位置移动。
 */
export class ProvinceLabelManager {
  /** 所有标签的 Group（挂载到场景中） */
  public readonly group: THREE.Group = new THREE.Group();

  /** 标签引用 Map（key=省份名） */
  private labels: Map<string, CSS2DObject> = new Map();

  /**
   * 批量创建所有省份的标签
   *
   * @param provinces 省份数组，每项包含 name 和中心点经纬度
   * @param projection 经纬度 → 平面坐标 的投影函数
   */
  createLabels(provinces: LabelData[]): void {
    for (const province of provinces) {
      const label = this.createLabel(province.name, province.position);
      this.labels.set(province.name, label);
      this.group.add(label);
    }
    console.log(`[ProvinceLabelManager] 已创建 ${this.labels.size} 个省份标签`);
  }

  /**
   * 创建单个省份标签
   */
  private createLabel(name: string, position: THREE.Vector3): CSS2DObject {
    const div = document.createElement('div');
    div.className = 'province-label';
    div.textContent = name;

    const object = new CSS2DObject(div);
    object.position.copy(position);
    object.position.y += LABEL_OFFSET_Y;  /* 标签浮在地图上方 */

    return object;
  }

  /** 显示/隐藏所有标签 */
  setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  /** 销毁所有标签 */
  dispose(): void {
    for (const [name, label] of this.labels) {
      this.group.remove(label);
      label.element.remove();
    }
    this.labels.clear();
  }
}
