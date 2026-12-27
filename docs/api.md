# API 文档

本文档记录小程序前端当前已接入的后端 API。后端统一响应格式：

```json
{
  "code": 0,
  "message": "ok",
  "data": {}
}
```

---

## 打球记录分类

新增和编辑记录页通过 `GET /api/session-config` 获取二级选项。选择「训练 → 拉球」时，创建或更新记录提交 `category: 2` 和 `subCategory: 30`。

## 18. 球拍接口

### 18.1 球拍状态

| 值 | 含义 |
|---:|---|
| 1 | 主力拍 |
| 2 | 在用 |
| 3 | 已退役 |

### 18.2 RacketResponse

```json
{
  "id": 1,
  "libraryId": 1,
  "name": "EZONE 主力拍",
  "brand": "Yonex",
  "model": "EZONE 100",
  "status": 1,
  "imageUrl": "",
  "purchaseDate": "2026-01-01",
  "purchasePrice": 1599,
  "stringName": "Poly Tour Pro",
  "tension": 48,
  "lastStringDate": "2026-05-10",
  "lastStringCost": 80,
  "totalMinutes": 5160,
  "totalHours": 86,
  "createdAt": "2026-05-30T12:00:00+08:00",
  "updatedAt": "2026-05-30T12:00:00+08:00"
}
```

说明：

- `stringName`、`tension`、`lastStringDate`、`lastStringCost` 来自最近一条穿线记录。
- `totalMinutes`、`totalHours` 通过打球记录中的 `racketId` 统计。
- 前端球拍列表页当前会额外读取打球记录，计算球拍累计使用次数和累计使用时间。

### 18.3 获取球拍列表

球拍管理页使用。

```http
GET /api/rackets?includeRetired=true
Authorization: Bearer <token>
```

查询参数：

| 参数 | 类型 | 说明 |
|---|---|---|
| includeRetired | boolean | 是否包含已退役球拍，默认 `false` |

响应 data：

```json
[
  {
    "id": 1,
    "libraryId": 1,
    "name": "EZONE 主力拍",
    "brand": "Yonex",
    "model": "EZONE 100",
    "status": 1,
    "purchasePrice": 1599,
    "stringName": "Poly Tour Pro",
    "tension": 48,
    "lastStringDate": "2026-05-10",
    "lastStringCost": 80,
    "totalMinutes": 5160,
    "totalHours": 86
  }
]
```

前端使用场景：

- 球拍列表页展示我的球拍。
- 我的页面统计未退役球拍数量和球拍总消费。

### 18.4 获取球拍统计

统计当前登录用户的球拍数量和球拍相关消费。我的页面使用该接口展示球拍数量、球拍总消费和穿线总消费。

```http
GET /api/rackets/stats
Authorization: Bearer <token>
```

统计口径：

- `racketCount`：当前用户未删除球拍总数，包含主力拍、在用、已退役，不包含已逻辑删除球拍。
- `racketCost`：当前用户未删除球拍的购买费用合计，累加 `racket.purchase_price`，空值按 `0` 处理。
- `stringingCost`：当前用户未删除球拍的未删除穿线记录费用合计，累加 `racket_stringing_record.cost`。
- 已删除球拍不计入球拍总数、球拍花费和穿线费用。
- 已删除穿线记录不计入穿线费用。

响应 data：

```json
{
  "racketCount": 3,
  "racketCost": 4597,
  "stringingCost": 320,
  "totalCost": 4917,
  "racketCostText": "4597.00",
  "stringingCostText": "320.00",
  "totalCostText": "4917.00"
}
```

字段说明：

| 字段 | 类型 | 说明 |
|---|---|---|
| racketCount | number | 球拍总数，排除已删除球拍 |
| racketCost | number | 球拍购买费用合计 |
| stringingCost | number | 球拍穿线费用合计 |
| totalCost | number | 球拍购买费用 + 穿线费用 |
| racketCostText | string | 格式化后的球拍购买费用，保留两位小数 |
| stringingCostText | string | 格式化后的穿线费用，保留两位小数 |
| totalCostText | string | 格式化后的总费用，保留两位小数 |

curl 示例：

```bash
curl http://localhost:8081/api/rackets/stats \
  -H 'Authorization: Bearer <token>'
```

### 18.5 获取可选球拍列表

