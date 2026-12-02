# bojingkai-homepage

个人主页静态站项目，面向 `bojingkai.com` 部署。

## 文件结构

- `index.html`: 单页内容（简介、动态、研究方向、论文、会议、专利与荣誉、教育经历、联系方式）
- `styles.css`: 设计 token、布局与响应式样式
- `figures.js`: 研究方向旁 4 张小型交互图的绘制代码（原生 JavaScript，无第三方依赖）
- `figure-data.js`、`assets/mo-sbbf-tilt.webp`: 前两张小图用到的实测图像，由 `tools/build_figure_assets.py` 生成，不要手改
- `tools/build_figure_assets.py`: 从 Mo 倾转系列原始帧生成上述素材的脚本
- `assets/fonts/`: 本地托管的 STIX Two Text 与 IBM Plex Sans（拉丁子集可变字体，共约 83 KB），附 OFL 许可证。不再依赖 Google Fonts，中国大陆访问也不会卡住渲染
- 头像：页面用插画头像 `assets/profile-224.webp` / `profile-336.webp`（4:5），`assets/share.jpg` 是同一插画的正方形链接分享预览图。源图是单人正方形插画（1254×1254），头像取 x = 125–1128 的整列高度（4:5），分享图用整张缩到 600×600；源图本身不放进仓库。`profile.jpg` 是以前的照片，页面已不再使用，留着方便换回
- `favicon.svg`、`favicon.ico`、`apple-touch-icon.png`: 站点图标（刃位错符号 ⊥）。换头像或图标后需重新生成对应尺寸

## 关于研究方向旁的小图

第一张是**实测图像**；第二张是在一张实测图像上加的**模拟噪声**；后两张在浏览器中由简单物理模型实时计算、用于说明方法，**不是实验结果**。页面上研究部分开头有说明。小图在屏幕内时会像 GIF 一样慢速来回循环，离开屏幕时停止计算：倾转系列以每秒 3 帧匀速播放，两端各停 1 秒；其余三张周期 10–12 秒。鼠标悬停、触屏拖动或方向键可以接管参数，松开后从当前位置继续循环。研究部分顶部的「Pause the figures」按钮可暂停全部小图；系统开启「减少动态效果」时默认暂停。

为节省流量和电量：每张小图滚动到距屏幕约 600 px 时才初始化（倾转系列图片也在这时才下载）；动画中只有画面真正变化时才重绘，例如倾转图每秒只画 3 次。

| `data-fig` | 内容 | 模型 |
|---|---|---|
| `tilt` | 单晶 Mo 的 SBBF-STEM 倾转系列，−46° 至 +46°，每 2° 一帧 | 实测帧，原样逐帧显示，不插值 |
| `noise` | 同一系列 0° 帧加泊松噪声后 1–64 帧平均 | 泊松计数统计，参照图为实测 0° 帧 |
| `graphene` | 石墨烯位错（5–7 环）的原子与密度场两种描述 | 刃位错弹性位移场 + 简谐键角弛豫；密度为高斯叠加 |
| `tds` | 两类陷阱的模型 TDS 谱随升温速率（2–10 K/min）的变化 | 一级脱附动力学，示意参数 |

研究部分引用的数字（时间分辨率、帧数、筛选结果等）均取自对应论文的已发表摘要；「News」中的月份取自论文的线上发表日期。修改论文信息时，请同步核对这两部分的文字。

## 实测图像的来源与重新生成

前两张小图的图像来自单晶 Mo 的强束明场（SBBF）STEM 倾转系列：Yifang Zhao, Hirotaka Sakai, Hikaru Saito, Satoshi Hata, *High-resolution three-dimensional visualization of dislocations in Mo using weak-beam dark-field electron tomography*, Engineering Sciences Reports, Kyushu University 46(2), 6–10 (2025)。原始帧不在本仓库中。

处理仅用于显示：裁剪到主位错附近、转灰度、逐帧按 0.5–99.5 百分位拉伸对比度、缩小尺寸；没有对齐、去噪或插值。像素标定尚未确定，所以图上不加标尺。±48° 以外弯曲衬度遮住位错，因此只用 −46° 至 +46°。

重新生成：

```bash
python3 -I tools/build_figure_assets.py <Mo 倾转系列文件夹> <帧元数据 .csv>
```

`<Mo 倾转系列文件夹>` 下需有 `BF/raw/1.tif`–`91.tif`；`<帧元数据 .csv>` 每帧一行，至少含 `exported_file`（文件名）和 `nominal_alpha_deg`（标称倾转角）两列。

## 本地预览

直接在浏览器中打开 `index.html` 即可预览，或在本目录运行：

```bash
python3 -m http.server 4173
```

## 部署建议

可直接部署到 Cloudflare Pages、GitHub Pages 或任何静态文件托管服务。部署时需保持目录结构：`index.html`、`styles.css`、`figures.js`、`figure-data.js`、三个图标文件和 `assets/` 放在同一目录下（`tools/` 不需要部署）。

## 邮箱路由

公开联系地址可使用 `tech@bojingkai.com`。如果你希望 `@bojingkai.com` 的任意地址都转发到你的 Gmail，建议使用 Cloudflare Email Routing 的 catch-all 规则。
