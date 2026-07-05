import * as THREE from 'three';
import { geoMercator, GeoProjection } from 'd3-geo';
import {
  PROJECTION_CENTER,
  PROJECTION_SCALE,
  NORMALIZED_SIZE,
  EXTRUDE_DEPTH,
  GEOJSON_URL,
} from '../config/constants';
import type { ProvinceProperties } from '../config/constants';
import { ProvinceMesh } from './ProvinceMesh';
import { ProvinceLabelManager } from './ProvinceLabelManager';
import { mapTexture, MapTexture } from './MapTexture';

interface GeoJSONFeature {
  type: 'Feature';
  properties: ProvinceProperties;
  geometry: {
    type: 'Polygon' | 'MultiPolygon';
    coordinates: number[][][] | number[][][][];
  };
}

interface GeoJSONCollection {
  type: 'FeatureCollection';
  features: GeoJSONFeature[];
}

/**
 * 中国地图主类
 *
 * 阶段一职责：
 * 1. 加载 GeoJSON 数据
 * 2. 墨卡托投影转换（经纬度 → 平面像素）
 * 3. 构建 Shape → ProvinceMesh
 * 4. 归一化 + 居中到原点附近
 *
 * 阶段二新增：
 * 5. Raycaster hover 高亮交互
 */
export class ChinaMap {
  /** 归一化后的目标尺寸 */
  static readonly NORMALIZED_SIZE = NORMALIZED_SIZE;

  /** 所有省份的 Group 容器 */
  public readonly group: THREE.Group = new THREE.Group();

  /** 省份标签管理器（阶段三） */
  public readonly labelManager: ProvinceLabelManager = new ProvinceLabelManager();

  /** 是否加载完毕 */
  public loaded: boolean = false;

  /** Hover 高亮开关（默认开启） */
  public hoverEnabled: boolean = true;

  /** d3 墨卡托投影实例 */
  private projection: GeoProjection;

  // ===== 阶段三：归一化参数缓存（供 lngLatToWorld 复用，避免双重变换）=====
  private _normalizedScale: number = 1;
  private _normalizedOffsetX: number = 0;
  private _normalizedOffsetZ: number = 0;

  // ===== 阶段二：Raycaster 交互 =====
  private readonly raycaster: THREE.Raycaster = new THREE.Raycaster();
  private readonly mouseNDC: THREE.Vector2 = new THREE.Vector2(-999, -999);
  private hoveredMesh: ProvinceMesh | null = null;
  /** 所有可交互的省份 Mesh 引用（raycaster 目标） */
  private interactableMeshes: ProvinceMesh[] = [];
  /** 容器引用（用于设置 cursor 样式） */
  private domContainer: HTMLElement | null = null;

  constructor() {
    this.projection = geoMercator()
      .center(PROJECTION_CENTER)
      .scale(PROJECTION_SCALE)
      .translate([0, 0]);
  }

  /**
   * 加载 GeoJSON 并构建地图
   * 返回 true 表示成功
   */
  async load(): Promise<boolean> {
    try {
      // 阶段四：预加载地形纹理（与 GeoJSON 并行加载）
      console.log('[ChinaMap] 开始加载地形纹理...');
      const texturePromise = mapTexture.load();

      console.log('[ChinaMap] 开始加载 GeoJSON...');
      const response = await fetch(GEOJSON_URL);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data: GeoJSONCollection = await response.json();
      console.log(`[ChinaMap] 加载完成，共 ${data.features.length} 个省份`);

      // 收集省份中心点信息（用于后续创建标签）
      const provinceCenters: Array<{ name: string; center: [number, number] }> = [];

      for (const feature of data.features) {
        const meshes = this.createProvinceMeshes(feature);
        for (const mesh of meshes) {
          this.group.add(mesh);
          this.interactableMeshes.push(mesh);
        }
        // 记录省份名称和中心经纬度
        if (feature.properties.center) {
          provinceCenters.push({
            name: feature.properties.name,
            center: feature.properties.center,
          });
        }
      }

      // 关键步骤：归一化 + 居中（包含挤出高度适配）
      this.normalizeAndCenter();

      // 阶段四：等待纹理加载 → UV 对齐 → 应用到所有省份
      await texturePromise;
      this.applyTerrainTextureToAllProvinces();

      // 阶段三：创建省份标签
      this.createProvinceLabels(provinceCenters);

      this.loaded = true;
      console.log(`[ChinaMap] 地图构建完成，共 ${this.group.children.length} 个省份`);
      return true;
    } catch (error) {
      console.error('[ChinaMap] 加载失败:', error);
      return false;
    }
  }

