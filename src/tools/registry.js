// Lightweight tool metadata registry. Tool implementations are loaded on demand.

import { searchPinyin } from './search-index.js'

export const categories = [
  { id: 'all', name: '全部', description: '按任务查找工具' },
  { id: 'encoding', name: '编码/解码', description: '文本、字节与令牌' },
  { id: 'crypto', name: '哈希/加密', description: '摘要、签名与加密' },
  { id: 'text', name: '文本工具', description: '清理、比较与批处理' },
  { id: 'generator', name: '生成器', description: '随机值与视觉素材' },
  { id: 'converter', name: '转换器', description: '数据格式与单位' },
  { id: 'formatter', name: '格式化', description: '让代码更易读' },
  { id: 'devtool', name: '开发者', description: '规范、参考与校验' },
  { id: 'image', name: '图片工具', description: '压缩、编码与 SVG' },
  { id: 'media', name: '音视频', description: '本地播放与格式识别' },
  { id: 'network', name: '网络工具', description: 'URL、请求与网段' },
  { id: 'math', name: '数学计算', description: '表达式与高精度数字' },
  { id: 'ai', name: 'AI 工具', description: '分词、提示词与向量' },
]

export const tools = [
  { id: "base64", name: "Base64 编解码", description: "Base64 编码与解码，支持 UTF-8 中文", category: "encoding", icon: "base64", load: () => import("./encoding/base64.js") },
  { id: "url-encode", name: "URL 编解码", description: "URL 编码与解码，支持组件编码和完整URL编码", category: "encoding", icon: "url-encode", load: () => import("./encoding/url-encode.js") },
  { id: "html-entity", name: "HTML 实体编解码", description: "HTML 实体转义与反转义", category: "encoding", icon: "html-entity", load: () => import("./encoding/html-entity.js") },
  { id: "unicode", name: "Unicode 编解码", description: "文本与 Unicode 编码互相转换", category: "encoding", icon: "unicode", load: () => import("./encoding/unicode.js") },
  { id: "hex", name: "Hex 编解码", description: "文本与十六进制编码互相转换，支持数字进制转换", category: "encoding", icon: "hex", load: () => import("./encoding/hex.js") },
  { id: "jwt", name: "JWT 解析", description: "解析 JWT Token，显示 Header、Payload 和 Signature", category: "encoding", icon: "jwt", load: () => import("./encoding/jwt-decode.js") },
  { id: "base58", name: "Base58 编解码", description: "使用 Bitcoin 字母表进行 Base58 编码与解码", category: "encoding", icon: "base32", load: () => import("./encoding/base58.js") },
  { id: "base32", name: "Base32 编解码", description: "Base32 编码与解码（RFC 4648 字母表: A-Z2-7）", category: "encoding", icon: "base32", load: () => import("./encoding/base32.js") },
  { id: "punycode", name: "Punycode 编解码", description: "Punycode 编解码，用于国际化域名(IDN)转换", category: "encoding", icon: "punycode", load: () => import("./encoding/punycode.js") },
  { id: "data-url", name: "Data URL 生成", description: "将本地文件转换为 Data URL（图片请用图片转 Base64）", category: "encoding", icon: "img-to-base64", keywords: ["data uri", "文件编码", "base64文件"], load: () => import("./encoding/data-url.js") },
  { id: "morse-code", name: "摩尔斯电码", description: "文本与摩尔斯电码互转，支持音频播放与自定义分隔符", category: "encoding", icon: "unicode", keywords: ["morse","摩尔斯","电报","电码","摩斯","sos","音频","cw"], load: () => import("./encoding/morse-code.js") },
  { id: "md5", name: "MD5 哈希", description: "计算文本的 MD5 哈希值", category: "crypto", icon: "md5", load: () => import("./crypto/md5.js") },
  { id: "sha", name: "SHA 哈希", description: "计算 SHA-1/SHA-256/SHA-512 哈希值", category: "crypto", icon: "sha", load: () => import("./crypto/sha.js") },
  { id: "aes", name: "AES 加解密", description: "AES 对称加解密（口令加密请用文本加密）", category: "crypto", icon: "aes", load: () => import("./crypto/aes.js") },
  { id: "des", name: "DES 加解密", description: "DES/3DES 对称加密和解密", category: "crypto", icon: "des", load: () => import("./crypto/des.js") },
  { id: "file-hash", name: "文件哈希计算", description: "在本地计算文件的 SHA-1、SHA-256 或 SHA-512 摘要", category: "crypto", icon: "sha", load: () => import("./crypto/file-hash.js") },
  { id: "hmac", name: "HMAC 生成", description: "生成 HMAC 签名", category: "crypto", icon: "hmac", load: () => import("./crypto/hmac.js") },
  { id: "totp", name: "2FA 验证码", description: "输入 Base32 密钥，在浏览器本地生成 TOTP 动态验证码", category: "crypto", icon: "hmac", keywords: ["2fa","totp","otp","authenticator","动态口令"], load: () => import("./crypto/totp.js") },
  { id: "crc-calculator", name: "CRC 校验和", description: "计算 CRC-16、CRC-32、CRC-32C 与 Adler-32 校验和，支持文本与十六进制输入", category: "crypto", icon: "crc", keywords: ["crc32","crc16","adler","校验和","checksum","modbus"], load: () => import("./crypto/crc-calculator.js") },
  { id: "jwt-sign", name: "JWT 签发与验签", description: "使用 HS256/HS384/HS512 或 RS256/ES256 签发并校验 JWT 令牌", category: "crypto", icon: "jwt", keywords: ["jwt","jws","sign","签发","验签","token","jose","签名","hs256","rs256","es256","令牌"], load: () => import("./crypto/jwt-sign.js") },
  { id: "key-pair-generator", name: "密钥对生成", description: "生成 RSA、ECDSA 与 Ed25519 密钥对，导出 PEM 与 JWK", category: "crypto", icon: "password", keywords: ["rsa","ecdsa","ed25519","pem","jwk","密钥","keypair","openssl"], load: () => import("./crypto/key-pair-generator.js") },
  { id: "bcrypt", name: "bcrypt 哈希", description: "生成与校验 bcrypt 密码哈希，可调节计算成本", category: "crypto", icon: "hmac", keywords: ["bcrypt","密码哈希","password hash","cost","salt","哈希","hash","密码"], load: () => import("./crypto/bcrypt.js") },
  { id: "password-strength", name: "密码强度分析", description: "评估密码强度：字符集、熵值、常见模式与预估破解时间", category: "crypto", icon: "password", keywords: ["密码强度","熵","entropy","破解时间","zxcvbn","password","弱密码"], load: () => import("./crypto/password-strength.js") },
  { id: "classic-cipher", name: "经典密码", description: "ROT13、凯撒、维吉尼亚与 Atbash 古典密码加密解密", category: "crypto", icon: "escape", keywords: ["凯撒","caesar","rot13","维吉尼亚","vigenere","atbash","古典密码"], load: () => import("./crypto/classic-cipher.js") },
  { id: "bip39", name: "BIP39 助记词", description: "生成与校验 BIP39 助记词，并推导种子", category: "crypto", icon: "random", keywords: ["bip39","助记词","mnemonic","钱包","种子","seed","pbkdf2"], load: () => import("./crypto/bip39.js") },
  { id: "char-count", name: "字符统计", description: "统计文本的字符数、行数、字节数等", category: "text", icon: "char-count", load: () => import("./text/char-count.js") },
  { id: "text-diff", name: "文本对比", description: "对比两段文本的差异", category: "text", icon: "text-diff", load: () => import("./text/text-diff.js") },
  { id: "case-convert", name: "大小写转换", description: "文本大小写和全角半角转换", category: "text", icon: "case-convert", load: () => import("./text/case-convert.js") },
  { id: "text-dedup", name: "文本去重", description: "去除重复的行", category: "text", icon: "text-dedup", load: () => import("./text/text-dedup.js") },
  { id: "text-sort", name: "文本排序", description: "对文本行进行排序", category: "text", icon: "text-sort", load: () => import("./text/text-sort.js") },
  { id: "regex", name: "正则表达式测试", description: "正则表达式在线匹配测试（语法可视化请用正则可视化）", category: "text", icon: "regex", load: () => import("./text/regex-test.js") },
  { id: "text-replace", name: "文本替换", description: "批量查找和替换文本", category: "text", icon: "text-replace", load: () => import("./text/text-replace.js") },
  { id: "escape", name: "转义工具", description: "JSON/JS/HTML 特殊字符转义", category: "text", icon: "escape", load: () => import("./text/escape.js") },
  { id: "markdown", name: "Markdown 预览", description: "实时预览 Markdown（需要 HTML 代码请用 Markdown 转 HTML）", category: "text", icon: "html", load: () => import("./text/markdown.js") },
  { id: "set-operations", name: "文本集合运算", description: "计算两组文本行的交集、并集、差集和对称差集", category: "text", icon: "text-diff", load: () => import("./text/set-operations.js") },
  { id: "text-encrypt", name: "文本加密", description: "使用口令加解密文本（需要指定密钥/IV 请用 AES 加解密）", category: "text", icon: "aes", load: () => import("./text/text-encrypt.js") },
  { id: "slugify", name: "Slug 生成器", description: "将标题或文本转换为 URL 友好的 slug", category: "text", icon: "url-encode", keywords: ["slug", "url路径", "permalink"], load: () => import("./text/slugify.js") },
  { id: "line-endings", name: "换行符转换", description: "在 LF、CRLF 和 CR 换行格式之间转换文本", category: "text", icon: "text-sort", keywords: ["换行", "crlf", "lf", "eol"], load: () => import("./text/line-endings.js") },
  { id: "text-wrap", name: "文本自动换行", description: "按指定列宽自动换行并保留段落结构", category: "text", icon: "lorem", keywords: ["wrap", "列宽", "折行"], load: () => import("./text/text-wrap.js") },
  { id: "markdown-table", name: "Markdown 表格生成", description: "将 CSV、TSV 或竖线分隔数据转换为 Markdown 表格", category: "text", icon: "table", keywords: ["table", "表格", "csv to markdown"], load: () => import("./text/markdown-table.js") },
  { id: "word-frequency", name: "词频统计", description: "统计文本中词语出现次数、占比并排序", category: "text", icon: "char-count", keywords: ["词频","word count","frequency","分词","热词","统计","word frequency","bigram"], load: () => import("./text/word-frequency.js") },
  { id: "text-extract", name: "文本提取器", description: "从文本中批量提取邮箱、URL、IP、手机号与话题标签", category: "text", icon: "extract", keywords: ["提取","extract","邮箱","url","手机号","正则提取","ip","正则"], load: () => import("./text/text-extract.js") },
  { id: "hidden-chars", name: "隐藏字符检测", description: "检测并清除零宽字符、BOM、控制符与易混淆字符", category: "text", icon: "eye", keywords: ["零宽字符","隐藏字符","bom","不可见字符","同形字","清洗","zero width","零宽","homoglyph"], load: () => import("./text/hidden-chars.js") },
  { id: "text-mask", name: "文本脱敏", description: "对邮箱、手机号、身份证、银行卡与密钥进行掩码脱敏", category: "text", icon: "mask", keywords: ["脱敏","掩码","mask","打码","隐私","敏感信息","手机号","身份证"], load: () => import("./text/text-mask.js") },
  { id: "list-tools", name: "列表工具", description: "对文本行进行反转、打乱、分组、轮转、编号与包装", category: "text", icon: "text-sort", keywords: ["列表","行处理","反转","打乱","分组","编号","行操作","shuffle","rotate"], load: () => import("./text/list-tools.js") },
  { id: "uuid", name: "UUID 生成", description: "批量生成 UUID v4 随机标识符（v1/v3/v5 请用 UUID 生成与解析）", category: "generator", icon: "uuid", load: () => import("./generator/uuid.js") },
  { id: "password", name: "随机密码生成", description: "生成安全的随机密码", category: "generator", icon: "password", load: () => import("./generator/password.js") },
  { id: "random", name: "随机数生成", description: "生成随机数和随机字符串", category: "generator", icon: "random", load: () => import("./generator/random.js") },
  { id: "lorem", name: "Lorem ipsum 生成", description: "生成 Lorem ipsum 占位文本", category: "generator", icon: "lorem", load: () => import("./generator/lorem.js") },
  { id: "qrcode", name: "二维码生成", description: "将文本或链接生成二维码", category: "generator", icon: "qrcode", load: () => import("./generator/qrcode.js") },
  { id: "placeholder-img", name: "占位图生成", description: "生成自定义尺寸、颜色和文字的占位图片", category: "generator", icon: "img-to-base64", load: () => import("./generator/placeholder-img.js") },
  { id: "gradient-gen", name: "CSS 渐变生成器", description: "生成线性渐变和径向渐变的 CSS 代码", category: "generator", icon: "color", load: () => import("./generator/gradient-gen.js") },
  { id: "shadow-gen", name: "CSS 阴影生成器", description: "可视化调整并生成 box-shadow CSS 代码", category: "generator", icon: "css", load: () => import("./generator/shadow-gen.js") },
  { id: "palette-gen", name: "调色板生成", description: "基于色彩理论生成互补色、三色组、类似色等配色方案", category: "generator", icon: "color", load: () => import("./generator/palette-gen.js") },
  { id: "ulid", name: "ULID 生成", description: "生成按时间排序、适合分布式系统的 ULID 标识符", category: "generator", icon: "uuid", keywords: ["sortable id", "分布式 id"], load: () => import("./generator/ulid.js") },
  { id: "uuid-converter", name: "UUID 生成与解析", description: "生成与解析 UUID v1/v3/v4/v5，显示版本、变体与内嵌时间戳", category: "generator", icon: "uuid", keywords: ["uuid","guid","v4","v5","v1","唯一标识"], load: () => import("./generator/uuid-converter.js") },
  { id: "barcode", name: "条形码生成", description: "生成 Code128、EAN-13、UPC-A 与 Code39 条形码，可下载 PNG 或 SVG", category: "generator", icon: "barcode", keywords: ["barcode","条形码","code128","ean13","upc","code39","upca"], load: () => import("./generator/barcode.js") },
  { id: "wifi-qr", name: "WiFi 二维码", description: "生成包含 SSID 与密码的 WiFi 二维码，扫码即可连接", category: "generator", icon: "wifi", keywords: ["wifi","二维码","ssid","无线网络","扫码连接","qrcode"], load: () => import("./generator/wifi-qr.js") },
  { id: "timestamp", name: "时间戳转换", description: "Unix 时间戳与日期时间相互转换", category: "converter", icon: "timestamp", load: () => import("./converter/timestamp.js") },
  { id: "radix", name: "进制转换", description: "2/8/10/16 进制数相互转换", category: "converter", icon: "radix", load: () => import("./converter/radix.js") },
  { id: "color", name: "颜色转换", description: "HEX/RGB/HSL 颜色格式相互转换", category: "converter", icon: "color", load: () => import("./converter/color.js") },
  { id: "unit", name: "单位转换", description: "长度、重量、温度等单位转换", category: "converter", icon: "unit", load: () => import("./converter/unit.js") },
  { id: "json-yaml", name: "JSON ↔ YAML 转换", description: "JSON 和 YAML 格式相互转换", category: "converter", icon: "json-yaml", load: () => import("./converter/json-yaml.js") },
  { id: "codex-credential-converter", name: "CPA ↔ Sub2API 凭证转换", description: "CPA ↔ Sub2API，二者均可导出 auth.json", category: "converter", icon: "json-yaml", keywords: ["cpa", "cliproxyapi", "sub2api", "auth.json", "codex", "oauth"], load: () => import("./converter/codex-credential-converter.js") },
  { id: "toml-json", name: "TOML ↔ JSON 转换", description: "在 TOML 配置与 JSON 对象之间双向转换，支持表和数组表", category: "converter", icon: "toml", keywords: ["toml", "toml parser", "配置转换"], load: () => import("./converter/toml-json.js") },
  { id: "json-xml", name: "JSON ↔ XML 转换", description: "JSON 和 XML 格式相互转换", category: "converter", icon: "json-xml", load: () => import("./converter/json-xml.js") },
  { id: "json-csv", name: "JSON 转 CSV", description: "将 JSON 数组转换为 CSV 格式，支持嵌套对象", category: "converter", icon: "table", load: () => import("./converter/json-csv.js") },
  { id: "csv-json", name: "CSV 转 JSON", description: "将 CSV 格式转换为 JSON 数组，支持自动检测分隔符", category: "converter", icon: "table", load: () => import("./converter/csv-json.js") },
  { id: "json-path", name: "JSONPath 查询", description: "使用 JSONPath 表达式查询 JSON 数据，支持点击 JSON 树节点获取路径", category: "converter", icon: "search", load: () => import("./converter/json-path.js") },
  { id: "md-to-html", name: "Markdown 转 HTML", description: "将 Markdown 转换为 HTML 代码（实时预览请用 Markdown 预览）", category: "converter", icon: "markdown", load: () => import("./converter/md-to-html.js") },
  { id: "html-to-jsx", name: "HTML 转 JSX", description: "将 HTML 代码转换为 React JSX 语法", category: "converter", icon: "html", load: () => import("./converter/html-to-jsx.js") },
  { id: "css-to-js", name: "CSS 转 JS 对象", description: "将 CSS 样式转换为 JavaScript 对象、CSS Modules 或 styled-components", category: "converter", icon: "css", load: () => import("./converter/css-to-js.js") },
  { id: "json-diff", name: "JSON 对比", description: "对比两个 JSON 对象的差异，显示新增、删除和修改的内容", category: "converter", icon: "json-yaml", load: () => import("./converter/json-diff.js") },
  { id: "timezone", name: "时区转换", description: "在不同时区之间转换时间", category: "converter", icon: "timestamp", load: () => import("./converter/timezone.js") },
  { id: "date-calc", name: "日期计算器", description: "计算日期差和日期加减", category: "converter", icon: "timestamp", load: () => import("./converter/date-calc.js") },
  { id: "json-typescript", name: "JSON 转 TypeScript", description: "根据 JSON 自动生成 TypeScript interface 或 type", category: "converter", icon: "json", load: () => import("./converter/json-typescript.js") },
  { id: "amount-cn", name: "中文大写金额", description: "将数字金额转换为中文大写", category: "converter", icon: "radix", load: () => import("./converter/amount-cn.js") },
  { id: "regex-visual", name: "正则表达式可视化", description: "测试并逐步解释正则表达式（纯匹配测试请用正则表达式测试）", category: "converter", icon: "regex", load: () => import("./converter/regex-visual.js") },
  { id: "html-to-markdown", name: "HTML 转 Markdown", description: "将 HTML 转换为 Markdown，支持标题、列表、链接、表格与代码块", category: "converter", icon: "markdown", keywords: ["html2md","markdown","转换","文档","html","富文本"], load: () => import("./converter/html-to-markdown.js") },
  { id: "markdown-toc", name: "Markdown 目录生成", description: "为 Markdown 文档生成带锚点的可跳转目录", category: "converter", icon: "text-sort", keywords: ["toc","目录","锚点","outline","markdown"], load: () => import("./converter/markdown-toc.js") },
  { id: "csv-toolbox", name: "CSV 工具箱", description: "CSV 转置、分隔符转换、列的增删与交换", category: "converter", icon: "table", keywords: ["csv","tsv","转置","transpose","分隔符","列操作"], load: () => import("./converter/csv-toolbox.js") },
  { id: "json-to-code", name: "JSON 转代码", description: "将 JSON 转换为 Go、Python、Java、C#、PHP 或 Rust 结构体代码", category: "converter", icon: "json", keywords: ["struct","pojo","dataclass","record","代码生成","go","rust","json"], load: () => import("./converter/json-to-code.js") },
  { id: "json-flatten", name: "JSON 扁平化", description: "在嵌套 JSON 与点号路径的扁平结构之间双向转换", category: "converter", icon: "json", keywords: ["flatten","unflatten","扁平化","路径","dot notation","展开"], load: () => import("./converter/json-flatten.js") },
  { id: "json-sort", name: "JSON 键排序", description: "递归排序 JSON 对象键名，可选保留数组顺序", category: "converter", icon: "json", keywords: ["sort","排序","键排序","key order","规范化","diff"], load: () => import("./converter/json-sort.js") },
  { id: "objectid", name: "MongoDB ObjectId", description: "在时间戳与 ObjectId 之间互转并解析其结构", category: "converter", icon: "uuid", keywords: ["mongodb","objectid","bson","_id","时间戳","随机数"], load: () => import("./converter/objectid.js") },
  { id: "number-to-words", name: "数字转英文", description: "将数字转换为英文单词、序数词与货币读法", category: "converter", icon: "radix", keywords: ["number","words","英文","序数词","spell","货币读法","中文读法"], load: () => import("./converter/number-to-words.js") },
  { id: "lunar-calendar", name: "农历 ↔ 公历", description: "公历与农历互转，显示天干地支、生肖、节气与星期", category: "converter", icon: "calendar", keywords: ["农历","公历","阴历","阳历","节气","干支","生肖","lunar"], load: () => import("./converter/lunar-calendar.js") },
  { id: "ieee754", name: "IEEE 754 浮点数", description: "在十进制浮点数与 IEEE 754 二进制、十六进制表示之间转换", category: "converter", icon: "binary", keywords: ["ieee754","浮点数","float","二进制","阶码","尾数","精度","float32","float64","单精度","双精度","denormal"], load: () => import("./converter/ieee754.js") },
  { id: "json-lines", name: "JSONL ↔ JSON 转换", description: "在 JSON Lines 与 JSON 数组之间双向转换和校验", category: "converter", icon: "json", keywords: ["jsonl", "ndjson", "newline json"], load: () => import("./converter/json-lines.js") },
  { id: "json-pointer", name: "JSON Pointer 查询", description: "使用 RFC 6901 JSON Pointer 精确读取 JSON 节点", category: "converter", icon: "json-path", keywords: ["rfc6901", "json path", "节点路径"], load: () => import("./converter/json-pointer.js") },
  { id: "json-patch", name: "JSON Patch 生成", description: "对比两组 JSON，生成符合 RFC 6902 的 add、remove 和 replace 操作", category: "converter", icon: "json", keywords: ["rfc6902", "json patch", "json diff", "接口变更"], load: () => import("./converter/json-patch.js") },
  { id: "duration-converter", name: "时间长度转换", description: "批量换算毫秒、秒、分钟、小时、天和周", category: "converter", icon: "timestamp", keywords: ["duration", "milliseconds", "ms"], load: () => import("./converter/duration-converter.js") },
  { id: "number-format", name: "数字格式化", description: "按地区格式化数字、货币和百分比", category: "converter", icon: "radix", keywords: ["number format", "currency", "locale"], load: () => import("./converter/number-format.js") },
  { id: "json", name: "JSON 格式化", description: "JSON 美化、压缩和校验", category: "formatter", icon: "json", load: () => import("./formatter/json.js") },
  { id: "css", name: "CSS 格式化", description: "CSS 代码美化和压缩", category: "formatter", icon: "css", load: () => import("./formatter/css.js") },
  { id: "html", name: "HTML 格式化", description: "HTML 代码美化和压缩", category: "formatter", icon: "html", load: () => import("./formatter/html.js") },
  { id: "sql", name: "SQL 格式化", description: "SQL 语句美化", category: "formatter", icon: "sql", load: () => import("./formatter/sql.js") },
  { id: "xml", name: "XML 格式化", description: "XML 代码美化和压缩", category: "formatter", icon: "xml", load: () => import("./formatter/xml.js") },
  { id: "cron", name: "Cron 表达式解析", description: "解析 Cron 表达式并预测下次执行时间（可视化构建请用 Cron 构建器）", category: "devtool", icon: "timestamp", load: () => import("./devtool/cron.js") },
  { id: "http-status", name: "HTTP 状态码查询", description: "查看所有 HTTP 状态码的含义和分类", category: "devtool", icon: "globe", load: () => import("./devtool/http-status.js") },
  { id: "user-agent", name: "User-Agent 解析", description: "解析 User-Agent 字符串，显示浏览器、操作系统和设备信息", category: "devtool", icon: "unicode", load: () => import("./devtool/user-agent.js") },
  { id: "regex-ref", name: "正则表达式速查表", description: "正则表达式语法参考，按分类查看常用模式、描述和示例", category: "devtool", icon: "regex", load: () => import("./devtool/regex-ref.js") },
  { id: "css-unit", name: "CSS 单位转换", description: "在 px、em、rem、vh、vw、%、cm、in、pt 等 CSS 单位之间互相转换", category: "devtool", icon: "unit", load: () => import("./devtool/css-unit.js") },
  { id: "json-schema", name: "JSON Schema 生成", description: "根据 JSON 数据自动推断并生成 JSON Schema (draft-07)", category: "devtool", icon: "schema", load: () => import("./devtool/json-schema.js") },
  { id: "mock-data", name: "Mock 数据生成", description: "生成各类模拟数据：姓名、手机号、邮箱、身份证号、地址等", category: "devtool", icon: "random", load: () => import("./devtool/mock-data.js") },
  { id: "git-ref", name: "Git 命令速查", description: "常用 Git 命令参考，按分类查找并快速复制命令", category: "devtool", icon: "git", load: () => import("./devtool/git-ref.js") },
  { id: "linux-ref", name: "Linux 命令速查", description: "常用 Linux 命令参考，按分类查找并快速复制命令", category: "devtool", icon: "terminal", load: () => import("./devtool/linux-ref.js") },
  { id: "id-card", name: "身份证号校验", description: "校验18位身份证号码，提取省份、生日、性别等信息", category: "devtool", icon: "id-card", load: () => import("./devtool/id-card.js") },
  { id: "bank-card", name: "银行卡号校验", description: "使用 Luhn 算法校验银行卡号，识别发卡银行和卡类型", category: "devtool", icon: "id-card", load: () => import("./devtool/bank-card.js") },
  { id: "credit-code", name: "统一社会信用代码校验", description: "校验18位统一社会信用代码，解析登记管理机关和机构类型", category: "devtool", icon: "id-card", load: () => import("./devtool/credit-code.js") },
  { id: "chmod-calculator", name: "chmod 权限计算器", description: "可视化计算 Linux 文件权限和 chmod 命令", category: "devtool", icon: "terminal", load: () => import("./devtool/chmod-calculator.js") },
  { id: "sql-in", name: "SQL IN 参数生成", description: "将多行数据转换为 SQL IN 或 NOT IN 条件", category: "devtool", icon: "table", load: () => import("./devtool/sql-in.js") },
  { id: "format-check", name: "格式校验工具", description: "校验手机号、邮箱、身份证、URL、IP地址、MAC地址、日期等格式", category: "devtool", icon: "regex", load: () => import("./devtool/format-check.js") },
  { id: "color-contrast", name: "WCAG 颜色对比度", description: "计算前景色与背景色对比度，检查 WCAG AA/AAA 标准", category: "devtool", icon: "color", keywords: ["wcag", "contrast", "无障碍", "a11y"], load: () => import("./devtool/color-contrast.js") },
  { id: "semver", name: "SemVer 版本比较", description: "校验、比较和升级语义化版本号", category: "devtool", icon: "tag", keywords: ["semantic version", "版本号", "npm"], load: () => import("./devtool/semver.js") },
  { id: "mime-types", name: "MIME 类型查询", description: "按文件扩展名快速查找常用 MIME Content-Type", category: "devtool", icon: "file", keywords: ["content type", "扩展名", "http header"], load: () => import("./devtool/mime-types.js") },
  { id: "env-json", name: ".env ↔ JSON", description: "在 dotenv 文件与 JSON 对象之间双向转换", category: "devtool", icon: "config", keywords: ["dotenv","env","环境变量","配置文件"], load: () => import("./devtool/env-json.js") },
  { id: "properties-json", name: ".properties ↔ JSON", description: "Java properties 文件与 JSON 双向转换，支持转义与 Unicode", category: "devtool", icon: "config", keywords: ["properties","java","配置","unicode 转义"], load: () => import("./devtool/properties-json.js") },
  { id: "db-connection-string", name: "数据库连接串", description: "构建与解析 MySQL、PostgreSQL、MongoDB 与 Redis 连接字符串", category: "devtool", icon: "sql", keywords: ["connection string","dsn","mysql","postgres","mongodb","redis","uri"], load: () => import("./devtool/db-connection-string.js") },
  { id: "htpasswd-generator", name: "htpasswd 生成器", description: "生成 Apache htpasswd / HTTP Basic Auth 凭据，支持 bcrypt、SHA1、MD5 与明文格式", category: "devtool", icon: "jwt", keywords: ["htpasswd","basic auth","nginx","apache","apr1","bcrypt","sha1"], load: () => import("./devtool/htpasswd-generator.js") },
  { id: "iban-validator", name: "IBAN 校验", description: "校验国际银行账号（IBAN）并解析国家、校验位与账号结构", category: "devtool", icon: "bank", keywords: ["iban","银行账号","mod97","swift","国际汇款","iso13616","校验"], load: () => import("./devtool/iban-validator.js") },
  { id: "docker-compose-converter", name: "Docker Run ↔ Compose", description: "在 docker run 命令与 docker-compose.yml 之间双向转换", category: "devtool", icon: "wrench", keywords: ["docker","compose","docker run","容器","yaml","docker-compose.yml"], load: () => import("./devtool/docker-compose-converter.js") },
  { id: "gitignore-generator", name: ".gitignore 生成器", description: "按语言、框架、编辑器与操作系统勾选生成 .gitignore 文件", category: "devtool", icon: "text-sort", keywords: ["gitignore","git","忽略文件","模板","ignore","版本控制"], load: () => import("./devtool/gitignore-generator.js") },
  { id: "cron-builder", name: "Cron 表达式构建器", description: "可视化构建 cron 表达式（解析现有表达式请用 Cron 表达式解析）", category: "devtool", icon: "cron", keywords: ["cron","定时任务","crontab","调度","表达式"], load: () => import("./devtool/cron-builder.js") },
  { id: "csp-generator", name: "CSP 生成器", description: "勾选指令生成 Content-Security-Policy 响应头", category: "devtool", icon: "shield-link", keywords: ["csp","content security policy","安全响应头","xss","content-security-policy"], load: () => import("./devtool/csp-generator.js") },
  { id: "xpath-tester", name: "XPath 测试器", description: "在 HTML 或 XML 上实时测试 XPath 表达式并高亮匹配结果", category: "devtool", icon: "json-path", keywords: ["xpath","xml","html","选择器","解析","爬虫"], load: () => import("./devtool/xpath-tester.js") },
  { id: "image-compress", name: "图片压缩与格式转换", description: "在本地压缩图片、调整尺寸并转换为 JPEG、PNG 或 WebP", category: "image", icon: "base64", load: () => import("./image/image-compress.js") },
  { id: "img-to-base64", name: "图片转 Base64", description: "将图片转换为 Base64 字符串（任意文件请用 Data URL 生成）", category: "image", icon: "base64", load: () => import("./image/img-to-base64.js") },
  { id: "svg-compress", name: "SVG 压缩", description: "压缩 SVG 代码，移除冗余内容", category: "image", icon: "html", load: () => import("./image/svg-compress.js") },
  { id: "favicon-generator", name: "Favicon 生成", description: "将图片转换为多尺寸 favicon PNG 与 ICO，并生成引用代码", category: "image", icon: "favicon", keywords: ["favicon","ico","图标","网站图标","manifest","site.webmanifest","apple-touch-icon"], load: () => import("./image/favicon-generator.js") },
  { id: "exif", name: "图片 EXIF", description: "查看图片的拍摄参数与 GPS 信息，并可一键清除元数据", category: "image", icon: "camera", keywords: ["exif","元数据","metadata","gps","隐私","清除元数据","拍摄参数"], load: () => import("./image/exif.js") },
  { id: "ip-info", name: "IP 地址信息", description: "查询本机 IP 或指定 IP 地址的地理位置和网络信息", category: "network", icon: "unicode", load: () => import("./network/ip-info.js") },
  { id: "port-check", name: "端口说明查询", description: "查询常见网络端口号对应的服务和说明", category: "network", icon: "plug", load: () => import("./network/port-check.js") },
  { id: "url-parser", name: "URL 解析器", description: "解析 URL 的各个组成部分", category: "network", icon: "url-encode", load: () => import("./network/url-parser.js") },
  { id: "header-parse", name: "HTTP Headers 解析", description: "解析原始 HTTP 请求/响应头", category: "network", icon: "headers", load: () => import("./network/header-parse.js") },
  { id: "cidr-calculator", name: "IPv4/CIDR 计算器", description: "计算 IPv4 网段、子网掩码、广播地址和可用地址范围", category: "network", icon: "unicode", load: () => import("./network/cidr-calculator.js") },
  { id: "ipv6-calculator", name: "IPv6 地址解析", description: "解析 IPv6 地址并生成压缩、展开格式，支持 IPv4 尾段和 CIDR 前缀", category: "network", icon: "unicode", keywords: ["IPv6", "IP v6", "地址压缩", "地址展开"], load: () => import("./network/ipv6-calculator.js") },
  { id: "curl-generator", name: "CURL 命令生成器", description: "根据请求方法、Headers 和 Body 生成 CURL 命令", category: "network", icon: "url-encode", load: () => import("./network/curl-generator.js") },
  { id: "url-params", name: "URL 参数编辑器", description: "可视化解析、添加、删除和重新生成 URL 查询参数", category: "network", icon: "url-encode", load: () => import("./network/url-params.js") },
  { id: "cookie-viewer", name: "Cookie / Set-Cookie 解析", description: "解析粘贴的 Cookie 请求头或 Set-Cookie 响应头，显示属性与值", category: "network", icon: "cookie", keywords: ["cookie", "set-cookie", "解析", "http 头", "属性", "session"], load: () => import("./network/cookie-viewer.js") },
  { id: "query-string", name: "Query String 转换", description: "在 JSON 对象与 URL 查询字符串之间双向转换", category: "network", icon: "url-encode", keywords: ["query params", "url query", "search params"], load: () => import("./network/query-string.js") },
  { id: "url-defang", name: "URL 去毒化", description: "将链接、域名、IP 与邮箱转换为不可点击的安全形式（defang/refang）", category: "network", icon: "shield-link", keywords: ["defang","refang","去毒","安全分享","ioc","威胁情报"], load: () => import("./network/url-defang.js") },
  { id: "utm-builder", name: "UTM 链接构建器", description: "可视化拼装带 UTM 跟踪参数的投放链接", category: "network", icon: "url-encode", keywords: ["utm","campaign","投放链接","跟踪参数","marketing"], load: () => import("./network/utm-builder.js") },
  { id: "calculator", name: "科学计算器", description: "支持科学函数、键盘输入和计算历史的科学计算器", category: "math", icon: "unit", load: () => import("./math/calculator.js") },
  { id: "big-number", name: "大数计算器", description: "大数进制转换和高精度四则运算，支持任意长度整数", category: "math", icon: "radix", load: () => import("./math/big-number.js") },
  { id: "percentage", name: "百分比计算器", description: "计算百分比、增减幅度、占比与折扣", category: "math", icon: "percent", keywords: ["百分比","percent","折扣","占比","百分点","百分数"], load: () => import("./math/percentage.js") },
  { id: "statistics", name: "统计计算器", description: "计算均值、中位数、众数、方差、标准差、分位数与离群值", category: "math", icon: "statistics", keywords: ["统计","均值","中位数","方差","标准差","分位数","离群值","众数","statistics"], load: () => import("./math/statistics.js") },
  { id: "token-counter", name: "Token 计数器", description: "按 BPE 分词器精确计算文本或对话消息的 token 数", category: "ai", icon: "ai-token", keywords: ["token", "分词", "bpe", "tiktoken", "上下文"], load: () => import("./ai/token-counter.js") },
  { id: "llm-cost", name: "大模型成本估算", description: "按 token 用量和模型单价估算 API 调用成本，支持缓存计价", category: "ai", icon: "ai-cost", keywords: ["cost", "价格", "费用", "计费", "caching"], load: () => import("./ai/llm-cost.js") },
  { id: "llm-models", name: "大模型对照表", description: "对比主流大模型的上下文窗口与每百万 token 价格", category: "ai", icon: "ai-model", keywords: ["模型价格", "上下文窗口", "context window", "pricing"], load: () => import("./ai/llm-models.js") },
  { id: "prompt-template", name: "Prompt 模板填充", description: "用 JSON 变量填充 {{占位符}}，并列出未填充的变量", category: "ai", icon: "ai-prompt", keywords: ["prompt", "模板", "变量", "占位符"], load: () => import("./ai/prompt-template.js") },
  { id: "chat-builder", name: "对话消息组装器", description: "可视化拼装 system / user / assistant 消息，导出为各家 API 的消息格式", category: "ai", icon: "ai-chat", keywords: ["chat", "messages", "对话", "system prompt"], load: () => import("./ai/chat-builder.js") },
  { id: "message-convert", name: "对话格式互转", description: "在 OpenAI、Anthropic、Gemini 三种消息格式之间互转，支持工具调用", category: "ai", icon: "ai-convert", keywords: ["messages", "tool_calls", "function call", "格式转换"], load: () => import("./ai/message-convert.js") },
  { id: "tool-schema", name: "Function Schema 生成", description: "根据参数示例 JSON 生成 OpenAI 或 Anthropic 的工具调用 Schema", category: "ai", icon: "ai-tool-schema", keywords: ["function calling", "tools", "json schema", "工具调用"], load: () => import("./ai/tool-schema.js") },
  { id: "llm-json-repair", name: "LLM 输出 JSON 修复", description: "从模型回复中提取 JSON，修复尾随逗号、单引号等常见错误", category: "ai", icon: "ai-json", keywords: ["json 修复", "parse", "markdown 代码块", "提取"], load: () => import("./ai/json-repair.js") },
  { id: "text-chunker", name: "文本分块器", description: "把长文本按字符或 token 切成带重叠的片段，用于 RAG 索引", category: "ai", icon: "ai-chunk", keywords: ["chunk", "分块", "rag", "重叠", "overlap"], load: () => import("./ai/text-chunker.js") },
  { id: "vector-similarity", name: "向量相似度计算", description: "计算两个 embedding 向量的余弦相似度、点积和欧氏距离", category: "ai", icon: "ai-vector", keywords: ["embedding", "cosine", "向量", "相似度"], load: () => import("./ai/vector-similarity.js") },

  // --- review.md 新增工具 ---------------------------------------------------
  { id: "javascript", name: "JavaScript / TypeScript 格式化", description: "用 Prettier 格式化 JS/TS，并用 Terser 压缩 JavaScript", category: "formatter", icon: "javascript", keywords: ["js", "ts", "prettier", "minify", "压缩", "美化", "typescript", "代码格式化"], load: () => import("./formatter/javascript.js") },
  { id: "yaml", name: "YAML 格式化与校验", description: "格式化、校验 YAML 或将其转换为 JSON", category: "formatter", icon: "json-yaml", keywords: ["yaml", "yml", "配置文件", "校验", "格式化"], load: () => import("./formatter/yaml.js") },
  { id: "toml", name: "TOML 格式化与校验", description: "格式化、校验 TOML 或将其转换为 JSON", category: "formatter", icon: "toml", keywords: ["toml", "cargo", "配置文件", "校验", "格式化"], load: () => import("./formatter/toml.js") },
  { id: "nginx-config", name: "Nginx 配置生成器", description: "按反向代理、HTTPS、gzip 与 SPA 回退选项生成 nginx server 配置", category: "devtool", icon: "nginx", keywords: ["nginx", "反向代理", "reverse proxy", "ssl", "gzip", "spa", "server"], load: () => import("./devtool/nginx-config.js") },
  { id: "crontab-systemd", name: "crontab ↔ systemd 定时器", description: "在 cron 表达式与 systemd timer 的 OnCalendar 之间互转", category: "devtool", icon: "terminal", keywords: ["crontab", "systemd", "timer", "oncalendar", "定时任务", "运维"], load: () => import("./devtool/crontab-systemd.js") },
  { id: "x509", name: "X.509 证书解析", description: "解析 PEM/DER 证书，查看主体、颁发者、有效期、SAN、密钥用途与指纹", category: "crypto", icon: "certificate", keywords: ["x509", "证书", "pem", "der", "san", "fingerprint", "ssl", "tls", "ca"], load: () => import("./crypto/x509.js") },
  { id: "json-schema-validator", name: "JSON Schema 校验", description: "使用 JSON Schema（draft-07 / 2020-12）校验数据并列出错误路径", category: "devtool", icon: "schema", keywords: ["json schema", "ajv", "draft-07", "2020-12", "数据校验", "schema"], load: () => import("./devtool/json-schema-validator.js") },
  { id: "qr-scanner", name: "二维码识别", description: "上传或粘贴图片解码二维码，并识别链接、WiFi、vCard 等内容", category: "image", icon: "qr-scan", keywords: ["二维码识别", "扫码", "qr decode", "jsqr", "barcode"], load: () => import("./image/qr-scanner.js") },
  { id: "sql-json", name: "SQL ↔ JSON / CSV", description: "将 INSERT 语句转换为 JSON/CSV，或把 JSON 生成 INSERT 语句", category: "converter", icon: "table", keywords: ["insert", "sql to json", "sql to csv", "建表数据", "数据库"], load: () => import("./converter/sql-json.js") },
  { id: "byte-truncate", name: "UTF-8 字节截断", description: "按 UTF-8 字节数安全截断文本，不切坏中文和 emoji", category: "text", icon: "binary", keywords: ["字节", "截断", "utf-8", "varchar", "数据库字段", "byte"], load: () => import("./text/byte-truncate.js") },
  { id: "zh-convert", name: "简繁转换", description: "简体与繁体（大陆 / 台湾 / 香港）互转，支持整段文本", category: "text", icon: "unicode", keywords: ["繁体", "简体", "简繁转换", "opencc", "台湾", "香港"], load: () => import("./text/zh-convert.js") },
  { id: "pinyin", name: "中文转拼音", description: "将中文转为全拼、首字母或带声调拼音，非中文原样保留", category: "text", icon: "pinyin", keywords: ["拼音", "pinyin", "首字母", "声调", "中文转拼音"], load: () => import("./text/pinyin.js") },
  { id: "data-table", name: "CSV / JSON 表格查看器", description: "以可排序、可筛选的表格查看 CSV 或 JSON 数据", category: "converter", icon: "table", keywords: ["表格", "table", "csv 查看", "json 表格", "排序", "筛选"], load: () => import("./converter/data-table.js") },
  { id: "og-meta", name: "Open Graph 标签生成", description: "生成并预览 Open Graph、Twitter Card 与基础 SEO 标签", category: "devtool", icon: "meta", keywords: ["og", "open graph", "meta", "seo", "社交卡片", "twitter card"], load: () => import("./devtool/og-meta.js") },
  { id: "image-editor", name: "图片裁剪、旋转与水印", description: "在本地裁剪、旋转、翻转图片并添加文字水印", category: "image", icon: "crop", keywords: ["图片裁剪", "旋转", "水印", "crop", "rotate", "watermark"], load: () => import("./image/image-editor.js") },
  { id: "image-palette", name: "图片取色与主色调", description: "从图片提取主色调和配色比例，复制 HEX 色值", category: "image", icon: "palette", keywords: ["取色", "主色调", "调色板", "palette", "color picker"], load: () => import("./image/image-palette.js") },
  { id: "svg-converter", name: "SVG 转 PNG / JSX / Data URI", description: "将 SVG 渲染为 PNG，或转换为 React JSX 与 Data URI", category: "image", icon: "svg", keywords: ["svg 转 png", "svg 转 jsx", "data uri", "矢量图"], load: () => import("./image/svg-converter.js") },
  { id: "cubic-bezier", name: "Cubic Bezier 缓动编辑器", description: "可视化编辑 CSS cubic-bezier 缓动曲线并复制代码", category: "generator", icon: "bezier", keywords: ["贝塞尔", "easing", "缓动", "动画曲线", "css"], load: () => import("./generator/cubic-bezier.js") },
  { id: "clamp-generator", name: "CSS clamp() 字号生成", description: "根据视口区间生成流体字号 clamp() 与行高 CSS", category: "generator", icon: "css", keywords: ["clamp", "流体字号", "响应式字号", "css"], load: () => import("./generator/clamp-generator.js") },
  { id: "embedding-cost", name: "Embedding 维度与成本", description: "对照主流 embedding 模型的维度与价格，并估算成本与存储", category: "ai", icon: "ai-vector", keywords: ["embedding", "向量维度", "成本", "token 价格"], load: () => import("./ai/embedding-cost.js") },
  { id: "context-window", name: "上下文窗口可视化", description: "统计 prompt 占用的 token，并用进度条展示上下文余量", category: "ai", icon: "context", keywords: ["上下文窗口", "context window", "token 占用"], load: () => import("./ai/context-window.js") },
  { id: "sse-parser", name: "SSE 流式响应解析", description: "解析 SSE 数据流并拼回 OpenAI、Anthropic 或 Gemini 的完整消息", category: "ai", icon: "sse", keywords: ["sse", "stream", "流式", "data:", "chatgpt 流"], load: () => import("./ai/sse-parser.js") },
  { id: "prompt-security", name: "System Prompt 安全检查", description: "检测提示词注入特征、隐藏字符与可疑指令并给出清洗结果", category: "ai", icon: "shield-link", keywords: ["提示词注入", "prompt injection", "越狱", "jailbreak", "隐藏字符"], load: () => import("./ai/prompt-security.js") },
  { id: "audio-player", name: "音频播放器", description: "本地播放音频文件，支持播放列表与频谱可视化，不上传服务器", category: "media", icon: "audio", keywords: ["audio", "player", "音乐", "播放", "本地播放", "flac", "mp3", "ape", "无损", "频谱"], load: () => import("./media/audio-player.js") },
  { id: "video-player", name: "视频播放器", description: "本地播放视频文件，支持播放列表与倍速，不上传服务器", category: "media", icon: "video", keywords: ["video", "player", "视频", "播放", "本地播放", "mp4", "mkv", "webm", "倍速"], load: () => import("./media/video-player.js") },
  { id: "audio-info", name: "音频信息识别", description: "识别音频容器与编码，显示采样率、声道、位深与时长", category: "media", icon: "audio-info", keywords: ["音频信息", "编码识别", "采样率", "位深", "格式", "metadata", "id3", "flac", "标签"], load: () => import("./media/audio-info.js") },
  { id: "image-resize", name: "图片尺寸调整与像素缩放", description: "将图片按指定像素或比例缩放（如 128px 改 64px），支持像素风最近邻插值", category: "image", icon: "crop", keywords: ["图片缩放", "改尺寸", "像素", "resize", "128px", "64px", "缩放", "分辨率", "最近邻", "像素风"], load: () => import("./image/image-resize.js") },
  { id: "image-lossless-compress", name: "图片无损压缩与瘦身", description: "二进制无损剥离 PNG/JPEG 冗余元数据块，不重编码、零画质损失", category: "image", icon: "img-to-base64", keywords: ["无损压缩", "图片瘦身", "png 压缩", "jpeg 无损", "lossless", "去元数据", "chunk"], load: () => import("./image/image-lossless-compress.js") },
  { id: "image-crop", name: "图片可视化裁剪", description: "拖拽选框实时裁剪图片，支持自由与 1:1 / 16:9 / 4:3 等比例锁定", category: "image", icon: "crop", keywords: ["图片裁剪", "拖拽裁剪", "头像裁剪", "crop", "比例裁剪", "切图"], load: () => import("./image/image-crop.js") },
  { id: "image-diff", name: "图片对比与像素差异", description: "卷帘滑块对比两张图片，或生成像素级差异热力图并统计差异占比", category: "image", icon: "text-diff", keywords: ["图片对比", "像素差异", "image diff", "卷帘对比", "视觉走查", "画质对比"], load: () => import("./image/image-diff.js") },
  { id: "image-stitch", name: "图片拼接与九宫格切图", description: "多图横向/纵向拼接成长图，或将单张图片切分为九宫格/四宫格下载", category: "image", icon: "table", keywords: ["拼图", "长图拼接", "九宫格", "切图", "stitch", "grid"], load: () => import("./image/image-stitch.js") },
  { id: "curl-to-code", name: "cURL 解析与转代码", description: "将 curl 命令转换为 fetch、Axios、Python requests 或 Go HTTP 代码", category: "network", icon: "terminal", keywords: ["curl 转代码", "curl 解析", "fetch", "axios", "python requests", "go http"], load: () => import("./network/curl-to-code.js") },
  { id: "har-viewer", name: "HAR 抓包文件分析", description: "在本地解析浏览器导出的 .har 文件，查看请求瀑布、慢接口并脱敏导出", category: "network", icon: "headers", keywords: ["har", "抓包", "瀑布图", "network", "devtools", "脱敏"], load: () => import("./network/har-viewer.js") },
  { id: "hex-viewer", name: "二进制 / Hex 文件查看器", description: "查看任意本地文件的 Offset / Hex / ASCII 三栏视图并识别文件魔数", category: "devtool", icon: "hex", keywords: ["hex viewer", "十六进制", "二进制查看", "magic bytes", "魔数", "hexdump"], load: () => import("./devtool/hex-viewer.js") },
  { id: "snowflake-parser", name: "Snowflake 雪花 ID 解析", description: "反解 64 位雪花 ID 的时间、机房、机器号与序列号，支持时间区间反推", category: "devtool", icon: "timestamp", keywords: ["snowflake", "雪花id", "分布式id", "twitter", "discord", "反解"], load: () => import("./devtool/snowflake-parser.js") },
  { id: "subtitle-tools", name: "字幕转换与时间轴偏移", description: "SRT / WebVTT / LRC 字幕互转、全局时间轴平移、双语拆分与纯文本提取", category: "media", icon: "file", keywords: ["字幕", "srt", "vtt", "lrc", "时间轴", "调轴", "双语字幕"], load: () => import("./media/subtitle-tools.js") },
  { id: "audio-trimmer", name: "本地音频波形裁剪", description: "可视化音频波形、选区裁剪与淡入淡出，在浏览器本地导出无损 WAV", category: "media", icon: "audio", keywords: ["音频裁剪", "剪辑", "波形", "wav", "淡入淡出", "audio trim"], load: () => import("./media/audio-trimmer.js") },
  { id: "bitwise-calculator", name: "位运算可视化计算器", description: "交互式 8/16/32/64 位比特拨片，实时演示位运算、移位与补码转换", category: "math", icon: "binary", keywords: ["位运算", "二进制", "bitwise", "补码", "移位", "and", "xor"], load: () => import("./math/bitwise-calculator.js") },
  { id: "code-snapshot", name: "代码截图美化器", description: "将代码渲染为带渐变背景、窗口边框与语法高亮的高清 PNG 分享图", category: "generator", icon: "camera", keywords: ["代码截图", "碳图", "carbon", "ray.so", "代码分享图", "snapshot"], load: () => import("./generator/code-snapshot.js") },
  { id: "mcp-config", name: "MCP 配置生成与互转", description: "可视化构建、校验与互转 Claude Desktop、Cursor、VS Code 与 Codex MCP 配置", category: "ai", icon: "plug", keywords: ["mcp", "mcp.json", "claude desktop", "cursor", "vscode", "codex", "agent"], load: () => import("./ai/mcp-config.js") },
  { id: "structured-output-schema", name: "Structured Outputs Schema 转换", description: "将 JSON Schema 转为 OpenAI、Anthropic 或 Gemini 严格结构化输出格式", category: "ai", icon: "schema", keywords: ["structured outputs", "json schema", "strict", "openai", "anthropic", "gemini"], load: () => import("./ai/structured-output-schema.js") },
]

