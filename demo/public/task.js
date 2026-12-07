export const contentTypes = {
  promotion: { label: '活动促销文案', format: '写成可直接使用的促销文案，突出活动亮点、参与方式和已确认的规则。', length: '约 80–150 字', angles: ['活动亮点', '参与场景'] },
  social: { label: '朋友圈 / 社群宣传文案', format: '像门店和顾客聊天，语气自然，按场景给出适度的行动引导。', length: '约 60–120 字', angles: ['熟客聊天', '消费场景'] },
  script: { label: '短视频口播脚本', format: '用适合念出来的短句，可附简短镜头提示。只输出口播脚本。', length: '约 20–30 秒', angles: ['卖点开场', '场景开场'] },
  'selling-points': { label: '商品 / 服务卖点总结', format: '按条呈现，每条讲清一个商家已确认的卖点及其顾客价值。素材少时可少写几条。', length: '通常 2–4 条', angles: ['核心特点', '适用场景'] },
  headline: { label: '标题 / 封面文案', format: '每稿只写一句标题或封面短句，突出一个主要卖点。', length: '通常 10–20 字', angles: ['卖点标题', '场景标题'] },
  other: { label: '其他', format: '按商家指定的用途和格式输出中文营销文本。', length: '按指定用途控制', angles: ['直接表达', '场景表达'] },
};

export const activityLabels = { none: '无活动', confirmed: '有活动', unknown: '待确认' };

export const factFields = {
  shop: ['商家名称', 40], category: ['行业 / 类目', 60], products: ['商品或服务名称', 100],
  type: ['内容类型', 32], other: ['用途和格式', 200],
  sellingPoints: ['核心卖点', 240], audience: ['适合人群', 80],
  activityState: ['活动状态', 12], activity: ['本次活动', 160], offer: ['活动优惠', 100],
  scope: ['适用范围', 100], period: ['活动时段', 100],
  style: ['风格偏好', 80], length: ['期望长度', 40],
};

export const formSections = [
  ['shop', 'category', 'products'],
  ['type'],
  ['other', 'sellingPoints', 'audience', 'activityState', 'activity', 'offer', 'scope', 'period', 'style', 'length'],
];

export function readFacts(input) {
  const facts = {};
  const fields = {};
  for (const [key, [label, limit]] of Object.entries(factFields)) {
    const value = typeof input?.[key] === 'string' ? input[key].trim() : '';
    facts[key] = value;
    if (value.length > limit) fields[key] = `${label}最多 ${limit} 字。`;
  }
  for (const key of formSections[0]) {
    if (!facts[key]) fields[key] = `请填写${factFields[key][0]}。`;
  }
  if (!Object.hasOwn(contentTypes, facts.type)) fields.type = '请选择一种内容类型。';
  if (facts.type === 'other' && !facts.other) fields.other = '请说明这份文案的用途和格式。';
  if (facts.type !== 'other') { facts.other = ''; delete fields.other; }
  facts.activityState ||= 'none';
  if (!Object.hasOwn(activityLabels, facts.activityState)) fields.activityState = '请选择活动状态。';
  if (facts.activityState === 'confirmed') {
    if (!facts.activity && !facts.offer) fields.activity = '这次想宣传什么活动？';
  } else {
    for (const key of ['activity', 'offer', 'scope', 'period']) { facts[key] = ''; delete fields[key]; }
    if (facts.type === 'promotion') fields.activity = '这次想宣传什么活动？';
  }
  return { facts, fields };
}

export function draftFields(facts) {
  return facts?.type ? { text: contentTypes[facts.type].label } : { script: '口播稿', caption: '发布文案' };
}
