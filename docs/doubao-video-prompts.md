# 豆包网页版「AI 创作 → 视频」剩余动作提示词（10 秒 × 4 动作 / 段）

> 用法：网页版 doubao.com → 左侧「AI 创作」→ 切「视频」→ 模型选 **Seedance 2.0（不带「升级」标的）** → 上传三张参考图：`docs/ref-deepseek-mascot.png`、`docs/ref-openai-mascot.png`、`docs/duo-first-frame.png`（有「首帧」位就把第 3 张设为首帧）→ 比例 **16:9**、时长 **10s** → 粘贴下面【通用设定段】+ 对应段落 → 生成 → 下载 mp4 丢到项目根目录 `豆包动作视频/` 文件夹，告诉我文件名即可（我负责去水印、转 30fps、切单元、入池、实测）。

---

## 通用设定段（每次都粘在最前面）

```
参考我上传的3张图片：图1是左边的蓝发男生，图2是右边的银白头盔机器人，图3是两人的合影和影棚场景。
保持两个角色的头部造型、服装、颜色、比例与图片完全一致：左边蓝发、戴浅蓝耳机、蓝色连帽卫衣、白色长裤、蓝白鞋、身后有蓝色鲸尾；右边银白头盔、深蓝卫衣配青绿滚边、圆形胸标、青绿耳罩、深色长裤、青绿配色鞋。
两个角色全身从头到脚入镜，脚不超出画面。固定机位正面平拍，不推拉、不剪辑、不换场景；纯浅灰白影棚背景带淡淡地面反光；不要文字、logo、字幕、水印，不要其他人。
```

---

## 街舞 D —— Popping / Locking 机械卡点（最“激情”，高优先）

```
【通用设定段】
两人同步表演 Popping / Locking 风格的机械卡点街舞，动作像被电流击中一样一顿一顿，每个动作约2.5秒，动作清晰有分隔，Cute & cool：
1）Robot 机械人：身体和手臂一节一节地转动，每个位置定格一下；
2）Pop 爆点：胸口和手臂瞬间收紧弹出，再放松；
3）Tutting 埃及手：双臂在胸前摆出90°几何方框造型，左右换手；
4）Lock 锁定：双臂屈肘定住，弹一下再收回来。
```

## 街舞 E —— 下地 / 旋转 炸场（可选，第三顺位）

```
【通用设定段】
两人同步表演街舞下地与旋转动作，每个动作约2.5秒，干净利落、滑稽可爱：
1）C-Walk：双脚脚跟脚尖交错左右移动，双手自然摆动；
2）6-step 六步：双手撑地，双腿交替绕圈迈步；
3）Baby Freeze：双手撑地，双膝架在手臂上定格平衡；
4）起身转身：从地面弹起，原地转一圈接双手举起收尾。
```

## 芭蕾 C —— 流动连接 + 小跳（高优先）

```
【通用设定段】
两人同步做芭蕾把杆外的流动连接组合，身姿挺拔、脚尖外开、手臂圆润，每个动作约2.5秒，轻盈优雅：
1）Chassé 追步：前脚滑出，后脚跟上并拢；
2）Glissade 滑步：擦地跳出，再并脚落地；
3）Pas de bourrée 三步换位：后-旁-前三步小步移动；
4）Échappé 打开：双脚跳起打开到二位蹲，再跳起并回五位。
```

## 芭蕾 D —— 旋转 + 大跳（高潮段落，高优先）

```
【通用设定段】
两人同步做芭蕾高潮段落，旋转与大跳，每个动作约2.5秒，优雅有力量：
1）Pirouette 单腿转：吸腿立脚尖原地转一整圈，双臂抱圆；
2）Chaînés 链式转：双脚并拢快速交替小转一圈；
3）Piqué arabesque 上步阿拉贝斯克：上步立脚尖，后腿向后抬起伸直；
4）Grand jeté 大跳：向前大跳，空中前后劈叉，轻盈落地。
```

## 芭蕾 E —— 表演性 / 谢幕（可选，最后顺位）

```
【通用设定段】
两人同步做芭蕾表演性组合与谢幕，每个动作约2.5秒，优雅温柔：
1）Cambré 旁弯：双脚站好，上身向侧缓缓弯下再起；
2）Penché 俯身：单腿站立，上身前倾，后腿向后高高抬起；
3）Pas de chat 猫跳：双脚依次向上收起跳起，像小猫跃过；
4）Révérence 谢幕：双手提裙摆，优雅屈膝行礼，起身微笑。
```

---

## 可做可不做：新舞种（动作池已够用时再说）

- **K-pop 编舞段**（如舞台刀群舞定点 + 手势 + 顶胯）
- **民族舞段**（如蒙古舞抖肩、傣族舞三道弯、新疆舞动脖 + 转腕）
- **伦巴段**（方形步、纽约步、定点转）

> 每新开一个舞种，需要另外定一套 style 标签（现有只有 `hiphop` 和 `ballet`，BPM ≥120 选街舞、≤100 选芭蕾）。

---

## 已经做完的（不用再做）

| 舞种 | 舞段 | 状态 |
| --- | --- | --- |
| 街舞 A | `duo-hiphop`（bounce/rock/arm wave/指天/侧弓步/击掌/转身） | ✅ 5 units |
| 街舞 B | `duo-hiphop-b`（Running Man / Cabbage Patch / Roger Rabbit / Kick Ball Change / Happy Feet） | ✅ 5 units |
| 街舞 C | `duo-hiphop-c`（Harlem Shake / Dougie / Floss / Milly Rock，豆包 Seedance 2.0 出） | ✅ 5 units |
| 街舞 D | `duo-hiphop-d`（Robot / Pop / Tutting / Lock，豆包 Seedance 2.0 出） | ✅ 5 units |
| 芭蕾 A | `duo-ballet`（行礼 / port de bras / relevé 转 / arabesque / 高举） | ✅ 5 units |
| 芭蕾 B | `duo-ballet-b`（plié / tendu / jeté / rond de jambe / développé / grand battement） | ✅ 5 units |
| 芭蕾 C | `duo-ballet-c`（Chassé / Glissade / Pas de bourrée / Échappé，豆包 Seedance 2.0 出） | ✅ 5 units |
| 街舞 E | `duo-hiphop-e`（C-Walk / 6-step / Baby Freeze / 起身转身，豆包 Seedance 2.0 Mini 出） | ✅ 5 units |
| 芭蕾 D | `duo-ballet-d`（Pirouette / Chaînés / Piqué arabesque / Grand jeté，豆包 Seedance 2.0 Mini 出） | ✅ 5 units |
| 芭蕾 E | `duo-ballet-e`（Cambré / Penché / Pas de chat / Révérence，豆包 Seedance 2.0 Mini 出） | ✅ 6 units |

## 剩余待做

- 街舞 A–E、芭蕾 A–E **全部 10 段已生成入池**（2026-12-28 完成；hiphop 池 5 片段 / 25 units，ballet 池 5 片段 / 26 units）
- 新舞种（K-pop / 民族舞 / 伦巴）等以后想扩时再做

## 排期建议（按性价比）

1. **街舞 D**（Popping 机械卡点）—— “激情歌”最需要，先做
2. **芭蕾 C**（流动连接 + 小跳）
3. **芭蕾 D**（旋转 + 大跳）
4. 街舞 E（下地/旋转，可选）
5. 芭蕾 E（表演/谢幕，可选）

做完 1–3，街舞池 20 units、芭蕾池 20 units（各 4 个 clip），换歌基本不会重样。