import * as THREE from 'three';
import { TERRAIN_TEXTURE_URL } from '../config/constants';

/**
 * 地形纹理管理器（单例）
 *
 * 职责：
 * 1. 加载山体阴影灰度图
 * 2. 配置纹理参数
 *
 * UV 对齐策略：
 * - 使用 ClampToEdgeWrapping 避免重复平铺
 * - 通过手动重映射每个省份的顶点 UV 为世界坐标的全局比例
 *   （因为 ExtrudeGeometry 的局部 UV 与归一化后的世界坐标不一致，
 *    无法仅靠 texture.repeat 正确对齐）
 */
class MapTextureManager {
  private static instance: MapTextureManager | null = null;
  private texture: THREE.Texture | null = null;
  private loadPromise: Promise<THREE.Texture> | null = null;

  /** 是否已加载完成 */
  public loaded: boolean = false;

  private constructor() {}

  static getInstance(): MapTextureManager {
    if (!MapTextureManager.instance) {
      MapTextureManager.instance = new MapTextureManager();
    }
    return MapTextureManager.instance;
  }

  /**
   * 异步加载地形纹理（多次调用只加载一次）
   */
  async load(): Promise<THREE.Texture> {
    if (this.texture) return this.texture;
    if (this.loadPromise) return this.loadPromise;

    this.loadPromise = new Promise((resolve, reject) => {
      const loader = new THREE.TextureLoader();
      loader.load(
        TERRAIN_TEXTURE_URL,
        (texture) => {
          // console.log(`[MapTexture] 纹理加载成功，尺寸 ${texture.image.width}×${texture.image.height}`);

          // 单图完整覆盖配置
          texture.colorSpace = THREE.NoColorSpace;       /* 保持原始灰度值 */
          texture.flipY = false;                           /* 我们的坐标系不需要翻转 */
          texture.wrapS = THREE.ClampToEdgeWrapping;       /* 边缘拉伸，不重复平铺 */
          texture.wrapT = THREE.ClampToEdgeWrapping;
          texture.minFilter = THREE.LinearFilter;
          texture.magFilter = THREE.LinearFilter;
          // repeat=(1,1) offset=(0,0)：完整使用 [0,1] 纹理空间
          texture.repeat.set(1, 1);
          texture.offset.set(0, 0);

          this.texture = texture;
          this.loaded = true;
          resolve(texture);
        },
        undefined,
        (error) => {
          console.error('[MapTexture] 纹理加载失败:', error);
          reject(error);
        }
      );
    });

    return this.loadPromise;
  }

  /**
   * 获取已加载的纹理
   */
  getTexture(): THREE.Texture | null {
    return this.texture;
  }

  /**
   * 将省份几何体所有顶点的 UV 从局部坐标重映射为世界坐标的全局比例
   *
   * @param mesh 省份的 fillMesh（Group 内部的 Mesh 子对象）
   * @param mapBounds 归一化后地图的 XZ 包围盒
   */
  static remapUVs(mesh: THREE.Mesh, mapBounds: { minX: number; maxX: number; minZ: number; maxZ: number }): void {
    const geom = mesh.geometry;
    const posAttr = geom.getAttribute('position');
    const uvAttr = geom.getAttribute('uv');

    if (!posAttr || !uvAttr) return;

    const tmpV = new THREE.Vector3();
    mesh.updateMatrixWorld(true);
    const worldMatrix = mesh.matrixWorld;

    const mapWidth = mapBounds.maxX - mapBounds.minX;
    const mapDepth = mapBounds.maxZ - mapBounds.minZ;
    const provinceName = mesh.parent?.name || '?';

    for (let i = 0; i < uvAttr.count; i++) {
      tmpV.fromBufferAttribute(posAttr, i);
      tmpV.applyMatrix4(worldMatrix);

      // 世界 XZ → 全局 UV [0, 1]
      // u: x 西→东 → 纹理 左→右
      // v: z 北→南(z增大,即屏幕向下) → 纹理 上→下(v增大)
      const u = (tmpV.x - mapBounds.minX) / mapWidth;
      const v = (tmpV.z - mapBounds.minZ) / mapDepth;

      if (i === 0) {
        // console.log(`[MapTexture] "${provinceName}" 世界(${tmpV.x.toFixed(1)},${tmpV.z.toFixed(1)}) → UV(${u.toFixed(3)},${v.toFixed(3)})`);
      }

      uvAttr.setXY(i, u, v);
    }
    uvAttr.needsUpdate = true;
  }

  dispose(): void {
    if (this.texture) {
      this.texture.dispose();
      this.texture = null;
    }
    this.loaded = false;
    this.loadPromise = null;
  }
}

/** 全局单例导出 */
export const mapTexture = MapTextureManager.getInstance();

/** 类导出（用于访问静态方法 remapUVs） */
export { MapTextureManager as MapTexture };