const searchAliases = {
  base64: ['b64', '编码', '解码'], jwt: ['token', '令牌'], timestamp: ['unix', 'epoch', '时间', '日期'],
  json: ['json beautify', '美化', '校验'], regex: ['regexp', '正则'], markdown: ['md', '预览'],
  qrcode: ['qr', '二维码'], uuid: ['guid'], sha: ['sha1', 'sha256', 'sha512'], md5: ['hash', '摘要'],
  'url-encode': ['uri', 'percent encoding'], 'json-yaml': ['yml'], 'img-to-base64': ['image', '图片编码'],
  calculator: ['计算', '科学计算'], cron: ['定时任务'], base58: ['bitcoin', 'btc'],
  'file-hash': ['文件摘要', 'checksum'], 'cidr-calculator': ['子网', '掩码', '网段'], 'chmod-calculator': ['linux权限', '八进制权限'], 'json-typescript': ['json to ts', 'interface', '类型生成'],
  'curl-generator': ['curl', 'api请求'], 'url-params': ['query', '查询参数'], 'sql-in': ['数据库', '批量id'],
  'set-operations': ['交集', '并集', '差集'], 'image-compress': ['图片压缩', 'webp', '图片转换'], 'ip-info': ['公网ip', '地址查询'],
  'token-counter': ['token 计数', '分词器', '上下文长度', 'context length'], 'llm-cost': ['api 费用', 'token 价格', '计费'],
  'llm-models': ['模型列表', '模型对比', '窗口大小'], 'prompt-template': ['提示词', 'prompt 变量', '占位符填充'],
  'chat-builder': ['消息拼接', 'prompt 组装', 'system prompt'], 'message-convert': ['消息格式', 'openai 转 anthropic', 'gemini 格式'],
  'tool-schema': ['函数调用', 'tool use', 'tools 定义'], 'llm-json-repair': ['json 提取', '模型输出解析', '代码块提取'],
  'text-chunker': ['文本切分', 'rag 分块', 'chunking'], 'vector-similarity': ['余弦相似度', 'embedding 对比', 'cosine'],
  // Tools added in the review.md pass.
  javascript: ['js', 'ts', 'prettier', 'minify', '压缩', '美化', 'typescript', '代码格式化'],
  yaml: ['yml', 'yaml 校验', 'yaml 格式化', '配置文件'],
  toml: ['toml 校验', 'toml 格式化', 'cargo', '配置文件'],
  'nginx-config': ['nginx', '反向代理', 'reverse proxy', 'ssl', 'gzip', 'spa'],
  'crontab-systemd': ['crontab', 'systemd', 'timer', '定时器', 'oncalendar', '运维'],
  x509: ['证书', 'pem', 'ssl', 'tls', 'san', '指纹', 'certificate', 'openssl', 'pki'],
  'json-schema-validator': ['schema 校验', 'ajv', 'draft-07', 'json schema', '数据校验'],
  'qr-scanner': ['二维码识别', '扫码', 'qr decode', 'jsqr', 'barcode'],
  'sql-json': ['insert', 'sql 转 json', 'sql 转 csv', '建表数据'],
  'byte-truncate': ['字节', '截断', 'utf-8', 'varchar', '数据库字段', 'byte'],
  'zh-convert': ['繁体', '简体', '简繁转换', 'opencc', '台湾', '香港'],
  pinyin: ['拼音', 'pinyin', '首字母', '声调', '中文转拼音'],
  'data-table': ['表格', 'table', 'csv 查看', 'json 表格', '排序', '筛选'],
  'og-meta': ['og', 'open graph', 'meta', 'seo', '社交卡片', 'twitter card'],
  'image-editor': ['图片裁剪', '旋转', '水印', 'crop', 'rotate', 'watermark'],
  'image-palette': ['取色', '主色调', '调色板', 'palette', 'color picker'],
  'svg-converter': ['svg 转 png', 'svg 转 jsx', 'data uri', '矢量图'],
  'cubic-bezier': ['贝塞尔', 'easing', '缓动', '动画曲线', 'css'],
  'clamp-generator': ['clamp', '流体字号', '响应式字号', 'css'],
  'embedding-cost': ['embedding', '向量维度', '成本', 'token 价格'],
  'context-window': ['上下文窗口', 'context window', 'token 占用'],
  'sse-parser': ['sse', 'stream', '流式', 'data:', 'chatgpt 流'],
  'prompt-security': ['提示词注入', 'prompt injection', '越狱', 'jailbreak', '隐藏字符']
}

