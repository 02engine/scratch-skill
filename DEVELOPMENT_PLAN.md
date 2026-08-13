# scratch-skill 完整开发计划

## 1. 项目定位

`scratch-skill` 是一个面向 AI 与人类协作的 Scratch 项目工程系统。

它不把网页编辑器中的临时 Blockly Workspace 当作源码，而是将每个 Scratch 作品管理为一个独立文件夹。项目文件夹内包含可读、可审查、可使用 Git 管理的多文件 Scratch DSL 源码、素材、扩展声明、自动化测试和同步元数据。

系统必须同时支持两条完整链路：

```text
本地多文件 Scratch DSL -> 编译 -> SB3 -> 浏览器运行与调试
SB3 -> 反编译 -> 本地多文件 Scratch DSL -> 继续修改
```

用户可以在 Scratch、TurboWarp、02Engine 或 Gandi 中修改生成的 SB3。AI 下一次接手时，必须能够检测这些外部修改，将其安全同步回本地源码，并继续在用户最新修改的基础上开发。

最终目标不是只生成一个可打开的 SB3，而是提供完整的项目生命周期：

1. 创建项目。
2. 导入已有 SB3。
3. 查看和理解项目。
4. 使用多文件源码编写或修改积木。
5. 管理角色、舞台、变量、列表、广播、造型、声音和扩展。
6. 编译并严格验证 SB3。
7. 在真实 Scratch VM/02Engine 环境中运行。
8. 模拟点击、拖动、键盘、绿旗和广播。
9. 读取运行状态、错误、性能并截图。
10. 将用户在图形化编辑器中的修改同步回源码。
11. 处理本地源码与外部 SB3 的并行修改。
12. 输出 Scratch、TurboWarp、02Engine 或 Gandi 兼容作品。

## 2. 设计原则

### 2.1 本地源码是 AI 的主要编辑界面

AI 默认只修改本地项目文件，不逐块操作网页编辑器。积木连接、Shadow、广播 ID、变量 ID 和素材 MD5 由确定性编译器负责。

### 2.2 SB3 与源码地位平等

源码是最适合 AI 修改的表示，SB3 是最适合图形化编辑器修改和发布的表示。两者都可能包含新修改，系统不能假定其中一方永远覆盖另一方。

### 2.3 统一中间表示

DSL 编译和 SB3 反编译必须经过同一套 Scratch IR：

```text
DSL Parser ──────┐
                 ├─> Scratch IR -> SB3 Serializer
SB3 Deserializer ┘

Scratch IR -> DSL Printer
```

禁止建立两套彼此独立的转换规则。

### 2.4 确定性构建

在源码、配置和素材不变时，重复构建必须产生语义一致的项目，并尽量产生相同的积木、变量、广播和素材 ID。

### 2.5 不静默丢失

未知扩展积木、未识别 Mutation、平台私有字段或暂时不能转换的内容必须以低层 IR 或 Raw Block 形式保留。不能为了生成“干净源码”而删除未知内容。

### 2.6 候选文件先验证

构建必须先写入候选文件。只有通过静态验证、SB3 重载验证和相关运行测试后，才能更新正式输出文件。

### 2.7 面向任意 Scratch 作品

`whzlGAMECORE` 是大型验收项目，不是编译器模板。任何项目特定逻辑、变量名、扩展或角色结构都不能硬编码进通用内核。

## 3. 系统边界

`scratch-skill` 包含以下职责：

- Scratch DSL 解析与格式化。
- Scratch IR 定义、比较与合并。
- SB3 导入、生成、验证和语义对比。
- 项目目录与配置管理。
- 角色、舞台、数据、广播和素材管理。
- 核心积木、自定义积木和扩展积木支持。
- localhost Runtime Harness。
- 运行时控制、状态读取、截图和性能采集。
- 测试场景执行。
- 外部 SB3 修改检测和双向同步。
- AI Skill 使用规范和统一 CLI。

以下内容不属于核心内核：

- 替代 Scratch/02Engine/Gandi 的完整图形化编辑器。
- 在编译器中实现某一款游戏的业务逻辑。
- 自动修复所有无法判断的人类与 AI 编辑冲突。
- 保证不同 Scratch 分支的所有私有扩展具有完全一致行为。

## 4. scratch-skill 仓库结构

计划将当前仓库建设为：

