# 中国地图数字大屏 - 详细技术实现文档

> 基于需求文档 + 实现方案 + 用户确认事项生成的详细技术设计文档

## 一、项目配置与常量定义

### 1.1 配置文件结构

```typescript
// src/config/constants.ts

/** 地图相关配置 */
export const MAP_CONFIG = {
  /** 地图立体挤出高度 */
  EXTRUDE_DEPTH: 6,
  
  /** 墨卡托投影中心点 [经度, 纬度] */
  PROJECTION_CENTER: [104, 35] as [number, number],
  
  /** 省份默认颜色（科技蓝） */
  DEFAULT_COLOR: '#0a84ff',
  
  /** 省份高亮颜色 */
  HIGHLIGHT_COLOR: '#00d4ff',
  
  /** 省份边线颜色 */
  BORDER_COLOR: '#00ffff',
  
  /** 省份边线宽度 */
  BORDER_WIDTH: 0.5,
} as const;

/** 汽车相关配置 */
export const VEHICLE_CONFIG = {
  /** 最大支持汽车数量 */
  MAX_COUNT: 5000,
  
  /** 汽车模型默认缩放比例 */
  DEFAULT_SCALE: 1.0,
  
  /** 汽车距离地面高度（避免与地图重叠） */
  GROUND_OFFSET: MAP_CONFIG.EXTRUDE_DEPTH + 0.5,
  
  /** 固定显示 tooltip 的距离阈值（km） */
  TOOLTIP_DISTANCE_THRESHOLD: 10,
  
  /** LOD 距离阈值（像素） */
  LOD_THRESHOLDS: {
    HIGH_DETAIL: 500,      // < 500px: 完整模型
    MEDIUM_DETAIL: 1500,   // 500-1500px: 简化模型
    LOW_DETAIL: Infinity,  // > 1500px: 点/图标
  } as const,
  
  /** 动画持续时间（毫秒） */
  ANIMATION_DURATION: 1000,
  
  /** 动画缓动函数类型 */
  EASING: 'easeInOutCubic' as const,
} as const;

/** 相机配置 */
export const CAMERA_CONFIG = {
  /** 初始相机位置 */
  INITIAL_POSITION: { x: 0, y: 300, z: 300 },
  
  /** 相机看向的目标点 */
  LOOK_AT: { x: 0, y: 0, z: 0 },
  
  /** 最小缩放距离 */
  MIN_DISTANCE: 50,
  
  /** 最大缩放距离 */
  MAX_DISTANCE: 800,
  
  /** 是否启用阻尼 */
  ENABLE_DAMPING: true,
  
  /** 阻尼系数 */
  DAMPING_FACTOR: 0.05,
} as const;

/** UI 布局配置 */
export const LAYOUT_CONFIG = {
  /** 网格行数 */
  GRID_ROWS: 3,
  
  /** 网格列数 */
  GRID_COLS: 5,
  
  /** 地图占据的区域（行列从 1 开始计数） */
  MAP_AREA: {
    startRow: 2, endRow: 3,
    startCol: 2, endCol: 4,
  } as const,
} as const;

/** GeoJSON 缓存配置 */
export const GEOJSON_CACHE_CONFIG = {
  /** localStorage 存储键名前缀 */
  STORAGE_KEY_PREFIX: 'map_demo_geojson_',
  
  /** 各数据集的版本号（数据结构变更时递增，使旧缓存失效） */
  VERSIONS: {
    china_full: 'v1',      // 中国省界完整版
    china_outline: 'v1',   // 中国轮廓线
  } as const,
  
  /** 默认过期时间（毫秒），7天 */
  DEFAULT_EXPIRY: 7 * 24 * 60 * 60 * 1000,
  
  /** 是否启用缓存 */
  ENABLED: true,
} as const;
```

---

## 二、模块详细设计

### 2.1 地图模块 (map/)

#### 2.1.1 ChinaMap 主类

```typescript
// src/map/ChinaMap.ts

interface ChinaMapOptions {
  /** 容器尺寸 */
  containerSize: { width: number; height: number };
}

class ChinaMap {
  private scene: THREE.Scene;
  private provinceGroup: THREE.Group;      // 所有省份的组
  private borderGroup: THREE.Group;        // 边线组
  private labelGroup: THREE.Group;         // 标签组
  private provinces: Map<string, ProvinceMesh>; // 省份索引
  
  constructor(scene: THREE.Scene, options: ChinaMapOptions);
  
  /**
   * 异步初始化地图（带 localStorage 缓存）
   * @param geoJsonUrl 阿里云 DataV GeoJSON 地址
   * @param cacheKey 缓存标识（如 'china_full'）
   */
  async init(geoJsonUrl: string, cacheKey: string = 'china_full'): Promise<void>;
  
  /**
   * 内部加载 GeoJSON 的核心逻辑
   * 优先从 localStorage 读取缓存，缓存未命中时请求网络并写入缓存
   */
  private async loadGeoJson(url: string, cacheKey: string): Promise<GeoJSON.FeatureCollection>;
  
  /**
   * 处理窗口大小变化
   * @param newSize 新的容器尺寸
   */
  onResize(newSize: { width: number; height: number }): void;
  
  /** 获取所有省份数据 */
  getProvinces(): ProvinceMesh[];
  
  /** 根据名称获取省份 */
  getProvinceByName(name: string): ProvinceMesh | undefined;
}
```

**核心流程：**

```
init(geoJsonUrl, cacheKey='china_full')
  │
  ├─ 1. 尝试从 localStorage 加载（GeoJsonCache.get）
  │     ├─ 命中且未过期 → 直接使用缓存数据 ✓
  │     └─ 未命中 → 继续步骤 2
  │
  ├─ 2. fetch(geoJsonUrl) 从阿里云 DataV 加载
  │
  ├─ 3. 写入 localStorage 缓存（GeoJsonCache.set）
  │     └─ 下次加载将优先使用缓存
  │
  ├─ 4. 解析 GeoJSON 特征
  │     └─ 遍历 features → 每个 feature 是一个省份
  │
  ├─ 5. 创建墨卡托投影实例
  │     projection = d3.geoMercator()
  │       .center([104, 35])
  │       .scale(calculateScale(containerSize))
  │       .translate([width/2, height/2])
  │
  ├─ 6. 遍历每个省份 feature → ProvinceMesh
  │     ├─ 将地理坐标转换为 Shape
  │     ├─ ExtrudeGeometry 挤出 3D 几何体
  │     ├─ 应用地形纹理材质
  │     ├─ 添加交互事件
  │     └─ 创建省份标签
  │
  ├─ 7. 计算整体包围盒 → UV 映射对齐纹理
  │
  └─ 8. 添加到 scene
```

#### 2.1.2 投影参数计算（参考 threemap-main）