  /**
   * 将单个 GeoJSON Feature 转换为一组 ProvinceMesh
   * MultiPolygon（如海南）会生成多个 Mesh（主岛 + 各岛屿）
   */
  private createProvinceMeshes(feature: GeoJSONFeature): ProvinceMesh[] {
    const shapes = this.featureToShapes(feature.geometry.coordinates, feature.geometry.type);
    return shapes.map(shape => new ProvinceMesh(shape, feature.properties));
  }

  /**
   * GeoJSON 坐标数组 → THREE.Shape 数组
   *
   * 处理 Polygon 和 MultiPolygon 两种类型：
   * - Polygon: coordinates 是 [ring] → 返回 1 个 Shape
   * - MultiPolygon: coordinates 是 [[ring]] → 每个子多边形返回 1 个 Shape（如海南主岛+各岛屿）
   */
  private featureToShapes(
    coords: number[][][] | number[][][][],
    geomType: 'Polygon' | 'MultiPolygon'
  ): THREE.Shape[] {
    const polygonRings: number[][][] =
      geomType === 'MultiPolygon'
        ? (coords as number[][][][]).map(polygon => polygon[0])
        : [(coords as number[][][])[0]];

    const shapes: THREE.Shape[] = [];

    for (const ring of polygonRings) {
      if (ring.length < 3) continue;

      const shape = new THREE.Shape();
      for (let i = 0; i < ring.length; i++) {
        const [lng, lat] = ring[i];
        const projected = this.projection([lng, lat])!;
        if (i === 0) {
          shape.moveTo(projected[0], projected[1]);
        } else {
          shape.lineTo(projected[0], projected[1]);
        }
      }
      shape.closePath();
      shapes.push(shape);
    }

    return shapes;
  }

  /**
   * 归一化 + 居中 + 挤出高度缩放适配
   *
   * 流程：
   * 1. 计算包围盒
   * 2. 基于 XZ 平面最大边缩放到 NORMALIZED_SIZE
   * 3. Y 轴方向按 EXTRUDE_DEPTH 缩放挤出高度
   * 4. 平移使中心在原点
   */
  private normalizeAndCenter(): void {
    const box = new THREE.Box3().setFromObject(this.group);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    // XZ 平面缩放基准
    const maxDim = Math.max(size.x, size.z);
    const scaleXY = NORMALIZED_SIZE / maxDim;
    // 挤出高度也按比例缩放：目标视觉厚度 ≈ EXTRUDE_DEPTH 世界单位
    const scaleY = EXTRUDE_DEPTH / size.y || scaleXY;

    // 非均匀缩放：XZ 统一缩放地图大小，Y 独立控制挤出厚度
    this.group.scale.set(scaleXY, scaleY, scaleXY);

    // 缓存归一化参数（供 lngLatToWorld 复用，必须在 center 被修改前缓存原始值！）
    this._normalizedScale = scaleXY;
    this._normalizedOffsetX = center.x;   // 缩放前的原始中心 X
    this._normalizedOffsetZ = center.z;   // 缩放前的原始中心 Z

    center.set(center.x * scaleXY, center.y * scaleY, center.z * scaleXY);

    // 移动到原点
    this.group.position.set(-center.x, 0, -center.z);

    console.log(`[ChinaMap] 归一化: size=${size.x.toFixed(1)}×${size.y.toFixed(1)}×${size.z.toFixed(1)} → scale=(${scaleXY.toFixed(4)}, ${scaleY.toFixed(4)}, ${scaleXY.toFixed(4)})`);
  }

  /**
   * 获取地图中心点世界坐标（用于相机定位）
   */
  getMapCenter(): THREE.Vector3 {
    return new THREE.Vector3(this.group.position.x, 0, this.group.position.z);
  }

  /**
   * 经纬度 → 世界坐标（应用与地图相同的投影 + 归一化变换）
   *
   * @param lng 经度
   * @param lat 纬度
   * @returns 归一化后的世界坐标（XZ 平面，Y=0）
   */
  lngLatToWorld(lng: number, lat: number): THREE.Vector3 {
    const projected = this.projection([lng, lat])!;
    // 直接复用 normalizeAndCenter 缓存的缩放和偏移参数
    return new THREE.Vector3(
      (projected[0] - this._normalizedOffsetX) * this._normalizedScale,
      0,
      (projected[1] - this._normalizedOffsetZ) * this._normalizedScale
    );
  }