新增打球记录时使用，只返回未退役球拍：

```text
status IN (1, 2)
```

接口：

```http
GET /api/my-rackets
Authorization: Bearer <token>
```

响应 data 示例：

```json
[
  {
    "id": 1,
    "libraryId": 1,
    "name": "EZONE 主力拍",
    "brand": "Yonex",
    "model": "EZONE 100",
    "status": 1,
    "stringName": "Poly Tour Pro",
    "tension": 48,
    "lastStringDate": "2026-05-10",
    "totalHours": 86
  }
]
```

前端新增/编辑打球记录时写入：

```json
{
  "racketId": 1
}
```

球拍名称不再由前端传入；接口返回的 `racketName` 由后端按 `racketId` 关联我的球拍当前名称。

### 18.6 获取可选球鞋列表

新增打球记录时使用，只返回未退役球鞋：

```text
GET /api/shoes?includeRetired=false
```

对应 `status IN (1, 2)` 的未删除球鞋。前端新增/编辑打球记录时写入：

```json
{
  "shoeId": 1
}
```

球鞋名称不再由前端传入；接口返回的 `shoeName` 由后端按 `shoeId` 关联我的球鞋当前名称，`shoeId = 0` 时回退快照 `shoe_name`。

### 18.7 添加球拍

添加球拍只维护球拍本体信息，不创建穿线记录。

```http
POST /api/rackets
Authorization: Bearer <token>
Content-Type: application/json
```

从球拍库选择时请求体示例：

```json
{
  "libraryId": 1,
  "name": "EZONE 主力拍",
  "brand": "Yonex",
  "model": "EZONE 100",
  "imageUrl": "",
  "purchaseDate": "2026-01-01",
  "purchasePrice": 1599
}
```

手动添加时请求体示例：

```json
{
  "name": "我的老款备用拍",
  "brand": "Volkl",
  "model": "V-Cell 10",
  "purchasePrice": 1200
}
```

规则：

- `name` 必填。
- `libraryId` 可选。
- 新增球拍默认 `status = 2`，表示在用。
- 从球拍库选择时，后端可根据 `libraryId` 补全 `brand`、`model`、`imageUrl`。
- 当前接口不再接收/处理 `stringName`、`tension`、`lastStringDate`、`lastStringCost`。

### 18.7 获取球拍详情

球拍详情页使用。我的页面当前也会调用该接口汇总穿线总消费。

```http
GET /api/rackets/:id
Authorization: Bearer <token>
```

响应 data：

```json
{
  "racket": {
    "id": 1,
    "libraryId": 1,
    "name": "EZONE 主力拍",
    "brand": "Yonex",
    "model": "EZONE 100",
    "status": 1,
    "purchaseDate": "2026-01-01",
    "purchasePrice": 1599,
    "stringName": "Poly Tour Pro",
    "tension": 48,
    "lastStringDate": "2026-05-10",
    "lastStringCost": 80,
    "totalHours": 86
  },
  "stringingRecords": [
    {
      "id": 1,
      "racketId": 1,
      "stringName": "Poly Tour Pro",
      "tension": 48,
      "cost": 80,
      "stringDate": "2026-05-10 19:30",
      "usageMinutes": 360,
      "createdAt": "2026-05-30T12:00:00+08:00",
      "updatedAt": "2026-05-30T12:00:00+08:00"
    }
  ]
}
```

前端使用场景：

- 点击球拍列表条目进入详情页。
- 详情页在每条穿线记录的型号右侧显示 `stringingRecords[].usageMinutes`，精确到分钟。没有上场记录时显示「累计 0 分钟」。主力拍和在用球拍的首条记录标为「当前」。
- 我的页面统计穿线总消费：累加所有 `stringingRecords[].cost`。

### 18.8 编辑球拍

```http
PUT /api/rackets/:id
Authorization: Bearer <token>
Content-Type: application/json
```

请求体：

```json
{
  "libraryId": 1,
  "name": "EZONE 主力拍",
  "brand": "Yonex",
  "model": "EZONE 100",
  "status": 1,
  "imageUrl": "",
  "purchaseDate": "2026-01-01",
  "purchasePrice": 1599
}
```

说明：

- `status = 1`：设为主力拍，后端会自动将当前用户其他主力拍改为在用。
- `status = 2`：在用。
- `status = 3`：退役。
- 编辑球拍不再接收/处理穿线信息。