```text
scratch-skill/
├─ SKILL.md
├─ DEVELOPMENT_PLAN.md
├─ package.json
├─ package-lock.json
├─ agents/
│  └─ openai.yaml
├─ bin/
│  └─ scratch-skill.mjs
├─ src/
│  ├─ cli/
│  ├─ config/
│  ├─ project/
│  ├─ dsl/
│  ├─ ir/
│  ├─ compiler/
│  ├─ decompiler/
│  ├─ serializer/
│  ├─ validator/
│  ├─ sync/
│  ├─ merge/
│  ├─ assets/
│  ├─ extensions/
│  ├─ runtime/
│  ├─ testing/
│  ├─ adapters/
│  └─ reporting/
├─ harness/
│  ├─ index.html
│  ├─ harness.js
│  ├─ harness.css
│  └─ runtime-api.js
├─ references/
│  ├─ project-format.md
│  ├─ scratch-dsl.md
│  ├─ scratch-ir.md
│  ├─ sync-protocol.md
│  ├─ extension-support.md
│  ├─ runtime-testing.md
│  └─ compatibility.md
├─ assets/
│  └─ starter-project/
└─ tests/
   ├─ unit/
   ├─ compiler/
   ├─ decompiler/
   ├─ roundtrip/
   ├─ merge/
   ├─ runtime/
   ├─ compatibility/
   └─ fixtures/
```

`SKILL.md` 只保留 AI 必须遵循的短工作流。详细协议放在 `references/`，可重复且要求确定性的行为放在 CLI 和脚本中。

## 5. 每个 Scratch 项目的目录协议

每个作品是一个独立目录，目录根部必须存在 `scratch.project.json`：

```text
example-game/
├─ scratch.project.json
├─ src/
│  ├─ stage/
│  │  ├─ target.json
│  │  ├─ data.json
│  │  └─ scripts/
│  └─ sprites/
│     ├─ player/
│     │  ├─ target.json
│     │  ├─ data.json
│     │  └─ scripts/
│     └─ enemy/
│        ├─ target.json
│        ├─ data.json
│        └─ scripts/
├─ assets/
│  ├─ backdrops/
│  ├─ costumes/
│  └─ sounds/
├─ extensions/
├─ tests/
├─ dist/
├─ .scratch-build/
└─ .scratch-sync/
```

项目可以修改这些目录位置，但所有位置必须通过配置声明。CLI 不依赖固定目录名。

### 5.1 配置文件示例

```json
{
  "$schema": "https://scratch-skill.local/schema/project-v1.json",
  "format": "scratch-skill-project/v1",
  "name": "Example Game",
  "projectId": "example-game",
  "paths": {
    "source": "src",
    "assets": "assets",
    "extensions": "extensions",
    "tests": "tests",
    "build": ".scratch-build",
    "sync": ".scratch-sync",
    "inputSb3": "project/example-current.sb3",
    "outputSb3": "dist/example-final.sb3"
  },
  "targets": {
    "stage": "stage",
    "spritesRoot": "sprites"
  },
  "runtime": {
    "adapter": "02engine",
    "editorUrl": "http://localhost:8601/",
    "stageWidth": 480,
    "stageHeight": 360,
    "framerate": 30,
    "turboMode": false
  },
  "compatibility": {
    "profiles": ["scratch3", "02engine", "gandi"],
    "strict": true
  },
  "sync": {
    "mode": "three-way",
    "preserveBlockIds": true,
    "preserveWorkspacePositions": true,
    "onConflict": "report"
  },
  "build": {
    "candidate": ".scratch-build/candidate.sb3",
    "deterministicIds": true,
    "embedLocalExtensions": true
  }
}
```

### 5.2 路径规则

- 所有相对路径以 `scratch.project.json` 所在目录为基准。
- 路径解析后必须留在项目目录内，除非用户明确允许外部只读素材目录。
- `inputSb3` 表示当前用户可能在图形化编辑器中修改的作品文件。
- `outputSb3` 表示通过测试后交付的正式文件。
- `candidate` 必须与正式输出分离。
- 源码、同步状态和正式输出不能指向同一个文件。
- CLI 支持 `--project <config-path>` 显式指定项目。
- 未指定时，从当前目录向上寻找最近的 `scratch.project.json`。

### 5.3 一个目录包含一个项目

第一版规定一个项目目录只管理一个 Scratch 作品。多个作品使用多个项目目录，不在同一配置中声明多个输出作品。

这样可以保持：

- 状态检测明确。
- 同步基线唯一。
- 测试和输出对应清晰。
- AI 不会误改另一个作品。

## 6. 项目源码模型

### 6.1 舞台和角色配置

每个 Target 使用 `target.json` 描述非积木属性：

```json
{
  "format": "scratch-target/v1",
  "id": "sprite-player",
  "name": "Player",
  "isStage": false,
  "initialState": {
    "x": 0,
    "y": -100,
    "direction": 90,
    "size": 100,
    "visible": true,
    "rotationStyle": "all around",
    "draggable": false,
    "currentCostume": "idle"
  },
  "costumes": [
    {
      "id": "costume-player-idle",
      "name": "idle",
      "file": "../../../assets/costumes/player/idle.svg",
      "rotationCenterX": 32,
      "rotationCenterY": 48,
      "bitmapResolution": 1
    }
  ],
  "sounds": []
}
```

