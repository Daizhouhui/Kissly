# 词典数据来源与许可证说明

本模块随包携带一份**精选小规模**英汉词典子集，文件位于 `data/core-entries.ts`，
由生成脚本从下列开源数据集裁剪、清洗而成，不手工维护。

## 本地词条：ECDICT（MIT License）

- 仓库：https://github.com/skywind3000/ECDICT
- 许可证：MIT License，Copyright (c) 2025 Linwei
- 裁剪范围：牛津核心词（oxford=1）+ 高星级 Collins / 考试标签高频词，共 1200 条；
  已剔除 `[计]`/`[医]`/`[法]` 等领域方括号噪声并截断过长释义。

ECDICT 的英文释义部分派生自 Princeton WordNet 3.1，按 WordNet License 提供
（允许为任何目的使用、复制、修改与再分发，无需版税）：
https://wordnet.princeton.edu/wordnet/license/

## 在线补全：免费词典 API（不随包携带数据）

- 接口：`https://api.dictionaryapi.dev/api/v2/entries/en/{word}`
- 开源项目：https://github.com/meetDeveloper/freeDictionaryAPI
- 数据来源：WordNet / Wiktionary；发音音频来自 Wikimedia Commons（CC BY-SA）。
- 该接口为免费公开服务，不携带密钥；请求失败、超时或离线时优雅降级到本地词条，
  不阻塞查词主流程。

## 再分发合规说明

- ECDICT MIT 许可证允许本项目（GPL-3.0）随包再分发，保留版权与许可声明即可。
- WordNet 许可证对使用目的、版税无限制。
- 在线音频仅以 URL 形式在运行时按需拉取，不复制音频二进制进安装包。
