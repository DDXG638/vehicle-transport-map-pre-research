# 中国地图数字大屏 - 实现方案文档

> 基于需求文档生成的技术实现方案，待讨论确认后进入详细技术实现阶段

## 一、项目概述

### 1.1 项目目标

构建一个 3D 中国地图数字大屏 Web 页面，支持省份展示、地形纹理、汽车模型定位与追踪等功能。

### 1.2 技术选型

| 类别 | 技术 | 说明 |
|------|------|------|
| 前端框架 | TypeScript + HTML + CSS | 原生开发，无框架依赖 |
| 3D 引擎 | Three.js | 核心3D渲染引擎 |
| 地理数据处理 | d3-geo | GeoJSON 数据处理、经纬度转换 |
| 汽车模型 | glTF 格式 | 3D 汽车模型文件 |
| 构建工具 | Vite | 快速构建与热更新 |
| 包管理器 | pnpm | 高效包管理 |

---

## 二、核心模块架构

```
src/
├── main.ts                    # 入口文件
├── App.ts                     # 应用主类
├── core/
│   ├── Scene.ts              # 场景初始化与管理
│   ├── Camera.ts             # 相机配置（OrbitControls）
│   ├── Renderer.ts           # 渲染器配置
│   └── Lighting.ts           # 灯光系统
├── map/
│   ├── ChinaMap.ts           # 中国地图主类
│   ├── ProvinceMesh.ts       # 单个省份网格
│   ├── ProvinceLabel.ts      # 省份名称标签
│   ├── MapTexture.ts         # 地图纹理处理
│   └── TerrainProcessor.ts   # 地形数据处理
├── vehicle/
│   ├── VehicleManager.ts     # 汽车模型管理器（性能优化核心）
│   ├── VehicleModel.ts       # 单个汽车实例
│   ├── VehicleTooltip.ts     # 悬浮提示框
│   └── VehiclePool.ts        # 对象池（性能优化）
├── utils/
│   ├── GeoUtils.ts           # 经纬度转换工具
│   ├── MathUtils.ts          # 数学计算工具（方向计算等）
│   └── ColorUtils.ts         # 颜色工具
└── assets/
    ├── models/
    │   └── car.glTF          # 汽车模型
    └── textures/
        └── china_terrain.png # 地形纹理图
```

---

## 三、关键问题解决方案

### 3.1 地图实现方案

#### 方案选择：ExtrudeGeometry 挤出几何体

**实现思路：**
1. 使用 `d3-geo` 加载中国省级行政区划的 GeoJSON 数据
2. 将每个省份的地理边界转换为 2D 形状 (Shape)
3. 使用 `THREE.ExtrudeGeometry` 将 2D 形状挤出为 3D 几何体，实现立体效果
4. 所有省份组合成一个 Group，形成完整的中国地图

**优势：**
- 立体效果自然，可控制挤出高度
- 支持独立交互（悬浮高亮）
- 性能较好，适合大量省份

**坐标系统：**
- 使用墨卡托投影 (Mercator) 将经纬度转为平面坐标
- 投影中心点设置为中国地理中心附近 (约 104°E, 35°N)

```typescript
// 核心伪代码
const projection = d3.geoMercator()
  .center([104, 35])
  .scale(1000)
  .translate([width/2, height/2]);

// 将 GeoJSON 路径转换为 Three.js Shape
function geoJsonToShape(coordinates: number[][][]): THREE.Shape {
  const shape = new THREE.Shape();
  coordinates[0].forEach((coord, i) => {
    const [x, y] = projection(coord);
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  });
  return shape;
}
```

### 3.2 地形纹理实现方案

#### 方案 A：使用提供的山体阴影图（推荐）

您提供的 `china_tintable_hc.png` 是一张**高质量的山体阴影图（Hillshade）**，非常适合用于地形纹理。

**融合方案：**

```
┌─────────────────────────────────────────────┐
│              ShaderMaterial                 │
├─────────────────────────────────────────────┤
│  Base Color: 科技蓝色 (可配置)               │
│  + Terrain Texture: 山体阴影图 (混合模式)    │
│  = Final Color: 带地形的科技蓝效果            │
└─────────────────────────────────────────────┘
```

**具体实现：**
1. 将山体阴影图加载为纹理贴图
2. 使用自定义 `ShaderMaterial` 或 `MeshStandardMaterial` 的 `aoMap`
3. 通过纹理采样将阴影信息叠加到基础颜色上
4. 关键：**UV 映射必须精确对齐**，确保纹理不错位