```typescript
// src/map/ChinaMap.ts 中的投影计算

private createProjection(
  size: { width: number; height: number }
): d3.GeoProjection {
  // 参考值：当容器约 1200x600 时，scale ≈ 600-800
  const baseScale = Math.min(size.width, size.height) / 1.8;
  
  return d3.geoMercator()
    .center(MAP_CONFIG.PROJECTION_CENTER)
    .scale(baseScale)
    .translate([size.width / 2, size.height / 2]);
}

/**
 * 经纬度 → 3D 坐标转换
 * @param lng 经度
 * @param lat 纬度
 * @returns THREE.Vector3 (x, 0, z) - y 为高度方向
 */
lngLatToVector3(lng: number, lat: number): THREE.Vector3 {
  const [x, z] = this.projection([lng, lat]) as [number, number];
  return new THREE.Vector3(x, 0, z);
}
```

#### 2.1.3 地形纹理映射（参考 threemap-main 实现）

```typescript
// src/map/MapTexture.ts

class MapTexture {
  private static instance: MapTexture | null = null;
  private terrainTexture: THREE.Texture | null = null;
  
  private constructor() {}
  
  static getInstance(): MapTexture;
  
  /**
   * 加载山体阴影纹理
   * @param url 纹理图片路径
   */
  async loadTerrainTexture(url: string): Promise<THREE.Texture>;
  
  /**
   * 应用纹理到地图材质
   * 关键：UV 对齐算法（参考 threemap-main drawDistrict.ts）
   */
  applyToGeometry(
    geometry: THREE.ExtrudeGeometry,
    mapBounds: { minX: number; maxX: number; minZ: number; maxZ: number },
    texture: THREE.Texture
  ): void;
}

// UV 对齐核心算法
function alignTextureToMap(
  geometry: THREE.ExtrudeGeometry,
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
  texture: THREE.Texture
): void {
  // 1. 计算 UV 缩放比例
  const uvScaleX = 1 / (bounds.maxX - bounds.minX);
  const uvScaleY = 1 / (bounds.maxZ - bounds.minZ);
  
  // 2. 配置纹理参数（与 threemap 一致）
  texture.flipY = true;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(uvScaleX, uvScaleY);
  
  // 3. 更新几何体 UV（如果需要手动调整）
  // 注意：ExtrudeGeometry 会自动生成基础 UV，
  //       这里主要调整 repeat 和 offset 来对齐
}
```

#### 2.1.4 省份网格类

```typescript
// src/map/ProvinceMesh.ts

interface ProvinceData {
  name: string;           // 省份中文名
  adcode: string;         // 行政区划代码
  center: [number, number]; // 中心点经纬度
}

class ProvinceMesh extends THREE.Mesh {
  readonly data: ProvinceData;
  private originalColor: THREE.Color;
  private isHighlighted: boolean = false;
  
  constructor(geometry: THREE.ExtrudeGeometry, data: ProvinceData);
  
  /** 设置高亮状态 */
  setHighlight(highlighted: boolean): void;
  
  /** 鼠标进入事件 */
  onMouseEnter(): void;
  
  /** 鼠标离开事件 */
  onMouseLeave(): void;
}
```

**材质配置（科技蓝 + 地形纹理）：**

```typescript
// 创建省份材质
function createProvinceMaterial(terrainTexture: THREE.Texture): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color: new THREE.Color(MAP_CONFIG.DEFAULT_COLOR),
    map: terrainTexture,           // 山体阴影图作为纹理
    transparent: false,
    side: THREE.FrontSide,
  });
  // 效果：color 与 texture 像素相乘 → 科技蓝底色带地形起伏感
}
```

#### 2.1.5 省份标签（CSS2DObject 方案）

```typescript
// src/map/ProvinceLabel.ts

import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer';

class ProvinceLabelManager {
  private labels: Map<string, CSS2DObject> = new Map();
  
  /**
   * 创建省份标签
   * 标签会自动面向相机（CSS2DObject 特性）
   */
  createLabel(name: string, position: THREE.Vector3): CSS2DObject;
  
  /** 批量创建所有省份标签 */
  createAllLabels(provinces: ProvinceMesh[]): void;
  
  /** 显示/隐藏所有标签 */
  setVisible(visible: boolean): void;
}

// 样式（CSS）
/*
.province-label {
  color: #ffffff;
  font-size: 12px;
  font-weight: bold;
  text-shadow: 0 0 4px rgba(0, 255, 255, 0.8);
  pointer-events: none;  /* 不阻挡鼠标事件 */
  white-space: nowrap;
}
*/
```

---

### 2.2 汽车模块 (vehicle/)

#### 2.2.1 数据结构定义

```typescript
// src/vehicle/types.ts

/** 单辆汽车的完整数据 */
export interface VehicleData {
  /** 唯一标识 */
  id: string;
  
  /** 车牌号 */
  plateNumber: string;
  
  /** 当前位置经纬度 */
  currentPosition: {
    latitude: number;
    longitude: number;
  };
  
  /** 起始点信息 */
  origin: {
    latitude: number;
    longitude: number;
    address: string;
  };
  
  /** 目标点信息 */
  destination: {
    latitude: number;
    longitude: number;
    address: string;
  };
  
  /** 距离终点剩余距离（km） */
  remainingDistance: number;
  
  /** 汽车显示颜色（可选，使用默认颜色如果不指定） */
  color?: string;
}

/** 服务端返回的数据格式 */
export interface VehicleApiResponse {
  vehicles: VehicleData[];
  timestamp: number;
}
```

#### 2.2.2 VehicleManager - 核心管理器

```typescript
// src/vehicle/VehicleManager.ts

class VehicleManager {
  private scene: THREE.Scene;
  private camera: THREE.Camera;
  private raycaster: THREE.Raycaster;
  private mouse: THREE.Vector2;
  
  /** InstancedMesh 用于批量渲染 */
  private instancedMesh: THREE.InstancedMesh | null = null;
  
  /** 活跃车辆索引 */
  private activeVehicles: Map<string, VehicleInstance> = new Map();
  
  /** 对象池 */
  private pool: VehiclePool;
  
  /** Tooltip 管理 */
  private tooltipManager: VehicleTooltipManager;
  
  /** 动画系统 */
  private animationSystem: VehicleAnimationSystem;
  
  constructor(
    scene: THREE.Scene,
    camera: THREE.Camera,
    domElement: HTMLElement
  );
  
  /**
   * 初始化加载汽车模型
   * @param modelPath glTF 模型路径
   */
  async initialize(modelPath: string): Promise<void>;
  
  /**
   * 更新汽车数据（数据刷新时调用）
   * 对比新旧数据，执行增删改操作并触发相应动画
   */
  async updateVehicleData(newData: VehicleData[]): Promise<void>;
  
  /**
   * 每帧更新（在 render loop 中调用）
   * @param delta 距上一帧的时间间隔（ms）
   */
  update(delta: number): void;
  
  /** 处理鼠标移动（用于 Tooltip） */
  handleMouseMove(event: MouseEvent): void;
  
  /** 销毁资源 */
  dispose(): void;
}
```