### 18.9 设置主力拍

球拍详情页使用。

```http
POST /api/rackets/:id/set-primary
Authorization: Bearer <token>
```

规则：

- 系统只允许当前用户存在一支主力拍。
- 设置成功后，原主力拍会自动变成在用。

### 18.10 退役球拍

球拍详情页使用。

```http
POST /api/rackets/:id/retire
Authorization: Bearer <token>
```

规则：

- 退役后 `status = 3`。
- 默认球拍列表不展示。
- `/api/my-rackets` 不返回退役球拍。
- 历史打球记录和统计不受影响。

### 18.11 删除球拍

球拍列表页左滑删除使用。

```http
DELETE /api/rackets/:id
Authorization: Bearer <token>
```

响应 data：

```json
{
  "deleted": true
}
```

说明：

- 当前实现为逻辑删除，更新 `deleted_at`。
- 删除后默认列表、我的球拍列表不再返回。
- 历史打球记录中的 `racketId` 不会被清空。

### 18.12 新增穿线记录

穿线信息通过独立接口维护。

```http
POST /api/rackets/:id/stringing-records
Authorization: Bearer <token>
Content-Type: application/json
```

请求体：

```json
{
  "stringName": "Poly Tour Pro",
  "tension": 48,
  "cost": 80,
  "stringDate": "2026-05-10"
}
```

说明：

- `stringName` 必填。
- `stringDate` 必填，格式 `YYYY-MM-DD`。
- 球拍列表和详情中的当前球线信息来自最近一条穿线记录。

---

## 19. 球拍库与添加球拍选择接口

### 19.1 获取球拍库，按品牌分类

添加球拍页面使用。返回系统球拍库中的球拍，并按品牌分组。

```http
GET /api/racket-library
Authorization: Bearer <token>
```

响应 data 示例：

```json
[
  {
    "brand": "Yonex",
    "items": [
      {
        "id": 1,
        "brand": "Yonex",
        "model": "EZONE 100",
        "releaseYear": 2025,
        "weight": 300,
        "headSize": 100,
        "imageUrl": ""
      }
    ]
  },
  {
    "brand": "Wilson",
    "items": [
      {
        "id": 7,
        "brand": "Wilson",
        "model": "Blade 98 16x19",
        "releaseYear": 2024,
        "weight": 305,
        "headSize": 98,
        "imageUrl": ""
      }
    ]
  }
]
```

### 19.2 从球拍库添加到我的球拍

用户选择球拍库中的球拍后，新增我的球拍时传 `libraryId`。

```http
POST /api/rackets
Authorization: Bearer <token>
Content-Type: application/json
```

请求体示例：

```json
{
  "libraryId": 1,
  "name": "EZONE 主力拍",
  "purchaseDate": "2026-01-01",
  "purchasePrice": 1599
}
```

说明：

- `libraryId` 有值时，后端会从球拍库补全 `brand`、`model`、`imageUrl`。
- 如果请求体里也传了 `brand`、`model`、`imageUrl`，以前端传入值为准。
- `name` 仍可自定义，比如“EZONE 主力拍”。

---

## 20. 我的页面球拍消费统计

我的页面直接使用后端统计接口：

```http
GET /api/rackets/stats
Authorization: Bearer <token>
```

展示字段：

| 前端展示 | 接口字段 |
|---|---|
| 球拍 | `racketCount` |
| 球拍总消费 | `racketCostText` |
| 穿线总消费 | `stringingCostText` |

说明：

- 统计口径以后端 `/api/rackets/stats` 为准。
- 前端不再通过 `GET /api/rackets` 和 `GET /api/rackets/:id` 组合计算我的页面消费统计。

---

## 21. 意见反馈

### 21.1 提交意见反馈

我的页面提供“意见反馈”入口，进入反馈页填写内容后提交：

```http
POST /api/feedback
Authorization: Bearer <token>
```

请求体：

```json
{
  "content": "希望支持按周查看统计"
}
```

字段说明：

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `content` | string | 是 | 反馈内容，最长 1000 字 |

响应 data：

```json
{
  "id": 1,
  "content": "希望支持按周查看统计",
  "status": 0,
  "createdAt": "2026-08-11T10:00:00+08:00"
}
```

