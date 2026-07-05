/** 阶段一/二：配置常量 */

/** 墨卡托投影中心点（中国几何中心附近） */
export const PROJECTION_CENTER: [number, number] = [104, 35];

/** 投影缩放系数 */
export const PROJECTION_SCALE = 600;

/** 地图归一化后的目标尺寸（单位：Three.js 世界坐标） */
export const NORMALIZED_SIZE = 100;

// ===== 阶段二：挤出与交互参数 =====

/** 挤出深度（地图厚度） */
export const EXTRUDE_DEPTH = 4;

/** 是否启用倒角效果（关闭后为纯直角侧面） */
export const EXTRUDE_BEVEL_ENABLED = true;

/** 倒角沿挤出方向的厚度 */
export const EXTRUDE_BEVEL_THICKNESS = 0.5;

/** 倒角水平方向宽度 */
export const EXTRUDE_BEVEL_SIZE = 0.5;

/** 倒角分段数 */
export const EXTRUDE_BEVEL_SEGMENTS = 1;

/** 省份默认颜色（表面材质基础色） */
export const PROVINCE_COLOR = 0x1a3a5c;

/** 省份侧面颜色（略深于顶面） */
export const PROVINCE_SIDE_COLOR = 0x0f2840;

/** Hover 高亮时的自发光颜色 */
export const HOVER_EMISSIVE_COLOR = 0x2d8cf0;

/** 省份边界线颜色（EdgesGeometry 绘制） */
export const BORDER_COLOR = 0x3a6ea5;

/** 背景颜色 */
export const BACKGROUND_COLOR = 0x0a1628;

/** 相机 FOV */
export const CAMERA_FOV = 45;

// ===== 阶段三：标签参数 =====

/** 省份名称标签 Y 轴偏移（浮在地图上方的高度） */
export const LABEL_OFFSET_Y = 2;

// ===== 阶段四：地形纹理参数 =====

/** 山体阴影纹理图片路径（Vite public 目录） */
export const TERRAIN_TEXTURE_URL = '/images/china_tintable_hc.png';

/** GeoJSON 数据源 URL（阿里云 DataV） */
export const GEOJSON_URL =
  'https://geo.datav.aliyun.com/areas_v3/bound/100000_full.json';

/**
 * GeoJSON Feature 的属性接口
 */
export interface ProvinceProperties {
  name: string;
  adcode: string;
  level?: string;
  center?: [number, number];
}