const toolById = new Map(tools.map(tool => [tool.id, tool]))
const toolsByCategory = new Map()
for (const tool of tools) {
  if (!toolsByCategory.has(tool.category)) toolsByCategory.set(tool.category, [])
  toolsByCategory.get(tool.category).push(tool)
}
const searchFields = new Map(tools.map(tool => [tool.id, {
  name: tool.name.toLowerCase(),
  id: tool.id.toLowerCase(),
  pinyin: searchPinyin[tool.id] || '',
  keywords: [...(tool.keywords || []), ...(searchAliases[tool.id] || [])].join(' ').toLowerCase(),
  description: tool.description.toLowerCase(),
  haystack: [tool.name, tool.description, tool.id, tool.category, searchPinyin[tool.id] || '', ...(tool.keywords || []), ...(searchAliases[tool.id] || [])].join(' ').toLowerCase()
}]))

function matchesSearch(tool, query) {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
  const haystack = searchFields.get(tool.id)?.haystack || ''
  return terms.every(term => haystack.includes(term))
}

function scoreTool(tool, query) {
  const normalized = query.toLowerCase()
  const fields = searchFields.get(tool.id)
  if (!fields) return 0
  let score = 0
  if (fields.id === normalized) score += 100
  if (fields.name === normalized) score += 90
  if (fields.name.startsWith(normalized)) score += 55
  if (fields.id.startsWith(normalized)) score += 45
  const pinyinTokens = fields.pinyin.split(' ').filter(Boolean)
  if (pinyinTokens.includes(normalized)) score += 60
  else if (pinyinTokens.some(token => token.startsWith(normalized))) score += 30
  if (fields.keywords.includes(normalized)) score += 25
  if (fields.description.includes(normalized)) score += 10
  return score
}