前端通过 `miniprogram/services/feedback-api-service.ts` 的 `createFeedbackFromApi` 提交，不直接调用 `wx.request`。


## 球拍库审核（2026-10-19）

- `racket_library.is_reviewed` / API `isReviewed`：0 待审核，1 已审核；`reviewedBy`、`reviewedAt` 为审核管理员和时间，存量初始化数据可为空。
- 普通用户的球拍库列表、品牌、系列、品牌/系列统计仅包含已审核球拍；传 `isReviewed=0` 也无法绕过后端过滤。
- 管理员身份继续由 JWT 当前用户 ID + `admin.userIds` 白名单确定。管理员列表及统计默认全部，支持 `?isReviewed=0` 或 `?isReviewed=1`。统计接口仅按审核状态筛选，品牌/系列参数仍用于列表。
- 新增 `PUT /api/admin/racket-library/:id/review`，请求 `{ "isReviewed": 1 }` 审核通过，`{ "isReviewed": 0 }` 撤回；响应为标准 envelope，data 为球拍库条目。缺失/非法状态返回 40001，非管理员返回 40301，不存在返回 40401。重复设置相同状态不改变原审核时间。
- 管理员手动新增自动审核通过并记录审核人、时间。所有用户新增个人球拍或改绑库条目时只能引用已审核球拍；撤回不影响已有个人球拍、历史记录及原引用的编辑。
- 小程序管理员球拍库提供全部/待审核/已审核筛选及单条审核、撤回按钮，提交期间防重复点击。

### 部署与外部同步约定

1. 暂停外部球拍同步，备份球拍库，并在现有环境执行一次 `migrations/026_add_racket_library_review.sql`。该脚本先以默认 1 新增字段初始化存量，再将未来默认改为 0；两条 DDL 必须全部成功后才能恢复同步。此迁移不可重复执行，全新库使用已更新的 init.sql。
2. 部署后端和小程序。数据库迁移必须先于后端部署。
3. 外部同步新增应省略审核字段或显式写 0；遇到已审核条目跳过业务字段覆盖，待审核条目允许更新但保持 0；不得更新审核字段。完成同步程序调整后再恢复同步。

本仓库未找到外部同步程序，数据库默认值只能保证省略审核字段的新增处于待审核，不能限制外部程序直接覆盖已审核数据。外部同步实现仍需在其所在项目调整。本次未连接数据库、未执行迁移、未部署。


## 球线库基础查询（2026-10-21）

以下接口需要 JWT，独立于穿线记录保存协议：

- `GET /api/string-library?keyword=&brand=&page=1&pageSize=20`：查询已发布型号。keyword 最长 100 字符，brand 最长 100 字符；page 1～10000，pageSize 1～50。关键词匹配品牌、型号、中文名、别名，LIKE 通配符按字面量处理。响应 data 为 `{items,page,pageSize,total}`。
- `GET /api/string-brands`：返回存在已发布型号的品牌名称字符串数组。

items 字段：id、brand、model、nameZh、material、sourceUrl、variants；variants 为 `{id,diameterMm}` 数组。无结果返回空数组，查询失败返回既有统一错误结构。当前按品牌、型号、ID 排序；暂未实现相关度排序、详情、审核、最近使用和穿线结构化保存接口。

部署前手动执行后端迁移 `027_create_string_library.sql`。迁移未自动执行、不附带未经核验的种子数据；空库时查询正常返回空列表。材质暂为来源描述文本，未添加数字枚举。当前版本是基础查询阶段，后续按评审设计完善品牌实体、审核与来源模型。


## 结构化穿线记录（2026-10-21，破坏性变更）

用户已确认：切换新结构，不兼容旧客户端写入，历史记录保留原文。

`POST /api/rackets/:id/stringing-records` 与 `PUT /api/rackets/:id/stringing-records/:recordId` 必须提交 `lines.main` 与 `lines.cross`，原 `stringName` 不再是写入字段；只传旧字段返回 40001。两侧格式：

```json
{
  "lines": {
    "main": {"stringId": 1, "variantId": 2, "customName": "", "color": ""},
    "cross": {"stringId": null, "variantId": null, "customName": "手动名称", "color": ""}
  },
  "verticalTension": 50,
  "horizontalTension": 48,
  "cost": 100,
  "storeName": "",
  "stringDate": "2026-10-21 19:30"
}
```