舞台配置额外保存背景、Tempo、视频透明度、文本转语音语言等舞台属性。

### 6.2 数据声明

`data.json` 描述变量和列表：

```json
{
  "variables": [
    {
      "id": "var-score",
      "name": "score",
      "scope": "global",
      "cloud": false,
      "initialValue": 0
    }
  ],
  "lists": [
    {
      "id": "list-items",
      "name": "items",
      "scope": "global",
      "initialValue": []
    }
  ]
}
```

广播统一在舞台或项目级符号文件中声明，角色只引用广播。

### 6.3 脚本文件

代码文件使用 `.scratch.js` 后缀。它是受限 Scratch DSL，不是可直接在 Node.js 中执行的普通 JavaScript。

```js
// @script player-startup
event.whenflagclicked({ $xy: { x: 40, y: 40 } }, () => {
  motion.gotoxy({ X: 0, Y: -100 });
  looks.show({});
});
```

要求：

- 每个顶层脚本必须有唯一 `@script` 名称。
- `@script` 在同一 Target 内唯一。
- Scratch 控制流必须使用积木 DSL。
- 禁止通过普通 JS 控制流隐式表达 Scratch 线程。
- 文件可以容纳多个相关顶层脚本。
- 默认按功能拆分文件，不按单个积木拆分。
- 反编译始终输出规范化的 Canonical DSL。

### 6.4 推荐脚本拆分

```text
scripts/
├─ startup.scratch.js
├─ input.scratch.js
├─ movement.scratch.js
├─ animation.scratch.js
├─ messages.scratch.js
├─ clones.scratch.js
└─ procedures.scratch.js
```

分类只影响可读性，不决定脚本身份。脚本身份由 `Target ID + @script name` 确定。

## 7. 面向 AI 的 DSL 设计

### 7.1 Canonical DSL

第一版只公开一种规范语法，避免 AI 混用高级封装和底层 opcode。

```js
event.whenbroadcastreceived({
  $field_BROADCAST_OPTION: "game-start",
  $xy: { x: 80, y: 160 }
}, () => {
  data.setvariableto({
    $field_VARIABLE: "score",
    VALUE: 0
  });
});
```

### 7.2 DSL 限制

- 只允许已登记的积木命名空间调用。
- 只允许对象字面量作为积木参数。
- 只允许回调表示 Substack。
- 不允许任意函数调用进入生成结果。
- 不允许 `eval`。
- 不允许未声明的 JS 局部状态替代 Scratch 变量。
- 字面量类型必须保留数字、字符串、布尔和颜色语义。
- 菜单字段、变量字段、列表字段和广播字段必须显式区分。

### 7.3 自定义积木

自定义积木需要有规范声明，保留 Proccode、参数类型、默认值和 Warp：

```js
define({
  proccode: "move grid %n %b",
  arguments: [
    { name: "steps", type: "number", default: 1 },
    { name: "snap", type: "boolean", default: false }
  ],
  warp: true
}, () => {
  motion.changexby({
    DX: argument.reporter_string_number({ $field_VALUE: "steps" })
  });
});
```

定义和调用在 IR 中使用稳定 Procedure ID 关联，不仅依赖显示文本。

### 7.4 Raw Block 逃生舱

未知或尚未支持的内容使用可逆形式：

```js
scratch.rawBlock({
  id: "original-block-id",
  opcode: "vendorExtension_unknownOpcode",
  fields: {},
  inputs: {},
  mutation: {},
  shadow: false
});
```

Raw Block 必须能够无损写回 SB3，并在验证报告中标记为“保留但无法高级编辑”。

## 8. Scratch IR 设计

IR 是系统内部唯一语义真相。建议划分为：

- `ProjectIR`
- `TargetIR`
- `ScriptIR`
- `BlockIR`
- `InputIR`
- `FieldIR`
- `ProcedureIR`
- `AssetIR`
- `ExtensionIR`
- `MonitorIR`
- `PlatformMetadataIR`

每个 IR 节点包含：

- 稳定 ID。
- 类型。
- 所属 Target。
- 语义内容。
- 原始平台字段。
- 源码位置。
- 原 SB3 位置。
- 结构指纹。
- 是否为未知/原始节点。

示例：

```json
{
  "id": "block-change-x",
  "kind": "block",
  "opcode": "motion_changexby",
  "fields": {},
  "inputs": {
    "DX": {
      "kind": "literal",
      "literalType": "number",
      "value": 5
    }
  },
  "next": null,
  "source": {
    "file": "src/sprites/player/scripts/movement.scratch.js",
    "line": 6,
    "column": 3
  },
  "workspace": null
}
```

## 9. 双向转换

### 9.1 DSL 到 SB3

