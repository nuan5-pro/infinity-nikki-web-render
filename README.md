> [!WARNING]
> ## 源码分发策略变更与许可声明
>
> **注意到有人连 MIT License 都不遵守，我对给他人做嫁衣不感兴趣，因此不再提供可读源码**，后续仅发布编译后的 `dist` 构建产物与类型声明，以保障 `pnpm install` 工作流的正常工作。
>
> 本包采用 [**MIT License**](./LICENSE) 授权。**在使用、修改、打包或二次分发本库时，请至少遵守 MIT 许可证要求，借鉴和参考实现时请至少留个 Credit，谢谢。**

---

# Infinity Nikki Web Render

面向无限暖暖游戏画面的高性能 WebGPU / WebGL2 渲染库。

当前提供家园家具资源加载、实例渲染、局部灯光与染色接口，应用负责场景、相机和渲染循环。关联项目：[BuildingMomo](https://github.com/ChanIok/BuildingMomo)。

导出预编译的 ESM 构建产物（`dist/`）与 TypeScript 类型声明。应用与包共用 `three` 和 `three-mesh-bvh`，支持 Three.js `>=0.183.2 <0.184.0`。

图片解码、顶点变换和 BVH 构建由包内置的模块 Worker 池处理；家具层统一管理资源缓存和任务取消。

## 渲染上下文

以下示例中的 `renderer`、`scene`、`camera` 和 `requestFrame` 由应用提供。

```ts
import { createRenderContext } from '@nuan5-pro/render'

const context = createRenderContext({
  renderer,
  scene,
  getCamera: () => camera,
  invalidate: requestFrame,
  lighting: () => ({
    primaryColor: [1, 1, 1],
    primaryDirection: [0, 0, -1],
    tod: { minute: 720, sunDirectionWorld: [0, 0, 1], swapLightFactor: 0 },
  }),
})

context.beforeRender()
renderer.render(scene, camera)
```

一个 context 对应一组 renderer/scene，可共享给多个家具层。`getCamera` 和 `lighting` 返回当前相机及光照，`invalidate` 请求应用重绘。每次渲染前调用 `context.beforeRender()`。

材质动画默认播放。按需静态预览可传入 `materialAnimation: false`，运行时通过 `context.setMaterialAnimation(enabled)` 暂停或继续；暂停会冻结材质时间并停止动画续帧，加载和交互重绘仍有效。

静态阴影可设置 `renderer.shadowMap.autoUpdate = false`。家具实例编辑会自动标记阴影更新；应用直接修改光源、投影物、材质遮罩或层根节点的变换/可见性后，调用 `context.invalidateShadows()`。投影物有动画时，由动画更新调用此方法。

## 家具

### 加载资源

```ts
import { createFurnitureLayer } from '@nuan5-pro/render'

const furniture = createFurnitureLayer(context, { decoderPath: '/draco/' })
await furniture.setup('/assets/furniture-v3/')
await furniture.load([1170000315])
```

`setup(resourceRoot)` 初始化一次，加载 `manifest.json` 及其相对路径资源。`decoderPath` 是独立的 Draco 解码器目录 URL。`load(assetIds)` 可选，用于预载模型并准备 GPU 资源。

### 实例编辑

```ts
import { Matrix4 } from 'three'
import type { FurnitureInstance } from '@nuan5-pro/render'

const instances: FurnitureInstance[] = [
  { id: 'chair-1', assetId: 1170000315, matrix: new Matrix4() },
]

await furniture.replaceAll(instances)
await furniture.upsert(instances)
furniture.updateMatrices([{ id: 'chair-1', matrix: new Matrix4() }])
furniture.remove(['chair-1'])
```

- `replaceAll(items)` 替换全部实例；`upsert(items)` 按 ID 新增或更新实例。
- `id` 是应用分配的稳定标识，`assetId` 对应资源中的家具 ID。
- `matrix` 使用 layer-local 坐标；源家具为 Z-up、厘米，层根节点 `furniture.root` 带 Y 镜像。
- 可选字段 `customData` 接受 `number[]` 或 `Uint32Array`，省略时使用资源默认染色。

### 染色

```ts
import { resolveCustomData } from '@nuan5-pro/render/furniture'

const config = furniture.getConfig(1170000315)
if (config) {
  const values = resolveCustomData(config, { 0: 1 })
  furniture.updateDyes([{ id: 'chair-1', values }])
}
```

`resolveCustomData(config, selections)` 将区域到方案的映射转换为原生染色值，`selections` 接受对象或 `Map<number, number>`。上例选择区域 `0` 的方案 `1`，可用值见 `config.colorings`。

直接传入染色值时，按源 mesh 索引排列无符号整数，数组长度为 `config.componentCount`。

### 资源档位

```ts
const supported = furniture.availableTiers
await furniture.setTiers({ model: 'full', material: 'lite' })
```

`model` 和 `material` 分别选择模型与材质档位，值为 `'full'` 或 `'lite'`，支持范围见 `availableTiers`。切换完成后保留实例 ID、变换和染色。

### 查询

```ts
const config = furniture.getConfig(assetId)
const bounds = furniture.getModelBounds(assetId)
const instance = furniture.getInstance(id)
const ids = furniture.getBatchInstances(assetId)
const hits = furniture.pick(raycaster)
```

- `getConfig` 返回家具配置；`getModelBounds` 返回已加载模型的 `Box3` 副本；查询缺失项时返回 `undefined`。
- `getInstance` 返回 `{ mesh, index }` 或 `undefined`。增删实例或切换档位后应重新查询。
- `getBatchInstances` 返回该资产的实例 ID 列表。
- `pick` 返回附带实例 `id` 的 Three.js 命中列表，按距离升序排列。

## 异步任务

`setup`、`load`、`replaceAll`、`upsert` 和 `setTiers` 接受可选的任务参数。

```ts
const controller = new AbortController()

await furniture.replaceAll(instances, {
  signal: controller.signal,
  onProgress: ({ phase, completed, total }) => {
    console.log(phase, completed, total)
  },
})
```

进度阶段为 `'loading'`、`'preparing'` 或 `'ready'`，按操作报告。加载与 GPU 准备并行推进，前两类进度分别累计，回调可能交错；`ready` 在实例提交后报告。调用 `controller.abort()` 取消任务，调用方处理 Promise rejection。整体替换及档位切换在准备完成后提交；新的整体替换会使旧任务失效。

## 着色质量

```ts
const furniture = createFurnitureLayer(context, {
  decoderPath: '/draco/',
  shadingQuality: 'performance',
})
```

`shadingQuality` 接受 `ShadingQuality`：

- `'original'`（默认）：原始材质效果。
- `'performance'`：简化高光、反射和植被表面细节。
- `'economy'`：进一步减少表面细节；植被受光更平坦，关闭植被发光。

## 资源释放

```ts
const { materials, models, shaders } = furniture.getResourceStats()
furniture.clearUnused()
furniture.dispose()
context.dispose()
```

`clearUnused()` 释放预载和闲置缓存；`furniture.dispose()` 释放单层；`context.dispose()` 释放所有层及内部资源。应用管理 renderer、scene 和 camera 的生命周期。

## License

[MIT](./LICENSE) © 2026 NUAN5.PRO