库选择：stringId 为正整数，variantId 可空，customName 空；规格必须属于该型号。手动选择：两个 ID 均空，customName 去除首尾空白后 1～100 字符。color 可空、最多 50 字符。同线也提交两个相同选择。两侧与父记录原子写入；型号名、线径快照由服务器生成，不采信客户端展示名。

穿线记录响应增加 `lines`：包含 main/cross，两侧字段为 stringId、variantId、name、diameterMm、color。历史无结构记录 `lines=null`，展示 `stringName` 原文；新记录的 `stringName` 是服务器生成的只读摘要，用于现有球拍和历史展示，不支持旧请求回写。编辑历史记录时，新客户端将原文明确作为手动名称，旧数据库 string_name 原文不改写，不自动匹配库。

- `GET /api/rackets/:id/stringing-records/latest`：本人球拍最近未删除记录，无记录 data=null；日期与 ID 倒序，验证球拍归属；两侧追加 isSelectable。可复用球线与磅数，不复制日期、费用或地点。
- `GET /api/string-library/recent`：本人未删除球拍与穿线记录中，按日期/ID倒序去重最多 6 个单侧配置，返回两侧快照格式及 isSelectable。历史文本作为手动项返回，库下架项不可直接新建引用。查询分批扫描至 6 个唯一项或历史耗尽。
- `GET /api/string-library` 额外支持 `stringId` 正整数筛选，供已选型号直接补线径。

下架型号只允许同一历史记录同一侧原样保留；新建或复用时须重新选线，或由用户明确转换成手动名称。改名不会改写历史快照。全部接口沿用 JWT 和统一响应、错误码。

上线前备份，并按顺序执行 `027_create_string_library.sql`、`028_create_stringing_lines.sql`；没有自动执行迁移或灌入商品数据。部署新后端并发布新小程序应协调进行，旧客户端写入将失败。回滚前暂停新穿线写入并备份新增数据；不得直接删除快照表后启动仍依赖它的服务。回滚应用到旧版本会丢失新结构展示能力，因此不以降级作为常规回退，优先前滚修复。回退后端前需另行评审新记录如何显示，不能将空旧字段误认为已恢复。


### 2026-10-27 手动球线线径

穿线写入lines.main/cross增加可选 `customDiameterMm: number | null`，仅用于两个库ID均为空的手动球线；取值0.50～2.00毫米、最多两位小数，留空/null表示未知。库选择不能传非空自定义线径，仍由variantId决定规格。手动线径保存到现有racket_stringing_lines.diameter_mm_snapshot，响应仍为diameterMm。最近使用按名称、颜色、线径区分手动项，无新增表或迁移。

### 球鞋别名

新增和编辑球鞋页面支持填写可选别名，复用 `POST /api/shoes`、`PUT /api/shoes/:id` 的 `name` 字段（最长 100 字符），存储于 `my_shoes.name`。提交时去除首尾空格；清空后使用型号，型号为空时使用品牌。编辑时回填当前名称。球鞋列表、详情、记录页选择器均展示该名称；品牌与型号保持独立。接口和数据库结构不变。


## 2026-10-27 地图场地与最近使用推荐

### 场地协议

- 记录创建/更新必须同时提交 `courtName`（字符串，允许空）与 `courtLocation`（完整对象或显式 null）。不兼容旧版保存；缺字段返回 HTTP 400、code=40001、message="请更新小程序后重试"。
- 地图位置对象为 `{address, latitude, longitude, coordinateSystem:"gcj02"}`。地址必传字符串，可空，最多 512 个 Unicode 码点；纬度 [-90,90]、经度 [-180,180] 必须明确为数值，允许 0，统一保留 7 位小数。名称最多 128 个 Unicode 码点，名称与地址去除首尾空白。
- 名称非空且位置为 null 表示手动/历史场地；清空提交 `courtName:"",courtLocation:null`。空名称不得携带位置。编辑其他字段时保留完整位置快照。
- 记录详情、列表、最近一次及首页 latestSession 的 `courtLocation` 均返回对象或 null；不返回 snake_case 数据库列。
- `GET /api/user-settings` 新增 `defaultCourtLocation`。`PUT /api/user-settings` 修改场地时必须成组传 `defaultCourtName` 与 `defaultCourtLocation`；两者都不传时不修改场地，允许只更新签名或默认时长。名称 null、只传位置或只传名称均拒绝。
- 名称与位置一次保存；默认设置同请求的各项在用户行锁保护下原子提交。已有历史名称保留、位置为空，不自动补坐标。