```text
发现项目配置
→ 读取 Target 与素材清单
→ 解析全部相关 DSL 文件
→ 构建符号表
→ 生成并验证 IR
→ 解析 Shadow 与菜单
→ 建立积木图
→ 写入 project.json
→ 写入素材与扩展
→ ZIP 为 candidate.sb3
→ 重载并再次验证
```

### 9.2 SB3 到 DSL

```text
读取 SB3 ZIP
→ 校验 project.json
→ 提取素材
→ 反序列化 Target 与积木图
→ 建立符号表
→ 生成 IR
→ 按 Target 和功能拆分脚本
→ 输出 Canonical DSL
→ 输出 Target/Data 配置
→ 保存原始平台元数据
→ 建立同步基线
```

### 9.3 Round-trip 验证

```text
SB3 A
→ IR A
→ DSL
→ IR B
→ SB3 B
→ 比较 IR A 与 IR B
```

比较语义，不比较 ZIP 字节：

- Target 数量、ID、名称和属性。
- 顶层脚本与积木图。
- Fields、Inputs、Shadow、Mutation。
- 变量、列表和广播。
- 自定义积木定义与调用。
- 造型、声音、顺序、中心点和分辨率。
- 扩展、Monitor 和平台元数据。

## 10. 稳定身份与源码映射

### 10.1 身份层次

- 项目：`projectId`
- Target：稳定 Target ID
- 顶层脚本：`Target ID + @script name`
- 积木：原始 Block ID 或确定性生成 ID
- 变量/列表/广播：显式稳定 ID
- 造型/声音：逻辑 Asset ID

### 10.2 新积木 ID

新积木 ID 基于以下内容生成并避免冲突：

```text
projectId + targetId + scriptName + structuralPath + localSalt
```

生成后保存到 `.scratch-sync/source-map.json`，源码行号变化时仍尽量复用 ID。

### 10.3 匹配回退顺序

同步时依次使用：

1. 原始稳定 ID。
2. 脚本 ID 和结构路径。
3. Opcode、邻接关系、Fields 和 Inputs 结构指纹。
4. 工作区位置和附近积木。
5. 无法确定则产生冲突，不猜测覆盖。

## 11. 项目状态检测

每次 AI 开始修改项目前必须执行：

```powershell
scratch-skill status --project <path> --json
```

状态至少包括：

```json
{
  "ok": true,
  "project": "Example Game",
  "sourceState": "unchanged",
  "sb3State": "changed",
  "baseAvailable": true,
  "conflicts": 0,
  "recommendedAction": "pull",
  "inputSb3": "project/example-current.sb3",
  "outputSb3": "dist/example-final.sb3"
}
```

状态类型：

- `clean`：源码和 SB3 与基线一致。
- `source-only`：只有源码发生变化，应构建。
- `sb3-only`：只有外部 SB3 变化，应 Pull。
- `both-changed`：双方都变化，应三方合并。
- `uninitialized`：没有同步基线，应 Import 或 Adopt。
- `conflicted`：存在未解决冲突，禁止正式导出。
- `missing-input`：配置中的输入 SB3 不存在。
- `invalid-project`：配置或源码无效。

## 12. 同步协议

项目同步状态存放在：

```text
.scratch-sync/
├─ state.json
├─ base.ir.json
├─ source-map.json
├─ remote-project.json
├─ conflicts/
└─ backups/
```

### 12.1 state.json

记录最近共同状态：

```json
{
  "protocol": "scratch-sync/v1",
  "projectId": "example-game",
  "baseIrHash": "...",
  "sourceHash": "...",
  "inputSb3Hash": "...",
  "outputSb3Hash": "...",
  "lastDirection": "export",
  "syncedAt": "2026-08-13T20:00:00+08:00"
}
```

### 12.2 Import

第一次接管已有 SB3：

```powershell
scratch-skill import game.sb3 --project ./game-source
```

Import 创建源码、配置、素材和初始同步基线。

### 12.3 Pull

只有 SB3 发生变化时：

```powershell
scratch-skill pull --project ./game-source
```

Pull 必须：

- 先创建恢复快照。
- 反编译新 SB3。
- 生成结构化差异摘要。
- 更新受影响的源码和素材。
- 保留未变化文件，避免无意义格式抖动。
- 完成后更新同步基线。

### 12.4 Build

只有源码发生变化时：

```powershell
scratch-skill build --project ./game-source
```

Build 只生成候选文件，不覆盖正式输出，也不改变共同同步基线。

### 12.5 Export

候选文件验证通过后：

```powershell
scratch-skill export --project ./game-source
```

Export 原子更新正式输出，并将新 IR 保存为共同基线。

### 12.6 双方变化

当源码和输入 SB3 都变化时：

```powershell
scratch-skill merge --project ./game-source
```

使用：

```text
Base IR + Source IR + External SB3 IR
```

进行三方合并。