#### 2.2.3 性能优化：InstancedMesh 实现

```typescript
// src/vehicle/VehicleInstancedRenderer.ts

class VehicleInstancedRenderer {
  private instancedMesh: THREE.InstancedMesh;
  private dummy: THREE.Object3D;
  
  /** 最大实例数量 */
  private maxCount: number = VEHICLE_CONFIG.MAX_COUNT;
  
  /** 当前使用的实例数量 */
  private currentCount: number = 0;
  
  /** 每个实例的数据 */
  private instanceData: InstanceData[] = [];
  
  interface InstanceData {
    id: string;
    position: THREE.Vector3;
    rotation: THREE.Euler;
    scale: THREE.Vector3;
    color: THREE.Color;
    visible: boolean;
  }
  
  constructor(geometry: THREE.BufferGeometry, material: THREE.Material);
  
  /**
   * 更新单个实例
   * @param index 实例索引
   * @param data 实例数据
   */
  setInstanceAt(index: number, data: InstanceData): void;
  
  /**
   * 批量更新所有实例
   * 应在每帧结束时调用一次
   */
  commitUpdates(): void;
  
  /**
   * 获取空闲实例索引
   */
  acquireIndex(): number;
  
  /**
   * 释放实例
   */
  releaseIndex(index: number): void;
  
  /** 获取 InstancedMesh */
  getMesh(): THREE.InstancedMesh;
}

// 使用示例
const renderer = new VehicleInstancedRenderer(carGeometry, carMaterial);

// 更新第 100 号汽车
renderer.setInstanceAt(100, {
  id: 'car-100',
  position: new THREE.Vector3(x, height, z),
  rotation: new THREE.Euler(0, directionAngle, 0),
  scale: new THREE.Vector3(1, 1, 1),
  color: new THREE.Color('#ff6600'),
  visible: true,
});

// 提交更新（只调用一次）
renderer.commitUpdates();
```

**为什么 InstancedMesh 能支持 5000 辆车：**

| 方案 | 5000 辆车的 Draw Call 数 | 内存占用 | GPU 利用率 |
|------|------------------------|---------|-----------|
| 独立 Mesh × 5000 | 5000 次 | ~500MB | 极低 |
| **InstancedMesh** | **1 次** | **~50MB** | **极高** |

#### 2.2.4 汽车方向计算

```typescript
// src/utils/MathUtils.ts

/**
 * 计算两点间的方位角（用于汽车朝向）
 * @param start 起始点经纬度
 * @param end 终止点经纬度
 * @returns 方位角（弧度），以 Y 轴为旋转轴
 */
function calculateBearing(
  start: { lng: number; lat: number },
  end: { lng: number; lat: number }
): number {
  const startLng = (start.lng * Math.PI) / 180;
  const startLat = (start.lat * Math.PI) / 180;
  const endLng = (end.lng * Math.PI) / 180;
  const endLat = (end.lat * Math.PI) / 180;
  
  const dLng = endLng - startLng;
  
  const x = Math.sin(dLng) * Math.cos(endLat);
  const y = Math.cos(startLat) * Math.sin(endLat) -
            Math.sin(startLat) * Math.cos(endLat) * Math.cos(dLng);
  
  let bearing = Math.atan2(x, y);
  
  // 转换为 Three.js 的旋转角度（Y 轴旋转）
  // Three.js 中 Y 轴正向旋转是顺时针，需调整
  return -bearing;
}
```

#### 2.2.5 汽车移动动画系统

```typescript
// src/vehicle/VehicleAnimationSystem.ts

interface AnimationConfig {
  duration: number;        // 动画时长（ms）
  easing: EasingFunction;  // 缓动函数
}

type EasingFunction = (t: number) => number;

/** 预定义缓动函数 */
const Easing = {
  linear: (t: number) => t,
  easeInOutCubic: (t: number) =>
    t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,
};

class VehicleAnimationSystem {
  /** 正在进行中的动画 */
  private activeAnimations: Map<string, VehicleAnimation> = new Map();
  
  /**
   * 开始移动动画
   * @param vehicleId 汽车ID
   * @param fromPosition 起点 3D 坐标
   * @param toPosition 终点 3D 坐标
   * @param fromRotation 起始朝向
   * @param toRotation 终点朝向
   * @param config 动画配置
   */
  startMoveAnimation(
    vehicleId: string,
    fromPosition: THREE.Vector3,
    toPosition: THREE.Vector3,
    fromRotation: number,
    toRotation: number,
    config?: Partial<AnimationConfig>
  ): void;
  
  /**
   * 更新所有动画（每帧调用）
   * @param delta 时间增量
   * @returns 当前活跃的动画更新后的状态 Map
   */
  update(delta: number): Map<string, AnimationState>;
  
  /**
   * 取消某个汽车的动画
   */
  cancelAnimation(vehicleId: string): void;
  
  /** 取消所有动画 */
  cancelAll(): void;
}

interface VehicleAnimation {
  vehicleId: string;
  startPosition: THREE.Vector3;
  endPosition: THREE.Vector3;
  startRotation: number;
  endRotation: number;
  startTime: number;
  duration: number;
  easing: EasingFunction;
  onComplete?: () => void;
}

interface AnimationState {
  vehicleId: string;
  currentPosition: THREE.Vector3;
  currentRotation: number;
  isComplete: boolean;
}
```

**动画更新逻辑：**

```typescript
// update 方法内部实现
update(delta: number): Map<string, AnimationState> {
  const results = new Map<string, AnimationState>();
  const now = performance.now();
  
  for (const [id, anim] of this.activeAnimations) {
    const elapsed = now - anim.startTime;
    let progress = Math.min(elapsed / anim.duration, 1);
    
    // 应用缓动函数
    progress = anim.easing(progress);
    
    // 插值计算当前位置
    const currentPos = new THREE.Vector3().lerpVectors(
      anim.startPosition,
      anim.endPosition,
      progress
    );
    
    // 插值计算当前旋转（注意角度插值问题）
    const currentRot = this.lerpAngle(
      anim.startRotation,
      anim.endRotation,
      progress
    );
    
    results.set(id, {
      vehicleId: id,
      currentPosition: currentPos,
      currentRotation: currentRot,
      isComplete: progress >= 1,
    });
    
    if (progress >= 1) {
      anim.onComplete?.();
      this.activeAnimations.delete(id);
    }
  }
  
  return results;
}
```

#### 2.2.6 Tooltip 系统