地图场地字段示例（记录请求还须包含 date 等原有必填项）：

```json
{
  "courtName": "示例网球中心",
  "courtLocation": {
    "address": "北京市示例地址",
    "latitude": 39.9501234,
    "longitude": 116.4701234,
    "coordinateSystem": "gcj02"
  }
}
```

### 推荐接口

`GET /api/sessions/court-recommendations`：JWT 鉴权，不接收 userId。统一响应的 data 为：

```json
{
  "latestCourt": null,
  "recentCourts": [
    {"courtName":"手动场地","courtLocation":null}
  ]
}
```

- latestCourt 是最近一条未删除记录的场地快照；最近记录场地为空时返回 null，不跳过该记录自动填入更早场地。
- recentCourts 从当前用户全部未删除历史，按打球时间 date DESC、id DESC 精确去重，最多 4 项。地图场地按名称、地址、7 位小数坐标及坐标系区分，纯名称场地与地图场地分别去重。
- 前端排除当前已选场地后展示前 3 项；有默认球场优先带入，没有默认时才使用 latestCourt；编辑页不自动带入或展示推荐。
- 服务端每批读取 100 条场地投影，使用时间/ID 游标，找到 4 项即停止，接口最多执行 5 秒；失败不返回不完整的成功结果。不将全部历史传至前端，不按频次或当前位置排序。
- 地图选点、推荐点击只修改草稿；用户点保存后才上传。地址与坐标不写本地持久化、请求响应原文日志或行为埋点。

### 发布依赖

前后端须协同发布。已有环境备份并执行 `migrations/029_add_court_location.sql`，为记录增加地址、可空坐标及坐标系列，扩容 user_settings.setting_value 为 TEXT，新增设置键 4 保存默认位置 JSON。迁移使用数据库级存储过程，需 CREATE/ALTER ROUTINE 权限；不使用会话临时表，支持部分完成后重试。有效设置键存在重复时会在增列前中止，不能自行清理。SQL 控制台须将 CREATE PROCEDURE ... END 作为完整语句执行；mysql CLI 使用 DELIMITER。

新环境当前 init.sql 已包含此结构，不应再重复执行 029；实际部署必须按迁移记录与 INFORMATION_SCHEMA 核验。增列和扩容在回退时保留；回退旧后端前暂停相关写入，避免旧代码造成名称与位置不一致。微信后台位置接口资格、隐私指引和 iOS/Android 真机地图流程仍需上线前验证。


## 2026-10-30 穿线地图地点

穿线创建/更新请求及响应新增 `storeLocation`（null 或 `{address,latitude,longitude,coordinateSystem:"gcj02"}`），必须显式提交。留空：`storeName:""`、`storeLocation:null`；非空名称必须配合法位置。名称最多100字、地址512字，坐标7位小数。不兼容历史手填地点。

`GET /api/stringing-stores/recent`：JWT 鉴权，无参数，统一响应 data 为 `[{storeName,storeLocation}]`，没有为 `[]`。按当前用户跨球拍的穿线时间和ID倒序读取，排除已删除记录、已删除球拍和无有效位置记录，以名称、地址、坐标及坐标系去重，返回最多三个不同场所。

先执行后端 `migrations/030_add_stringing_store_location.sql`（新增 `racket_stringing_record` 的 store_address VARCHAR(512)、store_latitude/store_longitude DECIMAL(10,7)、store_coordinate_system VARCHAR(16) 独立列），再部署后端与前端。无历史回填或兼容。


### 2026-10-30 穿线地点存储统一

穿线地点与球场一致使用独立列：`store_name VARCHAR(100)`、`store_address VARCHAR(512) NOT NULL DEFAULT ''`、`store_latitude DECIMAL(10,7) NULL`、`store_longitude DECIMAL(10,7) NULL`、`store_coordinate_system VARCHAR(16) NOT NULL DEFAULT ''`。不使用 store_location JSON 列。接口仍为 storeLocation 对象或 null，由 model 在独立列与对象间转换。清空地点时地址和坐标系为空、经纬度为 SQL NULL。更新尚未执行的迁移030，无历史 JSON 迁移、无兼容逻辑。