## 13. 三方合并规则

### 13.1 自动合并范围

- 修改不同 Target。
- 修改同一 Target 中不同脚本。
- 修改同一脚本中不同稳定积木。
- 一方修改代码，另一方修改素材。
- 一方修改初始位置，另一方增加脚本。
- 双方新增不同脚本、角色或素材。
- 一方移动工作区坐标，另一方修改积木语义。

### 13.2 冲突范围

- 同一积木同一 Field/Input 被改成不同值。
- 一方删除、另一方修改同一节点。
- 同一角色被重命名为两个不同名称。
- 同一素材被双方替换为不同内容。
- 双方以不兼容方式调整造型或声音顺序。
- 一方删除数据符号，另一方继续引用。
- 自定义积木签名双方发生不同修改。

### 13.3 冲突保存

冲突不写入 `.scratch.js`，而写入：

```text
.scratch-sync/conflicts/<conflict-id>.json
```

示例：

```json
{
  "id": "conflict-player-speed",
  "kind": "block-input",
  "targetId": "sprite-player",
  "scriptId": "player-movement",
  "blockId": "block-change-x",
  "path": "inputs.DX",
  "base": 5,
  "source": 8,
  "external": 6,
  "resolution": null
}
```

解决命令：

```powershell
scratch-skill resolve conflict-player-speed --take source
scratch-skill resolve conflict-player-speed --take external
scratch-skill resolve conflict-player-speed --value 7
```

## 14. 素材双向管理

### 14.1 原始格式保留

- SVG 保持 SVG。
- PNG/JPG 保持原始位图。
- WAV/MP3/兼容音频保持原始字节。
- 不为编辑方便强制把位图包装为 SVG。

### 14.2 必须保留的素材信息

- 逻辑 ID。
- Scratch Asset ID。
- 名称。
- 文件路径。
- Data Format。
- MD5Ext。
- Rotation Center。
- Bitmap Resolution。
- 造型或声音顺序。
- 音频采样率和采样数（可获取时）。

### 14.3 素材冲突

素材冲突按内容哈希识别。双方替换同一素材时保留两个候选文件，禁止静默丢弃。

## 15. 扩展系统

### 15.1 扩展来源

- Scratch 核心积木目录。
- 项目本地扩展文件。
- URL 扩展。
- 已安装平台扩展。
- 从正在运行的 02Engine Runtime 扫描得到的扩展。

### 15.2 扩展注册表

每个扩展登记：

- ID。
- 名称。
- 来源和哈希。
- Opcode。
- Block Type。
- Arguments。
- Menus。
- Defaults。
- Substacks。
- Runtime 加载要求。
- 平台兼容信息。

CLI：

```powershell
scratch-skill blocks search canvas --json
scratch-skill blocks describe worldCanvas2d_runTrustedJavaScript --json
scratch-skill extension inspect ./extensions/example.js --json
```

### 15.3 未知扩展

未知扩展积木必须原样进入 Raw Block。只有在用户要求修改该积木语义时，才需要解析扩展或连接真实 Runtime 获取定义。

## 16. 编译器验证

### 16.1 Source 验证

- 配置 Schema。
- 路径存在性和边界。
- DSL 语法。
- 未知调用。
- 参数名称和类型。
- 未声明变量、列表、广播、角色、造型和声音。
- 重复 Target、脚本和符号 ID。
- 自定义积木定义与调用。
- 扩展积木定义。

### 16.2 IR 验证

- ID 唯一。
- 所有引用存在。
- Script 必须以 Hat 开始。
- Reporter/Boolean/Command 类型正确。
- Substack 合法。
- 自定义积木参数类型一致。
- 不存在不可序列化值。

### 16.3 SB3 图验证

- `next` 和 `parent` 一致。
- Inputs 引用存在。
- Shadow 正确。
- 无不可达或孤立积木。
- 无非法循环引用。
- Broadcast primitive 合法。
- Clone menu 有合法选项。
- Variable/List ID 与 Scope 正确。
- 当前造型索引合法。
- 素材 MD5 和 ZIP 文件一致。

### 16.4 平台验证

Profiles：

- `scratch3`
- `turbowarp`
- `02engine`
- `gandi`

平台规则独立配置。例如 Gandi 音频格式限制必须在导出前发现，而不是等编辑器导入时报错。

## 17. CLI 与 Skill 方法

统一命令名：

```text
scratch-skill
```

所有核心命令支持：

- `--project <scratch.project.json 或项目目录>`
- `--json`
- 明确退出码。
- 机器可读错误代码。

### 17.1 项目命令

```powershell
scratch-skill init
scratch-skill import
scratch-skill inspect
scratch-skill status
scratch-skill clean
```

### 17.2 转换与同步命令