**UV 对齐策略：**
- 计算地图边界框 (bounding box)
- 将地理坐标线性映射到 UV 坐标 (0-1)
- 确保投影参数与纹理生成时的参数一致

```typescript
// UV 映射伪代码
const bounds = getMapBounds(); // 获取地图经纬度范围
geometry.attributes.uv.array.forEach((_, i) => {
  const position = geometry.attributes.position.array;
  // 将位置转换为 UV
  uv[i] = (position.x - bounds.minX) / (bounds.maxX - bounds.minX);
  uv[i+1] = (position.y - bounds.minY) / (bounds.maxY - bounds.minY);
});
```

**注意事项：**
- 如果纹理有偏移，需要调整投影参数或 UV 偏移量
- 可能需要对纹理进行预处理（裁剪、旋转）

#### 方案 B：使用 DEM 高程数据（备选）

如果山体阴影图无法完美对齐，可以考虑：
1. 使用 SRTM 或 ASTER GDEM 高程数据
2. 在运行时通过顶点位移（Vertex Displacement）生成真实地形起伏
3. 结合光照自动计算阴影

**优缺点对比：**

| 特性 | 山体阴影图 | DEM 高程数据 |
|------|-----------|-------------|
| 视觉效果 | 即时可用 | 需要实时计算 |
| 性能开销 | 低（贴图采样） | 高（顶点处理） |
| 实现难度 | 中等 | 较高 |
| 精确度 | 取决于纹理质量 | 更精确 |

**建议：优先使用方案A（山体阴影图），如遇对齐问题再考虑方案B。**

### 3.3 汽车模型实现与性能优化

#### 3.3.1 模型加载与渲染

**实现思路：**
1. 加载 glTF 汽车模型（使用 `GLTFLoader`）
2. 根据经纬度计算 3D 坐标并放置模型
3. 根据"起始点→目标点"计算朝向角度
4. 使用 `InstancedMesh` 进行批量渲染

```typescript
// 方向计算
function calculateRotation(startLat: number, startLng: number, 
                           endLat: number, endLng: number): number {
  const start = projection([startLng, startLat]);
  const end = projection([endLng, endLat]);
  return Math.atan2(end.y - start.y, end.x - start.x);
}
```

#### 3.3.2 性能优化策略（重点）

**问题背景：**
- 汽车数量可能非常大（数百甚至数千个）
- 每个 glTF 模型可能有数千个面片
- 直接逐个渲染会导致严重卡顿

**优化方案：多级优化体系**

##### 优化 1：InstancedMesh（实例化渲染）

```typescript
// 核心优化：一次 DrawCall 渲染所有相同模型
const instancedMesh = new THREE.InstancedMesh(geometry, material, maxVehicleCount);

// 更新单个实例的变换矩阵
const matrix = new THREE.Matrix4();
matrix.compose(position, rotation, scale);
instancedMesh.setMatrixAt(index, matrix);
instancedMesh.instanceMatrix.needsUpdate = true;
```

**优势：**
- 将 N 个模型的 N 次 Draw Call 降低为 **1 次**
- 显存占用低（只存储变换矩阵）
- GPU 批量处理，效率极高

##### 优化 2：LOD（细节层次）- 远距离简化

```
距离相机 < 50km  → 显示完整 glTF 模型
距离相机 50-200km → 使用简化模型（低面数）
距离相机 > 200km  → 使用 Billboard/Point 替代
```

##### 优化 3：视锥体剔除（Frustum Culling）

- 只渲染视野范围内的汽车
- 结合空间分区（Grid/Octree）快速筛选

##### 优化 4：对象池（Object Pool）

```typescript
class VehiclePool {
  private pool: Vehicle[] = [];
  
  acquire(): Vehicle { /* 从池中获取 */ }
  release(vehicle: Vehicle) { /* 归还到池中 */ }
}
```

- 预分配对象，避免频繁创建/销毁 GC 压力

##### 优化 5：分层渲染（可选）

- 近处车辆：完整模型 + 动画
- 远处车辆：简化表示（图标/点）
- 超远距离：聚合显示（数字标记）

#### 3.3.3 Tooltip 实现

**方案：HTML Overlay + Raycaster**

```
┌──────────────────────┐
│   Three.js Canvas    │ ← 3D 场景
│                      │
│    🚗 (car model)    │
│         ↓            │
│    ┌──────────┐      │ ← HTML Tooltip（绝对定位）
│    │ 车牌: 京A12345 │
│    │ 起点: 北京     │
│    │ 终点: 上海     │
│    └──────────┘      │
└──────────────────────┘
```