## 2026-10-31 取消球拍库审核

- 球拍库列表、品牌、系列和统计对所有已登录用户开放全部入库球拍；添加个人球拍不再要求审核通过。
- 移除审核筛选、状态、按钮及审核 API，查询不再发送 isReviewed，响应移除审核字段；管理员新增权限不变。
- 修改球拍 model/service/repository/handler、路由及小程序球拍库页面、服务和类型；init.sql 不再定义审核列。历史迁移026停用，已有审核列无需删除，未操作业务数据库或部署。
- 检查：前端 npm run typecheck 通过；后端 GOCACHE=/tmp/tennisday-go-cache go test ./... 通过。

### 球线使用足迹

首页主力拍和「我的球拍」读取 `GET /api/my-rackets/primary`、`GET /api/rackets` 返回的 `afterStringingUsageMinutes` 和 `recentStringingUsage`。累计时长覆盖本次穿线后的全部使用记录。迷你柱图按北京时间自然日合并同一天的场次，每柱显示当天的 `durationMinutes` 之和。最多展示最近 12 个上场日，默认显示最新 6 个，其余日期可横滑查看。已穿天数根据最新穿线记录的日期按北京时间计算，当天显示「今天穿线」。

球拍详情读取 `GET /api/rackets/:id` 的 `stringingUsageSessions`，按时间从新到旧展示本次穿线后每场的日期和时长。场次字段为 `id`、`date`（`YYYY-MM-DD HH:mm`）、`durationMinutes`。穿线前、已删除和其他球拍的记录不参与统计。卡片中的换线提示标为系统建议，依据已有的 `stringHealth.state` 显示。

同一详情响应的 `stringingRecords[].usageMinutes` 由服务端按每次穿线单独累计。以打球开始时间为准，包含本次穿线时刻，截止到下一次有效穿线之前。相同穿线时间以 ID 较大的记录为准。最新一条累计时长与上方柱图的 `afterStringingUsageMinutes` 一致。

### 数据看板日活（2026-12-14）

`GET /api/admin/analytics/daily` 每日项 `dailyActiveUsers: number | null` 统计当天成功调用 `POST /api/analytics/app-open/identify` 的未删除账号数，按北京时间自然日去重。首次成功采集前及未来为 null，采集后无上报为 0。匿名打开及业务新增指标 activeUsers 独立统计。

## 记录偏好扩展（2026-12-24，v1.1 调整）

- `GET /api/user-settings` 返回 `defaultCategory`、`defaultSubCategory`、`defaultCost`；`0`（类型为 `0/0`）统一表示未设置。缺失键、旧数据值为 `"0"` 或类型组合已失效时按未设置返回 `0`，不导致设置页加载失败。
- `PUT /api/user-settings` 可选提交 `defaultCategory` 与 `defaultSubCategory`（必须成对；`0/0` 或默认组合「日常球局(1) · 双打(2)」均视为回到默认，后端删除键 5、6，不写入 `"0"` 或默认组合等无意义行；其余必须是当前 `/api/session-config` 合法组合，否则返回 400「默认类型无效」）以及 `defaultCost`（`0 <= value <= 9999.99`，最多两位小数；`0` 视为回到默认，后端删除键 7，不写入 `"0"`；非法值返回 400「默认花费需在 0-9999.99 元之间，最多两位小数」）。
- 前端设置页未设置时行内直接显示默认值：默认类型显示 `日常球局 · 双打`、默认花费显示 `0 元`，不再出现「未设置」选项；默认类型与默认花费弹层均无「未设置」按钮（默认时长交互不变），类型弹层未设置时预选 `日常球局 · 双打`（配置缺失该组合时预选配置首个合法组合），花费弹层未设置时预填 `0`。保存时默认类型组合提交 `0/0`，花费为 `0` 或留空提交 `0`。
- 前端设置页在加载用户设置时一并请求 `/api/session-config` 获取类型选项，类型加载失败不阻塞其他偏好；新建记录在类型配置与用户设置都就绪后回填默认类型（偏好 `0/0` 或默认组合回退 `日常球局 · 双打`）和默认花费（`0` 时输入框为空、金额为 0），编辑已有记录不应用偏好。