```typescript
// src/vehicle/VehicleTooltip.ts

interface TooltipContent {
  plateNumber: string;
  originAddress: string;
  destinationAddress: string;
  distance?: number;  // 仅距离提示时使用
}

class VehicleTooltipManager {
  private tooltipEl: HTMLElement;
  private isVisible: boolean = false;
  
  /** 固定显示的距离提示（≤10km 时） */
  private fixedTooltips: Map<string, HTMLElement> = new Map();
  
  private raycaster: THREE.Raycaster;
  private mouse: THREE.Vector2;
  private camera: THREE.Camera;
  private domElement: HTMLElement;
  
  constructor(camera: THREE.Camera, domElement: HTMLElement);
  
  /**
   * 显示悬浮 tooltip（鼠标 hover 时）
   */
  showHoverTooltip(
    vehicleData: VehicleData,
    screenPosition: { x: number; y: number }
  ): void;
  
  /**
   * 隐藏悬浮 tooltip
   */
  hideHoverTooltip(): void;
  
  /**
   * 显示/更新固定距离提示（≤10km 的车）
   */
  updateDistanceTooltip(
    vehicleId: string,
    vehicleData: VehicleData,
    worldPosition: THREE.Vector3
  ): void;
  
  /**
   * 移除固定距离提示（车消失或距离>10km）
   */
  removeDistanceTooltip(vehicleId: string): void;
  
  /** 将世界坐标转为屏幕坐标 */
  private worldToScreen(position: THREE.Vector3): { x: number; y: number };
}

// HTML 结构模板
/*
<div class="vehicle-tooltip">
  <div class="tooltip-header">🚗 车辆信息</div>
  <div class="tooltip-body">
    <div class="tooltip-row">
      <span class="label">车牌号：</span>
      <span class="value">{plateNumber}</span>
    </div>
    <div class="tooltip-row">
      <span class="label">起始地：</span>
      <span class="value">{originAddress}</span>
    </div>
    <div class="tooltip-row">
      <span class="label">目的地：</span>
      <span class="value">{destinationAddress}</span>
    </div>
  </div>
</div>

<div class="distance-tooltip">
  📍 距目的地还剩 <span class="distance">{distance}km</span>
</div>
*/
```

#### 2.2.7 数据更新与差异对比

```typescript
// src/vehicle/VehicleDataManager.ts

class VehicleDataManager {
  private currentData: Map<string, VehicleData> = new Map();
  
  /**
   * 对比新旧数据，生成变更指令
   * @returns 需要执行的变更列表
   */
  computeDiff(newData: VehicleData[]): DataChangeSet {
    const newDataMap = new Map(newData.map(d => [d.id, d]));
    
    const changes: DataChangeSet = {
      added: [],      // 新出现的车
      removed: [],    // 到达终点消失的车
      moved: [],      // 位置发生变化的车（需要动画）
      unchanged: [],  // 无变化的车
    };
    
    for (const [id, data] of newDataMap) {
      const existing = this.currentData.get(id);
      
      if (!existing) {
        changes.added.push(data);  // 新车出现
      } else if (
        data.currentPosition.latitude !== existing.currentPosition.latitude ||
        data.currentPosition.longitude !== existing.currentPosition.longitude
      ) {
        changes.moved.push({          // 位置变化
          prev: existing,
          curr: data,
        });
      } else {
        changes.unchanged.push(data); // 无变化
      }
    }
    
    // 检测消失的车辆
    for (const [id] of this.currentData) {
      if (!newDataMap.has(id)) {
        changes.removed.push(id);     // 车辆消失
      }
    }
    
    this.currentData = newDataMap;
    return changes;
  }
}

interface DataChangeSet {
  added: VehicleData[];                    // 新增
  removed: string[];                       // 删除（仅 ID）
  moved: Array<{ prev: VehicleData; curr: VehicleData }>;  // 移动
  unchanged: VehicleData[];                // 未变
}
```

---

### 2.3 工具模块 (utils/)

#### 2.3.1 GeoJsonCache - GeoJSON 数据缓存管理

```typescript
// src/utils/GeoJsonCache.ts

interface CacheEntry<T> {
  /** 缓存的数据 */
  data: T;
  /** 写入时间戳 */
  cachedAt: number;
  /** 数据版本号 */
  version: string;
  /** 过期时间戳 */
  expiresAt: number;
}

class GeoJsonCache {
  private prefix: string = GEOJSON_CACHE_CONFIG.STORAGE_KEY_PREFIX;

  /**
   * 从缓存获取 GeoJSON 数据
   * @param key 数据标识（如 'china_full'）
   * @param currentVersion 当前数据版本号
   * @returns 缓存的数据对象，如果缓存不存在/已过期/版本不匹配则返回 null
   */
  get<T>(key: string, currentVersion: string): T | null {
    if (!GEOJSON_CACHE_CONFIG.ENABLED) return null;

    try {
      const storageKey = `${this.prefix}${key}`;
      const raw = localStorage.getItem(storageKey);
      if (!raw) return null;

      const entry: CacheEntry<T> = JSON.parse(raw);

      // 检查版本号（数据结构变更时旧缓存失效）
      if (entry.version !== currentVersion) {
        console.log(`[GeoJsonCache] 版本不匹配，移除旧缓存: ${key}`);
        this.remove(key);
        return null;
      }

      // 检查是否过期
      if (Date.now() > entry.expiresAt) {
        console.log(`[GeoJsonCache] 缓存已过期: ${key}`);
        this.remove(key);
        return null;
      }

      console.log(
        `[GeoJsonCache] 命中缓存: ${key}, ` +
        `缓存于 ${new Date(entry.cachedAt).toLocaleString()}`
      );
      return entry.data;
    } catch (e) {
      console.warn('[GeoJsonCache] 读取缓存失败:', e);
      return null;
    }
  }

  /**
   * 将数据写入缓存
   * @param key 数据标识
   * @param data 要缓存的数据
   * @param version 数据版本号
   * @param expiryMs 过期时间（毫秒），默认 7 天
   */
  set<T>(
    key: string,
    data: T,
    version: string,
    expiryMs?: number
  ): void {
    if (!GEOJSON_CACHE_CONFIG.ENABLED) return;

    try {
      const storageKey = `${this.prefix}${key}`;
      const now = Date.now();
      const entry: CacheEntry<T> = {
        data,
        cachedAt: now,
        version,
        expiresAt: now + (expiryMs ?? GEOJSON_CACHE_CONFIG.DEFAULT_EXPIRY),
      };

      localStorage.setItem(storageKey, JSON.stringify(entry));
      console.log(`[GeoJsonCache] 已写入缓存: ${key}, 大小约 ${(raw.length / 1024).toFixed(1)}KB`);
    } catch (e) {
      // 可能超出 localStorage 容量限制
      if (e instanceof DOMException && e.name === 'QuotaExceededError') {
        console.error('[GeoJsonCache] localStorage 空间不足，无法写入:', key);
      } else {
        console.error('[GeoJsonCache] 写入缓存失败:', e);
      }
    }
  }

  /** 移除指定缓存 */
  remove(key: string): void {
    localStorage.removeItem(`${this.prefix}${key}`);
  }

  /** 清除所有地图相关缓存 */
  clearAll(): void {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(this.prefix)) keysToRemove.push(k);
    }
    keysToRemove.forEach(k => localStorage.removeItem(k));
    console.log(`[GeoJsonCache] 已清除 ${keysToRemove.length} 条缓存`);
  }

  /**
   * 获取缓存状态信息（用于调试）
   */
  getStatus(): Array<{ key: string; size: string; cachedAt: string; expiresAt: string }> {
    const status: Array<{ key: string; size: string; cachedAt: string; expiresAt: string }> = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k?.startsWith(this.prefix)) continue;
      const raw = localStorage.getItem(k)!;
      const entry: CacheEntry<unknown> = JSON.parse(raw);
      status.push({
        key: k.replace(this.prefix, ''),
        size: `${(raw.length / 1024).toFixed(1)} KB`,
        cachedAt: new Date(entry.cachedAt).toLocaleString(),
        expiresAt: new Date(entry.expiresAt).toLocaleString(),
      });
    }
    return status;
  }
}

/** 全局单例 */
export const geoJsonCache = new GeoJsonCache();
```