  // ===== 阶段三：省份标签 =====

  /**
   * 批量创建省份名称标签
   */
  private createProvinceLabels(
    provinceCenters: Array<{ name: string; center: [number, number] }>
  ): void {
    const labels = provinceCenters.map(p => ({
      name: p.name,
      position: this.lngLatToWorld(...p.center),
    }));
    this.labelManager.createLabels(labels);
  }

  // ===== 阶段四：地形纹理 =====

  /**
   * 加载地形纹理 → UV 对齐到地图范围 → 应用到所有省份顶面
   *
   * UV 对齐策略：世界坐标线性映射到 [0,1] UV，纹理完整铺满地图
   */
  private async applyTerrainTextureToAllProvinces(): Promise<void> {
    const texture = mapTexture.getTexture();
    if (!texture) return;

    // 使用地图实际包围盒作为 UV 映射范围
    const box = new THREE.Box3().setFromObject(this.group);
    const mapBounds = {
      minX: box.min.x,
      maxX: box.max.x,
      minZ: box.min.z,
      maxZ: box.max.z,
    };

    console.log(`[ChinaMap] 地图包围盒: X[${mapBounds.minX.toFixed(1)},${mapBounds.maxX.toFixed(1)}] Z[${mapBounds.minZ.toFixed(1)},${mapBounds.maxZ.toFixed(1)}]`);

    // 对每个省份：应用纹理 + 重映射 UV
    for (const province of this.interactableMeshes) {
      province.applyTerrainTexture(texture);

      const fillMesh = province.children[0] as THREE.Mesh;
      if (fillMesh?.geometry) {
        MapTexture.remapUVs(fillMesh, mapBounds);
      }
    }
    console.log(`[ChinaMap] 地形纹理已应用到 ${this.interactableMeshes.length} 个省份`);
  }

  // ===== 鼠标交互（阶段二）=====

  /**
   * 更新鼠标位置（由 App 在 pointermove 时调用）
   * @param screenX 屏幕 X 坐标（clientX）
   * @param screenY 屏幕 Y 坐标（clientY）
   * @param container 容器元素
   */
  updateMousePosition(screenX: number, screenY: number, container: HTMLElement): void {
    if (!this.domContainer) this.domContainer = container;
    const rect = container.getBoundingClientRect();
    // 转为 NDC [-1, 1]
    this.mouseNDC.x = ((screenX - rect.left) / rect.width) * 2 - 1;
    this.mouseNDC.y = -((screenY - rect.top) / rect.height) * 2 + 1;
  }

  /**
   * 执行 raycaster 交互检测（每帧调用）
   * @param camera 相机实例
   */
  updateHover(camera: THREE.Camera): void {
    if (!this.loaded || this.mouseNDC.x < -10) return;

    // 开关关闭时：跳过检测，并清除已有高亮
    if (!this.hoverEnabled) {
      if (this.hoveredMesh) {
        this.hoveredMesh.setHovered(false);
        this.hoveredMesh = null;
        if (this.domContainer) this.domContainer.style.cursor = 'default';
      }
      return;
    }

    this.raycaster.setFromCamera(this.mouseNDC, camera);
    // recursive=true：检测 ProvinceMesh 内部的子 Mesh（Group 本身无几何体）
    const intersects = this.raycaster.intersectObjects(
      this.interactableMeshes,
      true
    );

    if (intersects.length > 0) {
      // 命中的是子 Mesh，向上找 ProvinceMesh Group
      const hit = intersects[0].object;
      const target = (hit.parent instanceof ProvinceMesh ? hit.parent : null);

      if (target && target !== this.hoveredMesh) {
        if (this.hoveredMesh) {
          this.hoveredMesh.setHovered(false);
        }
        this.hoveredMesh = target;
        this.hoveredMesh.setHovered(true);
        if (this.domContainer) this.domContainer.style.cursor = 'pointer';
      } else if (!target && this.hoveredMesh) {
        // 命中了非预期对象，清除高亮
        this.hoveredMesh.setHovered(false);
        this.hoveredMesh = null;
        if (this.domContainer) this.domContainer.style.cursor = 'default';
      }
    } else {
      // 无命中：取消高亮
      if (this.hoveredMesh) {
        this.hoveredMesh.setHovered(false);
        this.hoveredMesh = null;
        if (this.domContainer) this.domContainer.style.cursor = 'default';
      }
    }
  }
}