// Levenshtein distance with an early exit once a row exceeds the budget. Used
// only as a last resort when the normal substring search returns nothing.
function editDistance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1
  let previous = new Uint16Array(b.length + 1)
  let current = new Uint16Array(b.length + 1)
  for (let index = 0; index <= b.length; index++) previous[index] = index
  for (let row = 1; row <= a.length; row++) {
    current[0] = row
    let rowMin = current[0]
    for (let column = 1; column <= b.length; column++) {
      const cost = a[row - 1] === b[column - 1] ? 0 : 1
      current[column] = Math.min(
        previous[column] + 1,
        current[column - 1] + 1,
        previous[column - 1] + cost
      )
      if (current[column] < rowMin) rowMin = current[column]
    }
    if (rowMin > max) return max + 1
    const swap = previous
    previous = current
    current = swap
  }
  return previous[b.length]
}

function fuzzyDistance(tool, term) {
  const fields = searchFields.get(tool.id)
  if (!fields) return Number.MAX_SAFE_INTEGER
  const tokens = [
    fields.id,
    ...fields.name.split(/[\s/·、，,—-]+/),
    ...fields.pinyin.split(' ')
  ].filter(Boolean)
  let best = Number.MAX_SAFE_INTEGER
  for (const token of tokens) {
    const distance = editDistance(term, token.toLowerCase(), 2)
    if (distance < best) best = distance
    if (best === 0) break
  }
  return best
}