#### 2.3.2 GeoUtils 地理工具

```typescript
// src/utils/GeoUtils.ts

/**
 * 计算两点间球面距离（Haversine 公式）
 * @returns 距离（公里）
 */
function haversineDistance(
  point1: { lat: number; lng: number },
  point2: { lat: number; lng: number }
): number;

/**
 * 判断点是否在中国边界内（可选优化）
 */
function isInsideChina(lat: number, lng: number): boolean;

/**
 * 将 km 距离转换为 3D 场景中的单位距离
 * （基于投影 scale 进行近似转换）
 */
function kmToSceneUnits(km: number, projection: d3.GeoProjection): number;
```

#### 2.3.2 角度插值工具

```typescript
// src/utils/MathUtils.ts

/**
 * 角度线性插值（处理 ±π 跳变问题）
 */
function lerpAngle(from: number, to: number, t: number): number {
  let diff = to - from;
  
  // 标准化到 [-π, π]
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  
  return from + diff * t;
}
```

---

### 2.4 应用主类

```typescript
// src/App.ts

class App {
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private css2dRenderer: CSS2DRenderer;  // 用于标签渲染
  private controls: OrbitControls;
  
  private chinaMap: ChinaMap;
  private vehicleManager: VehicleManager;
  
  /** DOM 容器 */
  private container: HTMLElement;
  private mapContainer: HTMLElement;
  
  constructor(containerSelector: string);
  
  async init(): Promise<void> {
    // 1. 初始化场景、相机、渲染器、控制器
    this.initThreeJS();
    
    // 2. 初始化中国地图（异步加载 GeoJSON）
    await this.initChinaMap();
    
    // 3. 初始化汽车系统（异步加载 glTF 模型）
    await this.initVehicles();
    
    // 4. 绑定事件监听
    this.bindEvents();
    
    // 5. 启动渲染循环
    this.animate();
  }
  
  /** 渲染循环 */
  private animate = (): void => {
    requestAnimationFrame(this.animate);
    
    const delta = this.clock.getDelta() * 1000; // 转换为 ms
    
    // 更新控制器
    this.controls.update();
    
    // 更新汽车（含动画）
    this.vehicleManager.update(delta);
    
    // 渲染 3D 场景
    this.renderer.render(this.scene, this.camera);
    
    // 渲染 CSS2D 标签
    this.css2dRenderer.render(this.scene, this.camera);
  };
  
  /** 窗口大小变化处理 */
  private onWindowResize(): void;
  
  /**
   * 手动刷新汽车数据（按钮点击时调用）
   */
  async refreshVehicleData(): Promise<void>;
  
  /** 销毁应用 */
  dispose(): void;
}
```

---

## 三、UI 布局设计

### 3.1 页面结构（3行5列网格）

```
┌──────────────────────────────────────────────────────┐
│                   第 1 行                            │
│  [1,1]  │  [1,2]  │  [1,3]  │  [1,4]  │  [1,5]     │
│  (预留) │  (预留) │  (预留) │  (预留) │  (预留)     │
├─────────┼─────────┼─────────┼─────────┼─────────────┤
│                   第 2 行                            │
│  (预留) │                  地图区域                  │  (预留)  │
│  [2,1]  │         [2,2] ~ [2,4]                     │  [2,5]   │
│         │                                          │          │
├─────────┼───────────────────────────────────────────┼──────────┤
│                   第 3 行                            │
│  (预留) │              地图区域续                    │  (预留)  │
│  [3,1]  │            [3,2] ~ [3,4]                 │  [3,5]   │
│         │                                          │          │
└─────────┴───────────────────────────────────────────┴──────────┘
```

### 3.2 CSS Grid 实现

```css
/* styles/main.css */

.app-container {
  width: 100vw;
  height: 100vh;
  display: grid;
  grid-template-rows: 1fr 2fr 2fr;     /* 3 行，中间两行给地图 */
  grid-template-columns: repeat(5, 1fr); /* 5 列等分 */
  gap: 8px;
  background: #000a1a;
  padding: 8px;
  box-sizing: border-box;
}

/* 地图区域：跨 2 行 × 3 列 */
.map-area {
  grid-row: 2 / 4;       /* 占第 2-3 行 */
  grid-column: 2 / 5;    /* 占第 2-4 列 */
  position: relative;
  overflow: hidden;
  border-radius: 8px;
  border: 1px solid rgba(0, 168, 255, 0.3);
}

/* 刷新按钮（示例位置） */
.refresh-btn {
  position: absolute;
  top: 16px;
  right: 16px;
  padding: 8px 16px;
  background: rgba(0, 168, 255, 0.2);
  border: 1px solid #0a84ff;
  color: #ffffff;
  border-radius: 4px;
  cursor: pointer;
  font-size: 14px;
  transition: all 0.3s ease;
  z-index: 10;
}

.refresh-btn:hover {
  background: rgba(0, 168, 255, 0.4);
}
```

### 3.3 响应式处理

```typescript
// App.ts 中的 resize 处理

private onWindowResize(): void {
  const mapRect = this.mapContainer.getBoundingClientRect();
  const width = mapRect.width;
  const height = mapRect.height;
  
  // 更新相机宽高比
  this.camera.aspect = width / height;
  this.camera.updateProjectionMatrix();
  
  // 更新渲染器尺寸
  this.renderer.setSize(width, height);
  this.css2dRenderer.setSize(width, height);
  
  // 重新计算地图投影（关键：保持地图填满容器）
  this.chinaMap.onResize({ width, height });
}
```

---