```powershell
scratch-skill pull
scratch-skill merge
scratch-skill resolve
scratch-skill build
scratch-skill export
scratch-skill roundtrip
scratch-skill diff
```

### 17.3 内容管理命令

```powershell
scratch-skill target list
scratch-skill target add
scratch-skill target remove
scratch-skill asset list
scratch-skill asset add
scratch-skill asset remove
scratch-skill blocks search
scratch-skill blocks describe
scratch-skill extension inspect
```

这些命令用于结构化操作，但 AI 编写积木逻辑时仍直接修改源码文件。

### 17.4 验证与运行命令

```powershell
scratch-skill validate
scratch-skill serve
scratch-skill open
scratch-skill run
scratch-skill test
scratch-skill screenshot
scratch-skill diagnostics
scratch-skill performance
```

## 18. AI 标准工作流

### 18.1 修改已有项目

1. 定位配置文件。
2. 运行 `status --json`。
3. 根据状态执行 Pull、Merge 或直接继续。
4. 使用 `inspect --json` 获取项目概要。
5. 只读取相关 Target、脚本和配置。
6. 查询不熟悉的 Opcode/扩展定义。
7. 修改本地源码和必要素材。
8. 运行 Source 验证。
9. 构建 Candidate。
10. 运行 SB3 与平台验证。
11. 在 Runtime Harness 加载 Candidate。
12. 执行相关测试和截图。
13. 检查运行错误与性能。
14. 通过后 Export。
15. 向用户说明行为变化和验证结果。

### 18.2 导入用户作品

1. 检查 SB3 可读性。
2. 执行 Import 到新目录。
3. 执行 Round-trip。
4. 输出无法高级表示的内容清单。
5. 在 Harness 中运行原作品和重建作品。
6. 对比状态、截图和行为。
7. 确认基线后再开始修改。

### 18.3 禁止行为

- 未执行 Status 就覆盖输入 SB3。
- 未保存基线就 Pull。
- 在双方已变化时直接取一方覆盖另一方。
- 直接手工编辑 `.scratch-sync`。
- 测试失败时 Export 正式文件。
- 通过修改 SB3 内部 JSON 绕过编译器修复源码问题。
- 静默删除未知扩展积木。

## 19. Runtime Harness

### 19.1 目的

Harness 使用真实 Scratch VM、Renderer、Storage 和扩展加载链路运行 Candidate。它不是只显示截图的播放器，而是可自动控制和检查的测试环境。

### 19.2 Runtime API

```js
await scratchHarness.loadProject(url);
scratchHarness.greenFlag();
scratchHarness.stop();
scratchHarness.broadcast("game-start");
scratchHarness.clickStage(100, 50);
await scratchHarness.dragStage(0, 0, 120, -80, 800);
await scratchHarness.pressKey("space", 300);
scratchHarness.getVariable("Stage", "score");
scratchHarness.getList("Stage", "items");
scratchHarness.getTargets();
scratchHarness.getClones("Enemy");
scratchHarness.getThreads();
scratchHarness.getRuntimeErrors();
scratchHarness.getPerformance();
scratchHarness.captureStage();
```

### 19.3 坐标规范

- 测试输入使用 Scratch 舞台坐标。
- Harness 负责转换 DOM 像素、设备像素比、高清模式和舞台缩放。
- AI 不根据截图尺寸猜坐标。
- 支持通过角色 ID 或测试标记定位点击目标。

### 19.4 运行适配器

第一版：

- 独立 Scratch VM Harness。
- 02Engine localhost Adapter。

后续：

- TurboWarp Adapter。
- Gandi 运行/导入验证 Adapter（能力允许时）。

## 20. 自动化测试格式

测试文件保存在项目配置声明的 tests 目录。

```json
{
  "format": "scratch-runtime-test/v1",
  "name": "player collects coin",
  "setup": {
    "seed": "coin-test-001"
  },
  "steps": [
    { "action": "greenFlag" },
    { "waitFor": { "variable": ["Stage", "state"], "equals": "playing" } },
    { "action": "pressKey", "key": "right arrow", "durationMs": 800 },
    { "assert": { "variable": ["Stage", "score"], "equals": 1 } },
    { "assert": { "runtimeErrors": 0 } },
    { "screenshot": "player-collects-coin.png" }
  ]
}
```

需要支持：

- 变量和列表断言。
- Target 属性断言。
- 克隆数量和属性断言。
- 广播和线程断言。
- 点击、拖动、键盘和等待。
- 截图和像素非空检查。
- 截图基准对比。
- VM/控制台错误断言。
- FPS、长帧和内存阈值。
- 声音触发记录。

## 21. 用户交互设计

### 21.1 普通情况下少打扰用户

当状态明确且可以安全处理时，AI自行执行：

- SB3-only：自动 Pull。
- Source-only：修改后 Build/Test/Export。
- 无冲突的双方变化：自动 Merge。