// Typo tolerance: "jsonn" → JSON, "timestmp" → timestamp. Only single-term
// queries of 3+ characters are considered, and at most 8 suggestions return.
function fuzzySearch(categoryId, query) {
  const term = query.toLowerCase()
  if (term.length < 3 || /\s/.test(term)) return []
  const max = term.length >= 7 ? 2 : 1
  const categoryTools = categoryId === 'all' ? tools : getToolsByCategory(categoryId)
  return categoryTools
    .map(tool => ({ tool, distance: fuzzyDistance(tool, term) }))
    .filter(entry => entry.distance <= max)
    .sort((a, b) => a.distance - b.distance || a.tool.name.length - b.tool.name.length || scoreTool(b.tool, query) - scoreTool(a.tool, query))
    .slice(0, 8)
    .map(entry => entry.tool)
}

export function getToolsByCategory(categoryId) {
  if (categoryId === 'all') return tools
  return toolsByCategory.get(categoryId) || []
}

export function getToolsByCategoryAndSearch(categoryId, query) {
  const categoryTools = categoryId === 'all' ? tools : getToolsByCategory(categoryId)
  if (!query) return categoryTools
  const matches = categoryTools.filter(tool => matchesSearch(tool, query))
  if (matches.length) return matches.sort((a, b) => scoreTool(b, query) - scoreTool(a, query))
  return fuzzySearch(categoryId, query)
}

