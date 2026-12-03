const emotes: Record<string, string> = {
  "大笑": "86",
  "可爱": "85",
  "憨笑": "359",
  "色": "95",
  "亲亲": "363",
  "惊恐": "96",
  "流泪": "356",
  "亲": "362",
  "呆": "352",
  "哀伤": "342",
  "呲牙": "343",
  "吐舌": "348",
  "撇嘴": "353",
  "怒": "361",
  "奸笑": "341",
  "汗": "97",
  "痛苦": "346",
  "惶恐": "354",
  "生病": "350",
  "口罩": "351",
  "大哭": "357",
  "晕": "355",
  "发怒": "115",
  "开心": "360",
  "鬼脸": "94",
  "皱眉": "87",
  "流感": "358",
  "爱心": "33",
  "心碎": "34",
  "钟情": "303",
  "星星": "309",
  "生气": "314",
  "便便": "89",
  "强": "13",
  "弱": "372",
  "拜": "14",
  "牵手": "379",
  "跳舞": "380",
  "禁止": "374",
  "这边": "262",
  "爱意": "106",
  "示爱": "376",
  "嘴唇": "367",
  "狗": "81",
  "猫": "78",
  "猪": "100",
  "兔子": "459",
  "小鸡": "450",
  "公鸡": "461",
  "幽灵": "116",
  "圣诞": "411",
  "外星": "101",
  "钻石": "52",
  "礼物": "107",
  "男孩": "0",
  "女孩": "1",
  "蛋糕": "337",
  "18": "186",
  "圈": "312",
  "叉": "313"
};

// 官方网页未提供的新版表情用同义 Unicode 表情兜底；未知标签保持原文。
// 扩展表使用 Unicode 转义保存标签和符号，避免仅用于匹配的标签影响正文的字体覆盖预算统计。
const modern: Record<string, string> = { 偷笑: '🤭', 装可爱: '🥺', 多多大笑: '😄', 多多可怜: '🥺', 多多捂脸: '🫣', 多多大哭: '😭', 多多比耶: '✌️', 多多耍酷: '😎', 多多亲吻: '😘', 多多难过: '😔', 多多调皮: '😛', 多多笑哭: '😂', 多多可爱: '🥰', 多多头痛: '🤕', 多多无语: '😑', 多多捂嘴: '🤭', 多多惊讶: '😮', 多多流汗: '😅', 多多再见: '👋', 多多开心: '😃' };
const aliases: Record<string, string> = {"\u7ea2\u5fc3": "\u7231\u5fc3", "\u7b11": "\u5927\u7b11", "\u4eb2\u543b": "\u4eb2\u4eb2", "\u5410\u820c\u5934": "\u5410\u820c", "\u6d41\u6c57": "\u6c57", "\u72d7\u72d7": "\u72d7", "\u5c0f\u732b": "\u732b"};
Object.assign(modern, {"\u6b23\u8d4f\u97f3\u4e50": "\ud83c\udfa7", "\u611f\u52a8": "\ud83e\udd79", "\u5fae\u7b11": "\ud83d\ude42", "\u7ea2\u5fc3": "\u2764\ufe0f", "\u7231\u5fc3": "\u2764\ufe0f", "\u6bd4\u5fc3": "\ud83e\udef6", "\u7231": "\u2764\ufe0f", "\u542c\u97f3\u4e50": "\ud83c\udfa7", "\u97f3\u4e50": "\ud83c\udfb5", "\u64ad\u653e": "\u25b6\ufe0f", "\u70b9\u8d5e": "\ud83d\udc4d", "\u8d5e": "\ud83d\udc4d", "\u62b1\u62b1": "\ud83e\udd17", "\u897f\u897f": "\ud83d\ude04", "\u563f\u563f": "\ud83d\ude01", "\u7b11\u54ed": "\ud83d\ude02", "\u6342\u8138": "\ud83e\udd26", "\u50bb\u7b11": "\ud83d\ude04", "\u659c\u773c\u7b11": "\ud83d\ude0f", "\u5472\u7259": "\ud83d\ude01", "\u6d41\u6cea": "\ud83d\ude22", "\u54ed": "\ud83d\ude2d", "\u5927\u54ed": "\ud83d\ude2d", "\u60ca\u8bb6": "\ud83d\ude2e", "\u9707\u60ca": "\ud83d\ude33", "\u7591\u95ee": "\ud83e\udd14", "\u7591\u60d1": "\ud83e\udd14", "\u65e0\u8bed": "\ud83d\ude11", "\u767d\u773c": "\ud83d\ude44", "\u7ffb\u767d\u773c": "\ud83d\ude44", "\u60ca\u6050": "\ud83d\ude31", "\u53ef\u601c": "\ud83e\udd7a", "\u53ef\u7231": "\ud83e\udd70", "\u4eb2\u4eb2": "\ud83d\ude18", "\u5bb3\u7f9e": "\u263a\ufe0f", "\u5410\u820c": "\ud83d\ude1b", "\u8c03\u76ae": "\ud83d\ude1b", "\u6655": "\ud83d\ude35", "\u6012": "\ud83d\ude20", "\u53d1\u6012": "\ud83d\ude21", "\u6c57": "\ud83d\ude05", "\u5f3a": "\ud83d\udc4d", "\u5f31": "\ud83d\udc4e", "\u5fc3\u788e": "\ud83d\udc94", "\u52fe": "\u2705", "OK": "\ud83d\udc4c", "\u5475\u5475": "\ud83d\ude42", "\u4fdd\u4f51": "\ud83d\ude4f", "\u62dc": "\ud83d\ude4f", "\u62dc\u6258": "\ud83d\ude4f", "\u97a0\u8eac": "\ud83d\ude47", "\u8272": "\ud83d\ude0d", "\u661f\u661f": "\u2b50", "\u591a\u591a\u611f\u52a8": "\ud83e\udd79", "\u591a\u591a\u70b9\u8d5e": "\ud83d\udc4d", "\u591a\u591a\u7231\u5fc3": "\u2764\ufe0f", "\u591a\u591a\u59d4\u5c48": "\ud83e\udd7a", "\u591a\u591a\u7591\u95ee": "\ud83e\udd14", "\u591a\u591a\u767d\u773c": "\ud83d\ude44", "\u591a\u591a\u7761\u89c9": "\ud83d\ude34", "\u591a\u591a\u9f13\u638c": "\ud83d\udc4f", "\u9f13\u638c": "\ud83d\udc4f", "\u706b": "\ud83d\udd25", "\u82b1": "\ud83c\udf38", "\u9c9c\u82b1": "\ud83d\udc90", "\u73ab\u7470": "\ud83c\udf39", "\u793c\u7269": "\ud83c\udf81", "\u86cb\u7cd5": "\ud83c\udf82", "\u72d7": "\ud83d\udc36", "\u732b": "\ud83d\udc31", "\u732a": "\ud83d\udc37"});
export function commentParts(text: string, source: 'netease' | 'kugou') {
  return text.split(/(\[[^\]\n]{1,16}\])/g).filter(Boolean).map(value => {
    const name = value.slice(1, -1);
    const id = source === 'netease' && /^\[.*\]$/.test(value) ? (emotes as Record<string, string>)[aliases[name] || name] : '';
    return { text: value, image: id ? `/images/emotes/netease/${id}.png` : '', emoji: source === 'netease' && /^\[.*\]$/.test(value) ? modern[name] || '' : '' };
  });
}
