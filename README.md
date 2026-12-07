# Raman Spectrum Analyzer · 在线拉曼光谱分析

[在线使用 / Open the analyzer](https://chutianduan.github.io/raman-spectrum-analyzer/)

Analyze Raman spectra in your browser. Import CSV or TXT data, run airPLS baseline correction and Savitzky–Golay smoothing, detect peaks, and calibrate Raman shifts with reference bands.

在浏览器中导入 Raman 光谱、预处理、自动或手动选峰并查询参考归属。页面、计算代码和合成示例位于 [docs](./docs)，可直接部署到 GitHub Pages。导入的光谱在当前浏览器会话中处理。

## 本地预览

在项目根目录运行以下命令，然后打开 [本地工作台](http://127.0.0.1:8000/)。

    python3 -m http.server 8000 --bind 127.0.0.1 --directory docs

## 使用工作台

1. 页面自动分析内置的合成示例。拖放或选择 UTF-8 编码的 CSV、TXT 文件即可换成自己的光谱。
2. 文件包含两列。第一列是 Raman shift（cm⁻¹），第二列是强度（Intensity）。首行可直接写数据，也可使用 `wave`、`intern` 等列名。程序根据首条数据自动识别逗号、制表符或空格，后续数据行使用同一种分隔符。位移可以降序排列，至少需要 3 个不同的位移值。
3. 调整参数后点击「开始分析」。默认执行 airPLS 去基线和 Savitzky–Golay 平滑，SG 窗口为 11 点、阶数为 3。窗口须为奇数且最多为采样点数，支持 3 至 101 点和 0 至 5 阶，阶数须小于窗口。短光谱可减小窗口与阶数，或关闭 SG。预处理会将不等间距数据线性插值到同点数的等距网格。
4. 自动选峰阈值 0.08 表示峰突出度至少达到处理曲线强度范围的 8%。点击「手动标记」可在曲线上添加峰。点击标记或结果表中的峰位可选中后删除。
5. 峰匹配显示 ±8 cm⁻¹ 内可能的振动归属和波数差。优先显示最近参考峰，可展开其他候选并查阅文献。右侧参考库支持按名称或波数查找。
6. 左侧「文献说明」在新标签页打开，按来源列出参考库里的全部峰位、归属和文献链接。

例如，下面的 CSV 可用于检查导入。可关闭 SG 后对这条短光谱运行分析。

    wave,intern
    1001,0.15
    1002,0.81
    1003,0.26

## 波数校正

1. 在图上手动标记或在结果表选中实测峰，再点击「波数校正」。可以从已标记峰中选择，也可直接填写原始实测波数。
2. 填写同一个峰的已知参考波数，或从参考峰库选择，然后点击「添加校正点」。一个校正点修正整体偏移，两个点确定线性关系，三个或更多点用线性最小二乘拟合。使用多个点时，尽量覆盖要校正的波数范围。
3. 确认校正后峰位和残差，再点击「应用校正」。图表和峰匹配会使用校正后的波数，结果表同时显示实测值。点击「恢复原始波数」可撤销校正。成功导入新光谱会开始新的校正会话。

参考库包含生物样品、聚苯乙烯、单晶硅、方解石和碳材料的常见峰。校正时请按样品或参考材料的已知归属配对。[生物样品](https://journals.asm.org/doi/10.1128/aem.01673-23)、[聚苯乙烯](https://www.cencenelec.eu/media/CEN-CENELEC/CWAs/RI/2024/cwa18133-1.pdf#page=24)、[单晶硅](https://doi.org/10.1002/jrs.6003)、[方解石](https://doi.org/10.1002/jrs.70126)、[石墨类碳材料](https://doi.org/10.1103/PhysRevLett.97.187401)

以「化学样品」搜索可查看常用试剂、聚乙烯和 PET。也可输入「乙腈」「DMSO」或「PET」查找单一样品。试剂峰位选自 Flanagan 与 Glavin 的原文表 2–3，聚合物峰位来自 Shiwani 等对聚合物颗粒的实测分析。[试剂实测峰表](https://www.nature.com/articles/s41597-025-04848-6.pdf#page=4)、[试剂数据许可 CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)、[聚合物测量论文](https://pubs.acs.org/doi/10.1021/acsomega.5c04522)

## 发布到 GitHub Pages

1. 将项目文件上传至目标 GitHub 仓库的 `main` 分支，保留 `docs/` 目录结构及 `docs/.nojekyll`。
2. 在仓库中打开 **Settings → Pages**。将 **Source** 设为 **Deploy from a branch**，选择 **main** 和 **/docs** 后保存。
3. 部署通过后，在 **Settings → Pages** 点击 **Visit site**。普通项目站点的网址格式为 `https://<账号名>.github.io/<仓库名>/`。

免费 GitHub 账号可从公开仓库发布 Pages。[GitHub Pages 官方部署说明](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## 在线使用统计

访客和使用者按浏览器的本地记录去重估算。分析次数统计每次成功处理的导入光谱。在线站点通过 Abacus 汇总计数，计数请求使用固定的站点和计数项标识。计数器闲置六个月可能过期。[Abacus 计数服务文档](https://v2.jasoncameron.dev/abacus/)

## 验证

在项目根目录运行 `npm test` 可验证文件解析、airPLS 和 SG 预处理、峰突出度、文献匹配及波数校正。网站可以直接用静态 HTTP 服务运行，测试使用 Node.js 内置运行器。

- [Zhang 等，airPLS](https://pubs.rsc.org/en/content/articlehtml/2010/an/b922045c)
- [Savitzky 与 Golay，局部最小二乘平滑](https://pubs.acs.org/doi/full/10.1021/ac60214a047)