**实现要点：**
1. 使用 `Raycaster` 检测鼠标悬浮的汽车
2. 将 3D 坐标投影到屏幕坐标
3. 定位 HTML 元素显示 tooltip
4. 距离 ≤10km 时固定显示距离提示

### 3.4 省份名称标签实现

**方案：CSS2DRenderer 或 Sprite**

**要求分析：**
- 需求明确指出：旋转相机时，省份名称也要跟着旋转，保持正确方向
- 这意味着标签必须是 **3D 空间中的对象**，而非固定的 HTML overlay

**推荐方案：Sprite + CanvasTexture**

```typescript
function createLabel(text: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  ctx.font = '24px Arial';
  ctx.fillStyle = 'white';
  ctx.fillText(text, 0, 24);
  
  const texture = new THREE.CanvasTexture(canvas);
  const material = new THREE.SpriteMaterial({ map: texture });
  const sprite = new THREE.Sprite(material);
  
  return sprite; // Sprite 自动面向相机
}
```

**或者使用 CSS2DObject（更灵活的 HTML 内容）：**
```typescript
import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer';

const div = document.createElement('div');
div.className = 'province-label';
div.textContent = '北京';
const label = new CSS2DObject(div);
label.position.set(x, y, z + 10); // 略高于地图表面
```

**关于"跟随旋转"的理解：**
- 如果是 Sprite/CSS2DObject，它们默认始终面向相机，无需额外处理
- 如果需求是指标签随省份一起倾斜（非始终水平），则需要将文字烘焙到 3D 纹理上

---

## 四、交互功能设计

### 4.1 相机控制

- 使用 `OrbitControls` 实现旋转、缩放、平移
- 设置合适的限制范围（避免穿透地面或飞太远）
- 启用阻尼效果（damping）使操作流畅

### 4.2 省份交互

| 事件 | 效果 |
|------|------|
| mouseenter | 省份高亮（颜色变亮 + 边缘发光） |
| mouseleave | 恢复原始颜色 |
| click | 可扩展（弹出详情等） |

### 4.3 汽车交互

| 事件 | 效果 |
|------|------|
| mouseenter | 显示详细信息 tooltip |
| mouseleave | 隐藏 tooltip（除非距离≤10km） |
| 距离≤10km | 固定显示剩余距离 tooltip |

---

## 五、视觉设计规范

### 5.1 配色方案

| 元素 | 颜色 | 说明 |
|------|------|------|
| 地图主体 | #0a84ff (科技蓝) | 主色调，可微调 |
| 地图高亮 | #00d4ff | 悬浮状态 |
| 省份边线 | #00ffff | 发光边缘 |
| 背景 | #000a1a | 深空黑蓝 |
| 文字 | #ffffff | 白色 |

### 5.2 光照方案

- **环境光**：柔和的基础照明
- **方向光**：模拟太阳光，增强立体感
- **边缘光**：可选，增加轮廓发光效果

---

## 六、待确认事项

在开始详细技术实现之前，请确认以下几点：

### 6.1 地图相关

- [ ] 山体阴影图的来源和坐标系是否已知？（影响 UV 对齐）
- [ ] 是否有现成的中国省界 GeoJSON 文件？还是需要我提供获取方式？
- [ ] 地图的立体高度是否有偏好？（建议 5-15 个单位）

### 6.2 汽车相关

- [ ] 预期的最大汽车数量级？（100？1000？10000？这决定优化力度）
- [ ] 汽车模型文件是否已有？还是需要我提供一个占位模型？
- [ ] 汽车的运动轨迹是否需要动画？还是仅静态展示？
- [ ] 汽车数据格式是什么？JSON API 还是本地文件？

### 6.3 UI 相关

- [ ] 数字大屏是否还需要其他元素？（标题、统计面板、时间显示等）
- [ ] 是否需要响应式布局？
- [ ] 浏览器兼容性要求？（现代浏览器即可？）

### 6.4 其他

- [ ] 是否需要导出/截图功能？
- [ ] 是否需要数据刷新机制（WebSocket/轮询）？

---

## 七、下一步计划

1. ✅ 确认本方案文档
2. ⏳ 生成详细技术实现文档（包含具体的类结构、接口定义、代码框架）
3. ⏳ 开始编码实现
4. ⏳ 测试与优化

---

*文档版本：v1.0*
*创建时间：2026-07-05*