## 四、模拟数据设计

### 4.1 本地 JSON 数据文件

```json
// public/data/vehicles.json
{
  "timestamp": 1625000000000,
  "vehicles": [
    {
      "id": "veh-001",
      "plateNumber": "京A88888",
      "currentPosition": { "latitude": 39.9042, "longitude": 116.4074 },
      "origin": {
        "latitude": 39.9042,
        "longitude": 116.4074,
        "address": "北京市朝阳区"
      },
      "destination": {
        "latitude": 31.2304,
        "longitude": 121.4737,
        "address": "上海市浦东新区"
      },
      "remainingDistance": 1050.5,
      "color": "#ff6600"
    }
  ]
}
```

### 4.2 数据刷新模拟逻辑

```typescript
// src/mock/VehicleMockGenerator.ts

class VehicleMockGenerator {
  private currentVehicles: VehicleData[] = [];
  
  /**
   * 生成下一批模拟数据
   * 规则：
   * 1. 约 10% 的车到达终点（移除）
   * 2. 约 15% 的新车从起点出发（新增）
   * 3. 其余车辆位置随机偏移（移动动画）
   * 4. 部分车辆的剩余距离 ≤ 10km（测试固定 tooltip）
   */
  generateNextBatch(): VehicleData[] {
    // ... 模拟逻辑
  }
}
```

---

## 五、汽车模型占位方案

### 5.1 临时方案：程序化生成低面数汽车模型

由于目前没有现成的 glTF 模型，建议先用代码生成一个简易但可区分车头车尾的低面数模型：

```typescript
// src/vehicle/VehicleModelFactory.ts

/**
 * 创建占位用的低面数汽车模型
 * 形状类似简化的小汽车，可区分前后方向
 */
function createPlaceholderCarModel(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  
  // 车身轮廓（俯视图）
  shape.moveTo(-2, -1);    // 左后
  shape.lineTo(-1.5, -1); // 后轮凹陷
  shape.lineTo(-1, -1);
  shape.lineTo(0, -0.8);   // 车头收窄
  shape.lineTo(1.5, -0.8); // 车头前缘
  shape.lineTo(2, -0.6);   // 最前端（车头标志位置）
  shape.lineTo(2, 0.6);    // 车头右侧
  shape.lineTo(1.5, 0.8);
  shape.lineTo(0, 0.8);
  shape.lineTo(-1, 1);
  shape.lineTo(-1.5, 1);  // 前轮凹陷
  shape.lineTo(-2, 1);    // 左前
  shape.closePath();
  
  const extrudeSettings = {
    depth: 0.6,            // 车身高度
    bevelEnabled: true,
    bevelThickness: 0.1,
    bevelSize: 0.05,
    bevelSegments: 2,
  };
  
  const geometry = new THREE.ExtrudeGeometry(shape, extrudeSettings);
  
  // 旋转至水平面（Extrude 沿 Z 轴，需转至 XY 平面）
  geometry.rotateX(-Math.PI / 2);
  
  // 设置中心点为模型原点（便于定位和旋转）
  geometry.center();
  
  return geometry;
}

/**
 * 车头指示器（可选）：添加一个小三角或箭头标记车头方向
 */
function addFrontIndicator(mesh: THREE.Mesh): void {
  const indicatorGeom = new THREE.ConeGeometry(0.2, 0.5, 4);
  const indicatorMat = new THREE.MeshBasicMaterial({ color: 0xffff00 });
  const indicator = new THREE.Mesh(indicatorGeom, indicatorMat);
  indicator.position.set(1.8, 0.35, 0);  // 车头位置
  indicator.rotation.z = -Math.PI / 2;   // 指向前方
  mesh.add(indicator);
}
```

### 5.2 关于后续真实模型生成

您提到后续会提供汽车的多角度图片。关于根据图片生成 3D 模型：

**可行方案：**
1. **使用 AI 3D 生成工具**（如 Tripo、CSM、Meshy 等）- 上传图片自动生成 glTF
2. **使用 Blender 手动建模** - 参考图片建模
3. **本项目集成的多模态技能** - 可以尝试用 `多模态内容生成` skill 来生成 3D 模型

一旦您提供了图片，我可以帮您：
- 评估哪种方案最合适
- 如果使用 skill，直接生成 glTF 文件
- 替换占位模型，无需改动其他代码

---

## 六、项目依赖清单

### 6.1 package.json

```json
{
  "name": "china-map-dashboard",
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc && vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "three": "^0.163.0",
    "d3-geo": "^3.1.1"
  },
  "devDependencies": {
    "@types/d3-geo": "^3.1.0",
    "@types/three": "^0.163.0",
    "typescript": "^5.4.0",
    "vite": "^5.2.0"
  }
}
```

### 6.2 外部数据源

| 资源 | 来源 | 说明 |
|------|------|------|
| 中国省界 GeoJSON | 阿里云 DataV GeoJSON API | `https://geo.datav.aliyun.com/areas_v3/bound/100000_full.json` |
| 山体阴影图 | 本地文件（来自 threemap-main） | `src/assets/images/china_tintable_hc.png` |
| 汽车模型 | 待替换 | 当前使用程序化生成的占位模型 |

---

## 七、文件目录结构（最终版）

```
map-demo/
├── public/
│   └── data/
│       └── vehicles.json              # 模拟汽车数据
├── src/
│   ├── main.ts                        # 入口
│   ├── App.ts                         # 应用主类
│   ├── config/
│   │   └── constants.ts               # 配置常量
│   ├── core/
│   │   ├── Scene.ts                   # 场景
│   │   ├── Camera.ts                  # 相机 + OrbitControls
│   │   └── Renderer.ts                # WebGL + CSS2D 渲染器
│   ├── map/
│   │   ├── ChinaMap.ts                # 地图主类
│   │   ├── ProvinceMesh.ts            # 省份网格
│   │   ├── ProvinceLabel.ts           # 省份标签
│   │   ├── MapTexture.ts              # 纹理处理
│   │   └── BorderLine.ts              # 边界线
│   ├── vehicle/
│   │   ├── types.ts                   # 类型定义
│   │   ├── VehicleManager.ts          # 管理器
│   │   ├── VehicleInstancedRenderer.ts # InstancedMesh 渲染
│   │   ├── VehicleAnimationSystem.ts  # 动画系统
│   │   ├── VehicleTooltipManager.ts   # Tooltip
│   │   ├── VehicleDataManager.ts      # 数据差量更新
│   │   ├── VehiclePool.ts             # 对象池
│   │   └── VehicleModelFactory.ts     # 模型工厂（占位模型）
│   ├── utils/
│   │   ├── GeoUtils.ts                # 地理工具
│   │   └── MathUtils.ts               # 数学工具
│   ├── mock/
│   │   └── VehicleMockGenerator.ts    # 模拟数据生成
│   └── styles/
│       └── main.css                   # 全局样式
├── docs/
│   ├── requirements-document.md       # 需求文档
│   ├── implementation-plan.md         # 实现方案文档
│   └── technical-design.md            # ★ 本文档 ★
├── index.html                         # HTML 入口
├── tsconfig.json
├── vite.config.ts
└── package.json
```

