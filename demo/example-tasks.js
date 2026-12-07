import { checkCopy } from './content.js';

const examples = [
  {
    id: 'light-lunch', title: '新品轻食套餐午休拼单',
    facts: { shop: '鲜烤轻食店', products: '低脂鸭胸肉便当、牛油果沙拉', audience: '附近写字楼白领', offer: '新品套餐第二份半价', scope: '指定新品轻食套餐', period: '工作日 11:00–14:00' },
    scene: '中午换个口味', topic: '附近午餐',
    angles: ['午休想吃得清爽一点？', '今天午饭有搭子了吗？'],
    action: '喊上同事，到店一起挑喜欢的口味吧。',
    revised: '午饭有搭子吗？一起去楼下吃点清爽的。',
    status: 'published', metrics: { views: 2480, clicks: 173, orders: 26 },
  },
  {
    id: 'coffee-break', title: '下午咖啡时段促销',
    facts: { shop: '转角咖啡馆', products: '冰美式、燕麦拿铁', audience: '附近办公人群和周边居民', offer: '指定冰美式减5元', scope: '中杯冰美式', period: '工作日 14:00–17:00' },
    scene: '下午腾出一点时间', topic: '附近咖啡',
    angles: ['三点想出门透透气？', '休息十分钟，约同事一起下楼。'],
    action: '路过转角时，进来看看想喝哪一杯。',
    status: 'approved',
  },
  {
    id: 'bakery-weekend', title: '周末双只可颂组合',
    facts: { shop: '南巷烘焙室', products: '原味可颂、葡萄干司康', audience: '周边家庭和周末逛街的顾客', offer: '双只可颂组合立减6元', scope: '原味可颂双只组合', period: '周六和周日 09:00–13:00' },
    scene: '周末早餐慢慢吃', topic: '周末烘焙',
    angles: ['周末早上，给早餐加点酥脆。', '出门散步，顺路带两只可颂回家。'],
    action: '想给家人也带一份，来店里看看。',
    status: 'returned', invalidOffer: '全店立减6元',
  },
  {
    id: 'bento-noon', title: '工作日到店午餐',
    facts: { shop: '米香便当铺', products: '香菇鸡腿饭、番茄牛肉饭', audience: '园区通勤人群', offer: '午间双人便当套餐立减8元', scope: '指定双人便当套餐', period: '工作日 11:30–13:30' },
    scene: '午休找个吃饭搭子', topic: '园区午饭',
    angles: ['中午想吃一顿热乎的？', '和搭子一起吃午饭，两个人也能换换口味。'],
    action: '提前约好一起午休，到店看看今天想吃哪款。',
    status: 'candidate',
  },
  {
    id: 'tea-walk', title: '晚间双杯果茶活动',
    facts: { shop: '山风茶饮铺', products: '青提茉莉果茶、柚子乌龙', audience: '周边居民和下班路过的人', offer: '指定果茶双杯立减4元', scope: '两杯中杯青提茉莉果茶', period: '每日 17:00–20:00' },
    scene: '下班后边走边聊', topic: '下班喝什么',
    angles: ['下班路上，想喝一杯清清爽爽的？', '约个朋友散步，顺路带两杯果茶。'],
    action: '晚饭后在附近散步，可以来看看。',
    status: 'published', metrics: { views: 3650, clicks: 294, orders: 41 },
  },
];

function copyFor(example, hook) {
  const { facts, action, scene, topic } = example;
  const details = `适用套餐：${facts.scope}。活动时段：${facts.period}。`;
  return {
    script: `【镜头：优惠字幕，切到商品近景】\n${facts.offer}。${hook}${facts.shop}有${facts.products}等选择。${action}\n【花字】${details}`,
    caption: `${facts.offer}\n${hook}${scene}，来${facts.shop}看看${facts.products}等选择。${action}\n${details}\n#${topic} #本地生活`,
  };
}

function prepareExample(example) {
  const versions = example.angles.map((hook, index) => ({
    label: ['优惠先讲', '用餐场景'][index],
    ...copyFor(example, hook),
  }));
  if (example.revised) versions.push({ label: '口语化改写', ...copyFor(example, example.revised) });
  if (example.status === 'returned') {
    const source = versions[0];
    versions.push({ ...source, label: '手动修改后提交', caption: source.caption.replace(example.facts.offer, example.invalidOffer) });
  }
  const selected = versions.at(-1);
  if (example.status !== 'candidate') {
    selected.issues = checkCopy(selected, example.facts);
  }
  if (example.metrics) selected.metrics = example.metrics;
  return { id: example.id, title: example.title, facts: example.facts, status: example.status, versions };
}

export function exampleTasks() {
  return examples.map(prepareExample);
}

export function seedExampleTasks(database) {
  database.exec(`CREATE TABLE IF NOT EXISTS example_tasks (
    id TEXT PRIMARY KEY, sort_order INTEGER NOT NULL, state TEXT NOT NULL
  )`);
  const insert = database.prepare('INSERT OR IGNORE INTO example_tasks (id, sort_order, state) VALUES (?, ?, ?)');
  database.exec('BEGIN IMMEDIATE');
  try {
    exampleTasks().forEach((task, index) => insert.run(task.id, index, JSON.stringify(task)));
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}