// Hand-picked neighbours for the tools where "same category" is a poor signal
// (the JSON formatter used to recommend the CSS formatter). Everything not
// listed here falls back to keyword overlap within its category.
const RELATED = {
  json: ['json-yaml', 'json-typescript', 'json-path', 'json-diff', 'json-flatten', 'json-sort'],
  javascript: ['json', 'css', 'html', 'xml', 'json-to-code'],
  yaml: ['json-yaml', 'toml', 'toml-json', 'json'],
  toml: ['toml-json', 'yaml', 'json-yaml', 'properties-json'],
  'nginx-config': ['csp-generator', 'crontab-systemd', 'docker-compose-converter', 'url-defang'],
  'crontab-systemd': ['cron', 'cron-builder', 'linux-ref'],
  x509: ['key-pair-generator', 'jwt-sign', 'jwt', 'file-hash'],
  'json-schema-validator': ['json-schema', 'tool-schema', 'json', 'format-check'],
  'qr-scanner': ['qrcode', 'barcode', 'wifi-qr'],
  'sql-json': ['json-csv', 'csv-json', 'sql', 'sql-in'],
  'byte-truncate': ['char-count', 'text-wrap', 'text-mask', 'unicode'],
  'zh-convert': ['pinyin', 'unicode', 'char-count'],
  pinyin: ['zh-convert', 'slugify', 'char-count'],
  'data-table': ['csv-json', 'json-csv', 'csv-toolbox', 'markdown-table'],
  'og-meta': ['csp-generator', 'url-defang', 'favicon-generator'],
  'image-editor': ['image-compress', 'image-palette', 'favicon-generator'],
  'image-palette': ['palette-gen', 'color', 'image-editor', 'color-contrast'],
  'svg-converter': ['svg-compress', 'img-to-base64', 'data-url', 'html-to-jsx'],
  'cubic-bezier': ['clamp-generator', 'gradient-gen', 'shadow-gen'],
  'clamp-generator': ['css-unit', 'cubic-bezier', 'css'],
  'embedding-cost': ['vector-similarity', 'text-chunker', 'llm-cost', 'token-counter'],
  'context-window': ['token-counter', 'text-chunker', 'llm-cost', 'llm-models'],
  'sse-parser': ['message-convert', 'chat-builder', 'llm-json-repair'],
  'prompt-security': ['hidden-chars', 'prompt-template', 'chat-builder'],
  timestamp: ['timezone', 'date-calc', 'duration-converter', 'cron'],
  uuid: ['uuid-converter', 'ulid', 'objectid', 'random'],
  regex: ['regex-visual', 'regex-ref', 'text-extract', 'format-check'],
  markdown: ['md-to-html', 'html-to-markdown', 'markdown-toc', 'markdown-table'],
  aes: ['text-encrypt', 'des', 'hmac'],
  cron: ['cron-builder', 'crontab-systemd', 'timestamp'],
  'img-to-base64': ['data-url', 'image-compress', 'svg-converter'],
  'uuid-converter': ['uuid', 'ulid', 'objectid'],
  'regex-visual': ['regex', 'regex-ref'],
  'md-to-html': ['markdown', 'html-to-markdown'],
  'text-encrypt': ['aes', 'des', 'hmac'],
  'cron-builder': ['cron', 'crontab-systemd'],
  'cookie-viewer': ['header-parse', 'query-string', 'url-parser', 'url-params'],
  'data-url': ['img-to-base64', 'svg-converter', 'mime-types', 'base64'],
  'color-contrast': ['color', 'palette-gen', 'gradient-gen', 'image-palette', 'css-unit', 'shadow-gen'],
  color: ['color-contrast', 'palette-gen', 'gradient-gen', 'image-palette', 'css-unit'],
  'palette-gen': ['color', 'color-contrast', 'gradient-gen', 'image-palette', 'shadow-gen'],
  'gradient-gen': ['color', 'palette-gen', 'shadow-gen', 'color-contrast', 'cubic-bezier'],
  'shadow-gen': ['gradient-gen', 'color', 'cubic-bezier', 'clamp-generator', 'css'],
  qrcode: ['wifi-qr', 'qr-scanner', 'barcode', 'url-encode'],
  'wifi-qr': ['qrcode', 'qr-scanner', 'barcode', 'password'],
  barcode: ['qrcode', 'qr-scanner', 'wifi-qr'],
  'json-yaml': ['yaml', 'json', 'toml-json', 'json-xml', 'json-csv', 'json-diff'],
  'json-xml': ['xml', 'json', 'json-yaml', 'json-csv', 'toml-json'],
  'toml-json': ['toml', 'json', 'json-yaml', 'yaml', 'env-json'],
  'json-csv': ['csv-json', 'csv-toolbox', 'data-table', 'json', 'sql-json'],
  'csv-json': ['json-csv', 'csv-toolbox', 'data-table', 'json', 'sql-json'],
  'json-diff': ['json', 'text-diff', 'json-patch', 'json-sort', 'json-path'],
  'json-path': ['json', 'json-pointer', 'json-flatten', 'json-diff', 'xpath-tester'],
  'json-typescript': ['json-to-code', 'json-schema', 'json', 'json-schema-validator'],
  'json-to-code': ['json-typescript', 'json-schema', 'json', 'json-schema-validator'],
  'json-flatten': ['json', 'json-sort', 'json-pointer', 'json-path', 'json-csv'],
  'json-sort': ['json', 'json-diff', 'json-flatten', 'text-sort'],
  'json-lines': ['json', 'json-csv', 'csv-json', 'data-table'],
  'json-pointer': ['json-path', 'json-patch', 'json', 'json-flatten'],
  'json-patch': ['json-diff', 'json-pointer', 'json', 'text-diff'],
  'html-to-markdown': ['markdown', 'md-to-html', 'markdown-toc', 'markdown-table', 'html'],
  'markdown-toc': ['markdown', 'md-to-html', 'html-to-markdown', 'markdown-table'],
  'markdown-table': ['markdown', 'data-table', 'csv-toolbox', 'json-csv'],
  'svg-compress': ['svg-converter', 'image-compress', 'img-to-base64', 'data-url', 'favicon-generator'],
  'url-parser': ['url-params', 'query-string', 'url-encode', 'utm-builder', 'url-defang'],
  'url-params': ['url-parser', 'query-string', 'utm-builder', 'url-encode'],
  'query-string': ['url-params', 'url-parser', 'url-encode', 'json'],
  'utm-builder': ['url-params', 'url-parser', 'qrcode', 'url-encode'],
  'header-parse': ['cookie-viewer', 'curl-generator', 'http-status', 'url-parser'],
  'curl-generator': ['header-parse', 'url-parser', 'url-params', 'cookie-viewer'],
  'cidr-calculator': ['ipv6-calculator', 'ip-info', 'port-check'],
  'ipv6-calculator': ['cidr-calculator', 'ip-info', 'port-check'],
  'ip-info': ['cidr-calculator', 'ipv6-calculator', 'url-parser', 'port-check'],
  jwt: ['jwt-sign', 'base64', 'json', 'x509'],
  'jwt-sign': ['jwt', 'hmac', 'key-pair-generator', 'x509'],
  totp: ['hmac', 'base32', 'password', 'password-strength'],
  password: ['password-strength', 'bcrypt', 'htpasswd-generator', 'random'],
  'password-strength': ['password', 'bcrypt', 'htpasswd-generator'],
  bcrypt: ['password', 'password-strength', 'htpasswd-generator', 'sha'],
  md5: ['sha', 'file-hash', 'hmac', 'crc-calculator'],
  sha: ['md5', 'file-hash', 'hmac', 'crc-calculator'],
  hmac: ['sha', 'md5', 'jwt-sign', 'totp'],
  'file-hash': ['sha', 'md5', 'crc-calculator', 'data-url'],
  'image-resize': ['image-crop', 'image-lossless-compress', 'image-compress', 'image-editor', 'image-stitch'],
  'image-lossless-compress': ['image-compress', 'exif', 'image-resize', 'image-diff', 'svg-compress'],
  'image-crop': ['image-resize', 'image-editor', 'image-stitch', 'image-lossless-compress', 'favicon-generator'],
  'image-diff': ['image-lossless-compress', 'image-compress', 'image-resize', 'image-crop', 'text-diff'],
  'image-stitch': ['image-crop', 'image-resize', 'image-editor', 'image-compress'],
  'curl-to-code': ['curl-generator', 'har-viewer', 'header-parse', 'url-parser', 'query-string'],
  'har-viewer': ['curl-to-code', 'header-parse', 'cookie-viewer', 'curl-generator', 'http-status'],
  'hex-viewer': ['hex', 'file-hash', 'data-url', 'crc-calculator', 'bitwise-calculator'],
  'snowflake-parser': ['timestamp', 'uuid-converter', 'ulid', 'objectid', 'bitwise-calculator'],
  'subtitle-tools': ['video-player', 'audio-player', 'audio-trimmer', 'text-replace', 'line-endings'],
  'audio-trimmer': ['audio-player', 'audio-info', 'subtitle-tools', 'video-player'],
  'bitwise-calculator': ['radix', 'ieee754', 'big-number', 'hex-viewer', 'chmod-calculator'],
  'code-snapshot': ['gradient-gen', 'shadow-gen', 'placeholder-img', 'image-crop', 'image-lossless-compress'],
  'mcp-config': ['tool-schema', 'structured-output-schema', 'json-yaml', 'toml-json', 'codex-credential-converter'],
  'structured-output-schema': ['json-schema', 'json-schema-validator', 'tool-schema', 'mcp-config', 'llm-json-repair']
}

const keywordSetOf = tool => new Set([...(tool.keywords || []), ...(searchAliases[tool.id] || [])].map(value => value.toLowerCase()))

export function getRelatedTools(tool, max = 6) {
  if (!tool) return []
  const picked = (RELATED[tool.id] || []).map(id => toolById.get(id)).filter(item => item && item.id !== tool.id)
  if (picked.length >= max) return picked.slice(0, max)
  const targetKeywords = keywordSetOf(tool)
  const scored = tools
    .filter(item => item.id !== tool.id && !picked.some(entry => entry.id === item.id))
    .map(item => {
      let score = item.category === tool.category ? 2 : 0
      for (const keyword of keywordSetOf(item)) {
        if (targetKeywords.has(keyword)) score += 3
      }
      return { item, score }
    })
    .filter(entry => entry.score > 0)
    .sort((a, b) => b.score - a.score)
  return [...picked, ...scored.map(entry => entry.item)].slice(0, max)
}

export function getToolById(id) {
  return toolById.get(id)
}

export async function loadToolById(id) {
  const descriptor = getToolById(id)
  if (!descriptor) return null
  const module = await descriptor.load()
  return module.default
}