---

## 八、开发计划（分阶段实施）

> **核心原则：每个阶段结束时，应用必须是一个可运行、可验证的完整状态。**
> 每个阶段的代码改动范围小、目标单一，便于独立调试和验证。
> 现有代码可在确认本计划后全部抛弃，从第一阶段重新开始。

---

### 阶段一：基础 3D 场景 + 地图轮廓显示

**目标**：页面加载后，容器视口正中央能看到中国地图的平面轮廓（扁平多边形），支持鼠标拖拽旋转/缩放视角。

**验收标准**：
- [ ] 页面无报错（控制台干净）
- [ ] WebGL 渲染正常（深色背景 + 可见的地图形状）
- [ ] 地图位于视口正中央（不偏移、不被裁切）
- [ ] 能看到所有省份的轮廓边界
- [ ] OrbitControls 可用（鼠标拖拽旋转、滚轮缩放）

**涉及文件（新建）**：
```
src/
├── main.ts                    # 入口文件
├── App.ts                     # 应用主类（极简版）
├── config/
│   └── constants.ts           # 基础配置（投影中心、颜色等）
├── core/
│   ├── Scene.ts               # 场景初始化
│   ├── Camera.ts              # 相机 + OrbitControls + 自动定位到地图中心
│   └── Renderer.ts            # WebGLRenderer
└── map/
    ├── ChinaMap.ts            # GeoJSON 加载 + 投影 + Shape 创建
    └── ProvinceMesh.ts        # 单个省份 → THREE.Shape → Mesh (平面)
```

**实现要点**：

| 步骤 | 内容 | 关键技术 |
|------|------|----------|
| 1.1 | 初始化 Three.js 基础设施 | Scene, PerspectiveCamera(FOV=45), WebGLRenderer, OrbitControls |
| 1.2 | 从阿里云 DataV 加载 GeoJSON 数据 | `fetch(url)` → `GeoJSON.FeatureCollection` |
| 1.3 | 创建墨卡托投影实例 | `d3.geoMercator().center([104,35]).scale(s).translate([w/2,h/2])` |
| 1.4 | 将每个省 feature 的坐标转换为 THREE.Shape | 遍历 coordinates → 投影 → `shape.moveTo/lineTo/closePath` |
| 1.5 | Shape → 平面几何体（非挤出） | `THREE.ShapeGeometry(shape)` + `THREE.MeshBasicMaterial`（纯色） |
| 1.6 | **坐标归一化 + 居中**（关键！） | Box3 计算包围盒 → 缩放到 ~100 单位 → 移动到原点附近 |
| 1.7 | 相机自动定位到地图中心正上方 | 基于 FOV 公式计算距离 → 相机看向 `(0, 0, 0)` |
| 1.8 | 启动渲染循环 | `requestAnimationFrame` + `controls.update()` + `renderer.render()` |

**此阶段不做的事**：
- 不做挤出立体效果（ExtrudeGeometry）
- 不做纹理贴图
- 不做省份标签
- 不做高亮交互
- 不做 CSS2DRenderer

---

### 阶段二：地图立体效果 + 省份交互

**目标**：地图有 3D 挤出厚度感，鼠标悬浮省份时高亮变色。

**验收标准**：
- [ ] 地图有明显的高度/厚度（不是平面的了）
- [ ] 挤出侧面可见（侧面颜色与顶面不同或一致均可）
- [ ] 鼠标 hover 到某个省份时，该省份颜色变亮
- [ ] 鼠标离开后恢复原色
- [ ] 无多余报错

**涉及文件（修改 + 新增）**：
```
src/map/
├── ProvinceMesh.ts            # 改造：Shape → ExtrudeGeometry（挤出）+ Raycaster 交互
└── （ChinaMap.ts 微调）
src/config/constants.ts        # 新增 EXTRUDE_DEPTH 等参数
```

**实现要点**：

| 步骤 | 内容 | 关键技术 |
|------|------|----------|
| 2.1 | ShapeGeometry → ExtrudeGeometry | `new THREE.ExtrudeGeometry(shape, { depth: 6, bevelEnabled: true })` |
| 2.2 | 材质升级为响应光照 | `MeshStandardMaterial`（roughness/metalness）+ 场景添加环境光 + 方向光 |
| 2.3 | 几何体旋转至水平面 | `geometry.rotateX(-Math.PI / 2)` |
| 2.4 | 实现 raycaster 交互 | `Raycaster.setFromCamera(mouse, camera)` → `raycaster.intersectObjects(provinces)` |
| 2.5 | hover 高亮逻辑 | `material.emissive` 变色 + `pointermove` 事件监听 |

---

### 阶段三：省份名称标签

**目标**：每个省份上方显示名称文字标签，跟随地图位置移动。

**验收标准**：
- [ ] 每个省份中心位置显示中文名称（如"北京市"、"新疆维吾尔自治区"）
- [ ] 标签始终面向相机（CSS2DObject 特性）
- [ ] 标签不阻挡鼠标事件（pointer-events: none）
- [ ] 标签随地图旋转/缩放正确跟随

**涉及文件（新增）**：
```
src/core/
└── Renderer.ts                # 升级：增加 CSS2DRenderer（双渲染器）
src/map/
├── ProvinceLabelManager.ts    # 新建：批量创建 CSS2DObject 标签
└── ChinaMap.ts                # 调用 LabelManager
src/styles/main.css            # 新增 .province-label 样式
```

**实现要点**：

| 步骤 | 内容 |
|------|------|
| 3.1 | Renderer 增加 CSS2DRenderer（覆盖在 canvas 上方绝对定位） |
| 3.2 | ProvinceLabelManager 用 CSS2DObject 包裹 HTML `<div>` |
| 3.3 | 标签坐标使用与地图相同的经纬度→3D 转换函数 |
| 3.4 | Y 轴偏移 = 挤出高度 + 小量间距（让标签浮在地图上方） |
| 3.5 | 渲染循环中同时调用 webgl.render() 和 css2d.render() |

---

### 阶段四：地形纹理映射

**目标**：地图表面呈现山体阴影/地形起伏的灰度纹理效果。

**验收标准**：
- [ ] 地图表面能看到明显的地形纹理（山地区域深、平原区域浅）
- [ ] 纹理完整覆盖整个地图区域（不偏移、不拉伸异常）
- [ ] 纹理与省份轮廓对齐