### 21.2 必须说明的情况

- 检测到用户在外部编辑器中的修改。
- 发生真实语义冲突。
- 未知扩展只能保留但无法高级修改。
- 目标平台不支持某项内容。
- Runtime 测试与静态验证结果不一致。

### 21.3 用户不需要记命令

用户可以自然语言表达：

- “把这个 SB3 转成源码项目。”
- “我刚在 02Engine 改了角色，继续做。”
- “运行一下看看拖拽有没有问题。”
- “生成 Gandi 可以导入的版本。”

Skill 负责选择对应 CLI 方法。

## 22. 报告设计

所有 CLI JSON 输出采用统一结构：

```json
{
  "ok": true,
  "command": "build",
  "project": "example-game",
  "result": {},
  "warnings": [],
  "errors": [],
  "artifacts": []
}
```

错误必须包含：

- 稳定错误代码。
- 人类可读信息。
- 文件和行列（适用时）。
- Target/Script/Block ID（适用时）。
- 推荐修复操作。

## 23. 安全与恢复

- Import、Pull、Merge 和 Export 前创建可恢复快照。
- 正式 SB3 使用临时文件写入后原子替换。
- 不递归删除未验证路径。
- Clean 只清理配置声明的 Build 目录。
- 外部素材默认只读。
- 冲突未解决时禁止 Export。
- 每次成功 Export 保存基线哈希。
- 不在项目目录产生大量带时间戳的正式 SB3；历史恢复放进受控 Backup 目录。

## 24. 实施阶段

### 阶段 0：协议冻结与测试样本

目标：先固定最关键的数据协议。

任务：

1. 确定 `scratch.project.json` Schema。
2. 确定 Target/Data/Asset Schema。
3. 确定 Canonical DSL 子集。
4. 确定 Scratch IR v1。
5. 确定同步状态和错误协议。
6. 准备最小、标准、扩展和大型四类测试项目。

验收：Schema 测试通过，协议示例能覆盖基础 Scratch 项目。

### 阶段 1：项目管理与单向编译 MVP

目标：从本地多文件项目可靠生成标准 SB3。

任务：

1. 初始化仓库和 Skill。
2. 实现配置发现和路径解析。
3. 抽离/适配 02Agent `converter.js`。
4. 实现多文件 DSL 聚合。
5. 实现变量、列表、广播和 Target 绑定。
6. 实现造型、声音和项目打包。
7. 实现基础静态与图验证。
8. 实现 Candidate 与 Export。

验收：从零构建包含舞台、多个角色、变量、列表、广播、克隆、造型和声音的项目，并被 Scratch VM 重新加载。

### 阶段 2：SB3 反编译与 Round-trip

目标：任意标准 SB3 可转换为本地项目并重新构建。

任务：

1. 实现 SB3 解包与反序列化。
2. 实现 Target、数据、素材导出。
3. 实现积木图到 IR。
4. 实现 IR 到 Canonical DSL。
5. 实现自动脚本分类。
6. 实现 Raw Block。
7. 实现语义 Round-trip 比较器。

验收：测试夹具往返无语义丢失；未知积木仍存在。

### 阶段 3：稳定 ID 与增量同步

目标：用户外部修改后可以 Pull 回本地源码。

任务：

1. 实现 Source Map。
2. 实现 Base IR 和状态哈希。
3. 实现 Status 状态机。
4. 实现增量 Pull。
5. 保留未变化文件和格式稳定性。
6. 生成用户修改摘要。

验收：用户修改积木参数、增加脚本、调整角色属性和造型顺序后能准确同步。

### 阶段 4：三方合并

目标：AI 与用户并行修改时不互相覆盖。

任务：

1. 实现 Project/Target/Script/Block 级差异。
2. 实现稳定 ID 和结构指纹匹配。
3. 实现自动合并规则。
4. 实现结构化冲突。
5. 实现 Resolve 命令。
6. 实现合并后 Round-trip 与构建验证。

验收：预设合并矩阵全部通过，冲突不污染正式源码。

### 阶段 5：扩展与平台兼容

目标：覆盖 02Agent 原有扩展识别能力，并支持目标平台验证。

任务：

1. 抽离 BlockInfo 和扩展注册表。
2. 解析本地扩展 `getInfo()`。
3. 支持动态 Runtime 扫描。
4. 缓存扩展定义。
5. 实现 Scratch/TurboWarp/02Engine/Gandi Profile。
6. 验证扩展 URL、嵌入和平台限制。

验收：包含第三方扩展的项目可以编译、反编译和运行；未知扩展可逆保留。

### 阶段 6：Runtime Harness 与浏览器调试

目标：建立 AI 可重复操作的真实运行闭环。

任务：