**涉及文件（新增 + 修改）**：
```
public/images/
└── china_tintable_hc.png      # 山体阴影图（需确保存在）
src/map/
├── MapTexture.ts              # 新建：纹理加载单例
├── ProvinceMesh.ts            # applyTexture() 方法
└── ChinaMap.ts                # 整体包围盒计算 → UV 对齐
```

**实现要点**：

| 步骤 | 内容 |
|------|------|
| 4.1 | MapTexture 单例加载 `/images/china_tintable_hc.png` |
| 4.2 | 配置纹理参数：`flipY=true`, `RepeatWrapping`, `NoColorSpace` |
| 4.3 | 计算 provinceGroup 整体包围盒 bounds（归一化后坐标系） |
| 4.4 | 设置 texture.repeat 和 offset 使纹理覆盖整个地图范围 |
| 4.5 | 每个省份材质的 `map` 属性设为该纹理 |

---

### 阶段五：汽车模型 + 批量渲染

**目标**：地图上能显示若干辆汽车模型（占位几何体），支持最多 5000 辆。

**验收标准**：
- [ ] 地图上可见至少 1 辆汽车模型（简化的小方块/小车形状）
- [ ] 汽车位置在地图范围内（不在地图外漂浮）
- [ ] 汽车朝向正确（车头指向目的地方向）

**涉及文件（新建）**：
```
src/vehicle/
├── types.ts                   # VehicleData 接口定义
├── VehicleModelFactory.ts     # 程序化生成占位汽车 BufferGeometry
├── VehicleInstancedRenderer.ts # InstancedMesh 批量渲染（1 次 draw call）
├── VehicleManager.ts          # 管理器主类
└── utils/MathUtils.ts         # calculateBearing 方位角计算
src/mock/
└── VehicleMockGenerator.ts    # 生成模拟车辆数据
```

**实现要点**：

| 步骤 | 内容 |
|------|------|
| 5.1 | VehicleModelFactory 用 Shape + Extrude 创建低面数汽车外形 |
| 5.2 | VehicleInstancedRenderer 管理 InstancedMesh（maxCount=5000） |
| 5.3 | 经纬度→3D 坐标转换（复用地图的 projection） |
| 5.4 | calculateBearing 计算汽车朝向角（起点→终点的方位角） |
| 5.5 | MockGenerator 生成初始模拟数据（50 辆左右用于测试） |
| 5.6 | App 中集成 VehicleManager，渲染循环中调用 update() |

---

### 阶段六：汽车动画系统

**目标**：数据刷新后，汽车位置变化时有平滑过渡动画。

**验收标准**：
- [ ] 点击"刷新数据"按钮后，汽车平滑移动到新位置（而非瞬移）
- [ ] 动画过程流畅（约 1 秒完成）
- [ ] 使用缓动函数（easeInOutCubic）非匀速运动

**涉及文件（新建）**：
```
src/vehicle/
├── VehicleAnimationSystem.ts  # 动画管理（start/update/cancel）
└── VehicleDataManager.ts      # 新旧数据差异对比
```

**实现要点**：

| 步骤 | 内容 |
|------|------|
| 6.1 | AnimationSystem：记录每辆车的 start/end position + rotation + startTime + duration |
| 6.2 | update(delta) 方法：计算进度 t → 应用 easing → lerp 插值位置和角度 |
| 6.3 | DataManager.computeDiff()：对比新旧数据 → added / removed / moved / unchanged |
| 6.4 | 对 moved 类型的车触发 startMoveAnimation() |

---

### 阶段七：Tooltip 系统

**目标**：鼠标悬浮汽车时显示详细信息 tooltip；距离终点 ≤10km 时常驻显示剩余距离。

**验收标准**：
- [ ] 鼠标 hover 到汽车上时，在鼠标附近显示 tooltip（车牌号、起始地、目的地）
- [ ] 鼠标移开 tooltip 消失
- [ ] 距离 ≤10km 的汽车旁固定显示"距目的地还剩 X.Xkm"
- [ ] Tooltip 不会出现在视野外的错误位置（视锥体裁剪）
- [ ] Tooltip 不被地图容器裁切溢出

**涉及文件（新建）**：
```
src/vehicle/
└── VehicleTooltipManager.ts   # hover tooltip + 固定距离提示
src/styles/main.css            # tooltip 样式
```

**实现要点**：

| 步骤 | 内容 |
|------|------|
| 7.1 | Hover tooltip：基于鼠标 screenPosition 定位（event.clientX/Y） |
| 7.2 | Fixed distance tooltip：基于 worldToScreen() 投影定位 |
| 7.3 | worldToScreen 必须做视锥体裁剪（NDC 超出 [-1,1] 则隐藏） |
| 7.4 | 边界检测防止 tooltip 溢出容器 |

---

### 阶段八：GeoJSON 缓存 + 完善优化

**目标**：首次加载后的重复访问使用缓存；窗口 resize 自适应；最终体验打磨。

**验收标准**：
- [ ] 第二次刷新页面时 GeoJSON 从 localStorage 加载（不再网络请求）
- [ ] 浏览器窗口大小改变时地图自适应（不变形、不消失）
- [ ] 5000 辆车场景帧率稳定 ≥30fps
- [ ] 控制台无警告/错误
- [ ] 代码结构清晰、注释完善

**涉及文件（新建 + 修改）**：
```
src/utils/
├── GeoJsonCache.ts            # localStorage 缓存管理
├── GeoUtils.ts                # haversineDistance 等地理工具
└── MathUtils.ts               # lerpAngle 角度插值
src/App.ts                     # resize 处理 + dispose 清理
src/map/ChinaMap.ts            # onResize 更新投影
```

**实现要点**：

| 步骤 | 内容 |
|------|------|
| 8.1 | GeoJsonCache.get/set（版本号校验 + 过期时间 + 容量检查） |
| 8.2 | onWindowResize：更新相机 aspect + renderer size + 地图投影 scale |
| 8.3 | 性能测试：InstancedMesh 5000 实例 draw call 数量验证 |
| 8.4 | 代码清理、注释补全、无用代码删除 |

---

### 阶段依赖关系图

```
阶段一（地图轮廓+居中）
  ↓
阶段二（挤出立体+高亮）← 依赖阶段一的 Shape/坐标系统
  ↓
阶段三（省份标签）← 依赖阶段一的坐标转换 + 阶段二的挤出高度
  ↓
阶段四（地形纹理）← 依赖阶段一的几何体 + 阶段二的材质
  ↓ （可与阶段五并行，但建议先完成地图部分）
阶段五（汽车模型+渲染）← 依赖阶段一的坐标转换系统
  ↓
阶段六（动画系统）← 依赖阶段五的数据更新机制
  ↓
阶段七（Tooltip 系统）← 依赖阶段五的汽车实体
  ↓
阶段八（缓存+优化）← 全部功能完成后统一优化
```

---

*文档版本：v1.1*
*新增分阶段实施计划*
*更新时间：2026-07-05*