1. 实现 localhost Harness。
2. 实现加载、绿旗、停止和广播。
3. 实现舞台坐标点击、拖动和键盘。
4. 实现状态、克隆、线程和错误读取。
5. 实现截图和性能采集。
6. 实现 02Engine Adapter。
7. 支持通过浏览器控制执行语义测试。

验收：无需人工点击即可运行测试项目并得到状态和截图。

### 阶段 7：测试框架与自动导出门禁

目标：只有真正可运行的 Candidate 才能成为正式输出。

任务：

1. 实现 JSON 测试 Schema。
2. 实现动作和断言执行器。
3. 实现截图基线。
4. 实现性能阈值。
5. 将测试结果接入 Export 门禁。
6. 输出统一报告。

验收：故意破坏输入、广播、拖拽或素材时测试能阻止 Export。

### 阶段 8：大型项目与真实平台验收

目标：证明系统不只适用于小型示例。

任务：

1. 导入 `whzlGAMECORE-final.sb3`。
2. 完成 Round-trip。
3. 修改局部脚本并重新生成。
4. 验证数千积木、数百素材和多个扩展。
5. 测试绿旗、地图、绘制、拖拽、克隆、Canvas、声音和存档。
6. 验证 Gandi 导入。
7. 测量构建、反编译、同步和运行性能。

验收：大型项目无语义丢失、无断连积木、可继续由用户与 AI 双向修改。

## 25. 测试矩阵

### 25.1 核心语义

- 所有 Scratch 3 核心积木类别。
- Hat、Command、Reporter、Boolean、Cap。
- Substack 和双分支。
- Shadow 与菜单。
- 自定义积木和 Warp。
- 克隆。
- 广播。
- 全局/局部变量与列表。

### 25.2 素材

- SVG、PNG、JPG。
- WAV、MP3 和平台支持格式。
- Rotation Center。
- Bitmap Resolution。
- 重名素材。
- 素材重排和删除。

### 25.3 同步

- 仅源码变动。
- 仅 SB3 变动。
- 双方修改不同内容。
- 双方修改同一脚本不同积木。
- 同一输入冲突。
- 删除/修改冲突。
- 重命名和顺序冲突。

### 25.4 平台

- Scratch VM 标准加载。
- TurboWarp 加载。
- 02Engine 加载与运行。
- Gandi Schema 和资源限制。

### 25.5 规模

- 1 个角色、10 个积木。
- 10 个角色、1000 个积木。
- 数千积木和数百素材。
- 大型嵌入扩展与大声音文件。

## 26. 第一版不做或延后

- 不实现完整 Blockly 图形编辑器。
- 不保证自动解决所有语义冲突。
- 不在第一版支持所有平台私有 Monitor UI。
- 不将普通 JavaScript 自动翻译为任意 Scratch 并发逻辑。
- 不通过图像识别代替 VM 状态检查。
- 不以 02Agent WebSocket 连接作为编译前提。

## 27. 最终验收标准

项目完成必须满足：

1. Skill 名称为 `scratch-skill`。
2. 每个作品由一个项目目录和一个配置文件管理。
3. 配置可声明源码、素材、测试、输入 SB3 和输出 SB3 位置。
4. AI 可以使用多文件 DSL 编写任意规模 Scratch 项目。
5. DSL 可编译为结构合法的 SB3。
6. SB3 可反编译为可读、可继续修改的多文件 DSL。
7. Round-trip 不丢失已知语义。
8. 未知扩展内容不会静默丢失。
9. 用户在图形化编辑器中的修改可 Pull 回源码。
10. 用户与 AI 并行修改可执行三方合并。
11. 冲突结构化报告且不会污染正式源码。
12. 变量、列表、广播、克隆、自定义积木和扩展均被支持。
13. 造型、声音、中心点、顺序和原始格式可逆保存。
14. Candidate 必须经过 Source、IR、SB3 和平台验证。
15. localhost Harness 可加载并运行项目。
16. AI 可控制绿旗、广播、点击、拖动和键盘。
17. AI 可读取变量、列表、Target、克隆、线程、错误和性能。
18. AI 可获取舞台截图并进行视觉验证。
19. 正式输出只在测试通过后原子更新。
20. `whzlGAMECORE` 大型项目通过导入、修改、构建、运行和再同步验证。

## 28. 开发顺序结论

实现时不得先投入大量时间制作浏览器控制界面。正确顺序是：

```text
项目协议
→ Canonical DSL 与 IR
→ 单向编译和严格验证
→ SB3 反编译与 Round-trip
→ 状态检测、Pull 和三方合并
→ 扩展支持
→ Runtime Harness
→ 自动测试与平台验收
```

原因是浏览器自动化只能证明当前生成文件是否运行，不能修复不可靠的源码模型和转换协议。先保证项目可以可靠双向表示，再建立运行反馈闭环，才能形成适合 AI 长期维护 Scratch 作品的通用 Skill。
